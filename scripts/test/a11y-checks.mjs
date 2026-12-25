#!/usr/bin/env node
'use strict';

// Controlli che Pa11y non fa, in tema chiaro e scuro: axe WCAG A/AA, focus da tastiera ≥ 3:1, dialoghi (nome, X, Escape, focus di ritorno),
// prima a banner dei cookie chiuso, poi a banner aperto (axe e focus anche sul banner); poi, a 320×256 e 320×200 in tema chiaro, a
// banner aperto e chiuso, con le <details> aperte: nessuno scorrimento orizzontale né testo tagliato da un contenitore, focus mai
// coperto, bersagli non sovrapposti nel banner dei cookie e nei dialoghi, e nessun testo attivabile tagliato con la spaziatura del
// testo di WCAG 1.4.12.
// Il giro a banner aperto è atteso se /health dice che il sito mostra il banner (`consentBanner`): lì un banner che non compare è un
// errore, non un giro saltato.
// Uso: node a11y-checks.mjs BASE_URL [PATH ...]   (senza PATH: pagine da /health)
// Exit code: 0 ok · 1 violazioni, banner atteso assente o /health senza `consentBanner` · 2 dipendenze o pagine non disponibili (saltato)

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = join(SCRIPT_DIR, '..', '..', 'frontend');
const requireFromFrontend = createRequire(join(FRONTEND_DIR, 'package.json'));

const tty = process.stdout.isTTY;
const paint = (code, s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const log = {
    info: (m) => console.log(`  ${paint('1', '[info]')} ${m}`),
    ok: (m) => console.log(`  ${paint('32', 'OK')} ${m}`),
    warn: (m) => console.log(`  ${paint('33', 'WARN')} ${m}`),
    fail: (m) => console.log(`  ${paint('31', 'ERR')} ${m}`),
};

const FOCUS_MIN_RATIO = 3;          // WCAG 1.4.11
const TAP_MIN_PX = 24;              // WCAG 2.5.8 (AA): sotto è un errore
const TAP_ENGINE_PX = 44;           // il minimo che l'Engine dà ai suoi controlli: sotto è un avviso
const MAX_TABS = Number(process.env.A11Y_MAX_TABS) || 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadFrontendModule(pkg) {
    try {
        const mod = await import(pathToFileURL(requireFromFrontend.resolve(pkg)).href);
        return mod.default ?? mod;
    } catch {
        return null;
    }
}

function discoverPaths(baseUrl) {
    const r = spawnSync(process.execPath, [join(SCRIPT_DIR, 'discover-audit-paths.cjs'), baseUrl, '2'], { encoding: 'utf8' });
    return r.status === 0 ? r.stdout.split('\n').filter(Boolean) : null;
}

// ─── Nel browser ─────────────────────────────────────────────────────────────

/** Il contrasto fra il colore dell'indicatore di focus dell'elemento attivo e lo sfondo dietro di lui, o `null` se non c'è un elemento. */
function measureFocus() {
    const parse = (c) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c) || /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(c);
        if (!m) return null;
        const srgb = c.startsWith('color(');
        return { rgb: [m[1], m[2], m[3]].map((v) => (srgb ? Math.round(+v * 255) : +v)), a: m[4] === undefined ? 1 : +m[4] };
    };
    const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const bgAt = (el) => { while (el) { const c = parse(getComputedStyle(el).backgroundColor); if (c && c.a > 0.5) return c.rgb; el = el.parentElement; } return [255, 255, 255]; };
    const blend = (c, bg) => c.rgb.map((v, i) => Math.round(v * c.a + bg[i] * (1 - c.a)));

    const a = document.activeElement;
    if (!a || a === document.body) return null;
    const cs = getComputedStyle(a);
    const around = bgAt(a.parentElement || a);
    const candidates = [];
    let twoTone = 0;
    const outline = parse(cs.outlineColor);
    if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 && outline) candidates.push(blend(outline, around));
    // Un'ombra di almeno 2px sull'elemento o, per i campi avvolti (un editor), su un suo antenato vicino.
    for (let el = a, depth = 0; el && depth < 3; el = el.parentElement, depth++) {
        const rings = [...getComputedStyle(el).boxShadow.matchAll(/(rgba?\([^)]*\)|color\([^)]*\))\s+\S+\s+\S+\s+\S+\s+([\d.-]+)px/g)]
            .map((s) => ({ c: parse(s[1]), spread: parseFloat(s[2]) })).filter((r) => r.c && r.spread >= 2);
        if (rings[0]) candidates.push(blend(rings[0].c, around));
        // Anello a due toni (WCAG C40), per i controlli sopra una foto: fra due toni a contrasto R, su qualunque fondo uno dei due ha almeno √R.
        const [inner, outer] = rings;
        if (outer && inner.c.a === 1 && outer.c.a === 1 && outer.spread - inner.spread >= 2) twoTone = Math.max(twoTone, Math.sqrt(ratio(inner.c.rgb, outer.c.rgb)));
        // Il riquadro che avvolge il campo (un editor) e al focus cambia il bordo: conta il suo bordo contro il fondo dietro di lui.
        const wrap = getComputedStyle(el);
        if (el !== a && el.matches(':focus-within') && parseFloat(wrap.borderTopWidth) >= 1) {
            const bc = parse(wrap.borderTopColor);
            if (bc) candidates.push(blend(bc, bgAt(el.parentElement || el)));
        }
    }
    // Un campo di testo ha già il suo bordo: vale se contrasta.
    if (a.matches('input, textarea, select')) {
        const bc = parse(cs.borderColor);
        if (bc && parseFloat(cs.borderTopWidth) >= 1) candidates.push(blend(bc, around));
    }
    const best = Math.max(twoTone, ...candidates.map((c) => ratio(c, around)));   // (il bordo di un riquadro è già fuso col suo fondo)
    const label = `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''} "${(a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 24)}"`;
    return { label, best, type: a.getAttribute('type') };
}

