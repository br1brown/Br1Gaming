// Controllo i18n, tutto qui: le lingue di global-settings.json, i file dei cataloghi, le chiavi
// allineate fra le lingue, le chiavi scritte nel codice che i cataloghi non hanno e (solo un avviso) le chiavi
// del progetto (addon.*.json) che nessun file nomina.
//
// Le chiavi usate si cercano dove si vedono: `'chiave' | translate` nei template (file .html e
// `template:` inline), `translate.translate('chiave')` / `.instant('chiave')` nel TypeScript, e nel DSL (campi `…Key`,
// titoli dei gruppi di menu, titolo e descrizione delle pagine). Una
// chiave composta a runtime non si vede e non si controlla. Commenti ed esempi di codice dentro
// stringhe con backtick che non sono un `template:` vengono saltati: non sono usi veri.
//
// Uso: node i18n-checks.mjs <global-settings.json> <dir assets/i18n> <dir src/app>
// Exit: 0 tutto a posto, 1 almeno un problema (una riga per problema su stderr).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const [settingsPath, i18nDir, appDir] = process.argv.slice(2);
const CATALOGS = ['basic', 'addon'];
let problemi = 0;
const errore = (riga) => { process.stderr.write(`    ${riga}\n`); problemi++; };

// ─── Lingue ──────────────────────────────────────────────────────────────────
// Stessa normalizzazione del runtime (normalizeLangTag): 'pt-BR' carica basic.pt.json.
const settings = JSON.parse(readFileSync(settingsPath, 'utf8'));
const norm = (t) => { try { return typeof t === 'string' && t.trim() ? new Intl.Locale(t.trim()).language : null; } catch { return null; } };
const def = norm(settings.Localization?.DefaultLanguage) || 'it';
const dichiarate = settings.Localization?.SupportedLanguages;
const langs = [...new Set((Array.isArray(dichiarate) && dichiarate.length > 0 ? dichiarate : [def]).map(norm).filter(Boolean))];
if (langs.length === 0) langs.push(def);
console.log(`  [info] Lingue da global-settings.json: ${langs.join(' ')}`);

// ─── File dei cataloghi e chiavi allineate fra le lingue ─────────────────────
/** catalogo → lingua → chiavi; una lingua senza file non c'è (ed è già un errore). */
const chiavi = new Map();
for (const cat of CATALOGS) {
    const perLingua = new Map();
    for (const lang of langs) {
        const file = join(i18nDir, `${cat}.${lang}.json`);
        if (!existsSync(file)) { errore(`File mancante: ${cat}.${lang}.json`); continue; }
        perLingua.set(lang, new Set(Object.keys(JSON.parse(readFileSync(file, 'utf8')))));
    }
    chiavi.set(cat, perLingua);
    const unione = new Set([...perLingua.values()].flatMap(s => [...s]));
    for (const [lang, set] of perLingua) {
        for (const key of unione) {
            if (!set.has(key)) errore(`${cat}.${lang}.json — chiave mancante: ${key}`);
        }
    }
}

// ─── Chiavi scritte nel codice ───────────────────────────────────────────────
// Basta la prima lingua: l'allineamento qui sopra garantisce che le altre abbiano le stesse chiavi.
const note = new Set(CATALOGS.flatMap(cat => [...(chiavi.get(cat).get(langs[0]) ?? [])]));

const walk = (d) => readdirSync(d, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);

const KEY = String.raw`['"]([A-Za-z][A-Za-z0-9_.]*)['"]`;
const PIPE = new RegExp(KEY + String.raw`\s*\|\s*translate\b`, 'g');
const CALL = new RegExp(String.raw`\b(?:translate|instant)\(\s*` + KEY, 'g');
// Le chiavi del DSL, che nessuno passa a translate() a mano: le traduce l'Engine. Senza, il controllo direbbe OK e il sito
// mostrerebbe la chiave nuda in un menu, in un titolo o nella Cookie Policy. I campi `…Key` di un oggetto (CONSENT_MAP,
// `legal.extra`, azioni) o di un tag (`titleKey="…"`), il titolo di un gruppo di menu, e titolo e descrizione di una pagina
// nei file di area (`*.pages.ts`).
const CAMPI = String.raw`(?:titleKey|descriptionKey|descKey|labelKey|defaultLabelKey|durationKey)`;
const CAMPO = new RegExp(String.raw`\b` + CAMPI + String.raw`\s*[:=]\s*` + KEY, 'g');
const GRUPPO = new RegExp(String.raw`\.addGroup\(\s*` + KEY, 'g');
const PAGINA = new RegExp(String.raw`\b(?:title|description)\s*:\s*` + KEY, 'g');

