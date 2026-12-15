/** Date di ultimo aggiornamento delle pagine legali, calcolate dal server e non scritte a mano. Il server compone ogni pagina per lingua
 *  come la vede chi legge (`composeLegalPage`, l'elenco cookie, la sezione identità con l'identità
 *  di `GET /identity`), ne calcola l'impronta e la confronta con quella salvata in `<POLICY_TRACKING_DIR>/legal-versions.json`. Impronta nuova
 *  o diversa = la pagina è cambiata oggi; uguale = resta la data di prima. Il testo di ogni versione resta in
 *  `<POLICY_TRACKING_DIR>/legal-archive/<PageType>/<lingua>/<giorno>-<impronta8>.md`: è il testo esatto da cui viene l'impronta (sha256 del
 *  file = impronta), la prova di quale testo valeva a una data. Finché l'identità non arriva dal backend le pagine escono senza data; poi
 *  il server la rilegge ogni pochi minuti e ricalcola se cambia (`watchLegalVersions`).
 *  La Dichiarazione di accessibilità formale (`obbligato: true`) non passa da qui: le sue date (`updated`, `redatta`) le certifica chi la
 *  riesamina. L'archivio lo legge `legalArchiveReader`, per l'elenco delle versioni precedenti in fondo a ogni pagina. */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ContestoSito } from '../../../site';
import { environment } from '../../../../environments/environment';
import { CONSENT_MAP } from '../../services/consent-registry';
import { composeLegalIdentity, composeLegalPage, type ComposedLegalPage, type LegalIdentityItem } from '../legal/legal-compose';
import { hasDeclaredDates, siteLegalPartials, type LegalContent, type LegalPageSpec } from '../legal/legal-pages';
import { LEGAL_ARCHIVE_ID, type LegalArchiveEntry, type LegalArchiveReader } from '../legal/legal-archive';
import { buildCookieInventory, type CookieInventoryGroup } from '../legal/cookie-inventory';
import { listedEngineCookies } from '../legal/engine-cookies';
import { legalVersionKey, type LegalFacts } from '../legal/hosting-info';
import type { FooterFieldDeps } from '../footer-content';
import type { Identity } from '../dto/identity.dto';
import { LocaleFormatter } from '../services/formatter';
import type { TranslateService } from '../services/translate.service';
import type { LocalizationService } from '../services/localization.service';

/** Nome del file delle impronte nella cartella dello storico delle policy. */
export const LEGAL_VERSIONS_FILE = 'legal-versions.json';

/** Cartella dell'archivio dei testi, accanto al file delle impronte. */
export const LEGAL_ARCHIVE_DIR = 'legal-archive';

/** L'identità del sito per lingua, come la dà `GET /identity` (sempre con una mail del titolare: senza, il backend risponde 503). */
export type LegalIdentities = Readonly<Record<string, Identity>>;

/** Una voce del file: impronta del testo composto (sha256 esadecimale) e giorno (UTC) da cui quel testo è in vigore. */
export interface LegalVersion { hash: string; since: string }
export type LegalVersions = Record<string, LegalVersion>;

const GIORNO = /^\d{4}-\d{2}-\d{2}$/;
const SHA256 = /^[0-9a-f]{64}$/;

/** Le voci dopo il confronto con le impronte nuove: uguale = resta la data, nuova o diversa = `today`. Le voci di pagine che oggi non ci
 *  sono restano nel file (se la pagina torna con lo stesso testo, torna con la sua data). `changed` = qualcosa da scrivere. */
export function nextLegalVersions(previous: Readonly<LegalVersions>, hashes: Readonly<Record<string, string>>, today: string): { versions: LegalVersions; changed: boolean } {
    const versions: LegalVersions = { ...previous };
    let changed = false;
    for (const [key, hash] of Object.entries(hashes)) {
        if (previous[key]?.hash === hash) continue;
        versions[key] = { hash, since: today };
        changed = true;
    }
    return { versions, changed };
}

