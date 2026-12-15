namespace Backend.Models.Configuration;

/// <summary>Funzioni opzionali accese dal progetto (§ <c>Features</c> di global-settings.json, voce assente =
/// spenta). Il flag è l'interruttore, la configurazione in global-settings.local.json il requisito: acceso
/// senza configurazione, il server non parte. Il frontend legge gli stessi flag a compilazione.</summary>
public class FeaturesOptions
{
    /// <summary>Login riservato (amministratori): nessun link in navbar, nessuna sezione nella Privacy Policy.</summary>
    public bool Login { get; set; }

    /// <summary>Login pubblico: link in navbar e sezione nella Privacy Policy. Vince su <see cref="Login"/>, che non serve accendere.</summary>
    public bool PublicLogin { get; set; }

    /// <summary>Invio email: richiede <c>Mail.Host</c> e <c>Mail.FromAddress</c>.</summary>
    public bool Mail { get; set; }

    /// <summary>Segnalazione errori via webhook: richiede <c>ErrorReporting.WebhookUrl</c>.</summary>
    public bool ErrorReporting { get; set; }

    /// <summary>Il sito raccoglie dati personali tramite form: accende la sezione dedicata della Privacy Policy.</summary>
    public bool Forms { get; set; }

    /// <summary>Chi usa il sito vi carica o pubblica contenuti: accende nei Termini le regole sui contenuti e come segnalarne uno illegale.</summary>
    public bool UserContent { get; set; }

    /// <summary>Login attivo, riservato o pubblico: richiede <c>Security.Token.SecretKey</c>.</summary>
    public bool LoginActive => Login || PublicLogin;

    /// <summary>Invio email attivo. Basta il flag: acceso senza configurazione il server non parte (<see cref="EnsureRequirements"/>), quindi
    /// a runtime flag acceso vuol dire configurazione presente. L'unica regola per mailer, coda e stato all'avvio.</summary>
    public bool MailEnabled => Mail;

    /// <summary>Segnalazione errori attiva. Basta il flag, per la stessa ragione di <see cref="MailEnabled"/>: l'unica regola per il servizio,
    /// l'handler delle eccezioni e l'endpoint delle segnalazioni dal browser.</summary>
    public bool ErrorReportingEnabled => ErrorReporting;

    /// <summary>Lancia se una funzione accesa non ha la configurazione che le serve (per la chiave del login,
    /// <see cref="TokenOptions.SecretKeyProblem"/>).</summary>
    public void EnsureRequirements(SecurityOptions security, MailOptions mail, ErrorReportingOptions errorReporting)
    {
        var errors = new List<string>();
        if (LoginActive && security.Token.SecretKeyProblem() is { } problem)
            errors.Add($"Features.Login/PublicLogin è acceso ma {problem} Oppure spegni il flag in global-settings.json.");
        if (Mail && !mail.IsConfigured)
            errors.Add("Features.Mail è acceso ma mancano Mail.Host e Mail.FromAddress (global-settings.local.json).");
        // Un mittente illeggibile scoperto solo all'invio darebbe un 400 che incolpa chi scrive e farebbe scartare
        // ogni mail in coda: lo si ferma qui, con la stessa regola del mailer.
        else if (Mail && !Backend.Mail.EngineMailer.TryParseStrict(mail.FromAddress, out _))
            errors.Add($"Features.Mail è acceso ma Mail.FromAddress (\"{mail.FromAddress}\") non è un indirizzo email valido con dominio (global-settings.local.json).");
        if (ErrorReporting && !errorReporting.IsConfigured)
            errors.Add("Features.ErrorReporting è acceso ma manca ErrorReporting.WebhookUrl (global-settings.local.json).");
        if (errors.Count > 0)
            throw new InvalidOperationException(string.Join(Environment.NewLine, errors));
    }
}
