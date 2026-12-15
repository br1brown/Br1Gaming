using Microsoft.Extensions.Options;
using Backend.Models.Configuration;
using Backend.Security;

namespace Backend.Sitemap;

/// <summary>Avvisa il frontend Node SSR che un catalogo dietro <c>dynamicParams</c> è cambiato: POST verso <c>{Frontend.Origin}/internal/revalidate-sitemap</c>, autenticato con la x-api-key condivisa.</summary>
public sealed class SitemapNotifier
{
    private readonly HttpClient _http;
    private readonly FrontendOptions _options;
    private readonly string _apiKey;
    private readonly ILogger<SitemapNotifier> _logger;

    /// <summary>Inietta l'HttpClient tipizzato, le opzioni del frontend, il logger e legge l'API key condivisa.</summary>
    public SitemapNotifier(HttpClient http, IOptions<FrontendOptions> options, IOptions<SecurityOptions> security, ILogger<SitemapNotifier> logger)
    {
        _http = http;
        _options = options.Value;
        // Stessa chiave con cui il frontend si autentica verso il backend (fetchBackendJson),
        // usata qui nella direzione opposta. Vuota solo se Security.ApiConfig.Keys non è configurato.
        _apiKey = security.Value.ApiConfig.Keys.FirstOrDefault() ?? "";
        _logger = logger;
    }

    /// <summary><see langword="true"/> se <see cref="FrontendOptions.Origin"/> è configurato.</summary>
    public bool IsEnabled => _options.IsConfigured;

    /// <summary>
    /// Chiede al frontend di invalidare la cache della sitemap. Non lancia mai: un fallimento
    /// viene solo loggato, non deve far fallire la scrittura che l'ha innescata.
    /// </summary>
    public async Task NotifyChangedAsync(CancellationToken cancellationToken = default)
    {
        if (!_options.IsConfigured)
            return;

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{_options.Origin.TrimEnd('/')}{SecurityDefaults.RevalidateSitemapPath}");
            request.Headers.Add(SecurityDefaults.ApiKeyHeaderName, _apiKey);
            using var response = await _http.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
                _logger.LogWarning("Invalidazione della cache sitemap sul frontend ha risposto {StatusCode}.", (int)response.StatusCode);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // Annullata dal chiamante (es. shutdown): non è un errore del frontend. Il timeout dell'HttpClient cade nel catch sotto.
        }
        catch (Exception ex)
        {
            // Esecuzione isolata: un problema di invalidazione cache sul frontend viene assorbito
            // per evitare di far fallire la scrittura a monte o il task in background.
            _logger.LogWarning(ex, "Invalidazione della cache sitemap sul frontend fallita.");
        }
    }
}

/// <summary>Registrazione DI dell'invalidazione della sitemap sul frontend.</summary>
public static class SitemapExtensions
{
    /// <summary>Registra <see cref="SitemapNotifier"/> (<c>HttpClient</c> tipizzato). Spento finché <c>Frontend.Origin</c> è vuoto: nessuna
    /// chiamata HTTP uscente finché non lo configuri.</summary>
    public static IServiceCollection AddTemplateSitemap(this IServiceCollection services)
    {
        services.AddHttpClient<SitemapNotifier>(client => client.Timeout = TimeSpan.FromSeconds(5));
        return services;
    }
}
