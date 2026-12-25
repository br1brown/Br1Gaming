/** Sincronizza i file statici (index.html, environment.ts, manifest, robots.txt, theme-init.js, palette Sass) con
 *  global-settings.json/site.ts. Eseguire con `npm run generate:statics` (già nei pre-hook build/dev). */

// Necessario: carica il JIT compiler di Angular così i decoratori @Injectable
// funzionano quando Node.js importa site.ts e il suo grafo di dipendenze.
import '@angular/compiler';
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'fs';
import { join } from 'path';
// Prima di site.ts: allinea environment.ts (che site.ts importa) alla configurazione di adesso. Vedi il file.
import './environment-seed';
import { ContestoSito } from '../../../../site';
import { auditPaletteContrast, auditTextContrast, coloreSmoke, computePalette, siteOverrides, veloSmoke, type PaletteTokens } from '../../color-system';
import { buildThemeScss, paletteDegenerata } from './theme-scss';
import { BRAND_DEFAULT, RUOLI_FONT, hexNormalizzato, tonoFisso } from '../../design-system-presets';
import { isRtlLang, normalizeLangTag, toOpenGraphLocale } from '../../utils/lang-tag';
import { escapeHtml } from '../../utils/html-escape';
import { fingerprintIdentitySections } from '../config/config-fingerprint';
import { readFeaturesStrict } from '../config/features';
import { apiPrefixCollisions, readApiPrefixStrict } from '../config/api-prefix';
import { pickLocaleText, resolvePagePath, type SitePage } from '../../siteBuilder';
import { chiaveSmoke, chiaveVelo, type SmokeSettings } from '../../smoke';
import { checkLegalFolders, listLegalFiles } from './legal-check';
import { shadowedPages } from './route-shadow';
import { buildWebFonts, ensureSystemFontSources } from './system-font-files';
import { activeLegalPartials } from '../../legal/legal-pages';
import { readProjectSettings } from '../config/project-settings';
import { composeSecurityExtensions } from '../config/security-extensions';
import { CONSENT_MAP } from '../../../services/consent-registry';
import { readLanguages } from '../config/languages';
import { getLastModifiedDate } from '../config/last-modified';

const ROOT = join(__dirname, '../../../../../../');

const _settings = readProjectSettings(ROOT);
// Scritta in environment.ts più sotto; letta di nuovo al boot da server.ts per accorgersi se
// qualcuno lancia `ng serve` senza rigenerare gli statici dopo una modifica a global-settings.json.
const CONFIG_FINGERPRINT = fingerprintIdentitySections(_settings);
const _fileLoc = _settings.Localization ?? {};
const _fileProject = _settings.project ?? {};
// Features decide login e sezioni della Privacy Policy. Lettura rigorosa: una forma che il backend
// leggerebbe diversamente (chiave in minuscolo, "true" come stringa, chiave ignota) ferma il build.
const FEATURES = readFeaturesStrict(_settings as Record<string, unknown>);
// Prefisso delle API: compilato nel bundle (browser e proxy Node), letto dal backend all'avvio dallo stesso file.
const API_PREFIX = readApiPrefixStrict(_settings as Record<string, unknown>);
// Login acceso senza una pagina di login: il backend lo attiverebbe, ma nessuno potrebbe usarlo.
if (FEATURES.login && !ContestoSito.hasLoginPageSlot) {
    throw new Error('[statics] Features.Login/PublicLogin è acceso ma site.ts non valorizza slot.login.');
}
// Solo la descrizione del sito finisce in environment.ts: aspetto, colori compresi, e comportamento stanno
// in site.ts (struttura o design system).
const SITE_CONFIG = _settings.site ?? {};

