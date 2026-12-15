import { RenderMode, provideServerRendering, type ServerRoute, withRoutes } from '@angular/ssr';
import { FetchBackend, HTTP_TRANSFER_CACHE_ORIGIN_MAP, HttpBackend, HttpErrorResponse } from '@angular/common/http';
import { tap } from 'rxjs';
import { ApplicationConfig, CSP_NONCE, REQUEST, REQUEST_CONTEXT, TransferState, mergeApplicationConfig, inject, provideAppInitializer, DOCUMENT } from '@angular/core';

import { appConfig } from './app.config';
import { ContestoSito } from './site';
import type { SiteRenderMode } from './core/engine/siteBuilder';
import { tonoFisso } from './core/engine/design-system-presets';
import { SSR_BACKEND_ORIGIN, SSR_API_KEY } from './core/engine/services/base-api.service';
import { SSR_REQUEST_TIMEOUT } from './core/engine/interceptors/ssr-timeout.interceptor';
import { LEGAL_FILE_READER } from './core/engine/pages/content.resolver';
import { ogDesignHash } from './core/engine/server/og-design';
import { SSR_PREVIEW_ENCRYPT_FN, SSR_FRONTEND_ORIGIN } from './core/engine/services/page-meta.service';
import { paletteDi } from './core/engine/color-system';
import { serverEnv, getBr1Settings, computeLegalFacts } from './core/engine/server/server-env';
import { PreviewCrypto } from './core/engine/server/preview-crypto.server';
import type { SsrRequestContext } from './core/engine/server/request-context';
import { tryParseUrl } from './core/engine/utils/url-parse';
import { isPlainObject } from './core/engine/utils/object';
import { CATALOG_READER, type CatalogReader } from './core/engine/services/translate.service';
import { APP_CUSTOM, CUSTOM_STATE_KEY, type AppCustom } from './core/engine/app-custom';
import { LEGAL_FACTS, LEGAL_FACTS_STATE_KEY, type LegalFacts } from './core/engine/legal/hosting-info';
import { LEGAL_ARCHIVE } from './core/engine/legal/legal-archive';
import { legalArchiveReader } from './core/engine/server/legal-versions';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, sep } from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');
const legalDistFolder = join(browserDistFolder, 'assets', 'legal');
/** Testi legali su disco: vero nel build servito (produzione, `serve:ssr`), falso in `ng serve`. */
const legalOnDisk = existsSync(legalDistFolder);

/** Legge un testo legale dal build (`file` relativo ad `assets/legal`, es. `privacy/intro/it.md`): null se il file non c'è o se il percorso
 *  risolto uscirebbe dalla cartella legale. */
async function readLegalFile(file: string): Promise<string | null> {
    const path = resolve(legalDistFolder, file);
    if (!path.startsWith(legalDistFolder + sep)) return null;
    try {
        return await readFile(path, 'utf-8');
    } catch (err) {
        // ENOENT: testo facoltativo assente (outro), non un errore.
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
            console.warn(`[LEGAL_FILE_READER] Lettura fallita per assets/legal/${file}`, err);
        }
        return null;
    }
}

const i18nDistFolder = join(browserDistFolder, 'assets', 'i18n');
/** Cataloghi su disco: vero nel build servito, falso in `ng serve`. */
const i18nOnDisk = existsSync(i18nDistFolder);
/** I cataloghi fanno parte del build e non cambiano finché il processo vive: ognuno si legge una volta. */
const catalogs = new Map<string, Promise<Record<string, string> | null>>();

/** Legge un catalogo del build (`basic.en.json`): null se manca, non si legge o il percorso esce da `assets/i18n`. */
const readCatalog: CatalogReader = file => {
    let catalog = catalogs.get(file);
    if (!catalog) {
        const path = resolve(i18nDistFolder, file);
        catalog = !path.startsWith(i18nDistFolder + sep)
            ? Promise.resolve(null)
            : readFile(path, 'utf-8')
                .then(text => JSON.parse(text) as Record<string, string>)
                .catch((err: unknown) => {
                    console.warn(`[CATALOG_READER] Lettura fallita per assets/i18n/${file}`, err);
                    return null;
                });
        catalogs.set(file, catalog);
    }
    return catalog;
};

/** Funzione utility: pulisce i percorsi delle rotte per Angular (es: trasforma "/home" in "home") */
const toAngularServerPath = (path: string): string =>
    path === '/' ? '' : path.replace(/^\/+/, '');

