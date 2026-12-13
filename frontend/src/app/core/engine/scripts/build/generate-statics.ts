/** Sincronizza i file statici (index.html, environment.ts, manifest, robots.txt, theme-init.js, palette Sass) con
 *  global-settings.json/site.ts. Eseguire con `npm run generate:statics` (già nei pre-hook build/dev). */

// Necessario: carica il JIT compiler di Angular così i decoratori @Injectable
// funzionano quando Node.js importa site.ts e il suo grafo di dipendenze.
import '@angular/compiler';
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'fs';
import { join } from 'path';
import { ContestoSito } from '../../../../site';
import { auditPaletteContrast, auditTextContrast, computePalette, siteOverrides, type PaletteTokens } from '../../color-system';
import { buildThemeScss, paletteDegenerata } from './theme-scss';
import { BRAND_DEFAULT, hexNormalizzato, tonoFisso } from '../../design-system-presets';
import { normalizeLangTag, toOpenGraphLocale } from '../../utils/lang-tag';
import { escapeHtml } from '../../utils/html-escape';
import { fingerprintIdentitySections } from '../config/config-fingerprint';
import { readFeaturesStrict } from '../config/features';
import { apiPrefixCollisions, readApiPrefixStrict } from '../config/api-prefix';
import { resolvePagePath } from '../../siteBuilder';
import { ensureLocalSettings } from '../config/local-settings';
import { checkLegalFolders, listLegalFiles } from './legal-check';
import { buildWebFonts, ensureSystemFontSources } from './system-font-files';
import { activeLegalPartials } from '../../legal/legal-pages';
import { deepMergeSettings } from '../config/settings-merge';
import { readSettingsFile } from '../config/settings-file';
import { getLastModifiedDate } from '../config/last-modified';
import type { GlobalSettings } from '../../global-settings.types';

const ROOT = join(__dirname, '../../../../../../');

// Config di progetto a build-time (global-settings.json). Nel build Docker il file non è nel
// build context, quindi deploy.sh lo passa minificato come ARG BR1_PROJECT_JSON. Tipizzato con
// GlobalSettings: un typo di chiave è errore a tsc. Nessun file, o un file (o BR1_PROJECT_JSON) non
// valido, ferma il build: un sito compilato senza la sua configurazione uscirebbe "App".
function readProjectSettings(): GlobalSettings {
    // BR1_PROJECT_JSON: SOLO il file base, mai fuso con .local.json — confine di sicurezza voluto,
    // i segreti di .local.json non devono finire in un build ARG.
    const inline = process.env['BR1_PROJECT_JSON'];
    if (inline) {
        let parsed: unknown;
        try { parsed = JSON.parse(inline); } catch (err) {
            throw new Error(`[statics] BR1_PROJECT_JSON non è JSON valido (${err instanceof Error ? err.message : String(err)}).`);
        }
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            throw new Error('[statics] BR1_PROJECT_JSON: atteso un oggetto JSON.');
        }
        return parsed as GlobalSettings;
    }

    const base = readSettingsFile([
        process.env['GLOBAL_SETTINGS_PATH'],
        join(ROOT, '../global-settings.json'), // host/CI: root del repo
        join(ROOT, 'global-settings.json'),
    ]);
    if (!base) {
        throw new Error('[statics] global-settings.json non trovato (né GLOBAL_SETTINGS_PATH, né la root del repository, né frontend/).');
    }

    // Fusa con global-settings.local.json se presente, con la stessa deepMergeSettings di server-env.ts al boot.
    // Le sezioni che finiscono in environment.ts lì sono vietate (sotto): il build Docker legge il solo file
    // base (BR1_PROJECT_JSON), e una di quelle nel .local darebbe in locale un sito diverso da quello in produzione.
    const localCandidates = [
        join(ROOT, '../global-settings.local.json'),
        join(ROOT, 'global-settings.local.json'),
    ];
    // Copia di sviluppo del repository (il file base sta nella root, non nel container) senza `.local`:
    // lo si genera qui, con le chiavi, invece di chiedere di lanciare setup.mjs. Il login demo e il
    // proxy del dev server vogliono quelle chiavi; il backend fa lo stesso al suo avvio.
    if (existsSync(join(ROOT, '../global-settings.json')) && !localCandidates.some(existsSync)) {
        ensureLocalSettings(localCandidates[0]);
        console.log('[statics] global-settings.local.json creato accanto a global-settings.json, con API key e SecretKey generate (gitignored).');
    }
    const local = readSettingsFile(localCandidates);
    if (!local) return base.data as GlobalSettings;
    for (const section of ['project', 'Localization', 'site', 'Features', 'Api']) {
        if (Object.keys(local.data).some(k => k.toLowerCase() === section.toLowerCase())) {
            throw new Error(`[statics] ${section} sta in global-settings.local.json: va solo in global-settings.json.`);
        }
    }
    return deepMergeSettings(base.data, local.data) as GlobalSettings;
}

const _settings = readProjectSettings();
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

/** Palette del build (manifest e tema Sass), calcolata una volta. I ripieghi di contrasto del motore colore
 *  (un `console.warn` per token) qui si contano e si stampano in una riga sola: venti avvisi uguali nascondono il
 *  caso in cui la palette è degenerata, che invece ferma il build (`paletteDegenerata`). */
