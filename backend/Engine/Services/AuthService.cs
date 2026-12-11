using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Backend.Models;
using Backend.Models.Configuration;
using Backend.Security;

namespace Backend.Services;

/// <summary>Infrastruttura JWT del template: genera i token di login e li consegna al browser nel cookie HttpOnly (<see cref="SessionCookie"/>).
/// Non verifica credenziali (resta al chiamante); la validazione in ingresso è del middleware JWT Bearer (<c>SecurityExtensions.AddTemplateSecurity</c>).</summary>
public class AuthService
{
    private readonly SymmetricSecurityKey _signingKey;
    private readonly int _expirationSeconds;
    private readonly int _maxSessionSeconds;
    private readonly TimeProvider _clock;
    private readonly ISessionRevocation? _revocation;

    /// <summary>Legge signing key e durata token dalla configurazione; <paramref name="clock"/> è l'orologio di emissione (di serie quello di sistema),
    /// <paramref name="revocation"/> serve solo a <see cref="RevokeOtherSessionsAsync"/>.</summary>
    public AuthService(IOptions<SecurityOptions> options, TimeProvider? clock = null, ISessionRevocation? revocation = null)
    {
        _revocation = revocation;
        var tokenOpts = options.Value.Token;
        _signingKey = tokenOpts.GetSigningKey();
        _expirationSeconds = tokenOpts.ExpirationSeconds;
        _maxSessionSeconds = tokenOpts.MaxSessionSeconds;
        _clock = clock ?? TimeProvider.System;
    }

    /// <summary>Claim con l'istante del login originale (secondi Unix): resta uguale a ogni rinnovo e fissa il tetto di <c>ExpirationSeconds × 9,5</c>.</summary>
    public const string SessionStartClaimType = "sessionStart";

    /// <summary>Login riuscito: token nel cookie della risposta, stato della sessione da restituire al browser. Una richiesta da un altro sito
    /// riceve 403: nessuna pagina esterna fa entrare il visitatore in un account (login CSRF).</summary>
    public SessionState SignIn(HttpResponse response, IEnumerable<Claim> claims)
    {
        if (!SessionCookie.IsSameOrigin(response.HttpContext.Request)) throw new ForbiddenException();
        return Deliver(response, Issue(claims, null));
    }

    /// <summary>Stato della sessione del token già validato, senza rinnovarlo: payload di sessione e scadenza del token.</summary>
    public static SessionState Describe(ClaimsPrincipal user)
    {
        using var session = JsonDocument.Parse(user.FindFirst(SecurityDefaults.SessionClaimType)?.Value ?? "null");
        var expires = ReadUnix(user, JwtRegisteredClaimNames.Exp) ?? DateTimeOffset.UnixEpoch;
        return new SessionState(session.RootElement.Clone(), expires.ToUnixTimeMilliseconds());
    }

    /// <summary>Toglie il cookie della sessione dal browser (logout, cancellazione dei dati).</summary>
    public void SignOut(HttpResponse response) => SessionCookie.Delete(response);

    /// <summary>Rinnovo: token nuovo nel cookie, con gli stessi claim di dominio (sessione e ruoli) e una nuova scadenza, mai oltre
    /// <c>ExpirationSeconds × 9,5</c> dal login originale (<c>sessionStart</c>, o <c>loginTime</c> per i token che non lo hanno).
    /// <c>null</c> a tetto raggiunto: serve un nuovo login.</summary>
    public SessionState? Refresh(ClaimsPrincipal user, HttpResponse response) =>
        RefreshToken(user) is { } issued ? Deliver(response, issued) : null;

    private (string Token, DateTimeOffset Expires, string? Session)? RefreshToken(ClaimsPrincipal user)
    {
        var now = _clock.GetUtcNow();
        var start = ReadUnix(user, SessionStartClaimType) ?? ReadUnix(user, SessionRevocation.LoginTimeClaimType) ?? now;
        // Un inizio sessione nel futuro (anche vicino all'anno 9999) vale adesso.
        if (start > now) start = now;
        var cap = start.AddSeconds(_maxSessionSeconds);
        // Tetto raggiunto, o la scadenza attuale è già al tetto: null, serve un nuovo login.
        if (now >= cap || (ReadUnix(user, JwtRegisteredClaimNames.Exp) is { } currentExpiry && cap <= currentExpiry)) return null;

        // Solo i claim di dominio: ruolo "Authenticated", loginTime(Ms) e sessionStart li riscrive Issue.
        var claims = user.Claims
            .Where(c => c.Type == SecurityDefaults.SessionClaimType
                || (c.Type == ClaimTypes.Role && c.Value != SecurityDefaults.AuthenticatedRole))
            .Select(c => new Claim(c.Type, c.Value));
        return Issue(claims, start);
    }

