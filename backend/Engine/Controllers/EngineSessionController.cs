using Backend.Models;
using Backend.Security;
using Backend.Services;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

/// <summary>Risposta di <c>POST /session/refresh</c>: il token rinnovato.</summary>
public sealed record SessionRefreshResult(string Token);

/// <summary>Sessione corrente, dietro login e solo col login acceso. <c>POST /session/refresh</c>: token nuovo con gli stessi claim e una nuova
/// scadenza; passati <c>ExpirationSeconds × 9,5</c> dal login risponde 403, non 401, così il client tiene la sessione ancora valida.
/// <c>POST /session/logout</c>: il login di questo dispositivo smette di valere anche sul server.</summary>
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

    /// <summary>Token nuovo per la sessione corrente, o 403 se il tetto di durata è raggiunto.</summary>
    [HttpPost("refresh")]
    public ActionResult<SessionRefreshResult> Refresh()
    {
        var token = _auth.Refresh(User) ?? throw new ForbiddenException();
        return Ok(new SessionRefreshResult(token));
    }

    /// <summary>Respinge da ora i token di questo login; gli altri dispositivi restano collegati.</summary>
    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        // Un token che non dice a quale login appartiene non si chiude da solo: si chiude tutta la sessione dell'utente.
        if (!_logins.Revoke(User)) await _sessions.RevokeAsync(User, ct);
        return NoContent();
    }
}
