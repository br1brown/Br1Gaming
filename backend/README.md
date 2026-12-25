# Br1WebEngine - Backend (.NET 9)

> 📚 Parte della documentazione di Br1WebEngine: indice e tabella "dove metto le mani" nel [README principale](../README.md). La sezione "Developer Journey" qui sotto è il come passo-passo del backend.

Questo è il backend del template Br1WebEngine, una Web API .NET 9 leggera e sicura di default, pronta per andare in produzione così com'è.

L'architettura è divisa in:
1. **L'Engine (`Engine/`)**: Motore infrastrutturale e sicurezza. Non si modifica.
2. **Il Dominio (`Controllers/`, `Services/`, `Models/`, `Store/`, `Validation/`)**: Codice applicativo del progetto.

---

## 🧩 Punti di personalizzazione

L'Engine si estende ereditando o registrando servizi in DI, mai modificando `Engine/`.
- **Aggiungere endpoint**: Eredita da `EngineApiController` (API key), `EngineProtectedController` (JWT), o `EngineAuthController` (login). La base porta già le proprietà per code, notifiche, delivery e sitemap. (Ricetta: [AGENTS.md](../AGENTS.md#aggiungere-un-endpoint)).
- **Sostituire un servizio**: Rimpiazza `IContentStore` (es. DB), `IEngineMailer`, `INotificationStream` (es. Redis), `IDeliveryService` registrandoli in DI in `Program.cs`. I file caricati non hanno un default dell'Engine: li tiene un `IBlobStore<TDetails>` del progetto (`Store/AppBlobStore.cs`, demo nel template), dietro un controller che deriva da `EngineBlobController<TDetails>`. (Ricetta: [AGENTS.md](../AGENTS.md#sostituire-un-servizio-dellengine)).
- **Validazione ed errori**: Usa `AbstractValidator<T>` (auto-registrato). Lancia eccezioni derivate da `ApiException` per restituire JSON strutturati. Usa `CurrentSession<T>()` per il payload JWT. (Ricette: [AGENTS.md](../AGENTS.md#errori), [AGENTS.md](../AGENTS.md#leggere-la-sessione)).
- **Dati personali (Oblio/Export)**: Riempi `Store/AppPersonalDataStore.cs`, l'`IPersonalDataStore<DataErasureRequest>` del sito. Gli endpoint `GET`/`DELETE /me/data` e `POST /me/data/erase` sono già pronti e protetti. (Ricetta: [AGENTS.md](../AGENTS.md#esportare-e-cancellare-i-dati-personali)).
- **Configurazione**: `Features`, `Api.Prefix`, `Localization.*`, `Custom:` in `global-settings.json`; `Security.*`, `Mail.*`, `ErrorReporting.*` in `global-settings.local.json`. Copie di sicurezza (`Backup`) in `global-settings.json`, o nel `.local` di un server. Header web in `security-headers.json`.
- **Servizi esterni**: Registra un `HttpClient` tipizzato. Per i webhook, usa `EngineApiController` con `[AllowAnonymous]` e valida la firma sul body grezzo.
- **Funzioni opzionali (`Features`)**: `Login`, `PublicLogin`, `Mail`, `ErrorReporting`, `Forms` in `global-settings.json` (committato, voce assente = spenta). Il flag accende, la configurazione in `global-settings.local.json` è il requisito: configurazione presente con flag spento = funzione spenta; flag acceso senza configurazione = il backend non parte (`FeaturesOptions.EnsureRequirements`). Il frontend compila gli stessi flag, per questo `Features` sta esclusivamente in `global-settings.json`: una chiave `Features`/`Features:*` in variabili d'ambiente o riga di comando ferma l'avvio del backend qualunque sia il valore; `Features` nel `.local` ferma `generate:statics` e il deploy. Dettaglio in [Funzioni opzionali (`Features`)](#funzioni-opzionali-features).
- **Error reporting**: `Features.ErrorReporting: true` più `ErrorReporting.WebhookUrl` in `global-settings.local.json`: POST automatici sugli errori ≥500 (server, tranne il 501) e sulle eccezioni JS non gestite nel browser (client, via `EngineClientErrorController`). Dettaglio in [§10](#10-error-reporting-webhook).

---

## 🚀 Funzionalità Principali dell'Engine

### 1. Sicurezza e Protezione Preconfigurate

- **`X-Api-Key` obbligatoria**: la esige ogni controller derivato per l'accesso base.
- **Rate Limiter automatico**: 500 req/min globali, 5 req/min per i login, 20 stream di notifiche aperti insieme per IP (default, configurabili in `Security.ApiConfig.RateLimiting`). Risponde con HTTP 429 e `ProblemDetails` JSON.
- **CORS e Header di Sicurezza**: `WithExposedHeaders("Retry-After")` attivato; `security-headers.json` applicato a ogni risposta del backend quando il file è presente (esposto al web o no).
- **Ordine Middleware**: `UseExceptionHandler` sta prima di `UseRateLimiter`, così cattura anche le eccezioni interne del limiter (dettaglio in [Ordine della pipeline HTTP](#ordine-della-pipeline-http)).

#### Schema di Autenticazione API Key

L'API key identifica l'applicativo client (es. Node SSR), non l'utente finale.

Meccanismo in `Engine/Security/ApiKeyAuthentication.cs`:
- **Match sicuro**: la chiave inviata viene controllata contro l'array `Security.ApiConfig.Keys` (`global-settings.local.json`) tramite `CryptographicOperations.FixedTimeEquals`.
- **Preflight CORS**: ignorano l'autenticazione.
- **Fallimento**: JSON `ProblemDetails` 401 immediato, con `detail` localizzato come gli altri errori.
- **`WWW-Authenticate`**: ogni 401 lo porta (RFC 9110 §15.5.2): `ApiKey header="X-Api-Key"` per la chiave mancante, `Bearer` per un 401 applicativo (`UnauthorizedException`) col login acceso, i due insieme quando una policy a due schemi li rifiuta entrambi.

Aggiungere o ruotare una chiave:
```json
// global-settings.local.json
"Security": {
    "ApiConfig": {
        "Keys": ["frontend", "mobile-app", "nuova-chiave-32-char-minimo"]
    },
    ...
}
```
Più chiavi coesistono; elimina quella vecchia quando tutti i client hanno aggiornato. In produzione usare almeno 32 caratteri casuali (es. `openssl rand -base64 32`).

#### Riferimento completo `SecurityOptions` (`global-settings.local.json` → `Security.*`)

| Campo | Tipo | Default | Comportamento |
| :--- | :--- | :--- | :--- |
| `ApiConfig.Keys` | `string[]` | `[]` | Chiavi accettate nell'header `X-Api-Key`. Case-sensitive. Vuoto, il backend parte ma ogni chiamata tranne `/health` risponde `401`: frontend e SSR ne hanno bisogno. |
| `ApiConfig.RateLimiting.*` | — | vedi sotto | Soglie del rate limiter (globale, login) e interruttore `Enabled` — dettaglio nella nota sotto la tabella. |
| `CorsOrigins` | `string[]` | `[]` | Origins CORS consentite. **Vuoto = `AllowAnyOrigin`** — la protezione è la API key. Valorizzare per multi-tenant o API admin separata. |
| `Headers` | `Dictionary<string,string>` | vedi `security-headers.json` | Header di sicurezza browser (dal file del template `security-headers.json`, non da `global-settings.json`). Il backend li applica a ogni risposta quando il file è presente, esposto o no. `Content-Security-Policy` è ignorata (irrilevante su JSON). `Strict-Transport-Security` è la stessa del frontend, emessa sulle sole richieste HTTPS, mai per `localhost`/`127.0.0.1`/`[::1]` e mai nell'ambiente Development (il browser la ricorderebbe per l'host di sviluppo): le risposte `/api` arrivano al browser sullo stesso host delle pagine, e l'HSTS di serie di ASP.NET (30 giorni, senza sottodomini) sostituiva quella del sito. Senza la voce nel file resta `UseHsts()` di serie. |
| `BehindProxy` | `bool` | `false` | `true` quando davanti al sito c'è un reverse proxy sulla stessa macchina. Decide di quali proxy si fida il Node SSR (`trust proxy`), vedi [DOCKER_README.md](../DOCKER_README.md). Nel backend decide soltanto se il gateway della rete Docker (un proxy dell'host verso il backend esposto) è fidato per gli `X-Forwarded-For`/`Proto`, che dal Node SSR del progetto si leggono sempre (vedi «Ordine della pipeline», passo 2). |
| `Token.SecretKey` | `string` | `""` | Chiave di firma JWT (HMAC-SHA256). Requisito del login, non l'interruttore: senza `Features.Login`/`PublicLogin` il login resta spento anche con la chiave. Con il login acceso deve avere almeno 32 byte UTF-8, niente spazi o a capo ai bordi (rifiutata, non ripulita in silenzio) ed essere diversa dal segnaposto di `global-settings.local.example.json`; altrimenti il backend non parte. |
| `Token.ExpirationSeconds` | `int` | `3000` (50 min) | Durata del token JWT, minimo 60. `ClockSkew = TimeSpan.Zero`: scaduto = subito rifiutato, senza margine di grazia. La sessione si prolunga con `POST /session/refresh` (sotto), non con un refresh token a parte (frontend: [Ciclo di vita della sessione](../frontend/README.md#ciclo-di-vita-della-sessione)). |
| *(derivato)* `MaxSessionSeconds` | — | `ExpirationSeconds + 10 × (ExpirationSeconds − 120 s)`, al massimo 20 ore | Non si configura: tetto della sessione dal login anche rinnovandola, calcolato dalla durata del token (50 minuti di serie → 8 ore e 50). L'avviso arriva 2 minuti prima della scadenza, quindi il tetto lascia almeno dieci «Resta connesso» completi (WCAG 2.2.1), o 20 ore, che bastano da sole. Raggiunto il tetto, `POST /session/refresh` risponde `403` e serve un nuovo login. |

> Con il login acceso, una `SecretKey` vuota, con spazi o a capo iniziali/finali, uguale al segnaposto dell'esempio o sotto i 32 byte UTF-8 ferma l'avvio (`FeaturesOptions.EnsureRequirements`) con un messaggio esplicito. Gli script di deploy applicano la stessa regola. `openssl rand -base64 48` genera una chiave valida.

> Ruotare `Token.SecretKey` invalida all'istante tutti i token già emessi (la firma non corrisponde più): ogni utente loggato esce al primo 401, senza altro preavviso lato client. Non c'è un periodo di grazia con doppia chiave valida: la rotazione è la risposta a un sospetto di compromissione, non un'igiene periodica.

> Configurazione del rate limiter: soglie in `Security.ApiConfig.RateLimiting` — `Global.PermitLimit`/`WindowSeconds` per il limite generale, `Login.PermitLimit`/`WindowSeconds` per `POST /auth/login`, `StreamConnections` (default 20) per gli stream `GET /notifications/stream` aperti insieme da uno stesso IP (conta le connessioni aperte, non le richieste al minuto; oltre, 429), `Enabled: false` per disattivare del tutto l'enforcement (le policy restano registrate e `[EnableRateLimiting("login")]` continua a risolvere, senza effetto: serve dietro un WAF/reverse proxy che applica già le proprie soglie). Oltre le soglie (partizionare per utente invece che per IP, un algoritmo diverso, policy aggiuntive) `AddTemplateSecurity` accetta un `Action<RateLimiterOptions>` opzionale, invocato per ultimo: da `Program.cs`, `AddTemplateSecurity(security, options => { /* ... */ })`.
>
> I contatori vivono in memoria, per istanza (`RateLimitPartition.GetFixedWindowLimiter`, stato nel processo): con più repliche del backend dietro un bilanciatore ogni istanza conta per conto proprio, e il limite effettivo per IP si moltiplica per il numero di repliche. Stesso limite di `IContentStore` ([cache](#invalidare-la-cache-dei-contenuti)) e `INotificationStream`: il template non fornisce un backplane condiviso, scalare orizzontalmente è compito del progetto.

### 2. Errori Standardizzati (RFC 9457)
Si lancia un'eccezione (`throw new NotFoundException("utente")`) e l'`ApiExceptionHandler` globale emette un `ProblemDetails` JSON omogeneo, senza stampare stack trace al client.

### 3. Routing Adattivo (JWT Opzionale)
- Il sistema di login si accende con `Features.Login` (riservato) o `Features.PublicLogin` (pubblico) in `global-settings.json`, e richiede `Security.Token.SecretKey` in `global-settings.local.json` (almeno 32 byte UTF-8, regole nel [riferimento `SecurityOptions`](#riferimento-completo-securityoptions-global-settingslocaljson--security)).
- **Rimozione silente**: con il login spento (`Features`), `TemplateControllerFeatureProvider` toglie dalla discovery `EngineAuthController` e `EngineProtectedController`. Niente rotte spurie né logica esposta (nemmeno in uno Swagger/OpenAPI che il progetto aggiunga: il template non ne ha).

#### `TemplateControllerFeatureProvider`

- È un hook `IApplicationFeatureProvider<ControllerFeature>` che gira al boot di ASP.NET.
- Con `SecurityOptions.LoginEnabled` falso (nessuno dei due flag di login acceso) rimuove dalla discovery i controller che ereditano da `EngineAuthController` e `EngineProtectedController`.
- **Risultato**: ASP.NET non genera le rotte. Le tue sottoclassi che dipendono dal login spariscono con lui, in automatico.

### 4. Lo Store Basato su File (`FileContentStore`)

- Legge file JSON da `data/` con `DataFileReader` (Engine, iniettabile: `ReadAsync("social")`), che li tiene in `IMemoryCache` (TTL 1h). `FileContentStore` è Dominio (`Store/`, demo): la lettura e la cache sono dell'Engine, la forma dei dati è del progetto.
- I contenuti di `data/` sono **parte del codice** (richiedono un deploy per cambiare). Dati mutabili vivono in `db/` o `uploads/` (il contenuto è ignorato da git tramite `!.gitignore`).
- Sostituibile agilmente da un DB reale implementando `IContentStore`. La cartella `db/` fa già da mount point in Docker. Per un sito dove il dato è il prodotto (molte righe, filtri, storico) i pacchetti EF Core + SQLite sono già nel progetto (contesto, migrazioni e registrazione li scrivi tu) e la ricetta con le scelte che reggono la scala e il metodo di test è in [AGENTS.md](../AGENTS.md#un-sito-con-molti-dati-database-ricerca-test).

#### `LocalizedJson` — regole dettagliate della risoluzione i18n

`LocalizedJson` (`Engine/LocalizedJson.cs`) risolve ricorsivamente i campi localizzati di un file JSON nella lingua passata dal chiamante. Lo usa `FileIdentityStore` per `data/identity.json`; uno store di progetto lo usa allo stesso modo (`LocalizedJson.Resolve<T>(json, CurrentLanguage, lingua di default, lingueSupportate)`). Le sue regole esatte:

Quando un oggetto è "localizzato": un oggetto è un blocco i18n quando tutte le sue chiavi sono codici lingua riconosciuti da `CultureInfo` e presenti in `SupportedLanguages`. Se anche una chiave non è un tag lingua (es. `"name"`, `"url"`), l'oggetto è trattato come un oggetto di dominio normale e tutte le sue chiavi vengono processate ricorsivamente.

```json
// Trattato come blocco i18n (tutte le chiavi sono lingue supportate):
{ "it": "Via Roma 1", "en": "1 Rome Street" }

// Trattato come oggetto normale (ha chiave "via" che non è una lingua):
{ "via": { "it": "Via Roma 1", "en": "1 Rome Street" }, "cap": "20100" }
```

Priorità nella selezione della lingua:
1. Lingua passata dal chiamante (di norma `CurrentLanguage`, cioè la cultura che `UseRequestLocalization` ricava da `Accept-Language`)
2. `Localization.DefaultLanguage` (es. `"it"`)
3. Primo valore non vuoto trovato nell'oggetto

Normalizzazione: un codice regionale vale per la sua lingua (`it-IT` → `CultureInfo.TwoLetterISOLanguageName` → `"it"`). Tag non riconosciuti da `CultureInfo` (es. `"xyz"`) ricadono sulla lingua di default.

Pruning dei valori vuoti: dopo la risoluzione, i campi il cui valore diventa stringa vuota, array vuoto o oggetto vuoto vengono rimossi dall'output. Il campo corrispondente nel modello risultante sarà `null`, non una stringa vuota.

> Prima di aggiungere una lingua a `SupportedLanguages`, verifica che nessun campo dati in `identity.json` usi quel codice come chiave, così l'oggetto continua a essere interpretato come dato di dominio e non come blocco i18n.

#### Invalidare la cache dei contenuti

La cache è in `IMemoryCache` con TTL di 1 ora: una modifica a un file `data/*.json` a runtime non si vede finché la voce non scade (o non si riavvia il processo). C'è però un seam per forzare il refresh subito:

```csharp
// Engine/DataFileReader.cs (registrato in DI)
Task<string> ReadAsync(string name, CancellationToken cancellationToken = default);
void Forget(string name);   // la prossima lettura torna sul disco
```

- **Chiave di cache = `engine-data:` + nome file senza estensione** (`engine-data:identity`, `engine-data:social`): conta il parametro `name`, non il path. Stesso `name` letto da due punti = un'unica entry condivisa. Anche un file assente resta in cache per la stessa durata (poi `NotFoundException`), così non si torna sul disco a ogni richiesta.
- **`Forget(name)`** toglie la voce dalla cache: la prossima lettura ricarica dal disco. È il gancio per un endpoint admin tipo "ricarica contenuti", senza riavviare; vale anche per `identity.json`, la cui identità validata si rifà quando cambia il testo letto.

> La cache è per-istanza (RAM del singolo processo): un `Forget` su un'istanza non tocca le altre dietro un bilanciatore. Con più istanze, l'invalidazione coordinata è uno dei motivi per cui si passerebbe a un `IContentStore` su DB/cache distribuita: lo stesso seam (`IContentStore`) resta il punto di sostituzione, vedi [Sostituire un servizio dell'Engine](#sostituire-un-servizio-dellengine-override-via-di).

### 5. Mailer (`IEngineMailer`)

Unico punto d'invio email del template (`MailKit`/`MimeKit`), iniettato come singleton. Esiste per dare al progetto un invio SMTP già blindato senza scrivere cablaggio.
- **Accensione**: `IsEnabled` è vero con `Features.Mail` acceso e `Mail.Host`+`Mail.FromAddress` presenti nel `.local`. Flag acceso senza configurazione, o con un `Mail.FromAddress` che non si legge come indirizzo con dominio, = il backend non parte; configurazione presente con flag spento = mailer spento. Da spento, l'invio diretto (`SendAsync`) lancia `MailNotConfiguredException` (503, `error_mail_disabled`) e `IEmailQueue.TryEnqueue` risponde `false` senza accodare. All'avvio il log dice "Mailer attivo" o "Mailer spento".
- **Sicurezza e Hardening**: TLS di default (`Auto` sceglie tra `StartTls` e `SslOnConnect`, mai le varianti opportunistiche; `Security: None` esiste solo per relay locali fidati), subject sanitizzato, allegati limitati, e check sul dominio `To` (se `VerifyRecipientDomain` è true). `MailKit` 5.0.0 (porta con sé `MimeKit`), oltre le versioni corrette per CVE-2026-30227/CVE-2026-41319.
- **In background**: la via raccomandata non blocca la chiamata HTTP: `IEmailQueue.TryEnqueue` accoda e un worker spedisce in asincrono (3 tentativi, backoff 2 s e 4 s; gli errori non recuperabili, come un indirizzo non valido o un rifiuto definitivo del server SMTP, risposta 5xx (RFC 5321, `MailSendException.Permanent`), si scartano subito con un avviso nel log; un 4xx o un errore di rete si ritenta). La coda tiene 1000 messaggi: piena, `TryEnqueue` risponde `false` e il chiamante lo traduce in 503. `IEngineMailer.SendAsync` resta per l'invio diretto.

```csharp
// In un worker/service:
if (!_mailer.IsEnabled) return; 
if (!_mailer.IsValidAddress(addr)) throw new MailInvalidAddressException(); // 400 sincrono

await _mailer.SendAsync(
    to:          new[] { "destinatario@dominio.it" },
    subject:     "Oggetto",
    body:        "Corpo",
    isHtml:      false,
    from:        null, // preleva Mail.FromAddress
    cc:          null,
    bcc:         null,
    attachments: null,
    replyTo:     "chi.scrive@altro.it");
```

> Un file per sottosistema: il messaggio, la coda (`IEmailQueue`) e il worker (`EmailSenderHostedService`) stanno in `Engine/Mail/Mail.cs`; la meccanica SMTP in `Engine/Mail/EngineMailer.cs`. Stesso schema per gli altri sottosistemi: `Engine/Delivery/Delivery.cs`, `Engine/Notifications/Notifications.cs`, `Engine/Tasks/BackgroundTasks.cs`.

#### Riferimento `MailOptions` (`global-settings.local.json` → `Mail.*`)

| Chiave | Tipo | Note |
|---|---|---|
| `Host` | string | Host SMTP (es. `ssl0.ovh.net`). |
| `Port` | int | 587 (STARTTLS) o 465 (SSL/TLS). Default 587. |
| `Security` | enum | `Auto` \| `None` \| `StartTls` \| `SslOnConnect`. Default `Auto`. |
| `Username` | string | Utente SMTP. Vuoto = invio senza autenticazione. |
| `Password` | string | **Segreto**: esclusivamente in `global-settings.local.json`. |
| `FromAddress` | string | Mittente di default. **Deve stare sul tuo dominio** (SPF/DKIM). |
| `FromName` | string | Nome visualizzato del mittente (opzionale). |
| `TimeoutSeconds` | int | Timeout connessione/invio. Default 30, fra 1 e 300 (fuori, il backend non parte). |
| `MaxAttachmentBytes` | long | Dimensione massima totale allegati. Default 10 MB. 0 = nessun limite. |
| `VerifyRecipientDomain` | bool | Se `true`, check MX via DNS sul dominio dei destinatari prima di inviare: typo/domini inesistenti → 400 (`MailInvalidAddressException`) senza connettersi all'SMTP. Default `false`. |

La sezione vive in `global-settings.local.json` perché contiene segreti (gitignored). In produzione è preferibile iniettare `Mail:Password` come variabile d'ambiente anziché lasciarla nel file deployato (le variabili `Mail__Password` sovrascrivono il JSON). Anti-spam: il mittente deve essere sul tuo dominio e vanno configurati i record DNS SPF, DKIM e DMARC presso il provider. L'invio è una capability interna alle API: non c'è un endpoint pubblico dedicato, un servizio o controller dell'applicazione inietta `IEngineMailer` (invio diretto) o accoda via `IEmailQueue` (background con retry). Se mandi un messaggio a partire da input non fidato, validalo prima e usa il `Reply-To` per l'indirizzo del mittente esterno, mantenendo il `From` sul tuo dominio.

Verifica del destinatario: `Mail.VerifyRecipientDomain` (default `false`) accende un check DNS sul dominio dei destinatari (MX, con fallback A/AAAA per l'MX implicito di RFC 5321), becca i typo (`gmail.con`) e i domini inesistenti prima di connettersi all'SMTP, ed è fail-open (se il DNS è inconcludente non blocca, l'errore vero emerge come bounce). Non verifica l'esistenza della casella: quella emerge col bounce dopo l'invio o con un doppio opt-in. Un probe SMTP `RCPT TO` non è previsto: inaffidabile (catch-all, greylisting) e dannoso per la reputazione del mittente.

### 6. Notifiche Realtime (`INotificationStream`)

- **Server-Sent Events (SSE)**: HTTP unidirezionale, niente WebSocket.
- **Accesso**: basta la API key, anche senza login (utenti anonimi).
- **Targeting**: Puoi inviare a tutti (`All`), a una specifica connessione (`Connection`, leggendo l'header `X-Connection-Id`), o a un gruppo/tenant (`Group`).
- **Recupero messaggi**: Storico in memoria. Supporta replay se cade la connessione.
- **Endpoint `GET /notifications/stream`** (`EngineNotificationStreamController`, Engine, `sealed`): apre lo stream `text/event-stream`. Il primo frame (`event: connection`) porta il `connectionId` del client, da rimandare nell'header `X-Connection-Id` delle chiamate che avviano un lavoro; poi `event: notification` con un `id:` per messaggio. Alla riconnessione il browser rimanda `Last-Event-ID` e riceve i messaggi persi dallo storico. Heartbeat e `retry:` da `Notifications` ([riferimento](#riferimento-mediaoptions-e-notificationsoptions-global-settingsjson)). Oltre `Security.ApiConfig.RateLimiting.StreamConnections` stream aperti insieme dallo stesso IP (20 di serie) risponde 429.

```csharp
// In un controller, "Notifications" è proprietà di base:
Notifications.Publish(
    NotificationTarget.Connection(ConnectionId!), 
    new NotificationMessage {
        Type    = "toast",
        Payload = new { messageKey = "mailInviata", icon = "success" } 
    });
```
Ricetta rapida: [AGENTS.md](../AGENTS.md#pubblicare-una-notifica-realtime).

- **EventSource ed Header**: `EventSource` non invia l'header `Authorization`. Il gruppo di una connessione lo decide `INotificationGroupResolver` dalla richiesta dello stream: il default (`NullNotificationGroupResolver`) non assegna gruppi, e il targeting per utente o tenant passa da un resolver del progetto. Un gruppo per utente va in `ResolveAsync(HttpContext, ClaimsPrincipal? user)`, che riceve l'utente del token già validato (o `null`), e `Resolve` resta `null`: lì il token non è validato, e un cookie o un JWT decodificato a mano si falsifica. Una connessione in più gruppi (l'utente, il suo ruolo, la sua sede) ridefinisce invece `ResolveGroupsAsync`, che restituisce l'elenco: riceve ciò che è pubblicato a uno qualunque, una volta sola, e lo storico li copre tutti (ricetta in [AGENTS.md](../AGENTS.md#pubblicare-una-notifica-realtime)). Mai un token in querystring, che finisce nei log degli accessi.
- **Nessuna risposta da SSE**: SSE è monodirezionale. Per l'interattività, invia un normale POST.
- **Implementazione (Scala)**: il registro è in-memory. Per bilanciare su più istanze, sostituisci `INotificationStream` con un backplane (es. Redis). Il contratto è a gruppo singolo (`Subscribe`, `Join`, `GetHistory`): una connessione in più gruppi è la stessa chiamata ripetuta (`NotificationStreamExtensions`), quindi non c'è una versione a elenco da scrivere.

| Membro | Firma | A cosa serve |
| :--- | :--- | :--- |
| `Publish` | `bool Publish(NotificationTarget target, NotificationMessage message)` | Pubblica verso i destinatari del target. Ritorna `true` se almeno una connessione viva l'ha ricevuto (ci conta il fallback `Auto` della delivery, senza finestra TOCTOU). |
| `IsReachable` | `bool IsReachable(NotificationTarget target)` | `true` se esiste almeno una connessione viva che il target raggiungerebbe. |
| `ConnectionCount` | `int ConnectionCount { get; }` | Numero di connessioni attive. |
| `GetHistory` | `IReadOnlyList<NotificationMessage> GetHistory(string? groupKey, string? afterId = null)` | Storico recuperabile (broadcast + eventuale gruppo). Con `afterId` restituisce i messaggi successivi (replay da `Last-Event-ID`). |
| `Join` | `void Join(string connectionId, string groupKey)` | Fa entrare una connessione aperta in un altro gruppo, uno per volta; senza effetto se la connessione non c'è più. |
| `Subscribe` / `GetHistory` con più gruppi | `Subscribe(IReadOnlyList<string> groupKeys)`, `GetHistory(IReadOnlyList<string> groupKeys, string? afterId = null)` | Metodi di estensione (`NotificationStreamExtensions`) che l'endpoint SSE chiama: ripetono quelli a gruppo singolo e tolgono i doppi dallo storico. Chi reimplementa `INotificationStream` non li scrive. |
| `Subscribe` / `Unsubscribe` | `NotificationSubscriber Subscribe(string? groupKey)` / `void Unsubscribe(string connectionId)` | Ciclo di vita di una connessione: li usa l'endpoint SSE dell'Engine, mai il codice di dominio. |

> Contratto per chi reimplementa `INotificationStream` (es. backplane Redis): la firma è facile da
> rispettare, ma due invarianti sono load-bearing, il resto del template ci conta:
> 1. **`Publish` ritorna `true` se e quando una connessione viva ha ricevuto il messaggio**, mai
>    "in teoria". Nell'implementazione in memoria `delivered` diventa `true` quando
>    `Channel.Writer.TryWrite` riesce (fallisce se il canale è in chiusura). Il fallback `Auto` della
>    delivery si fida di questo valore di ritorno invece di chiamare `IsReachable` prima: è ciò che
>    elimina la finestra TOCTOU (la connessione rischia di morire tra il check e il push). Se la tua
>    versione ritornasse `true` "ottimisticamente", `Auto` non ripiegherebbe mai su email e un esito
>    andrebbe perso in silenzio. `IsReachable` resta per query informative, non come gate di `Publish`.
> 2. **`GetHistory` espone broadcast + gruppo, mai i messaggi per-connessione.** Nell'implementazione
>    di riferimento `Publish` salta del tutto lo storico quando `target.Kind == Connection`: le notifiche a
>    una singola scheda sono effimere (legate a una connessione viva, non recuperabili dopo un reload).
>    Mantieni questa regola: replicare in storico i messaggi mirati a una connessione li farebbe ricomparire
>    al chiamante sbagliato dopo una riconnessione.

Buffer per-connessione (implementazione in memoria): ogni connessione SSE ha un canale bounded da 100 messaggi (`PerConnectionBuffer`, `BoundedChannelFullMode.DropOldest`) — oltre la soglia i messaggi più vecchi non ancora letti vengono scartati per tenere il consumo di memoria costante, mai un leak su un client lento. `Publish` continua a ritornare `true` in questo caso (`TryWrite` in modalità `DropOldest` fallisce a canale chiuso, non a canale pieno): il valore di ritorno garantisce "una connessione viva ha accettato il messaggio", non "il client lo vedrà" — per un client connesso ma lento (tab in background, main thread occupato) uno scarto è possibile e silenzioso, distinto dal caso di riconnessione vera che `Last-Event-ID`/storico coprono.

Storico recuperabile: `GET /notifications/history` (basta la API key) restituisce le notifiche recenti rilevanti per il chiamante (broadcast + suo eventuale gruppo), il campanellino frontend (opt-in via `shell.showNotifications`) lo usa per popolarsi al primo caricamento o su una nuova scheda. Lo storico è bounded (100 messaggi) e in memoria, e contiene broadcast e gruppo: le notifiche mirate a una connessione sono effimere e non incluse. È il punto in cui, col login, lo storico per-utente persistente sostituirebbe questa struttura con uno store (DB) interrogato per id utente: il resto (resolver di gruppo, endpoint) resta invariato.

Demo: `POST /notifications/demo/ping` (in `BaseController`) pubblica una notifica di prova con una chiave i18n fissa (`notificaDemoPing`) alla sola connessione del chiamante, quella dell'header `X-Connection-Id` (aggiunto dal frontend quando lo stream è attivo); senza l'header non parte niente. Mai testo libero né broadcast: chiunque abbia la API key passa da lì, e non deve poter scrivere un toast a tutti i visitatori. Il lato browser è il `NotificationStreamService`, vedi [frontend/README.md](../frontend/README.md).

### 7. Task in Background e Delivery (notifica/email)

- **Coda in-memory per lavori lunghi**: `BackgroundQueue` esegue task fuori dalla chiamata HTTP, garantendo scope DI proprio e stop sicuro (diversamente da `Task.Run()`). `TryEnqueue` ritorna `false` quando ci sono già 1000 task in attesa.
- **Delivery ibrida (`IDeliveryService`)**: con `DeliveryChannel.Auto` invia un toast realtime se la scheda è connessa. Se nessuna connessione lo riceve, l'Engine accoda subito l'email di notifica come fallback. Con il mailer spento (`IEngineMailer.IsEnabled` falso) non accoda nulla e scrive nel log un avviso di esito non consegnato; stesso avviso se manca l'indirizzo email.

```csharp
var enqueued = BackgroundQueue.TryEnqueue(async (services, ct) =>
{
    var store = services.GetRequiredService<IContentStore>();
    await ImportRecordsAsync(store, ct);
    
    var delivery = services.GetRequiredService<IDeliveryService>();
    await delivery.DeliverAsync(
        new DeliveryMessage { Target = target, Email = email, Body = "Import completato" },
        DeliveryChannel.Auto, ct);
});
return enqueued ? Accepted() : StatusCode(StatusCodes.Status503ServiceUnavailable);
```
Ricetta rapida: [AGENTS.md](../AGENTS.md#task-lungo-con-notifica-a-fine-lavoro-email-o-realtime).

```csharp
// Nel progetto figlio (blocco SERVIZI APPLICATIVI di Program.cs): la propria policy di consegna
// vince sul default dell'Engine, simmetrico all'override di INotificationGroupResolver.
builder.Services.AddSingleton<IDeliveryService, MiaPolicy>();
```

La firma è `DeliverAsync(DeliveryMessage message, DeliveryChannel channel = DeliveryChannel.Realtime, CancellationToken ct = default)`. Il messaggio è neutro rispetto al canale e il dispatcher lo adatta:

| Campo `DeliveryMessage` | Tipo | Uso |
| :--- | :--- | :--- |
| `Target` | `NotificationTarget` | Destinatario realtime (default `All`). |
| `Email` | `string?` | Indirizzo per il canale Email / fallback Auto. Senza, l'email è no-op (loggato). |
| `Title` | `string` | Oggetto dell'email. |
| `Body` | `string` | Corpo dell'email e testo del toast realtime. |
| `Icon` | `string` | Icona del toast (`success` \| `error` \| `info` \| `warning`, default `info`). |

Demo: `POST /tasks/demo/import` accoda un import simulato (3 s), risponde `202` (`503` se la coda è satura), e a fine task consegna l'esito con `Auto` alla scheda che ha avviato il job (header `X-Connection-Id`; senza, a nessuno). Nessun indirizzo dalla richiesta: in un progetto vero il ripiego email di `Auto` va all'indirizzo dell'utente in sessione, che il `SessionInfo` d'esempio non ha, e nella demo resta nel log. Il `GET /social[?nomi=...]` invece, se il chiamante ha lo stream attivo (header `X-Connection-Id`), consegna col default `Realtime`: notifica quel client e nessun altro, senza email. In entrambi il connectionId arriva dall'header `X-Connection-Id`.

### 8. Integrazioni con servizi esterni

#### Chiamare un'API esterna (outbound)
- **Configurazione**: URL in `global-settings.json`, chiavi in `global-settings.local.json`.
- **Registrazione**: Usa `AddHttpClient<T>()` in `Program.cs`.
- **Mappatura Errori**: Un upstream irraggiungibile o lento dovrebbe lanciare un `ServiceUnavailableException()` (503) o `BadGatewayException()` (502), in modo che il client riceva un errore uniforme strutturato, non un 500 generico.

```csharp
public class PaymentProviderService
{
    private readonly HttpClient _http;
    public PaymentProviderService(HttpClient http, IOptions<PaymentProviderOptions> opt)
    {
        _http = http;
        _http.BaseAddress = new Uri(opt.Value.BaseUrl);
        _http.DefaultRequestHeaders.Authorization = new("Bearer", opt.Value.ApiKey);
    }

    public async Task<PaymentResult> ChargeAsync(ChargeRequest req, CancellationToken ct)
    {
        var response = await _http.PostAsJsonAsync("charges", req, ct);
        if (!response.IsSuccessStatusCode) throw new BadGatewayException();
        return await response.Content.ReadFromJsonAsync<PaymentResult>(ct) ?? throw new BadGatewayException();
    }
}
```

#### Ricevere un webhook (inbound)

Tre regole d'oro:
- **`[AllowAnonymous]` sull'azione**: il chiamante è il provider di terze parti, senza API key.
- **Firma HMAC**: verificala sul *body grezzo* (`Request.Body`) prima della deserializzazione, con un confronto in tempo costante. L'Engine non fornisce un verificatore: formato della firma e nome dell'header li decide il provider, e il controllo lo scrivi nel progetto (sotto, la forma per un HMAC-SHA256 esadecimale).
- **200 Immediato**: accoda l'elaborazione con `BackgroundQueue` (vedi [§7](#7-task-in-background-e-delivery-notificaemail)) e restituisci `Ok()` subito. Altrimenti i provider (Stripe, GitHub) re-inviano gli eventi in loop aspettando la risposta rapida.

```csharp
// _secretBytes: il segreto condiviso col provider (da global-settings.local.json), in byte UTF-8
[HttpPost, AllowAnonymous]
public async Task<IActionResult> Receive(CancellationToken ct)
{
    using var buffer = new MemoryStream();
    await Request.Body.CopyToAsync(buffer, ct);
    var rawBody = buffer.ToArray();

    // Esempio: header "X-Signature" = HMAC-SHA256 del body in esadecimale minuscolo (adatta al formato del provider)
    var expected = Encoding.ASCII.GetBytes(Convert.ToHexStringLower(HMACSHA256.HashData(_secretBytes, rawBody)));
    var received = Encoding.ASCII.GetBytes(Request.Headers["X-Signature"].ToString());
    if (!CryptographicOperations.FixedTimeEquals(expected, received))
        throw new UnauthorizedException();

    var evento = JsonSerializer.Deserialize<PaymentEvent>(rawBody) ?? throw new DecodingException();

    BackgroundQueue.TryEnqueue(async (services, ct) => 
        await services.GetRequiredService<PaymentEventHandler>().HandleAsync(evento, ct));

    return Ok();
}
```

---

### 9. Dati Personali (Export & Diritto all'Oblio)

Diritto di accesso e portabilità (artt. 15 e 20 GDPR) e diritto all'oblio (art. 17) hanno un endpoint pronto: il progetto aggrega i propri dati, non scrive controller.

- **Endpoint**: `EngineDataPrivacyController` (Engine, `sealed`) espone `GET /me/data`, `DELETE /me/data` e `POST /me/data/erase`, protetti da login (API key + JWT). Esistono con il login acceso, come gli altri controller protetti.
- **Seam**: `Store/AppPersonalDataStore.cs` è l'unica `IPersonalDataStore<DataErasureRequest>` del sito, registrata in `Program.cs` insieme ad `AccountService` quando il login è acceso (senza, vale il default vuoto `NullPersonalDataStore<>`). Gli store di dominio si aggregano lì, nei due metodi.

```csharp
public interface IPersonalDataStore<in TErasure> where TErasure : class
{
    Task<object?> ExportAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default);
    Task EraseAsync(ClaimsPrincipal user, TErasure request, CancellationToken cancellationToken = default);
}
```

- **Le scelte di chi cancella** sono un DTO del progetto, `Models/DataErasureRequest.cs` (`Backend.Models.DataErasureRequest`, costruttore senza argomenti). È a contratto fisso: lo nomina l'Engine, quindi path, namespace e nome restano questi; il contenuto è libero (nel template è vuoto, e si cancella tutto). Un progetto ci mette, per esempio, la scelta di lasciare i contenuti pubblicati in forma anonima, e un `IValidator<DataErasureRequest>` in `Validation/` se servono regole.
- **`GET /me/data`**: risponde `{ "data": … }` col valore di `ExportAsync`, in JSON leggibile (artt. 15.3 e 20); la riservatezza la danno HTTPS e il login. Nel template i dati personali sono l'account (`AccountService.ExportAccountAsync`: nella demo `userId`, `displayName`, `roles`) e i file caricati ancora presenti, con l'indirizzo di download relativo alle API (`blob/{slug}`), la descrizione e la data, così l'interessato riprende i file che ha fornito (art. 20): `{ "data": { "account": { … }, "uploads": [{ "slug", "url", "description", "uploadedAt" }, …] } }`, mai `null` per chi è loggato (`{ "data": null }` resta la risposta di uno store che non ha nulla).
- **`DELETE /me/data`** (senza corpo) e **`POST /me/data/erase`** (corpo JSON, la `DataErasureRequest`), risposta 204: `EraseAsync` rimuove i dati **e l'account** (credenziali e identificativi sono dati personali), salvo ciò che la legge obbliga a conservare, da anonimizzare. `DELETE` equivale a una richiesta vuota; il corpo sta in una `POST` perché un `DELETE` con corpo non ha una semantica definita (RFC 9110 §9.3.5) e proxy e client possono scartarlo. Il corpo della `POST` lo legge l'azione: vuoto = richiesta di serie, oltre 64 KB 413, JSON rotto 400 `error_decoding`; con un `IValidator<DataErasureRequest>` registrato, un DTO che non passa risponde 400 **prima** della revoca della sessione, così una richiesta sbagliata non fa uscire l'utente. Nel template `AppPersonalDataStore.EraseAsync` cancella prima i file caricati dall'utente (`AppBlobStore.DeleteAllOwnedBy`), poi l'account (`AccountService.DeleteAccountAsync`): se un passo fallisce l'utente esiste ancora e una nuova richiesta lo ripete. Cosa resta dei file quando un account si cancella è una scelta del progetto, scritta lì e nella sua parte `privacy/login` della Privacy Policy: l'Engine non la conosce e non la scrive.
- **Revoca della sessione**: un JWT non si ritira, ma il backend lo respinge. Prima di `EraseAsync` il controller chiama `ISessionRevocation.RevokeAsync` (`Engine/Security/SessionRevocation.cs`), anche se nel frattempo il client si è disconnesso: da quell'istante ogni token della stessa sessione (claim `session`) emesso fino ad allora (claim `loginTimeMs`/`loginTime`, scritti da `AuthService`) è respinto dal middleware JWT con `401` al prossimo uso. Un upload già autenticato, il cui file finisce di arrivare dopo la revoca, lo respinge `EngineBlobController`: ricontrolla la revoca a corpo arrivato, prima di chiamare lo store, e risponde `401`, così nessun upload con il vecchio token arriva allo store del progetto. Il default è `MemorySessionRevocation` (`IMemoryCache`, una voce per la durata di un token): vive nel backend, l'unico che valida i token, e vale con frontend su un altro server e dietro un reverse proxy; un riavvio lo perde e i token emessi prima del riavvio tornano validi fino a scadenza; due istanze del backend non si vedono. Registrato con `TryAddSingleton`: un progetto con più istanze registra la propria `ISessionRevocation` (es. Redis) nel blocco "SERVIZI APPLICATIVI" di `Program.cs` e vince sul default, con le chiavi condivise di `SessionRevocation.SessionKey`/`LoginTimeMs`. Il payload di sessione deve restare deterministico per utente (solo dati identificativi, è già il contratto): è la chiave della revoca, in forma canonica (`SessionRevocation.CanonicalPayload`: proprietà in ordine, campi `null` tolti), quindi un token emesso da una versione che serializzava il payload in un altro ordine o con i `null` scritti ha la stessa chiave. Un enum scritto come numero in un token e come stringa in un altro dà invece due chiavi. La risposta 204 toglie anche il cookie della sessione, e gli store di dominio tollerano un `UserId` orfano come "nessun dato". Il frontend del template non chiama `/me/data`: un progetto che lo espone nell'interfaccia gestisce anche il logout dopo la cancellazione.

---

### 10. Error Reporting (webhook)

Il minimo "avvisami quando qualcosa si rompe", senza SDK di vendor: un POST JSON verso un webhook tuo (Slack/Discord via relay, un collettore centrale). Per un APM vero (source map, release tracking) si installa l'SDK del vendor nel progetto.

- **Accensione**: `Features.ErrorReporting: true` in `global-settings.json` più `ErrorReporting.WebhookUrl` nel `.local`. Flag acceso senza URL = il backend non parte; URL presente con flag spento = nessuna chiamata uscente. `IErrorReportingService.IsEnabled` è vero con entrambi; il log di avvio dice "Error reporting attivo" o "spento".
- **Lato server**: `ApiExceptionHandler` accoda in background una segnalazione per ogni eccezione non applicativa o applicativa con status ≥ 500. Fa eccezione il 501 (`NotImplementedEndpointException`): dice il vero, la funzione non c'è, e chiunque lo provoca con una richiesta; non parte nessuna segnalazione, e l'handler lo scrive nel log come avviso una volta per nota (o per endpoint, senza nota). Nessuna chiamata da scrivere.
- **Lato client**: `EngineClientErrorController` (`POST /diagnostics/ui-fault`, basta la API key: vale anche per visitatori anonimi; corpo al massimo 64 KB; al massimo 10 richieste al minuto per IP, oltre `429`, policy `SecurityDefaults.ClientErrorRateLimitPolicy`; un corpo che non è JSON valido riceve `400`, uno oltre 64 KB `413`; per il resto risponde sempre `202`, anche con il reporting spento) riceve le eccezioni JavaScript non gestite nel browser e le accoda allo stesso `IErrorReportingService`; `source: "client"` le distingue da quelle server nello stesso canale. Il testo arriva da chiunque abbia la API key, quindi in messaggio, tipo, path e stack `://` diventa `:∕∕`, `@` diventa `＠` e `<`/`>` diventano `‹`/`›`: nel canale degli alert non nascono link cliccabili né menzioni (`@channel`, `<!channel>`, `<url|testo>`). Il frontend registra `ClientErrorReportingService` con il flag acceso (vedi [frontend/README.md](../frontend/README.md#-error-tracking-clienterrorreportingservice)).
- **`project`**: il payload porta `project.name` di `global-settings.json`, così più progetti sulla stessa VPS puntano allo **stesso** webhook restando distinguibili. Lo stack trace oltre 4000 caratteri arriva troncato.
- **Deduplica**: la stessa segnalazione (fonte, tipo, path e messaggio) ripetuta entro un minuto dalla prima parte una volta sola; a fine minuto, se si è ripetuta, parte l'ultima copia con il conteggio nel campo `occurrences` e «(×N nell'ultimo minuto)» in coda al messaggio. Un errore isolato porta `occurrences: 1`. Il browser (`ClientErrorReportingService`) non deduplica: ogni occorrenza è una `POST`, frenata dal limite per IP sopra. Le segnalazioni passano da una coda propria (`ErrorReportQueue`, 256 voci, la più vecchia cade quando è piena) con un worker dedicato a quattro invii in parallelo (`ErrorReportDispatcher`), separata dalla coda dei task di dominio ([§7](#7-task-in-background-e-delivery-notificaemail)): un webhook lento non mette in fila import ed email, e un visitatore che spara `ui-fault` non satura i lavori veri. Sotto tempesta si perdono alert, mai il sito.
- **Payload dal browser troncato**: `message` a 1000 caratteri, `exceptionType` a 200, `stackTrace` a 4000; `path` solo se è un pathname relativo (`/pagina`, al massimo 500 caratteri), altrimenti scartato. Il payload è di chiunque abbia la API key, e il webhook lo rende nel canale degli alert: un URL assoluto diventerebbe un link cliccabile.

```json
{
  "project": "Nome Progetto", "source": "server",
  "message": "...", "exceptionType": "System.NullReferenceException",
  "statusCode": 500, "path": "/api/v1/orders", "method": "POST",
  "stackTrace": "...", "occurrences": 1, "timestamp": "2026-08-24T10:00:00Z"
}
```

---

## 📜 Le Regole del Gioco (cosa impone l'Engine)

Perché l'Engine possa proteggere il progetto, vanno rispettate queste convenzioni architetturali ferree:

### 1. Eredita sempre dalle classi base dell'Engine
Eredita sempre da una delle classi base dell'Engine: così logging e controllo API Key arrivano automaticamente (il rate limiting è globale).

L'Engine offre tre classi base a seconda del livello di protezione richiesto:
- `EngineApiController`: Endpoint pubblici (basta la API Key).
- `EngineProtectedController`: Endpoint riservati (richiede API Key + JWT valido).
- `EngineAuthController`: Endpoint di autenticazione (transito credenziali → emissione JWT). Viene soppresso automaticamente con il login spento (`Features.Login`/`PublicLogin`).

#### Il contesto "ambient" del controller base

Ereditando da queste classi ogni controller riceve, senza nulla nel costruttore, una serie di proprietà `protected` già pronte. Sono l'infrastruttura trasversale: il controller di dominio inietta le sue dipendenze e attinge al resto dal contesto.

| Proprietà | Tipo | Cosa offre |
| :--- | :--- | :--- |
| `Logger` | `ILogger` | Logger condiviso, già istanziato. |
| `Notifications` | `INotificationStream` | Pubblica notifiche realtime SSE. |
| `BackgroundQueue` | `IBackgroundTaskQueue` | Accoda un task lungo. |
| `Delivery` | `IDeliveryService` | Consegna l'esito con switch realtime/email. |
| `SitemapNotifier` | `SitemapNotifier` | Avvisa il frontend che un catalogo `dynamicParams` è cambiato, invalidando la cache di `/sitemap.xml`. |
| `ConnectionId` | `string?` | connectionId della SSE del chiamante, o `null`. |
| `CurrentCulture` | `CultureInfo` | Cultura della chiamata HTTP. |
| `CurrentLanguage` | `string` | Codice lingua a due lettere (es. `"it"`). |
| `User` | `ClaimsPrincipal` | I claim della sessione. |

I servizi sopra (`Notifications`, `BackgroundQueue`, `Delivery`, `SitemapNotifier`) sono singleton risolti pigramente da `HttpContext.RequestServices`: il getter scatta quando lo invochi dentro un'azione, e non vanno iniettati nel costruttore.

`SitemapNotifier.NotifyChangedAsync(ct)` va chiamato dopo una scrittura che cambia un catalogo dietro `dynamicParams`: manda `POST {Frontend.Origin}/internal/revalidate-sitemap` al Node SSR, con la prima chiave di `Security.ApiConfig.Keys` come `x-api-key`. Non lancia mai: un fallimento (timeout compreso) finisce nel log e non fa fallire la scrittura. `Frontend.Origin` vuoto = spento (`IsEnabled` falso, nessuna chiamata); in Docker lo imposta il compose (`Frontend__Origin=http://frontend:3000`). Il log di avvio dice se l'invalidazione è attiva.

`EngineProtectedController` aggiunge `CurrentSession<T>()`: rilegge il payload di sessione tipizzato (`User.GetSession<T>()`) senza importare l'extension method, vedi [Sistema di Login e Sessioni JWT](#-sistema-di-login-e-sessioni-jwt).

> Nota: gli snippet pratici (le "ricette") su come scrivere un controller o usare la sessione sono riassunti in [AGENTS.md](../AGENTS.md).

> Il `CancellationToken` è un parametro esplicito dell'azione (idioma ASP.NET): dichiararlo nella firma lo lega a `HttpContext.RequestAborted`. Il connectionId SSE invece arriva dall'header `X-Connection-Id` e si legge da `ConnectionId`.

> Observability: `Logger` è un `ILogger` ASP.NET Core standard (provider Console di default), nessun sink dell'Engine. Oltre a `/health` (healthcheck Docker, vedi [DOCKER_README.md](../DOCKER_README.md)) il template non cabla un endpoint di metriche né tracing distribuito: sono estensioni di Dominio, tipicamente `OpenTelemetry.Extensions.Hosting` più un exporter (Prometheus, un APM), da aggiungere in `Program.cs`. L'Engine non le impone né le ostacola.

##### Un endpoint senza credenziali: `[AllowAnonymous]` sull'azione

Attenzione a "pubblico": `EngineApiController` ha `[Authorize]` a livello di classe, e ogni endpoint che ne deriva esige comunque l'API key (è l'auth dello schema API key, non il JWT). "Pubblico" nel template significa "senza login utente", non "senza credenziali". Per un endpoint raggiungibile senza alcun header, come `/health`, si marca la singola azione con `[AllowAnonymous]`, che sovrascrive l'`[Authorize]` ereditato:

```csharp
[HttpGet("status")]
[AllowAnonymous]                       // bypassa anche la API key, come /health
public IActionResult Status() => Ok(new { up = true });
```

Senza `[AllowAnonymous]`, anche un endpoint "informativo" su un `EngineApiController` resta dietro la API key: di solito è ciò che vuoi, ma sappi qual è l'interruttore quando non lo è.

##### `CurrentCulture` è ambient (async-local), non l'header — niente cultura nei task in background

`CurrentCulture`/`CurrentLanguage` del controller base leggono `CultureInfo.CurrentCulture`, non parsano `Accept-Language` a mano: è `UseRequestLocalization` (early nella pipeline) a impostare la cultura sul contesto async-local della chiamata HTTP, e queste proprietà la rileggono. Stessa fonte usata da `FileIdentityStore` (`GET /identity`) e da `FileContentStore`. Comodo, ma con un limite:

In un task in background non c'è una chiamata HTTP e nemmeno la sua cultura: il lavoro accodato con `BackgroundQueue.TryEnqueue(...)` gira fuori dal contesto HTTP (scope DI proprio, nessun `Accept-Language`), lì `CultureInfo.CurrentCulture` è quella di default del processo, non quella del client che ha avviato il job. Se il task deve produrre contenuto localizzato (un'email, un testo nello store), cattura la lingua nel controller (`var lang = CurrentLanguage;`) e passala esplicitamente nella closure, invece di affidarti a `CurrentCulture` dentro il task.

### 2. Lancia Eccezioni per gli Errori

Per segnalare un errore, lancia l'eccezione appropriata: `ApiExceptionHandler` la intercetta, localizza il messaggio tramite `.resx` e scrive una risposta `ProblemDetails` (RFC 9457) con `status` + `detail`. È il modo unico e uniforme di restituire errori dai controller.

**Mappatura completa delle eccezioni:**

| Eccezione | HTTP | Chiave `.resx` | Note |
| :--- | :---: | :--- | :--- |
| `DecodingException()` | 400 | `error_decoding` | Body o file di dati non decodificabile |
| `InvalidParametersException()` | 400 | `error_invalid_parameters` | Parametri mancanti o non validi |
| `InvalidImageException()` | 400 | `error_invalid_image` | JPEG/PNG/WebP caricato con struttura illeggibile, o file con estensione d'immagine senza la firma di quel formato (upload, vedi `EngineBlobController`) |
| `FileTypeNotAllowedException()` | 400 | `error_file_type_not_allowed` | Upload con un'estensione fuori da `AllowedExtensions` del controller dei caricamenti (`EngineBlobController`) |
| `UnauthorizedException()` | 401 | `error_unauthorized` | Utente non autenticato |
| `UnauthorizedException("error_invalid_credentials")` | 401 | `error_invalid_credentials` | Credenziali errate (login) |
| `ForbiddenException()` | 403 | `error_forbidden` | Autenticato ma senza permessi |
| `NotFoundException()` | 404 | `error_not_found` | Risorsa non trovata (messaggio generico) |
| `NotFoundException("utente")` | 404 | `error_not_found_named` | Risorsa non trovata con nome (`{0}` = "utente") |
| `DataNotFoundException()` | 404 | `error_data_not_found` | Dati esistenti ma vuoti o non disponibili |
| `ConflictException()` | 409 | `error_conflict` | Conflitto (messaggio generico) |
| `ConflictException("ordine")` | 409 | `error_conflict_named` | Conflitto con nome della risorsa (`{0}` = "ordine") |
| `GoneException()` | 410 | `error_gone` | Risorsa rimossa definitivamente (messaggio generico) |
| `GoneException("articolo")` | 410 | `error_gone_named` | Risorsa rimossa definitivamente con nome (`{0}` = "articolo") |
| `PayloadTooLargeException()` | 413 | `error_payload_too_large` | Contenuto oltre un limite di dimensione applicativo (es. `MaxUploadSizeBytes`) |
| `UnprocessableEntityException()` | 422 | `error_unprocessable_entity` | Dati validi ma semanticamente non elaborabili |
| `TooManyRequestsException()` | 429 | `error_too_many_requests` | Limite applicativo superato (non il rate limiter globale) |
| `TooManyRequestsException(60)` | 429 | `error_too_many_requests_timed` | Come sopra + `{0}` secondi nel testo + header `Retry-After: 60` |
| `MailInvalidAddressException()` | 400 | `error_mail_invalid_address` | Indirizzo (from/to/cc/bcc/reply-to) non parsabile o senza dominio |
| `MailAttachmentTooLargeException()` | 413 | `error_mail_attachment_too_large` | Allegati oltre `Mail.MaxAttachmentBytes` |
| `NotImplementedEndpointException()` | 501 | `error_not_implemented` | Funzionalità non ancora implementata |
| `NotImplementedEndpointException("nota")` | 501 | `error_not_implemented` | Come sopra, con una nota per chi sviluppa (cosa implementare, e dove) che diventa `Exception.Message`: va nel log, una volta per nota, mai al client né alla segnalazione degli errori (es. `Store/AppBlobStore.cs` della demo fuori da Development) |
| `MailSendException()` | 502 | `error_mail_send_failed` | SMTP a monte ha rifiutato/non ha consegnato (dettaglio nei log, non al client) |
| `BadGatewayException()` | 502 | `error_bad_gateway` | Risposta non valida da servizio upstream |
| `MailNotConfiguredException()` | 503 | `error_mail_disabled` | Invio diretto con il mailer spento: flag `Features.Mail` spento, oppure sezione `Mail` assente/incompleta |
| `IdentityContactMissingException()` | 503 | `error_identity_contact_missing` | `GET /identity` con un'identità composta senza una mail valida del titolare (`contatti.email` o `contatti.pec`); `type: urn:br1:identity-contact-missing` (vedi [L'Identità del Sito](#lidentità-del-sito-iidentitystore-get-identity-dataidentityjson)) |
| `ServiceUnavailableException()` | 503 | `error_service_unavailable` | Servizio esterno temporaneamente non disponibile |
| `ServiceUnavailableException(120)` | 503 | `error_service_unavailable_timed` | Come sopra + `{0}` secondi nel testo + header `Retry-After: 120` |
| `GatewayTimeoutException()` | 504 | `error_gateway_timeout` | Servizio upstream non risponde in tempo |
| `BadHttpRequestException` (corpo rifiutato in lettura) | 413 / 400 | `error_payload_too_large` / `error_invalid_parameters` | 413 se troppo grande, altrimenti 400 |
| qualsiasi altra eccezione .NET | 500 | — | ASP.NET restituisce 500 generico senza esporre dettagli |

> **Pattern `_named` / `_timed`**: le eccezioni con parametro opzionale usano una chiave `.resx` diversa a seconda che il parametro sia fornito. La variante `_named` include `{0}` con il nome della risorsa (evita di passare stringhe in lingua hardcoded come argomento del messaggio localizzato). La variante `_timed` include `{0}` con i secondi di attesa e imposta l'header HTTP `Retry-After`.

> **401 vs 403**: `UnauthorizedException` (401) = utente non autenticato. `ForbiddenException` (403) = autenticato ma senza i permessi. Non confonderle.
>
> **404 vs 410**: `NotFoundException` (404) = risorsa assente o temporaneamente non trovata. `GoneException` (410) = rimossa in modo permanente. Il 410 comunica ai crawler che non devono più indicizzare l'URL.
>
> **503 vs 502**: `ServiceUnavailableException` (503) = servizio non raggiungibile. `BadGatewayException` (502) = servizio raggiungibile ma ha restituito una risposta non valida.
>
> **429 applicativo vs rate limiter infrastrutturale**: il middleware blocca di default 500 req/min globali e 5/min sul login (soglie nella nota sotto il [riferimento `SecurityOptions`](#riferimento-completo-securityoptions-global-settingslocaljson--security)). Quando scatta, produce anch'esso un `ProblemDetails` JSON con `Retry-After` (via callback `OnRejected`, secondi arrotondati per eccesso: chi riprova allo scadere non prende un altro 429), nello stesso formato di `ApiExceptionHandler`. La lingua del messaggio è la prima di `Accept-Language`, in ordine di `q`, fra le lingue supportate (`en-GB` vale `en`), altrimenti la default. `TooManyRequestsException` serve per limiti di dominio più granulari (es. max 3 tentativi OTP per sessione); usa `TooManyRequestsException(60)` per includere i secondi di attesa nel messaggio e nell'header.

**Formato della risposta al client:**
```json
{
    "status": 404,
    "detail": "Impossibile trovare l'utente richiesto",
    "requestId": "…"
}
```
Oltre ai campi di serie di ASP.NET (`type`, `title`, `traceId`), ogni `ProblemDetails` porta `requestId`, lo stesso valore dell'header `X-Request-Id` (vedi [Ordine della pipeline HTTP](#ordine-della-pipeline-http)). Il campo `detail` arriva già localizzato nella lingua del chiamante (`Accept-Language`). Il frontend lo mostra così com'è oppure lo ignora e usa la propria traduzione i18n in base allo `status`. Un errore che un client deve riconoscere senza leggere il testo né fidarsi del solo status porta un suo `type` (RFC 9457): una sottoclasse di `ApiException` lo imposta con `ProblemType = "urn:…"` nel costruttore (`null`, il default, lascia il tipo di serie di ASP.NET). Così fa `IdentityContactMissingException` (`urn:br1:identity-contact-missing`), che il server SSR distingue da un 503 qualunque.

**Esempio in un Service:**
```csharp
public async Task<UserResponseDto> ProcessUser(string id)
{
    var user = await _store.GetUserAsync(id);
    // Senza parametro → chiave generica (error_not_found, messaggio senza nome risorsa)
    // Con parametro   → chiave _named    (error_not_found_named, {0} = "utente")
    if (user == null) throw new NotFoundException("utente");   // → 404 con nome risorsa
    return user;
}

// Esempio con RetryAfterSeconds: testo localizzato include i secondi + header Retry-After
public async Task SendOtp(string userId)
{
    var secondsLeft = await _otpLimits.SecondsLeftAsync(userId);   // un tuo servizio
    if (secondsLeft > 0)
        throw new TooManyRequestsException(secondsLeft); // → 429 + Retry-After: {secondsLeft}
}
```

Aggiungere un tipo di errore custom:
1. Scrivi una sottoclasse di `ApiException` (nel Dominio) con la chiave `.resx` e il codice HTTP
2. Aggiungi la chiave in `Resources/SharedResource.resx` (default) e `Resources/SharedResource.it.resx` (italiano)

Il caso più comune è un errore senza parametri (chiave fissa):
```csharp
// Models/PaymentRequiredException.cs — file di Dominio, mai in Engine/
public class PaymentRequiredException : ApiException
{
    public PaymentRequiredException() : base("error_payment_required", 402) { }
}
```
```xml
<!-- Resources/SharedResource.it.resx -->
<data name="error_payment_required" xml:space="preserve">
    <value>Pagamento richiesto per proseguire</value>
</data>
```

Se hai bisogno del pattern `_named` (nome risorsa variabile) o `_timed` (secondi variabili), guarda come è implementato `NotFoundException` o `TooManyRequestsException` in `ApiException.cs`: il costruttore riceve il parametro nullable e sceglie la chiave resx in base alla sua presenza.

Le eccezioni non-`ApiException` (es. `NullReferenceException`, errori di database) l'handler non le converte, salvo `BadHttpRequestException` (413 o 400) (con l'error reporting acceso le segnala soltanto, [§10](#10-error-reporting-webhook)): ASP.NET restituisce un 500 generico senza esporre stack trace né dettagli interni.

#### `SharedResource` e la localizzazione dei messaggi

`SharedResource` (in `Engine/SharedResource.cs`) è una classe vuota che serve da ancora di tipo per `IStringLocalizer<SharedResource>`. I file resx associati sono:

```
Resources/SharedResource.resx       ← inglese / fallback
Resources/SharedResource.it.resx    ← italiano
```

L'attributo `[assembly: RootNamespace("Backend")]` in quel file è critico: il nome dell'assembly è `"backend"` (minuscolo, dal `.csproj`), ma il namespace è `"Backend"`. Senza questo attributo `IStringLocalizer` cercherebbe `backend.Resources.SharedResource.resx` (inesistente) e tutti i messaggi mostrerebbero la chiave grezza invece del testo localizzato.

Sintomo di un problema di namespace: se in risposta agli errori il frontend riceve `"detail": "error_not_found"` invece del messaggio, il localizzatore non trova il file resx, controlla che il `RootNamespace` nel `.csproj` e in `SharedResource.cs` siano allineati.

Inietta `IStringLocalizer<SharedResource>` ovunque servano messaggi localizzati (validatori, service, controller): `SharedResource` è l'unico tipo-ancora, riusalo sempre.

### 3. Usa FluentValidation per gli Input
Metti tutte le validazioni d'input in un validatore dedicato, ereditando da `AbstractValidator<T>`: i controller restano puliti, senza `if` di controllo sparsi. L'Engine auto-registra in DI ogni `AbstractValidator<T>` dell'assembly (`AddValidatorsFromAssemblyContaining<Program>` in `Program.cs`): tu nel controller inietti `IValidator<T>`, chiami `EnsureValidAsync` (`using Backend.Engine`), che con un input non valido lancia `ValidationFailedException`: la risposta è un `ProblemDetails` 400 localizzato, come ogni altro errore, con la lista degli errori per campo in `errors`. La validazione è esplicita (la decidi tu nell'azione), non un filtro automatico pre-controller: così controlli quando eseguirla e come reagire.

```csharp
// Models/LoginRequest.cs
public record LoginRequest(string? Username, string? Pwd);

// Validation/LoginRequestValidator.cs (nome convenzionale: <Tipo>Validator)
public class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Username).NotEmpty();
        RuleFor(x => x.Pwd).NotEmpty();
    }
}

// Nel controller: l'Engine ha già registrato il validator in DI, tu lo inietti e lo esegui.
public AuthController(IValidator<LoginRequest> validator) => _validator = validator;

[HttpPost("login")]
public async Task<ActionResult<SessionState>> Login([FromBody] LoginRequest request)
{
    await _validator.EnsureValidAsync(request, HttpContext.RequestAborted);   // 400 ProblemDetails con gli errori per campo
    // ... logica con input già validato
}
```

#### Il Validator di Login Incluso

Il template include già `Validation/LoginRequestValidator.cs`, auto-registrato, con due regole predefinite:

| Campo | Regola | Chiave resx |
| :--- | :--- | :--- |
| `Username` | `NotEmpty` | `username_required` |
| `Pwd` | `NotEmpty` | `pwd_required` |

Al login basta che i campi ci siano: la lunghezza minima della password è una regola di chi la sceglie (registrazione, cambio password), non di chi accede. Lo stesso vale per il form di login del frontend.

Eredita direttamente da `AbstractValidator<LoginRequest>`: per adattare la validazione alle policy del progetto, modifica questo file aggiungendo o cambiando le regole.

```csharp
// Validation/LoginRequestValidator.cs
public class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator(IStringLocalizer<SharedResource> localizer)
    {
        RuleFor(x => x.Username)
            .NotEmpty().WithMessage(_ => localizer["username_required"].Value);

        RuleFor(x => x.Pwd)
            .NotEmpty().WithMessage(_ => localizer["pwd_required"].Value);

        // Regole aggiuntive del progetto, es:
        RuleFor(x => x.Username)
            .Matches(@"^[a-zA-Z0-9._-]+$")
            .WithMessage(_ => localizer["username_invalid"].Value);
    }
}
```

Localizzazione nei validator: usa sempre la forma lambda `_ => localizer["key"].Value`, non la forma diretta `localizer["key"].Value`. Il validator è un singleton: la forma diretta risolverebbe la stringa al boot con la cultura del processo, ignorando la lingua della chiamata HTTP.

> I validator sono Singleton: due conseguenze. L'auto-registrazione è
> `AddValidatorsFromAssemblyContaining<Program>(ServiceLifetime.Singleton)` in `Program.cs`: ogni
> `AbstractValidator<T>` vive in un'unica istanza per tutto il processo.
> 1. **Localizzazione:** è il motivo della forma lambda qui sopra: la stringa va risolta a ogni
>    validazione (lingua della chiamata), non una volta al boot.
> 2. **Niente dipendenze scoped nel costruttore.** Un singleton che inietta un servizio scoped (es. un
>    `DbContext`, o `IContentStore` se lo registri scoped) genera una **captive dependency**: lo
>    scoped resta "intrappolato" nel singleton e non viene mai rilasciato/ricostruito per chiamata. Va bene
>    iniettare altri singleton (`IStringLocalizer<SharedResource>` lo è). Se ti serve un dato per-chiamata
>    dentro una regola, passalo via `ValidationContext` (es. `RuleFor(...).Must((dto, val, ctx) => …)`)
>    invece di iniettarlo; se proprio ti serve un servizio scoped, cambia il lifetime di
>    registrazione del validator (caso raro).

### 4. L'Engine è intoccabile
`Engine/` non si modifica: arriva dal template a ogni merge (regola d'oro in [AGENTS.md](../AGENTS.md#la-regola-doro-engine-vs-dominio)). Il codice per un cliente specifico o una feature verticale va nelle cartelle di dominio; i comportamenti dell'Engine si cambiano per configurazione o estendendo le sue classi base e i suoi servizi.

---

## ⚙️ Configurazione e Boot Sequence

### Sorgenti di Configurazione

L'unica sorgente di configurazione è `global-settings.json`. Al boot, tutte le sorgenti `appsettings*.json` vengono rimosse attivamente dalla pipeline di configurazione ASP.NET:

```csharp
// Program.cs — rimozione esplicita
var defaultJsonSources = builder.Configuration.Sources
    .OfType<JsonConfigurationSource>()
    .Where(s => s.Path?.StartsWith("appsettings") == true)
    .ToList();
foreach (var source in defaultJsonSources)
    builder.Configuration.Sources.Remove(source);
```

Conseguenza pratica: `appsettings.Development.json` non viene letto. L'identità/config di progetto vive in `global-settings.json`; i segreti e la pubblicazione (ApiConfig.Keys, SecretKey, porte) in `global-settings.local.json`.

I file vengono cercati e fusi in quest'ordine (gli ultimi vincono, lo stesso deep-merge che il deploy fa in prod producendo il file effettivo, `scripts/lib/br1-config.mjs` chiamato da `br1-config.sh`):
1. `../global-settings.json` poi `global-settings.json` — base committata (dev `cwd=backend/` → `../`; Docker `cwd=/app`)
2. `../global-settings.local.json` poi `global-settings.local.json` — override coi segreti (gitignored)
3. `../security-headers.json` poi `security-headers.json` — header del template (sezione `Security.Headers`)
4. variabili d'ambiente (`Mail__Password` → `Mail:Password`), con precedenza sui file: il posto per iniettare un segreto dalla piattaforma. Eccezione: una chiave `Features`/`Features:*` o `Api`/`Api:*` qui ferma l'avvio (vedi [Funzioni opzionali](#funzioni-opzionali-features)).

I file sono `optional: true` (se uno manca valgono i default dei modelli `*Options`). In dev locale è il punto 2 a portare `Security.ApiConfig.Keys` al backend senza env var né deploy. In Docker/prod i `.local` non esistono (sono già fusi nel file effettivo montato) e il punto 2 non ha effetto.

#### Lo schema (`global-settings.schema.json`) e chi legge cosa

`global-settings.json` dichiara in testa `"$schema": "./global-settings.schema.json"`. Lo schema
(JSON Schema draft-07) dà all'editor autocomplete e validazione live sulle chiavi: è la rete di
sicurezza più importante qui, perché una chiave digitata male non dà errore a runtime, il binding
.NET semplicemente non la trova e usa il default del modello `*Options`, in silenzio. L'autocomplete
dello schema è ciò che fa emergere il typo mentre scrivi, invece di lasciarti debuggare un valore "che
non viene applicato".

Non tutte le sezioni del file finiscono nel backend: il file è condiviso
da tre consumer (backend ASP.NET, frontend Node SSR, `scripts/deploy.sh`), e ognuno legge la sua fetta.
Lato backend, `Program.cs` lega come `IOptions<T>` `Security`, `Localization`, `Mail`, `ErrorReporting`, `Features` e `Frontend` (il campo `Origin`, per l'invalidazione della sitemap), più `Media`/`Notifications`
(`builder.Services.Configure<…>`), e legge `Custom` ad-hoc via `IConfiguration` (non un `*Options`
tipizzato). I codici di `Localization` vengono poi arricchiti nelle culture .NET da `EngineCultures`. Le sezioni `project` e `site` (più `frontend`/`backend` di deploy) non sono lette dal
backend: sono frontend-owned o di deploy. Una chiave applicativa dentro `site`
aspettandosi che il backend la veda non funziona, i valori liberi che il backend deve leggere vanno in
`Custom` (vedi [Sezione `Custom`](#sezione-custom-configurazione-libera)).

### Funzioni opzionali (`Features`)

Le funzioni che toccano dati personali o servizi esterni partono spente e si accendono una per una, con un flag dichiarato nello stesso file che il frontend compila: backend, navbar e Privacy Policy vedono sempre lo stesso stato.

- **Dove**: `Features` in `global-settings.json` (committato, nessun segreto), cinque booleani: `Login`, `PublicLogin`, `Mail`, `ErrorReporting`, `Forms`. Chiave assente = `false`. Lato backend si legge come `IOptions<FeaturesOptions>`.
- **Regola**: il flag accende, la configurazione nel `.local` è il requisito. Configurazione presente e flag spento = funzione spenta.

| Flag | Requisito nel `.local` | Effetto nel backend |
| :--- | :--- | :--- |
| `Login` | `Security.Token.SecretKey` valida | Login riservato (amministratori): controller di auth e protetti registrati. |
| `PublicLogin` | come `Login` | Stesso backend di `Login`; il frontend aggiunge link in navbar e sezione nella Privacy Policy. Vince su `Login`. |
| `Mail` | `Mail.Host` + `Mail.FromAddress` | `IEngineMailer.IsEnabled` vero ([§5](#5-mailer-ienginemailer)). |
| `ErrorReporting` | `ErrorReporting.WebhookUrl` | `IErrorReportingService.IsEnabled` vero ([§10](#10-error-reporting-webhook)). |
| `Forms` | — | Nessuno: accende la parte `form` della Privacy Policy. |
| `UserContent` | — | Nessuno: chi usa il sito vi carica o pubblica contenuti che altri vedono. Accende le parti `TOS/userContent` e `privacy/userContent` del progetto (le regole sui contenuti, come segnalarne uno illegale, cosa è visibile) e, nei Termini, il punto di contatto unico (Digital Services Act). |

**Il backend non parte** (`InvalidOperationException` con messaggio esplicito) se:
- un flag è acceso senza la sua configurazione (`FeaturesOptions.EnsureRequirements`), compresa una `SecretKey` non valida ([regole](#riferimento-completo-securityoptions-global-settingslocaljson--security));
- una chiave `Features`/`Features:*` o `Api`/`Api:*` arriva da variabili d'ambiente o riga di comando, **qualunque sia il valore**: il frontend le compila dal file e non vedrebbe l'override;
- un valore numerico è fuori dai limiti dello schema (`OptionsValidationException` col nome del campo): soglie e finestre del rate limiter e `StreamConnections` almeno 1, `Token.ExpirationSeconds` almeno 60, `Mail.Port` 1–65535, `Mail.TimeoutSeconds` 1–300, `Mail.MaxAttachmentBytes` non negativo, `Media.WebOptQuality` 1–100, `Media.WebOptCacheMaxMb` almeno 1, `Notifications.*Seconds` 1–300. Il controllo gira prima delle migrazioni del database.

`Features`, `Api`, `project`, `Localization` o `site` nel `.local` li rifiutano `generate:statics` e gli script di deploy, prima che il backend parta: sono sezioni che il frontend compila, e il build Docker legge il solo file base.

**Due controlli distinti su `SecurityOptions`**: `LoginEnabled` riflette i flag (`Login` o `PublicLogin`) ed è ciò che decide rotte, `AuthService` e `AccountService`; `SecretKeyProblem()` dice soltanto se la chiave è valida. Codice di progetto che chiede "il login è acceso?" legge `LoginEnabled`.

**Credenziali demo**: la verifica demo di `Services/AccountService.cs` (`admin`/`Password1!`) vale in Development e in nessun altro ambiente, Staging compreso: fuori da Development, finché nel file resta l'hash della password demo, ogni tentativo di login è rifiutato (401, errore nel log).

### Ordine della pipeline HTTP

L'ordine dei middleware è critico e va mantenuto. I primi 6 vivono dentro `UseTemplateSecurity()` (`Engine/Security/SecurityExtensions.cs`), gli altri in `Program.cs`:

Prima di tutti, `UsePathBase` col prefisso delle API (`Api.Prefix` di `global-settings.json`, `/api` se assente): `/api/x` vale `/x`. Il Node SSR chiama il backend con lo stesso percorso del browser (che passa dal proxy del frontend), così la cache HTTP di Angular riconosce nel browser le risposte già ottenute dal server. Il percorso senza prefisso resta valido. Il prefisso lo compila anche il frontend: per questo sta solo in `global-settings.json`, come `Features` (in variabili d'ambiente ferma l'avvio, nel `.local` ferma build e deploy), e il backend non parte se non è un segmento solo, minuscolo, o se coincide col primo segmento di una sua rotta (`ApiOptions`).

| # | Middleware | Perché in questa posizione |
| :-- | :--- | :--- |
| 1 | Request-id | Riusa `X-Request-Id` in ingresso (dall'SSR Node, se valido) come `TraceIdentifier`, altrimenti tiene quello di default; lo riflette in risposta, anche su quelle d'errore (scritto all'avvio della risposta, dopo che `UseExceptionHandler` ha svuotato gli header). **Per primo**: ogni log/middleware successivo — inclusi quelli dei passi sotto — lo eredita. Aggiunto anche ai `ProblemDetails` via `CustomizeProblemDetails`. |
| 2 | `UseForwardedHeaders` (sempre) | Ricostruisce l'IP del visitatore da `X-Forwarded-For` (e lo schema da `X-Forwarded-Proto`): il rate limiter partiziona per IP. Accettati soltanto da loopback e dalla rete Docker del progetto (le reti delle interfacce del container, lette all'avvio), cioè dal Node SSR, con un hop (`ForwardLimit = 1`): il Node li riscrive con un IP già risolto. Il gateway della rete, da cui arriva un proxy dell'host verso il backend esposto, è fidato solo con `BehindProxy: true`. Da un IP pubblico o da un altro progetto sulla stessa macchina si ignorano, niente spoofing. Senza, tutti i visitatori finirebbero nel bucket del container frontend. |
| 3 | `UseCors` | I preflight `OPTIONS` che il browser manda prima delle chiamate cross-origin vengono gestiti qui e **non consumano il budget del rate limiter**. |
| 4 | `UseExceptionHandler` + `UseStatusCodePages` | Prima del rate limiter: cattura anche eventuali eccezioni interne del limiter. I 429 di `OnRejected` non passano da qui (non sono eccezioni). |
| 5 | Security headers (se `Security.Headers` presente) | Header browser-facing da `security-headers.json`, applicati a ogni risposta. **Prima del rate limiter**, così li porta anche il 429 di `OnRejected`. CSP esclusa (irrilevante su JSON, gestita dall'SSR). HSTS col valore del file, sulle sole richieste HTTPS, non per un host di loopback né in Development. |
| 6 | `UseRateLimiter` | Fail fast: un client abusivo viene bloccato subito, senza sprecare i middleware successivi. |
| 6b | `UseHsts` | Subito dopo il rate limiter, solo se `security-headers.json` non porta `Strict-Transport-Security` e mai in Development. |
| 7 | `UseRequestLocalization` | Da qui in poi `IStringLocalizer` risolve nella lingua di `Accept-Language`. Per questo `OnRejected` del limiter (che sta **prima**) ricava la cultura a mano, e `ApiExceptionHandler` la rilegge da `IRequestCultureFeature`. |
| 8 | `UseAuthentication` → `UseAuthorization` | API key e JWT validati dopo i filtri "di costo" (CORS, rate limit). |
| 9 | `MapControllers` + `MapHealthChecks("/health")` | `/health` è `AllowAnonymous`. |

### Comportamento Serializzazione JSON (Risposte API)

Tutti i controller usano queste opzioni globali, applicate automaticamente a tutte le risposte:

| Comportamento | Impostazione | Effetto |
| :--- | :--- | :--- |
| Campi `null` | `WhenWritingNull` | Omessi dal JSON — il client non li vede |
| Enum | `JsonStringEnumConverter` | Serializzati come stringa, non numero |

Un campo `null` nel DTO non appare nella risposta JSON. Se il frontend si aspetta un campo assente come `null` funziona; se si aspetta un campo assente come un valore di default va gestito lato client.

> Queste sono le opzioni delle risposte API (registrate in `AddJsonOptions`, `Program.cs`). Per i file di contenuto (`data/*.json`) lo store usa invece l'istanza condivisa `EngineJson.Web` (`Engine/EngineJson.cs`): convenzioni web + enum come stringhe, un'unica istanza così la cache dei metadata di System.Text.Json viene riusata da tutti i consumatori.

### `Content-Language` nelle Risposte

`ApplyCurrentCultureToResponseHeaders = true` fa sì che ogni risposta includa l'header `Content-Language` con la lingua effettivamente usata (es. `Content-Language: it`). Il frontend lo legge per sapere in quale lingua sono localizzati i messaggi di errore.

### Unico Provider Cultura: `Accept-Language`

`RequestCultureProviders` contiene il provider `AcceptLanguageHeaderRequestCultureProvider` e nessun altro. Provider da cookie e da URL non sono attivi: la lingua viene sempre dall'header `Accept-Language` della chiamata.

Il frontend instrada le pagine per lingua via path (`/en/...`, vedi [Lingua nell'URL](../frontend/README.md#lingua-nellurl-instradamento-per-lingua) nel frontend) ma deduce la lingua dal path e la inoltra come header `Accept-Language` a ogni chiamata verso questo backend (`base-api.service.ts`): il backend legge l'header che riceve, nessun path da interpretare. Un provider da URL qui sarebbe ridondante, non mancante.

#### Riferimento `LocalizationOptions` (`global-settings.json` → `Localization.*`)

Le lingue sono codici a due lettere dichiarati in `global-settings.json` → `Localization` (dichiarazione semplice, letta anche dai consumatori sincroni a module-load del frontend). Il backend li arricchisce nelle `CultureInfo` tipizzate via `EngineCultures` (`Engine/Localization/EngineCultures.cs`), che alimenta `UseRequestLocalization`. Aggiungere una lingua = aggiungere il codice qui (più i cataloghi i18n e i file legali del frontend).

| Chiave | Tipo | Default | Comportamento |
| :--- | :--- | :--- | :--- |
| `DefaultLanguage` | `string` | `"it"` | Lingua di fallback (codice ISO 639-1): usata quando `Accept-Language` non corrisponde, e seconda priorità nella risoluzione i18n dei file `data/*.json`. Deve stare fra le `SupportedLanguages`: altrimenti il backend non parte (`EngineCultures.Default`) e il build del frontend si ferma. |
| `SupportedLanguages` | `string[]` | `[]` (il template dichiara `["it","en"]`) | Lingue riconosciute: un oggetto JSON è un blocco i18n quando *tutte* le sue chiavi sono fra queste (vedi `LocalizedJson`). Nella scelta della lingua della richiesta un codice regionale vale per la sua lingua (`pt-BR` → `pt`), come nel frontend, che manda `Accept-Language` col solo codice di lingua. |

> `LocalizationOptions.SupportedLanguages` ha default vuoto di proposito: il binder di config .NET appende l'array bound al default della proprietà: un default non vuoto si sommerebbe ai codici di `global-settings.json` (`["it","en"]` default + `["it","en"]` config ⇒ 4 voci duplicate). Con default vuoto il config sostituisce pulito.

#### Backend e frontend: stessa fonte, culture indipendenti

Le lingue sono dichiarate una volta in `Localization.SupportedLanguages`; backend e frontend ne derivano la cultura in modo indipendente, senza un endpoint condiviso a fare da ponte:

- **Backend** — dai codici, via `EngineCultures`/`CultureInfo`, per i propri usi: `UseRequestLocalization` (la cultura della chiamata da `Accept-Language`) e i **messaggi d'errore/validazione localizzati** (`.resx`).
- **Frontend** — deriva tutto da `Intl` (ECMA-402/CLDR): locale, formattazione (date/valuta/numeri), nomi giorno e nomi nativi delle lingue. Autonomo (nessuna chiamata al backend, corretto anche offline) e disaccoppiato da come il backend gestisce la propria cultura.

#### Riferimento `MediaOptions` e `NotificationsOptions` (`global-settings.json`)

Altre opzioni di configurazione infrastrutturale configurabili in `global-settings.json`:

- **`Media`**: controlla la variante web-ottimizzata dei file.
  - `WebOptQuality` (`number`, default `85`): Qualità WebP usata dal converter.
  - Le dimensioni ammesse per `?webopt=true&size=N` NON sono qui: sono una whitelist fissa dell'Engine (`AllowedWebOptSizes` in `EngineBlobController.cs`, rispecchiata lato frontend da `ALLOWED_WIDTHS` in `asset-config.ts`, coppia controllata in CI da `scripts/test/webopt-sizes-check.sh`), non una scelta per-progetto.
- **`Notifications`**: controlla i parametri di streaming (SSE).
  - `HeartbeatSeconds` (`number`, default `25`, fra 1 e 300): Frequenza in secondi dei frame keep-alive di `EngineNotificationStreamController`, per impedire il drop della connessione da parte del CDN/reverse proxy.
  - `ReconnectDelaySeconds` (`number`, default `5`, fra 1 e 300): Tempo suggerito al browser per la riconnessione (`retry:`).
  - Un valore oltre 300 ferma l'avvio, come quelli sotto 1.

#### `Backup` (copie di sicurezza)

`Backup` in `global-settings.json` (committabile, senza segreti; un server lo cambia in `global-settings.local.json`) dice quante copie di sicurezza restano e per quanto: `Retention` (obbligatorio, il numero di copie) e `MaxDays` (facoltativo, l'età massima in giorni), entrambi da 1 a 3650, con lo schema in `global-settings.schema.json`. È una fonte sola perché lo leggono in tre: `scripts/backup.sh`, che senza `Backup` non fa copie e non accetta variabili d'ambiente al suo posto; il deploy, che con `Backup` dichiarato copia i volumi del lato pubblicato prima di toccare la produzione; la Privacy Policy, che lo scrive in «Copie di sicurezza». Il backend non lo usa. Un `data-policy.json` o `data-policy.local.json` rimasto nella cartella del backend o in quella sopra ferma l'avvio (`EngineStartup.EnsureNoDataPolicyFile`), anche se contiene il solo `$schema`: nessuno lo legge, e il `Backup` che contiene non verrebbe applicato né scritto nella Privacy. Lo stesso controllo lo fanno deploy, `backup.sh` e server SSR. Cosa resta dei file caricati e per quanto non è configurazione: lo decide il codice dello store del progetto ([§9](#9-dati-personali-export--diritto-alloblio) e [`EngineBlobController`](#engineblobcontroller--upload-download-cancellazione)), e la Privacy Policy lo dice nella parte `privacy/login` scritta dal progetto.

### Sezione `Custom` (Configurazione Libera)

`global-settings.json` include una sezione `"Custom": {}` per valori aggiuntivi del progetto senza toccare il codice infrastrutturale:

```json
"Custom": {
    "FeatureFlags": { "NuovaFunzione": true },
    "MaxUploadMb": 10,
    "Analytics": { "TrackingId": "UA-XXXXX" }
}
```

Backend: leggibile via `IConfiguration`:
```csharp
var maxUpload = builder.Configuration.GetValue<int>("Custom:MaxUploadMb");
var nuovaFunzione = builder.Configuration.GetValue<bool>("Custom:FeatureFlags:NuovaFunzione");
```

Frontend Node SSR: `getBr1Settings().Custom` (disponibile in `server-env.ts`).

Browser Angular: disponibile tramite `inject(APP_CUSTOM)`, l'SSR serializza `Custom` in `TransferState` e il browser la rilegge in idratazione (fallback `{}` senza SSR). Usa questo meccanismo per feature flag, limiti applicativi, ID di analytics: è l'escape hatch ufficiale per configurazione progetto-specifica senza aggiungere nuovi `*Options` a livello di schema. ⚠️ `Custom` è committabile e visibile al client: usalo per valori pubblici (feature flag, limiti, ID analytics). I segreti vanno in `global-settings.local.json`.

I valori per-ambiente (chiavi di servizi esterni, ID diversi tra dev e prod) vanno nella stessa sezione `Custom` di `global-settings.local.json`: è un uso previsto, il deep-merge li fonde sopra quelli committati. Restano comunque visibili al client, il `.local` li tiene fuori da git, non fuori dal browser.

### Sostituire un servizio dell'Engine (override via DI)

Le registrazioni vivono in `Program.cs`; il blocco `── SERVIZI APPLICATIVI ──` è la regione del progetto: qui aggiungi i tuoi servizi, leggi `Custom:` per il wiring condizionale e sovrascrivi un servizio dell'Engine registrando la tua implementazione. Per un singolo `GetService<T>` vince l'ultima registrazione: un `AddSingleton<IInterface, TuaImpl>()` in fondo al blocco rimpiazza il default senza cancellare la riga dell'Engine.

Concretamente, servizio per servizio:

- **`IContentStore`** — default `FileContentStore`. Registri `AddSingleton<IContentStore, EfContentStore>()` per migrare a un database senza toccare controller né `SiteService`.
- **`IIdentityStore`** — il template registra già **`Store/AppIdentityStore.cs`** (di **proprietà del progetto**, estende il default engine `FileIdentityStore` che legge `data/identity.json`). Due livelli di estensione: **(a) comporre da più fonti** — nel tuo `AppIdentityStore` fai l'override di `ComposeIdentityAsync(identity, language, ct)` (di serie restituisce l'identità letta dal file) per fondere nel modello pezzi presi altrove (es. orari o capitale da un DB/API) senza riscrivere la lettura del file; gira anche con `identity == null` (caso "tutto da un'API"). **(b) sorgente completamente diversa** — registri una tua `IIdentityStore` da zero. Il default engine (`FileIdentityStore` via `AddTemplateIdentity`, `TryAdd`) resta come rete di sicurezza. In entrambi i casi l'identità che esce deve avere una mail del titolare (`contatti.email` o `contatti.pec`): `GET /identity` la controlla su ciò che lo store restituisce, e senza risponde 503 (vedi [L'Identità del Sito](#lidentità-del-sito-iidentitystore-get-identity-dataidentityjson)).

- **`IBlobStore<TDetails>`** — nessun default dell'Engine: dove stanno i file caricati, e di chi sono, è una scelta del progetto (disco, database, object storage). Il template registra la demo `Store/AppBlobStore.cs` per `UploadDetails`; un progetto che accetta file la sostituisce, e ne registra uno per ogni controller dei caricamenti con un DTO diverso (vedi [`EngineBlobController`](#engineblobcontroller--upload-download-cancellazione)). È separato di proposito da `IContentStore` (binari caricati dagli utenti vs contenuti localizzati read-only).
- **`IPersonalDataStore<DataErasureRequest>`** — default vuoto `NullPersonalDataStore<>` (`TryAddSingleton`); il template registra `Store/AppPersonalDataStore.cs` col login acceso ([§9](#9-dati-personali-export--diritto-alloblio)).
- **`IEngineMailer`** — default `EngineMailer` (SMTP). Lo sostituisci con una tua implementazione di `IsEnabled`/`IsValidAddress`/`SendAsync` (es. l'API HTTP di un provider); coda e worker restano invariati.
- **`INotificationStream`** — default in-memory. Una tua implementazione (es. un backplane Redis) lo fa scalare oltre il singolo processo.
- **`ISessionRevocation`** — default `MemorySessionRevocation` (in-memory, per processo). Con più istanze del backend o account nel database registri la tua: per un database estendi `CachedSessionRevocation` (tre metodi), per Redis o altro implementi l'interfaccia riusando `SessionRevocation.SessionKey`/`LoginTimeMs`; vedi «Logout e revoca della sessione».
- **`IDeliveryService`** e **`INotificationGroupResolver`** — registrati con `TryAddSingleton`: basta registrare la tua versione (`AddSingleton<IDeliveryService, MiaPolicy>()` per una policy di consegna propria, `AddSingleton<…, UserGroupResolver>()` per il targeting per utente/tenant).

`IContentStore`, `IIdentityStore` e `IEngineMailer` sono registrati con `AddSingleton`; `INotificationStream`, `IDeliveryService`, `INotificationGroupResolver`, `ISessionRevocation` e `IPersonalDataStore<>` con `TryAddSingleton`: in entrambi i casi la tua registrazione nel blocco vince. L'override di `IDeliveryService` compare in contesto in [§7](#7-task-in-background-e-delivery-notificaemail), il ruolo di `INotificationGroupResolver` in [§6](#6-notifiche-realtime-inotificationstream); questo elenco è il riferimento consolidato.

---

## 🛠️ Developer Journey: Aggiungere un Endpoint

Per aggiungere una nuova funzionalità API, segui questo flusso logico passo-passo.

### Passo 1: Definire il Modello DTO
Scrivi la classe di input/output nella cartella `Models/`. Non restituire oggetti di dominio grezzi: il DTO resta stabile anche quando lo store passa a un database.
```csharp
public class UserResponseDto {
    public string Name { get; set; }
}
```

### Passo 2: Recupero Dati (IContentStore e `data/`)

`IContentStore` è già implementato da `FileContentStore`: legge un file JSON da `data/`, lo cacha e lo restituisce nel tipo atteso. Nel template serve la galleria social demo:
```csharp
Task<Dictionary<string, string>> GetSocialAsync(CancellationToken cancellationToken = default); // mappa nome→URL (data/social.json)
```

Il `CancellationToken` arriva dal controller (basta dichiararlo come parametro dell'action: ASP.NET lo lega a `HttpContext.RequestAborted`) e viene propagato fino alla lettura del file: se il client abbandona la chiamata, l'I/O si interrompe. Mantenerlo nelle nuove firme: per lo store su DB diventa la cancellazione delle query.

> L'identità del sito è un sottosistema a parte dell'Engine, non passa da `IContentStore`. Vedi [L'Identità del Sito](#lidentità-del-sito-iidentitystore-get-identity-dataidentityjson) qui sotto.

`social.json` (mappa `nome → url` per la pagina demo Social, `GET /social`) è demo e `setup.mjs` la toglie: i social del brand stanno nell'identità, sotto.

Aggiungere un nuovo file di dati:
1. Metti il JSON in `data/` (es. `data/products.json`)
2. Aggiungi il metodo a `IContentStore` e implementalo in `FileContentStore` (entrambi in `Store/`, Dominio)
3. Inietta `IContentStore` nel `Service` e delegagli la lettura

```csharp
// IContentStore.cs
Task<UserResponseDto> GetUserAsync(string id);
```

#### L'Identità del Sito (`IIdentityStore`, `GET /identity`, `data/identity.json`)

L'identità (dati legali/anagrafici, profili social del brand, natura dell'entità) è un sottosistema dell'Engine, offerto ai figli: un progetto non scrive controller né service per servirla, l'Engine espone `GET /identity` e il figlio riempie soltanto `data/identity.json` (validato e auto-completato dallo schema dell'Engine `Engine/Models/Identity/identity.schema.json`, referenziato via `$schema`). La sorgente è il seam `IIdentityStore` (default file-based `FileIdentityStore`), sostituibile via DI per leggere da DB/API esterna (`AddTemplateIdentity` in `Program.cs`; vedi [Sostituire un servizio dell'Engine](#sostituire-un-servizio-dellengine-override-via-di)). È la sorgente unica di footer, pagine legali e dati strutturati SEO (JSON-LD: `sameAs` dai social, `@type` da `personal`).

`GET /identity` esige la API key, nessun login, e risolve i testi nella lingua di `Accept-Language`. L'identità servita ha sempre il nome del titolare (`ragioneSociale` o `titolareDelTrattamento.nome`) e una sua mail, `contatti.email` o `contatti.pec` (un indirizzo nudo accettato da `MailAddress`, senza nome visualizzato e con un punto nel dominio): le pagine legali rimandano «ai recapiti in fondo alla pagina» e la Privacy Policy deve dire chi è il titolare e come contattarlo (art. 13 GDPR). Il controllo sta nel controller, sull'identità già composta (file, `ComposeIdentityAsync` o lo `IIdentityStore` del progetto), e non all'avvio né nel deploy, perché l'identità può essere dinamica: senza il nome o senza una mail valida, compreso un file assente e nulla composto, `GET /identity` scrive un errore nel log e risponde **503** `IdentityContactMissingException` con `type: urn:br1:identity-contact-missing`. 503 e non 500 perché, come per `MailNotConfiguredException`, è il sito a non essere pronto, e un'identità composta altrove può tornare valida senza deploy; il `type` lo distingue da un 503 qualunque. Il server SSR non parte se la prima identità che riceve è senza nome o mail, e dopo l'avvio le pagine legali rispondono 503 ([frontend/README.md](../frontend/README.md) «Pagine legali (`legal`)»). Gli altri campi restano facoltativi: un campo assente toglie da footer, social e JSON-LD ciò che lo usa. Un valore presente ma malformato (email o PEC, telefono, `nazione` non ISO 3166-1 alpha-2, `currency` non ISO 4217) fa rispondere `GET /identity` con 500 e lascia l'errore nel log: `identity.json` è configurazione committata, e un dato sbagliato non passa in silenzio. Schema di `SiteIdentity` (tutti i campi opzionali; i campi testuali accettano stringa o blocco localizzato `{ "it": …, "en": … }`, risolto da `LocalizedJson`):

```csharp
SiteIdentity {
    bool     Personal             // false = Organization (default), true = Person (JSON-LD @type)
    string?  BusinessType         // Attività fisica: sottotipo schema.org (es. "Restaurant"/"Store"/
                                  // "LocalBusiness"). Valorizzato → @type = quello, con indirizzo e
                                  // openingHoursSpecification SUL NODO; ha la precedenza su Personal.
                                  // Stringa libera (non enum: 150+ sottotipi che evolvono), validità tua
    string?  RagioneSociale
    string?  PartitaIva
    string?  CodiceFiscale        // Se distinto dalla P.IVA
    Address? SedeLegale { Via, Civico, Cap, Citta, Provincia, Nazione }   // → PostalAddress.
                                  // Nazione = codice ISO 3166-1 alpha-2 (es. "IT"): il frontend ne deriva
                                  // il nome (Intl.DisplayNames), il JSON-LD addressCountry usa il codice
    Address? SedeOperativa { … }  // Sede fisica al pubblico se ≠ legale; usata come address del brand
                                  // solo con BusinessType valorizzato; assente → ripiega su SedeLegale
    ContactInfo? Contatti { Telefono, Email, Pec }                        // → ContactPoint
    CompanyDetails? DatiSocietari {
        RegistroImprese, NumeroRea
        string?   Albo              // Albo/ordine professionale, scritto come va pubblicato
        decimal?  CapitaleSociale
        bool?     CapitaleInteramenteVersato
        bool?     IsSocioUnico
        bool?     InLiquidazione
        string?   CodiceSdi         // Codice SDI fatturazione elettronica
    }
    List<SocialLink>? Social      // Profili social del brand. Voce = URL nudo, o { url, name } con
                                  // etichetta (anche localizzata) resa SOLO nel footer. Icona/sameAs
                                  // usano l'URL → ammessi più profili dello stesso social
    List<OpeningHoursInterval>? OpeningHours  // Lista di intervalli TIPIZZATI: { Day: DayOfWeek, Opens/Closes:
                                  // TimeOnly }. Dichiari DayOfWeek.Tuesday + TimeOnly, non stringhe; sul filo è
                                  // { day:"Tuesday", opens:"09:00", closes:"18:00" } (converter). Più voci sullo
                                  // stesso giorno = più fasce; il frontend deriva resa e OpeningHoursSpecification
    string?  Currency             // ISO 4217 (es. EUR) per i valori monetari (capitale); omessa → EUR
    string?  RappresentanteLegale // Dato noto e tipizzato (anche localizzato), reso dal footer se ci metti il suo campo
    LegalRole? TitolareDelTrattamento     { Nome, Email }  // GDPR art. 4.7, SOLO se diverso da
                                  // RagioneSociale/RappresentanteLegale (nelle realtà con più persone può
                                  // essere un altro soggetto). NESSUN fallback: nella maggior parte dei siti
                                  // (una sola persona) il titolare coincide con l'azienda, già esposta da
                                  // RagioneSociale/Contatti.Email — ripeterlo sarebbe rumore, non un dato in
                                  // più. Assente → resta null, il frontend mostra solo l'identità generale
    LegalRole? ResponsabileProtezioneDati { Nome, Email }  // DPO (GDPR art. 37), solo se designato.
                                  // Nessun fallback: la designazione non è obbligatoria per ogni realtà, un
                                  // DPO presunto inventerebbe una carica inesistente. Assente → resta null,
                                  // il frontend nasconde la riga
    Dictionary<string,string>? MetadatiAggiuntivi  // Valori flat: string, non object. NON reso dall'identità
                                  // (solo dati noti); contenitore generico per il progetto
    Dictionary<string,object>? Extra              // via di fuga: proprietà schema.org arbitrarie, fuse
                                  // PER ULTIME nel nodo entità brand → sovrascrivono i default (anche
                                  // @type → LocalBusiness); restano dell'Engine solo @context e @id
}
```

Esempio `data/identity.json`:
```json
{
    "$schema": "../Engine/Models/Identity/identity.schema.json",
    "personal": false,
    "ragioneSociale": "Acme Srl",
    "partitaIva": "IT12345678901",
    "sedeLegale": {
        "via": { "it": "Via Roma 1", "en": "1 Rome Street" },
        "civico": "1", "cap": "20100", "citta": "Milano", "provincia": "MI", "nazione": "IT"
    },
    "contatti": { "email": "info@acme.it", "pec": "acme@pec.it", "telefono": "+39 02 1234567" },
    "datiSocietari": { "registroImprese": "MI-1234567", "numeroRea": "MI-123456", "capitaleSociale": 10000.00 },
    "social": [
        "https://facebook.com/acme",
        { "url": "https://www.linkedin.com/company/acme", "name": "LinkedIn — Acme HQ" }
    ],
    "currency": "EUR",
    "responsabileProtezioneDati": { "nome": "Dott.ssa Rossi", "email": "dpo@acme.it" },
    "extra": { "foundingDate": "2010-05-01", "slogan": "Il claim del brand" }
}
```

> Gli orari (`openingHours`) non stanno nel file: lo schema non li ammette, e si valorizzano da codice in `ComposeIdentityAsync` (vedi AGENTS.md «Comporre l'identità da una fonte diversa dal file»), perché cambiano per stagione e festività più spesso di un deploy.

> `titolareDelTrattamento` qui è omesso di proposito: come `responsabileProtezioneDati`, nessun fallback automatico. Nella maggior parte dei siti (Acme è un'unica persona) il titolare coincide con l'azienda stessa, già esposta da `ragioneSociale`/`contatti.email` — dichiararlo di nuovo qui sarebbe rumore. Valorizzalo quando il titolare va distinto (es. `{ "titolareDelTrattamento": { "nome": "Socio B", "email": "privacy@acme.it" } }` in una realtà con più soci, dove il titolare non è l'amministratore che compare in `rappresentanteLegale`).

> Cosa diventa SEO (JSON-LD): l'Engine costruisce l'entità brand (`Organization`/`Person`) con `sameAs` (dai social) e `address`/`contactPoint`/`vatID`/`taxID` — questi ultimi se il progetto figlio li ha abilitati per campo con `configSEO: { jsonld: { indirizzo, telefono, email, partitaIva, codiceFiscale } }` in `site.ts` (default `false` — eccetto `partitaIva`, `true`: identificativo numerico puro, già pubblico per legge — stessi nomi dei campi di `identity`/`Contatti` che ciascuno gate — vedi [JSON-LD Strutturato](../frontend/README.md#json-ld-strutturato-grafo-schemaorg) nel frontend) — più `hoursAvailable` dagli orari, `availableLanguage` dalle lingue del sito, e, per `Organization`, `legalName` (sempre, da ragione sociale). Gli orari sono una lista di intervalli tipizzati (`DayOfWeek` + `TimeOnly`): chi sviluppa dichiara `DayOfWeek.Tuesday`/`TimeOnly`, non stringhe né nozioni di schema.org; il frontend ne deriva sia la resa leggibile (fondendo i giorni con orari identici, es. "Lun–Ven") sia le `OpeningHoursSpecification` (dove `DayOfWeek` è già il nome `schema.org/Tuesday`). I social sono una lista di URL (stringa nuda, o `{ url, name }` con un'etichetta resa nel footer e basta): l'icona e il `sameAs` usano l'URL, e più profili dello stesso social convivono. La valuta dei valori monetari è un fatto dichiarato (`currency`), non dedotto dal locale del visitatore: il frontend formatta gli importi con quella valuta nella lingua corrente. Per qualsiasi proprietà schema.org non tipizzata (es. `geo`, `foundingDate`, campi di `LocalBusiness`) c'è la via di fuga `extra`: viene fusa così com'è nel nodo entità brand, senza toccare modello né adapter, l'Engine non diventa mai un collo di bottiglia. Le proprietà strutturali dell'Engine vincono sulle collisioni; la validità schema.org di `extra` è a carico del progetto, ma la sicurezza no: l'Engine escapa l'output JSON-LD (`<`/`>`/`&` → `\uXXXX`): nemmeno un valore ostile in `extra` (o da un CMS/DB) rompe il `<script>` o inietta markup.

> `MetadatiAggiuntivi` è `Dictionary<string, string>`: i valori sono stringhe semplici dopo la risoluzione della localizzazione. Non annidare oggetti complessi qui; usa `DatiSocietari` per dati strutturati.

> `data/` è codice, e viene copiato in build automaticamente: il `backend.csproj` contiene
> `<Content Update="data\**\*" CopyToOutputDirectory="PreserveNewest" />`, ogni file dentro `data/`
> (a qualunque profondità, `**`) viene copiato accanto alla DLL a ogni build e finisce nell'immagine
> Docker. Un JSON nuovo in `data/` funziona subito, con `dotnet run`, `publish` e Docker,
> senza toccare il `.csproj`. Al contrario, un file di dati piazzato fuori da `data/` (es. accanto
> al `.cs` che lo legge) "funziona con `dotnet run` ma sparisce dopo `publish`/Docker": non viene copiato
> nell'output, e a runtime `FileContentStore` non lo trova → `NotFoundException` (404). Regola pratica:
> i contenuti stanno in `data/`, sempre.
>
> Specularmente, `uploads/` è escluso dalla compilazione: il `.csproj` rimuove `uploads\**\*` da
> `Compile`, `Content` e `None`. È una cartella di dati runtime (file caricati dagli utenti, vedi
> `IBlobStore` del progetto, quando scrive su disco), non sorgente: un `.cs` finito lì per errore (o caricato da un utente) non viene
> mai compilato nell'assembly. `data/` (asset di build, parte del codice) e `uploads/` (volume runtime,
> dati dell'utente) hanno ruoli opposti e il `.csproj` li tratta in modo opposto.

> Nota sulla lingua: `GET /identity` passa a `IIdentityStore.GetIdentityAsync` la lingua `CurrentLanguage` del controller, cioè `CultureInfo.CurrentCulture` impostato da `UseRequestLocalization` all'inizio della pipeline. Se leggi fuori da un contesto HTTP (es. job in background), passa la lingua esplicitamente: lì la cultura è quella di default del processo.

### Passo 3: La Business Logic (Services)
Tutta la logica va qui. Inietta lo store, manipola i dati, lancia eccezioni personalizzate se necessario.
```csharp
public class UserService
{
    private readonly IContentStore _store;
    public UserService(IContentStore store) => _store = store;

    public async Task<UserResponseDto> ProcessUser(string id)
    {
        var user = await _store.GetUserAsync(id);
        // "utente" è il NOME della risorsa (finisce in {0} del messaggio localizzato),
        // non il messaggio completo. Senza parametro → chiave generica "error_not_found".
        if (user == null) throw new NotFoundException("utente");
        return user;
    }
}
```

### Passo 4: Il Thin Controller
Infine, il controller. Scegli se pubblico o protetto, inietta il Servizio e delega il lavoro. Il controller deve rimanere "magro".
```csharp
[Route("api/v1/users")]
public class UsersController : EngineProtectedController
{
    private readonly UserService _userService;

    public UsersController(UserService userService, ILogger<UsersController> logger)
        : base(logger) => _userService = userService;

    [HttpGet("{id}")]
    public async Task<IActionResult> GetUser(string id)
    {
        var result = await _userService.ProcessUser(id);
        return Ok(result);
    }
}
```

---

## 🔐 Sistema di Login e Sessioni JWT

Il login è opzionale: si accende con `Features.Login` o `Features.PublicLogin` in `global-settings.json` e richiede `Security.Token.SecretKey` in `global-settings.local.json` (almeno 32 byte UTF-8, niente spazi o a capo ai bordi, diversa dal segnaposto dell'esempio). Spento, i controller di autenticazione e quelli protetti escono dalla discovery al boot.

> `setup.mjs` genera la `SecretKey` ma lascia `Features` tutto spento: un figlio nasce col login spento. Attivarlo è una scelta esplicita: `Features.Login` o `PublicLogin` e verifica propria al posto della demo (`admin`/`Password1!`) in `Services/AccountService.cs`. Nella copia di sviluppo del repository, se `global-settings.local.json` manca, lo scrive con le stesse chiavi generate il primo che parte fra `generate:statics` e il backend (`Engine/LocalSettingsFile.cs`, solo ambiente Development e solo con `global-settings.json` nella root accanto): è il motivo per cui il template, che ha `PublicLogin` acceso per la demo, parte su un clone fresco. In Docker e negli altri ambienti il file non si crea mai: login acceso senza `SecretKey` ferma l'avvio, per scelta.

### Architettura del Payload di Sessione

Il JWT trasporta un payload tipizzato nel claim `"session"`. L'Engine gestisce il meccanismo (serializzazione/deserializzazione generica); la forma del payload la definisce il progetto.

Il contratto vive in due posti speculari da tenere in sincronia a mano:

| File | Layer | Descrizione |
| :--- | :--- | :--- |
| `backend/Models/SessionInfo.cs` | Progetto (personalizzabile) | Record C# serializzato nel JWT |
| `frontend/src/app/core/dto/session.dto.ts` | Progetto (personalizzabile) | Interfaccia TypeScript speculare |

Per aggiungere un campo al payload di sessione, modificalo in entrambi i posti:
```csharp
// backend/Models/SessionInfo.cs
public record SessionInfo
{
    public string UserId { get; init; } = "";
    public string DisplayName { get; init; } = "";
    public string[] Roles { get; init; } = [];
    public string Department { get; init; } = ""; // <-- aggiunto
}
```
```typescript
// frontend/src/app/core/dto/session.dto.ts
export interface SessionInfo {
    userId: string;
    displayName: string;
    roles: string[];
    department: string; // <-- aggiunto (camelCase: il backend serializza con JsonSerializerDefaults.Web)
}
```

> Il JWT è leggibile dal client (Base64, non cifrato). Non mettere dati sensibili nel payload.

> Se i due file divergono, il sintomo è silenzioso, non un errore: `User.GetSession<T>()` deserializza case-insensitive e non lancia se un campo manca, un campo aggiunto nel backend e non nel frontend arriva `undefined` in TypeScript senza errori a compile-time né a runtime (il tipo `SessionInfo` lato frontend mente su cosa c'è nel token). Non c'è un check automatico che li tenga allineati: se sospetti un disallineamento, decodifica il JWT (es. su jwt.io, o `atob()` sul payload) e confrontalo a mano con `session.dto.ts`.

#### `SessionPayload` — Dettagli Implementativi

`SessionPayload` (`Engine/Security/SessionPayload.cs`) è la colla tra il JWT e il payload tipizzato del progetto.

`SessionPayload.Claim<T>(T value)` serializza il payload in JSON con `JsonSerializerDefaults.Web` (camelCase, invariant culture) e restituisce un `Claim` di tipo `"session"`. Il camelCase è load-bearing: è quello che il frontend TypeScript riceve.

`User.GetSession<T>()` è un extension method su `ClaimsPrincipal`. Trova il claim `"session"`, lo deserializza in `T` con le stesse opzioni Web (case-insensitive in lettura). Restituisce `null` senza lanciare eccezioni se il claim manca o il JSON è malformato. Controlla sempre il risultato:

```csharp
var session = User.GetSession<SessionInfo>();
if (session is null)
    throw new UnauthorizedException(); // token valido ma senza payload di sessione
```

Dentro un controller derivato da `EngineProtectedController` c'è la comodità equivalente `CurrentSession<T>()` (stesso spirito di `CurrentLanguage` per la lingua): `CurrentSession<SessionInfo>()` invece di `User.GetSession<SessionInfo>()`, niente da importare. Fuori da un controller (es. in un servizio che implementa `IPersonalDataStore`) resta `User.GetSession<T>()` sul `ClaimsPrincipal` ricevuto: è il meccanismo, `CurrentSession<T>()` è lo zucchero sintattico per chi eredita già dalla base.

Le opzioni JSON sono identiche in scrittura e lettura: non cambiare la serializzazione in `Claim<T>` senza aggiornare anche `session.dto.ts` nel frontend.

### Emettere un Token (in `AuthController`)

`SignIn(claims)` (di `EngineAuthController`, cioè `AuthService.SignIn(Response, claims)`) firma il token, lo mette nel cookie `__Host-session` (`SessionCookie`: `HttpOnly`, `Secure`, `SameSite=Strict`, scadenza del token) e restituisce `SessionState`, cioè il payload di sessione e la scadenza in millisecondi: il browser non vede mai il token. Il middleware JWT lo legge dal cookie solo se la richiesta non porta `Authorization` e viene dalla stessa origine (`Sec-Fetch-Site` assente o `same-origin`); un client che non è il browser del sito usa invece `Authorization: Bearer` con un token di `AuthService.GenerateToken`. `SignIn` risponde `403` a una richiesta che dichiara un altro sito (`Sec-Fetch-Site` `cross-site` o `same-site`): nessuna pagina esterna fa entrare un visitatore in un account (login CSRF).

```csharp
var session = new SessionInfo
{
    UserId = "utente-id",
    DisplayName = "Mario Rossi",
    Roles = new[] { "admin" }
};
// Il payload di sessione, più un ClaimTypes.Role per ruolo: così [Authorize(Roles = "admin")] li vede (vedi sotto).
return Ok(SignIn(session, session.Roles));   // token nel cookie HttpOnly, al browser lo stato della sessione
```

`SignIn(claims)` resta per chi deve aggiungere claim propri oltre a payload e ruoli.

La verifica delle credenziali è logica di dominio del progetto e vive in `Services/AccountService.cs`, l'unico posto del progetto che conosce gli account degli utenti: `AuthController` le delega la verifica (e resta il punto HTTP: input, esito, emissione del token), `AppPersonalDataStore` le delega la cancellazione dell'account per il diritto all'oblio (vedi [§9](#9-dati-personali-export--diritto-alloblio)). Quando la sorgente cambia (Identity Provider, DB, file utenti) si riscrive l'interno di questa classe e nient'altro. Nella demo le credenziali vivono hardcoded lì: lo username `admin` (maiuscole ignorate), confrontato in tempo costante come le API key, e l'hash `PasswordHasher` di `Password1!`, verificato con `PasswordHasher.Verify` anche a username sbagliato (il tempo di risposta non dice quale dei due non corrisponde). Valgono in Development e in nessun altro ambiente (Staging compreso): altrove, finché resta l'hash demo, ogni login è rifiutato con 401. È una classe concreta senza contratto engine-side, di proposito: le sue firme parlano `SessionInfo`, che l'Engine non conosce, i confini contrattuali restano `EngineAuthController` e `IPersonalDataStore`. (Da non confondere con l'identità del sito, `IIdentityStore`: quella sono i dati legali del brand, non gli utenti.) Il meccanismo di emissione del token (`SignIn`, `SessionPayload.Claim`) è invece fornito dall'Engine.

Le due firme da rispettare (le stesse della demo, cambia il corpo):
```csharp
// Services/AccountService.cs — sostituisci solo l'interno, firme e nome classe invariati
public Task<SessionInfo?> ValidateCredentialsAsync(string? username, string? pwd, CancellationToken ct = default)
{
    // null se le credenziali non corrispondono; altrimenti il payload di sessione da firmare nel JWT.
    // Es.: query al tuo DB/IdP, poi new SessionInfo { UserId = utente.Id, Roles = utente.Ruoli, ... }.
}

public Task DeleteAccountAsync(SessionInfo session, CancellationToken ct = default)
{
    // Diritto all'oblio: rimuovi/anonimizza l'account identificato da session.UserId.
}
```

#### `AuthService` — Claim Impliciti in Ogni Token

`AuthService.GenerateToken` include automaticamente questi claim in ogni token emesso, indipendentemente da quelli passati dal controller:

| Claim | Valore | Perché |
| :--- | :--- | :--- |
| `ClaimTypes.Role` | `"Authenticated"` | Richiesto dalla policy `RequireLogin` su `EngineProtectedController`. Senza di esso il token viene accettato come firma ma rifiutato dall'autorizzazione (403). |
| `"loginTime"` | Timestamp Unix UTC | Momento dell'emissione. Utile per "forza re-login se la sessione ha più di N ore" senza modificare il middleware. |
| `"loginTimeMs"` | Millisecondi Unix UTC | Lo stesso istante al millisecondo: la revoca confronta questo (`SessionRevocation.LoginTimeMs`), così un login subito dopo «esci da tutti i dispositivi» non cade nello stesso secondo della revoca. Un token che ha solo `loginTime` vale come emesso all'inizio del secondo: una revoca nello stesso secondo lo respinge. |
| `"sessionStart"` | Timestamp Unix UTC | Il login originale, uguale a ogni rinnovo: fissa il tetto di `POST /session/refresh`. |

Il token è firmato con HMAC-SHA256, e il middleware accetta quell'algoritmo e nessun altro (`ValidAlgorithms = HS256`, RFC 8725 §3.1): l'`alg` dell'header del token non sceglie niente. La scadenza assoluta è `Security.Token.ExpirationSeconds`. Il middleware JWT Bearer ha `ClockSkew = TimeSpan.Zero`: un token scaduto è immediatamente rifiutato, senza margine di grazia.

**Stato: `GET /session`.** Rende `SessionState` del token del cookie, senza rinnovarlo (`AuthService.Describe`). Il frontend lo chiede all'avvio quando ricorda una sessione, così uno stato rimasto senza cookie, ritoccato o contraffatto si corregge subito invece che alla prima chiamata autenticata.

**Rinnovo: `POST /session/refresh`.** `EngineSessionController` (Engine, `sealed`, dietro login: con il login spento non esiste) mette nel cookie un token nuovo a chi ne ha uno valido: `AuthService.RefreshAsync(user, Response, ct)` ricopia i soli claim di dominio (payload `session` e ruoli), riscrive `loginTime` e dà una nuova scadenza, mai oltre `sessionStart + MaxSessionSeconds` (`ExpirationSeconds + 10 × (ExpirationSeconds − 120 s)`, al massimo 20 ore: almeno dieci proroghe complete dall'avviso, due minuti prima della scadenza). Risponde `SessionState` come il login; se non c'è più niente da guadagnare (tetto raggiunto) `403`, non `401`, perché il client non deve scartare una sessione ancora valida. È il «Resta connesso» dell'avviso di scadenza (WCAG 2.2.1). Un token scaduto o revocato non arriva al controller (`401` dal middleware), quindi un account disabilitato o una sessione revocata non si rinnova. Una revoca che arriva mentre il rinnovo è in corso (il token vecchio era già autenticato) la vede `RefreshAsync`, che ricontrolla `LoginRevocation` e `ISessionRevocation` dopo aver preparato il token nuovo: `401` e nessun cookie, altrimenti il token nuovo, nato dopo la revoca, le sopravvivrebbe; chi ha account nel database e vuole ricontrollare altro al rinnovo lo fa in `ISessionRevocation` (`CachedSessionRevocation`), che il middleware consulta a ogni richiesta.

`RequireLogin` combina due schemi (API Key + JWT Bearer, vedi [Ordine della pipeline HTTP](#ordine-della-pipeline-http)). `LoginChallengeResultHandler` (`Engine/Security/`) distingue i due fallimenti possibili: nessun JWT valido presentato (Bearer assente, malformato o scaduto) → 401, "non so chi sei"; JWT valido ma privo del ruolo `Authenticated` (riga sopra) → 403, "so chi sei, non puoi". Senza questo handler il primo caso non darebbe un 401: ASP.NET Core considera "autenticata" una chiamata con almeno uno dei due schemi riusciti, ed è per questo che `RequireLogin` esige anche il claim `ApiKeyValidated` emesso da `ApiKeyHandler` (`SecurityDefaults.ApiKeyValidatedClaimType`): un JWT da solo, senza `X-Api-Key`, riceve 403 — `LoginChallengeResultHandler` guarda specificamente all'esito dello schema JWT per decidere quale dei due status restituire.

`AuthService` è un singleton (DI), registrato con `LoginEnabled` vero e in nessun altro caso.

> In test di integrazione: per raggiungere un endpoint `EngineProtectedController`, il token fake deve includere il ruolo `"Authenticated"` oltre alla firma corretta. Senza quel ruolo la risposta sarà 403, non 401.

#### Ruoli: payload di sessione e `ClaimTypes.Role`

I nomi dei ruoli di dominio stanno in costanti, `Models/Ruoli.cs` (`Ruoli.Admin`), gemelle di `Ruoli` in `frontend/src/app/core/dto/session.dto.ts`: il confronto è esatto, maiuscole comprese, e una stringa scritta a mano in un punto solo (`"Admin"` contro `"admin"`) dà un 403 a chi il ruolo ce l'ha.

Nel token convivono due nozioni di "ruolo", ed è utile tenerle distinte:

- **`SessionInfo.Roles`** (es. `["admin"]`) vive nel blob JSON del claim `"session"`: sono i ruoli **di
  dominio**, che rileggi con `User.GetSession<SessionInfo>()`. Senza altro sarebbero invisibili al motore di
  autorizzazione di ASP.NET.
- **`ClaimTypes.Role`** è ciò che leggono le policy native e `[Authorize(Roles = …)]`.
  `AuthService.GenerateToken` emette sempre `"Authenticated"` (l'interruttore loggato/non-loggato della
  policy `RequireLogin` che protegge `EngineProtectedController`).

Il template collega le due cose: `AuthController.Login` emette un `ClaimTypes.Role` per ogni voce di
`session.Roles` accanto al payload. Nel progetto `[Authorize(Roles = "admin")]` funziona
nativamente: la demo logga `admin` come ruolo reale, oltre che come dato di sessione.

```csharp
// AuthController.Login — i ruoli di dominio diventano claim che le policy native riconoscono
return Ok(SignIn(session, session.Roles));   // un ClaimTypes.Role per ruolo, accanto al payload
```

Per un controllo puntuale resta possibile anche l'enforce imperativo, senza policy:
`if (User.GetSession<SessionInfo>()?.Roles.Contains("admin") != true) throw new ForbiddenException();`.

### L'orologio dei token (`TimeProvider`)

Emissione, scadenza e revoca dei token leggono **la stessa ora**, quella del `TimeProvider` registrato in DI (anche i claim `nbf` e `iat`, che il gestore JWT altrimenti riempie con l'orologio di sistema: con un orologio finto diverso da quello vero il token nascerebbe «non ancora valido»). L'Engine registra `TimeProvider.System` (`TryAdd`) in `AddTemplateSecurity`; un progetto o un test che registra il proprio `TimeProvider` vince, e `AuthService` (claim `exp` e `loginTime`), `MemorySessionRevocation` e il controllo di scadenza del middleware JWT lo seguono. Con un orologio fisso la scadenza e la revoca si provano senza aspettare né dormire:
```csharp
// nel test: l'orologio prima di AddTemplateSecurity (o come override nella factory)
services.AddSingleton<TimeProvider>(orologioFisso);
// poi: GenerateToken() → avanzi l'orologio di 61 secondi → la stessa richiesta risponde 401
```
Perché un controllo di scadenza proprio: IdentityModel 8.x legge `DateTime.UtcNow` e non ha un punto di iniezione. L'Engine imposta un `LifetimeValidator` con le stesse regole e le stesse eccezioni di quello di serie (nessun margine, `ClockSkew` è zero; senza `exp` il token non vale), quindi il `401` e il suo messaggio non cambiano. Non passano dal `TimeProvider` i timestamp che sono solo dati di un payload (la data di una notifica, quella di una segnalazione d'errore): non decidono niente. Un `AuthService` costruito a mano come prima (`new AuthService(options)`) funziona uguale, con l'orologio di sistema.

### Leggere la Sessione (in `ProtectedController`)

```csharp
[HttpGet("ping")]
public IActionResult Ping()
{
    var session = CurrentSession<SessionInfo>(); // null se token assente o malformato
    return Ok(new { status = "ok", session });
}
```
Ricetta rapida: [AGENTS.md](../AGENTS.md#leggere-la-sessione).

**Sessione facoltativa su un endpoint pubblico.** `EngineApiController` (chiave API e basta) espone `OptionalSessionAsync<T>()`: se la richiesta porta un token valido, dal cookie o in `Authorization: Bearer` (firma, scadenza, revoca: lo stesso schema JWT dei controller protetti) rende la sessione, altrimenti `null`, senza mai rispondere 401. Un token scaduto o revocato vale come un visitatore, e con il login spento è sempre `null`. Serve a un endpoint che risponde a tutti ma dà di più a chi è loggato; per un endpoint riservato resta `EngineProtectedController`.

### Cambio password

Il cambio password è del progetto, non dell'Engine, e il template non ne porta uno: come sono fatti gli account, dove sta l'hash e quali regole valgono lo sa solo il progetto. L'Engine dà i pezzi: `PasswordHasher` (sotto) per verificare l'attuale e salvare la nuova, `AuthService.RevokeOtherSessionsAsync` per chiudere le altre sessioni e mettere nel cookie un token nuovo. Una password attuale sbagliata risponde **403**, non 401: il frontend tratta un 401 su una chiamata autenticata come sessione scaduta e farebbe uscire. Ricetta completa (backend e frontend) in [AGENTS.md](../AGENTS.md) «Cambio password».

### Hash delle password: `PasswordHasher`

`Backend.Security.PasswordHasher` (`Engine/Security/PasswordHasher.cs`): `Hash(password)` e `Verify(password, hash)` con PBKDF2-HMACSHA256 (600 000 iterazioni, sale casuale, confronto a tempo costante). Formato `{iterazioni}.{saltBase64}.{hashBase64}`: i parametri viaggiano con l'hash, quindi `NeedsRehash(hash)` dice quando un hash vecchio va riscritto al prossimo login riuscito. Un formato non valido è `false`, non un'eccezione. Il formato è un contratto: uno script esterno che produce hash per lo stesso database lo replica identico. Per un account inesistente si passa `null` come hash (`Verify(pwd, account?.PasswordHash)`). `Verify` costa sempre almeno le iterazioni correnti, anche con `null`, un hash malformato o uno con meno iterazioni: il tempo di risposta non rivela quali utenti esistono.

### Logout e revoca della sessione

Il JWT è stateless: togliere il cookie dal browser non invalida il token sul backend, che lo accetterebbe fino alla scadenza (`exp`, al massimo `Security.Token.ExpirationSeconds`). L'Engine porta due meccanismi per respingerlo prima, in `Engine/Security/SessionRevocation.cs`: `LoginRevocation` chiude un solo login (il logout, `POST /session/logout`), `ISessionRevocation` tutte le sessioni dell'utente.

**Cosa garantisce.** `RevokeAsync(user, ct)` segna l'istante per la sessione dell'utente (claim `session`); da lì il middleware JWT (`OnTokenValidated` in `SecurityExtensions`, che chiama `IsRevokedAsync`) respinge con `401` ogni token di quella sessione emesso fino a quell'istante, al millisecondo (claim `loginTimeMs`, o l'inizio del secondo di `loginTime` per un token che ha solo quello; entrambi scritti da `AuthService` a ogni emissione). Un login successivo alla revoca produce un token con `loginTimeMs` più recente e passa. Un token senza `loginTimeMs` né `loginTime` (emesso fuori da `AuthService`) è respinto se la sua sessione è revocata: non ha modo di dimostrare di essere nato dopo. La chiave è l'utente quando il payload di sessione implementa `ISessionSubject` (com'è il `SessionInfo` del template, con `UserId`): `AuthService.SignIn` scrive l'identificativo nel token (claim `sessionSubject`), nome e ruoli del payload possono cambiare, e `SessionRevocation.ForSubject(id)` dà l'utente da passare a `RevokeAsync` per chiudere le sessioni di un altro (un ban, un cambio di ruolo). Senza, la chiave è il payload intero, che deve allora essere uguale a ogni login dello stesso utente: due login hanno la stessa chiave, e una revoca li copre entrambi. Un payload con un valore che cambia a ogni login (un timestamp, un nonce) rompe questa proprietà: la revoca coprirebbe il solo token che l'ha chiesta. Lo stesso vale per un campo che cambia fra un login e l'altro, come `DisplayName` e `Roles`: un payload che li contiene implementa `ISessionSubject`.

**Chi la chiama.** `DELETE /me/data` e `POST /me/data/erase` ([§9](#9-dati-personali-export--diritto-alloblio)), prima di `EraseAsync`. Un cambio password del progetto (§«Cambio password») chiama `AuthService.RevokeOtherSessionsAsync(User, Response, ct)`: revoca tutte le sessioni e mette nel cookie un token nuovo per chi l'ha chiesto; se nel frattempo arriva un'altra revoca (un logout di questo login, un `DELETE /me/data`), risponde `401` senza cookie, come il rinnovo (ricetta in [AGENTS.md](../AGENTS.md#revocare-una-sessione-logout-con-effetto-sul-server)).

**Il logout.** `POST /session/logout` mette una voce in `LoginRevocation` per il login del token (claim `loginId`, un GUID per login che `AuthService` riporta nei rinnovi; un token emesso prima che esistesse usa `sessionStart`): i token di quel login rispondono `401`, quelli degli altri dispositivi no, e la risposta toglie il cookie. Un token senza `sessionStart` chiude tutta la sessione dell'utente. La voce sta in memoria quanto un token, per istanza: un riavvio la perde, come il default qui sotto. Il frontend lo chiama da `SessionLogoutService` senza aspettare la risposta, e la pagina esce subito anche offline. Il cookie HttpOnly però lo toglie solo questa risposta: se non arriva, il logout resta in sospeso (`sessione` vale `{"uscita":true}`) e il frontend lo riprova a tempo (da 15 secondi a 5 minuti), al ritorno della rete e alla prossima apertura del sito.

**Dove vive e dove si rompe.** Il default `MemorySessionRevocation` è un registro in `IMemoryCache` del processo backend, con una voce per la durata di un token (dopo, il token è scaduto da sé). Vale con il frontend su un altro server e dietro un reverse proxy, perché la revoca sta dove si validano i token, cioè nel backend, e il Node SSR fa solo da proxy. Non vale con due o più istanze del backend dietro un bilanciatore: ognuna ha la sua memoria, la revoca fatta su una non si vede sull'altra. Un riavvio del backend perde il registro: i token emessi prima del riavvio tornano validi fino a `exp`. Chi supera l'istanza singola registra la propria `ISessionRevocation` (Redis, o un database del progetto) nel blocco `── SERVIZI APPLICATIVI ──` di `Program.cs`, e vince sul default (`TryAddSingleton`); `SessionRevocation.SessionKey`/`LoginTimeMs` sono le chiavi condivise da riusare, così il middleware e `/me/data` non cambiano. L'istante salvato viene dal `TimeProvider` registrato, lo stesso con cui `AuthService` emette i token: `RevokeOtherSessionsAsync` emette il token nuovo al millisecondo dopo la revoca (con un orologio fermo lo dichiara), e così passa. Un archivio che tronca l'istante (un database ai secondi) va bene; uno che lo arrotonda per eccesso respingerebbe anche il token nuovo. A parità di millisecondo vince la revoca: un test con l'orologio fisso lo fa avanzare fra una revoca e un login o un rinnovo.


**Revoca nel database: `CachedSessionRevocation`.** Per un progetto con account veri (utenti, gruppi) la revoca sta nel database, non in memoria: regge i riavvii e più istanze, e disabilitare un account o cambiargli la password fa cadere subito le sessioni aperte. Si estende `CachedSessionRevocation` (`Engine/Security/CachedSessionRevocation.cs`) e si implementano solo tre metodi:
```csharp
public sealed class AccountSessionRevocation : CachedSessionRevocation
{
    private readonly IDbContextFactory<AppDbContext> _db;   // AppDbContext del progetto; singleton: la factory, non un DbContext iniettato
    public AccountSessionRevocation(IDbContextFactory<AppDbContext> db, IMemoryCache cache, TimeProvider clock) : base(cache, clock) => _db = db;

    protected override string? AccountKey(ClaimsPrincipal user) => user.GetSession<SessionInfo>()?.UserId;   // null = token di nessun account noto: respinto

    protected override async Task<AccountSessionState?> LoadStateAsync(string key, CancellationToken ct)      // null = account inesistente: respinto
    {
        await using var db = await _db.CreateDbContextAsync(ct);
        var u = await db.Utenti.AsNoTracking().Where(u => u.Id == key)
            .Select(u => new { u.Abilitato, u.SessioniValideDal }).FirstOrDefaultAsync(ct);
        return u is null ? null : new AccountSessionState(u.Abilitato, u.SessioniValideDal);
    }

    protected override async Task SaveValidFromAsync(string key, DateTimeOffset validFrom, CancellationToken ct)
    {
        await using var db = await _db.CreateDbContextAsync(ct);
        await db.Utenti.Where(u => u.Id == key).ExecuteUpdateAsync(s => s.SetProperty(u => u.SessioniValideDal, validFrom), ct);
    }
}
// Program.cs, blocco "── SERVIZI APPLICATIVI ──"
builder.Services.AddSingleton<AccountSessionRevocation>();
builder.Services.AddSingleton<ISessionRevocation>(sp => sp.GetRequiredService<AccountSessionRevocation>());   // vince sul default; lo stesso oggetto serve anche ad AccountService
```
Per chiudere le sessioni di un altro utente vale la stessa chiamata del default, `RevokeAsync(SessionRevocation.ForSubject(id), ct)`: se il tuo `AccountKey` non è l'identificativo così com'è, ridefinisci anche `AccountKeyForSubject`. Dopo aver cambiato lo stato di un account senza revocare (riabilitarlo) chiama `Forget(chiave)`. Se da una sessione non si risale a un account `RevokeAsync` lancia `InvalidOperationException`: una revoca mancata non passa per riuscita.

Cosa garantisce la base: `IsRevokedAsync` (a ogni richiesta autenticata) legge lo stato in cache per `CacheDuration` (30 s, `virtual`) e, con lo stato in cache, risponde senza attese; lo stato letto resta in cache 30 secondi per account; un token senza payload di sessione non è un login del progetto e non si revoca; un token con payload ma senza account noto, o di un account inesistente o disabilitato, è respinto; un token emesso fino a `ValidFrom` (compreso) è respinto, e uno senza `loginTime` non può dimostrare di essere successivo. Chi cambia un account dall'app chiama `Forget(key)` (o `await RevokeAccountAsync(key, ct)`, che scrive e dimentica) e l'effetto è immediato; un cambio fatto da fuori (uno script, un altro nodo) vale entro la durata.

---

### Testo per confronti e indirizzi: `TextFold`

`TextFold.Fold("Forlì")` → `forli` (minuscolo, senza segni diacritici) e `TextFold.Slugify("Pozzolo di Bore (Città)!")` → `pozzolo-di-bore-citta` (`maxLength` 60, `fallback` se non resta niente), in `Backend.Engine`. È la gemella di `foldText`/`slugify` del frontend (`core/engine/utils/text-fold.ts`): una ricerca lato server e un filtro lato client danno lo stesso risultato sullo stesso testo.

## 📦 Strumenti HTTP di Fabbrica

> I controller dimostrativi del template (galleria social, login demo, ping protetto) non sono
> documentati qui: il catalogo vive nella vetrina della demo del [README root](../README.md).
> Sono segnaposto: al `setup` scegli tra riusarli (rispondi `N`), li tieni e ne cambi il
> contenuto (i dati in `data/*.json`, la verifica delle credenziali, i filtri di dominio) o ne lasci
> non valorizzate le parti che non esponi, oppure l'eject (rispondi `s`), che li rimuove lasciando un
> `BaseController` vuoto. L'identità (`GET /identity`) non è demo: è dell'Engine e sopravvive
> sempre, il figlio riempie `data/identity.json` e basta. In entrambi i casi aggiungi accanto i
> controller del tuo dominio. Qui sotto restano gli strumenti che il template fornisce di default.

#### `IBlobStore<TDetails>` — dove il progetto tiene i file caricati

L'Engine non tiene file: tiene l'involucro di sicurezza intorno a chi li tiene. Dove finiscono (disco, database, object storage), chi ne è il proprietario, chi può sostituirli o cancellarli e cosa resta quando un account si cancella sono scelte di dominio, diverse da sito a sito, e vivono in un `IBlobStore<TDetails>` del progetto (`Engine/Blob/Blob.cs`). Prima l'Engine portava uno store su disco con un registro dei proprietari: ogni figlio lo ereditava anche quando non gli serviva, e chi ne voleva uno diverso doveva aggirarlo.

| Metodo | Cosa fa | Risposta del controller |
|---|---|---|
| `SaveAsync(upload)` | salva un file nuovo e conia lo slug | `200 { "slug": … }` |
| `OpenAsync(slug)` | il file aperto e non letto (stream, lunghezza, estensione, data) o `null` | `null` = 404 |
| `ReplaceAsync(slug, upload)` | salva il nuovo, toglie il vecchio, restituisce il nuovo slug | `null` = 404 |
| `DeleteAsync(slug, user)` | cancella per conto di `user` | `false` = 404 |

`BlobUpload<TDetails>` porta il contenuto già controllato e ripulito come stream (`Content`, da leggere una volta fino in fondo, con `Length`; lo chiude l'Engine), l'estensione normalizzata (`Extension`, minuscola, senza punto, fra quelle ammesse), il DTO validato (`Details`) e l'utente (`User`, una sessione ancora valida). Un permesso negato è una `ForbiddenException` (403), da lanciare prima di salvare o cancellare. Contratto dello slug: lo conia lo store e **non cambia mai contenuto** (una sostituzione dà uno slug nuovo), perché l'ETag della GET si basa su questo; per l'og:image da `blobGuid` ha la forma di serie, 32 cifre esadecimali e l'estensione (`$"{Guid.NewGuid():N}.{upload.Extension}"`), o serve `backend.blobUrl` in `site.ts`.

`StoredBlob(Content, Length, Extension, LastModified)` è il file come lo store lo apre: uno stream non ancora letto (un `FileStream`, la risposta di un object storage) e la lunghezza nota senza leggerlo. L'Engine legge solo quando serve il corpo, non per un 304 né per una variante `webopt` già in cache, e chiude lo stream a fine richiesta: un file grande non passa mai intero dalla memoria. Con uno stream che si riposiziona (`CanSeek`) la risposta porta `Content-Length` e accetta `Range`; altrimenti il file va sempre intero.

Lo slug che arriva a `OpenAsync`, `ReplaceAsync` e `DeleteAsync` è testo scritto da chi chiama, e `OpenAsync` lo riceve anche da un visitatore anonimo. L'Engine risponde 404 senza chiamare lo store per ciò che nessuno slug può essere (`BlobSlug.IsPlausible`: vuoto, oltre 255 caratteri, con `/`, `\`, `..` o caratteri di controllo) e non ne conosce la forma: lo store lo confronta con gli slug che ha coniato (una chiave cercata nel suo registro, o la forma esatta verificata) prima di farne un percorso o una chiave d'archivio.

`Store/AppBlobStore.cs` (Dominio) è nel template una **demo**, come le credenziali di `AccountService`: in Development tiene i file in memoria (tetto 256 MB, persi al riavvio; la pagina di prova e l'og:image da `blobGuid` funzionano), in ogni altro ambiente ogni chiamata dei caricamenti risponde 501 (`NotImplementedEndpointException`, con la nota per chi sviluppa che l'Engine scrive nel log una volta; export e cancellazione dell'account restano usabili, con uno store vuoto). Modifica e cancella il proprietario o un `admin`. Un progetto che accetta file la riscrive; uno store su disco (`uploads/`, il volume `uploads-data`, che `backup.sh` copia) con un registro dei proprietari su SQLite è nel [CHANGELOG](../CHANGELOG.md), pronto da incollare. Il volume e la cartella `/app/uploads` restano nel compose per questo.

#### `EngineBlobController` — Upload, Download, Cancellazione

`EngineBlobController<TDetails>` (`Engine/Controllers/EngineBlobController.cs`) è una base astratta: espone `GET {slug}`, `POST up`, `PUT {slug}`, `DELETE {slug}` sotto la rotta del controller concreto del progetto, che sceglie il proprio DTO. Nel template è `Controllers/BlobController.cs`, `[Route("blob")]` con `UploadDetails` (`Models/UploadDetails.cs`, la sola descrizione facoltativa, validata da `Validation/UploadDetailsValidator.cs`); un altro tipo di file con altre regole (gli avatar, i documenti di una pratica) è un altro controller con il suo DTO, la sua rotta e il suo `IBlobStore<T>`. Nel controller restano la parte HTTP e la sicurezza, uguali per ogni sito: login per scrivere, limite di dimensione, estensioni ammesse, firma delle immagini, pulizia dei metadati, sessione ricontrollata a corpo arrivato, DTO validato, resize on-demand, difesa XSS, ETag.

**La richiesta di scrittura** (`POST up`, `PUT {slug}`) è `multipart/form-data` con la parte `file` e, facoltativa, la parte `details`: il DTO in JSON, letto con le regole di ogni corpo dell'Engine (camelCase, enum come stringa). Una parte sola in JSON e non un campo del form per proprietà: il DTO può avere oggetti ed elenchi, e il client lo serializza come ogni altra chiamata (`uploadBlob(file, details)`). Assente vale `{}`; JSON rotto 400 `error_decoding`; con un `IValidator<TDetails>` registrato, un DTO che non passa risponde 400 con gli errori per campo, prima di toccare lo store.

**`GET /blob/{slug}[?webopt=true[&size=N]]`** esige la API key, nessun login. Senza `webopt` serve l'originale. Con `webopt=true` un'immagine raster (JPEG, PNG, WebP, BMP) viene ridimensionata (lato più lungo al massimo `size`), raddrizzata secondo l'orientamento EXIF (le foto da telefono sono salvate ruotate) e convertita in WebP; un AVIF si serve originale (le librerie native di SkiaSharp non lo decodificano), e gli altri tipi tornano invariati. `size` è una delle larghezze di `AllowedWebOptSizes` (da 125 a 1920); assente o fuori lista vale la mediana (768, `DefaultWebOptSize`), e un valore fuori lista lascia un avviso nel log.

- **Tetto di decodifica**: `?webopt=true` rifiuta con 422 un'immagine oltre 40 megapixel (`ImageResizer.MaxDecodePixels`, guardia "decompression bomb" prima di allocare il raster). Il tetto è indipendente da `MaxUploadSizeBytes`: un PNG di pochi MB o uno scan lo superano in risoluzione, l'upload riesce ma ogni `?webopt=true` su quello slug fallisce. Il ripiego sull'originale (senza `webopt`) spetta al chiamante. Le decodifiche in corso sono al massimo una per core (`SemaphoreSlim`): il tetto sui megapixel protegge la singola richiesta, questo la somma, perché ogni raster costa ~4 byte/pixel e chiunque passi dal proxy SSR può chiederne molti in parallelo.
- **Cache HTTP**: lo slug non cambia mai contenuto (contratto di `IBlobStore`) ma può essere cancellato, quindi la risposta porta `Cache-Control: no-cache` e un ETag da impronta dello slug + lunghezza + variante (`r` per l'originale, `w<size>o` per ogni larghezza ottimizzata e raddrizzata). Il browser rivalida a ogni vista: con un `If-None-Match` corrispondente (anche `*`) la GET risponde 304 senza ridecodificare nulla, e un blob cancellato risponde 404 anche a chi l'aveva già scaricato. Lo store è chiamato a ogni GET, anche per un 304 (`OpenAsync` dice se il file esiste ancora), ma apre senza leggere: il costo è un'apertura, non il contenuto.
- **Cache server-side del resize** (`BoundedByteCache`, `Engine/BoundedByteCache.cs`): l'ETag risparmia il resize a un client che ha già visto quel blob; il primo visitatore, e ogni client dietro una cache condivisa che ignora `Cache-Control`, farebbero scattare un decode+resize+encode SkiaSharp completo. Per questo `?webopt=true` tiene una `MemoryCache` dedicata in-process, chiave controller + slug + dimensione (controller diversi sono store diversi), popolata al primo miss. È separata dalla `IMemoryCache` condivisa (JSON di config) e ha un proprio `SizeLimit` (`Media.WebOptCacheMaxMb`, default 500 MB, vedi [DOCKER_README.md](../DOCKER_README.md)): oltre il tetto `MemoryCache` fa eviction da sé. Chiamate concorrenti sullo stesso `slug:size` condividono un unico resize (un `Lazy<Task<byte[]>>` per chiave).
- **Difesa XSS (Stored)**: vanno inline le immagini raster di una whitelist propria (jpeg/png/webp/bmp/avif/gif; una GIF con `webopt` si serve originale, il resize terrebbe il solo primo fotogramma; riconosciute dall'estensione dello slug), con `Content-Disposition: inline` e lo slug come nome del file (con `webopt` l'estensione diventa `.webp`): chi apre il blob in una scheda e lo salva ha un nome col formato giusto. Ogni altro formato, compresi HTML, SVG o XML caricati prima dell'elenco delle estensioni o ammessi da un progetto, è forzato al download (`Content-Disposition: attachment`, `application/octet-stream`): nessuno script gira sull'origin dell'API, e `nosniff` resta attivo dagli header di sicurezza. Ogni risposta della GET che serve il file (304 compreso) porta in più `Content-Security-Policy: default-src 'none'; sandbox`: aperto come documento, il file non carica nulla e non esegue script. Lato client quei file si leggono come dati grezzi con `fetch`.
- **Range**: il file è servito con `enableRangeProcessing: true` (header `Range` per streaming video/audio e download riprendibili), con ETag e `Last-Modified` sulla risposta: un `If-Range` combacia e la ripresa scarica il resto e non l'intero file. Vale se lo stream dello store si riposiziona; il risultato legge dallo stream il solo intervallo chiesto.
- **Content-Type**: dedotto dall'estensione (`FileExtensionContentTypeProvider`), `application/octet-stream` se non riconosciuta.

**`POST /blob/up`** esige API key e JWT valido (`[Authorize(Policy = RequireLogin)]`). Legge la parte `file` (assente o vuota = 400 `error_invalid_parameters`) e la parte `details`, passa allo store un `BlobUpload` già controllato e restituisce lo slug: `{ "slug": "abc123.jpg" }`. L'estensione del nome del file deve stare in `AllowedExtensions` (altrimenti 400 `error_file_type_not_allowed`); un file con estensione `jpg`/`jpeg`/`png`/`gif`/`webp`/`avif`/`bmp` deve cominciare con la firma di quel formato (`ImageSignature`, `Engine/Blob/ImageSignature.cs`), altrimenti 400 `error_invalid_image`: verrebbe servito inline come immagine. A corpo arrivato il controller ricontrolla la revoca della sessione (una cancellazione dell'account o un logout scritti durante l'upload danno 401), prima di chiamare lo store.

Limite di dimensione ed estensioni sono membri `protected virtual` del controller, non configurazione: `MaxUploadSizeBytes` (10 MB di serie, un numero o una logica sull'utente, ruolo o piano) e `AllowedExtensions` (di serie `DefaultAllowedExtensions`). Stanno sul controller perché controller diversi hanno regole diverse. Il form lo legge l'azione e non il model binding: così il limite del controller si applica al corpo, alzando o abbassando il tetto del server (Kestrel/IIS, ~30 MB di default) e quello del parser multipart, prima che sia letto. Oltre il limite la risposta è 413 `error_payload_too_large`, anche con corpo chunked. Le estensioni di serie sono immagini raster (`jpg jpeg png gif webp bmp`: quelle a cui l'upload toglie la posizione, o che non la portano; HEIC, AVIF e TIFF restano fuori perché arriverebbero col GPS, e un progetto che le riammette lo fa sapendolo), documenti (`pdf txt csv md doc docx xls xlsx ppt pptx odt ods odp rtf`), archivi (`zip 7z rar`), audio/video (`mp3 mp4 webm ogg wav m4a mov flac aac mkv avi`): niente che il browser esegua o legga come pagina (html, svg, xml, js).

```csharp
[Route("blob")]
public sealed class BlobController : EngineBlobController<UploadDetails>
{
    public BlobController(IBlobStore<UploadDetails> store, ILogger<BlobController> logger) : base(store, logger) { }
    protected override long MaxUploadSizeBytes => 50 * 1024 * 1024;
    protected override IReadOnlySet<string> AllowedExtensions { get; } =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "jpg", "jpeg", "png", "webp", "pdf" };
}
```

**Pulizia dei metadati di posizione e d'autore** (artt. 5.1.c e 25 GDPR): upload e sostituzione passano da `ImageLocationScrubber` (`Engine/Blob/ImageLocationScrubber.cs`), senza ricodifica. Pixel, profilo ICC e orientamento restano intatti. In ogni formato della tabella, oltre alla posizione, l'EXIF perde il valore di `Artist`, `XPAuthor`, `CameraOwnerName`, `BodySerialNumber` e `LensSerialNumber` (testo vuoto, voce al suo posto).

| Formato | Cosa viene tolto |
| :--- | :--- |
| JPEG | Sezione GPS dell'EXIF svuotata; XMP ed XMP esteso, APP13 (Photoshop/IPTC: città, luogo, nazione) e APP2 MPF scartati; tutto ciò che segue la fine dell'immagine principale troncato (video di una Motion Photo, immagini secondarie MPF, gain map Ultra HDR, code). |
| PNG | Sezione GPS di `eXIf` svuotata (CRC ricalcolato); `tEXt`/`zTXt`/`iTXt` con parola chiave `XML:com.adobe.xmp` o `Raw profile type` exif/APP1/xmp/iptc/8bim scartati; byte dopo `IEND` troncati. |
| WebP | Sezione GPS dell'EXIF svuotata; chunk XMP scartato e flag XMP di `VP8X` spento; dimensione RIFF ricalcolata; byte oltre il RIFF troncati. |

- **Audio e video** (mp4, mov, m4a…) sono ammessi di serie ma passano invariati: i loro metadati, che possono contenere il luogo di registrazione, restano. Un progetto che non li vuole li toglie da `AllowedExtensions`.
- **Resta**: il resto dell'EXIF (`DateTimeOriginal`, marca e modello, MakerNote, che in alcune fotocamere ripete il numero di serie) e il `Copyright`, che dice il regime dei diritti e non spetta al sito togliere (direttiva 2001/29/CE, art. 7). I **documenti** (pdf, docx, odt…) passano invariati con l'autore, l'ultimo a modificarli e gli altri metadati che il programma vi ha scritto: chi li carica li ripulisce prima, o il progetto li toglie da `AllowedExtensions`. Ogni altro formato passa invariato: per questo HEIC, AVIF e TIFF non sono fra le estensioni ammesse di serie. Un iPhone con `accept="image/*"` converte da sé le foto HEIC in JPEG prima di caricarle.
- **Rifiuto**: un file riconosciuto come JPEG (bastano i byte iniziali `FF D8`), PNG o WebP la cui struttura non si legge fino in fondo non viene salvato: 400 `error_invalid_image` (`InvalidImageException`). Lo stesso per un JPEG o WebP con la sezione principale dell'EXIF troncata: un lettore permissivo ne leggerebbe le prime voci, GPS compreso. Un'immagine oltre ~2 GB (`Array.MaxLength`) riceve 413 `error_payload_too_large`.
- **File già presenti**: la pulizia agisce su upload e sostituzione; i file già nel volume non vengono ripuliti.

**`PUT /blob/{slug}`** sostituisce il contenuto e restituisce il NUOVO slug: `{ "slug": "def456.jpg" }`. Stessa richiesta, limite, pulizia e DTO dell'upload; lo slug nel path è quello da sostituire, e uno slug inesistente risponde 404, non crea un blob nuovo: il controller chiama `OpenAsync` prima di ricevere il corpo, così il file non viene trasferito per niente (e `ReplaceAsync` che restituisce `null` è ancora un 404). Il permesso lo controlla lo store, prima di salvare il nuovo file, così un rifiuto non lascia blob orfani.

**`DELETE /blob/{slug}`** esige API key e JWT valido, più il permesso che decide lo store (nella demo: chi ha caricato lo slug o un `admin`, altrimenti 403). Risponde `204`, o `404` se lo store non ha lo slug.

> Database: il template non ne porta. Uno store che vuole SQLite ha già i pacchetti EF Core in `backend.csproj` e la cartella `db/` (volume `db-data`, con backup coerente in `backup.sh`); `AppDbContext`, le migrazioni (`dotnet ef migrations add NomeMigrazione`, tool `dotnet-ef`), la registrazione con `AddDbContextFactory` e la `Database.Migrate()` all'avvio sono del progetto: ricetta «Un sito con molti dati» in AGENTS.md.

Slug: identificativo univoco del file inclusa l'estensione (es. `abc123.jpg`), coniato dallo store. L'estensione arriva dal nome file del client e passa solo se è 1–16 caratteri alfanumerici fra quelli ammessi (400 altrimenti): finisce nello slug e nel content-type. Uno store su disco che usa lo slug come nome del file deve comunque risolvere il percorso con `Path.GetFullPath` e verificare che resti sotto la sua cartella: lo slug di una GET arriva dalla richiesta.

> Con il login spento (`Features`) nessuna chiamata supera la policy `RequireLogin`: upload, sostituzione e cancellazione sono irraggiungibili, e la `GET` serve i file che lo store ha già.

#### Health Check (`GET /health`)

L'endpoint `/health` è registrato con `.AllowAnonymous()`: bypassa sia la verifica API key che il JWT. È pensato per Docker health checks e probe dei load balancer: nessun client esterno deve poter raggiungere il backend direttamente nella configurazione standard.

**Risposta di default** (nessun check custom configurato):
```
HTTP 200 OK
Body: Healthy
```

**Aggiungere check custom** (es. database, servizio esterno):
```csharp
// Program.cs, al posto di AddHealthChecks()
builder.Services.AddHealthChecks()
    .AddUrlGroup(new Uri("https://api.esempio.com/health"), name: "external-api")   // pacchetto NuGet AspNetCore.HealthChecks.Uris
    .AddCheck("custom", () => HealthCheckResult.Healthy("tutto ok"));
```

**Docker `HEALTHCHECK`:**
```dockerfile
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget --no-verbose --tries=1 --spider "http://localhost:8080/health" || exit 1
```

> `UseStatusCodePages` è registrato dopo `UseExceptionHandler`. Intercetta risposte 4xx/5xx senza body e aggiunge un testo minimo. In pratica quasi mai visibile perché `AddProblemDetails` popola già il body, ma ricordati di lanciare eccezioni (`throw new NotFoundException()`) invece di `return StatusCode(404)` per garantire il formato ProblemDetails anche negli edge case.

---

## Quick Start
```bash
dotnet run
```
L'applicazione esporrà di default un health-check su `/health` (anonimo, risponde `Healthy` se tutto va bene).

### Primo avvio in locale — cosa aspettarsi

`dotnet run` parte dalla cartella `backend/`. Tre cose da sapere alla prima esecuzione:

- **Porta.** Il profilo dev (`Properties/launchSettings.json`) serve su `http://localhost:5000`. È
  HTTP, interno: il TLS lo termina il reverse proxy in produzione, in locale non serve.
- **La trappola del 401 senza `.local`.** Ogni controller esige `X-Api-Key`, e le chiavi arrivano da
  `global-settings.local.json` (i segreti, fuori da git). In Development, se il file manca, lo crea con
  chiavi generate il primo che parte fra backend e `generate:statics`; negli altri ambienti va fornito.
  Se il file c'è ma senza `Security.ApiConfig.Keys`, l'array è vuoto e ogni chiamata torna 401: il
  backend è partito, ma rifiuta tutto. Il `/health` (anonimo) conferma che il processo è su. (Dettaglio del layering in
  [Sorgenti di Configurazione](#sorgenti-di-configurazione).)
- **Resize immagini in Docker Linux.** Il `backend.csproj` referenzia
  `SkiaSharp.NativeAssets.Linux.NoDependencies`: è il binario nativo che permette a `EngineBlobController`
  di ridimensionare le immagini (`GET /blob/{slug}?webopt=true`) sotto Linux. In locale su
  Windows/macOS non incide; rimuoverlo rompe `?webopt=true` nel container Linux di produzione,
  in modo silenzioso fino alla prima immagine ottimizzata servita. Lascialo nel `.csproj`.

> In più: il login si accende con `Features.Login`/`PublicLogin`; una `SecretKey` sotto i 32 byte UTF-8, con
> spazi ai bordi o uguale al segnaposto ferma l'avvio (`FeaturesOptions.EnsureRequirements`). Con il login spento
> i controller di auth non vengono mappati.
