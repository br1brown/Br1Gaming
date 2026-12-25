using System.Collections.Concurrent;
using System.Security.Claims;
using Microsoft.Extensions.Caching.Memory;

namespace Backend.Security;

/// <summary>Lo stato di un account che conta per le sue sessioni, come lo legge <see cref="CachedSessionRevocation"/> dallo store del progetto.</summary>
/// <param name="Enabled">Falso = account disabilitato: ogni suo token è respinto, qualunque sia la data.</param>
/// <param name="ValidFrom">I token emessi fino a questo istante (compreso) non valgono più; <c>null</c> = nessuna revoca.</param>
public sealed record AccountSessionState(bool Enabled, DateTimeOffset? ValidFrom);

/// <summary>Revoca su database del progetto: chi la estende dice dove sta lo stato (tre metodi: <see cref="AccountKey"/>, <see cref="LoadStateAsync"/>,
/// <see cref="SaveValidFromAsync"/>), qui ci sono cache, confronto con l'emissione e rifiuto dei token senza account. Lo stato di un account resta
/// in cache per <see cref="CacheDuration"/>, così lo store si legge al più una volta per account in quella finestra; <see cref="Forget"/> lo fa rileggere subito.
/// Si registra in <c>Program.cs</c> ("SERVIZI APPLICATIVI") e vince sul default; con un database del progetto lo stato si legge con la sua <c>IDbContextFactory</c>.</summary>
public abstract class CachedSessionRevocation : ISessionRevocation
{
    private sealed record Cached(AccountSessionState? State);

    private readonly IMemoryCache _cache;
    private readonly TimeProvider _clock;
    // Un numero per account, incrementato da Forget: una lettura iniziata prima di una revoca e finita dopo non rimette in cache
    // lo stato vecchio (altrimenti la revoca resterebbe invisibile fino a CacheDuration).
    private readonly ConcurrentDictionary<string, int> _epoch = new();

    /// <summary>Quanto resta in cache lo stato di un account.</summary>
    public virtual TimeSpan CacheDuration => TimeSpan.FromSeconds(30);

    /// <inheritdoc cref="CachedSessionRevocation"/>
    protected CachedSessionRevocation(IMemoryCache cache, TimeProvider? clock = null)
    {
        _cache = cache;
        _clock = clock ?? TimeProvider.System;
    }

    /// <summary>L'identificativo dell'account del token (di solito <c>SessionInfo.UserId</c>), o <c>null</c> se dal payload di sessione
    /// non si risale a un account: il token è allora respinto (porta una sessione, ma non è di un account noto).</summary>
    protected abstract string? AccountKey(ClaimsPrincipal user);

    /// <summary>La stessa chiave di <see cref="AccountKey"/>, dall'identificativo di <see cref="SessionRevocation.ForSubject"/> (un altro
    /// utente, senza il suo token). Di serie è l'identificativo; si ridefinisce solo se <see cref="AccountKey"/> gli dà un'altra forma.</summary>
    protected virtual string? AccountKeyForSubject(string subject) => subject;

    /// <summary>Legge dallo store lo stato dell'account; <c>null</c> se non esiste più (i suoi token sono respinti). Chiamato solo a cache
    /// mancante: il risultato resta in cache per <see cref="CacheDuration"/>.</summary>
    protected abstract Task<AccountSessionState?> LoadStateAsync(string accountKey, CancellationToken cancellationToken);

    /// <summary>Scrive nello store che i token di <paramref name="accountKey"/> emessi fino a <paramref name="validFrom"/> non valgono più.
    /// Un account inesistente non è un errore: nulla da scrivere.</summary>
    protected abstract Task SaveValidFromAsync(string accountKey, DateTimeOffset validFrom, CancellationToken cancellationToken);

    /// <summary>"Esci da tutti i dispositivi" per l'account di <paramref name="user"/>, o di <see cref="SessionRevocation.ForSubject"/>.</summary>
    /// <exception cref="InvalidOperationException">C'è una sessione ma nessun account a cui ricondurla: una revoca mancata non passa per riuscita.</exception>
    public Task RevokeAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        // Nessun payload di sessione: niente da revocare (come il default dell'Engine).
        if (SessionRevocation.SessionKey(user) is null) return Task.CompletedTask;
        var subject = user.FindFirst(SessionClaims.Subject)?.Value;
        var key = user.HasClaim(c => c.Type == SessionClaims.Session) || string.IsNullOrEmpty(subject)
            ? AccountKey(user)
            : AccountKeyForSubject(subject);
        return key is null
            ? throw new InvalidOperationException("Revoca non eseguita: dalla sessione non si risale a un account.")
            : RevokeAccountAsync(key, cancellationToken);
    }

    /// <summary>Fa cadere ogni sessione di <paramref name="accountKey"/> emessa fino ad adesso (cambio password, account disabilitato da un amministratore).</summary>
    public async Task RevokeAccountAsync(string accountKey, CancellationToken cancellationToken = default)
    {
        await SaveValidFromAsync(accountKey, _clock.GetUtcNow(), cancellationToken);
        Forget(accountKey);
    }

    /// <summary>Toglie dalla cache lo stato dell'account: da chiamare dopo ogni modifica che lo riguarda (abilitato, ValidFrom).</summary>
    public void Forget(string accountKey)
    {
        _epoch.AddOrUpdate(accountKey, 1, (_, n) => n + 1);
        _cache.Remove(CacheKey(accountKey));
    }

    /// <inheritdoc />
    public ValueTask<bool> IsRevokedAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        // Nessun payload di sessione: non è un login del progetto, niente da revocare (come il default dell'Engine).
        if (SessionRevocation.SessionKey(user) is null) return ValueTask.FromResult(false);
        if (AccountKey(user) is not { } key) return ValueTask.FromResult(true);

        // Stato in cache: risposta sincrona, nessuna lettura dello store.
        if (_cache.TryGetValue(CacheKey(key), out Cached? hit) && hit is not null)
            return ValueTask.FromResult(IsRevoked(hit.State, user));
        return LoadAndCheckAsync(key, user, cancellationToken);
    }

    private async ValueTask<bool> LoadAndCheckAsync(string key, ClaimsPrincipal user, CancellationToken cancellationToken)
    {
        var epoch = _epoch.GetValueOrDefault(key);
        var state = await LoadStateAsync(key, cancellationToken);
        // Se nel frattempo l'account è stato toccato (Forget), questo stato può essere vecchio: si usa ma non si conserva.
        if (_epoch.GetValueOrDefault(key) == epoch)
            _cache.Set(CacheKey(key), new Cached(state), CacheDuration);
        return IsRevoked(state, user);
    }

    private static bool IsRevoked(AccountSessionState? state, ClaimsPrincipal user)
    {
        if (state is null || !state.Enabled) return true;
        return state.ValidFrom is { } validFrom && SessionRevocation.IssuedNoLaterThan(user, validFrom.ToUnixTimeMilliseconds());
    }

    private static string CacheKey(string accountKey) => $"session-account:{accountKey}";
}
