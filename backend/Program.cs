using FluentValidation;
using Microsoft.AspNetCore.Localization;
using Microsoft.Extensions.Options;
using Backend.Blob;
using Backend.Delivery;
using Backend.Shares;
using Backend.Generators;
using Backend.Diagnostics;
using Backend.Engine;
using Backend.Engine.Localization;
using Backend.Identity;
using Backend.Mail;
using Backend.Models;
using Backend.Models.Configuration;
using Backend.Notifications;
using Backend.Privacy;
using Backend.Security;
using Backend.Sitemap;
using Backend.Tasks;
using Backend.Services;
using Backend.Stories;
using Backend.Store;

var builder = WebApplication.CreateBuilder(args);

// Non rivelare il server software nell'header Server (Kestrel lo emette di default): equivalente
// dell'x-powered-by disattivato sul Node SSR. Qui perché AddServerHeader è un'opzione di Kestrel.
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);

// global-settings.json è l'unica sorgente di verità per la configurazione del deployment.
// Rimuoviamo esplicitamente le configurazioni di default (global-settings.json e simili)
var defaultJsonSources = builder.Configuration.Sources.OfType<Microsoft.Extensions.Configuration.Json.JsonConfigurationSource>().ToList();
foreach (var source in defaultJsonSources)
{
    if (source.Path != null && source.Path.StartsWith("appsettings", StringComparison.OrdinalIgnoreCase))
    {
        builder.Configuration.Sources.Remove(source);
    }
}

// Dev: cwd=backend/ → la root del repo è un livello sopra. Si usa un path ASSOLUTO:
// AddJsonFile con path relativo "../" verrebbe rifiutato dal PhysicalFileProvider
// (la traversal ".." è bloccata), quindi in locale il file non verrebbe mai caricato.
// Docker: cwd=/app, file montato come /app/global-settings.json → global-settings.json (stesso dir).
builder.Configuration.AddJsonFile(
    Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, "..", "global-settings.json")),
    optional: true, reloadOnChange: false);
builder.Configuration.AddJsonFile("global-settings.json", optional: true, reloadOnChange: false);

// global-settings.local.json: override coi SEGRETI (ApiConfig.Keys, Token) — gitignored.
// In dev è la sorgente di verità dei segreti. In prod/Docker questo file non esiste 
// (i segreti sono iniettati o montati direttamente sul file base).
// In Development, se manca nella root del repository, lo si genera con le chiavi (come setup.mjs):
// il login demo del template è acceso e senza SecretKey il server non partirebbe.
if (LocalSettingsFile.EnsureForDevelopment(builder.Environment) is { } createdLocal)
    Console.WriteLine($"[backend] creato {createdLocal} con API key e SecretKey generate (gitignored).");
builder.Configuration.AddJsonFile(
    Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, "..", "global-settings.local.json")),
    optional: true, reloadOnChange: false);
builder.Configuration.AddJsonFile("global-settings.local.json", optional: true, reloadOnChange: false);

// security-headers.json: header di sicurezza del template (uguali per ogni progetto, non
// gestiti dal figlio). Si fonde nella sezione "Security": fornisce Security.Headers mentre
// ApiConfig/CorsOrigins/BehindProxy/Token restano in global-settings.local.json.
builder.Configuration.AddJsonFile(
    Path.GetFullPath(Path.Combine(builder.Environment.ContentRootPath, "..", "security-headers.json")),
    optional: true, reloadOnChange: false);
builder.Configuration.AddJsonFile("security-headers.json", optional: true, reloadOnChange: false);

// Variabili d'ambiente con PRECEDENZA sul JSON (aggiunte per ultime): inietta un segreto dalla
// piattaforma senza che finisca sul file montato. Convenzione .NET: "Mail:Password" → "Mail__Password".
builder.Configuration.AddEnvironmentVariables();

// ── CONFIGURAZIONE ──────────────────────────────────────────────────
// Ogni sezione di global-settings.json registrata come IOptions<T> (DI), con i suoi validatori; l'avvio si ferma su
// Features/Api fuori dal JSON, su una lingua di default non supportata e su una funzione accesa senza la sua
// configurazione. Restituisce le decisioni prese (login acceso, lingue, prefisso delle API) per il resto del file.
var engine = builder.AddEngineConfiguration();
var security = engine.Security;
var localization = engine.Localization;
var apiPrefix = engine.ApiPrefix;

