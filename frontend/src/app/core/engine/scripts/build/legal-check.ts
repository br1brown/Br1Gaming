import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { LEGAL_LINK, STANDARD_SLOTS, type LegalPageSpec, type LegalPartial } from '../../legal/legal-pages';

/** File di sistema e backup degli editor: non sono testi legali, il check li salta. */
const IGNORED_FILE = /^\.|^Thumbs\.db$|^desktop\.ini$|~$|\.swp$|\.bak$/i;

/** File di lingua dentro la cartella di una parte: `it.md`, `en.md`… */
const LANG_FILE = /^([a-z]{2,3})\.md$/;

/** Parti presenti di una pagina: `intro`, `outro`, `<parte>` → lingue che hanno il file.
 *  Ogni voce inattesa (file sciolto, cartella o file dal nome non previsto) finisce in `errors`. */
function scanPage(dir: string, slug: string, allowed: readonly string[], errors: string[]): Map<string, Set<string>> {
    const units = new Map<string, Set<string>>();
    const visible = (d: string) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }) : []).filter(e => !IGNORED_FILE.test(e.name));
    for (const entry of visible(dir)) {
        if (!entry.isDirectory() || !allowed.includes(entry.name)) {
            errors.push(`${slug}/${entry.name}: non previsto (ammesse le cartelle ${allowed.join(', ')}, ognuna con <lingua>.md)`);
            continue;
        }
        const langs = new Set<string>();
        units.set(entry.name, langs);
        for (const file of visible(join(dir, entry.name))) {
            const lang = LANG_FILE.exec(file.name)?.[1];
            if (file.isFile() && lang) langs.add(lang);
            // `off/` non c'è più: a funzione spenta il testo, se serve, lo scrive l'Engine.
            else errors.push(`${slug}/${entry.name}/${file.name}: non previsto (ammessi solo i file <lingua>.md)`);
        }
    }
    return units;
}

/** Apre con il titolo della pagina (`# `), tolti BOM e righe vuote iniziali. */
function opensWithTitle(file: string): boolean {
    return /^# \S/.test(readFileSync(file, 'utf-8').trimStart());
}

/** Link `policy:<slot>` con uno slot che non esiste (errore di battitura: il link non si risolverebbe mai). */
function badLegalLinks(file: string, label: string, errors: string[]): void {
    const testo = readFileSync(file, 'utf-8');
    for (const [, , slot] of testo.matchAll(LEGAL_LINK)) {
        if (!(STANDARD_SLOTS as readonly string[]).includes(slot)) {
            errors.push(`${label}: link policy:${slot} non valido (slot: ${STANDARD_SLOTS.join(', ')})`);
        }
    }
    // Un bersaglio `policy:` che `LEGAL_LINK` non riconosce (`policy:cookie-policy`, `policy: cookie`, `POLICY:cookie`, un titolo dopo
    // lo slot) resterebbe nel testo come un link verso un indirizzo che il browser non sa aprire.
    const riconosciuti = new Set([...testo.matchAll(LEGAL_LINK)].map(m => m.index));
    for (const m of testo.matchAll(/\[[^\]]*\]\(\s*policy:[^)]*\)/gi)) {
        if (!riconosciuti.has(m.index)) {
            errors.push(`${label}: link ${m[0]} scritto male: la forma è [testo](policy:<slot>), senza spazi né altro (slot: ${STANDARD_SLOTS.join(', ')})`);
        }
    }
}

/** Verifica i testi delle pagine legali gestite dall'Engine, sulle lingue del sito. Pagina composta coi testi del progetto
 *  (Privacy, Termini, Note legali): `assets/legal/<pagina>/<parte>/<lingua>.md` con soli nomi previsti dalla ricetta (`intro`,
 *  `outro` facoltativo, le parti delle funzioni), `intro` presente e aperta da `# `, ogni parte attiva presente, ogni cartella
 *  completa in tutte le lingue (una lingua o una parte nuova si notano subito). Cookie Policy e pagina sull'accessibilità le scrive
 *  l'Engine: nessun file atteso, e una cartella `cookie/` o `accessibility/` rimasta da prima è del progetto, non la guarda. Pagina con `markdown` (sostitutivo o `extra`): `assets/legal/<markdown>.<lingua>.md`
 *  in ogni lingua, aperto da `# `. Nomi e unicità dei `markdown` li controlla `resolveLegalPages`. Il resto di
 *  `assets/legal/` (altri Markdown, allegati, cartelle del progetto) non lo guarda: il progetto ci tiene ciò che vuole. */
export function checkLegalFolders(
    legalDir: string,
    pages: readonly LegalPageSpec[],
    languages: readonly string[],
    active: Record<LegalPartial, boolean>,
): string[] {
    const errors: string[] = [];
    for (const page of pages) {
        if (page.markdown != null) {
            for (const lang of languages) {
                const name = `${page.markdown}.${lang}.md`;
                const file = join(legalDir, name);
                if (!existsSync(file)) errors.push(`${name}: manca`);
                else if (!opensWithTitle(file)) errors.push(`${name}: deve aprire con il titolo della pagina (\`# Titolo\`)`);
                if (existsSync(file)) badLegalLinks(file, name, errors);
            }
            continue;
        }

        if (page.folder == null) continue;
        const slug = page.folder;
        const dir = join(legalDir, slug);
        const partials = page.recipe.partials ?? [];
        const units = scanPage(dir, slug, ['intro', ...(page.recipe.outro ? ['outro'] : []), ...partials], errors);

        if (!units.has('intro')) errors.push(`${slug}/intro/: manca`);
        for (const partial of partials) {
            if (active[partial] && !units.has(partial)) errors.push(`${slug}/${partial}/: manca, e la funzione è attiva`);
        }
        // Ogni cartella presente ha un file per ogni lingua del sito.
        for (const [unit, langs] of units) {
            for (const lang of languages) {
                if (!langs.has(lang)) errors.push(`${slug}/${unit}/${lang}.md: manca`);
                else badLegalLinks(join(dir, unit, `${lang}.md`), `${slug}/${unit}/${lang}.md`, errors);
            }
        }
        for (const lang of languages) {
            const intro = join(dir, 'intro', `${lang}.md`);
            if (existsSync(intro) && !opensWithTitle(intro)) {
                errors.push(`${slug}/intro/${lang}.md: deve aprire con il titolo della pagina (\`# Titolo\`)`);
            }
        }
    }
    return errors;
}

/** Per ogni pagina legale composta coi testi del progetto, le parti presenti (`intro`, `outro`, `<parte>`): il resolver carica
 *  solo queste, così un testo facoltativo assente non diventa mai una richiesta a vuoto (404 nel browser,
 *  richiesta del server a sé stesso in SSR). Da chiamare dopo `checkLegalFolders`, che garantisce ogni
 *  lingua del sito in ogni cartella presente. */
export function listLegalFiles(legalDir: string, pages: readonly LegalPageSpec[]): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const page of pages) {
        if (page.markdown != null || page.folder == null) continue;
        const units = scanPage(join(legalDir, page.folder), page.folder, ['intro', ...(page.recipe.outro ? ['outro'] : []), ...(page.recipe.partials ?? [])], []);
        out[page.folder] = [...units.keys()].sort();
    }
    return out;
}

