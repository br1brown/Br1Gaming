/** Configurazione dell'ambiente Node SSR, letta una volta al boot: unica sorgente per server.ts e app.config.server.ts. Sezioni lazy (l'import non legge env var, così la route extraction non le richiede); validazione in server.ts, non qui. */

import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import type { GlobalSettings } from '../global-settings.types';
import { deepMergeSettings } from '../scripts/config/settings-merge';
import { readSettingsFile } from '../scripts/config/settings-file';
import type { CspOverride } from './csp';
import type { PermissionsPolicyOverride } from './permissions-policy';
import { parseBackupProgetto, parseHostingInfo, permessiDaOverride, type HostingInfo, type LegalFacts } from '../legal/hosting-info';
import { consentMapThirdParties } from '../legal/consent-hosts';
import { CONSENT_MAP } from '../../services/consent-registry';
import { currentLegalVersions } from './legal-versions';
import { environment } from '../../../../environments/environment';

// ── Lettura global-settings.json (+ override global-settings.local.json) ──────────────
// GLOBAL_SETTINGS_PATH (Docker) → cwd → ../cwd (dev locale). In dev i segreti stanno in
// global-settings.local.json, fuso sopra il base con lo stesso deep-merge di generate-statics.ts.
// In Docker/prod il .local non esiste → merge no-op. Un file presente ma non valido ferma l'avvio (readSettingsFile).

/** Percorso del global-settings.json letto (base, non il .local); null se non ce n'è nessuno. */
let _settingsPath: string | null = null;

function loadBr1Settings(): Record<string, unknown> {
    const base = readSettingsFile([
        process.env['GLOBAL_SETTINGS_PATH'],
        resolve(process.cwd(), 'global-settings.json'),
        resolve(process.cwd(), '../global-settings.json'),
    ]);
    _settingsPath = base?.path ?? null;

    const local = readSettingsFile([
        resolve(process.cwd(), 'global-settings.local.json'),
        resolve(process.cwd(), '../global-settings.local.json'),
    ]);
    return local ? deepMergeSettings(base?.data ?? {}, local.data) : base?.data ?? {};
}

/** Ferma l'avvio se `Backup` di global-settings(.local).json è scritto con altre maiuscole (questo server e il deploy leggono
 *  `Backup`: un `backup` resterebbe non letto, e la Privacy tacerebbe sulle copie) o se accanto alla configurazione c'è un
 *  data-policy(.local).json, che nessuno legge: il `Backup` che contiene non varrebbe. Stesso contratto del deploy (`br1_load_config`). */
export function assertBackupSettings(): void {
    const scritta = Object.keys(getRawBr1Settings()).find(k => k.toLowerCase() === 'backup' && k !== 'Backup');
    if (scritta) throw new Error(`[br1-engine] global-settings(.local).json: la chiave "${scritta}" si scrive "Backup", con queste maiuscole.`);
    const rimasti = ['data-policy.json', 'data-policy.local.json']
        .flatMap(name => [resolve(process.cwd(), name), resolve(process.cwd(), '..', name)])
        .filter(p => existsSync(p));
    if (rimasti.length) {
        throw new Error(`[br1-engine] ${rimasti.join(', ')} non si usa: Backup sta in global-settings.json (o in global-settings.local.json per un server). Sposta lì il blocco Backup, se c'è, e cancella il file.`);
    }
}

// ── Lettura security-headers.json ─────────────────────────────────────────────
// File del template (header di sicurezza fissi), stessa logica di ricerca del precedente. Il contenuto grezzo viene
// anche hashato (templateHash): security-headers.ts si rifiuta di avviarsi se l'hash non combacia con quello shipped,
// per intercettare una modifica a mano. Le estensioni del progetto (security-headers.override.json e gli host di CONSENT_MAP) non
// si leggono qui: le compone il build (`environment.securityExtensions`). Se il file manca, l'avvio si ferma
// (`assertSecurityHeadersLoaded`): non all'import, perché il build Docker importa server.ts senza il file nel contesto.
interface LoadedSecurityHeaders {
    readonly headers: Record<string, string>;
    /** sha256 esadecimale del file letto, null se il file non è stato trovato/leggibile. */
    readonly templateHash: string | null;
}

