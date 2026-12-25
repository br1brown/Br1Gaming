using System.Text.Json;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Backend.Models.Configuration;
using Backend.Notifications;
using Backend.Security;

namespace Backend.Controllers;

/// <summary>Endpoint SSE del template: tiene aperta una connessione e inoltra i messaggi pubblicati su <see cref="INotificationStream"/>. Solo API key, non login (funziona anche per anonimi); il targeting di gruppo è delegato a <see cref="INotificationGroupResolver"/>.</summary>
[Route("notifications")]
public sealed class EngineNotificationStreamController : EngineApiController
{
    // Le regole JSON di ogni risposta (camelCase, enum come stringa): i nomi dei campi combaciano con le interfacce TypeScript lato client.
    private static readonly JsonSerializerOptions Json = Backend.Engine.EngineJson.Web;

    // Heartbeat e delay di riconnessione: da NotificationsOptions, default 25s/5s se assente.
    private readonly TimeSpan _heartbeat;
    private readonly TimeSpan _reconnectDelay;

    private readonly INotificationStream _stream;
    private readonly INotificationGroupResolver _groupResolver;
    private readonly IHostApplicationLifetime _lifetime;

    /// <summary>Inietta lo stream, il resolver di gruppo, il ciclo di vita dell'host, le opzioni di timing e il logger.</summary>
    public EngineNotificationStreamController(
        INotificationStream stream,
        INotificationGroupResolver groupResolver,
        IHostApplicationLifetime lifetime,
        IOptions<NotificationsOptions> options,
        ILogger<EngineNotificationStreamController> logger)
        : base(logger)
    {
        _stream = stream;
        _groupResolver = groupResolver;
        _lifetime = lifetime;
        _heartbeat = TimeSpan.FromSeconds(options.Value.HeartbeatSeconds);
        _reconnectDelay = TimeSpan.FromSeconds(options.Value.ReconnectDelaySeconds);
    }

    /// <summary>Apre lo stream SSE. Il primo frame comunica al client il suo connectionId, così può allegarlo alle richieste che avviano un job e ricevere la notifica mirata a fine elaborazione.</summary>
    [HttpGet("stream")]
    [EnableRateLimiting(SecurityDefaults.NotificationStreamRateLimitPolicy)]
    public async Task Stream(CancellationToken requestAborted)
    {
        // Lo stream si chiude anche quando l'host si ferma: con il solo RequestAborted lo spegnimento aspetterebbe
        // la chiusura di ogni browser collegato, fino allo scadere del timeout e al SIGKILL del container.
        using var stopping = CancellationTokenSource.CreateLinkedTokenSource(requestAborted, _lifetime.ApplicationStopping);
        var cancellationToken = stopping.Token;

        var user = await OptionalUserAsync();
        var groupKeys = await _groupResolver.ResolveGroupsAsync(HttpContext, user);
        var subscriber = _stream.Subscribe(groupKeys);

        Response.Headers.ContentType = "text/event-stream";
        // no-transform: gzip bufferizzerebbe i frame SSE, il browser non li riceverebbe in tempo reale.
        Response.Headers.CacheControl = "no-cache, no-transform";
        // Disabilita il buffering di reverse proxy come nginx, altrimenti i frame restano in coda.
        Response.Headers["X-Accel-Buffering"] = "no";
        HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();

        try
        {
            // Suggerisce al browser il delay di riconnessione (campo SSE standard).
            await Response.WriteAsync($"retry: {(int)_reconnectDelay.TotalMilliseconds}\n\n", cancellationToken);

            await WriteFrameAsync("connection",
                JsonSerializer.Serialize(new { connectionId = subscriber.ConnectionId }, Json),
                cancellationToken);

            // Il browser rimanda l'ultimo id ricevuto in Last-Event-ID (SSE nativo): rispediamo i
            // messaggi successivi. Il primo collegamento non ha Last-Event-ID: lì il client usa GET /history.
            var lastEventId = Request.Headers["Last-Event-ID"].FirstOrDefault();
            if (!string.IsNullOrEmpty(lastEventId))
            {
                foreach (var missed in _stream.GetHistory(groupKeys, lastEventId))
                    await WriteFrameAsync("notification", JsonSerializer.Serialize(missed, Json), cancellationToken, missed.Id);
            }

            await Response.Body.FlushAsync(cancellationToken);

            var reader = subscriber.Reader;
            while (!cancellationToken.IsCancellationRequested)
            {
                // Attesa con timeout = heartbeat: scaduto, mandiamo un keep-alive. Token linkati per
                // non lasciare task pendenti alla disconnessione del client.
                using var beat = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                beat.CancelAfter(_heartbeat);

                try
                {
                    if (!await reader.WaitToReadAsync(beat.Token))
                        break; // canale completato (unsubscribe)

                    while (reader.TryRead(out var message))
                        await WriteFrameAsync("notification", JsonSerializer.Serialize(message, Json), cancellationToken, message.Id);
                }
                catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
                {
                    // Timeout del solo heartbeat (non il client): manda un commento keep-alive.
                    await Response.WriteAsync(": keep-alive\n\n", cancellationToken);
                }

                // Lo stream di chi era loggato all'apertura vale finché vale la sua sessione: dopo un logout, una revoca (un ban)
                // o la scadenza del token si chiude, e il browser si ricollega da sé con la sessione che ha in quel momento.
                // Senza, continuerebbe a ricevere le notifiche del gruppo dell'utente fino alla chiusura della scheda.
                // Si controlla a ogni giro, cioè al più tardi a ogni heartbeat.
                if (user is not null && !await SessionStillValidAsync(user, cancellationToken))
                    break;

                await Response.Body.FlushAsync(cancellationToken);
            }
        }
        catch (OperationCanceledException)
        {
            // Client disconnesso: uscita pulita, nessun errore da loggare.
        }
        finally
        {
            _stream.Unsubscribe(subscriber.ConnectionId);
        }
    }

    /// <summary><c>false</c> quando il token con cui lo stream è stato aperto è scaduto o la sua sessione è stata revocata.</summary>
    private async ValueTask<bool> SessionStillValidAsync(System.Security.Claims.ClaimsPrincipal user, CancellationToken ct)
    {
        var services = HttpContext.RequestServices;
        var now = services.GetRequiredService<TimeProvider>().GetUtcNow();
        if (SessionClaims.ReadUnix(user, System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Exp) is { } expires && now >= expires)
            return false;
        return !await SessionRevocation.IsRevokedAsync(services.GetService<LoginRevocation>(), services.GetService<ISessionRevocation>(), user, ct);
    }

    /// <summary>Storico recente (broadcast + eventuale gruppo, mai le notifiche per-connessione) per popolare il campanellino al primo caricamento.</summary>
    [HttpGet("history")]
    public async Task<IActionResult> History()
    {
        var groupKeys = await _groupResolver.ResolveGroupsAsync(HttpContext, await OptionalUserAsync());
        return Ok(_stream.GetHistory(groupKeys));
    }

    /// <summary>Scrive un frame SSE; con <paramref name="id"/> aggiunge il campo id: che il browser rimanda come Last-Event-ID alla riconnessione.</summary>
    private Task WriteFrameAsync(string eventName, string data, CancellationToken ct, string? id = null)
    {
        var frame = id is null
            ? $"event: {eventName}\ndata: {data}\n\n"
            : $"id: {id}\nevent: {eventName}\ndata: {data}\n\n";
        return Response.WriteAsync(frame, ct);
    }
}