// Identità dell'app — fonte unica: project.name / project.version.
const APP_NAME = _fileProject.name || 'App';
const APP_VERSION = _fileProject.version || '1.0.0';
// Il brand: `colori.brand` del design system attivo, già validato da siteBuilder.ts.
const COLOR_TEMA = ContestoSito.config.aspetto.colori.brand;
// Gli override colore, come il brand, vengono dal design system attivo (site.ts), letti da
// ContestoSito.config senza rischio di staleness (site.ts non passa da environment.ts).
const COLOR_OVERRIDES = siteOverrides();
// Un campionario senza `colori.brand`: il sito nasce dal blu di Bootstrap, quasi sempre una dimenticanza.
// Un brand dichiarato è già validato contro il campionario (design-system-presets.ts): fuori resta solo il ripiego.
const CAMPIONI = Object.values(ContestoSito.config.aspetto.colori.campioni).map(hexNormalizzato);
if (CAMPIONI.length > 0 && !CAMPIONI.includes(hexNormalizzato(COLOR_TEMA))) {
    console.warn(`[statics] Il design system ha un campionario ma non dichiara colori.brand: il brand resta il blu ` +
        `di serie di Bootstrap (${BRAND_DEFAULT}). Scrivi colori: { brand: c.<nome> } con il colore del brand.`);
}
// Tono fisso del design system attivo (`tono.sito` 'light' o 'dark'), già risolto da siteBuilder.ts.
const FORCE_THEME_TONE: 'light' | 'dark' | undefined = tonoFisso(ContestoSito.config.aspetto.tono.sito);
/** I toni che il sito mostra (`tono.visibili`, risolto da `risolviAspetto`): ripieghi, palette degenere e avvisi di contrasto
 *  contano solo quelli; l'altro tono ha una riga riassuntiva, senza fermare il build. */
const TONI_VISIBILI = ContestoSito.config.aspetto.tono.visibili;

/** I colori delle atmosfere di smoke, per tono, come li legge il tema (`--tone-smoke-<chiave>`): quello del sito e quelli dei
 *  ruoli che lo cambiano (dalla chrome delle pagine e da quella degli errori). Ognuno è la tinta scelta resa visibile sul fondo
 *  della pagina di ogni tono (`coloreSmoke`), qualunque `colori.sfondo`: il browser non calcola niente. */
function coloriSmoke(palette: PaletteTokens): { colori: Record<string, { lt: string; dk: string }>; velo: Record<string, { lt: number; dk: number }> } {
    const smoke = ContestoSito.config.aspetto.smoke;
    if (!smoke.enable) return { colori: {}, velo: {} };
    const atmosfere: SmokeSettings[] = [smoke];
    const errore = ContestoSito.config.errorChrome.smoke;
    if (errore) atmosfere.push(errore);
    const visita = (pages: readonly SitePage[]): void => {
        for (const page of pages) {
            if ('children' in page && page.children) visita(page.children);
            if ('chrome' in page && page.chrome?.smoke) atmosfere.push(page.chrome.smoke);
        }
    };
    visita(ContestoSito.pages);
    const colori: Record<string, { lt: string; dk: string }> = {};
    const velo: Record<string, { lt: number; dk: number }> = {};
    for (const atmosfera of atmosfere) {
        // Un nome che il tema non calcola (un semantico di Bootstrap non sostituito) l'ha già rifiutato il builder: qui non arriva.
        const risolto = coloreSmoke(palette, atmosfera.colore);
        if (!risolto) throw new Error(`smoke: il colore ${JSON.stringify(atmosfera.colore)} non ha un valore nel tema.`);
        colori[chiaveSmoke(atmosfera.colore)] = risolto;
        // La copertura del velo dove c'è questo smoke, alzata quanto serve al testo sul fondo peggiore che può dare.
        // Due atmosfere con la stessa chiave (presenze che arrotondano allo stesso intero): vale la copertura più alta.
        const chiave = chiaveVelo(atmosfera);
        const calcolato = veloSmoke(palette, risolto, atmosfera.presenza);
        const prima = velo[chiave];
        velo[chiave] = prima ? { lt: Math.max(prima.lt, calcolato.lt), dk: Math.max(prima.dk, calcolato.dk) } : calcolato;
    }
    return { colori, velo };
}

/** Palette del build (manifest e tema Sass), calcolata una volta. I ripieghi di contrasto del motore colore
 *  (uno per token) qui si contano e si stampano in una riga sola: venti avvisi uguali nascondono il
 *  caso in cui la palette è degenerata, che invece ferma il build (`paletteDegenerata`). */