    /// <summary>Chiude tutte le altre sessioni dell'utente (cambio password, «esci dagli altri dispositivi») e mette nel cookie un token nuovo per
    /// chi la chiede, nello stesso login. <c>null</c> se il login ha raggiunto il tetto di durata: serve un nuovo login.</summary>
    public async Task<SessionState?> RevokeOtherSessionsAsync(ClaimsPrincipal user, HttpResponse response, CancellationToken cancellationToken = default)
    {
        var revocation = _revocation ?? throw new InvalidOperationException("Nessuna ISessionRevocation registrata: il login è spento?");
        await revocation.RevokeAsync(user, cancellationToken);
        // Il token nuovo nasce dopo la revoca: nello stesso millisecondo sarebbe respinto anche lui.
        await Task.Delay(2, cancellationToken);
        return Refresh(user, response);
    }

    private static SessionState Deliver(HttpResponse response, (string Token, DateTimeOffset Expires, string? Session) issued)
    {
        SessionCookie.Write(response, issued.Token, issued.Expires);
        using var session = JsonDocument.Parse(issued.Session ?? "null");
        return new SessionState(session.RootElement.Clone(), issued.Expires.ToUnixTimeMilliseconds());
    }

    private static DateTimeOffset? ReadUnix(ClaimsPrincipal user, string type) =>
        long.TryParse(user.FindFirst(type)?.Value, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var seconds)
            && seconds is > 0 and < 253402300799
            ? DateTimeOffset.FromUnixTimeSeconds(seconds)
            : null;

    /// <summary>Genera un token JWT firmato col ruolo "Authenticated" (richiesto dalla policy RequireLogin) più claim opzionali, non validati qui: il chiamante ne è responsabile.
    /// Per un client che non è il browser del sito (un'app, uno script), che lo manda nell'header <c>Authorization: Bearer</c>; al browser lo dà <see cref="SignIn"/>.
    /// <paramref name="sessionStart"/> è l'istante del login originale (di serie: adesso); la scadenza non va oltre <c>MaxSessionSeconds</c> da lì.</summary>
    public string GenerateToken(IEnumerable<Claim>? additionalClaims = null, DateTimeOffset? sessionStart = null) =>
        Issue(additionalClaims, sessionStart).Token;

    private (string Token, DateTimeOffset Expires, string? Session) Issue(IEnumerable<Claim>? additionalClaims, DateTimeOffset? sessionStart)
    {
        var now = _clock.GetUtcNow();
        var start = sessionStart is { } given && given <= now ? given : now;
        var claims = new List<Claim>
        {
            new(ClaimTypes.Role, SecurityDefaults.AuthenticatedRole),
            // Istante di emissione: SessionRevocation respinge i token emessi prima di una revoca.
            new(SessionRevocation.LoginTimeClaimType, now.ToUnixTimeSeconds().ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new(SessionRevocation.LoginTimeMsClaimType, now.ToUnixTimeMilliseconds().ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new(SessionStartClaimType, start.ToUnixTimeSeconds().ToString(System.Globalization.CultureInfo.InvariantCulture))
        };

        if (additionalClaims != null)
            claims.AddRange(additionalClaims);

        // Al secondo intero, come il claim `exp`: cookie e stato restituito al browser scadono con il token.
        var expires = DateTimeOffset.FromUnixTimeSeconds(new[] { now.AddSeconds(_expirationSeconds), start.AddSeconds(_maxSessionSeconds) }.Min().ToUnixTimeSeconds());
        var tokenHandler = new JwtSecurityTokenHandler();
        var descriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            // `nbf` e `iat` dall'orologio registrato: altrimenti il gestore JWT userebbe quello di sistema.
            NotBefore = now.UtcDateTime,
            IssuedAt = now.UtcDateTime,
            Expires = expires.UtcDateTime,
            SigningCredentials = new SigningCredentials(_signingKey, SecurityAlgorithms.HmacSha256)
        };

        var token = tokenHandler.CreateToken(descriptor);
        return (tokenHandler.WriteToken(token), expires, claims.FirstOrDefault(c => c.Type == SecurityDefaults.SessionClaimType)?.Value);
    }
}
