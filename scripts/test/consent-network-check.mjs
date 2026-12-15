#!/usr/bin/env node
'use strict';

// Prima visita senza consenso: un Chromium appena aperto non ha cookie, quindi non ha dato nessun consenso. Apre le pagine degli audit
// (lingua di default da /health e /internal/dynamic-audit-paths, poi le loro versioni nelle altre lingue dagli hreflang), ciascuna in un
// contesto nuovo, senza cliccare niente, e registra ogni richiesta di rete: della pagina, dei suoi iframe e dei worker. Fallisce se una
// richiesta va a un host che il sito tiene dietro il consenso:
//  - gli host delle voci di CONSENT_MAP con una categoria a consenso, letti dal server in prova su /internal/legal-facts (i servizi di
//    terze parti con `base: 'consenso'`): sono quelli che la Privacy Policy del sito dichiara, e gli stessi che la sua CSP ammette;
//  - gli host dei provider di embed dell'Engine (EMBED_PROVIDERS) con una categoria non tecnica: il loro frame parte solo dopo il
//    consenso. Un host che il registro dichiara con una voce Technical (`legittimo-interesse`) ne esce: è il titolare a dire che lo
//    contatta senza consenso.
// Ogni altro host (anche se ammesso dalla CSP) e la stessa origine del sito non contano: il controllo non dice che tutto ciò che la CSP
// ammette venga chiamato, dice che ciò che è dichiarato a consenso non parte prima del consenso.
// LIMITE: vede solo il caricamento delle pagine, non le interazioni (un clic su «Carica», un menu aperto, un modulo inviato).
// Uso: tsx consent-network-check.mjs BASE_URL [PATH ...]   (tsx: legge i provider di embed dal sorgente TypeScript dell'Engine)
// Exit code: 0 ok · 1 richieste a host a consenso, pagine che non rispondono o fatti del server senza l'elenco dei servizi · 2 dipendenze o server non disponibili (saltato)

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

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

const LIMITE = 'vede solo il caricamento delle pagine, senza interazioni: ciò che parte da un clic (un «Carica», un menu, un invio) resta fuori';
/** Dopo `networkidle0`, quanto si aspetta ancora: le richieste rimandate (idle callback, timer brevi) partono qui. */
const SETTLE_MS = Number(process.env.CONSENT_NET_SETTLE_MS) || 2000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadFrontendModule(pkg) {
    try {
        const mod = await import(pathToFileURL(requireFromFrontend.resolve(pkg)).href);
        return mod.default ?? mod;
    } catch {
        return null;
    }
}

/** I provider di embed dell'Engine, dal sorgente: serve tsx (lo script .sh lo usa). `null` se non si caricano. */
async function loadEmbedProviders() {
    try {
        const engine = join(FRONTEND_DIR, 'src', 'app', 'core', 'engine');
        const { EMBED_PROVIDERS } = await import(pathToFileURL(join(engine, 'components', 'embed', 'embed.ts')).href);
        const { ConsentCategory } = await import(pathToFileURL(join(engine, 'services', 'cookie', 'cookie-type.ts')).href);
        return { providers: Object.values(EMBED_PROVIDERS), ConsentCategory };
    } catch (e) {
        log.warn(`provider di embed non caricati (${e.message.split('\n')[0]})`);
        return null;
    }
}

async function getJson(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
    return r.json();
}

/** Pagine degli audit: quelle di discover-audit-paths (statiche + un campione delle dinamiche); senza backend, le sole statiche di /health. */
async function discoverPaths(baseUrl) {
    const r = spawnSync(process.execPath, [join(SCRIPT_DIR, 'discover-audit-paths.cjs'), baseUrl, '2'], { encoding: 'utf8' });
    if (r.status === 0) return r.stdout.split('\n').filter(Boolean);
    try {
        const health = await getJson(`${baseUrl}/health`);
        if (Array.isArray(health.auditPaths)) {
            log.warn('pagine dinamiche non disponibili (backend spento?): solo le pagine statiche di /health');
            return health.auditPaths;
        }
    } catch { /* sotto */ }
    return null;
}

