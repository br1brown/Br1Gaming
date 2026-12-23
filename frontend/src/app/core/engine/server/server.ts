import express from 'express';
import compression from 'compression';
import { randomUUID } from 'node:crypto';
import { posix, relative, sep } from 'node:path';
import { ContestoSito } from '../../../site';
import { CONSENT_MAP } from '../../services/consent-registry';
import { activeEngineCookies } from '../legal/engine-cookies';
import { ConsentCategory, type ConsentEntry } from '../services/cookie/cookie-type';
import {
    AngularNodeAppEngine,
    createNodeRequestHandler,
    isMainModule,
} from '@angular/ssr/node';
import { serverEnv } from './server-env';
import { API_PREFIX, CdnCgi, HEALTH_PATH, InternalPaths } from '../asset-config';
import { browserDistFolder } from './server-paths';
import { getImageCacheStats } from './image-cache-metrics';
import { loadAssetMapping } from './asset-mapping';
import { isImmutableBuildAsset } from './asset-handler';
import { CacheControl } from './http-cache';
import { htmlSecurityHeaders, hstsFor } from './security-headers';
import { allowedHostCheck, canonicalRedirect, malformedRequestCheck } from './middleware/host';
import { apiProxyHandler } from './routes/api-proxy';
import { cdnAssetHandler } from './routes/cdn-asset';
import { ogPreviewHandler } from './routes/og-preview';
import { dynamicSitemapHandler, dynamicSitemapPartHandler, revalidateSitemapHandler, dynamicAuditPathsHandler } from './routes/dynamic-sitemap';
import { dynamicLlmsTxtHandler } from './routes/llms-txt';
import { legalFactsHandler } from './routes/legal-facts';
import { securityTxtHandler } from './routes/dynamic-security-txt';
import { systemFontHandler } from './routes/system-font';
import { ssrRenderHandler } from './routes/ssr-render';
import { runStartupChecks, warnConfigDrift } from './startup-checks';

/** Il cablaggio del server Node: middleware e rotte, nell'ordine in cui una richiesta li attraversa. Il lavoro sta nei
 *  moduli importati; i controlli d'avvio in startup-checks.ts. */

/** Alias sulla sezione server senza requireEnv, valutata al caricamento del modulo */
const { server: nodeCfg, site } = serverEnv;
// serverEnv.backend (BACKEND_ORIGIN, BACKEND_API_KEY) è acceduto lazily
// dentro i middleware delle rotte, mai al caricamento del modulo.

warnConfigDrift();

/** Path del font self-hosted — SOLO server-side (generato da `systemFontFaceUrl()` in font-system.ts dentro
 *  l'HTML/CSS renderizzato, mai costruito da JS client). */
const SYSTEM_FONT_PATH = `${CdnCgi.font}/:key/:index/:subset`;

/** Eseguito come modulo principale (`node server.mjs`, produzione) o importato dal dev server / dal build. */
const isMain = isMainModule(import.meta.url);

/** Formato consentito per X-Request-Id. */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

function resolveRequestId(incoming: string | string[] | undefined): string {
    const value = Array.isArray(incoming) ? incoming[0] : incoming;
    return value && REQUEST_ID_PATTERN.test(value) ? value : randomUUID();
}


/** Caricamento iniziale asincrono del mapping degli asset. */
loadAssetMapping().then((ok) => {
    if (!ok) {
        console.warn('[Server] assets/mapping.json non trovato all\'avvio (sarà ricaricato alla prima richiesta)');
    }
});

/** Inizializzazione applicazione Express */
const app = express();

/** Header proxy fidati per Angular SSR. */
const TRUSTED_PROXY_HEADERS = [
    'x-forwarded-for',
    'x-forwarded-host',
    'x-forwarded-port',
    'x-forwarded-proto',
    'x-forwarded-prefix',
    'x-forwarded-scheme',
] as const;

/** Motore Angular SSR ufficiale: gestisce il rendering delle pagine lato server */
const angularApp = new AngularNodeAppEngine({
    allowedHosts: nodeCfg.allowedHosts,
    trustProxyHeaders: TRUSTED_PROXY_HEADERS,
});

/** Nasconde l'uso di Express per rendere più difficile il fingerprinting del server */
app.disable('x-powered-by');

/** Riconoscimento IP e host reali dietro reverse proxy. */
app.set('trust proxy', nodeCfg.trustProxy);

/** Funzione compilata da Express per `trust proxy`: dice se un indirizzo è un proxy fidato. */
const isTrustedProxy = app.get('trust proxy fn') as (address: string | undefined, hop: number) => boolean;

/** Gli X-Forwarded-* valgono solo se li manda un proxy fidato: a chi raggiunge Node direttamente si tolgono,
 *  così AngularNodeAppEngine (che li legge da `trustProxyHeaders`) non prende da lui protocollo, host o porta. */