// ── SERVIZI DELL'ENGINE ─────────────────────────────────────────────
// Sottosistemi dell'Engine, ognuno con la sua chiamata. Quelli che un progetto può sostituire si registrano con TryAdd
// e vince la registrazione del progetto nel blocco "SERVIZI APPLICATIVI" qui sotto (vince l'ultima registrazione).
// - Blob: cache dei blob ridimensionati al volo (?webopt=true); i file li tiene lo store del progetto (IBlobStore<T>).
// - Mail: mailer, coda e worker con retry; spento senza Features.Mail.
// - ErrorReporting: un POST JSON verso un webhook per ogni bug vero o errore ≥500; spento senza Features.ErrorReporting.
// - Sitemap: invalidazione della cache di sitemap.xml sul Node SSR dopo ogni scrittura (SitemapNotifier); spenta finché
//   Frontend.Origin è vuoto.
// - Notifiche realtime (SSE), task in background e delivery degli esiti (notifica/email): insieme il pattern "POST
//   ritorna subito → task lungo → notifica a fine lavoro". Un progetto targetizza per utente registrando il proprio
//   INotificationGroupResolver.
// - Identità del sito (GET /identity, default data/identity.json) e dati personali (GET/DELETE /me/data, default vuoto).
// - Validator FluentValidation dell'assembly (Validation/): i controller li iniettano come IValidator<T> e chiamano
//   EnsureValidAsync, che risponde 400 con gli errori per campo.
builder.Services.AddTemplateBlob();
builder.Services.AddTemplateMail();
builder.Services.AddTemplateErrorReporting();
builder.Services.AddTemplateSitemap();
builder.Services.AddTemplateNotifications();
builder.Services.AddTemplateBackgroundTasks();
builder.Services.AddTemplateDelivery();
builder.Services.AddTemplateIdentity();
builder.Services.AddTemplatePrivacy();
builder.Services.AddValidatorsFromAssemblyContaining<Program>(ServiceLifetime.Singleton);

// ── SERVIZI APPLICATIVI ─────────────────────────────────────────────
// Il blocco del progetto: i suoi servizi, e le sue sorgenti che prendono il posto dei default dell'Engine.
builder.Services.AddMemoryCache();

// <DEMO_BLOCK_START>
// IContentStore (FileContentStore): accesso dati demo (galleria social), sostituibile con DB.
// SiteService: logica di business del progetto.
builder.Services.AddSingleton<IContentStore, FileContentStore>();
builder.Services.AddScoped<SiteService>();
// <DEMO_BLOCK_END>

// Translator "finto spagnolo": logica pura e stateless (fonte unica in C#), servita da BaseController.
builder.Services.AddSingleton<FintoSpagnoloTranslator>();
// Lombroso Scanner: LombrosoGenerator usa la stessa grammatica combinatoria dei generatori (Tag,
// Frase, liste condivise) ma è un IHiddenGenerator — AddGenerators() lo esclude di proposito, non
// deve comparire in "generators". LombrosoScanner lo compila e sceglie l'archetipo dall'hash che
// il client calcola dal frame — la foto non lascia mai il browser, solo l'hash arriva qui.
builder.Services.AddSingleton<LombrosoScanner>();
// Landing parodia EteroInAffitto: contenuto in data/landing-etero-in-affitto.json, lingua risolta dall'Engine.
// Frasi «acquirenti in questo momento» della landing: generatore NASCOSTO (come Lombroso), fuori da GET /generators.
builder.Services.AddSingleton<AcquirentiFeed>();
builder.Services.AddSingleton<LandingService>();
// Permessi e moduli del gioco Burocrazia: altro generatore NASCOSTO.
builder.Services.AddSingleton<ModulisticaFeed>();
// Generatori: factory di registrazione che auto-scopre gli IGenerator dell'assembly e li indicizza
// (vedi GeneratorRegistration). Aggiungere un generatore = creare la classe.
builder.Services.AddGenerators();
// StoryService: registro storie e motore narrativo (auto-registrazione come i generatori).
builder.Services.AddStories();
// Le immagini delle storie (data/stories): AppBlobStore le serve per GUID, come ogni altro file del backend.
builder.Services.AddSingleton<StoryImages>();
// Condivisi (raccolta pubblica): store file-based in db/ + firmatario HMAC delle generazioni.
builder.Services.AddShares();

