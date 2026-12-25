import { Injectable, computed, inject, isDevMode, REQUEST, signal, DOCUMENT, type Signal, type WritableSignal } from '@angular/core';
import { CONSENT_MAP, type ConsentKey } from '../../services/consent-registry';
import { SITE_CONFIG, type SiteConfig } from '../siteBuilder';
import { ConsentCategory, ConsentEntry, ENGINE_CONSENT_MAP, EngineConsentKey, CONSENT_KEYS, NGSW_WORKER } from './cookie/cookie-type';
import { activeEngineCookies, listedEngineCookies } from '../legal/engine-cookies';
import {
    ALL_STORAGE_ENTRIES, DEFAULT_COOKIE_MAX_AGE_SECONDS, buildPhysicalCookieKey, deserializeStorageValue, expireCookie, readCookie,
    readWebStorage, removeWebStorage, serializeStorageValue, watchLocalStorage, writeCookie, writeWebStorage,
} from './cookie/consent-storage';
import { registerServiceWorker, unregisterServiceWorkers } from './cookie/service-worker-lifecycle';
import { injectIsBrowser } from '../utils/platform';

export type { ConsentKey } from '../../services/consent-registry';

/** Le chiavi di `CONSENT_MAP` che scrivono sul dispositivo: una voce `storage: 'none'` è solo il collegamento a un servizio di terzi, e
 *  `set`/`get`/`remove`/`watch` non la accettano. */
export type StoredConsentKey = { [K in ConsentKey]: (typeof CONSENT_MAP)[K] extends { storage: 'none' } ? never : K }[ConsentKey];
export { buildPhysicalCookieKey } from './cookie/consent-storage';

/** Inferisce il tipo di ritorno di get/set da `valueType` in CONSENT_MAP/ENGINE_CONSENT_MAP; assente ⇒ string. */
export type InferCookieType<K extends StoredConsentKey | EngineConsentKey> =
    (typeof ENGINE_CONSENT_MAP & typeof CONSENT_MAP)[K] extends { valueType: 'boolean' } ? boolean :
    (typeof ENGINE_CONSENT_MAP & typeof CONSENT_MAP)[K] extends { valueType: 'number' } ? number :
    (typeof ENGINE_CONSENT_MAP & typeof CONSENT_MAP)[K] extends { valueType: 'json' } ? unknown :
    string;

/** Una revoca del consenso: le categorie che erano accettate e la scelta appena salvata ha spento. */
export interface ConsentWithdrawal {
    readonly categories: readonly ConsentCategory[];
    readonly at: Date;
}

/** Le tre scelte del banner, coi nomi di `CONSENT_KEYS` e di `consent_log`. */
type ConsentChoice = keyof typeof CONSENT_KEYS;
const CONSENT_CHOICES: readonly ConsentChoice[] = ['technicalOptional', 'analytics', 'profiling'];
const CHOICE_CATEGORY: Readonly<Record<ConsentChoice, ConsentCategory>> = {
    technicalOptional: ConsentCategory.TechnicalOptional,
    analytics: ConsentCategory.Analytics,
    profiling: ConsentCategory.Profiling,
};

/** Una scelta salvata nel suo cookie: accettata o no, e la versione delle voci per cui vale (`null` in un cookie scritto prima che
 *  la versione stesse nel valore). */
interface StoredChoice {
    readonly accepted: boolean;
    readonly version: string | null;
}

/** Il valore del cookie di una scelta: `1` o `0`, un punto e la versione delle voci (`1.3f9a0c12`). La versione vive con la scelta
 *  e muore con lei: se stesse altrove (`consent_log`, in localStorage) uno storage svuotato o negato lascerebbe la scelta senza
 *  versione, e il banner non si ripresenterebbe più quando le voci cambiano. */
function encodeChoice(accepted: boolean, version: string): string {
    return `${accepted ? '1' : '0'}.${version}`;
}

/** Legge il valore di un cookie di scelta; null se manca o non è riconoscibile. `1`/`0` senza versione sono il formato di prima. */
function decodeChoice(raw: string | null): StoredChoice | null {
    if (raw === null) return null;
    const match = /^([01]|true|false)(?:\.([0-9a-f]{1,16}))?$/.exec(raw);
    if (!match) return null;
    return { accepted: match[1] === '1' || match[1] === 'true', version: match[2] ?? null };
}

