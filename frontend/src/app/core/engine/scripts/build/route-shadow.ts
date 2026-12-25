import { isInternalPage, isParentPage, resolvePagePath, type InternalSitePage } from '../../siteBuilder';

interface Foglia { pattern: string[]; nome: string }

/** Le pagine foglia nell'ordine in cui il Router le prova (quello di `site.ts`, in profondità), col percorso intero a segmenti. */
function foglie(pages: readonly InternalSitePage[], lang: string, defaultLang: string, padre: string[] = []): Foglia[] {
    return pages.filter(p => p.enabled).flatMap(page => {
        const segmenti = [...padre, ...resolvePagePath(page.path, lang, defaultLang).split('/').filter(Boolean)];
        return isParentPage(page)
            ? foglie(page.children.filter(isInternalPage), lang, defaultLang, segmenti)
            : [{ pattern: segmenti, nome: `"${String(page.pageType)}" (/${segmenti.join('/')})` }];
    });
}

/** Un indirizzo concreto della pagina: ogni `:param` con un valore di prova. */
const esempio = (pattern: string[]): string[] => pattern.map(s => s.startsWith(':') ? `prova-${s.slice(1)}` : s);

/** Il pattern prende l'indirizzo: stessi segmenti, ognuno uguale o un `:param`. */
const prende = (pattern: string[], url: string[]): boolean =>
    pattern.length === url.length && pattern.every((s, i) => s.startsWith(':') || s === url[i]);

/**
 * Le pagine che nessuno può aprire perché una rotta dichiarata PRIMA ne prende l'indirizzo: il Router si ferma alla prima che
 * corrisponde, e una `:sezione/:slug` alla radice si porta via `/policy/privacy`, la mappa del sito e ogni pagina a due segmenti
 * dichiarata dopo. Chi arriva lì trova il 404 del loader dell'altra pagina, e il build non diceva niente.
 * Un errore per pagina oscurata, con la rotta che la copre.
 */
export function shadowedPages(pages: readonly InternalSitePage[], lang: string, defaultLang: string): string[] {
    const tutte = foglie(pages, lang, defaultLang);
    const errori: string[] = [];
    tutte.forEach((pagina, i) => {
        const url = esempio(pagina.pattern);
        const prima = tutte.slice(0, i).find(altra => prende(altra.pattern, url));
        if (prima) errori.push(`${pagina.nome} non si apre mai (lingua "${lang}"): il suo indirizzo lo prende ${prima.nome}, dichiarata prima.`);
    });
    return errori;
}