/** Il file delle impronte, tenendo solo le voci ben formate; assente o illeggibile = vuoto (ogni pagina riparte da oggi). */
export function readLegalVersions(file: string): LegalVersions {
    if (!existsSync(file)) return {};
    try {
        const raw: unknown = JSON.parse(readFileSync(file, 'utf-8'));
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('atteso un oggetto JSON');
        return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([, v]) => {
            const voce = v as Partial<LegalVersion> | null;
            return typeof voce?.hash === 'string' && SHA256.test(voce.hash) && typeof voce.since === 'string' && GIORNO.test(voce.since);
        })) as LegalVersions;
    } catch (err) {
        console.warn(`[legal] ${file} non leggibile (${err instanceof Error ? err.message : String(err)}): le date delle pagine legali ripartono da oggi.`);
        return {};
    }
}

/** Scrittura atomica: un file temporaneo nella stessa cartella, poi `rename`. Chi legge vede il file di prima o quello nuovo, mai metà. */
function writeAtomic(file: string, text: string): void {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    try {
        writeFileSync(tmp, text, 'utf-8');
        renameSync(tmp, file);
    } catch (err) {
        rmSync(tmp, { force: true });
        throw err;
    }
}

/** Il file delle impronte, scritto in modo atomico. */
export function writeLegalVersions(file: string, versions: Readonly<LegalVersions>): void {
    writeAtomic(file, JSON.stringify(versions, null, 2) + '\n');
}

/** Un nome sicuro come segmento di percorso (PageType e lingua sono del progetto: niente separatori né `..`). */
const segmento = (nome: string): string => nome.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '_');

/** Percorso nell'archivio del testo di una versione: `legal-archive/<PageType>/<lingua>/<giorno>-<impronta8>.md`. */
export function legalArchivePath(stateDir: string, pageType: string, lang: string, version: LegalVersion): string {
    return join(stateDir, LEGAL_ARCHIVE_DIR, segmento(pageType), segmento(lang), `${version.since}-${version.hash.slice(0, 8)}.md`);
}

// ── Testi e cataloghi su disco ───────────────────────────────────────────────

/** `assets` del build servito (`dist/app/browser/assets`, accanto al bundle del server), o dei sorgenti in sviluppo (`ng serve`, che
 *  non ha una cartella di build): la stessa che il browser riceve. */
function assetsDir(): string | null {
    const candidates: string[] = [];
    try { candidates.push(resolve(dirname(fileURLToPath(import.meta.url)), '../browser/assets')); } catch { /* URL non di file (dev server) */ }
    candidates.push(resolve(process.cwd(), 'src/assets'), resolve(process.cwd(), 'frontend/src/assets'));
    return candidates.find(dir => existsSync(join(dir, 'legal')) && existsSync(join(dir, 'i18n'))) ?? null;
}

/** Un file sotto `base`, null se manca (o se il percorso ne uscirebbe). */
function readUnder(base: string, file: string): string | null {
    const path = resolve(base, file);
    if (!path.startsWith(base + sep)) return null;
    try { return readFileSync(path, 'utf-8'); } catch { return null; }
}

type Dictionary = Record<string, string>;

/** basic + addon della lingua, come `TranslateService`: se manca uno dei due, quelli della lingua di default. */
function catalogFor(i18n: string, lang: string): Dictionary {
    const read = (l: string): Dictionary[] | null => {
        const files = [`basic.${l}.json`, `addon.${l}.json`].map(f => readUnder(i18n, f));
        return files.every(f => f !== null) ? files.map(f => JSON.parse(f!) as Dictionary) : null;
    };
    return Object.assign({}, ...(read(lang) ?? (lang !== environment.defaultLang ? read(environment.defaultLang) : null) ?? []));
}

/** Stessa sostituzione di `TranslateService.translate`: chiave assente = la chiave, `{n}` = l'argomento n. */
const translator = (catalog: Dictionary) => (key: string, ...args: unknown[]): string => {
    const template = catalog[key];
    if (!template) return key;
    if (args.length === 0) return template;
    return template.replace(/\{(\d+)\}/g, (match, i: string) => +i < args.length ? String(args[+i] ?? '') : match);
};