function loadSecurityHeaders(): LoadedSecurityHeaders {
    const candidates = [
        process.env['SECURITY_HEADERS_PATH'],
        resolve(process.cwd(), 'security-headers.json'),
        resolve(process.cwd(), '../security-headers.json'),
    ].filter((p): p is string => Boolean(p));

    for (const p of candidates) {
        if (!existsSync(p)) continue;
        // Un file presente ma non valido ferma l'avvio: ricadere sugli header di riserva salterebbe anche il controllo d'integrità.
        const raw = readFileSync(p, 'utf-8');
        let parsed: { Security?: { Headers?: Record<string, string> } };
        try {
            parsed = JSON.parse(raw) as typeof parsed;
        } catch {
            throw new Error(`[br1-engine] ${p}: JSON non valido.`);
        }
        return {
            headers: parsed.Security?.Headers ?? {},
            templateHash: createHash('sha256').update(raw).digest('hex'),
        };
    }
    return { headers: {}, templateHash: null };
}

let _br1: Record<string, unknown> | undefined;

/** File dei fatti dell'installazione: HOSTING_INFO_PATH (Docker: lo monta il deploy, `/dev/null` se non
 *  configurato) oppure `frontend.hostingInfo` relativo alla cartella di global-settings.json (dev locale).
 *  File vuoto, mancante o percorso non configurato = null (testo generico; un file indicato ma mancante lascia un avviso nel log);
 *  file presente ma non valido = errore. */
function loadHostingInfo(): HostingInfo | null {
    const configured = getBr1Settings().frontend?.hostingInfo?.trim();
    const file = process.env['HOSTING_INFO_PATH']
        || (configured ? resolve(_settingsPath ? dirname(_settingsPath) : process.cwd(), configured) : '');
    if (!file) return null;
    // Mancante (o, in Docker, una cartella montata al suo posto) = come vuoto: la policy ha il testo generico.
    if (!existsSync(file) || !statSync(file).isFile()) {
        if (file !== '/dev/null') console.warn(`[br1-engine] frontend.hostingInfo: il file ${file} non esiste; la Privacy Policy usa il testo generico sui dati di navigazione.`);
        return null;
    }
    const text = readFileSync(file, 'utf-8').trim();
    if (!text) return null;
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { throw new Error(`[br1-engine] ${file}: JSON non valido.`); }
    return parseHostingInfo(raw, file);
}

let _hostingInfo: HostingInfo | null | undefined;

/** L'intero global-settings.json (fuso col .local), tipizzato col tipo generato dallo schema — utile per leggere Custom.*  */
export function getBr1Settings(): GlobalSettings {
    return (_br1 ??= loadBr1Settings()) as GlobalSettings;
}

/** Lo stesso global-settings.json come oggetto grezzo, per i lettori che lo leggono come il backend (chiavi senza
 *  distinzione di maiuscole: `readFeaturesLikeBackend`, `readApiPrefixLikeBackend`). */
export function getRawBr1Settings(): Record<string, unknown> {
    return (_br1 ??= loadBr1Settings());
}

/** Fatti per le pagine legali (installazione, servizi di terze parti, backup da `Backup` di global-settings, sito coperto, finestra
 *  del rate limiting, data di ultimo aggiornamento di ogni pagina): stessa fonte per il provider Angular (SSR di ogni pagina) e per
 *  l'endpoint di scorta (`/internal/legal-facts`), che il browser interroga solo quando una pagina caricata senza SSR (`requiresAuth`)
 *  non gliel'ha già passata. Già ridotti a ciò che il testo scrive (vedi `LegalFacts`): il limite spento è `null`, non "spento", e la
 *  finestra dei login entra solo col login acceso, fusa in un solo numero. Calcolati una volta: la configurazione non cambia a processo
 *  avviato. Le date no: le calcola `watchLegalVersions` (legal-versions.ts) quando arriva l'identità dal backend, e qui si leggono
 *  quelle in vigore (vuote fino ad allora). */
let _legalFacts: LegalFacts | undefined;
export function computeLegalFacts(): LegalFacts {
    _legalFacts ??= (() => {
        const rl = getBr1Settings().Security?.ApiConfig?.RateLimiting;
        const attivo = rl?.Enabled ?? true;
        const finestra = Math.max(rl?.Global?.WindowSeconds ?? 60, environment.features.login ? rl?.Login?.WindowSeconds ?? 60 : 0);
        const terzi = { servizi: consentMapThirdParties(CONSENT_MAP), permessi: permessiDaOverride(environment.securityExtensions.permissionsPolicy) };
        return {
            installazione: serverEnv.hostingInfo,
            terzi,
            backup: parseBackupProgetto(getRawBr1Settings()['Backup']),
            sito: serverEnv.site.baseUrl || null,
            limiteRichiesteSecondi: attivo ? finestra : null,
            versioni: {},
        };
    })();
    return { ..._legalFacts, versioni: currentLegalVersions() };
}

