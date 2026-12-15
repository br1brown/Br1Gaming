using System.Collections.Concurrent;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.Extensions.Options;
using Backend.Diagnostics;
using Backend.Models;
using Backend.Models.Configuration;

namespace Backend.Security;

/// <summary>Traduce le <see cref="ApiException"/> applicative in ProblemDetails localizzati; le eccezioni non applicative (bug veri) restano ad ASP.NET, che risponde con un 500 opaco. Inoltra anche la segnalazione a <see cref="IErrorReportingService"/> se configurato.</summary>
public class ApiExceptionHandler : IExceptionHandler
{
    private readonly bool _reportingEnabled;
    private readonly ErrorReportQueue _reports;
    private readonly ILogger<ApiExceptionHandler> _logger;
    // Le funzioni non implementate già scritte nel log: una voce per nota, o per endpoint se la nota manca.
    private readonly ConcurrentDictionary<string, byte> _notImplementedLogged = new(StringComparer.Ordinal);

    /// <summary>Inietta l'interruttore dell'error reporting, la sua coda dedicata e il logger.</summary>
    public ApiExceptionHandler(IOptions<FeaturesOptions> features, ErrorReportQueue reports, ILogger<ApiExceptionHandler> logger)
    {
        _logger = logger;
        // L'handler è singleton e il servizio di segnalazione un client HTTP tipizzato (transient), che qui resterebbe
        // prigioniero: si legge solo l'interruttore, l'invio lo fa ErrorReportDispatcher in uno scope suo.
        _reportingEnabled = features.Value.ErrorReportingEnabled;
        _reports = reports;
    }

    /// <summary>Merita una segnalazione: un bug vero, o un'<see cref="ApiException"/> con status ≥500. Un 4xx applicativo è traffico normale (altrimenti ogni 404 di un bot manderebbe un alert).</summary>
    private static bool ShouldReport(Exception exception) =>
        // Il 501 dice il vero (la funzione non c'è) e non è un guasto: chiunque lo provoca con una richiesta, e non deve fare un alert.
        exception is not ApiException apiEx || (apiEx.StatusCode >= 500 && apiEx is not NotImplementedEndpointException);

    /// <summary>Scrive nel log, una volta sola per processo, che una funzione non implementata è stata chiamata: la nota per chi
    /// sviluppa se l'eccezione la porta, altrimenti l'endpoint (non il percorso, che lo sceglie chi chiama).</summary>
    private void LogNotImplementedOnce(HttpContext httpContext, NotImplementedEndpointException exception)
    {
        var hasNote = exception.Message != exception.MessageKey;
        // L'endpoint della richiesta lo tiene la feature: UseExceptionHandler lo toglie dal contesto prima di chiamare gli handler.
        var endpoint = httpContext.Features.Get<IExceptionHandlerFeature>()?.Endpoint?.DisplayName ?? httpContext.Request.Method;
        if (_notImplementedLogged.TryAdd(hasNote ? exception.Message : endpoint, 0))
            _logger.LogWarning("Funzione non implementata (501) su {Endpoint}: {Note} Le prossime richieste uguali non vengono più scritte nel log.",
                endpoint, hasNote ? exception.Message : "nessuna nota.");
    }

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
        if (apiEx is NotImplementedEndpointException notImplemented)
            LogNotImplementedOnce(httpContext, notImplemented);

        return await ProblemResponses.WriteAsync(httpContext, apiEx);
    }
}
