using System.Globalization;
using System.Security.Claims;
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

/// <summary>Chiavi e claim condivisi da ogni implementazione di <see cref="ISessionRevocation"/>.</summary>
public static class SessionRevocation
{
    /// <summary>Claim con l'istante di emissione del token (secondi Unix), scritto da <c>AuthService.GenerateToken</c>.</summary>
    public const string LoginTimeClaimType = "loginTime";

    /// <summary>Chiave della sessione di <paramref name="user"/>: il payload di sessione (claim <see cref="SecurityDefaults.SessionClaimType"/>),
    /// per contratto deterministico per utente (solo dati identificativi), quindi uguale per due login dello stesso utente.
    /// <c>null</c> senza payload: nulla da revocare.</summary>
    public static string? SessionKey(ClaimsPrincipal user)
    {
        var session = user.FindFirst(SecurityDefaults.SessionClaimType)?.Value;
        return string.IsNullOrEmpty(session) ? null : $"session-revoked:{session}";
    }

    /// <summary>Istante di emissione del token di <paramref name="user"/> (secondi Unix), o <c>null</c> se il claim manca o non è
    /// un numero: un token che non dice quando è nato non può dimostrare di essere successivo a una revoca.</summary>
    public static long? LoginTime(ClaimsPrincipal user)
    {
        var raw = user.FindFirst(LoginTimeClaimType)?.Value;
        return long.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var t) ? t : null;
    }

    /// <summary>Claim con l'istante di emissione in millisecondi Unix, accanto a <see cref="LoginTimeClaimType"/>: una revoca e un login nello stesso secondo restano distinti.</summary>
    public const string LoginTimeMsClaimType = "loginTimeMs";

    /// <summary>Istante di emissione in millisecondi: da <see cref="LoginTimeMsClaimType"/>, o dall'inizio del secondo di <see cref="LoginTimeClaimType"/>
    /// per un token che ha solo quello: una revoca nello stesso secondo lo respinge. <c>null</c> se mancano entrambi.</summary>
    public static long? LoginTimeMs(ClaimsPrincipal user)
    {
        var raw = user.FindFirst(LoginTimeMsClaimType)?.Value;
        if (long.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var ms)) return ms;
        return LoginTime(user) is { } seconds && seconds < long.MaxValue / 1000 ? seconds * 1000 : null;
    }
}

/// <summary>Default dell'Engine: registro in memoria (<see cref="IMemoryCache"/>), per istanza. Una voce vive quanto un token
/// (<see cref="TokenOptions.ExpirationSeconds"/>), dopo non serve più perché il token è scaduto da sé. Un riavvio la perde, e i
/// token emessi prima del riavvio tornano validi fino a scadenza; due istanze del backend non si vedono: lì serve un'altra
/// <see cref="ISessionRevocation"/>. Basta per un'istanza sola, anche dietro reverse proxy, e con frontend su un altro server:
/// la revoca vive dove si validano i token, nel backend.</summary>
public sealed class MemorySessionRevocation : ISessionRevocation
{
    private readonly IMemoryCache _cache;
    private readonly TimeSpan _lifetime;
    private readonly TimeProvider _clock;

    /// <inheritdoc cref="MemorySessionRevocation"/>
    public MemorySessionRevocation(IMemoryCache cache, IOptions<SecurityOptions> security, TimeProvider? clock = null)
    {
        _cache = cache;
        _clock = clock ?? TimeProvider.System;
        // Un secondo di margine sulla durata di un token.
        _lifetime = TimeSpan.FromSeconds(security.Value.Token.ExpirationSeconds + 1);
    }

    /// <inheritdoc />
    public Task RevokeAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        var key = SessionRevocation.SessionKey(user);
        if (key is not null)
            _cache.Set(key, _clock.GetUtcNow().ToUnixTimeMilliseconds(), _lifetime);
        return Task.CompletedTask;
    }

    /// <inheritdoc />
    public ValueTask<bool> IsRevokedAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        var key = SessionRevocation.SessionKey(user);
        if (key is null || !_cache.TryGetValue(key, out long revokedAt)) return ValueTask.FromResult(false);
        var loginTime = SessionRevocation.LoginTimeMs(user);
        return ValueTask.FromResult(loginTime is null || loginTime <= revokedAt);
    }
}

/// <summary>Revoca di un solo login (logout da un dispositivo, <c>POST /session/logout</c>): i token di quel login emessi fino al logout,
/// rinnovati compresi (stesso <c>sessionStart</c>), sono respinti; gli altri login dello stesso utente restano validi. Una voce per logout, in memoria,
/// che vive quanto un token: dopo, i token di quel login sono scaduti da sé. Per istanza come <see cref="MemorySessionRevocation"/>:
/// un riavvio la perde.</summary>
public sealed class LoginRevocation
{
    private readonly IMemoryCache _cache;
    private readonly TimeSpan _lifetime;
    private readonly TimeProvider _clock;

    /// <inheritdoc cref="LoginRevocation"/>
    public LoginRevocation(IMemoryCache cache, IOptions<SecurityOptions> security, TimeProvider? clock = null)
    {
        _cache = cache;
        _clock = clock ?? TimeProvider.System;
        _lifetime = TimeSpan.FromSeconds(security.Value.Token.ExpirationSeconds + 1);
    }

    /// <summary>Respinge da ora i token del login di <paramref name="user"/>. False se il token non dice a quale login appartiene.</summary>
    public bool Revoke(ClaimsPrincipal user)
    {
        if (Key(user) is not { } key) return false;
        _cache.Set(key, _clock.GetUtcNow().ToUnixTimeMilliseconds(), _lifetime);
        return true;
    }

    /// <summary>True se il token di <paramref name="user"/> è nato prima del logout del suo login. Un nuovo login nello stesso secondo
    /// ha lo stesso <c>sessionStart</c>, ma nasce dopo e passa.</summary>
    public bool IsRevoked(ClaimsPrincipal user)
    {
        if (Key(user) is not { } key || !_cache.TryGetValue(key, out long revokedAt)) return false;
        return SessionRevocation.LoginTimeMs(user) is not { } issued || issued <= revokedAt;
    }

    private static string? Key(ClaimsPrincipal user)
    {
        var start = user.FindFirst(Backend.Services.AuthService.SessionStartClaimType)?.Value;
        return string.IsNullOrEmpty(start) || SessionRevocation.SessionKey(user) is not { } session ? null : $"login-revoked:{start}:{session}";
    }
}
