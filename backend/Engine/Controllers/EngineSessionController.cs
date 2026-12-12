using Backend.Models;
using Backend.Security;
using Backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

/// <summary>Sessione corrente, dietro login e solo col login acceso. <c>GET /session</c>: lo stato della sessione del cookie, senza rinnovarla.
/// <c>POST /session/refresh</c>: token nuovo nel cookie con gli stessi claim e una
/// nuova scadenza; passati <c>ExpirationSeconds × 9,5</c> dal login risponde 403, non 401, così il client tiene la sessione ancora valida.
/// <c>POST /session/logout</c>: il login di questo dispositivo smette di valere anche sul server, e il cookie sparisce.</summary>
[Route("session")]
public sealed class EngineSessionController : EngineProtectedController
{
    private readonly AuthService _auth;
    private readonly LoginRevocation _logins;
    private readonly ISessionRevocation _sessions;

    /// <summary>Inietta il servizio JWT, le due revoche e il logger.</summary>
    public EngineSessionController(AuthService auth, LoginRevocation logins, ISessionRevocation sessions, ILogger<EngineSessionController> logger)
        : base(logger)
    {
        _auth = auth;
        _logins = logins;
        _sessions = sessions;
    }

    /// <summary>Stato della sessione corrente: il browser lo chiede all'avvio, per non fidarsi dello stato che ricorda.</summary>
    [HttpGet]
    public ActionResult<SessionState> Current() => Ok(AuthService.Describe(User));

    /// <summary>Token nuovo nel cookie per la sessione corrente, o 403 se il tetto di durata è raggiunto.</summary>
    [HttpPost("refresh")]
    public ActionResult<SessionState> Refresh() => Ok(_auth.Refresh(User, Response) ?? throw new ForbiddenException());

    /// <summary>Respinge da ora i token di questo login; gli altri dispositivi restano collegati.</summary>
    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        // Un token che non dice a quale login appartiene non si chiude da solo: si chiude tutta la sessione dell'utente.
        if (!_logins.Revoke(User)) await _sessions.RevokeAsync(User, ct);
        _auth.SignOut(Response);
        return NoContent();
    }
}
