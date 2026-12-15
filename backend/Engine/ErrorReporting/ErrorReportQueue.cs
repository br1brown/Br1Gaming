using System.Threading.Channels;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Backend.Diagnostics;

/// <summary>Coda dedicata alle segnalazioni d'errore, separata da <c>IBackgroundTaskQueue</c>: un webhook lento (5 s di
/// timeout) non deve mettere in fila import, consegne ed email di dominio, e chi chiama <c>/diagnostics/ui-fault</c>
/// (API key, nessun login) non deve poter riempire la coda dei task veri. Limitata a <see cref="Capacity"/> voci, la più vecchia cade
/// quando è piena: perdere un alert sotto tempesta è meglio che fermare il sito. Non blocca mai il chiamante.</summary>
public sealed class ErrorReportQueue
{
    /// <summary>Segnalazioni in attesa al massimo, in coda e fra deduplica e invio.</summary>
    internal const int Capacity = 256;

    private readonly Channel<ErrorReport> _channel = Channel.CreateBounded<ErrorReport>(new BoundedChannelOptions(Capacity)
    {
        FullMode = BoundedChannelFullMode.DropOldest,
        SingleReader = true,
    });

    /// <summary>Accoda la segnalazione; con la coda piena scarta la più vecchia.</summary>
    public void Enqueue(ErrorReport report) => _channel.Writer.TryWrite(report);

    internal ChannelReader<ErrorReport> Reader => _channel.Reader;
}

/// <summary>Consuma <see cref="ErrorReportQueue"/> con al massimo quattro invii in parallelo. Risolve
/// <see cref="IErrorReportingService"/> in uno scope per segnalazione, così l'<c>HttpClient</c> tipizzato non resta
/// prigioniero di un singleton (DNS del webhook stale, connessioni mai ruotate). Lo stesso errore (fonte, tipo, path e
/// messaggio) ripetuto entro un minuto parte una volta sola, più un riepilogo ×N a fine finestra se si è ripetuto.</summary>
internal sealed class ErrorReportDispatcher : BackgroundService
{
    private const int MaxParallel = 4;
    private static readonly TimeSpan DedupWindow = TimeSpan.FromMinutes(1);
    private readonly ErrorReportQueue _queue;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ErrorReportDispatcher> _logger;

    /// <summary>Una finestra aperta dal primo invio di un errore: quante volte si è ripetuto dopo, e l'ultima copia.</summary>
    private sealed class DedupWindowState
    {
        public required long EndsAtMs { get; init; }
        public int Repeats { get; set; }
        public ErrorReport? Last { get; set; }
    }

    /// <inheritdoc cref="ErrorReportDispatcher"/>
    public ErrorReportDispatcher(ErrorReportQueue queue, IServiceScopeFactory scopeFactory, ILogger<ErrorReportDispatcher> logger)
    {
        _queue = queue;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    /// <inheritdoc />
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Fra la deduplica (un lettore solo) e gli invii in parallelo: stessa capienza e stessa regola della coda in ingresso.
        var outgoing = Channel.CreateBounded<ErrorReport>(new BoundedChannelOptions(ErrorReportQueue.Capacity)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleWriter = true,
        });
        var sending = SendAllAsync(outgoing.Reader, stoppingToken);

        try
        {
            await DeduplicateAsync(outgoing.Writer, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutdown.
        }
        finally
        {
            outgoing.Writer.TryComplete();
        }

        await sending;
    }

