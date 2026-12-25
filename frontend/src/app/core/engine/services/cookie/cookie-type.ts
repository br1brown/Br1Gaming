/** Categoria di consenso (GDPR/ePrivacy) di una voce di archiviazione, vale per cookie E Web
 *  Storage, indipendente dal mezzo (`storage`). Quattro categorie simmetriche (stesso gate, stesso
 *  pattern "un consenso per l'intera categoria"), eccetto Technical, sempre esente per legge.
 *  Aggiunta una voce qui = `isCategoryAccepted` in `CookieConsentService` non compila finché non la
 *  tratta (switch esaustivo). */
export enum ConsentCategory {
    /** Strettamente necessari a erogare il servizio esplicitamente richiesto (sessione, memorie
     *  del consenso). Esenti da consenso per legge (art. 122 Codice Privacy / art. 5.3 ePrivacy):
     *  si dichiarano, non si chiedono — mai bloccati, mai ripuliti alla revoca, nel banner solo un
     *  badge "Necessari", mai uno switch. */
    Technical,
    /** Raccolta dati aggregati per misurare l'utilizzo del sito. */
    Analytics,
    /** Pubblicità comportamentale e profilazione utente. */
    Profiling,
    /** Tecnici ma NON strettamente necessari: vanno oltre il minimo per erogare il servizio
     *  richiesto (es. il Service Worker/PWA built-in, che abilita installabilità/uso offline —
     *  comodità, non requisito). A differenza di Technical restano a consenso esplicito, con lo
     *  stesso trattamento di Analytics/Profiling. */
    TechnicalOptional,
}

export type CookieValueType = 'string' | 'number' | 'boolean' | 'json';

/** Mezzo di archiviazione di una voce censita. Default `'cookie'`. `'local'`/`'session'` =
 *  Web Storage: instradate da `set`/`get`/`remove` come i cookie, ma non passano mai da
 *  `document.cookie` — sono comunque elencate nella policy automatica e pulite alla revoca.
 *  `'serviceWorker'` = un Service Worker con la sua Cache Storage: elencato in policy col suo mezzo
 *  vero (non come cookie), mai scritto né letto da `set`/`get`; lo registra e lo toglie il servizio
 *  del consenso. `'none'` = nessuna archiviazione: la voce è solo il collegamento a un servizio di terzi
 *  (`csp` obbligatorio), che riceve l'IP ma non scrive nulla sul dispositivo. Fuori dall'elenco della Cookie
 *  Policy, nel banner se è a consenso, nei servizi di terze parti della Privacy; `set`/`get` non la accettano. */
export type StorageMedium = 'cookie' | 'local' | 'session' | 'serviceWorker' | 'none';

/** Direttive CSP che una voce può estendere, con l'uso che la Privacy ne dice (`terziUso_<uso>`). */
export const CONSENT_CSP_DIRECTIVES = {
    'script-src': 'script', 'script-src-elem': 'script', 'style-src': 'stili', 'style-src-elem': 'stili', 'img-src': 'immagini',
    'font-src': 'caratteri', 'connect-src': 'dati', 'frame-src': 'incorporati', 'media-src': 'media',
    // Un modulo che si invia a un altro sito: il pagamento su una pagina ospitata dal gateway, una donazione, un accesso con SPID.
    'form-action': 'moduli',
} as const;
export type ConsentCspDirective = keyof typeof CONSENT_CSP_DIRECTIVES;

/** Una sorgente CSP di un servizio di terzi: `https://host` o `https://*.dominio`, senza porta né percorso (lo controlla il build).
 *  `wss://host` solo in `connect-src`, per un WebSocket (una chat, un servizio realtime): `https://` non lo copre. */
export type ConsentCspSource = `https://${string}` | `wss://${string}`;

/** Base di un trasferimento fuori dallo Spazio economico europeo: decisione di adeguatezza (art. 45 GDPR) o clausole contrattuali standard
 *  (art. 46). Per gli Stati Uniti l'adeguatezza vale solo per chi aderisce al Data Privacy Framework UE-USA: nel dubbio, clausole standard. */
export type TransferSafeguard = 'adeguatezza' | 'clausole-standard';

/** Una voce del registro del consenso (`CONSENT_MAP` del progetto, `ENGINE_CONSENT_MAP` dell'Engine): ciò che il sito scrive sul
 *  dispositivo (cookie, Web Storage, Service Worker) e i servizi di terzi che contatta (`csp`), con la categoria di consenso. Una voce
 *  sola dichiara tutto: la CSP del sito, il banner, la Cookie Policy, i servizi di terze parti della Privacy e la pulizia alla revoca. */