/** I servizi di terze parti dei fatti dell'installazione, o `null` se la risposta non ha la forma attesa: un elenco (anche vuoto) di
 *  `{ host, base }` con `base` fra le due note. Una risposta d'altra forma darebbe zero regole, e il controllo passerebbe senza aver
 *  guardato niente. */
function serviziDichiarati(facts) {
    const servizi = facts?.terzi?.servizi;
    if (!Array.isArray(servizi)) return null;
    const validi = servizi.every((s) => typeof s?.host === 'string' && s.host.trim() !== '' && (s.base === 'consenso' || s.base === 'legittimo-interesse'));
    return validi ? servizi : null;
}

/** Le regole: per ogni host a consenso, da dove viene. Un host `*.esempio.it` vale per i sottodomini (come nella CSP), non per `esempio.it`. */
function buildRules(servizi, embed) {
    const rules = new Map();
    const interesse = new Set();
    for (const s of servizi) {
        const h = s.host.toLowerCase();
        if (s.base === 'consenso') rules.set(h, `CONSENT_MAP, ${s.fornitore}, a consenso`);
        else interesse.add(h);
    }
    for (const p of embed?.providers ?? []) {
        if (p.category === embed.ConsentCategory.Technical) continue;
        for (const host of p.hosts) {
            const h = host.toLowerCase();
            if (interesse.has(h) || rules.has(h)) continue;
            rules.set(h, `embed ${p.key}, categoria ${embed.ConsentCategory[p.category]}`);
        }
    }
    return rules;
}

function matchRule(rules, hostname) {
    const h = hostname.toLowerCase();
    if (rules.has(h)) return { host: h, fonte: rules.get(h) };
    for (const [host, fonte] of rules) {
        if (host.startsWith('*.') && h.endsWith(host.slice(1))) return { host, fonte };
    }
    return null;
}

/** Gli hreflang della pagina, come percorsi: l'href può portare l'origine pubblica del sito (FRONTEND_BASE_URL), non quella in prova. */
function alternatePaths() {
    return [...document.querySelectorAll('link[rel="alternate"][hreflang]')]
        .filter((l) => l.getAttribute('hreflang') !== 'x-default')
        .map((l) => { try { const u = new URL(l.href, location.href); return u.pathname + u.search; } catch { return null; } })
        .filter(Boolean);
}

