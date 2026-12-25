using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Backend.Models.Configuration;

namespace Backend.Security;

/// <summary>Revoca dei JWT per sessione: un token non si può ritirare, ma si può rifiutare al prossimo uso. La cancellazione
/// dell'account (<c>DELETE /me/data</c>) chiama <see cref="RevokeAsync"/>; il middleware JWT chiede <see cref="IsRevokedAsync"/> a ogni
/// token firmato e non scaduto. Il default dell'Engine è <see cref="MemorySessionRevocation"/> (per istanza); un progetto con più
/// istanze del backend registra la propria implementazione (es. su Redis) nel blocco "SERVIZI APPLICATIVI" di <c>Program.cs</c>,
/// e vince sul default (<c>TryAddSingleton</c>).</summary>
public interface ISessionRevocation
{
    /// <summary>Respinge da ora ogni token della sessione di <paramref name="user"/> emesso fino a questo istante.</summary>
    Task RevokeAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default);

    /// <summary>True se la sessione di <paramref name="user"/> è stata revocata dopo l'emissione del suo token. Chiamato a ogni
    /// richiesta autenticata: <see cref="ValueTask{TResult}"/> perché una risposta da cache non allochi.</summary>
    ValueTask<bool> IsRevokedAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default);
}

/// <summary>Chiavi condivise da ogni implementazione di <see cref="ISessionRevocation"/>; i nomi dei claim sono in <see cref="SessionClaims"/>.</summary>
public static class SessionRevocation
{
    /// <summary>Chiave della sessione di <paramref name="user"/>: il payload di sessione (claim <see cref="SessionClaims.Session"/>),
    /// per contratto deterministico per utente (solo dati identificativi), quindi uguale per due login dello stesso utente.
    /// Il payload entra in forma canonica (<see cref="CanonicalPayload"/>), non come stringa grezza: un token emesso da una versione
    /// che scriveva le proprietà in un altro ordine o i campi <c>null</c> ha la stessa chiave di uno emesso oggi, e una revoca copre
    /// entrambi. <c>null</c> senza payload: nulla da revocare.</summary>
    public static string? SessionKey(ClaimsPrincipal user)
    {
        // Con un identificativo stabile (ISessionSubject) la chiave è l'utente, qualunque cosa dica il resto del payload.
        var subject = user.FindFirst(SessionClaims.Subject)?.Value;
        if (!string.IsNullOrEmpty(subject)) return $"session-revoked:subject:{subject}";
        var session = user.FindFirst(SessionClaims.Session)?.Value;
        return string.IsNullOrEmpty(session) ? null : $"session-revoked:{CanonicalPayload(session)}";
    }

    /// <summary>Un utente indicato dal solo identificativo stabile (<see cref="ISessionSubject"/>), da passare a
    /// <see cref="ISessionRevocation.RevokeAsync"/> per chiudere le sessioni di un ALTRO utente (un ban, un cambio di ruolo, un account
    /// disattivato): <c>await revocation.RevokeAsync(SessionRevocation.ForSubject(id), ct)</c>. Vale per i token che portano
    /// <see cref="SessionClaims.Subject"/>, cioè con un payload che implementa <see cref="ISessionSubject"/>.</summary>
    public static ClaimsPrincipal ForSubject(string subject)
    {
        ArgumentException.ThrowIfNullOrEmpty(subject);
        return new ClaimsPrincipal(new ClaimsIdentity([new Claim(SessionClaims.Subject, subject)]));
    }

    /// <summary>Forma canonica di un payload di sessione: proprietà in ordine ordinale a ogni livello, proprietà <c>null</c> tolte
    /// (come le omette <see cref="Backend.Engine.EngineJson.Web"/>), elementi degli array nel loro ordine, poi riscritto con
    /// <see cref="Backend.Engine.EngineJson.Web"/>. Le maiuscole dei nomi e il tipo dei valori restano quelli del token: un enum scritto
    /// come numero da una versione e come stringa da un'altra dà due chiavi diverse. Un claim che non è JSON valido resta com'è.</summary>
    public static string CanonicalPayload(string payload)
    {
        JsonNode? node;
        try { node = JsonNode.Parse(payload); }
        catch (JsonException) { return payload; }
        return Canonical(node)?.ToJsonString(Backend.Engine.EngineJson.Web) ?? "null";
    }