    /// <summary>Inoltra la prima occorrenza di ogni errore e conta le ripetizioni nella finestra; a finestra chiusa,
    /// se ce ne sono state, inoltra l'ultima copia col conteggio.</summary>
    private async Task DeduplicateAsync(ChannelWriter<ErrorReport> outgoing, CancellationToken stoppingToken)
    {
        var reader = _queue.Reader;
        var windows = new Dictionary<(ErrorSource Source, string Type, string? Path, string Message), DedupWindowState>();
        Task<bool>? waiting = null;

        while (!stoppingToken.IsCancellationRequested)
        {
            Flush(windows, outgoing);
            waiting ??= reader.WaitToReadAsync(stoppingToken).AsTask();

            if (windows.Count > 0)
            {
                // Sveglia alla prima finestra che chiude, se nel frattempo non arriva niente.
                var delayMs = Math.Max(0, windows.Values.Min(w => w.EndsAtMs) - Environment.TickCount64);
                using var delayCts = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                var finished = await Task.WhenAny(waiting, Task.Delay(TimeSpan.FromMilliseconds(delayMs), delayCts.Token));
                delayCts.Cancel();
                if (finished != waiting)
                    continue;
            }

            if (!await waiting)
                break;
            waiting = null;

            while (reader.TryRead(out var report))
            {
                var key = (report.Source, report.ExceptionType, report.Path, report.Message);
                if (windows.TryGetValue(key, out var window))
                {
                    window.Repeats++;
                    window.Last = report;
                }
                else
                {
                    windows[key] = new DedupWindowState { EndsAtMs = Environment.TickCount64 + (long)DedupWindow.TotalMilliseconds };
                    outgoing.TryWrite(report);
                }
            }
        }
    }

    /// <summary>Chiude le finestre scadute: chi si è ripetuto parte un'altra volta, con il conteggio nel messaggio.</summary>
    private static void Flush(Dictionary<(ErrorSource, string, string?, string), DedupWindowState> windows, ChannelWriter<ErrorReport> outgoing)
    {
        var now = Environment.TickCount64;
        foreach (var (key, window) in windows.Where(w => w.Value.EndsAtMs <= now).ToList())
        {
            windows.Remove(key);
            if (window is { Repeats: > 0, Last: { } last })
                outgoing.TryWrite(last with
                {
                    Message = $"{last.Message} (×{window.Repeats} nell'ultimo minuto)",
                    Occurrences = window.Repeats,
                });
        }
    }

    /// <summary>Invia le segnalazioni al webhook, al massimo <see cref="MaxParallel"/> insieme.</summary>
    private async Task SendAllAsync(ChannelReader<ErrorReport> reports, CancellationToken stoppingToken)
    {
        try
        {
            await Parallel.ForEachAsync(
                reports.ReadAllAsync(stoppingToken),
                new ParallelOptions { MaxDegreeOfParallelism = MaxParallel, CancellationToken = stoppingToken },
                async (report, ct) =>
                {
                    try
                    {
                        await using var scope = _scopeFactory.CreateAsyncScope();
                        await scope.ServiceProvider.GetRequiredService<IErrorReportingService>().ReportAsync(report, ct);
                    }
                    catch (OperationCanceledException) when (ct.IsCancellationRequested)
                    {
                        // Shutdown: niente rumore.
                    }
                    catch (Exception ex)
                    {
                        // ReportAsync non lancia per contratto; questa è la rete sotto la rete.
                        _logger.LogWarning(ex, "Segnalazione d'errore non inviata.");
                    }
                });
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutdown a coda vuota.
        }
    }
}

/// <summary>Registrazione DI della segnalazione errori del template.</summary>
public static class ErrorReportingExtensions
{
    /// <summary>Registra il client del webhook (<see cref="IErrorReportingService"/>, <c>HttpClient</c> tipizzato, nessun pacchetto in più),
    /// la coda e il worker propri delle segnalazioni: un webhook lento non ferma i task di dominio, e un visitatore che chiama
    /// <c>/diagnostics/ui-fault</c> non riempie la coda dei lavori veri. Lo accende <c>Features.ErrorReporting</c>: a flag spento
    /// nessuna chiamata HTTP uscente.</summary>
    public static IServiceCollection AddTemplateErrorReporting(this IServiceCollection services)
    {
        services.AddHttpClient<IErrorReportingService, EngineErrorReporting>(client => client.Timeout = TimeSpan.FromSeconds(5));
        services.AddSingleton<ErrorReportQueue>();
        services.AddHostedService<ErrorReportDispatcher>();
        return services;
    }
}