async function main() {
    const [baseUrlArg, ...pathArgs] = process.argv.slice(2);
    if (!baseUrlArg) { console.error('Uso: consent-network-check.mjs BASE_URL [PATH ...]'); process.exit(2); }
    const baseUrl = baseUrlArg.replace(/\/+$/, '');
    const origin = new URL(baseUrl).origin;

    const puppeteer = await loadFrontendModule('puppeteer');
    if (!puppeteer) { log.warn('puppeteer non trovato in frontend/node_modules (npm ci non eseguito?) — controllo saltato'); process.exit(2); }
    const embed = await loadEmbedProviders();
    if (!embed) { log.warn('serve tsx per leggere i provider di embed (lancia consent-network-check.sh) — controllo saltato'); process.exit(2); }

    let facts;
    try { facts = await getJson(`${baseUrl}/internal/legal-facts`); } catch (e) {
        log.warn(`fatti dell'installazione non disponibili (${e.message}) — controllo saltato`); process.exit(2);
    }
    const servizi = serviziDichiarati(facts);
    if (!servizi) {
        log.fail(`${baseUrl}/internal/legal-facts non ha l'elenco dei servizi di terze parti nella forma attesa (terzi.servizi: [{ host, base }]): senza, non c'è niente da controllare`);
        process.exit(1);
    }
    const rules = buildRules(servizi, embed);

    const start = pathArgs.length ? pathArgs : await discoverPaths(baseUrl);
    if (!start?.length) { log.warn('Nessun path da controllare (server non raggiungibile?) — controllo saltato'); process.exit(2); }

    console.log('');
    console.log(paint('1', '══ Prima visita senza consenso: nessuna richiesta a host dichiarati a consenso ══'));
    log.info(`host a consenso: ${[...rules].map(([h, f]) => `${h} (${f})`).join('; ') || 'nessuno'}`);
    log.info(`limite: ${LIMITE}`);

    const browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });

    let failures = 0;
    const fail = (m) => { failures++; log.fail(m); };
    const queue = start.map((p) => '/' + p.replace(/^\/+/, ''));
    const seen = new Set(queue);
    let visited = 0;

    try {
        while (queue.length) {
            const path = queue.shift();
            visited++;
            // Un contesto nuovo per pagina: nessun cookie, nessuno storage, nessun service worker di una visita precedente.
            const context = await browser.createBrowserContext();
            const hits = new Map();   // host → { fonte, urls }
            const record = (url, via) => {
                let u;
                try { u = new URL(url); } catch { return; }
                if (!/^(https?|wss?):$/.test(u.protocol) || u.origin === origin) return;
                const m = matchRule(rules, u.hostname);
                if (!m) return;
                const hit = hits.get(u.hostname) ?? hits.set(u.hostname, { fonte: m.fonte, urls: new Set() }).get(u.hostname);
                hit.urls.add(`${url.slice(0, 120)}${via ? ` [${via}]` : ''}`);
            };
            // I worker (service worker, shared worker) non passano dagli eventi della pagina: la loro rete si legge dal protocollo.
            context.on('targetcreated', async (target) => {
                if (!['service_worker', 'shared_worker', 'worker'].includes(target.type())) return;
                try {
                    const cdp = await target.createCDPSession();
                    cdp.on('Network.requestWillBeSent', (e) => record(e.request.url, target.type()));
                    await cdp.send('Network.enable');
                } catch { /* il worker è già finito */ }
            });
            const page = await context.newPage();
            // Le richieste della pagina e dei suoi frame, anche quelli fuori processo (iframe di un'altra origine).
            page.on('request', (req) => record(req.url(), req.frame() && req.frame() !== page.mainFrame() ? 'iframe' : ''));
            try {
                await page.setViewport({ width: 1280, height: 900 });
                const response = await page.goto(baseUrl + path, { waitUntil: 'load', timeout: 30000 });
                // Una pagina che non c'è passerebbe «a posto» senza richieste: è un errore, non un successo.
                if (!response || response.status() >= 400) { fail(`${path}: HTTP ${response?.status() ?? 'nessuna risposta'}`); continue; }
                // Una connessione che resta aperta (uno stream) non deve fermare il giro: la rete ferma si aspetta al più 15 s.
                await page.waitForNetworkIdle({ idleTime: 500, timeout: 15000 }).catch(() => {});
                await sleep(SETTLE_MS);
                for (const alt of await page.evaluate(alternatePaths)) {
                    if (!seen.has(alt)) { seen.add(alt); queue.push(alt); }
                }
                if (hits.size) {
                    fail(`${path}: ${hits.size} host a consenso contattati prima del consenso`);
                    for (const [host, { fonte, urls }] of hits) {
                        log.info(`   ${host} (${fonte}): ${[...urls].slice(0, 3).join(', ')}${urls.size > 3 ? ` e altre ${urls.size - 3}` : ''}`);
                    }
                } else log.ok(path);
            } catch (e) {
                fail(`${path}: ${e.message.split('\n')[0]}`);
            } finally {
                await context.close().catch(() => {});
            }
        }
    } finally {
        await browser.close();
    }

    console.log('');
    if (failures) {
        log.fail(`${failures} pagine con richieste a host dichiarati a consenso, o che non rispondono, su ${visited} (${LIMITE})`);
        process.exit(1);
    }
    log.ok(`${visited} pagine, tutte le lingue: nessuna richiesta a host dichiarati a consenso prima del consenso (${LIMITE})`);
}

main().catch((e) => { console.error(e); process.exit(1); });