/** Il registro del consenso (`consent_log`) come oggetto, o null. */
function readConsentLog(): Record<string, unknown> | null {
    const raw = readWebStorage('consent_log', 'local');
    if (!raw) return null;
    try {
        const parsed: unknown = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
    } catch { return null; }
}

/** La versione delle voci per cui vale una scelta: quella nel suo cookie; per un cookie del formato di prima, quella annotata in
 *  `consent_log`, se c'è. `undefined` = nessuna versione: un consenso di prima della versione, che si annota con quella di adesso. */
function choiceVersion(choice: StoredChoice, log: Record<string, unknown> | null): string | undefined {
    if (choice.version !== null) return choice.version;
    const logged = log?.['entriesVersion'];
    return typeof logged === 'string' ? logged : undefined;
}

/** Chiave di localStorage del token di sessione di prima del cookie HttpOnly: si cancella all'avvio. */
const LEGACY_SESSION_STORAGE_KEY = 'bearerToken';

/** FNV-1a a 32 bit in esadecimale: serve a confrontare, non a nascondere. */
function fnv1a(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return (hash >>> 0).toString(16).padStart(8, '0');
}

/** L'impronta per categoria che il servizio salvava in `consent_log.fingerprints` prima di `entriesVersion`: chiave e provider delle
 *  voci di quella categoria, in ordine. Serve solo a migrare un consenso di allora: la formula non cambia mai. */
function legacyFingerprintOf(entries: Readonly<Record<string, ConsentEntry | undefined>>, category: ConsentCategory): string {
    return fnv1a((Object.entries(entries) as [string, ConsentEntry | undefined][])
        .filter(([, c]) => c?.category === category)
        .map(([key, c]) => `${key}|${c?.provider ?? ''}`)
        .sort()
        .join('\n'));
}

/** Un consenso di prima della versione (`choiceVersion` undefined) annotato con le impronte per categoria: vale per le voci di adesso
 *  solo se ogni impronta salvata è uguale a quella che le stesse voci danno oggi con la formula di allora. Un'impronta diversa vuol
 *  dire che il trattamento è cambiato dopo quella scelta, esattamente come una versione diversa; un'impronta assente non dice nulla. */
function legacyFingerprintChanged(
    choice: ConsentChoice, entries: Readonly<Record<string, ConsentEntry | undefined>>, log: Record<string, unknown> | null,
): boolean {
    const stored = log?.['fingerprints'];
    if (!stored || typeof stored !== 'object') return false;
    const before = (stored as Record<string, unknown>)[choice];
    return typeof before === 'string' && before !== legacyFingerprintOf(entries, CHOICE_CATEGORY[choice]);
}

/** Se la scelta salvata non vale più per le voci di adesso: versione diversa, o (consenso di prima della versione) impronta per
 *  categoria diversa. */
function choiceOutdated(
    c: ConsentChoice, choice: StoredChoice, log: Record<string, unknown> | null,
    entries: Readonly<Record<string, ConsentEntry | undefined>>, currentVersion: string,
): boolean {
    const version = choiceVersion(choice, log);
    return version === undefined ? legacyFingerprintChanged(c, entries, log) : version !== currentVersion;
}

/** Il progetto ha almeno una voce di `category` in CONSENT_MAP. */
function projectUsesCategory(category: ConsentCategory): boolean {
    return (Object.values(CONSENT_MAP) as ConsentEntry[]).some(c => c.category === category);
}

/** Se la scelta serve in questa configurazione: TechnicalOptional per il SW/PWA built-in o un cookie di progetto in quella categoria,
 *  le altre per una voce di progetto della loro categoria. */
function choiceNeeded(siteConfig: SiteConfig, choice: ConsentChoice): boolean {
    if (choice === 'technicalOptional') return siteConfig.isWebApp || projectUsesCategory(ConsentCategory.TechnicalOptional);
    return projectUsesCategory(CHOICE_CATEGORY[choice]);
}