    private static JsonNode? Canonical(JsonNode? node) => node switch
    {
        JsonObject obj => new JsonObject(obj
            .Where(p => p.Value is not null)
            .OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => KeyValuePair.Create(p.Key, Canonical(p.Value)))),
        JsonArray array => new JsonArray(array.Select(Canonical).ToArray()),
        null => null,
        _ => node.DeepClone(),
    };

    /// <summary>True se il token di <paramref name="user"/> è stato revocato dopo l'emissione: il suo login (<see cref="LoginRevocation"/>)
    /// o tutta la sessione (<see cref="ISessionRevocation"/>). Lo stesso controllo del middleware JWT, per chi lo ripete a metà di
    /// una richiesta già autenticata (un rinnovo, un upload ancora in arrivo): una revoca scritta nel frattempo lo rende vero.</summary>
    public static async ValueTask<bool> IsRevokedAsync(LoginRevocation? logins, ISessionRevocation? sessions, ClaimsPrincipal user,
        CancellationToken cancellationToken = default) =>
        (logins?.IsRevoked(user) ?? false)
        || (sessions is not null && await sessions.IsRevokedAsync(user, cancellationToken));

    /// <summary>Istante di emissione del token di <paramref name="user"/> (secondi Unix), o <c>null</c> se il claim manca o non è
    /// un numero: un token che non dice quando è nato non può dimostrare di essere successivo a una revoca.</summary>
    public static long? LoginTime(ClaimsPrincipal user) => SessionClaims.ReadLong(user, SessionClaims.LoginTime);

    /// <summary>Istante di emissione in millisecondi: da <see cref="SessionClaims.LoginTimeMs"/>, o dall'inizio del secondo di <see cref="SessionClaims.LoginTime"/>
    /// per un token che ha solo quello: una revoca nello stesso secondo lo respinge. <c>null</c> se mancano entrambi.</summary>
    public static long? LoginTimeMs(ClaimsPrincipal user)
    {
        if (SessionClaims.ReadLong(user, SessionClaims.LoginTimeMs) is { } ms) return ms;
        return LoginTime(user) is { } seconds && seconds < long.MaxValue / 1000 ? seconds * 1000 : null;
    }

    /// <summary>True se il token di <paramref name="user"/> è nato non oltre <paramref name="revokedAtMs"/> (millisecondi Unix), quindi
    /// cade sotto quella revoca. Un token che non dice quando è nato non può dimostrare di essere successivo: true.</summary>
    public static bool IssuedNoLaterThan(ClaimsPrincipal user, long revokedAtMs) =>
        LoginTimeMs(user) is not { } issued || issued <= revokedAtMs;
}

/// <summary>Registro in memoria delle revoche per chiave: l'istante della revoca vive quanto un token (dopo, i token che copriva sono
/// scaduti da sé), e un token è revocato se è nato non oltre quell'istante. Il pezzo comune di <see cref="MemorySessionRevocation"/>
/// (chiave: la sessione) e <see cref="LoginRevocation"/> (chiave: il login).</summary>
internal sealed class RevocationLedger
{
    private readonly IMemoryCache _cache;
    private readonly TimeSpan _lifetime;
    private readonly TimeProvider _clock;

    public RevocationLedger(IMemoryCache cache, IOptions<SecurityOptions> security, TimeProvider clock)
    {
        _cache = cache;
        _clock = clock;
        // Un secondo di margine sulla durata di un token.
        _lifetime = TimeSpan.FromSeconds(security.Value.Token.ExpirationSeconds + 1);
    }

    /// <summary>Respinge da ora i token di <paramref name="key"/> emessi fino a questo istante.</summary>
    public void Revoke(string key) => _cache.Set(key, _clock.GetUtcNow().ToUnixTimeMilliseconds(), _lifetime);