export interface ConsentEntry {
    /** Categoria di consenso a cui appartiene la voce. Decide anche la base del collegamento ai suoi host: `Technical` = legittimo
     *  interesse (il sito li contatta subito), le altre = consenso (solo dopo la scelta di chi visita). */
    category: ConsentCategory;
    /** Chiave i18n per la descrizione nella pagina Cookie Policy (opzionale). */
    descriptionKey?: string;
    /** Tipo primitivo per il cast automatico di `set`/`get` (cookie e Web Storage). Se omesso, di default è 'string' */
    valueType?: CookieValueType;
    /** Mezzo di archiviazione. Omesso = `'cookie'`; `'none'` = solo collegamento. */
    storage?: StorageMedium;
    /** Strategia di match della chiave per la pulizia sul Web Storage. Omesso/`'exact'` = chiave
     *  esatta. `'prefix'` = la voce rappresenta una FAMIGLIA di chiavi che condividono questo
     *  prefisso (tipico della telemetria di terza parte con suffisso dinamico, es. un token): alla
     *  revoca vengono rimosse TUTTE le chiavi che iniziano per la chiave della voce. Ha senso solo
     *  con `storage:'local'|'session'`. Su una voce `prefix` la scrittura via `set` è un no-op
     *  (le chiavi reali le crea il provider, non noi): esiste per la policy + la pulizia. */
    match?: 'exact' | 'prefix';
    /** Fornitore della voce: omesso = prima parte (questo sito); valorizzato = ragione sociale del terzo (es. `'Google Ireland Limited'`),
     *  nominato nel banner, nella Cookie Policy e nella Privacy. Obbligatorio con `csp`. Il Web Storage del sito è sempre prima parte. */
    provider?: string;
    /** URL alla privacy/cookie policy del provider terzo (opzionale). Se presente, nella policy il
     *  nome del provider diventa un link. Ha senso solo insieme a `provider`. */
    providerUrl?: string;
    /** Paese dei server del fornitore, codice ISO 3166-1 alpha-2 (`'US'`): la Privacy dice se i dati restano nell'Unione europea, nello
     *  Spazio economico europeo o ne escono. Fuori dallo SEE serve `transferSafeguard`, o il build si ferma. */
    providerCountry?: string;
    /** Base del trasferimento fuori dallo Spazio economico europeo (vedi {@link TransferSafeguard}). */
    transferSafeguard?: TransferSafeguard;
    /** Per quanti mesi il fornitore conserva i dati che raccoglie (non la durata del cookie sul dispositivo, che è `durationKey`): la Cookie
     *  Policy lo scrive accanto al fornitore. Obbligatorio sulle voci `Analytics` e `Profiling` di un fornitore terzo, o il build si ferma.
     *  `'non-indicata'` quando il fornitore non pubblica un periodo: la Cookie Policy dice che lo decide lui, come titolare autonomo, e
     *  rimanda alla sua informativa, che va indicata in `providerUrl`. */
    providerRetentionMonths?: number | 'non-indicata';
    /** Gli host di terzi che la voce fa contattare al browser, nella forma della CSP: `{ 'frame-src': ['https://www.youtube-nocookie.com'] }`.
     *  Entrano da soli nella Content-Security-Policy del sito e nei servizi di terze parti della Privacy, con l'uso dato dalla direttiva.
     *  Solo `https://host` o `https://*.dominio`: niente parole chiave, schemi nudi o `*`. */
    csp?: Readonly<Partial<Record<ConsentCspDirective, readonly ConsentCspSource[]>>>;
    /** Il nome della voce è quello vero, da non prefissare con la categoria: un cookie scritto da altri
     *  (il backend, come `__Host-session`), che la Cookie Policy deve chiamare come il browser lo vede. */
    rawName?: boolean;
    /** Chiave i18n della durata per la Cookie Policy. Omessa → cookie: "1 anno", local storage: "Persistente". Ignorata per session storage ("Sessione"). */
    durationKey?: string;
}

/** Lo script del Service Worker di Angular: nome della voce in `ENGINE_CONSENT_MAP` e file registrato. */
export const NGSW_WORKER = 'ngsw-worker.js';

export const CONSENT_KEYS = {
    technicalOptional: 'consent_technical_optional',
    analytics: 'consent_analytics',
    profiling: 'consent_profiling'
} as const;

/** Le memorie delle tre scelte del banner. Il valore è la scelta con la versione delle voci per cui vale (`1.3f9a0c12`, vedi
 *  `CookieConsentService`): una stringa, non un booleano. */
export const CONSENT_COOKIE_MAP = {
    /** Memorizza le preferenze dell'utente sui cookie tecnici NON obbligatori (TechnicalOptional).
     *  Max-Age 184 giorni (vedi CookieConsentService.CONSENT_MAX_AGE_SECONDS): durationKey
     *  esplicito per non farlo ricadere sul default "1 anno" della Cookie Policy. Categoria
     *  Technical (non TechnicalOptional): memorizzare LA SCELTA è di per sé un'operazione esente,
     *  come tutto ciò che è strettamente necessario. */
    [CONSENT_KEYS.technicalOptional]: {
        category: ConsentCategory.Technical,
        descriptionKey: 'consentTechnicalOptionalDescrizioneListaCookie',
        durationKey: 'durataSeiMesiListaCookie',
    },
    /** Memorizza le preferenze dell'utente sui cookie analitici */
    [CONSENT_KEYS.analytics]: {
        category: ConsentCategory.Technical,
        descriptionKey: 'consentAnalyticsDescrizioneListaCookie',
        durationKey: 'durataSeiMesiListaCookie',
    },
    /** Memorizza le preferenze dell'utente sui cookie di profilazione */
    [CONSENT_KEYS.profiling]: {
        category: ConsentCategory.Technical,
        descriptionKey: 'consentProfilingDescrizioneListaCookie',
        durationKey: 'durataSeiMesiListaCookie',
    }
} as const satisfies Readonly<Record<string, ConsentEntry>>;