/** Il dialogo aperto: un popup SweetAlert (sta sopra una modale), Bootstrap `.modal.show` o un altro `role=dialog`. Non i toast, che sono avvisi. */
const DIALOG = ['.swal2-popup[aria-modal="true"]', '.modal.show', '[role="dialog"][aria-modal="true"]'];

/** Nome, comando di chiusura e misure del dialogo aperto. SweetAlert si chiude coi suoi pulsanti e di serie non ha la X: vale il pulsante che lo chiude. */
function inspectDialog(selectors) {
    const dlg = selectors.map((q) => document.querySelector(q)).find(Boolean);
    if (!dlg) return null;
    if (dlg.matches('.swal2-popup')) {
        const title = document.getElementById(dlg.getAttribute('aria-labelledby') || '')?.textContent?.trim() || dlg.getAttribute('aria-label') || '';
        const buttons = [...dlg.querySelectorAll('button')].filter((b) => b.getClientRects().length);
        const smallest = Math.min(...buttons.map((b) => { const q = b.getBoundingClientRect(); return Math.round(Math.min(q.width, q.height)); }));
        const unnamed = buttons.some((b) => !(b.getAttribute('aria-label') || b.textContent || '').trim());
        return { name: title, hasX: buttons.length > 0, xName: unnamed ? '' : 'ok', xSize: buttons.length ? smallest : 0 };
    }
    const nameOf = (el) => el.getAttribute('aria-label')
        || (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(' ')
        || '';
    const closers = [...dlg.querySelectorAll('button, [role="button"]')].filter((b) => /chiud|close|annulla|cancel/i.test(`${b.getAttribute('aria-label') || ''} ${b.className}`));
    const x = closers.find((b) => b.classList.contains('btn-close')) || closers.find((b) => /chiud|close/i.test(b.getAttribute('aria-label') || '')) || null;
    const r = x?.getBoundingClientRect();
    return { name: nameOf(dlg), hasX: !!x, xName: x ? (x.getAttribute('aria-label') || x.textContent || '').trim() : '', xSize: r ? Math.round(Math.min(r.width, r.height)) : 0 };
}

/** Regole di WCAG 1.4.12: chi legge le impone con un foglio suo, e nessun testo deve restare tagliato. */
const TEXT_SPACING_CSS = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }'
    + ' p { margin-bottom: 2em !important; }';