let _palette: PaletteTokens | undefined;
function buildPalette(): PaletteTokens {
    if (_palette) return _palette;
    const warn = console.warn;
    const ripieghi = new Map<string, number>();
    // L'audit dei fill non è un ripiego (nessun colore cambia): lo si stampa sotto, una riga per avviso.
    _palette = computePalette(COLOR_TEMA, COLOR_OVERRIDES, TONI_VISIBILI, {
        onRipiego: funzione => { ripieghi.set(funzione, (ripieghi.get(funzione) ?? 0) + 1); },
    });
    const degenerata = paletteDegenerata(_palette, COLOR_TEMA, ContestoSito.config.aspetto.colori.tinta, TONI_VISIBILI);
    if (degenerata) throw new Error(`[statics] ${degenerata}`);
    if (ripieghi.size > 0) {
        const totale = [...ripieghi.values()].reduce((a, b) => a + b, 0);
        warn(`[statics] Palette: ${totale} ripieghi di contrasto su nero/bianco (${[...ripieghi].map(([fn, n]) => `${fn} ×${n}`).join(', ')}): ` +
            'i colori restano leggibili (≥4.5:1) ma perdono la tinta del brand. Brand o superfici troppo vicini alla luminanza media.');
    }
    // Override "duri" (fill di palette, `colori.testo`): nessuna correzione, solo l'avviso, sui toni che il
    // sito mostra davvero.
    for (const message of auditPaletteContrast(_palette, TONI_VISIBILI)) {
        // Senza `colori.palette.primary` il fill del primary è il brand corretto per tono: se non si stacca è il brand che non ci arriva.
        const origine = message.startsWith('colorPrimary') && !COLOR_OVERRIDES.primary ? '`colori.brand` (il brand, già corretto senza riuscirci)' : '`colori.palette` del design system';
        warn(`[statics] Palette: ${message} Lo decide ${origine}.`);
    }
    const avvisiTesto = COLOR_OVERRIDES.testo ? auditTextContrast(_palette, TONI_VISIBILI) : [];
    for (const message of avvisiTesto) {
        warn(`[statics] Palette: ${message} Lo decide \`colori.testo\` del design system.`);
    }
    // Il tono che il sito non mostra da sé resta nel CSS, per un blocco di pagina col suo `data-bs-theme`: gli stessi
    // controlli, ma in una riga sola e senza fermare il build (chi non mette blocchi su quel tono non ha niente da correggere).
    for (const tono of (['light', 'dark'] as const).filter(t => !TONI_VISIBILI.includes(t))) {
        const duri = auditPaletteContrast(_palette, [tono]).length + (COLOR_OVERRIDES.testo ? auditTextContrast(_palette, [tono]).length : 0);
        const trovati = [
            ...(paletteDegenerata(_palette, COLOR_TEMA, ContestoSito.config.aspetto.colori.tinta, [tono]) ? ['le cinque superfici coincidono in un colore solo'] : []),
            ...(duri > 0 ? [`${duri} ${duri === 1 ? 'avviso' : 'avvisi'} di contrasto sui colori duri (colori.palette, colori.testo)`] : []),
        ];
        if (trovati.length > 0) {
            warn(`[statics] Palette, tono ${tono === 'light' ? 'chiaro' : 'scuro'} (il sito non lo mostra da sé): ${trovati.join('; ')}. ` +
                `Conta solo per un blocco di pagina con data-bs-theme="${tono}".`);
        }
    }
    // `link.sottolineatura: 'passaggio'`: dove nessun colore del link regge 4.5:1 sul fondo e 3:1 sul testo, resta la sottolineatura.
    if (COLOR_OVERRIDES.linkSenzaSottolineatura) {
        const sottolineati = TONI_VISIBILI.filter(t => (t === 'light' ? _palette!.linkSottolineatoLt : _palette!.linkSottolineatoDk));
        for (const tono of sottolineati) {
            warn(`[statics] Link: nel tono ${tono === 'light' ? 'chiaro' : 'scuro'} nessun colore del link regge insieme 4.5:1 sulle ` +
                'superfici e 3:1 sul testo (WCAG G183): lì i link restano sottolineati (link.sottolineatura del design system).');
        }
    }
    return _palette;
}

// PWA on/off: guida i TRIGGER di installabilità (manifest, <link rel="manifest">, meta
// mobile-web-app-*). La de-registrazione runtime del SW è gestita da cookie-consent.service.ts;
// qui solo il lato generazione statici.
const IS_WEBAPP = ContestoSito.config.isWebApp;

// Un font aggiuntivo con il nome di un ruolo: in `font.stile` e `bottoni.font` quel nome indica il ruolo, mai l'aggiuntivo.
for (const chiave of Object.keys(ContestoSito.config.aspetto.font.aggiuntivi)) {
    if ((RUOLI_FONT as readonly string[]).includes(chiave)) {
        console.warn(`[statics] font.aggiuntivi.${chiave}: "${chiave}" è anche un ruolo. In font.stile e bottoni.font vale il ruolo ` +
            `(font.${chiave}), non questo font, e .font-${chiave} resta senza il suo stile. Se non è voluto, dagli un altro nome.`);
    }
}

