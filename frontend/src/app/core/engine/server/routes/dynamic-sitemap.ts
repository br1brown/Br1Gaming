import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { environment } from '../../../../../environments/environment';
import { serverEnv } from '../server-env';
import { buildSitemapSet, SITEMAP_LIMITS, type SitemapSet } from '../../services/sitemap-xml';
import { createRevalidatingCache } from '../revalidating-cache';
import { allSitemapEntries, dynamicEntries, publicBaseUrl, sitemapCacheOptions } from '../dynamic-entries';
import { llmsTxt } from './llms-txt';
import { CacheControl } from '../http-cache';
import { sendProblem } from '../problem';

/** Endpoint `/sitemap.xml`: combina le entry statiche (`ContestoSito`) con l'espansione delle
 *  pagine `dynamicParams` (`dynamic-entries.ts`). Cache in-process invalidata da
 *  `POST /internal/revalidate-sitemap` (sotto); il TTL è solo un fallback. */

// Oltre questo numero di URL per file `/sitemap.xml` diventa un indice di sotto-sitemap (`/sitemap-N.xml`). Di serie il limite del
// protocollo (50.000); un valore più basso (`SITEMAP_MAX_URLS`) dà file più piccoli da generare e da leggere.
const configuredMaxUrls = serverEnv.cache.sitemapMaxUrls;
const MAX_URLS = configuredMaxUrls !== null && configuredMaxUrls <= SITEMAP_LIMITS.maxUrls ? configuredMaxUrls : SITEMAP_LIMITS.maxUrls;

async function computeSitemapSet(): Promise<SitemapSet> {
    return buildSitemapSet(await allSitemapEntries(), {
        baseUrl: publicBaseUrl(),
        defaultLang: environment.defaultLang,
        availableLangs: environment.availableLanguages,
    }, { ...SITEMAP_LIMITS, maxUrls: MAX_URLS });
}

/** Le sitemap di adesso (indice e parti, generate in una volta): con il backend giù ma una cache scaduta ancora in
 *  memoria, meglio quella di un 500. */
const sitemapSet = createRevalidatingCache(computeSitemapSet, { ...sitemapCacheOptions, staleOnError: true, label: 'dynamic-sitemap' });

export async function dynamicSitemapHandler(_req: Request, res: Response): Promise<void> {
    // `no-cache` (non `no-store`): permette la cache a browser/CDN ma sempre con revalidazione.
    // Express genera già un ETag debole su `res.send()` di una stringa, quindi è "gratis".
    res.set('Cache-Control', CacheControl.revalidate);
    try {
        res.type('application/xml').send((await sitemapSet.get()).root);
    } catch {
        sendProblem(res, 500, 'Errore nella generazione della sitemap.', { noStore: true });
    }
}

/** `/sitemap-:n.xml`: la n-esima sotto-sitemap, quando `/sitemap.xml` è un indice (oltre `MAX_URLS`). Senza indice, o con un numero che
 *  non c'è (zero, troppo grande, non intero), 404: nessun file è mai mostrato al posto di un altro. */
export async function dynamicSitemapPartHandler(req: Request, res: Response): Promise<void> {
    res.set('Cache-Control', CacheControl.revalidate);
    const n = Number(req.params['0']);
    try {
        const { parts } = await sitemapSet.get();
        if (!Number.isInteger(n) || n < 1 || n > parts.length) {
            sendProblem(res, 404, 'Sitemap non trovata.');
            return;
        }
        res.type('application/xml').send(parts[n - 1]);
    } catch {
        sendProblem(res, 500, 'Errore nella generazione della sitemap.', { noStore: true });
    }
}

/**
 * `POST /internal/revalidate-sitemap`: azzera le cache in-process (sitemap, llms.txt e catalogo dinamico), così la
 * richiesta successiva ricalcola invece di aspettare il TTL. Chiamato dal backend via `SitemapNotifier`, autenticato con
 * la stessa `x-api-key` (direzione opposta a `backendFetch`).
 */
export function revalidateSitemapHandler(req: Request, res: Response): void {
    if (!isValidApiKey(req.get('x-api-key'))) {
        sendProblem(res, 401, 'x-api-key mancante o non valida.');
        return;
    }
    // Le generazioni in corso restano a chi le aspetta già, ma non entrano più in cache: la richiesta
    // successiva ne avvia una nuova.
    dynamicEntries.invalidate();
    sitemapSet.invalidate();
    llmsTxt.invalidate();
    res.status(204).end();
}

/** `/internal/dynamic-audit-paths`: path pubblici (lingua default) delle pagine `dynamicParams`,
 *  raggruppati per `pageType` — consumato da scripts/test/discover-audit-paths.cjs per campionare
 *  N istanze PER COMPONENTE negli audit live (Pa11y/Lighthouse), non un campione unico mescolato
 *  tra template con popolazioni di entità diverse. Nessuna autenticazione: stessi dati pubblici
 *  di /sitemap.xml, solo raggruppati invece che appiattiti in <loc>. */
export async function dynamicAuditPathsHandler(_req: Request, res: Response): Promise<void> {
    res.set('Cache-Control', CacheControl.revalidate);
    try {
        const entries = await dynamicEntries.get();
        const groups: Record<string, string[]> = {};
        for (const entry of entries) {
            if (entry.lang !== environment.defaultLang) continue;
            (groups[entry.pageType] ??= []).push(entry.path);
        }
        res.json(groups);
    } catch (err) {
        console.error('[dynamic-sitemap] dynamic-audit-paths generazione fallita:', err);
        sendProblem(res, 500, 'Errore nel recupero dei path dinamici per audit.', { noStore: true });
    }
}

/** Confronto a tempo costante, stesso principio del check `x-api-key` lato backend
 *  (`CryptographicOperations.FixedTimeEquals`, vedi ApiKeyAuthentication.cs) — un `===` normale
 *  qui aprirebbe lo stesso timing side-channel che quel codice evita esplicitamente. */
function isValidApiKey(candidate: string | undefined): boolean {
    if (!candidate) return false;
    const expected = Buffer.from(serverEnv.backend.apiKey);
    const actual = Buffer.from(candidate);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
}