    /// <summary>True se <paramref name="key"/> ha una revoca e il token di <paramref name="user"/> è nato non oltre.</summary>
    public bool IsRevoked(string? key, ClaimsPrincipal user) =>
        key is not null && _cache.TryGetValue(key, out long revokedAt) && SessionRevocation.IssuedNoLaterThan(user, revokedAt);
}

/// <summary>Default dell'Engine: registro in memoria (<see cref="IMemoryCache"/>), per istanza. Una voce vive quanto un token
/// (<see cref="TokenOptions.ExpirationSeconds"/>), dopo non serve più perché il token è scaduto da sé. Un riavvio la perde, e i
/// token emessi prima del riavvio tornano validi fino a scadenza; due istanze del backend non si vedono: lì serve un'altra
/// <see cref="ISessionRevocation"/>. Basta per un'istanza sola, anche dietro reverse proxy, e con frontend su un altro server:
/// la revoca vive dove si validano i token, nel backend.</summary>
public sealed class MemorySessionRevocation : ISessionRevocation
{
    private readonly RevocationLedger _ledger;

    /// <inheritdoc cref="MemorySessionRevocation"/>
    public MemorySessionRevocation(IMemoryCache cache, IOptions<SecurityOptions> security, TimeProvider? clock = null) =>
        _ledger = new RevocationLedger(cache, security, clock ?? TimeProvider.System);

    /// <inheritdoc />
    public Task RevokeAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        if (SessionRevocation.SessionKey(user) is { } key)
            _ledger.Revoke(key);
        return Task.CompletedTask;
    }

    /// <inheritdoc />
    public ValueTask<bool> IsRevokedAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default) =>
        ValueTask.FromResult(_ledger.IsRevoked(SessionRevocation.SessionKey(user), user));
}

/// <summary>Revoca di un solo login (logout da un dispositivo, <c>POST /session/logout</c>): i token di quel login emessi fino al logout,
/// rinnovati compresi (stesso <c>loginId</c>, o stesso <c>sessionStart</c> per i token che non lo hanno), sono respinti; gli altri login dello stesso utente restano validi. Una voce per logout, in memoria,
/// che vive quanto un token: dopo, i token di quel login sono scaduti da sé. Per istanza come <see cref="MemorySessionRevocation"/>:
/// un riavvio la perde.</summary>
public sealed class LoginRevocation
{
    private readonly RevocationLedger _ledger;

    /// <inheritdoc cref="LoginRevocation"/>
    public LoginRevocation(IMemoryCache cache, IOptions<SecurityOptions> security, TimeProvider? clock = null) =>
        _ledger = new RevocationLedger(cache, security, clock ?? TimeProvider.System);

    /// <summary>Respinge da ora i token del login di <paramref name="user"/>. False se il token non dice a quale login appartiene.</summary>
    public bool Revoke(ClaimsPrincipal user)
    {
        if (Key(user) is not { } key) return false;
        _ledger.Revoke(key);
        return true;
    }

    /// <summary>True se il token di <paramref name="user"/> è nato prima del logout del suo login. Il login si riconosce dal suo
    /// <c>loginId</c>; un token senza (emesso prima) dal <c>sessionStart</c> al secondo, e un nuovo login nello stesso secondo nasce dopo e passa.</summary>
    public bool IsRevoked(ClaimsPrincipal user) => _ledger.IsRevoked(Key(user), user);

    private static string? Key(ClaimsPrincipal user)
    {
        // Login con il suo id (token emessi da questa versione in poi): due login dello stesso utente nello stesso secondo restano distinti.
        var loginId = user.FindFirst(SessionClaims.LoginId)?.Value;
        if (!string.IsNullOrEmpty(loginId))
            return SessionRevocation.SessionKey(user) is { } withId ? $"login-revoked:id:{loginId}:{withId}" : null;
        // Token di prima, senza id: inizio sessione al secondo più payload.
        var start = user.FindFirst(SessionClaims.SessionStart)?.Value;
        return string.IsNullOrEmpty(start) || SessionRevocation.SessionKey(user) is not { } session ? null : $"login-revoked:{start}:{session}";
    }
}