// Lingue di build (Localization): servono a chi le legge al caricamento del modulo (routing, fallback).
const { defaultLang: DEFAULT_LANG, availableLangs: AVAILABLE_LANGS } = readLanguages(_fileLoc);

// Solo la lingua di default: le altre stanno sotto il loro prefisso, e lì una pagina "api" non tocca il proxy.
// Il primo segmento del percorso intero di ogni pagina: un contenitore con `path: ''` lo lascia ai suoi figli.
const _primiSegmenti = (pagine: readonly SitePage[], padre: string): string[] => pagine.flatMap(pagina => {
    if (pagina.kind === 'external') return [];
    const percorso = [padre, resolvePagePath(pagina.path, DEFAULT_LANG, DEFAULT_LANG)].filter(Boolean).join('/');
    return pagina.kind === 'parent' ? _primiSegmenti(pagina.children, percorso) : [percorso.split('/').find(Boolean) ?? ''];
});
const _apiPrefixErrors = apiPrefixCollisions(
    API_PREFIX,
    AVAILABLE_LANGS,
    _primiSegmenti(ContestoSito.pages, ''),
);
if (_apiPrefixErrors.length > 0) {
    throw new Error(`[statics] Api.Prefix "${API_PREFIX}" ${_apiPrefixErrors.join('; ')}: scegline un altro in global-settings.json.`);
}

// Rotte che ne oscurano un'altra: il Router apre la prima che corrisponde, e una rotta a soli parametri dichiarata prima di una
// pagina con lo stesso numero di segmenti la rende irraggiungibile, in silenzio.
const _rotteOscurate = [...new Set(AVAILABLE_LANGS.flatMap(lang => shadowedPages(ContestoSito.pages, lang, DEFAULT_LANG)))];
if (_rotteOscurate.length > 0) {
    throw new Error(`[statics] Pagine irraggiungibili in site.ts:\n${_rotteOscurate.map(e => `  - ${e}`).join('\n')}\n` +
        'Dichiara la rotta coi parametri DOPO le pagine a indirizzo fisso, o dalle un primo segmento suo (es. "blog/:sezione/:slug"). ' +
        'Le pagine legali e la mappa del sito le aggiunge l\'Engine in coda: una rotta a soli parametri alla radice le copre sempre.');
}

// Pagine legali: cartelle assets/legal/<pagina>/<parte>/<lingua>.md (intro, outro, parti della ricetta),
// verificate sulle stesse lingue che il sito serve (AVAILABLE_LANGS, scritte in environment.ts).
// Header di sicurezza: l'override del progetto (senza host di terzi) e gli host di CONSENT_MAP, composti qui una volta per il server.
const SECURITY_EXTENSIONS = composeSecurityExtensions(ROOT, CONSENT_MAP);

const LEGAL_DIR = join(ROOT, 'src', 'assets', 'legal');
const LEGAL_PAGES = ContestoSito.config.legalPages.filter(s => ContestoSito.getLegalPage(s.page) != null);
const legalErrors = checkLegalFolders(
    LEGAL_DIR,
    LEGAL_PAGES,
    AVAILABLE_LANGS,
    activeLegalPartials(FEATURES, ContestoSito.config.cookiePolicy != null),
);
if (legalErrors.length) {
    throw new Error(`[statics] Pagine legali non valide:\n${legalErrors.join('\n')}`);
}
// Scritto in environment.ts: il resolver chiede solo i file che esistono.
const LEGAL_FILES = listLegalFiles(LEGAL_DIR, LEGAL_PAGES);

// description: mappa per-lingua { it, en, ... } (accetta anche una stringa singola,
// normalizzata sulla lingua default). environment.ts riceve la mappa; i file statici
// usano la lingua default (in SSR i meta sono riscritti per richiesta).
const _rawDesc = SITE_CONFIG.description;
const DESCRIPTION_MAP: Record<string, string> =
    typeof _rawDesc === 'string'
        ? { [DEFAULT_LANG]: _rawDesc }
        : (_rawDesc && typeof _rawDesc === 'object'
            ? Object.fromEntries(
                Object.entries(_rawDesc as Record<string, unknown>)
                    .filter((e): e is [string, string] => typeof e[1] === 'string')
                    .map(([tag, testo]) => {
                        // Chiavi come le lingue del sito ('en-GB' → 'en'). Una lingua non ancora configurata resta:
                        // è la traduzione pronta per quando la si aggiunge. Solo una chiave che non è un tag ferma il build.
                        const lang = normalizeLangTag(tag);
                        if (!lang) {
                            throw new Error(`[statics] description: la chiave "${tag}" non è un tag lingua (es. "it", "en").`);
                        }
                        return [lang, testo] as const;
                    }))
            : {});