/** Le voci del motore che questa configurazione usa davvero: cookie (SW, memorie del consenso, sessione) e Web Storage
 *  (consent_log, sessione, preferenze). La regola è una sola, in `legal/engine-cookies.ts`: la usa anche il server per
 *  l'impronta della Cookie Policy. */
function activeEngineEntries(siteConfig: SiteConfig): Record<string, ConsentEntry> {
    return activeEngineCookies(siteConfig, CONSENT_MAP);
}

/** La versione del trattamento: un'impronta delle voci non tecniche della mappatura attiva (voci dell'Engine e `CONSENT_MAP`:
 *  chiave, categoria, provider, paese dei server e host contattati, in ordine). Cambia se se ne aggiunge, toglie o rinomina una, se
 *  cambia chi la scrive, dove ha i server, quali host contatta o la sua categoria: il consenso dato valeva per quel trattamento; una voce tecnica, esente da consenso, non la tocca. FNV-1a a 32 bit: serve a confrontare, non a nascondere. */
function entriesVersionOf(entries: Readonly<Record<string, ConsentEntry | undefined>>): string {
    const text = (Object.entries(entries) as [string, ConsentEntry | undefined][])
        .filter(([, c]) => c !== undefined && c.category !== ConsentCategory.Technical)
        .map(([key, c]) => `${key}|${c?.category}|${c?.provider ?? ''}|${c?.providerCountry ?? ''}|${Object.values(c?.csp ?? {}).flat().sort().join(',')}`)
        .sort()
        .join('\n');
    return fnv1a(text);
}

/** Se il consenso TechnicalOptional (PWA/SW built-in o categoria omonima) salvato nel browser vale ancora: accettato, e dato per le
 *  voci di adesso (la stessa regola di `CookieConsentService` all'avvio: una scelta di una versione diversa è decaduta). Usata da
 *  app.config.ts per decidere il Service Worker prima del bootstrap Angular, fuori dalla DI: senza il controllo di versione, il SW
 *  si registrerebbe di nuovo proprio mentre il servizio lo toglie per il consenso decaduto. */
export function isTechnicalOptionalConsentGiven(siteConfig: SiteConfig): boolean {
    if (typeof document === 'undefined') return false;
    const fullKey = buildPhysicalCookieKey(CONSENT_KEYS.technicalOptional);
    if (!fullKey) return false;
    let choice: StoredChoice | null;
    try { choice = decodeChoice(readCookie(document.cookie, fullKey)); } catch { return false; }
    if (!choice?.accepted) return false;
    const entries = { ...activeEngineEntries(siteConfig), ...CONSENT_MAP };
    return !choiceOutdated('technicalOptional', choice, readConsentLog(), entries, entriesVersionOf(entries));
}

/** Le scelte a cui si applica Global Privacy Control: vendita e condivisione dei dati, mai le funzioni tecniche. */
const GPC_CHOICES: readonly ConsentChoice[] = ['analytics', 'profiling'];

/** Gestione centralizzata del consenso (ePrivacy + GDPR), "Privacy by Default": Technical è esente per legge (si dichiara, non si chiede); Analytics/Profiling/TechnicalOptional sbloccano la scrittura solo a consenso esplicito.
 *  Il ponte verso cookie e Web Storage sta in `cookie/consent-storage.ts`, il Service Worker in `cookie/service-worker-lifecycle.ts`:
 *  qui restano lo stato del consenso e il gate davanti a `set`/`get`/`remove`/`watch`. */
@Injectable({ providedIn: 'root' })
export class CookieConsentService {
    public static readonly NGSW_WORKER = NGSW_WORKER;
    /** Memoria del consenso: 184 giorni. Le Linee guida cookie del Garante (2021) vietano di riproporre il banner prima di 6 mesi, e
     *  184 giorni sono 6 mesi di calendario anche quando ne contengono quattro da 31. Più corta del Max-Age di serie di `set()` (1
     *  anno), che vale per i cookie applicativi non soggetti a questo vincolo. */
    private static readonly CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 184;