app.use((request, _response, next) => {
    if (!isTrustedProxy(request.socket.remoteAddress, 0)) {
        for (const header of TRUSTED_PROXY_HEADERS) delete request.headers[header];
    }
    next();
});

/** Correlazione delle richieste tramite X-Request-Id (riutilizzato o generato). */
app.use((request, response, next) => {
    const requestId = resolveRequestId(request.headers['x-request-id']);
    response.locals['requestId'] = requestId;
    response.setHeader('X-Request-Id', requestId);
    next();
});

/** Richieste malformate fuori subito: 400 o 405, mai un 500 (middleware/host.ts). */
app.use(malformedRequestCheck());

/** Compressione gzip per risposte testuali con esclusione di Server-Sent Events. */
app.use(compression({
    filter: (request, response) => {
        const contentType = response.getHeader('Content-Type');
        if (typeof contentType === 'string' && contentType.includes('text/event-stream')) return false;
        return compression.filter(request, response);
    },
}));

/** Il sito mostra il banner dei cookie: c'è almeno una voce attiva, dell'Engine o di CONSENT_MAP, in una categoria a consenso.
 *  Dipende solo dalla configurazione compilata. */
const consentBanner = (Object.values({ ...activeEngineCookies(ContestoSito.config, CONSENT_MAP), ...CONSENT_MAP }) as ConsentEntry[])
    .some(voce => voce.category !== ConsentCategory.Technical);

/** Rotta Health: stato del server, percorsi di audit, se il sito mostra il banner dei cookie (gli audit live lo aspettano o no da
 *  qui) e metriche cache immagini. */
app.get(HEALTH_PATH, (_request, response) => {
    response.json({
        status: 'ok',
        mode: 'ssr',
        auditPaths: ContestoSito.getAuditPaths(),
        consentBanner,
        imageCache: getImageCacheStats(),
    });
});

/** Rifiuta richieste pubbliche con host non autorizzato prima di raggiungere proxy o SSR */
app.use(allowedHostCheck());

/** Blocca l'indicizzazione per ambienti con SEO_NOINDEX: subito dopo il controllo dell'host, così l'header arriva su
 *  ogni risposta (redirect, proxy API, `/cdn-cgi/*`, sitemap, statici, SSR), non solo su quelle registrate dopo. */
if (site.noindex) {
    app.use((_req, res, next) => {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        next();
    });
    app.get('/robots.txt', (_req, res) => {
        res.type('text/plain').send('User-agent: *\nDisallow: /\n');
    });
}

/** Normalizzazione SEO: 301 su host alias→canonico e su slash finale (middleware/host.ts). */
app.use(canonicalRedirect());

/** Proxy manuale: /api/* → backend, stripping il prefisso /api */
app.use(API_PREFIX, apiProxyHandler);

/** Middleware Security: inietta gli header di protezione in ogni risposta (non API) */
app.use((request, response, next) => {
    for (const [name, value] of htmlSecurityHeaders) {
        response.setHeader(name, value);
    }
    const hsts = hstsFor(request.protocol, request.hostname ?? '');
    if (hsts) response.setHeader('Strict-Transport-Security', hsts);
    next();
});

/** Le anteprime social sono immagini generate e referenziate nei meta og:image, non pagine del
 *  sito. Escludi solo questo endpoint dall'indice: `/cdn-cgi/asset` serve immagini di contenuto,
 *  che possono invece essere indicizzate in Google Immagini. */
app.use(CdnCgi.preview, (_request, response, next) => {
    response.setHeader('X-Robots-Tag', 'noindex');
    next();
});

/** Endpoint CDN Asset: recupero e ottimizzazione delle immagini al volo */
app.get(CdnCgi.asset, cdnAssetHandler);

/** Endpoint Social Preview: genera al volo l'immagine Open Graph / Twitter Card */
app.get(CdnCgi.preview, ogPreviewHandler);

/** Endpoint font di sistema self-hosted: serve i file reali di SYSTEM_FONTS per il @font-face. */
app.get(SYSTEM_FONT_PATH, systemFontHandler);

/** Endpoint sitemap.xml generato a runtime. */
app.get('/sitemap.xml', dynamicSitemapHandler);
/** Sotto-sitemap, solo quando `/sitemap.xml` è un indice (oltre `SITEMAP_MAX_URLS` URL). */
app.get(/^\/sitemap-([1-9]\d*)\.xml$/, dynamicSitemapPartHandler);
app.get('/llms.txt', dynamicLlmsTxtHandler);

/** Invalidazione on-demand della cache sitemap da backend. */
app.post(InternalPaths.revalidateSitemap, revalidateSitemapHandler);

/** Path dinamici per audit live (Pa11y / Lighthouse). */
app.get(InternalPaths.dynamicAuditPaths, dynamicAuditPathsHandler);

/** Fatti per la Privacy Policy: scorta per il browser sulle pagine senza SSR (vedi routes/legal-facts.ts). */
app.get(InternalPaths.legalFacts, legalFactsHandler);