/** Testo tagliato a 320px (WCAG 1.4.10) da un contenitore che non scorre: un elemento con testo suo che esce dai bordi del più vicino
 *  antenato con `overflow: hidden`/`clip` (`.container-fluid` sotto md, una card `overflow-hidden`). Lo scorrimento orizzontale della
 *  pagina non lo vede, perché il contenitore lo nasconde. Un antenato che scorre (`auto`/`scroll`) ferma la ricerca: lì il testo si
 *  raggiunge scorrendo. Un elemento tutto fuori dal contenitore (una slide non corrente) non conta, né un testo nascosto apposta. */
function measureCutText() {
    const visibile = (el, s, r) => r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.clip === 'auto' && s.clipPath === 'none' && !el.closest('[aria-hidden="true"], [hidden]');
    const out = [];
    for (const el of document.body.querySelectorAll('*')) {
        const testo = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!testo) continue;
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        if (!visibile(el, s, r)) continue;
        for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
            const ps = getComputedStyle(p);
            if (/(auto|scroll)/.test(ps.overflowX + ps.overflowY)) break;
            const tagliaX = /(hidden|clip)/.test(ps.overflowX), tagliaY = /(hidden|clip)/.test(ps.overflowY);
            if (!tagliaX && !tagliaY) continue;
            const pr = p.getBoundingClientRect();
            if (pr.width <= 1 || pr.height <= 1) break;   // un riquadro da 1px è testo per i soli lettori di schermo (il MathML di KaTeX)
            const dentro = r.right > pr.left && r.left < pr.right && r.bottom > pr.top && r.top < pr.bottom;
            const esceX = tagliaX && (r.right > pr.right + 1 || r.left < pr.left - 1);
            const esceY = tagliaY && (r.bottom > pr.bottom + 1 || r.top < pr.top - 1);
            if (dentro && (esceX || esceY)) out.push(`${el.tagName.toLowerCase()}${el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''} "${el.textContent.trim().slice(0, 24)}"`);
            break;
        }
    }
    return [...new Set(out)];
}