    private readonly document = inject(DOCUMENT);
    private readonly isBrowser = injectIsBrowser();
    /** Richiesta SSR: serve a leggere i cookie lato server (document.cookie è vuoto in SSR). */
    private readonly request = inject(REQUEST, { optional: true });
    private readonly siteConfig = inject(SITE_CONFIG);

    /** True se il browser manda Global Privacy Control (opt-out universale, obbligatorio in California/Colorado/Connecticut dal 2026). `navigator.globalPrivacyControl` non è ancora in lib.dom: accesso tipizzato a mano. Sempre false in SSR (stato browser-only). */
    readonly gpcSignaled: boolean = this.isBrowser
        && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

    // ─── CATEGORIE: isNeeded ────────────────────────────────────────────
    //
    // Dipendono solo dalla configurazione (CONSENT_MAP, site.ts): fisse per tutta la vita dell'app.

    /** Per ogni scelta, se c'è almeno una voce che la richiede. TechnicalOptional: SW/PWA built-in o un cookie di progetto in quella
     *  categoria, tutti sotto lo stesso switch. Technical vero è esente per legge, non passa da qui (vedi `hasTechnicalCategory`). */
    private readonly needed: Readonly<Record<ConsentChoice, Signal<boolean>>> = {
        technicalOptional: computed(() => choiceNeeded(this.siteConfig, 'technicalOptional')),
        analytics: computed(() => choiceNeeded(this.siteConfig, 'analytics')),
        profiling: computed(() => choiceNeeded(this.siteConfig, 'profiling')),
    };

    readonly isTechnicalOptionalNeeded = this.needed.technicalOptional;
    readonly isAnalyticsNeeded = this.needed.analytics;
    readonly isProfilingNeeded = this.needed.profiling;

    /** True se c'è almeno una voce Technical da dichiarare in banner e policy, del progetto o dell'Engine attiva in questa
     *  configurazione (`__Host-session` e `sessione` col login, `smokePaused` con lo smoke, `tonoScelto` con `tono.sito: 'scelta'`, le memorie del consenso con un'altra categoria attiva). */
    readonly hasTechnicalCategory = computed(() =>
        Object.values(this._cm).some(c => c?.category === ConsentCategory.Technical));

    /** Quante voci attive (dell'Engine e di CONSENT_MAP) ha una categoria: il banner ne parla al singolare o al plurale. */
    entryCount(category: ConsentCategory): number {
        return Object.values(this._cm).filter(c => c?.category === category).length;
    }

    /** True se almeno una categoria richiede una scelta dell'utente (quindi il banner deve
     *  comparire). I cookie strettamente necessari NON bastano da soli a farlo comparire: non c'è
     *  nulla su cui l'utente possa scegliere, solo l'obbligo di dichiararli nella Cookie Policy.
     *  Falso lato server: il banner non va nell'HTML SSR, compare solo dopo l'idratazione. */
    readonly isNeeded = computed(() => this.isBrowser && CONSENT_CHOICES.some(c => this.needed[c]()));

    /** I terzi delle voci soggette a consenso (`provider` delle voci di CONSENT_MAP, anche di un solo collegamento `storage: 'none'`),
     *  senza ripetizioni, nell'ordine del registro: il primo livello del banner li nomina, perché chi sceglie sappia già lì che non c'è
     *  solo questo sito. */
    readonly thirdPartyProviders: readonly string[] = [...new Set(
        (Object.values(CONSENT_MAP) as ConsentEntry[])
            .filter(c => c.category !== ConsentCategory.Technical && c.provider)
            .map(c => c.provider as string),
    )];

    // ─── CONSENSO PER CATEGORIA ─────────────────────────────────────────

    private readonly accepted: Readonly<Record<ConsentChoice, WritableSignal<boolean>>> = {
        technicalOptional: signal(false),
        analytics: signal(false),
        profiling: signal(false),
    };

    readonly technicalOptionalAccepted = this.accepted.technicalOptional.asReadonly();
    readonly analyticsAccepted = this.accepted.analytics.asReadonly();
    readonly profilingAccepted = this.accepted.profiling.asReadonly();