/** Funzione di mappatura: trasforma la logica del tuo engine nel formato richiesto da Angular SSR */
function toServerRoute(path: string, renderMode: SiteRenderMode): ServerRoute {
    const normalizedPath = toAngularServerPath(path);
    return {
        path: normalizedPath,
        renderMode: renderMode === 'server' ? RenderMode.Server : RenderMode.Client
    };
}

/** Array delle rotte server: prende le impostazioni da ContestoSito e le converte per Angular */
const serverRoutes: ServerRoute[] = [
    /** Tutte le pagine dichiarate in `site.ts`, ciascuna col suo modo di rendering */
    ...ContestoSito.serverRenderEntries.map(({ path, renderMode }) =>
        toServerRoute(path, renderMode)
    ),
    /** Jolly: tutto ciò che non è elencato sopra lo disegna solo il browser (Client Side) */
    {
        path: '**',
        renderMode: RenderMode.Client
    }
];

/** Tetto alla risposta di una richiesta HttpClient fatta durante il render: oltre, la richiesta fallisce con
 *  status 0. È il valore di serie di Angular (1 MB), dichiarato qui per renderlo visibile; un contenuto più
 *  grande va paginato o servito a parte, non caricato intero nella pagina. */
const SSR_MAX_RESPONSE_BODY_BYTES = 1024 * 1024;
/** Codice dell'errore di Angular per una risposta oltre il tetto (NG02825): in produzione arriva senza testo. */
const BODY_TOO_LARGE_CODE = -2825;

/** Backend HttpClient del server. Alle richieste verso il backend aggiunge `x-forwarded-for` con l'IP del
 *  visitatore: il backend limita le richieste per IP, e senza l'header conterebbe ogni render come fatto dallo
 *  stesso client (il server Node). Un errore con status 0 (backend irraggiungibile, risposta oltre il tetto qui
 *  sopra) non arriva a nessun log: lo si scrive qui, con metodo e URL senza query, poi prosegue com'era. */
function serverFetchBackend(): HttpBackend {
    const fetchBackend = inject(FetchBackend);
    const clientIp = (inject(REQUEST_CONTEXT, { optional: true }) as SsrRequestContext | null)?.clientIp;
    const backendOrigin = tryParseUrl(inject(SSR_BACKEND_ORIGIN, { optional: true }) ?? '')?.origin;
    return {
        handle: (req) => {
            const toBackend = !!backendOrigin && tryParseUrl(req.url)?.origin === backendOrigin;
            const outgoing = clientIp && toBackend ? req.clone({ setHeaders: { 'x-forwarded-for': clientIp } }) : req;
            return fetchBackend.handle(outgoing).pipe(tap({
                error: (err: unknown) => {
                    if (err instanceof HttpErrorResponse && err.status === 0) {
                        const tooLarge = (err.error as { code?: unknown } | null)?.code === BODY_TOO_LARGE_CODE;
                        const cause = tooLarge ? `risposta oltre ${SSR_MAX_RESPONSE_BODY_BYTES} byte`
                            : err.error instanceof Error ? err.error.message : String(err.error ?? err.message);
                        console.error(`[SSR http] ${req.method} ${req.url.split('?')[0]}: status 0 (${cause})`);
                    }
                },
            }));
        },
    };
}