/** Sicurezza: nega l'accesso diretto alla cartella file per forzare l'uso della CDN via ID. Il confronto è sul
 *  percorso come lo risolve `express.static` (decodificato, `\` come separatore su Windows, normalizzato) e senza
 *  maiuscole, come il router e il file system di Windows: `/assets//files`, `/assets/%66iles` o `/Assets/Files`
 *  non lo aggirano. Un percorso non decodificabile è una richiesta malformata (400). */
const BLOCKED_STATIC_DIR = '/assets/files';
app.use((request, response, next) => {
    let decoded: string;
    try {
        decoded = decodeURIComponent(request.path);
    } catch {
        response.status(400).end();
        return;
    }
    const resolved = posix.normalize(decoded.replaceAll('\\', '/')).toLowerCase();
    if (resolved === BLOCKED_STATIC_DIR || resolved.startsWith(`${BLOCKED_STATIC_DIR}/`)) {
        // Senza corpo, come un file statico che non c'è: chi lo chiede non legge un ProblemDetails.
        response.status(404).end();
        return;
    }
    next();
});

/** security.txt (RFC 9116) generato a runtime. */
app.get('/.well-known/security.txt', securityTxtHandler);

/** Risponde con 404 per manifest.webmanifest se la modalità PWA è disabilitata. */
if (!ContestoSito.config.isWebApp) {
    // Senza corpo: lo chiede il browser per il <link rel="manifest">, non una persona.
    app.get('/manifest.webmanifest', (_req, res) => { res.status(404).end(); });
}

/** Serve tutti i restanti file statici (JS, CSS, Immagini del template) */
app.use(
    express.static(browserDistFolder, {
        index: false,
        redirect: false,
        setHeaders(response, filePath) {
            const fileName = filePath.split(/[\\/]/).pop() ?? '';
            /** Applica cache eterna agli asset con hash nel nome (gestiti da Angular), solo dove il builder li scrive */
            if (isImmutableBuildAsset(relative(browserDistFolder, filePath).split(sep).join('/'))) {
                response.setHeader('Cache-Control', CacheControl.immutable);
                return;
            }
            /** Forza i file del Service Worker a non essere mai cachati per permettere aggiornamenti app */
            if (fileName === 'ngsw-worker.js' || fileName === 'ngsw.json') {
                response.setHeader('Cache-Control', CacheControl.none);
                return;
            }
            /** Cache di un giorno per il file manifest della PWA */
            if (fileName === 'manifest.webmanifest') {
                response.setHeader('Cache-Control', CacheControl.publicFor(86400));
                return;
            }
            /** Tutto il resto (traduzioni, testi legali, icone standard) viene rivalidato a ogni richiesta */
            response.setHeader('Cache-Control', CacheControl.revalidate);
        }
    })
);

/** Catch-all: rendering delle pagine tramite Angular SSR. Fuori dal modulo principale (dev server) niente nonce. */
app.use(ssrRenderHandler(angularApp, !isMain));

/** Avvio del server se il file è eseguito come modulo principale (node server.mjs) */
if (isMain) {
    await runStartupChecks();

    const server = app.listen(nodeCfg.port, (error?: Error) => {
        // Express 5 passa qui l'errore di ascolto (porta occupata, permessi): senza server non c'è niente da servire.
        if (error) {
            console.error(`[frontend] Impossibile ascoltare sulla porta ${nodeCfg.port}:`, error);
            process.exit(1);
        }
        console.log(`[frontend] Node SSR server listening on http://localhost:${nodeCfg.port}`);
        console.log(`[frontend] Backend origin: ${serverEnv.backend.origin}`);
        console.log(`[frontend] Frontend base URL: ${site.baseUrl || '(not set)'}`);
        console.log(`[frontend] Allowed hosts: ${nodeCfg.allowedHosts.join(', ')}`);
    });

    /** Graceful shutdown su SIGTERM / SIGINT: niente connessioni nuove, chiuse subito quelle ferme; dopo 5s
     *  si chiudono anche quelle ancora aperte (stream SSE, che non finiscono da soli), a 10s l'uscita è forzata. */
    const shutdown = (signal: string): void => {
        console.log(`[frontend] ${signal} ricevuto: chiusura graceful in corso...`);
        server.close(() => {
            console.log('[frontend] Connessioni drenate, processo in uscita.');
            process.exit(0);
        });
        server.closeIdleConnections();
        setTimeout(() => server.closeAllConnections(), 5_000).unref();
        setTimeout(() => {
            console.warn('[frontend] Timeout shutdown: uscita forzata.');
            process.exit(1);
        }, 10_000).unref();
    };
    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
}

/** Esporta l'handler per l'integrazione nativa di Angular SSR (usato da main.server.ts) */
export const reqHandler = createNodeRequestHandler(app);