    /** Categorie spente per Global Privacy Control: segnale attivo, categoria in uso e non accettata.
     *  Un consenso esplicito già salvato prevale sul segnale (vedi `restoreConsent`): quella categoria è
     *  accesa e qui risulta `false`. */
    readonly gpcOptedOut = computed(() => ({
        analytics: this.gpcSignaled && this.needed.analytics() && !this.accepted.analytics(),
        profiling: this.gpcSignaled && this.needed.profiling() && !this.accepted.profiling(),
    }));

    /** True se l'utente ha interagito con il banner (ora o in sessioni precedenti).
     *  Sola lettura: si modifica solo via accept/reject/saveSelected/reopen. */
    private readonly _responded = signal(false);
    readonly responded = this._responded.asReadonly();

    /** L'ultima revoca fatta in questa pagina (`null` finché non ce n'è una): un oggetto nuovo a ogni revoca, quindi un `effect` la
     *  vede anche se si ripete uguale. Le voci della categoria sono già cancellate quando arriva; resta al progetto fermare ciò che
     *  ha caricato con quel consenso, perché uno script di terzi già in pagina continua a girare e a riscrivere i suoi cookie:
     *  `gtag('consent', 'update', …)` a `denied` e poi `location.reload()`, o lo spegnimento dell'SDK se ne ha uno. */
    private readonly _revoked = signal<ConsentWithdrawal | null>(null);
    readonly revoked = this._revoked.asReadonly();

    /** Voci dell'Engine che la Cookie Policy elenca per questa configurazione (`listedEngineCookies`): Service Worker, memorie del
     *  consenso, preferenze e, col login pubblico, la sessione. */
    private readonly _activeEngine = signal<Record<string, ConsentEntry>>({});
    readonly activeEngine = this._activeEngine.asReadonly();
    private readonly _cm: Readonly<Record<string, ConsentEntry | undefined>>;

    constructor() {
        this._activeEngine.set(listedEngineCookies(this.siteConfig, CONSENT_MAP));
        this._cm = { ...activeEngineEntries(this.siteConfig), ...CONSENT_MAP };
        // Niente try/catch intorno: gli accessi allo storage sono già protetti uno per uno in `consent-storage.ts`, e un errore di
        // programmazione qui deve vedersi, non lasciare l'utente trattato in silenzio come «mai risposto».
        if (this.isBrowser) this.restoreConsent();
    }