// ── Interfacce ────────────────────────────────────────────────────────────────

/** Configurazione della connessione al backend ASP.NET Core. */
interface BackendEnv {
    /** Origine del backend, es. "http://backend:8080". Impostata da BACKEND_ORIGIN. */
    readonly origin: string;
    /** Chiave API per l'header X-Api-Key: `Security.ApiConfig.Keys[0]` di global-settings (la stessa che il backend accetta), altrimenti BACKEND_API_KEY. */
    readonly apiKey: string;
}

/** Parametri operativi del server Node/Express. */
interface NodeServerEnv {
    /** Porta di ascolto. Impostata da PORT (default: 3000). */
    readonly port: number;
    /** Valore per Express `trust proxy`. Impostato da TRUST_PROXY: `true`/`false`, un numero di hop, o una lista di reti/nomi;
     *  senza, da Security.BehindProxy (reti locali e private se true, `false` altrimenti). */
    readonly trustProxy: boolean | number | string;
    /** Timeout ms per le chiamate proxy al backend. Impostato da PROXY_TIMEOUT_MS (default: 30000). */
    readonly proxyTimeout: number;
    /** Host autorizzati per le richieste SSR. Impostato da NG_ALLOWED_HOSTS (lista separata
     *  da virgole) o da frontend.hostname. Se nessuno dei due è valorizzato, fallback agli host
     *  locali (localhost/127.0.0.1/[::1]): fail-closed, così in produzione senza hostname il
     *  traffico reale viene rifiutato (421) invece di accettare qualsiasi Host. */
    readonly allowedHosts: readonly string[];
}

/** Configurazione del sito e funzionalità opzionali. */
interface SiteEnv {
    /** URL canonico del sito, es. "https://tuodominio.it", sempre senza slash finale. Impostato da FRONTEND_BASE_URL. */
    readonly baseUrl: string;
    /** Percorso cartella asset caricati dall'utente. Impostato da ASSETS_DIR. */
    readonly assetsDir: string;
    /** Chiave per cifrare i payload di preview social. Impostato da PREVIEW_CRYPTO_SECRET.
     *  Se vuota si usa la API key del backend, e senza nemmeno quella il fallback pubblico `appName:version`. */
    readonly previewCryptoSecret: string;
    /** Se `true`, l'intero deploy è non-indicizzabile: il server emette `X-Robots-Tag:
     *  noindex, nofollow` su ogni risposta e serve un `robots.txt` che vieta tutto.
     *  Impostato da SEO_NOINDEX (1/true/yes). Default `false` (sito indicizzabile).
     *  Pensato per ambienti di staging/anteprima dietro lo stesso reverse proxy della prod. */
    readonly noindex: boolean;
    /** Cartella dei font del progetto: `fonts/` accanto a global-settings.json. Nel container `/app/fonts`, il volume di
     *  docker-compose (BR1_FONTS_DIR sull'host); in sviluppo la `fonts/` alla radice del progetto, la stessa che compose
     *  monta. Cartella assente o vuota = nessun font custom (vedi `font-paths.ts`). Sovrascrivibile con FONTS_DIR. */
    readonly fontsDir: string;
    /** Se `true`, un font che le og:image non riescono a registrare (file assente, rotto, formato non letto) ferma
     *  l'avvio invece di produrre un avviso: è la garanzia che l'og:image disegna il font dichiarato. Acceso nel
     *  container (Dockerfile), dove i percorsi dei `SystemFont` esistono per costruzione; spento in sviluppo e nella CI
     *  fuori dal container, dove i font di sistema sono altri. Impostato da OG_FONTS_STRICT (1/true/yes). */
    readonly ogFontsStrict: boolean;
    /** Cartella dello storico delle policy che resta fra i deploy (oggi le impronte delle pagine legali, `legal-versions.json`). Impostata da
     *  POLICY_TRACKING_DIR (nel container `/app/policy-tracking`, il volume `policy-tracking`); in sviluppo `frontend/.policy-tracking/`. */
    readonly policyTrackingDir: string;
}

