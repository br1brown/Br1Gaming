import { ContestoSito } from '../../../site';
import { serverEnv } from './server-env';
import { backendFetch } from './backend-fetch';
import { createRevalidatingCache } from './revalidating-cache';
import { flattenDynamicParams, applyPathParams, type SitemapEntry, type DynamicParamsContext } from '../siteBuilder';

/** Le pagine del sito come le elencano sitemap, llms.txt e gli audit: le entry statiche (`ContestoSito`) e l'espansione
 *  delle pagine `dynamicParams` (catalogo da API, non enumerabile a build time). */

/** Indirizzo segnaposto quando FRONTEND_BASE_URL non è configurato: i file escono comunque, con un avviso nel log. */
const PLACEHOLDER_BASE_URL = 'https://example.com';

let placeholderWarned = false;

/** L'URL del sito per gli indirizzi assoluti di sitemap e llms.txt; senza FRONTEND_BASE_URL un segnaposto, con un avviso
 *  nel log (una volta per processo). */
export function publicBaseUrl(): string {
    if (serverEnv.site.baseUrl) return serverEnv.site.baseUrl;
    if (!placeholderWarned) {
        placeholderWarned = true;
        console.warn(`[dynamic-sitemap] FRONTEND_BASE_URL non configurato — sitemap e llms.txt generati con l'indirizzo segnaposto ${PLACEHOLDER_BASE_URL}.`);
    }
    return PLACEHOLDER_BASE_URL;
}

/** Implementazione di `DynamicParamsContext.fetchBackendJson`. */
async function fetchBackendJson<T>(path: string): Promise<T> {
    const response = await backendFetch(path);
    if (!response.ok) {
        throw new Error(`[dynamic-sitemap] fetchBackendJson("${path}") → HTTP ${response.status}`);
    }
    return response.json() as Promise<T>;
}

/** Implementazione di `DynamicParamsContext.fetchBackendPages`: vedi la doc del tipo. Arriva ai progetti tramite `ctx`. */
async function fetchBackendPages<T>(path: string, options?: { pageSize?: number; maxPages?: number }): Promise<T[]> {
    const pageSize = Number.isInteger(options?.pageSize) && options!.pageSize! >= 1 ? options!.pageSize! : 5000;
    const maxPages = Number.isInteger(options?.maxPages) && options!.maxPages! >= 1 ? options!.maxPages! : 1000;
    const items: T[] = [];
    for (let page = 1; page <= maxPages; page++) {
        const separator = path.includes('?') ? '&' : '?';
        const body = await fetchBackendJson<T[] | { items?: T[] }>(`${path}${separator}page=${page}&pageSize=${pageSize}`);
        const batch = Array.isArray(body) ? body : body?.items;
        if (!Array.isArray(batch)) throw new Error(`[dynamic-sitemap] fetchBackendPages("${path}") pagina ${page}: attesi un array o { items: [] }.`);
        items.push(...batch);
        if (batch.length < pageSize) return items;
    }
    throw new Error(`[dynamic-sitemap] fetchBackendPages("${path}") oltre ${maxPages} pagine: il backend ignora forse page/pageSize.`);
}

/** Espande ogni pagina con `dynamicParams` in `SitemapEntry[]` concrete. Chiamata una volta per
 *  pagina, non per lingua (il catalogo di slug è dato di dominio, indipendente dalla lingua). */
async function computeDynamicEntries(): Promise<SitemapEntry[]> {
    const dynamicPages = ContestoSito.getDynamicPages();
    if (dynamicPages.length === 0) return [];

    const ctx: DynamicParamsContext = { fetchBackendJson, fetchBackendPages };

    // Parallelizza le richieste `dynamicParams` verso il backend. Niente try/catch per pagina
    // di proposito: una sitemap monca de-indicizzerebbe URL su Google in silenzio, meglio far
    // fallire tutto e lasciare che il chiamante serva una cache vecchia o un 500.
    const nestedResults = await Promise.all(dynamicPages.map(async (page) => {
        const tree = await page.dynamicParams(ctx);
        const entries: SitemapEntry[] = [];
        for (const [lang, template] of Object.entries(page.pathByLang)) {
            for (const { params, lastModified, languages } of flattenDynamicParams(template, tree)) {
                // Un contenuto che dichiara le sue lingue (`SlugNode.languages`) entra solo con quelle.
                if (Array.isArray(languages) && !languages.includes(lang)) continue;
                entries.push({
                    path: applyPathParams(template, params, `dynamicSitemap("${String(page.pageType)}")`),
                    description: page.description,
                    lang,
                    pageType: page.pageType,
                    // Stessi `params` in ogni variante-lingua della stessa entità: identifica il
                    // gruppo hreflang (SitemapEntry.groupKey), evitando che entità diverse con lo
                    // stesso pageType finiscano mescolate.
                    groupKey: JSON.stringify(params),
                    // Niente fallback silenzioso sulla data del sito: senza data dal nodo, omesso.
                    lastmod: lastModified ?? null,
                });
            }
        }
        return entries;
    }));

    return nestedResults.flat();
}

/** Opzioni comuni alle cache di sitemap, llms.txt e catalogo dinamico: stessa durata (alta, 7 giorni di serie:
 *  l'aggiornamento vero è la notifica del backend su `/internal/revalidate-sitemap`) e stesso interruttore
 *  (`configSEO.dynamicSitemapCache`). */
export const sitemapCacheOptions = {
    ttlMs: serverEnv.cache.sitemapTtlMs,
    enabled: (): boolean => ContestoSito.config.configSEO.dynamicSitemapCache,
};

/** Le entry dinamiche, condivise da sitemap, llms.txt e `/internal/dynamic-audit-paths`: un backend con un catalogo
 *  `dynamicParams` costoso viene interrogato una volta per TTL, non una per endpoint. Nessun ripiego su un valore scaduto:
 *  lo decide chi le usa. */
export const dynamicEntries = createRevalidatingCache(computeDynamicEntries, { ...sitemapCacheOptions, label: 'dynamic-sitemap' });

/** Tutte le entry (statiche e dinamiche). */
export async function allSitemapEntries(): Promise<SitemapEntry[]> {
    return [...ContestoSito.getSitemapEntries(), ...await dynamicEntries.get()];
}
