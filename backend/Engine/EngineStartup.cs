using Microsoft.Extensions.Configuration.Json;
using Microsoft.Extensions.Options;
using Backend.Diagnostics;
using Backend.Engine.Localization;
using Backend.Mail;
using Backend.Models.Configuration;
using Backend.Sitemap;

namespace Backend.Engine;

/// <summary>Le decisioni d'avvio prese una volta da <see cref="EngineStartup.AddEngineConfiguration"/>, che <c>Program.cs</c> usa per
/// configurare localizzazione, controller, sicurezza e pipeline.</summary>
/// <param name="Security">Sezione <c>Security</c>, con <see cref="SecurityOptions.LoginEnabled"/> già deciso da <c>Features</c>.</param>
/// <param name="Localization">Sezione <c>Localization</c>, con la lingua di default già verificata fra le supportate.</param>
/// <param name="Features">Sezione <c>Features</c>, con i requisiti delle funzioni accese già verificati.</param>
/// <param name="ApiPrefix">Prefisso delle API visto dal browser (<c>Api.Prefix</c>).</param>
public sealed record EngineConfiguration(SecurityOptions Security, LocalizationOptions Localization, FeaturesOptions Features, string ApiPrefix);

/// <summary>Il cablaggio d'avvio dell'Engine che sta in <c>Program.cs</c> come una chiamata sola: il figlio tocca solo il blocco
/// "SERVIZI APPLICATIVI", e il template evolve questo senza scontrarsi con le sue righe al merge.</summary>
public static class EngineStartup
{
    /// <summary>Registra ogni sezione di configurazione dell'Engine come <c>IOptions&lt;T&gt;</c> con i suoi validatori e ferma l'avvio
    /// sulle configurazioni incoerenti: <c>Features</c>/<c>Api</c> da una fonte che il frontend non legge, una lingua di default fuori
    /// dalle supportate, una funzione accesa senza la configurazione che le serve, un <c>data-policy(.local).json</c> rimasto accanto
    /// alla configurazione.</summary>
    public static EngineConfiguration AddEngineConfiguration(this WebApplicationBuilder builder)
    {
        var configuration = builder.Configuration;
        var services = builder.Services;
        services.Configure<SecurityOptions>(configuration.GetSection("Security"));
        services.Configure<LocalizationOptions>(configuration.GetSection("Localization"));
        services.Configure<MailOptions>(configuration.GetSection("Mail"));
        services.Configure<ErrorReportingOptions>(configuration.GetSection("ErrorReporting"));
        services.Configure<FrontendOptions>(configuration.GetSection("Frontend"));
        services.Configure<MediaOptions>(configuration.GetSection("Media"));
        services.Configure<NotificationsOptions>(configuration.GetSection("Notifications"));
        services.Configure<FeaturesOptions>(configuration.GetSection("Features"));
        services.AddEngineOptionsValidation();

        var security = configuration.GetSection("Security").Get<SecurityOptions>() ?? new SecurityOptions();
        // Lingue: codici a due lettere dichiarati in global-settings.json; EngineCultures li trasforma nelle CultureInfo che
        // alimentano UseRequestLocalization. Una lingua di default fuori dalle supportate ferma l'avvio qui, prima del lavoro di avvio del progetto.
        var localization = configuration.GetSection("Localization").Get<LocalizationOptions>() ?? new LocalizationOptions();
        EngineCultures.Default(localization);

        EnsureBuildTimeSectionsFromJson(configuration);
        EnsureNoDataPolicyFile(builder.Environment.ContentRootPath);
        var apiPrefix = ApiOptions.ReadPrefix(configuration);

        // Features (global-settings.json) è l'interruttore, la configurazione il requisito.
        var features = configuration.GetSection("Features").Get<FeaturesOptions>() ?? new FeaturesOptions();
        features.EnsureRequirements(
            security,
            configuration.GetSection("Mail").Get<MailOptions>() ?? new MailOptions(),
            configuration.GetSection("ErrorReporting").Get<ErrorReportingOptions>() ?? new ErrorReportingOptions());
        // Login acceso o spento: deciso qui una volta, e la stessa decisione arriva a IOptions<SecurityOptions>.
        security.LoginEnabled = features.LoginActive;
        services.PostConfigure<SecurityOptions>(o => o.LoginEnabled = security.LoginEnabled);

        return new EngineConfiguration(security, localization, features, apiPrefix);
    }

    /// <summary>Features e Api solo da file JSON: il frontend le compila da global-settings.json, e una variabile d'ambiente cambierebbe
    /// qui ciò che il frontend non sa. Il .local non si distingue qui (è JSON anche lui): Features e Api nel .local li rifiutano
    /// generate:statics e il deploy. Qualunque chiave Features:* o Api:* in una fonte non JSON ferma l'avvio, qualunque sia il valore.</summary>
    private static void EnsureBuildTimeSectionsFromJson(IConfiguration configuration)
    {
        var outsideJson = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var provider in ((IConfigurationRoot)configuration).Providers)
        {
            if (provider is JsonConfigurationProvider)
                continue;
            foreach (var section in new[] { "Features", "Api" })
            {
                if (provider.TryGet(section, out _))
                    outsideJson.Add(section);
                foreach (var key in provider.GetChildKeys(Array.Empty<string>(), section))
                    outsideJson.Add($"{section}:{key}");
            }
        }
        if (outsideJson.Count > 0)
            throw new InvalidOperationException(
                $"{string.Join(", ", outsideJson)} arriva da variabili d'ambiente o riga di comando: Features e Api vanno solo in global-settings.json: li legge anche il frontend.");
    }

    /// <summary>Un <c>data-policy.json</c> o <c>data-policy.local.json</c> nelle cartelle dove si cerca la configurazione (la cartella del
    /// backend e quella sopra) ferma l'avvio: nessuno lo legge, e il <c>Backup</c> che contiene non verrebbe applicato dal deploy né
    /// scritto nella Privacy Policy. <c>Backup</c> sta in <c>global-settings(.local).json</c>.</summary>
    private static void EnsureNoDataPolicyFile(string contentRoot)
    {
        var found = new[] { Path.GetFullPath(Path.Combine(contentRoot, "..")), contentRoot }
            .SelectMany(dir => new[] { "data-policy.json", "data-policy.local.json" }.Select(name => Path.Combine(dir, name)))
            .Where(File.Exists)
            .ToList();
        if (found.Count > 0)
            throw new InvalidOperationException(
                $"{string.Join(", ", found)} non si usa: Backup sta in global-settings.json (o in global-settings.local.json per un server). " +
                "Sposta lì il blocco Backup, se c'è, e cancella il file.");
    }

    /// <summary>Stato all'avvio delle funzioni che parlano con l'esterno (mailer, error reporting, invalidazione della sitemap), nessun
    /// segreto nei log. Spento il mailer, ogni invio risponde 503.</summary>
    public static void LogEngineStatus(this WebApplication app)
    {
        var services = app.Services;
        var mail = services.GetRequiredService<IOptions<MailOptions>>().Value;
        app.Logger.LogInformation("Mailer {State}.",
            services.GetRequiredService<IEngineMailer>().IsEnabled ? $"attivo (SMTP {mail.Host}:{mail.Port})" : "spento");
        app.Logger.LogInformation("Error reporting {State}.",
            services.GetRequiredService<IErrorReportingService>().IsEnabled ? "attivo" : "spento");
        app.Logger.LogInformation("Invalidazione cache sitemap sul frontend {State}.",
            services.GetRequiredService<SitemapNotifier>().IsEnabled ? "attiva" : "non configurata");
    }
}
