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
    private readonly LoginRevocation? _logins;

    /// <summary>Legge signing key e durata token dalla configurazione; <paramref name="clock"/> è l'orologio di emissione (di serie quello di sistema),
    /// <paramref name="revocation"/> e <paramref name="logins"/> servono al rinnovo e a <see cref="RevokeOtherSessionsAsync"/>, che ricontrollano
    /// la revoca dopo aver preparato il token nuovo.</summary>
    public AuthService(IOptions<SecurityOptions> options, TimeProvider? clock = null, ISessionRevocation? revocation = null,
        LoginRevocation? logins = null)
    {
        _revocation = revocation;
        _logins = logins;
        var tokenOpts = options.Value.Token;
        _signingKey = tokenOpts.GetSigningKey();
        _expirationSeconds = tokenOpts.ExpirationSeconds;
        _maxSessionSeconds = tokenOpts.MaxSessionSeconds;
        _clock = clock ?? TimeProvider.System;
    }

    /// <summary>Login riuscito: token nel cookie della risposta, stato della sessione da restituire al browser. Una richiesta da un altro sito
    /// riceve 403: nessuna pagina esterna fa entrare il visitatore in un account (login CSRF).</summary>
    public SessionState SignIn(HttpResponse response, IEnumerable<Claim> claims)
    {
        if (!SessionCookie.IsSameOrigin(response.HttpContext.Request)) throw new ForbiddenException();
        return Deliver(response, Issue(claims, null, null));
    }

    /// <summary>Login riuscito, dal payload di sessione e dai ruoli di dominio: nel token il claim <see cref="SessionClaims.Session"/> e un
    /// <see cref="ClaimTypes.Role"/> per ruolo, così <c>[Authorize(Roles = …)]</c> li vede e il rinnovo li riporta. Stesse regole di
    /// <see cref="SignIn(HttpResponse, IEnumerable{Claim})"/>.</summary>
    public SessionState SignIn<TSession>(HttpResponse response, TSession session, IEnumerable<string> roles)
    {
        var claims = roles.Select(role => new Claim(ClaimTypes.Role, role)).Prepend(SessionPayload.Claim(session));
        // L'identificativo stabile dell'utente, se il payload lo dichiara: è la chiave della revoca (SessionRevocation.SessionKey).
        if (session is ISessionSubject { SessionSubject: { Length: > 0 } subject })
            claims = claims.Append(new Claim(SessionClaims.Subject, subject));
        return SignIn(response, claims);
    }

    /// <summary>Stato della sessione del token già validato, senza rinnovarlo: payload di sessione e scadenza del token.</summary>
    public static SessionState Describe(ClaimsPrincipal user)
    {
        using var session = JsonDocument.Parse(user.FindFirst(SessionClaims.Session)?.Value ?? "null");
        var expires = SessionClaims.ReadUnix(user, JwtRegisteredClaimNames.Exp) ?? DateTimeOffset.UnixEpoch;
        return new SessionState(session.RootElement.Clone(), expires.ToUnixTimeMilliseconds());
    }

    /// <summary>Toglie il cookie della sessione dal browser (logout, cancellazione dei dati).</summary>
    public void SignOut(HttpResponse response) => SessionCookie.Delete(response);

    /// <summary>Rinnovo: token nuovo nel cookie, con gli stessi claim di dominio (sessione e ruoli) e una nuova scadenza, mai oltre
    /// <see cref="TokenOptions.MaxSessionSeconds"/> dal login originale (<c>sessionStart</c>, o <c>loginTime</c> per i token che non lo hanno).
    /// <c>null</c> a tetto raggiunto: serve un nuovo login. Una revoca scritta mentre il rinnovo era in corso (il token vecchio è stato
    /// autenticato prima) lancia <see cref="UnauthorizedException"/> e il cookie non cambia: il token nuovo nascerebbe dopo la revoca e
    /// le sopravvivrebbe.</summary>
    public async Task<SessionState?> RefreshAsync(ClaimsPrincipal user, HttpResponse response, CancellationToken cancellationToken = default)
    {
        if (RefreshToken(user, null) is not { } issued) return null;
        // Dopo l'emissione: una revoca scritta da qui in poi copre anche il token nuovo (è nato prima), una scritta fra
        // l'autenticazione e qui copre il vecchio, e lo si vede adesso.
        if (await SessionRevocation.IsRevokedAsync(_logins, _revocation, user, cancellationToken))
            throw new UnauthorizedException();
        return Deliver(response, issued);
    }

    private (string Token, DateTimeOffset Expires, string? Session)? RefreshToken(ClaimsPrincipal user, long? minLoginTimeMs)
    {
        var now = _clock.GetUtcNow();
        var start = SessionClaims.ReadUnix(user, SessionClaims.SessionStart) ?? SessionClaims.ReadUnix(user, SessionClaims.LoginTime) ?? now;
        // Un inizio sessione nel futuro (anche vicino all'anno 9999) vale adesso.
        if (start > now) start = now;
        var cap = start.AddSeconds(_maxSessionSeconds);
        // Tetto raggiunto, o la scadenza attuale è già al tetto: null, serve un nuovo login.
        if (now >= cap || (SessionClaims.ReadUnix(user, JwtRegisteredClaimNames.Exp) is { } currentExpiry && cap <= currentExpiry)) return null;

        // Solo i claim di dominio e l'id del login: ruolo "Authenticated", loginTime(Ms) e sessionStart li riscrive Issue.
        var claims = user.Claims
            .Where(c => c.Type == SessionClaims.Session
                || c.Type == SessionClaims.LoginId
                || c.Type == SessionClaims.Subject
                || (c.Type == ClaimTypes.Role && c.Value != SecurityDefaults.AuthenticatedRole))
            .Select(c => new Claim(c.Type, c.Value));
        return Issue(claims, start, minLoginTimeMs);
    }

    /// <summary>Chiude tutte le altre sessioni dell'utente (cambio password, «esci dagli altri dispositivi») e mette nel cookie un token nuovo per
    /// chi la chiede, nello stesso login. <c>null</c> se il login ha raggiunto il tetto di durata: serve un nuovo login.</summary>
    public async Task<SessionState?> RevokeOtherSessionsAsync(ClaimsPrincipal user, HttpResponse response, CancellationToken cancellationToken = default)
    {
        var revocation = _revocation ?? throw new InvalidOperationException("Nessuna ISessionRevocation registrata: il login è spento?");
        await revocation.RevokeAsync(user, cancellationToken);
        // La revoca ha scritto un istante non oltre `revokedAt`, dallo stesso orologio. Il token nuovo deve nascere dopo, e Issue lo
        // garantisce da sé: non dichiara mai meno di `revokedAt + 1`. Se l'orologio è ancora nello stesso millisecondo si cede il
        // thread per un millisecondo (timer di sistema, non un ciclo attivo), così il token non dichiara un istante futuro e una
        // revoca chiesta subito dopo lo copre. Con un orologio fermo (i test) resta `revokedAt + 1`. Non annullabile: le altre
        // sessioni sono già revocate, e chi l'ha chiesta deve ricevere il suo token nuovo.
        var revokedAt = _clock.GetUtcNow().ToUnixTimeMilliseconds();
        if (_clock.GetUtcNow().ToUnixTimeMilliseconds() <= revokedAt)
            await Task.Delay(TimeSpan.FromMilliseconds(1), CancellationToken.None);
        if (RefreshToken(user, revokedAt + 1) is not { } issued) return null;
        // Dopo l'emissione, come nel rinnovo: un logout di questo login scritto nel frattempo (chiesto da un'altra scheda), o
        // un'altra revoca della sessione arrivata dopo la nostra (DELETE /me/data in corsa), lascerebbero vivo il token nuovo,
        // che nasce dopo di loro. La sessione si chiede per un token nato subito dopo la nostra revoca: la nostra non lo copre, una
        // successiva sì. In quel caso 401 e nessun cookie.
        if ((_logins?.IsRevoked(user) ?? false)
            || await revocation.IsRevokedAsync(WithLoginTimeMs(user, revokedAt + 1), CancellationToken.None))
            throw new UnauthorizedException();
        return Deliver(response, issued);
    }

    /// <summary>Gli stessi claim di <paramref name="user"/> con l'istante di emissione sostituito da <paramref name="loginTimeMs"/>.</summary>
    private static ClaimsPrincipal WithLoginTimeMs(ClaimsPrincipal user, long loginTimeMs)
    {
        var claims = user.Claims
            .Where(c => c.Type != SessionClaims.LoginTime && c.Type != SessionClaims.LoginTimeMs)
            .Select(c => new Claim(c.Type, c.Value))
            .Append(new Claim(SessionClaims.LoginTimeMs, loginTimeMs.ToString(System.Globalization.CultureInfo.InvariantCulture)))
            .Append(new Claim(SessionClaims.LoginTime, (loginTimeMs / 1000).ToString(System.Globalization.CultureInfo.InvariantCulture)));
        return new ClaimsPrincipal(new ClaimsIdentity(claims, user.Identity?.AuthenticationType));
    }

    private static SessionState Deliver(HttpResponse response, (string Token, DateTimeOffset Expires, string? Session) issued)
    {
        SessionCookie.Write(response, issued.Token, issued.Expires);
        using var session = JsonDocument.Parse(issued.Session ?? "null");
        return new SessionState(session.RootElement.Clone(), issued.Expires.ToUnixTimeMilliseconds());
    }

    /// <summary>Genera un token JWT firmato col ruolo "Authenticated" (richiesto dalla policy RequireLogin) più claim opzionali, non validati qui: il chiamante ne è responsabile.
    /// Per un client che non è il browser del sito (un'app, uno script), che lo manda nell'header <c>Authorization: Bearer</c>; al browser lo dà <see cref="SignIn"/>.
    /// <paramref name="sessionStart"/> è l'istante del login originale (di serie: adesso); la scadenza non va oltre <c>MaxSessionSeconds</c> da lì.</summary>
    public string GenerateToken(IEnumerable<Claim>? additionalClaims = null, DateTimeOffset? sessionStart = null) =>
        Issue(additionalClaims, sessionStart, null).Token;

    /// <summary><paramref name="minLoginTimeMs"/>: l'istante di emissione dichiarato non va sotto (dopo una revoca). Vale solo per
    /// <c>loginTime(Ms)</c>: <c>nbf</c> e <c>iat</c> restano adesso, o un <c>nbf</c> nel futuro farebbe respingere il token.</summary>
    private (string Token, DateTimeOffset Expires, string? Session) Issue(IEnumerable<Claim>? additionalClaims, DateTimeOffset? sessionStart, long? minLoginTimeMs)
    {
        var now = _clock.GetUtcNow();
        var start = sessionStart is { } given && given <= now ? given : now;
        var loginTimeMs = Math.Max(now.ToUnixTimeMilliseconds(), minLoginTimeMs ?? long.MinValue);
        var claims = new List<Claim>
        {
            new(ClaimTypes.Role, SecurityDefaults.AuthenticatedRole),
            // Istante di emissione: SessionRevocation respinge i token emessi prima di una revoca.
            new(SessionClaims.LoginTime, (loginTimeMs / 1000).ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new(SessionClaims.LoginTimeMs, loginTimeMs.ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new(SessionClaims.SessionStart, start.ToUnixTimeSeconds().ToString(System.Globalization.CultureInfo.InvariantCulture))
        };

        if (additionalClaims != null)
            claims.AddRange(additionalClaims);
        // Un login nuovo (nessun inizio sessione dato) riceve il suo id; un rinnovo riporta quello che aveva, e un token di prima
        // che non l'aveva resta senza, così il suo logout continua a coprire anche i token già emessi di quel login.
        if (sessionStart is null && !claims.Any(c => c.Type == SessionClaims.LoginId))
            claims.Add(new Claim(SessionClaims.LoginId, Guid.NewGuid().ToString("N")));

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
        return (tokenHandler.WriteToken(token), expires, claims.FirstOrDefault(c => c.Type == SessionClaims.Session)?.Value);
    }
}