/** Configurazione specifica per il lato Server */
const serverConfig: ApplicationConfig = {
    providers: [provideServerRendering({ maxResponseBodySize: SSR_MAX_RESPONSE_BODY_BYTES }, withRoutes(serverRoutes)), {
            // Sostituisce il backend di serie (FetchBackend, lo stesso che avvolge) solo sul server.
            provide: HttpBackend,
            useFactory: serverFetchBackend,
        }, {
            provide: SSR_BACKEND_ORIGIN,
            useValue: serverEnv.backend.origin,
        }, {
            provide: SSR_API_KEY,
            useValue: serverEnv.backend.apiKey,
        }, {
            provide: SSR_REQUEST_TIMEOUT,
            useValue: serverEnv.server.proxyTimeout,
        }, {
            // Le risposte del backend entrano nella pagina con l'origine che vede il browser: lì la cache HTTP di Angular le
            // riconosce e il client non ripete le richieste già fatte dal server (identità, contenuti, menu).
            provide: HTTP_TRANSFER_CACHE_ORIGIN_MAP,
            useFactory: (): Record<string, string> => {
                const request = inject(REQUEST, { optional: true });
                const backend = tryParseUrl(serverEnv.backend.origin)?.origin;
                const pagina = request ? tryParseUrl(request.url)?.origin : undefined;
                return backend && pagina ? { [backend]: pagina } : {};
            },
        }, {
            provide: CSP_NONCE,
            useFactory: () => {
                const ctx = inject(REQUEST_CONTEXT, { optional: true }) as SsrRequestContext | null;
                return ctx?.nonce ?? null;
            },
        }, provideAppInitializer(() => {
            const doc = inject(DOCUMENT);
            // Il CSS del tema è compilato in build per [data-bs-theme]: qui basta l'attributo del tono
            // iniziale (forzato, o naturale del brand: prefers-color-scheme non arriva al server).
            // Nel browser theme-init.js lo corregge sulla preferenza OS prima del primo paint.
            const { aspetto } = ContestoSito.config;
            const palette = paletteDi(aspetto);
            const forza = tonoFisso(aspetto.tono.sito);
            const tone = forza ?? palette.naturalTone;
            doc.documentElement.setAttribute('data-bs-theme', tone);

            // <meta name="theme-color">: un solo meta senza media se il tono è forzato (coerente
            // col resto della pagina), altrimenti light + dark per la barra del browser / PWA.
            const themeColorEntries: readonly [string | null, string][] = forza
                ? [[null, forza === 'light' ? palette.colorBaseLt : palette.colorBaseDk]]
                : [
                    ['(prefers-color-scheme:light)', palette.colorBaseLt],
                    ['(prefers-color-scheme:dark)', palette.colorBaseDk],
                ];
            for (const [media, content] of themeColorEntries) {
                const meta = doc.createElement('meta');
                meta.setAttribute('name', 'theme-color');
                if (media) meta.setAttribute('media', media);
                meta.setAttribute('content', content);
                doc.head.appendChild(meta);
            }
        }), {
            provide: SSR_PREVIEW_ENCRYPT_FN,
            // `d`: l'impronta dell'aspetto delle og:image (design system, impaginazioni, icona, font): un cambio cambia l'URL.
            useFactory: () => (p: Record<string, string>) => PreviewCrypto.encrypt({ ...p, d: ogDesignHash(p['ru']) }),
        }, {
            provide: SSR_FRONTEND_ORIGIN,
            useValue: serverEnv.site.baseUrl,
        }, {
            provide: LEGAL_FILE_READER,
            // Cartella presente (build servito): il disco fa fede, un file assente è assente, niente HTTP.
            // Cartella assente (`ng serve`, nessun dist/browser): nessun lettore, il resolver usa l'HTTP.
            useValue: legalOnDisk ? readLegalFile : null,
        }, {
            provide: CATALOG_READER,
            useValue: i18nOnDisk ? readCatalog : null,
        }, {
            // `Custom` letta dal file lato server.
            provide: APP_CUSTOM,
            useFactory: (): AppCustom => {
                const raw = getBr1Settings()['Custom'];
                return isPlainObject(raw) ? raw as AppCustom : {};
            },
        },
        // Fatti per la Privacy Policy: stessa funzione di `/internal/legal-facts` (server.ts), il fallback che il
        // browser interroga quando una pagina senza SSR (`requiresAuth`) non gliel'ha già passata in TransferState.
        {
            provide: LEGAL_FACTS,
            useFactory: (): LegalFacts => computeLegalFacts(),
        },
        // Versioni precedenti delle pagine legali: l'archivio che il server scrive nella cartella dello stato, letto solo qui.
        { provide: LEGAL_ARCHIVE, useFactory: () => legalArchiveReader(serverEnv.site.policyTrackingDir) },
        // Serializza `Custom` e i fatti dell'installazione in TransferState per il browser. L'app-initializer
        // forza il set: il solo useFactory è lazy e senza un consumer non girerebbe.
        provideAppInitializer(() => {
            inject(TransferState).set(CUSTOM_STATE_KEY, inject(APP_CUSTOM));
            inject(TransferState).set(LEGAL_FACTS_STATE_KEY, inject(LEGAL_FACTS));
        })]
};

/** Esportazione finale: unisce la configurazione base dell'app con quella specifica del server */
export const config: ApplicationConfig =
    mergeApplicationConfig(appConfig, serverConfig);