/** Cache in-process e su disco del server Node. */
interface CacheEnv {
    /** Cartella della cache immagini (miniature, anteprime, font convertiti). Impostata da IMAGE_CACHE_DIR, per puntarla
     *  a un volume persistente in produzione; `null` = una cartella in `os.tmpdir()` (vedi `server-paths.ts`). */
    readonly imageCacheDir: string | null;
    /** Tetto della cache immagini su disco, in byte: oltre, lo sweep LRU toglie i file meno usati. Impostato da
     *  IMAGE_CACHE_MAX_MB (default 500). */
    readonly imageCacheMaxBytes: number;
    /** Job sharp eseguiti insieme (chiavi diverse): una raffica di richieste diverse non satura CPU e RAM. Impostato da
     *  IMAGE_JOBS_MAX (default: i core disponibili, almeno 2). */
    readonly imageJobsMax: number;
    /** Durata della cache di sitemap e llms.txt in ms: solo un ripiego, l'aggiornamento vero è la notifica del backend
     *  su `/internal/revalidate-sitemap`. Impostata da SITEMAP_CACHE_TTL_MS (default 7 giorni). */
    readonly sitemapTtlMs: number;
    /** URL per file oltre cui `/sitemap.xml` diventa un indice di sotto-sitemap. Impostato da SITEMAP_MAX_URLS; `null` =
     *  il limite del protocollo (50.000), che vale anche come tetto di un valore più alto. */
    readonly sitemapMaxUrls: number | null;
}

/** Header di sicurezza condivisi col backend, letti da security-headers.json (file del template). */
interface SecurityEnv {
    /** Mappa header→valore. La CSP contiene {NONCE_PLACEHOLDER} (in script-src e style-src-elem),
     *  sostituito per-request con lo stesso nonce. */
    readonly headers: Readonly<Record<string, string>>;
    /** sha256 di security-headers.json così com'è su disco; null se il file manca. Usato da
     *  security-headers.ts per il controllo di integrità (fail-fast se modificato a mano). */
    readonly templateHash: string | null;
    /** Aggiunte alla CSP composte al build (`environment.securityExtensions`): le sorgenti di security-headers.override.json
     *  e gli host di terzi di CONSENT_MAP. Il server non legge l'override a runtime. */
    readonly cspExtensions: CspOverride;
    /** Aggiunte alla Permissions-Policy composte al build da security-headers.override.json. */
    readonly permissionsPolicyExtensions: PermissionsPolicyOverride;
    /** Cross-Origin-Opener-Policy scelta dal progetto (`openerPolicy` di security-headers.override.json); null = quella del template. */
    readonly openerPolicy: string | null;
}

/** Configurazione completa dell'ambiente server Node, tipizzata e raggruppata per area. */
interface ServerEnv {
    readonly backend: BackendEnv;
    readonly server: NodeServerEnv;
    readonly site: SiteEnv;
    readonly security: SecurityEnv;
    readonly cache: CacheEnv;
    /** Fatti dell'installazione per le pagine legali (file di `frontend.hostingInfo`); null se non configurato.
     *  Un file configurato ma assente vale null, con un avviso; uno che non rispetta lo schema lancia, e server.ts lo controlla all'avvio. */
    readonly hostingInfo: HostingInfo | null;
}

// ── Helper ────────────────────────────────────────────────────────────────────

const parsePositiveInt = (value: string | undefined, fallback: number): number => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Interpreta una env var booleana: `1`, `true`, `yes`, `on` (case-insensitive) → true. */
const parseBool = (value: string | undefined): boolean =>
    ['1', 'true', 'yes', 'on'].includes((value ?? '').trim().toLowerCase());

/** Gli host della macchina stessa: il ripiego degli host ammessi quando frontend.hostname e NG_ALLOWED_HOSTS sono
 *  entrambi vuoti, e gli host per cui HSTS non si emette (`security-headers.ts`). `::1` compare con e senza parentesi:
 *  Express dà `request.hostname` nella forma dell'header Host. Gemello di `IsLoopbackHost` nel backend
 *  (`SecurityExtensions.cs`).
 *  @angular/ssr NON riconosce '*' come wildcard globale (fa match solo letterale o '*.dominio'),
 *  quindi usarlo causa 400 Bad Request per qualsiasi host reale (localhost incluso).
 *  Il fallback a host locali espliciti permette lo sviluppo locale senza configurazione aggiuntiva. */