/** I testi di una pagina come li carica `ContentResolver.loadLegal`: il Markdown sostitutivo, o intro, outro e parti delle funzioni accese
 *  fra quelle che il build ha trovato (`environment.legalFiles`), o niente per una pagina scritta tutta dall'Engine. Null senza intro. */
function loadLegalContent(legal: string, page: LegalPageSpec, lang: string, partials: ReturnType<typeof siteLegalPartials>): LegalContent | null {
    if (page.markdown != null) {
        const text = readUnder(legal, `${page.markdown}.${lang}.md`);
        return text === null ? null : { intro: text, parts: {}, outro: null };
    }
    if (page.folder == null) return { intro: '', parts: {}, outro: null };
    const folder = page.folder;
    const available = new Set(environment.legalFiles[folder] ?? []);
    const read = (name: string) => available.has(name) ? readUnder(legal, `${folder}/${name}/${lang}.md`) : null;
    const intro = read('intro');
    if (intro === null) return null;
    const parts = Object.fromEntries((page.recipe.partials ?? []).filter(name => partials[name])
        .flatMap(name => { const text = read(name); return text === null ? [] : [[name, text]]; }));
    return { intro, outro: read('outro'), parts };
}

/** L'elenco cookie come la Cookie Policy lo mostra (gruppo, voce, mezzo, fornitore, durata), in Markdown per l'archivio. */
function cookieListMarkdown(groups: readonly CookieInventoryGroup[]): string {
    return groups.map(g => [
        `### ${g.name} · ${g.countLabel}`,
        ...(g.description ? ['', g.description] : []),
        '',
        ...g.cookies.map(c => `- \`${c.name}\` · ${c.mediumLabel} · ${c.provider}${c.providerUrl ? ` (${c.providerUrl})` : ''} · ${c.duration}` +
            (c.description ? ` · ${c.description}` : '')),
    ].join('\n')).join('\n\n');
}

/** La sezione identità come la pagina la mostra, in Markdown per l'archivio: etichetta e valore, o il contatto. */
function identityMarkdown(section: { heading: string; items: LegalIdentityItem[] }, tr: (key: string) => string): string {
    const riga = (item: LegalIdentityItem): string => {
        if (item.kind === 'value') return `- ${item.label ? `${item.label}: ` : ''}**${item.value}**`;
        const inputs = item.inputs ?? {};
        const config = inputs['config'] as { to?: string } | undefined;
        const valore = typeof inputs['number'] === 'string' ? inputs['number'] : config?.to ?? '';
        const label = typeof inputs['label'] === 'string' ? tr(inputs['label']) : '';
        return `- ${label ? `${label}: ` : ''}${valore}`;
    };
    return [`## ${section.heading}`, '', ...section.items.map(riga)].join('\n');
}

/** Il testo di una pagina nell'ordine in cui la pagina lo mostra (`policy.component.html`), date escluse: sono ciò che se ne ricava. */
function pageMarkdown(composed: ComposedLegalPage, parts: {
    cookies: string | null; markdownPage: boolean; cookieGuide: string | null; identity: string | null;
}): string {
    const blocchi = [
        composed.heading, composed.summary, composed.intro, composed.navigation,
        parts.markdownPage ? null : parts.cookies,
        ...composed.sections, composed.details, composed.outro, composed.closing,
        parts.markdownPage ? parts.cookies : null,
        parts.cookieGuide, parts.identity,
    ];
    return blocchi.filter((b): b is string => b != null && b.trim() !== '').map(b => b.trim()).join('\n\n') + '\n';
}

/** Una pagina legale composta per una lingua: chiave di `LegalFacts.versioni`, PageType, lingua e testo (quello da cui viene l'impronta). */
export interface ComposedLegalText { key: string; pageType: string; lang: string; text: string }

/** Il testo di ogni pagina legale gestita dall'Engine, per lingua, come chi legge lo vede: il testo composto coi fatti, nella Cookie
 *  Policy l'elenco delle voci attive e la guida dei browser, in coda la sezione identità. Cambia il titolare o un suo recapito, cambia il testo e quindi la data. */