/**
 * Voci built-in del MOTORE, su qualsiasi mezzo (`storage`): cookie (SW, memorie del
 * consenso, sessione) e Web Storage (consent_log, sessione). Mappa unica → la stessa logica di policy,
 * gate e pulizia le tratta tutte; il mezzo lo decide il campo `storage` di ogni voce.
 */
export const ENGINE_CONSENT_MAP = {
    /** Service Worker e la sua Cache Storage (non un cookie). Incluso nella lista pubblica solo se `isWebApp` è `true` in site.ts.
     *  TechnicalOptional (non Technical): va oltre il minimo per erogare il servizio richiesto (offline/installabilità), quindi resta
     *  a consenso esplicito invece di essere esente. Dura finché il consenso resta: alla revoca si de-registra e la cache si svuota. */
    [NGSW_WORKER]: {
        category: ConsentCategory.TechnicalOptional,
        storage: 'serviceWorker',
        descriptionKey: 'swDescrizioneListaCookie',
        durationKey: 'durataPreferenzaListaCookie',
    },
    /** localStorage. Ultima scelta di consenso salvata sul dispositivo (categorie, data, versione del
     *  sito). Scritto da CookieConsentService. ESSENZIALE → elencato in policy ma mai cancellato dalla revoca. */
    consent_log: {
        category: ConsentCategory.Technical,
        storage: 'local',
        descriptionKey: 'consentLogDescrizioneListaCookie',
    },
    /** Cookie HttpOnly scritto dal backend: il token di autenticazione (`SessionCookie` in C#). Gli script non lo leggono né lo
     *  cancellano: lo toglie il logout. Incluso solo se è configurato un login. ESSENZIALE → elencato in policy, mai toccato dalla revoca. */
    '__Host-session': {
        category: ConsentCategory.Technical,
        rawName: true,
        descriptionKey: 'sessioneCookieDescrizioneListaCookie',
        durationKey: 'durataAccessoListaCookie',
    },
    /** localStorage. Stato della sessione (SessionStateService): nome e ruoli per ridisegnare subito la pagina, non autentica.
     *  Incluso solo se è configurato un login. ESSENZIALE → elencato in policy ma mai cancellato dalla revoca. */
    sessione: {
        category: ConsentCategory.Technical,
        storage: 'local',
        descriptionKey: 'sessioneDescrizioneListaCookie',
        durationKey: 'durataAccessoListaCookie',
    },
    /** localStorage. Preferenza dell'utente: effetto di sfondo animato in pausa (`AppearanceService.setSmokePaused`). Scelta esplicita dell'utente
     *  su come vuole vedere il sito → Technical (esente), mai cancellata dalla revoca. Incluso solo se il design system accende lo smoke. */
    smokePaused: {
        category: ConsentCategory.Technical,
        storage: 'local',
        valueType: 'boolean',
        descriptionKey: 'smokePausedDescrizioneListaCookie',
        durationKey: 'durataPreferenzaListaCookie',
    },
    /** localStorage. Tono scelto da chi legge (`'light'` o `'dark'`; assente = quello del dispositivo), da `AppearanceService.setSceltaTono`
     *  e letto da theme-init.js prima del primo disegno. Preferenza esplicita su come vedere il sito → Technical (esente), mai cancellata
     *  dalla revoca. Inclusa solo se il design system lascia scegliere il tono (`tono.sito: 'scelta'`). */
    tonoScelto: {
        category: ConsentCategory.Technical,
        storage: 'local',
        descriptionKey: 'tonoSceltoDescrizioneListaCookie',
        durationKey: 'durataPreferenzaListaCookie',
    },
    ...CONSENT_COOKIE_MAP
} as const satisfies Readonly<Record<string, ConsentEntry>>;

export type EngineConsentKey = keyof typeof ENGINE_CONSENT_MAP;

/** Chiavi Web Storage Technical del motore (consenso, sessione, preferenze): una voce `match: 'prefix'` del progetto non le
 *  cancella mai alla revoca, anche se il suo prefisso le comprende. Ricavate dalla mappa: una voce nuova è già protetta. */
export const ESSENTIAL_ENGINE_STORAGE_KEYS: readonly string[] = Object.entries(ENGINE_CONSENT_MAP as Readonly<Record<string, ConsentEntry>>)
    .filter(([, c]) => c.category === ConsentCategory.Technical && (c.storage === 'local' || c.storage === 'session'))
    .map(([key]) => key);
