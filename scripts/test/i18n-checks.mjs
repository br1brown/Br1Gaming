// Controllo i18n, tutto qui: le lingue di global-settings.json, i file dei cataloghi, le chiavi
// allineate fra le lingue, e le chiavi scritte nel codice che i cataloghi non hanno.
//
// Le chiavi usate si cercano dove si vedono: `'chiave' | translate` nei template (file .html e
// `template:` inline) e `translate.translate('chiave')` / `.instant('chiave')` nel TypeScript. Una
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
    for (const re of f.endsWith('.html') ? [PIPE] : [PIPE, CALL]) {
        for (const m of s.matchAll(re)) {
            if (note.has(m[1])) continue;
            const r = relative(appDir, f);
            assenti.set(m[1], [...new Set([...(assenti.get(m[1]) ?? []), r])]);
        }
    }
}
for (const [k, files] of assenti) {
    errore(`chiave usata ma assente da basic/addon.${langs[0]}.json: ${k} (${files.join(', ')})`);
}

process.exit(problemi > 0 ? 1 : 0);
