using System.Globalization;
using System.Security.Claims;

namespace Backend.Security;

/// <summary>I claim che l'Engine scrive nei JWT di login e rilegge per rinnovo e revoca, in un posto solo: chi emette
/// (<c>AuthService</c>) e chi controlla (<see cref="SessionRevocation"/>, <see cref="LoginRevocation"/>) parlano degli stessi nomi.</summary>
public static class SessionClaims
{
    /// <summary>Payload di sessione del progetto (JSON), vedi <see cref="SessionPayload"/>.</summary>
    public const string Session = "session";

    /// <summary>Identificativo stabile dell'utente, scritto al login quando il payload implementa <see cref="ISessionSubject"/> e riportato
    /// a ogni rinnovo: è la chiave della revoca (<see cref="SessionRevocation.SessionKey"/>) al posto del payload intero. Un token che
    /// non lo ha ricade sul payload.</summary>
    public const string Subject = "sessionSubject";

    /// <summary>Istante di emissione del token (secondi Unix).</summary>
    public const string LoginTime = "loginTime";

    /// <summary>Istante di emissione in millisecondi Unix, accanto a <see cref="LoginTime"/>: una revoca e un login nello stesso secondo restano distinti.</summary>
    public const string LoginTimeMs = "loginTimeMs";

    /// <summary>Istante del login originale (secondi Unix): resta uguale a ogni rinnovo e fissa il tetto di durata (<c>TokenOptions.MaxSessionSeconds</c>).</summary>
    public const string SessionStart = "sessionStart";

    /// <summary>Identificativo casuale del login, scritto al login e riportato a ogni rinnovo: distingue due login dello stesso utente
    /// nati nello stesso secondo, che <see cref="SessionStart"/> da solo confonderebbe (logout di un dispositivo, <see cref="LoginRevocation"/>).
    /// Un token che non lo ha resta valido e ricade sulla chiave di prima.</summary>
    public const string LoginId = "loginId";

    /// <summary>Il valore intero del claim <paramref name="type"/>, o <c>null</c> se manca o non è un numero naturale.</summary>
    public static long? ReadLong(ClaimsPrincipal user, string type) =>
        long.TryParse(user.FindFirst(type)?.Value, NumberStyles.None, CultureInfo.InvariantCulture, out var value) ? value : null;

    /// <summary>Il claim <paramref name="type"/> letto come secondi Unix, o <c>null</c> se manca o è fuori dalle date rappresentabili.</summary>
    public static DateTimeOffset? ReadUnix(ClaimsPrincipal user, string type) =>
        ReadLong(user, type) is { } seconds and > 0 and < 253402300799 ? DateTimeOffset.FromUnixTimeSeconds(seconds) : null;
}