export function composeLegalTexts(facts: LegalFacts, assets: string, identities: LegalIdentities): ComposedLegalText[] {
    const legal = join(assets, 'legal');
    const i18n = join(assets, 'i18n');
    const config = ContestoSito.config;
    const partials = siteLegalPartials(config.cookiePolicy != null);
    const pages = config.legalPages.filter(spec => !hasDeclaredDates(spec) && ContestoSito.getLegalPage(spec.page) !== null);
    const voci = { ...listedEngineCookies(config, CONSENT_MAP), ...CONSENT_MAP };
    const testi: ComposedLegalText[] = [];
    for (const lang of environment.availableLanguages) {
        const tr = translator(catalogFor(i18n, lang));
        const identity = identities[lang];
        // Gli stessi servizi che la pagina passa a `resolveFooterFields`, ridotti a ciò che ne usa: traduzione e formattazione della lingua.
        const deps = {
            translate: { translate: tr } as unknown as TranslateService,
            localization: { formatter: new LocaleFormatter(() => lang) } as unknown as LocalizationService,
        } satisfies FooterFieldDeps;
        const pathOf = (slot: string): string | null => {
            const target = config.legalPages.find(spec => spec.slot === slot);
            return target ? ContestoSito.getPath(target.page, lang) : null;
        };
        for (const page of pages) {
            const content = loadLegalContent(legal, page, lang, partials);
            if (!content) continue;
            const spec = ContestoSito.getLegalPage(page.page);
            const groups = spec?.recipe.cookieList ? buildCookieInventory(voci, tr) : null;
            const composed = composeLegalPage(spec, content, {
                lang, tr, facts, partials, pathOf, identity,
                pageOf: slot => config.legalPages.find(p => p.slot === slot) ?? null,
                cookieGroups: groups,
            });
            const isCookiePolicy = config.cookiePolicy != null && page.page === config.cookiePolicy;
            const identita = composeLegalIdentity(spec, identity, deps, tr);
            const text = pageMarkdown(composed, {
                cookies: groups ? cookieListMarkdown(groups) : null,
                markdownPage: spec?.markdown != null,
                cookieGuide: isCookiePolicy
                    ? `## ${tr('titoloGestioneCookie')}\n\n${tr('introGestioneCookie')}\n\n${tr('browserGestioneCookie')}`
                    : null,
                identity: identita ? identityMarkdown(identita, tr) : null,
            });
            testi.push({ key: legalVersionKey(page.page, lang), pageType: page.page, lang, text });
        }
    }
    return testi;
}

/** Impronta di un testo: sha256 esadecimale dei suoi byte UTF-8 (lo stesso di `sha256sum` sul file d'archivio). */
export const legalTextHash = (text: string): string => createHash('sha256').update(text, 'utf-8').digest('hex');

/** Oggi, giorno UTC (`YYYY-MM-DD`). */
const oggi = (): string => new Date().toISOString().slice(0, 10);

const messaggio = (err: unknown): string => err instanceof Error ? err.message : String(err);

/** Le date delle pagine legali (`LegalFacts.versioni`) con questa identità: impronte calcolate, confrontate con il file, file aggiornato
 *  e testo di ogni versione in vigore archiviato (se nell'archivio manca). Nessun errore ferma il server: un file che non si scrive
 *  lascia senza data le sole pagine cambiate (la data non sarebbe ricordata al prossimo avvio), testi o cataloghi che non si trovano
 *  lasciano tutte le pagine senza data, un archivio che non si scrive lascia la data; in ogni caso una riga nel log. */
