using Microsoft.Extensions.Options;
using System.ComponentModel.DataAnnotations;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace Backend.Models.Configuration;

/// <summary>
/// Raccoglie tutta la configurazione di sicurezza letta da <c>global-settings.json</c>.
/// </summary>
public class SecurityOptions
{
    /// <summary>
    /// Configurazione delle API: chiavi ammesse e rate limiting.
    /// </summary>
    [ValidateObjectMembers]
    public ApiConfigOptions ApiConfig { get; set; } = new();

    /// <summary>
    /// Elenco degli origin consentiti per CORS.
    /// Se vuoto, la policy risultante permette qualsiasi origin.
    /// </summary>
    public string[] CorsOrigins { get; set; } = [];

    /// <summary>Header di sicurezza da security-headers.json, condivisi col frontend SSR. Il backend li applica a ogni risposta, tranne
    /// Content-Security-Policy (serve solo JSON); Strict-Transport-Security solo sulle richieste HTTPS.</summary>
    public Dictionary<string, string> Headers { get; set; } = new();

    /// <summary>
    /// Configurazione del token JWT usato per il login applicativo.
    /// </summary>
    [ValidateObjectMembers]
    public TokenOptions Token { get; set; } = new();

    /// <summary>Se true il sito sta dietro un reverse proxy sulla stessa macchina: gli script di deploy pubblicano le porte su 127.0.0.1.
    /// Il backend accetta X-Forwarded-For/Proto sempre dalla rete del proprio container (il Node SSR); dal gateway di quella rete,
    /// da cui passa un proxy dell'host verso una porta pubblicata, solo se è true.</summary>
    public bool BehindProxy { get; set; }

    /// <summary>Se il login JWT è attivo: lo decide <c>Features.Login</c>/<c>PublicLogin</c> all'avvio
    /// (Program.cs), non la sola chiave. Setter interno: non si legge dal JSON.</summary>
    public bool LoginEnabled { get; internal set; }
}

/// <summary>
/// Configurazione del token JWT del template.
/// </summary>
public class TokenOptions
{
    /// <summary>
    /// Chiave segreta usata per firmare i token JWT.
    /// </summary>
    public string SecretKey { get; set; } = "";

    /// <summary>
    /// Durata del token espressa in secondi.
    /// </summary>
    [Range(60, int.MaxValue)]
    public int ExpirationSeconds { get; set; } = 3000;

    /// <summary>Durata massima di una sessione dal login, rinnovi compresi (<c>POST /session/refresh</c>). Il browser avvisa
    /// <see cref="SessionWarningSeconds"/> prima della scadenza, e ogni «Resta connesso» dato all'avviso fa guadagnare almeno
    /// <c>ExpirationSeconds − 120 s</c>: il tetto <c>ExpirationSeconds + 10 × (ExpirationSeconds − 120 s)</c> lascia almeno dieci
    /// proroghe complete (WCAG 2.2.1, opzione «Extend»). Oltre le 20 ore vale 20 ore, che bastano da sole (eccezione delle 20 ore della
    /// stessa regola). Con i 50 minuti di serie 8 ore e 50. Non si configura; passato il tetto serve un nuovo login.</summary>
    public int MaxSessionSeconds =>
        (int)Math.Min(TwentyHoursSeconds, Math.Ceiling(ExpirationSeconds + 10.0 * Math.Max(0, ExpirationSeconds - SessionWarningSeconds)));

    /// <summary>Quanto prima della scadenza il browser mostra l'avviso con «Resta connesso» (<c>SessionExpiryNoticeService</c>, due minuti).</summary>
    private const int SessionWarningSeconds = 120;

    private const int TwentyHoursSeconds = 20 * 60 * 60;

    /// <summary>Segnaposto di <c>global-settings.local.example.json</c>: lungo abbastanza da passare il minimo di
    /// 32 byte, ma pubblico nel repo.</summary>
    private const string ExampleSecretKey = "INCOLLA-QUI-openssl-rand-base64-48";

    /// <summary>Perché <see cref="SecretKey"/> non può firmare i JWT, o null se può: vuota, con spazi o a capo ai bordi
    /// (rifiutata, non ripulita: firma byte per byte), uguale al segnaposto dell'esempio, sotto i 32 byte UTF-8 di
    /// HMAC-SHA256 (mai espansa, per non mascherare un segreto debole).</summary>
    public string? SecretKeyProblem()
    {
        if (string.IsNullOrEmpty(SecretKey))
            return "Security.Token.SecretKey è vuota: generane una con openssl rand -base64 48 in global-settings.local.json.";
        if (SecretKey != SecretKey.Trim())
            return "Security.Token.SecretKey inizia o finisce con spazi o a capo: vanno tolti, la chiave firma i JWT byte per byte.";
        if (SecretKey == ExampleSecretKey)
            return "Security.Token.SecretKey è ancora il segnaposto dell'esempio, pubblico nel repo: generane una con openssl rand -base64 48.";
        var bytes = Encoding.UTF8.GetByteCount(SecretKey);
        if (bytes < 32)
            return $"Security.Token.SecretKey è più corta di 32 byte ({bytes}, HMAC-SHA256): generane una con openssl rand -base64 48.";
        return null;
    }

    /// <summary>Costruisce la chiave simmetrica per JWT. Lancia se la chiave non è valida (<see cref="SecretKeyProblem"/>):
    /// all'avvio lo ha già controllato <c>FeaturesOptions.EnsureRequirements</c>, qui resta la guardia per chi la chiama a login spento.</summary>
    public SymmetricSecurityKey GetSigningKey()
        => SecretKeyProblem() is { } problem
            ? throw new InvalidOperationException(problem)
            : new SymmetricSecurityKey(Encoding.UTF8.GetBytes(SecretKey));
}
