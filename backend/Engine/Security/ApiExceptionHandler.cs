using System.Globalization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using Backend;
using Backend.Diagnostics;
using Backend.Models;
using Backend.Models.Configuration;

namespace Backend.Security;

/// <summary>Traduce le <see cref="ApiException"/> applicative in ProblemDetails localizzati; le eccezioni non applicative (bug veri) restano ad ASP.NET, che risponde con un 500 opaco. Inoltra anche la segnalazione a <see cref="IErrorReportingService"/> se configurato.</summary>
public class ApiExceptionHandler : IExceptionHandler
{
    private readonly IProblemDetailsService _problemDetails;
    private readonly IStringLocalizer<SharedResource> _localizer;
    private readonly ILogger<ApiExceptionHandler> _logger;
    private readonly bool _reportingEnabled;
    private readonly ErrorReportQueue _reports;
    private readonly string _challenge;

    /// <summary>Inietta i servizi Problem Details, localizzazione, logging, le opzioni dell'error reporting e la sua coda dedicata.</summary>
    public ApiExceptionHandler(
        IProblemDetailsService problemDetails,
        IStringLocalizer<SharedResource> localizer,
        ILogger<ApiExceptionHandler> logger,
        IOptions<ErrorReportingOptions> errorReporting,
        IOptions<FeaturesOptions> features,
        ErrorReportQueue reports)
    {
        _problemDetails = problemDetails;
        _localizer = localizer;
        _logger = logger;
        // Stessa regola di IErrorReportingService.IsEnabled, letta dalle opzioni: l'handler è singleton e il servizio un client
        // HTTP tipizzato (transient), che qui resterebbe prigioniero. L'invio lo fa ErrorReportDispatcher, in uno scope suo.
        _reportingEnabled = features.Value.ErrorReporting && errorReporting.Value.IsConfigured;
        _reports = reports;
        // Challenge dei 401 applicativi: Bearer col login acceso (il client recupera con un nuovo token), altrimenti l'API key.
        _challenge = features.Value.LoginActive ? JwtBearerDefaults.AuthenticationScheme : SecurityDefaults.ApiKeyChallenge;
    }

    /// <summary>Merita una segnalazione: un bug vero, o un'<see cref="ApiException"/> con status ≥500. Un 4xx applicativo è traffico normale (altrimenti ogni 404 di un bot manderebbe un alert).</summary>
    private static bool ShouldReport(Exception exception) =>
        exception is not ApiException apiEx || apiEx.StatusCode >= 500;

    /// <summary>True se l'eccezione è stata convertita in risposta HTTP; false se va lasciata ad altri handler (eccezioni non applicative).</summary>
    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext,
        Exception exception,
        CancellationToken cancellationToken)
    {
        // Un corpo che il server rifiuta mentre lo legge (oltre [RequestSizeLimit], malformato, troppo lento) è un errore
        // del client, non un bug: 413 o 400 come le eccezioni applicative, e nessuna segnalazione. Senza, chiunque
        // otterrebbe un 500 e un alert mandando un corpo troppo grande.
        if (exception is BadHttpRequestException badRequest)
            exception = badRequest.StatusCode == StatusCodes.Status413PayloadTooLarge
                ? new PayloadTooLargeException()
                : new InvalidParametersException();

        // PRIMA del filtro "solo ApiException" sotto, perché deve vedere anche i bug veri. Lo
        // snapshot si costruisce QUI, sincrono: la HttpContext live non è sicura da leggere in background.
        if (_reportingEnabled && ShouldReport(exception))
        {
            var report = new ErrorReport
            {
                Message = exception.Message,
                ExceptionType = exception.GetType().FullName ?? exception.GetType().Name,
                StatusCode = exception is ApiException reportedEx ? reportedEx.StatusCode : 500,
                Path = httpContext.Request.Path.Value,
                Method = httpContext.Request.Method,
                StackTrace = exception.StackTrace,
            };
            _reports.Enqueue(report);
        }

        if (exception is not ApiException apiEx)
            return false;

        httpContext.Response.StatusCode = apiEx.StatusCode;

        // La cultura richiesta è async-local (impostata da UseRequestLocalization), fuori scope qui
        // perché l'eccezione è risalita oltre quel middleware: la rileggiamo da IRequestCultureFeature.
        var requestCulture = httpContext.Features.Get<IRequestCultureFeature>()?.RequestCulture;
        if (requestCulture is not null)
            CultureInfo.CurrentUICulture = requestCulture.UICulture;

        // Chiave mancante nei .resx: LocalizedString.Value ritorna la chiave grezza, logghiamo per
        // renderlo visibile senza esporre dettagli al client.
        var detail = _localizer[apiEx.MessageKey, apiEx.MessageArgs];
        if (detail.ResourceNotFound)
            _logger.LogWarning("Chiave resx '{Key}' non trovata: il client ricevera' la chiave grezza nel campo detail.", apiEx.MessageKey);

        // Ogni 401 porta WWW-Authenticate (RFC 9110 §15.5.2); se l'ha già messo uno schema di autenticazione resta il suo.
        if (apiEx.StatusCode == StatusCodes.Status401Unauthorized && !httpContext.Response.Headers.ContainsKey(HeaderNames.WWWAuthenticate))
            httpContext.Response.Headers.WWWAuthenticate = _challenge;

        if (apiEx.RetryAfterSeconds.HasValue)
            httpContext.Response.Headers.RetryAfter = apiEx.RetryAfterSeconds.Value.ToString(CultureInfo.InvariantCulture);

        return await _problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            ProblemDetails = new ProblemDetails
            {
                Status = apiEx.StatusCode,
                Detail = detail.Value
            },
            Exception = exception
        });
    }
}