export function computeLegalVersions(facts: LegalFacts, stateDir: string, identities: LegalIdentities): Record<string, string> {
    try {
        const assets = assetsDir();
        if (!assets) {
            console.warn('[legal] testi legali e cataloghi non trovati (assets/legal, assets/i18n): le pagine legali escono senza data.');
            return {};
        }
        const file = join(stateDir, LEGAL_VERSIONS_FILE);
        if (!existsSync(file)) {
            console.warn(`[legal] ${file} assente: prima esecuzione, o volume policy-tracking perso: tutte le date delle pagine legali partono da oggi.`);
        }
        const previous = readLegalVersions(file);
        const testi = composeLegalTexts(facts, assets, identities);
        const hashes = Object.fromEntries(testi.map(t => [t.key, legalTextHash(t.text)]));
        const { versions, changed } = nextLegalVersions(previous, hashes, oggi());
        let salvate = versions;
        if (changed) {
            try {
                writeLegalVersions(file, versions);
                const nuove = Object.keys(hashes).filter(k => previous[k]?.hash !== hashes[k]);
                console.log(`[legal] pagine legali aggiornate oggi (testo nuovo o cambiato): ${nuove.join(', ')}`);
            } catch (err) {
                console.warn(`[legal] ${file} non scrivibile (${messaggio(err)}): le pagine legali cambiate escono senza data. ` +
                    'Nel container la cartella è il volume policy-tracking (POLICY_TRACKING_DIR), scrivibile dall\'utente del server.');
                salvate = previous;
            }
        }
        for (const t of testi) {
            const version = salvate[t.key];
            if (version?.hash !== hashes[t.key]) continue;
            const archivio = legalArchivePath(stateDir, t.pageType, t.lang, version);
            if (existsSync(archivio)) continue;
            try {
                writeAtomic(archivio, t.text);
            } catch (err) {
                console.warn(`[legal] testo della versione non archiviato in ${archivio} (${messaggio(err)}): la data resta, ma non la prova del testo.`);
            }
        }
        return Object.fromEntries(Object.keys(hashes)
            .filter(k => salvate[k]?.hash === hashes[k])
            .map(k => [k, salvate[k].since]));
    } catch (err) {
        console.warn(`[legal] date delle pagine legali non calcolate (${messaggio(err)}): le pagine escono senza data.`);
        return {};
    }
}

// ── Archivio delle versioni ──────────────────────────────────────────────────

/** File d'archivio di una versione: `<giorno>-<impronta8>.md`. */
const ARCHIVIO_FILE = /^(\d{4}-\d{2}-\d{2})-([0-9a-f]{8})\.md$/;

/** Lettore dell'archivio delle versioni (`LEGAL_ARCHIVE`), per il render della pagina sul server. Legge solo dentro
 *  `<stateDir>/legal-archive/<PageType>/<lingua>/` di una pagina legale del sito con la data calcolata e di una lingua del sito, e solo file
 *  dal nome `<giorno>-<impronta8>.md`: PageType, lingua e id che non sono questi non arrivano mai al disco. Versione in vigore = quella
 *  del file delle impronte. Elenco dalla più recente (a parità di giorno, l'ultima scritta). */
export function legalArchiveReader(stateDir: string): LegalArchiveReader {
    const cartella = (pageType: string, lang: string): string | null => {
        const page = ContestoSito.config.legalPages.find(p => p.page === pageType);
        if (!page || hasDeclaredDates(page) || !environment.availableLanguages.includes(lang)) return null;
        return join(stateDir, LEGAL_ARCHIVE_DIR, segmento(pageType), segmento(lang));
    };
    return {
        list(pageType, lang) {
            const dir = cartella(pageType, lang);
            if (!dir) return null;
            const corrente = readLegalVersions(join(stateDir, LEGAL_VERSIONS_FILE))[legalVersionKey(pageType, lang)];
            const correnteId = corrente ? `${corrente.since}-${corrente.hash.slice(0, 8)}` : null;
            let nomi: string[];
            try { nomi = readdirSync(dir); } catch { return []; }
            const mtime = (nome: string): number => { try { return statSync(join(dir, nome)).mtimeMs; } catch { return 0; } };
            return nomi
                .flatMap(nome => { const m = ARCHIVIO_FILE.exec(nome); return m ? [{ nome, since: m[1], ms: mtime(nome) }] : []; })
                .sort((a, b) => b.since.localeCompare(a.since) || b.ms - a.ms)
                .map(({ nome, since }): LegalArchiveEntry => {
                    const id = nome.slice(0, -3);
                    return { id, since, current: id === correnteId };
                });
        },
        read(pageType, lang, id) {
            const dir = cartella(pageType, lang);
            const m = LEGAL_ARCHIVE_ID.exec(id);
            if (!dir || !m) return null;
            const text = readUnder(dir, `${id}.md`);
            return text === null ? null : { since: m[1], text };
        },
    };
}

