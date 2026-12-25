import { isDevMode } from '@angular/core';
import type { PageType } from '../../site';

/** I parametri delle rotte dinamiche (`articoli/:slug`): l'albero che `dynamicParams` restituisce per la sitemap e la sostituzione
 *  dei `:segmenti` coi valori. Senza Angular oltre a `isDevMode`: lo usano il builder, i link e gli script di build. */

/** Verifica se il path contiene segmenti parametrici `:param`. */
export function hasUnresolvedPathParam(path: string): boolean {
    return path.split('/').some(segment => segment.startsWith(':'));
}

/** Nodo dell'albero di parametri dinamici per rotte parametriche. */
export interface SlugNode {
    /** Valore concreto del segmento di rotta. */
    slug: string;
    /** Nodi per i parametri successivi della rotta. */
    children?: SlugNode[];
    /** Data di ultima modifica (YYYY-MM-DD) per la sitemap. */
    lastModified?: string;
    /** Le lingue in cui questo contenuto esiste (`['it']` per un articolo non tradotto): in sitemap entra solo con quelle.
     *  Assente = tutte le lingue del sito. Vale sul nodo dell'ultimo parametro; lo stesso elenco va in `info.languages` del
     *  `contentLoader`, per gli `hreflang` della pagina. */
    languages?: readonly string[];
}

/** Contesto passato a `LeafPageInput.dynamicParams`. */
export interface DynamicParamsContext {
    fetchBackendJson: <T>(path: string) => Promise<T>;
    /** Chiama `path` con `?page=N&pageSize=M` (N da 1) finché una pagina è più corta di `pageSize` e rende tutti gli elementi; la risposta
     *  è un array o `{ items }`. Oltre `maxPages` (di serie 1000) lancia: il backend ignora forse `page`. */
    fetchBackendPages: <T>(path: string, options?: { pageSize?: number; maxPages?: number }) => Promise<T[]>;
}

/** Pagina con parametri dinamici per la sitemap. */
export interface DynamicPageEntry {
    pageType: PageType;
    description?: string;
    pathByLang: Record<string, string>;
    dynamicParams: (ctx: DynamicParamsContext) => Promise<SlugNode[]>;
}

/** Risultato di `flattenDynamicParams` per un percorso radice-foglia. */
export interface FlattenedDynamicParams {
    params: Record<string, string>;
    lastModified?: string;
    languages?: readonly string[];
}

const MAX_FLATTENED_ENTRIES = 50_000;

/** Espande l'albero di SlugNode in combinazioni concrete di parametri rotta. */
export function flattenDynamicParams(path: string, nodes: SlugNode[]): FlattenedDynamicParams[] {
    const paramNames = path.split('/').filter(segment => segment.startsWith(':')).map(segment => segment.slice(1));
    if (paramNames.length === 0) return [];

    const results: FlattenedDynamicParams[] = [];
    let truncated = false;
    const walk = (level: SlugNode[], depth: number, acc: Record<string, string>): void => {
        for (const node of level) {
            if (results.length >= MAX_FLATTENED_ENTRIES) { truncated = true; return; }
            const next = { ...acc, [paramNames[depth]]: node.slug };
            const isLastParam = depth === paramNames.length - 1;
            if (isLastParam) {
                if (node.children?.length && isDevMode()) {
                    console.warn(`[SiteBuilder] dynamicParams per "${path}": il nodo "${node.slug}" ha children oltre l'ultimo parametro della rotta (ne servono ${paramNames.length}) — ignorati.`);
                }
                results.push({ params: next, lastModified: node.lastModified, languages: node.languages });
            } else if (node.children?.length) {
                walk(node.children, depth + 1, next);
            } else if (isDevMode()) {
                console.warn(`[SiteBuilder] dynamicParams per "${path}": il nodo "${node.slug}" si ferma al livello ${depth + 1} ma la rotta ha ${paramNames.length} parametri — combinazione incompleta, scartata.`);
            }
        }
    };
    walk(nodes, 0, {});
    if (truncated) {
        console.warn(`[SiteBuilder] dynamicParams per "${path}": espansione troncata a ${MAX_FLATTENED_ENTRIES} combinazioni (limite di sicurezza) — il provider sta restituendo più elementi di quanti questa funzione ne accumuli.`);
    }
    return results;
}

/** Sostituisce nel path i segmenti `:param` coi valori di `params`. */
export function applyPathParams(path: string, params: Record<string, string> | undefined, devContext: string): string {
    if (!params) return path;
    return path
        .split('/')
        .map(segment => {
            if (!segment.startsWith(':')) return segment;
            const key = segment.slice(1);
            const value = params[key];
            if (value === undefined) {
                if (isDevMode()) {
                    console.warn(`[SiteBuilder] ${devContext}: manca il valore per il parametro ":${key}" nel path "${path}" — il link resta rotto.`);
                }
                return segment;
            }
            return encodeURIComponent(value);
        })
        .join('/');
}

/** Un path interno già composto, come comandi per il Router (`[routerLink]`, `router.navigate`). {@link applyPathParams} scrive i
 *  valori dei parametri percent-encoded, come vanno in un indirizzo (sitemap, hreflang, canonical); il Router però codifica da sé
 *  ogni segmento, e una stringa già codificata uscirebbe codificata due volte (`caffè latte` → `caff%25C3%25A8%2520latte`, un 404).
 *  Qui ogni segmento torna in chiaro e viaggia come comando a sé, così anche un valore con uno `/` resta un segmento solo.
 *  Un path che non parte da `/` (un URL esterno) resta com'è. */
export function toRouterCommands(path: string): string[] {
    if (!path.startsWith('/')) return [path];
    const segments = path.split('/').filter(Boolean).map(segment => {
        try { return decodeURIComponent(segment); } catch { return segment; }
    });
    return ['/', ...segments];
}
