using System.Globalization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using Backend.Models;
using Backend.Models.Configuration;

namespace Backend.Security;

/// <summary>L'unico punto che scrive una risposta d'errore dell'Engine: l'handler delle eccezioni, il 429 del rate limiter e il 401
/// della chiave API passano tutti da qui, così il client riceve sempre la stessa forma (status, <c>detail</c> localizzato,
/// <c>Retry-After</c>, <c>WWW-Authenticate</c>, <c>errors</c> per la validazione), qualunque strato l'abbia prodotta.</summary>
internal static class ProblemResponses
{
    /// <summary>Scrive il ProblemDetails di <paramref name="error"/>. False se nessun writer ha potuto scrivere la risposta.</summary>
    public static async ValueTask<bool> WriteAsync(HttpContext http, ApiException error)
    {
        var services = http.RequestServices;
        http.Response.StatusCode = error.StatusCode;
        CultureInfo.CurrentUICulture = RequestUICulture(http);

        // Chiave mancante nei .resx: LocalizedString.Value ritorna la chiave grezza, si logga per renderlo visibile senza
        // esporre dettagli al client.
        var detail = services.GetRequiredService<IStringLocalizer<SharedResource>>()[error.MessageKey, error.MessageArgs];
        if (detail.ResourceNotFound)
            services.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(ProblemResponses))
                .LogWarning("Chiave resx '{Key}' non trovata: il client ricevera' la chiave grezza nel campo detail.", error.MessageKey);

        // Ogni 401 porta WWW-Authenticate (RFC 9110 §15.5.2); se l'ha già messo uno schema di autenticazione resta il suo.
        // Col login acceso Bearer (il client recupera con un nuovo token), altrimenti la chiave API.
        if (error.StatusCode == StatusCodes.Status401Unauthorized && !http.Response.Headers.ContainsKey(HeaderNames.WWWAuthenticate))
            http.Response.Headers.WWWAuthenticate = services.GetRequiredService<IOptions<FeaturesOptions>>().Value.LoginActive
                ? JwtBearerDefaults.AuthenticationScheme
                : SecurityDefaults.ApiKeyChallenge;

        if (error.RetryAfterSeconds is { } retryAfter)
            http.Response.Headers.RetryAfter = retryAfter.ToString(CultureInfo.InvariantCulture);

        var problem = new ProblemDetails { Status = error.StatusCode, Detail = detail.Value, Type = error.ProblemType };
        if (error is ValidationFailedException validation)
            problem.Extensions["errors"] = validation.Errors;

        return await services.GetRequiredService<IProblemDetailsService>().TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = http,
            ProblemDetails = problem,
            Exception = error
        });
    }

    /// <summary>Lingua del messaggio: quella già risolta da <c>UseRequestLocalization</c> (la cultura è async-local, fuori scope per
    /// un'eccezione risalita oltre quel middleware, e si rilegge dalla feature); prima di quel middleware (il 429 del rate limiter)
    /// la prima di Accept-Language, in ordine di <c>q</c>, fra le culture supportate (anche per prefisso, <c>en-GB</c> → <c>en</c>),
    /// altrimenti la default. Mai una cultura costruita dall'header.</summary>
    private static CultureInfo RequestUICulture(HttpContext http)
    {
        if (http.Features.Get<IRequestCultureFeature>()?.RequestCulture is { } resolved)
            return resolved.UICulture;

        var localization = http.RequestServices.GetRequiredService<IOptions<RequestLocalizationOptions>>().Value;
        var supported = localization.SupportedUICultures ?? [];
        var requested = http.Request.GetTypedHeaders().AcceptLanguage
            .Where(v => v.Quality is null or > 0)
            .OrderByDescending(v => v.Quality ?? 1);
        foreach (var tag in requested)
        {
            var value = tag.Value.Value;
            if (string.IsNullOrEmpty(value))
                continue;
            var match = supported.FirstOrDefault(c =>
                string.Equals(c.Name, value, StringComparison.OrdinalIgnoreCase)
                || value.StartsWith(c.Name + "-", StringComparison.OrdinalIgnoreCase));
            if (match is not null)
                return match;
        }
        return localization.DefaultRequestCulture.UICulture;
    }
}