/** Lo scorrimento orizzontale a 320px (WCAG 1.4.10): `null` se non c'è, altrimenti la larghezza e gli elementi che sporgono. */
function measureReflow() {
    const vw = document.documentElement.clientWidth;
    const sw = document.documentElement.scrollWidth;
    if (sw <= vw + 1) return null;
    // Chi sporge, saltando ciò che sta in un contenitore che scorre o taglia da sé (una tabella in .table-responsive è ammessa).
    const dentroScorrevole = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true; } return false; };
    const sporgono = [...document.body.querySelectorAll('*')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && !dentroScorrevole(el); })
        .filter((el, _, all) => !all.some((o) => o !== el && o.contains(el)))   // il più esterno di ogni ramo
        .slice(0, 3)
        .map((el) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''}`);
    return { vw, sw, sporgono };
}

/** L'elemento col focus è coperto da qualcos'altro (WCAG 2.4.11)? Si guarda il punto al centro della sua parte visibile:
 *  deve essere lui o un suo discendente. `null` = niente da misurare (nessun focus, o fuori dallo schermo). */
function measureObscured() {
    let a = document.activeElement;
    if (!a || a === document.body) return null;
    // Un campo nascosto per disegno (il radio di un `.btn-check`) si vede attraverso la sua etichetta: si guarda quella.
    const cs = getComputedStyle(a);
    let r = a.getBoundingClientRect();
    if ((r.width <= 1 || r.height <= 1 || cs.pointerEvents === 'none') && a.labels?.[0]) { a = a.labels[0]; r = a.getBoundingClientRect(); }
    const x0 = Math.max(r.left, 0), x1 = Math.min(r.right, innerWidth), y0 = Math.max(r.top, 0), y1 = Math.min(r.bottom, innerHeight);
    const label = `${a.tagName.toLowerCase()}${a.id ? '#' + a.id : ''} "${(a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 24)}"`;
    if (x1 - x0 < 1 || y1 - y0 < 1) return { label, coperto: null };
    const hit = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
    if (!hit || hit === a || a.contains(hit) || hit.contains(a)) return { label, coperto: null };
    return { label, coperto: `${hit.tagName.toLowerCase()}${hit.id ? '#' + hit.id : ''}${hit.classList.length ? '.' + [...hit.classList].slice(0, 2).join('.') : ''}` };
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Bersagli attivabili che si sovrappongono dentro il banner dei cookie e i dialoghi aperti: con le dita si preme quello sbagliato. */
function measureOverlaps(focusable) {
    const contenitori = [...document.querySelectorAll('.cookie-banner, .modal.show, [role="dialog"][aria-modal="true"]')];
    const visibile = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.clip === 'auto'; };
    // Solo la parte a schermo: ciò che un contenitore scorrevole nasconde (il corpo di una modale sotto il suo piè) non si può toccare.
    const riquadro = (el) => {
        const r = el.getBoundingClientRect(), v = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const s = getComputedStyle(p), pr = p.getBoundingClientRect();
            if (s.overflowX !== 'visible') { v.left = Math.max(v.left, pr.left); v.right = Math.min(v.right, pr.right); }
            if (s.overflowY !== 'visible') { v.top = Math.max(v.top, pr.top); v.bottom = Math.min(v.bottom, pr.bottom); }
        }
        return v;
    };
    const nome = (el) => `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}"`;
    const out = [];
    for (const c of contenitori) {
        if (!visibile(c)) continue;
        const els = [...c.querySelectorAll(focusable)].filter(visibile);
        for (let i = 0; i < els.length; i++) {
            for (let j = i + 1; j < els.length; j++) {
                if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
                const a = riquadro(els[i]), b = riquadro(els[j]);
                const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (w > 1 && h > 1) out.push(`${nome(els[i])} / ${nome(els[j])}`);
            }
        }
    }
    return out;
}