    /** All'avvio nel browser: rilegge le scelte salvate, applica GPC, pulisce ciò che non è più accettato. */
    private restoreConsent(): void {
        const log = readConsentLog();
        const currentVersion = this.entriesVersion();
        const stored = {} as Record<ConsentChoice, StoredChoice | null>;
        for (const c of CONSENT_CHOICES) stored[c] = decodeChoice(this.get(CONSENT_KEYS[c]));

        // Il trattamento è cambiato dall'ultima scelta (una voce non tecnica aggiunta o tolta, un terzo nuovo, una categoria
        // diversa): il consenso dato valeva per le voci di allora, e le Linee guida cookie del Garante (2021) chiedono di
        // riproporre il banner anche prima dei 6 mesi. Decadono tutte le scelte, e il banner si ripresenta. Per un consenso di
        // prima della versione il confronto è con l'impronta per categoria che allora si salvava nel registro.
        const changed = CONSENT_CHOICES.some(c => {
            const choice = stored[c];
            return choice !== null && choiceOutdated(c, choice, log, this._cm, currentVersion);
        });
        if (changed) {
            for (const c of CONSENT_CHOICES) {
                if (stored[c] !== null) this.remove(CONSENT_KEYS[c]);
                stored[c] = null;
            }
            // Il registro non mostra più come valide le categorie di una scelta decaduta: tornano solo con la prossima scelta.
            this.writeConsentLog({ categories: undefined, entriesVersion: undefined, fingerprints: undefined });
        }

        // Una scelta senza versione (un cookie scritto prima che la versione stesse nel valore, e senza versione nel registro) e con
        // le impronte di allora uguali, o assenti, vale per le voci di adesso: si annota la versione, nel cookie qui sotto e nel
        // registro (che perde le impronte), invece di riproporre il banner a tutti dopo l'aggiornamento.
        const legacyFormat = CONSENT_CHOICES.filter(c => stored[c] !== null && stored[c]?.version === null);

        const answered = {} as Record<ConsentChoice, boolean | null>;
        for (const c of CONSENT_CHOICES) {
            let accepted = stored[c]?.accepted ?? null;
            // GPC: opt-out solo se l'utente non ha già risposto (una scelta dal banner prevale sempre). Va REGISTRATO subito, non solo
            // applicato in memoria, altrimenti il banner riproporrebbe la domanda a ogni visita nonostante il browser dica già "no".
            if (accepted === null && this.gpcSignaled && GPC_CHOICES.includes(c) && this.needed[c]()) {
                this.writeChoice(c, false);
                accepted = false;
            } else if (accepted !== null && legacyFormat.includes(c)) {
                // Il formato di prima (`1`/`0`): riscritto con la versione nel valore, che da qui in poi viaggia con la scelta.
                this.writeChoice(c, accepted);
            }
            if (accepted !== null) this.accepted[c].set(accepted);
            answered[c] = accepted;
        }

        const anyStored = CONSENT_CHOICES.some(c => answered[c] !== null);
        const allAnswered = CONSENT_CHOICES.every(c => !this.needed[c]() || answered[c] !== null);
        if (anyStored && allAnswered) this._responded.set(true);

        const loggedVersion = changed ? undefined : log?.['entriesVersion'];
        if (anyStored && loggedVersion !== currentVersion) this.writeConsentLog({ entriesVersion: currentVersion, fingerprints: undefined });

        this.clearRevokedCookies();

        // Il token di sessione stava in localStorage (`bearerToken`) prima del cookie HttpOnly: nessuno lo legge più, e
        // per chi aveva fatto l'accesso allora resterebbe sul dispositivo, fuori dall'elenco della Cookie Policy.
        try { globalThis.localStorage?.removeItem(LEGACY_SESSION_STORAGE_KEY); } catch { /* storage non disponibile */ }

        // Se la PWA non deve essere attiva (isWebApp:false o consenso negato o decaduto) ma un SW è rimasto da una sessione o
        // configurazione precedente, va tolto subito: chi ha già risposto non rivede il banner e non ripassa da persistConsent, e
        // senza questo il SW resterebbe vivo a servire una cache obsoleta.
        if (!isDevMode() && (!this.siteConfig.isWebApp || !this.accepted.technicalOptional())) unregisterServiceWorkers();
    }

    /** Salva la scelta `c` nel suo cookie, con la versione delle voci di adesso. */
    private writeChoice(c: ConsentChoice, accepted: boolean): void {
        this.set(CONSENT_KEYS[c], encodeChoice(accepted, this.entriesVersion()), CookieConsentService.CONSENT_MAX_AGE_SECONDS);
    }

    // ─── GESTIONE CONSENSO ──────────────────────────────────────────────

    /** Accetta tutte le categorie attualmente attive. */
    accept(): void {
        this.applyChoice({ technicalOptional: true, analytics: true, profiling: true });
    }

    /** Rifiuta tutte le categorie. */
    reject(): void {
        this.applyChoice({ technicalOptional: false, analytics: false, profiling: false });
    }

    /** Riapre il banner per permettere all'utente di modificare le proprie preferenze. */
    reopen(): void {
        this._responded.set(false);
    }

    /** Chiude la barra riaperta senza una scelta: niente da salvare, e data e scadenza del consenso restano quelle di prima. */
    closeUnchanged(): void {
        this._responded.set(true);
    }

    /** Salva la selezione granulare fatta dall'utente tramite i toggle del banner. */
    saveSelected(technicalOptional: boolean, analytics: boolean, profiling: boolean): void {
        this.applyChoice({ technicalOptional, analytics, profiling });
    }

    /** Applica una scelta del banner: una categoria che il sito non usa resta spenta. Annuncia in `revoked` le categorie spente. */
    private applyChoice(choice: Readonly<Record<ConsentChoice, boolean>>): void {
        const withdrawn: ConsentCategory[] = [];
        for (const c of CONSENT_CHOICES) {
            const next = this.needed[c]() && choice[c];
            if (this.accepted[c]() && !next) withdrawn.push(CHOICE_CATEGORY[c]);
            this.accepted[c].set(next);
        }
        this._responded.set(true);
        this.persistConsent();
        if (withdrawn.length > 0) this._revoked.set({ categories: withdrawn, at: new Date() });
    }