let _palette: PaletteTokens | undefined;
function buildPalette(): PaletteTokens {
    if (_palette) return _palette;
    const warn = console.warn;
    const ripieghi = new Map<string, number>();
    console.warn = (...args: unknown[]): void => {
        const fn = /\[ColorSystem\] (\w+)/.exec(args.map(String).join(' '))?.[1];
        // L'audit dei fill non è un ripiego (nessun colore cambia): lo si stampa sotto, una riga per avviso.
        if (fn === 'auditPaletteContrast') return;
        if (fn) ripieghi.set(fn, (ripieghi.get(fn) ?? 0) + 1); else warn(...args);
    };
    try { _palette = computePalette(COLOR_TEMA, COLOR_OVERRIDES, TONI_VISIBILI); } finally { console.warn = warn; }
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
    if (['principale', 'titoli', 'mono'].includes(chiave)) {
        console.warn(`[statics] font.aggiuntivi.${chiave}: "${chiave}" è anche un ruolo. In font.stile e bottoni.font vale il ruolo ` +
            `(font.${chiave}), non questo font, e .font-${chiave} resta senza il suo stile. Se non è voluto, dagli un altro nome.`);
    }
}

// Lingue di build (Localization): servono a chi le legge al caricamento del modulo (routing, fallback).
const _defaultRaw   = _fileLoc.DefaultLanguage;
const _supportedRaw = _fileLoc.SupportedLanguages;

// Un tag malformato o una lingua di default fuori da SupportedLanguages fermano il build: scartarli in silenzio
// toglierebbe rotte e cataloghi senza dirlo.
if (_defaultRaw != null && normalizeLangTag(_defaultRaw) === null) {
    throw new Error(`[statics] Localization.DefaultLanguage "${_defaultRaw}" non è un tag lingua valido (es. "it", "en-GB") in global-settings.json.`);
}
const DEFAULT_LANG = normalizeLangTag(_defaultRaw) ?? 'it';
const _malformedSupported = (_supportedRaw ?? []).filter(tag => normalizeLangTag(tag) === null);
if (_malformedSupported.length > 0) {
    throw new Error(`[statics] Localization.SupportedLanguages contiene tag lingua non validi (${_malformedSupported.map(t => `"${t}"`).join(', ')}) in global-settings.json.`);
}
// Due tag diversi con la stessa lingua (pt-BR e pt-PT, zh-Hans e zh-Hant) finirebbero sullo stesso prefisso e
// sullo stesso catalogo: gli URL distinguono solo la lingua, quindi il build si ferma invece di tenerne uno a caso.
const _byLanguage = new Map<string, string[]>();
for (const tag of _supportedRaw ?? []) {
    const lang = normalizeLangTag(tag)!;
    const tags = _byLanguage.get(lang) ?? [];
    if (!tags.some(t => t.trim().toLowerCase() === tag.trim().toLowerCase())) tags.push(tag);
    _byLanguage.set(lang, tags);
}
const _collidingLangs = [..._byLanguage].filter(([, tags]) => tags.length > 1);
if (_collidingLangs.length > 0) {
    throw new Error(`[statics] Localization.SupportedLanguages: ${_collidingLangs.map(([lang, tags]) => `${tags.map(t => `"${t}"`).join(' e ')} sono entrambe "${lang}"`).join('; ')}. `
        + 'Gli URL e i cataloghi distinguono solo la lingua, non la regione o la scrittura: tienine una per lingua in global-settings.json.');
}
// Un `SupportedLanguages` assente o vuoto vale la sola lingua di default: zero lingue = zero rotte.
const AVAILABLE_LANGS = (_supportedRaw && _supportedRaw.length > 0 ? _supportedRaw : [DEFAULT_LANG])
    .map(tag => normalizeLangTag(tag)!)
    .filter((v, i, a) => a.indexOf(v) === i); // deduplication
if (!AVAILABLE_LANGS.includes(DEFAULT_LANG)) {
    throw new Error(`[statics] Localization.DefaultLanguage "${DEFAULT_LANG}" non è fra le SupportedLanguages (${AVAILABLE_LANGS.join(', ')}) in global-settings.json.`);
}

// Solo la lingua di default: le altre stanno sotto il loro prefisso, e lì una pagina "api" non tocca il proxy.
const _apiPrefixErrors = apiPrefixCollisions(
    API_PREFIX,
    AVAILABLE_LANGS,
    ContestoSito.pages.map(page => resolvePagePath(page.path, DEFAULT_LANG, DEFAULT_LANG).split('/')[0]),
);
if (_apiPrefixErrors.length > 0) {
    throw new Error(`[statics] Api.Prefix "${API_PREFIX}" ${_apiPrefixErrors.join('; ')}: scegline un altro in global-settings.json.`);
}

// Pagine legali: cartelle assets/legal/<pagina>/<parte>/<lingua>.md (intro, outro, parti della ricetta),
// verificate sulle stesse lingue che il sito serve (AVAILABLE_LANGS, scritte in environment.ts).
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
                    .filter((e): e is [string, string] => typeof e[1] === 'string'))
            : {});
const DESCRIPTION = DESCRIPTION_MAP[DEFAULT_LANG] ?? Object.values(DESCRIPTION_MAP)[0] ?? '';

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

/** Stessa lista di translate.service.ts (RTL_LANGUAGES) — duplicata qui perché questo è uno
 *  script Node standalone, non un contesto Angular: importare il service trascinerebbe l'intero
 *  DI framework per una costante statica. */
const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'yi', 'dv', 'ckb']);
// Unica fonte per <html dir> e manifest.webmanifest["dir"]: stessa lingua, stesso verso.
const DIR = RTL_LANGUAGES.has(DEFAULT_LANG) ? 'rtl' : 'ltr';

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

    return html.replace(pattern, replacement);
}

function replaceTag(html: string, pattern: RegExp, replacement: string, label: string): string {
    if (!pattern.test(html)) {
        throw new Error(`[statics] Impossibile trovare ${label} in index.html.`);
    }

    return html.replace(pattern, replacement);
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
    legalFiles: ${JSON.stringify(LEGAL_FILES)}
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
    writeFileSync(THEME_SCSS, buildThemeScss(palette, ContestoSito.config), 'utf8');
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
