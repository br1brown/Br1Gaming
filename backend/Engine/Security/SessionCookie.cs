using System.Text.Json;

namespace Backend.Security;

/// <summary>Stato della sessione restituito al browser al login e al rinnovo: il payload di sessione del progetto (<c>SessionInfo</c>)
/// e la scadenza del token in millisecondi Unix. Il token resta nel cookie HttpOnly, fuori dalla portata degli script.</summary>
public sealed record SessionState(JsonElement Session, long ExpiresAt);

/// <summary>Il cookie che porta il JWT nel browser: HttpOnly, Secure, SameSite=Strict, prefisso <c>__Host-</c> (niente Domain, Path=/).</summary>
public static class SessionCookie
{
    /// <summary>Nome del cookie, uguale in ogni sito.</summary>
    public const string Name = "__Host-session";

    /// <summary>Scrive il token, con la scadenza del token: oltre, il browser lo scarta da sé.</summary>
    public static void Write(HttpResponse response, string token, DateTimeOffset expires) =>
        response.Cookies.Append(Name, token, Options(expires));

    /// <summary>Toglie il cookie dal browser.</summary>
    public static void Delete(HttpResponse response) => response.Cookies.Delete(Name, Options(null));

    /// <summary>Il token del cookie, se la richiesta ne porta uno e parte da una pagina del sito.</summary>
    public static string? Read(HttpRequest request) =>
        request.Cookies.TryGetValue(Name, out var token) && !string.IsNullOrEmpty(token) && IsSameOrigin(request) ? token : null;

    /// <summary>Fetch Metadata: <c>false</c> per una richiesta da un altro sito, anche dello stesso dominio registrabile. <c>Sec-Fetch-Site</c>
    /// assente (browser vecchio, client non browser) vale come stessa origine: SameSite=Strict resta la prima difesa.</summary>
    public static bool IsSameOrigin(HttpRequest request)
    {
        var site = request.Headers["Sec-Fetch-Site"];
        return site.Count == 0 || (site.Count == 1 && site[0] == "same-origin");
    }

    private static CookieOptions Options(DateTimeOffset? expires) => new()
    {
        HttpOnly = true,
        Secure = true,          // anche su http://localhost: i browser lo trattano come contesto sicuro
        SameSite = SameSiteMode.Strict,
        Path = "/",
        Expires = expires,
        IsEssential = true,
    };
}