export const LOCAL_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '[::1]', '::1'];

/** Parsa la lista host separata da virgole; se vuota (né NG_ALLOWED_HOSTS né frontend.hostname), ripiega su LOCAL_HOSTS.
 *  L'host canonico di `FRONTEND_BASE_URL` (es. `www.dominio.it` con `frontend.hostname` senza www) entra sempre:
 *  altrimenti ogni richiesta finirebbe 301 verso un host che il server stesso rifiuta con 421. */
const parseAllowedHosts = (value: string | undefined, baseUrl?: string): readonly string[] => {
    const hosts = (value ?? '')
        .split(',')
        .map((host) => host.trim().toLowerCase())
        .filter((host) => host.length > 0);
    const list = hosts.length > 0 ? hosts : [...LOCAL_HOSTS];
    try {
        const canonical = baseUrl ? new URL(baseUrl).hostname.toLowerCase() : '';
        if (canonical && !list.includes(canonical)) list.push(canonical);
    } catch { /* baseUrl malformato: nessun canonico, nessun redirect */ }
    return list;
};

/** `TRUST_PROXY` come lo vuole Express: `'true'`/`'false'` booleani, un numero di hop, altrimenti la lista di reti/nomi.
 *  Una stringa `'true'` passata tale quale farebbe lanciare Express (`invalid IP address: true`) all'avvio.
 *  Senza `TRUST_PROXY` decide `Security.BehindProxy`, come nel backend: true → si fidano le reti locali e private
 *  (dove sta il reverse proxy), false o assente → nessuno, perché a Node arrivano i visitatori e i loro X-Forwarded-*. */
const parseTrustProxy = (value: string | undefined, behindProxy: boolean): boolean | number | string => {
    const v = (value ?? '').trim();
    if (!v) return behindProxy ? 'loopback, linklocal, uniquelocal' : false;
    if (/^(true|false)$/i.test(v)) return v.toLowerCase() === 'true';
    if (/^\d+$/.test(v)) return Number(v);
    return v;
};

/** `frontend/.policy-tracking/` in sviluppo, lanciato dalla cartella del frontend (`ng serve`, `serve:ssr`) o dalla radice del progetto. */
function defaultPolicyTrackingDir(): string {
    const cwd = process.cwd();
    if (existsSync(resolve(cwd, 'angular.json'))) return resolve(cwd, '.policy-tracking');
    if (existsSync(resolve(cwd, 'frontend', 'angular.json'))) return resolve(cwd, 'frontend', '.policy-tracking');
    return resolve(cwd, '.policy-tracking');
}

// ── Configurazione lazy per sezione ──────────────────────────────────────────
//
// Ogni sezione è un getter: la lettura delle variabili d'ambiente avviene
// solo al primo accesso alla sezione, non all'import del modulo.
// Il risultato viene memorizzato per evitare letture ripetute.

let _backend: BackendEnv | undefined;
let _server: NodeServerEnv | undefined;
let _site: SiteEnv | undefined;
let _security: SecurityEnv | undefined;
let _cache: CacheEnv | undefined;