const DESCRIPTION = pickLocaleText(DESCRIPTION_MAP, DEFAULT_LANG, DEFAULT_LANG);

// Solo identità/estetica finisce in environment.ts (description normalizzata a mappa).
// L'identità legale/social del brand e il tipo entità sono dato runtime, serviti
// dall'Engine (GET /identity), e alimentano da lì footer, pagine legali e JSON-LD.
const SITE_CONFIG_OUT = { description: DESCRIPTION_MAP };

const INDEX = join(ROOT, 'src', 'index.html');
const MANIFEST = join(ROOT, 'public', 'manifest.webmanifest');
const ROBOTS = join(ROOT, 'public', 'robots.txt');

const THEME_INIT = join(ROOT, 'public', 'theme-init.js');
// Letto da styles/engine/bootstrap.scss e base.scss: generato a ogni build, quindi gitignored.
const THEME_SCSS = join(ROOT, 'src', 'styles', 'engine', 'generated', '_theme.scss');

// Rimuove lo slash finale per evitare doppi slash negli URL generati
const BASE_URL = (process.env['FRONTEND_BASE_URL'] || 'https://example.com').replace(/\/$/, '');

// ── Helpers ──────────────────────────────────────────────────────────────────

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Unica fonte per <html dir> e manifest.webmanifest["dir"]: stessa lingua, stesso verso (`isRtlLang`, la lista dell'Engine).
const DIR = isRtlLang(DEFAULT_LANG) ? 'rtl' : 'ltr';

/** Riscrive un meta di index.html. `pagina`: il meta descrive la pagina (anteprima, indirizzo, descrizione) e porta
 *  `data-statics="pagina"`, il marcatore con cui il server lo toglie dal guscio di una pagina d'errore. */
function replaceMeta(
    html: string,
    attr: 'name' | 'property',
    key: string,
    content: string,
    pagina: boolean
): string {
    const escapedKey = escapeRegex(key);
    // Tolera qualsiasi ordine degli attributi nel tag meta
    const pattern = new RegExp(`<meta\\s[^>]*${attr}="${escapedKey}"[^>]*>`, 'i');
    const replacement = `<meta ${attr}="${key}" content="${content}"${pagina ? ' data-statics="pagina"' : ''}>`;

    if (!pattern.test(html)) {
        throw new Error(`[statics] Impossibile trovare meta[${attr}="${key}"] in index.html.`);
    }

    // Funzione, non stringa: un `$&` o `$1` nella descrizione o nel nome resta testo.
    return html.replace(pattern, () => replacement);
}

function replaceTag(html: string, pattern: RegExp, replacement: string, label: string): string {
    if (!pattern.test(html)) {
        throw new Error(`[statics] Impossibile trovare ${label} in index.html.`);
    }

    return html.replace(pattern, () => replacement);
}

// ── Aggiornamento index.html ──────────────────────────────────────────────

function updateIndexHtml(): void {
    const appName = escapeHtml(APP_NAME);
    const description = escapeHtml(DESCRIPTION);
    const lang = escapeHtml(DEFAULT_LANG);
    const ogLocale = escapeHtml(toOpenGraphLocale(DEFAULT_LANG));
    // 'default' è sicuro per qualsiasi tema: apple-mobile-web-app-status-bar-style
    // non supporta media queries e non può adattarsi all'OS preference a runtime.
    const iosStatusBar = 'default';

    let html = readFileSync(INDEX, 'utf8');

    // Regex flessibile: matcha <html> con qualsiasi combinazione di attributi, riscrive solo lang.
    html = replaceTag(html, /<html\b[^>]*>/, `<html lang="${lang}" dir="${DIR}">`, '<html lang>');
    html = replaceTag(html, /<title>[^<]*<\/title>/, `<title>${appName}</title>`, '<title>');

    const defaultImageUrl = `${BASE_URL}/icons/icon-512x512.png`;
    const updatedTime = getLastModifiedDate(_fileProject);

    // <meta name="theme-color"> è omesso: viene iniettato dinamicamente per-request
    // dall'app-initializer SSR (app.config.server.ts), con varianti light/dark via media attribute.
    // Il quarto valore: il meta è della pagina (vedi replaceMeta), e una pagina d'errore non lo dichiara.
    const allMeta: ['name' | 'property', string, string, boolean][] = [
        ['name', 'app-version', APP_VERSION, false],
        ['property', 'og:updated_time', updatedTime, false],
        ['name', 'description', description, true],
        // I meta apple-mobile-web-app-* sono trigger PWA e vivono nel blocco PWA
        // condizionato da IS_WEBAPP (vedi più sotto), così spariscono quando il sito
        // non è installabile invece di restare sempre presenti.
        ['name', 'application-name', appName, false],
        ['name', 'twitter:title', appName, false],
        ['name', 'twitter:description', description, true],
        ['name', 'twitter:image', defaultImageUrl, true],
        ['property', 'og:title', appName, false],
        ['property', 'og:description', description, true],
        ['property', 'og:site_name', appName, false],
        ['property', 'og:locale', ogLocale, false],
        ['property', 'og:url', BASE_URL, true],
        ['property', 'og:image', defaultImageUrl, true],
    ];

    // environment.ts: identità, lingue e config di sito da global-settings.json (seed di build).
    const generatedTsPath = join(ROOT, 'src', 'environments', 'environment.ts');
    const generatedTsContent = `// FILE GENERATO AUTOMATICAMENTE DA scripts/build/generate-statics.ts
// Non modificare manualmente. Sorgente di verità: global-settings.json (sezioni project / Localization / site / Features)

export interface AppSiteConfig {
    description?: Record<string, string>;
}

/** Funzioni opzionali accese in global-settings.json (§ Features). */
export interface AppFeatures {
    /** Login attivo, riservato o pubblico. */
    login: boolean;
    /** Login pubblico: link in navbar e sezione nella Privacy Policy. */
    publicLogin: boolean;
    mail: boolean;
    errorReporting: boolean;
    forms: boolean;
    /** Chi usa il sito vi carica o pubblica contenuti: i Termini dicono cosa non è ammesso e come segnalarlo. */
    userContent: boolean;
}

export interface AppEnvironment {
    appName: string;
    version: string;
    defaultLang: string;
    availableLanguages: string[];
    config: AppSiteConfig;
    features: AppFeatures;
    /** Primo segmento degli indirizzi delle API (Api.Prefix), es. "/api". */
    apiPrefix: string;
    /** Impronta della config alla generazione: server.ts la confronta al boot per scoprire un global-settings.json non rigenerato. */
    configFingerprint: string;
    /** File presenti per pagina legale (cartella → nomi senza lingua): il resolver carica solo questi. */
    legalFiles: Record<string, string[]>;
    /** Estensioni agli header di sicurezza del template, composte al build da security-headers.override.json e dagli host di CONSENT_MAP:
     *  il server SSR le aggiunge alla CSP e alla Permissions-Policy di security-headers.json; \`openerPolicy\`, se c'è, ne sostituisce la
     *  Cross-Origin-Opener-Policy. */
    securityExtensions: { csp: Record<string, string[]>; permissionsPolicy: Record<string, string[]>; openerPolicy?: string };
}

export const environment: AppEnvironment = {
    appName: ${JSON.stringify(APP_NAME)},
    version: ${JSON.stringify(APP_VERSION)},
    defaultLang: '${DEFAULT_LANG}',
    availableLanguages: ${JSON.stringify(AVAILABLE_LANGS)},
    config: ${JSON.stringify(SITE_CONFIG_OUT, null, 8).replace(/\n/g, '\n    ')},
    features: ${JSON.stringify(FEATURES)},
    apiPrefix: ${JSON.stringify(API_PREFIX)},
    configFingerprint: ${JSON.stringify(CONFIG_FINGERPRINT)},
    legalFiles: ${JSON.stringify(LEGAL_FILES)},
    securityExtensions: ${JSON.stringify(SECURITY_EXTENSIONS)}
};
`;
    writeFileSync(generatedTsPath, generatedTsContent, 'utf8');
    console.log('[statics] src/environments/environment.ts aggiornato');

    for (const [attr, key, value, pagina] of allMeta) {
        html = replaceMeta(html, attr, key, value, pagina);
    }

    html = replaceTag(
        html,
        /<link rel="icon" type="image\/png" href="[^"]*">/,
        '<link rel="icon" type="image/png" href="icons/icon-192x192.png">',
        '<link rel="icon">'
    );

    // Apple Touch Icon sempre, anche senza PWA: "Aggiungi a Home" su iOS la usa comunque.
    html = replaceTag(
        html,
        /<link rel="apple-touch-icon"[^>]*>/,
        '<link rel="apple-touch-icon" sizes="180x180" href="icons/apple-touch-icon-180x180.png">',
        '<link rel="apple-touch-icon">'
    );

    // Path assoluto: lo <script> sta prima di <base href>, un path relativo darebbe 404 sulle pagine annidate.
    html = replaceTag(
        html,
        /<script\s+src="\/?theme-init\.js"><\/script>/,
        '<script src="/theme-init.js"></script>',
        '<script theme-init>'
    );

    // ── Blocco PWA fra marker nudi, rigenerato intero: pieno con IS_WEBAPP, vuoto altrimenti ──
    const pwaBlock = IS_WEBAPP
        ? '\n    ' + [
            '<meta name="mobile-web-app-capable" content="yes">',
            `<meta name="apple-mobile-web-app-status-bar-style" content="${iosStatusBar}">`,
            `<meta name="apple-mobile-web-app-title" content="${appName}">`,
            '<link rel="manifest" href="manifest.webmanifest">',
        ].join('\n    ') + '\n    '
        : '';

    html = replaceTag(
        html,
        /<!-- PWA:START[\s\S]*?PWA:END -->/,
        `<!-- PWA:START -->${pwaBlock}<!-- PWA:END -->`,
        'blocco PWA'
    );

    // Preload della faccia regolare del font principale, per anticipare il FOUT di `font-display: swap`.
    // Riconosciuto da data-statics, senza marker nel file: tolto e rimesso a ogni build.
    html = html.replace(/[ \t]*<link rel="preload" as="font"[^>]*data-statics="font-preload"[^>]*>\n?/g, '');
    // Le facce del corpo vengono per prime: solo la sua regular, mai quella di un altro ruolo se il principale non l'ha.
    const { fontFaces } = ContestoSito.config.fonts;
    const preloadFace = fontFaces.find(f => f.family === fontFaces[0]?.family && f.weight === 400 && f.style === 'normal' && f.subset === 'latin');
    if (preloadFace) {
        // crossorigin anche same-origin: i font si scaricano in modalità CORS, senza l'attributo il
        // preload non combacia con la richiesta del @font-face e il browser lo scarica due volte.
        const tag = `<link rel="preload" as="font" type="font/${preloadFace.format}" href="${escapeHtml(preloadFace.url)}" crossorigin data-statics="font-preload">`;
        html = replaceTag(html, /<\/head>/, `    ${tag}\n</head>`, '</head>');
    }
    writeFileSync(INDEX, html, 'utf8');
    console.log(`[statics] index.html aggiornato`);
}