/** Testo di un elemento attivabile tagliato (WCAG 1.4.12, con TEXT_SPACING_CSS applicato): da sé o da un antenato vicino che nasconde ciò che esce. */
function measureClipped(focusable) {
    const taglia = (s) => /(hidden|clip)/.test(s.overflowX) || /(hidden|clip)/.test(s.overflowY);
    const out = [];
    for (const el of document.querySelectorAll(focusable)) {
        if (el.matches('input, textarea, select')) continue;          // il loro testo scorre dentro il campo
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1 || s.visibility === 'hidden' || s.clip !== 'auto' || s.clipPath !== 'none') continue;   // nascosti o `.visually-hidden`
        if (!(el.textContent || '').trim()) continue;
        let tagliato = (taglia(s) || s.textOverflow === 'ellipsis') && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
        for (let p = el.parentElement, d = 0; !tagliato && p && d < 4; p = p.parentElement, d++) {
            const ps = getComputedStyle(p);
            if (/(auto|scroll)/.test(ps.overflowX + ps.overflowY)) break;  // un contenitore che scorre non taglia
            if (!taglia(ps) || ps.clip !== 'auto') continue;
            const pr = p.getBoundingClientRect();
            tagliato = r.right > pr.right + 1 || r.bottom > pr.bottom + 1 || r.left < pr.left - 1 || r.top < pr.top - 1;
        }
        if (tagliato) out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} "${el.textContent.trim().slice(0, 24)}"`);
    }
    return out;
}

/** Chiude il banner dei cookie, se c'è, con «Rifiuta». */
const closeBanner = () => { [...document.querySelectorAll('button')].find((b) => /rifiuta|reject/i.test(b.textContent || ''))?.click(); };
/** Il banner dei cookie è aperto (la barra, non il pannello della Cookie Policy). */
const bannerOpen = () => !!document.querySelector('app-cookie-banner .cookie-banner:not(.cookie-banner--panel)');
/** La Cookie Policy ha il pannello delle preferenze in pagina, e lì la barra non compare apposta. */
const consentPanel = () => !!document.querySelector('app-cookie-banner .cookie-banner--panel');
/** Apre ogni `<details>` della pagina e del banner: il contenuto nascosto si misura solo aperto. */
const openDetails = () => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); };

// ─── Giro principale ─────────────────────────────────────────────────────────

async function main() {
    const [baseUrlArg, ...pathArgs] = process.argv.slice(2);
    if (!baseUrlArg) { console.error('Uso: a11y-checks.mjs BASE_URL [PATH ...]'); process.exit(2); }
    const baseUrl = baseUrlArg.replace(/\/+$/, '');

    const puppeteer = await loadFrontendModule('puppeteer');
    let axeSource;
    try { axeSource = readFileSync(requireFromFrontend.resolve('axe-core/axe.min.js'), 'utf8'); } catch { axeSource = null; }
    if (!puppeteer || !axeSource) { log.warn('puppeteer o axe-core non trovati in frontend/node_modules (npm ci non eseguito?) — controllo saltato'); process.exit(2); }

    const paths = pathArgs.length ? pathArgs : discoverPaths(baseUrl);
    if (!paths?.length) { log.warn('Nessun path da controllare (server non raggiungibile?) — controllo saltato'); process.exit(2); }

    // Se il sito mostra il banner dei cookie lo dice il server (/health, dalla configurazione compilata). Senza quella risposta non si sa
    // se un banner assente è giusto: il controllo non può dire «a posto».
    let bannerAtteso;
    try {
        const r = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(30_000) });
        bannerAtteso = r.ok ? (await r.json()).consentBanner : undefined;
    } catch { bannerAtteso = undefined; }
    if (typeof bannerAtteso !== 'boolean') { log.fail('/health non dice se il sito mostra il banner dei cookie (consentBanner): server non raggiungibile o risposta non valida'); process.exit(1); }

    const browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });

    let failures = 0;
    const fail = (m) => { failures++; log.fail(m); };
    console.log('');
    console.log(paint('1', '══ Accessibilità: temi, focus da tastiera e dialoghi ══'));
    log.info(`${paths.length} pagine, tema chiaro e scuro; banner dei cookie ${bannerAtteso ? 'atteso' : 'non previsto dalla configurazione'}`);

    try {
        // A banner chiuso, ogni pagina; a banner aperto, la prima (il banner è lo stesso ovunque): axe e focus anche su di lui.
        const runs = [];
        for (const scheme of ['light', 'dark']) {
            for (const raw of paths) runs.push({ scheme, raw, banner: false });
            runs.push({ scheme, raw: paths[0], banner: true });
        }
        for (const { scheme, raw, banner } of runs) {
            const path = '/' + raw.replace(/^\/+/, '');
            const context = await browser.createBrowserContext();
            const page = await context.newPage();
            try {
                await page.setViewport({ width: 1280, height: 900 });
                await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
                await page.setBypassCSP(true);
                const response = await page.goto(baseUrl + path, { waitUntil: 'load', timeout: 30000 });
                // Una pagina che non c'è non ha niente da controllare e passerebbe «a posto» con zero elementi: è un errore, non un successo.
                if (!response || response.status() >= 400) { fail(`${scheme.padEnd(5)} ${path}: HTTP ${response?.status() ?? 'nessuna risposta'}`); continue; }
                await page.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => {});
                await page.waitForFunction(() => document.getAnimations().length === 0, { timeout: 5000, polling: 100 }).catch(() => {});
                // Il banner dei cookie, se c'è, si chiude nel giro della pagina; nel giro del banner resta aperto, con le tendine aperte.
                if (banner) {
                    const aperto = await page.evaluate(bannerOpen);
                    const atteso = bannerAtteso && !await page.evaluate(consentPanel);
                    if (aperto !== atteso) { fail(`${scheme.padEnd(5)} ${path}: banner dei cookie ${aperto ? 'presente, ma la configurazione non lo prevede' : 'assente, ma la configurazione lo prevede (non compare, o il suo selettore è cambiato)'}`); continue; }
                    if (!aperto) { log.info(`${scheme.padEnd(5)} ${path}: qui il banner dei cookie non è previsto, niente giro a banner aperto`); continue; }
                    await page.evaluate(openDetails);
                } else {
                    await page.evaluate(closeBanner);
                }
                await sleep(400);
                const tag = `${scheme.padEnd(5)} ${path}${banner ? ' (banner aperto)' : ''}`;

                // 1. axe
                await page.evaluate(axeSource);
                const axeResult = await page.evaluate(() => globalThis.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] }));
                if (axeResult.violations.length) {
                    fail(`axe ${tag}: ${axeResult.violations.map((v) => `${v.id} (${v.nodes.length})`).join(', ')}`);
                    for (const v of axeResult.violations.slice(0, 3)) log.info(`   ${v.id}: ${v.nodes[0].target.join(' ')} — ${v.help}`);
                } else log.ok(`axe ${tag}`);

                // 2. focus
                const seen = new Set(); const low = [];
                await page.evaluate(() => { (document.activeElement)?.blur?.(); window.scrollTo(0, 0); });
                for (let i = 0; i < MAX_TABS; i++) {
                    await page.keyboard.press('Tab');
                    const m = await page.evaluate(measureFocus);
                    if (!m) break;
                    if (seen.has(m.label)) continue;
                    seen.add(m.label);
                    if (m.type === 'range') continue;      // il cursore è disegnato dal browser: non misurabile da qui
                    if (m.best < FOCUS_MIN_RATIO) low.push(`${m.label} ${m.best.toFixed(2)}:1`);
                }
                if (low.length) { fail(`focus ${tag}: ${low.length} elementi sotto ${FOCUS_MIN_RATIO}:1 — ${low.slice(0, 4).join('; ')}`); }
                else log.ok(`focus ${tag}: ${seen.size} elementi, indicatore ≥ ${FOCUS_MIN_RATIO}:1`);

                // 3. dialoghi, nei due temi e a banner chiuso: axe sulla pagina non li vede, finché sono chiusi non ci sono
                if (!banner) {
                    const triggers = await page.$$('[aria-haspopup="dialog"]');
                    for (let t = 0; t < Math.min(triggers.length, 12); t++) {
                        const trigger = (await page.$$('[aria-haspopup="dialog"]'))[t];
                        if (!trigger || !(await trigger.isIntersectingViewport().catch(() => false)) && !(await trigger.boundingBox())) continue;
                        const triggerLabel = await trigger.evaluate((el) => (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24));
                        await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }));
                        await trigger.click().catch(() => {});
                        await sleep(900);
                        const d = await page.evaluate(inspectDialog, DIALOG);
                        const dtag = `dialogo ${scheme} "${triggerLabel}" ${path}`;
                        if (!d) { log.warn(`${dtag}: non si è aperto`); continue; }
                        const problems = [];
                        if (!d.name) problems.push('senza nome accessibile');
                        if (!d.hasX) problems.push('senza un comando di chiusura');
                        else {
                            if (!d.xName) problems.push('comando di chiusura senza nome');
                            if (d.xSize < TAP_MIN_PX) problems.push(`comando di chiusura di ${d.xSize}px (minimo ${TAP_MIN_PX}px)`);
                            else if (d.xSize < TAP_ENGINE_PX) log.warn(`${dtag}: comando di chiusura di ${d.xSize}px (l'Engine dà ${TAP_ENGINE_PX}px ai suoi controlli)`);
                        }
                        await page.evaluate(axeSource);
                        const dax = await page.evaluate((sel) => globalThis.axe.run(sel.map((q) => document.querySelector(q)).find(Boolean), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] }), DIALOG);
                        if (dax.violations.length) problems.push(`axe: ${dax.violations.map((v) => v.id).join(', ')}`);
                        // Il focus nel dialogo: ogni comando ha un indicatore visibile, e Tab non finisce sulla pagina dietro. Sul `body` sì: è il
                        // giro dalla barra del browser, e il Tab dopo rientra.
                        const inDialog = new Set(); const weak = [];
                        for (let i = 0; i < 12; i++) {
                            if (i) await page.keyboard.press('Tab');
                            await sleep(200);   // i pulsanti di Bootstrap cambiano ombra con una transizione
                            const where = await page.evaluate((sel) => {
                                const a = document.activeElement;
                                if (!a || a === document.body) return 'body';
                                return sel.map((q) => document.querySelector(q)).find(Boolean)?.contains(a) ? 'dentro' : 'fuori';
                            }, DIALOG);
                            if (where === 'fuori' || (where === 'body' && !i)) { problems.push(i ? 'il focus esce dal dialogo' : 'il focus non entra nel dialogo'); break; }
                            const m = i ? await page.evaluate(measureFocus) : null;   // all'apertura col mouse l'indicatore può non esserci
                            if (!m) continue;
                            if (inDialog.has(m.label)) break;
                            inDialog.add(m.label);
                            if (m.best < FOCUS_MIN_RATIO) weak.push(`${m.label} ${m.best.toFixed(2)}:1`);
                        }
                        if (weak.length) problems.push(`focus sotto ${FOCUS_MIN_RATIO}:1: ${weak.join('; ')}`);
                        if (await page.evaluate(() => document.activeElement === document.body)) await page.keyboard.press('Tab');
                        await page.keyboard.press('Escape');
                        await sleep(800);
                        const closed = await page.evaluate((sel) => !sel.some((q) => document.querySelector(q)), DIALOG);
                        if (!closed) problems.push('non si chiude con Escape');
                        else {
                            const back = await trigger.evaluate((el) => el === document.activeElement).catch(() => false);
                            if (!back) problems.push('il focus non torna al pulsante che l\'ha aperto');
                        }
                        if (problems.length) fail(`${dtag}: ${problems.join('; ')}`); else log.ok(dtag);
                    }
                }
            } finally {
                await context.close();
            }
        }

        // 4. 320×256 e 320×200 (zoom 400% di un 1280×800) (WCAG 1.4.10, 2.4.11, 2.5.8) e spaziatura del testo (1.4.12): in tema chiaro,
        //    per ogni pagina a banner dei cookie aperto e chiuso, in un contesto nuovo (il giro sopra ha già risposto al banner), con le
        //    <details> aperte. Dialoghi e spaziatura alla larghezza normale una volta per pagina (a 320×256, banner chiuso).
        log.info('320×256 e 320×200, banner aperto e chiuso: scorrimento orizzontale e testo tagliato, focus coperto, bersagli sovrapposti; spaziatura del testo (1.4.12)');
        const SMALL = [{ width: 320, height: 256 }, { width: 320, height: 200 }];
        for (const raw of paths) {
            for (const vp of SMALL) {
                for (const banner of [true, false]) {
                    const path = '/' + raw.replace(/^\/+/, '');
                    const tag = `${vp.width}×${vp.height} ${path} ${banner ? 'banner aperto' : 'banner chiuso'}`;
                    const first = vp === SMALL[0] && !banner;
                    const context = await browser.createBrowserContext();
                    const page = await context.newPage();
                    try {
                        await page.setViewport(vp);
                        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
                        await page.setBypassCSP(true);
                        const response = await page.goto(baseUrl + path, { waitUntil: 'load', timeout: 30000 });
                        if (!response || response.status() >= 400) { fail(`${tag}: HTTP ${response?.status() ?? 'nessuna risposta'}`); continue; }
                        await page.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => {});
                        await page.waitForFunction(() => document.getAnimations().length === 0, { timeout: 5000, polling: 100 }).catch(() => {});
                        if (banner) {
                            const aperto = await page.evaluate(bannerOpen);
                            const atteso = bannerAtteso && !await page.evaluate(consentPanel);
                            if (aperto !== atteso) { fail(`${tag}: banner dei cookie ${aperto ? 'presente, ma la configurazione non lo prevede' : 'assente, ma la configurazione lo prevede'}`); continue; }
                            if (!aperto) { log.info(`${tag}: qui il banner dei cookie non è previsto, niente giro a banner aperto`); continue; }
                        }
                        if (!banner) await page.evaluate(closeBanner);
                        await page.evaluate(openDetails);
                        await sleep(600);
                        const problems = [];

                        const overlaps = await page.evaluate(measureOverlaps, FOCUSABLE);
                        if (overlaps.length) problems.push(`bersagli sovrapposti: ${overlaps.slice(0, 3).join('; ')}`);

                        const reflow = await page.evaluate(measureReflow);
                        if (reflow) problems.push(`scorrimento orizzontale (${reflow.sw}px su ${reflow.vw}px): ${reflow.sporgono.join(', ') || 'origine non trovata'}`);
                        const cut = await page.evaluate(measureCutText);
                        if (cut.length) problems.push(`testo tagliato da un contenitore: ${cut.slice(0, 3).join('; ')}`);

                        const seen = new Set(); const coperti = [];
                        await page.evaluate(() => { (document.activeElement)?.blur?.(); window.scrollTo(0, 0); });
                        for (let i = 0; i < Math.min(MAX_TABS, 80); i++) {
                            await page.keyboard.press('Tab');
                            const m = await page.evaluate(measureObscured);
                            if (!m) break;
                            if (seen.has(m.label)) continue;
                            seen.add(m.label);
                            if (m.coperto) coperti.push(`${m.label} sotto ${m.coperto}`);
                        }
                        if (coperti.length) problems.push(`focus coperto: ${coperti.slice(0, 3).join('; ')}`);

                        // Il primo dialogo della pagina, aperto a 320px: i suoi bersagli non si sovrappongono.
                        const trigger = first ? await page.$('[aria-haspopup="dialog"]') : null;
                        if (trigger && await trigger.boundingBox()) {
                            await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }));
                            await trigger.click().catch(() => {});
                            await sleep(900);
                            const dlgOverlaps = await page.evaluate(measureOverlaps, FOCUSABLE);
                            if (dlgOverlaps.length) problems.push(`bersagli sovrapposti nel dialogo: ${dlgOverlaps.slice(0, 3).join('; ')}`);
                            await page.keyboard.press('Escape');
                            await sleep(600);
                        }

                        // 1.4.12: con il foglio di chi legge, a questa misura e (una volta per pagina) alla larghezza normale.
                        await page.addStyleTag({ content: TEXT_SPACING_CSS });
                        await sleep(300);
                        let clipped = await page.evaluate(measureClipped, FOCUSABLE);
                        const cutSpaced = await page.evaluate(measureCutText);
                        if (first) {
                            await page.setViewport({ width: 1280, height: 900 });
                            await sleep(300);
                            clipped = [...clipped, ...await page.evaluate(measureClipped, FOCUSABLE)];
                        }
                        clipped = [...new Set(clipped)];
                        if (clipped.length) problems.push(`testo tagliato con la spaziatura di 1.4.12: ${clipped.slice(0, 3).join('; ')}`);
                        const cutOnlySpaced = cutSpaced.filter((c) => !cut.includes(c));
                        if (cutOnlySpaced.length) problems.push(`testo tagliato da un contenitore con la spaziatura di 1.4.12: ${cutOnlySpaced.slice(0, 3).join('; ')}`);

                        if (problems.length) fail(`${tag}: ${problems.join(' · ')}`);
                        else log.ok(`${tag}: niente scorrimento orizzontale né testo tagliato, ${seen.size} elementi col focus visibile, nessun bersaglio sovrapposto`);
                    } finally {
                        await context.close();
                    }
                }
            }
        }
    } finally {
        await browser.close();
    }

    console.log('');
    if (failures) { log.fail(`${failures} controlli falliti`); process.exit(1); }
    log.ok('Accessibilità: temi, focus, dialoghi, banner dei cookie, 320px e spaziatura del testo a posto');
}

main().catch((err) => { log.fail(err.stack || String(err)); process.exit(1); });