// File caricati (Controllers/BlobController.cs): dove stanno lo decide lo store del progetto. AppBlobStore è la demo del
// template (in memoria in Development, 501 altrove): un progetto che accetta file registra qui il suo IBlobStore<UploadDetails>.
// Registrato anche come classe: AppPersonalDataStore gli chiede i file dell'utente per l'export e la cancellazione dell'account.
builder.Services.AddSingleton<AppBlobStore>();
builder.Services.AddSingleton<IBlobStore<UploadDetails>>(sp => sp.GetRequiredService<AppBlobStore>());

// Identità del sito: sorgente di PROGETTO (AppIdentityStore) sopra il default file-based dell'Engine.
// È qui che il figlio compone l'identità da più fonti (override ComposeIdentityAsync in Store/AppIdentityStore.cs).
builder.Services.AddSingleton<IIdentityStore, AppIdentityStore>();

if (security.LoginEnabled)
{
    // Sensati solo col login acceso (spento, gli endpoint sono esclusi dalla discovery, vedi
    // TemplateControllerFeatureProvider). AccountService è l'unico posto che conosce gli account;
    // AppPersonalDataStore vince sul default vuoto di AddTemplatePrivacy e gli delega la cancellazione.
    // AuthService, l'infrastruttura JWT, la registra AddTemplateSecurity.
    builder.Services.AddSingleton<AccountService>();
    builder.Services.AddSingleton<IPersonalDataStore<DataErasureRequest>, AppPersonalDataStore>();
}

builder.Services
    .AddControllers()
    .ConfigureApplicationPartManager(manager =>
    {
        manager.FeatureProviders.Add(
            new TemplateControllerFeatureProvider(security.LoginEnabled));
    })
    // Stesse regole JSON di ogni risposta dell'Engine (EngineJson.Web): camelCase, enum come stringa, campi null omessi.
    .AddJsonOptions(options => EngineJson.ApplyTo(options.JsonSerializerOptions));

// ── LOCALIZZAZIONE ──────────────────────────────────────────────────
// Lingue supportate = codici in LocalizationOptions, arricchiti in CultureInfo da EngineCultures.
// AddLocalization abilita IStringLocalizer: i messaggi vivono nei file .resx sotto Resources/.
builder.Services.AddLocalization(options => options.ResourcesPath = "Resources");

builder.Services.Configure<RequestLocalizationOptions>(options =>
{
    var supported = EngineCultures.Supported(localization).ToArray();
    options.DefaultRequestCulture = new RequestCulture(EngineCultures.Default(localization));
    options.SupportedCultures = supported;
    options.SupportedUICultures = supported;
    options.ApplyCurrentCultureToResponseHeaders = true;
    options.RequestCultureProviders = [new AcceptLanguageHeaderRequestCultureProvider()];
});

// ── SICUREZZA ───────────────────────────────────────────────────────
// Una sola chiamata registra tutti i servizi di sicurezza: API key, JWT, CORS, rate limiting,
// security headers, gestione centralizzata degli errori (ProblemDetails).
builder.Services.AddTemplateSecurity(security);

// Health check — GET /health (senza autenticazione)
builder.Services.AddHealthChecks();

var app = builder.Build();

// Opzioni fuori dai limiti: fermano l'avvio qui, prima di ogni lavoro del progetto all'avvio.
app.Services.ValidateEngineOptions();

// Stato all'avvio di mailer, error reporting e invalidazione della sitemap (nessun segreto nei log).
app.LogEngineStatus();

// ── PIPELINE HTTP ───────────────────────────────────────────────────
// L'ordine è critico.
// `/api/x` vale `/x` (`Api.Prefix`): il Node SSR chiama il backend con lo stesso percorso del browser, che passa dal
// proxy, e la cache HTTP di Angular riconosce così le risposte già ottenute dal server.
app.UsePathBase(apiPrefix);
app.UseTemplateSecurity(security);

app.UseRequestLocalization(
    app.Services.GetRequiredService<IOptions<RequestLocalizationOptions>>().Value);

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health").AllowAnonymous();
ApiOptions.EnsureNoRouteCollision(app, apiPrefix);

app.Run();