// ── Date correnti e identità dal backend ─────────────────────────────────────

/** Stato del processo: le date in vigore e se il calcolo è partito. Su `globalThis` e non in variabili del modulo, perché il build mette
 *  questo modulo sia nel bundle del server Express (che avvia il calcolo) sia in quello dell'app Angular (che legge le date per le
 *  pagine): due copie del modulo, uno stato solo. */
interface LegalVersionsState { correnti: Readonly<Record<string, string>>; avviato: boolean }
const STATO_KEY = Symbol.for('br1.legalVersions');
const stato = (): LegalVersionsState =>
    ((globalThis as Record<symbol, LegalVersionsState | undefined>)[STATO_KEY] ??= { correnti: {}, avviato: false });

/** Le date in vigore, quelle che `computeLegalFacts` passa alle pagine: vuote finché l'identità non è arrivata la prima volta. */
export const currentLegalVersions = (): Readonly<Record<string, string>> => stato().correnti;

/** Ogni quanto si rilegge l'identità dopo averla avuta, e i ritentativi prima di averla (dal primo, raddoppiando, fino al tetto). */
const RILETTURA_MS = 5 * 60_000;
const RITENTA_DA_MS = 2_000;
const RITENTA_FINO_MS = 60_000;

export interface LegalVersionsWatch {
    /** I fatti dell'installazione (senza `versioni`, che sono il risultato). */
    facts: () => LegalFacts;
    stateDir: string;
    /** L'identità di una lingua; un'eccezione = il backend non l'ha data (giù, fuori tempo, o identità senza mail): si ritenta. */
    fetchIdentity: (lang: string) => Promise<Identity>;
    /** Esito di ogni giro di lettura: `undefined` = identità arrivata, altrimenti l'errore. */
    onRead?: (err: unknown) => void;
}

/** Avvia, una volta sola per processo, il calcolo delle date: legge l'identità di ogni lingua dal backend e calcola le date; finché il
 *  backend non risponde ritenta in sottofondo (le pagine escono senza data, il server serve lo stesso), poi la rilegge ogni
 *  `RILETTURA_MS` e ricalcola solo se è cambiata. Una rilettura fallita tiene le date dell'ultima identità avuta. Timer `unref`: non
 *  tengono in vita il processo. */
export function watchLegalVersions(watch: LegalVersionsWatch): void {
    if (stato().avviato) return;
    stato().avviato = true;
    let ultima: string | null = null;
    let tentativi = 0;
    const prossimo = (ms: number) => { setTimeout(() => void giro(), ms).unref(); };
    const giro = async (): Promise<void> => {
        let identities: LegalIdentities;
        try {
            identities = Object.fromEntries(await Promise.all(
                environment.availableLanguages.map(async lang => [lang, await watch.fetchIdentity(lang)] as const)));
        } catch (err) {
            watch.onRead?.(err);
            if (ultima !== null) { prossimo(RILETTURA_MS); return; }
            if (tentativi === 0) {
                console.warn(`[legal] identità del sito non ancora disponibile (GET /identity: ${messaggio(err)}): le pagine legali escono ` +
                    'senza data finché il backend non risponde. Ritento in sottofondo.');
            }
            prossimo(Math.min(RITENTA_DA_MS * 2 ** tentativi++, RITENTA_FINO_MS));
            return;
        }
        watch.onRead?.(undefined);
        const impronta = JSON.stringify(identities);
        if (impronta !== ultima) {
            if (ultima === null && tentativi > 0) console.log('[legal] identità del sito arrivata: date delle pagine legali calcolate.');
            stato().correnti = computeLegalVersions(watch.facts(), watch.stateDir, identities);
            ultima = impronta;
        }
        tentativi = 0;
        prossimo(RILETTURA_MS);
    };
    void giro();
}