/** Toglie i commenti e i backtick che non sono un `template:` (esempi di codice in stringa). */
function codice(ts) {
    let out = '', i = 0;
    while (i < ts.length) {
        const c = ts[i], n = ts[i + 1];
        if (c === '/' && n === '/') { while (i < ts.length && ts[i] !== '\n') i++; continue; }
        if (c === '/' && n === '*') { const e = ts.indexOf('*/', i + 2); i = e < 0 ? ts.length : e + 2; continue; }
        if (c === "'" || c === '"') {
            const s = i; i++;
            while (i < ts.length && ts[i] !== c && ts[i] !== '\n') i += ts[i] === '\\' ? 2 : 1;
            out += ts.slice(s, ++i); continue;
        }
        if (c === '`') {
            const s = i; i++;
            while (i < ts.length && ts[i] !== '`') i += ts[i] === '\\' ? 2 : 1;
            i++;
            if (/template\s*:\s*$/.test(out)) out += ts.slice(s, i);
            else out += '``';
            continue;
        }
        out += c; i++;
    }
    return out;
}

const assenti = new Map();
for (const f of walk(appDir)) {
    if (!/\.(html|ts)$/.test(f) || f.endsWith('.spec.ts')) continue;
    let s = readFileSync(f, 'utf8');
    s = f.endsWith('.html') ? s.replace(/<!--[\s\S]*?-->/g, '') : codice(s);
    const regole = f.endsWith('.html') ? [PIPE, CAMPO] : [PIPE, CALL, CAMPO, GRUPPO, ...(f.endsWith('.pages.ts') ? [PAGINA] : [])];
    for (const re of regole) {
        for (const m of s.matchAll(re)) {
            if (note.has(m[1])) continue;
            const r = relative(appDir, f);
            assenti.set(m[1], [...new Set([...(assenti.get(m[1]) ?? []), r])]);
        }
    }
}
// Un testo senza chiave è ammesso: translate() lo restituisce così com'è. Con una lingua sola è il modo normale di
// scrivere (il testo pronto a diventare una chiave quando arriva la seconda lingua), quindi solo un avviso; con più
// lingue chi legge nelle altre vedrebbe il testo della prima, e il controllo si ferma.
for (const [k, files] of assenti) {
    const riga = `chiave usata ma assente da basic/addon.${langs[0]}.json: ${k} (${files.join(', ')})`;
    if (langs.length > 1) errore(riga);
    else process.stdout.write(`    avviso (una lingua sola, il testo resta com'è): ${riga}\n`);
}

// ─── Chiavi del progetto che nessun file nomina ───────────────────────────────
// Solo un avviso, e solo per addon.*.json: una chiave di progetto inutilizzata non rompe niente, ma resta da tradurre
// in ogni lingua nuova e confonde chi cerca il testo giusto. basic.*.json è dell'Engine, una cassetta degli attrezzi
// per i figli: una chiave che il template non usa può servire a un progetto, e non si segnala. Conta come uso il nome
// intero in qualunque punto di un .ts/.html (anche una mappa `{ titleKey: 'x' }` o una costante), così l'avviso
// sbaglia al più per difetto; una chiave composta a runtime non si vede.
// Anche il backend: le notifiche realtime portano una `messageKey` che il browser traduce (es. BaseController.cs).
const backendDir = join(appDir, '..', '..', '..', 'backend');
const sorgenti = [
    ...walk(appDir).filter(f => /\.(html|ts)$/.test(f) && !f.endsWith('.spec.ts')),
    ...(existsSync(backendDir) ? walk(backendDir).filter(f => f.endsWith('.cs') && !/[\\/](bin|obj)[\\/]/.test(f)) : []),
].map(f => readFileSync(f, 'utf8')).join('\n');
const parole = new Set(sorgenti.match(/[A-Za-z][A-Za-z0-9_]*/g) ?? []);
const inutili = [...(chiavi.get('addon').get(langs[0]) ?? [])].filter(k => !parole.has(k));
if (inutili.length > 0) process.stdout.write(`    avviso: addon.${langs[0]}.json — chiavi che nessun file nomina: ${inutili.join(', ')}\n`);

process.exit(problemi > 0 ? 1 : 0);