// I getter sono letti per richiesta (`serverEnv.server.proxyTimeout`, `serverEnv.site.baseUrl`): ogni calcolo sta dentro
// l'inizializzatore di `??=`, così dopo il primo accesso costano una lettura.
export const serverEnv: ServerEnv = {
    get backend(): BackendEnv {
        return _backend ??= {
            origin: (process.env['BACKEND_ORIGIN'] ?? '').replace(/\/$/, ''),
            // BACKEND_ORIGIN è sempre una variabile d'ambiente (URL interno a Docker, non configurazione utente)
            apiKey: getBr1Settings().Security?.ApiConfig?.Keys?.[0] ?? process.env['BACKEND_API_KEY'] ?? '',
        };
    },
    get server(): NodeServerEnv {
        return _server ??= (() => {
            const settings = getBr1Settings();
            return {
                port:         parsePositiveInt(process.env['PORT'], settings.frontend?.port ?? 3000),
                trustProxy:   parseTrustProxy(process.env['TRUST_PROXY'], settings.Security?.BehindProxy === true),
                proxyTimeout: parsePositiveInt(process.env['PROXY_TIMEOUT_MS'], 30_000),
                allowedHosts: parseAllowedHosts(process.env['NG_ALLOWED_HOSTS'] || settings.frontend?.hostname, process.env['FRONTEND_BASE_URL']),
            };
        })();
    },
    get site(): SiteEnv {
        return _site ??= (() => {
            const hostname = getBr1Settings().frontend?.hostname ?? '';
            return {
                // Senza slash finale, una volta qui: chi lo usa ci attacca un percorso che inizia con `/` (sitemap, llms.txt).
                baseUrl:             (process.env['FRONTEND_BASE_URL'] || (hostname ? `https://${hostname}` : '')).replace(/\/+$/, ''),
                assetsDir:           process.env['ASSETS_DIR'] ?? '',
                previewCryptoSecret: process.env['PREVIEW_CRYPTO_SECRET'] ?? '',
                noindex:             parseBool(process.env['SEO_NOINDEX']),
                // `fonts/` accanto a global-settings.json, come lo monta compose (/app/fonts) e come lo trova lo sviluppo
                // (la radice del progetto, non la cartella del frontend).
                fontsDir:            process.env['FONTS_DIR'] || resolve(_settingsPath ? dirname(_settingsPath) : process.cwd(), 'fonts'),
                ogFontsStrict:       parseBool(process.env['OG_FONTS_STRICT']),
                policyTrackingDir:      process.env['POLICY_TRACKING_DIR']?.trim() ? resolve(process.env['POLICY_TRACKING_DIR'].trim()) : defaultPolicyTrackingDir(),
            };
        })();
    },
    get hostingInfo(): HostingInfo | null {
        if (_hostingInfo === undefined) _hostingInfo = loadHostingInfo();
        return _hostingInfo;
    },
    get security(): SecurityEnv {
        return _security ??= (() => {
            const loaded = loadSecurityHeaders();
            return {
                headers: loaded.headers,
                templateHash: loaded.templateHash,
                cspExtensions: environment.securityExtensions.csp,
                permissionsPolicyExtensions: environment.securityExtensions.permissionsPolicy,
                openerPolicy: environment.securityExtensions.openerPolicy ?? null,
            };
        })();
    },
    get cache(): CacheEnv {
        return _cache ??= (() => {
            const imageCacheDir = process.env['IMAGE_CACHE_DIR']?.trim();
            const maxUrls = Number(process.env['SITEMAP_MAX_URLS']);
            return {
                imageCacheDir:      imageCacheDir ? resolve(imageCacheDir) : null,
                imageCacheMaxBytes: parsePositiveInt(process.env['IMAGE_CACHE_MAX_MB'], 500) * 1024 * 1024,
                imageJobsMax:       Math.floor(parsePositiveInt(process.env['IMAGE_JOBS_MAX'], Math.max(2, availableParallelism()))),
                sitemapTtlMs:       parsePositiveInt(process.env['SITEMAP_CACHE_TTL_MS'], 7 * 24 * 60 * 60 * 1000),
                sitemapMaxUrls:     Number.isInteger(maxUrls) && maxUrls >= 1 ? maxUrls : null,
            };
        })();
    },
};

/**
 * Verifica che le variabili d'ambiente obbligatorie siano impostate.
 * Da chiamare in server.ts prima di avviare il listener Express,
 * non all'import del modulo: il build Angular non le richiede.
 */
export function assertRequiredEnv(): void {
    const missing = (
        [
            ['BACKEND_ORIGIN',    serverEnv.backend.origin],
            ['Security.ApiConfig.Keys[0]', serverEnv.backend.apiKey],
        ] as const
    ).filter(([, v]) => !v).map(([name]) => name);

    if (missing.length > 0)
        throw new Error(`[server-env] Configurazione obbligatoria mancante: ${missing.join(', ')}`);
}

/** Ferma l'avvio se security-headers.json non si trova: senza, il sito partirebbe senza CSP né gli altri header del
 *  template, e senza il controllo d'integrità. Non c'è una copia di riserva nel codice: divergerebbe in silenzio dal file
 *  a ogni aggiornamento del template. Il backend si comporta allo stesso modo (nessuna intestazione senza il file). */
export function assertSecurityHeadersLoaded(): void {
    if (serverEnv.security.templateHash === null) {
        throw new Error('[security-headers] security-headers.json non trovato (SECURITY_HEADERS_PATH, cartella di lavoro o ' +
            'cartella superiore): è il file del template con gli header di sicurezza, il server non parte senza. In Docker il ' +
            'compose lo monta da ./security-headers.json; in sviluppo sta nella radice del progetto.');
    }
}

