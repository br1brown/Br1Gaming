using System.Globalization;
using Backend.Delivery;
using Backend.Notifications;
using Backend.Security;
using Backend.Sitemap;
using Backend.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace Backend.Controllers;

/// <summary>
/// Radice astratta di tutti i controller: centralizza API key, Authorize e logger condiviso.
/// Il routing resta responsabilità del controller concreto.
/// </summary>
[ApiController]
[Authorize]
public abstract class EngineApiController : ControllerBase
{
    /// <summary>Logger condiviso con tutti i controller derivati.</summary>
    protected readonly ILogger Logger;

    /// <inheritdoc cref="EngineApiController"/>
    protected EngineApiController(ILogger logger)
    {
        Logger = logger;
    }

    // Infrastruttura "ambient" condivisa da TUTTI i controller: risolta pigramente dal service
    // provider della richiesta, così nessun controller deve iniettarla nel costruttore. Sono
    // singleton (risoluzione a costo nullo) e chi non le usa non paga nulla — il getter scatta solo
    // se invocato dentro un'azione (HttpContext valorizzato).

    /// <summary>Notifiche realtime (SSE): <c>Notifications.Publish(target, message)</c>.</summary>
    protected INotificationStream Notifications => HttpContext.RequestServices.GetRequiredService<INotificationStream>();

    /// <summary>Coda di task in background (POST risponde subito → lavoro lungo): <c>BackgroundQueue.TryEnqueue(...)</c>.</summary>
    protected IBackgroundTaskQueue BackgroundQueue => HttpContext.RequestServices.GetRequiredService<IBackgroundTaskQueue>();

    /// <summary>Consegna esiti con switch realtime/email: <c>Delivery.DeliverAsync(message)</c>.</summary>
    protected IDeliveryService Delivery => HttpContext.RequestServices.GetRequiredService<IDeliveryService>();

    /// <summary>Invalida la cache sitemap (<c>SitemapNotifier.NotifyChangedAsync()</c>); no-op silenzioso finché <c>Frontend.Origin</c> non è configurato.
    /// Si chiama come il suo tipo e non <c>Sitemap</c> apposta: <c>Sitemap</c> è il nome naturale di un'azione del controller (<c>GET strutture/sitemap</c> per un catalogo <c>dynamicParams</c>) e la nasconderebbe (CS0108).</summary>
    protected SitemapNotifier SitemapNotifier => HttpContext.RequestServices.GetRequiredService<SitemapNotifier>();

    /// <summary>connectionId della SSE del chiamante (header X-Connection-Id) o null; targeta "questa scheda" senza un parametro nelle firme degli endpoint.</summary>
    protected string? ConnectionId
    {
        get
        {
            var value = Request.Headers[SecurityDefaults.ConnectionIdHeaderName].ToString();
            return string.IsNullOrEmpty(value) ? null : value;
        }
    }

    /// <summary>
    /// La sessione del chiamante <b>se c'è</b>, su un endpoint che non chiede il login (contenuti pubblici che chi ha un ruolo vede
    /// in più, come le schede archiviate per un admin). Su questi controller il token non è letto: qui lo si valida con lo stesso schema
    /// JWT delle rotte protette, quindi firma, scadenza, revoca e ruolo di sessione valgono uguali. Token assente, scaduto, malformato
    /// o revocato, o login spento: <c>null</c>, un visitatore qualunque, mai un 401. Dopo la chiamata <see cref="ControllerBase.User"/>
    /// resta quello anonimo: i ruoli si leggono dalla sessione restituita (<c>Roles</c>).
    /// </summary>
    protected async Task<T?> OptionalSessionAsync<T>() where T : class
        => (await OptionalUserAsync())?.GetSession<T>();

    /// <summary>L'utente del token valido, se la richiesta ne porta uno; <c>null</c> per un visitatore. Stesse regole di <see cref="OptionalSessionAsync{T}"/>.</summary>
    protected async Task<System.Security.Claims.ClaimsPrincipal?> OptionalUserAsync()
    {
        if (User.IsInRole(SecurityDefaults.AuthenticatedRole)) return User; // rotta già protetta: il token è già stato letto
        // Col login spento lo schema JWT non esiste (AuthenticateAsync lancerebbe): nessuno può essere loggato.
        var schemes = HttpContext.RequestServices.GetRequiredService<IAuthenticationSchemeProvider>();
        if (await schemes.GetSchemeAsync(JwtBearerDefaults.AuthenticationScheme) is null) return null;
        var result = await HttpContext.AuthenticateAsync(JwtBearerDefaults.AuthenticationScheme);
        // Come la policy RequireLogin: serve anche il ruolo emesso da AuthService, non un JWT qualunque firmato con la chiave.
        return result.Succeeded && result.Principal is { } principal && principal.IsInRole(SecurityDefaults.AuthenticatedRole) ? principal : null;
    }

    /// <summary>Cultura della richiesta, risolta da Accept-Language via UseRequestLocalization. Nei service (che non ereditano dalla base) si usa direttamente <see cref="CultureInfo.CurrentCulture"/>.</summary>
    protected CultureInfo CurrentCulture => CultureInfo.CurrentCulture;

    /// <summary>Codice lingua a due lettere della richiesta (es. <c>"it"</c>), la forma a cui sono ridotte le culture supportate.</summary>
    protected string CurrentLanguage => CultureInfo.CurrentCulture.TwoLetterISOLanguageName;
}