// ── Aggiornamento manifest.webmanifest ────────────────────────────────────

function updateManifest(): void {
    // PWA disattivata: rimuove un eventuale manifest residuo di un build precedente (toggle
    // isWebApp true→false), così il sito non resta installabile via un file vecchio.
    if (!IS_WEBAPP) {
        if (existsSync(MANIFEST)) {
            rmSync(MANIFEST);
            console.log('[statics] manifest.webmanifest rimosso (isWebApp:false → sito non installabile)');
        } else {
            console.log('[statics] manifest.webmanifest non generato (isWebApp:false)');
        }
        return;
    }

    const palette = buildPalette();

    const manifest: Record<string, unknown> = {
        name: APP_NAME,
        short_name: APP_NAME,
        // Relativo come scope/start_url, mai un "/" assoluto hardcoded (ogni progetto figlio ha il
        // proprio dominio). Dichiarato esplicito anche se oggi coincide con start_url (spec: id
        // assente vi ricade): un domani start_url con un query param non cambierebbe l'identità installata.
        id: "./",
        description: DESCRIPTION,
        lang: DEFAULT_LANG,
        dir: DIR,
        // Barra dell'app installata: il colore d'identità (`colori.brand`), non quello delle azioni.
        theme_color: palette.colorTema,
        background_color: (FORCE_THEME_TONE ?? palette.naturalTone) === 'light' ? palette.colorBaseLt : palette.colorBaseDk,
        display: "standalone",
        scope: "./",
        start_url: "./",
        // `any` e `maskable` sono DUE file/entry separate (mai un solo "purpose": "any maskable"
        // combinato): un'icona maskable ha già il suo padding di sicurezza, quindi usata anche
        // come `any` apparirebbe più piccola del dovuto fuori da un contesto di masking adattivo.
        icons: [
            {
                src: "icons/icon-192x192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "any"
            },
            {
                src: "icons/icon-512x512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any"
            },
            {
                src: "icons/icon-512x512-maskable.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable"
            }
        ],
        version: APP_VERSION
    };

    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 4)}\n`, 'utf8');
    console.log(`[statics] manifest.webmanifest aggiornato`);
}

// ── Generazione robots.txt ────────────────────────────────────────────────

function updateRobots(): void {
    // Pagine protette non elencate (ne rivelerebbe i path): le esclude l'SSR con X-Robots-Tag: noindex.
    const lines = ['User-agent: *', 'Allow: /', '', `Sitemap: ${BASE_URL}/sitemap.xml`];

    writeFileSync(ROBOTS, lines.join('\n') + '\n', 'utf8');
    console.log(`[statics] robots.txt aggiornato`);
}



// ── Generazione theme-init.js (anti-flash tema, pre-idratazione) ───────────

function updateThemeInit(): void {
    // Anti-flash: il tono su <html> prima del primo paint (file esterno: basta script-src 'self' in CSP).
    const script = FORCE_THEME_TONE
        ? `(function () {
    document.documentElement.setAttribute('data-bs-theme', '${FORCE_THEME_TONE}');
}());
`
        : ContestoSito.config.aspetto.tono.sito === 'scelta'
        // `tono.sito: 'scelta'`: prima il tono scelto da chi legge (voce `tonoScelto` di AppearanceService), poi il dispositivo.
        ? `(function () {
    var s = null;
    try { s = window.localStorage.getItem('tonoScelto'); } catch (e) { }
    var t = s === 'light' || s === 'dark' ? s
        : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-bs-theme', t);
}());
`
        : `(function () {
    var t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-bs-theme', t);
}());
`;

    writeFileSync(THEME_INIT, script, 'utf8');
    console.log('[statics] theme-init.js aggiornato');
}

// ── Generazione palette Sass (tema compilato dentro Bootstrap) ──────────────

function updateThemeScss(): void {
    // Brand e design system sono noti in build (global-settings.json + site.ts): la palette si
    // calcola qui una volta e Bootstrap si compila coi colori veri, niente CSS iniettato a runtime.
    const palette = buildPalette();
    mkdirSync(join(THEME_SCSS, '..'), { recursive: true });
    writeFileSync(THEME_SCSS, buildThemeScss(palette, ContestoSito.config, coloriSmoke(palette)), 'utf8');
    console.log('[statics] palette Sass aggiornata');
}

// ── Entry point ───────────────────────────────────────────────────────────

// Un tempo generati qui, oggi rotte del server SSR: una copia rimasta in public/ (gitignored, quindi solo
// generata) le nasconde in ng serve con dati vecchi. Si tolgono a ogni build.
const RUNTIME_ROUTE_FILES = ['sitemap.xml', 'llms.txt', 'security.txt'];

/** I file dei `SystemFont` del design system: gli originali anche fuori dal container, e i WOFF2 per il browser
 *  (`system-font-files.ts`). Prima del tema: il `@font-face` dichiara il WOFF2. */
async function updateSystemFonts(): Promise<void> {
    const fonts = ContestoSito.config.fonts.systemFonts;
    for (const warning of await ensureSystemFontSources(fonts, ROOT)) console.warn(`[statics] font: ${warning}`);
    const report = await buildWebFonts(fonts, ROOT, ContestoSito.config.fonts.features);
    const unavailable = report.unavailable.length > 0 ? `, ${report.unavailable.length} senza file d'origine (il browser userà la sua famiglia generica)` : '';
    console.log(`[statics] font WOFF2: ${report.converted} convertiti, ${report.reused} invariati${unavailable}`);
}

async function main(): Promise<void> {
    const publicDir = join(ROOT, 'public');
    if (!existsSync(publicDir)) {
        mkdirSync(publicDir, { recursive: true });
    }
    for (const file of RUNTIME_ROUTE_FILES) {
        const path = join(publicDir, file);
        if (existsSync(path)) {
            rmSync(path);
            console.log(`[statics] tolto public/${file} (residuo: oggi è una rotta del server)`);
        }
    }

    updateIndexHtml();
    updateManifest();
    updateRobots();

    await updateSystemFonts();
    updateThemeInit();
    updateThemeScss();
}

main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
});