    /**
     * Salva le scelte per categoria, poi applica i side effect. Scrive anche `consent_log`: l'ultima
     * scelta salvata sul dispositivo (categorie, data, versione del sito), non un registro lato server.
     */
    private persistConsent(): void {
        if (!this.isBrowser) return;
        for (const c of CONSENT_CHOICES) {
            if (this.needed[c]()) this.writeChoice(c, this.accepted[c]());
            else this.remove(CONSENT_KEYS[c]);
        }
        this.writeConsentLog({
            categories: Object.fromEntries(CONSENT_CHOICES.map(c => [c, this.accepted[c]()])),
            timestamp: new Date().toISOString(),
            version: this.siteConfig.version,
            // Le voci per cui vale la scelta: al prossimo avvio, se sono cambiate, il banner si ripresenta.
            entriesVersion: this.entriesVersion(),
            fingerprints: undefined,   // l'impronta per categoria di prima, sostituita da `entriesVersion`
        });

        // Service Worker allineato a isWebApp e al consenso TechnicalOptional. Senza, de-registrato con le sue cache, così chi lo
        // aveva già non resta servito da una copia obsoleta (la stessa pulizia gira all'avvio per chi non ripassa da qui).
        if (!isDevMode()) {
            if (this.siteConfig.isWebApp && this.accepted.technicalOptional()) registerServiceWorker(NGSW_WORKER);
            else unregisterServiceWorkers();
        }

        this.clearRevokedCookies();
    }

    /** La versione del trattamento per la mappatura attiva (vedi `entriesVersionOf`). */
    private entriesVersion(): string {
        return entriesVersionOf(this._cm);
    }

    /** Aggiorna dei campi del registro del consenso lasciando gli altri come sono. */
    private writeConsentLog(patch: Record<string, unknown>): void {
        writeWebStorage('consent_log', JSON.stringify({ ...readConsentLog(), ...patch }), 'local');
    }

    // ─── GESTIONE ARCHIVIAZIONE (cookie + Web Storage) ──────────────────
    // Chiave fisica del cookie: {category}_{rawKey} (salvo i nomi decisi da altri); per il Web Storage
    // è raw. Il mezzo lo decide `config.storage`. Una chiave non censita blocca la scrittura.

    /** Scrive una voce (cookie o Web Storage, secondo `config.storage`). Bloccata se la chiave non è censita o manca il consenso alla sua categoria (Privacy by Default). */
    set<K extends StoredConsentKey | EngineConsentKey>(key: K, value: InferCookieType<K>, maxAgeSeconds: number = DEFAULT_COOKIE_MAX_AGE_SECONDS): void {
        const rawKey = key as string;
        const config = this._cm[rawKey];
        if (!config || !this.isBrowser) return;

        // Voce a prefisso: rappresenta una famiglia di chiavi create dal provider (non da noi) →
        // la scrittura via API non ha una chiave singola su cui operare. È solo policy + pulizia.
        // Il Service Worker non si scrive: lo registra il consenso.
        const medium = config.storage ?? 'cookie';
        if (config.match === 'prefix' || medium === 'serviceWorker' || medium === 'none') return;
        if (!this.isCategoryAccepted(config.category)) return;

        const strValue = serializeStorageValue(value, config.valueType);
        if (strValue === null) return;

        if (medium === 'cookie') {
            const fullKey = buildPhysicalCookieKey(key, config);
            if (fullKey) writeCookie(this.document, fullKey, strValue, maxAgeSeconds);
        } else {
            writeWebStorage(rawKey, strValue, medium);
        }
    }

    /** Legge una voce (cookie o Web Storage). Le letture non richiedono consenso (il gate è solo sulla scrittura). I cookie si leggono anche in SSR; il Web Storage è browser-only → null in SSR (non usarlo per contenuto renderizzato SSR). */
    get<K extends StoredConsentKey | EngineConsentKey>(key: K): InferCookieType<K> | null {
        const config = this._cm[key as string];
        if (!config) return null;
        const medium = config.storage ?? 'cookie';
        let raw: string | null = null;
        if (medium === 'none') return null;
        if (medium === 'cookie') raw = readCookie(this.cookieHeader(), buildPhysicalCookieKey(key, config) ?? (key as string));
        else if (medium !== 'serviceWorker' && this.isBrowser) raw = readWebStorage(key as string, medium);
        return raw === null ? null : deserializeStorageValue<InferCookieType<K>>(raw, config.valueType);
    }

    /** I cookie: da `document.cookie` nel browser, dall'header `cookie` della REQUEST in SSR — senza, `get` tornerebbe sempre null lato server e un cookie letto per personalizzare il render SSR uscirebbe con l'HTML sbagliato fino all'idratazione. */
    private cookieHeader(): string {
        return this.isBrowser ? this.document.cookie : (this.request?.headers.get('cookie') ?? '');
    }

    /** Rimuove una voce; a differenza della scrittura, sempre consentita anche a consenso revocato. */
    remove(key: StoredConsentKey | EngineConsentKey): void {
        if (!this.isBrowser) return;
        // Una voce del motore non attiva in questa configurazione (es. il memo di un consenso che non serve più) si cancella col suo nome
        // fisico (`technical_consent_analytics`), non con quello grezzo, che non esiste.
        const config = this._cm[key as string] ?? ALL_STORAGE_ENTRIES[key as string];
        const medium = config?.storage ?? 'cookie';
        if (medium === 'serviceWorker' || medium === 'none') return;   // il SW lo toglie unregisterServiceWorkers; un collegamento non scrive niente
        if (medium === 'cookie') {
            // Best-effort: una chiave non censita qui è innocua, risolviamo il nome in silenzio.
            const fullKey = config ? buildPhysicalCookieKey(key, config) ?? (key as string) : (key as string);
            expireCookie(this.document, fullKey, !!config?.provider);
        } else {
            removeWebStorage(key as string, medium, config?.match);
        }
    }

    /** Segue i cambi di una voce in `localStorage` fatti da un'ALTRA scheda dello stesso sito (evento `storage`; la scheda che scrive non lo riceve).
     *  Browser-only, solo per le voci `storage: 'local'` (cookie e `sessionStorage` non hanno un evento fra schede). Restituisce la funzione che smette di ascoltare. */
    watch(key: StoredConsentKey | EngineConsentKey, onChange: () => void): () => void {
        const config = this._cm[key as string];
        const view = this.document.defaultView;
        if (!this.isBrowser || !view || config?.storage !== 'local') return () => { };
        return watchLocalStorage(view, key as string, onChange);
    }

    // ─── HELPER INTERNI ───────────────────────────────────────────────

    /** Il consenso a una categoria è dato adesso? Legge i signal, quindi un `computed`/`effect` lo segue. Technical è sempre `true`
     *  (esente per legge), che ci siano voci Technical o no. */
    isCategoryAccepted(category: ConsentCategory): boolean {
        switch (category) {
            case ConsentCategory.Technical: return true;
            case ConsentCategory.TechnicalOptional: return this.accepted.technicalOptional();
            case ConsentCategory.Analytics: return this.accepted.analytics();
            case ConsentCategory.Profiling: return this.accepted.profiling();
            default: {
                // Una categoria nuova in ConsentCategory non compila finché non ha il suo case.
                const unhandled: never = category;
                return unhandled;
            }
        }
    }

    /** Rimuove fisicamente dal browser tutte le voci gestite (cookie + Web Storage) la cui categoria è attualmente rifiutata.
     *  Le voci Technical (memorie del consenso, sessione, preferenze) non vi passano mai, perché sono sempre accettate; il
     *  Service Worker lo toglie `unregisterServiceWorkers`. */
    private clearRevokedCookies(): void {
        if (!this.isBrowser) return;
        for (const [rawKey, config] of Object.entries(this._cm) as [string, ConsentEntry | undefined][]) {
            if (config && !this.isCategoryAccepted(config.category)) this.remove(rawKey as StoredConsentKey | EngineConsentKey);
        }
    }
}
