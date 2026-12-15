import { ContestoSito } from '../../../site';

/** Lo status HTTP e l'indicizzazione di un percorso servito dal render SSR, decisi dal server e non dall'app: una rotta
 *  d'errore o un percorso che non è una pagina rispondono col loro status anche se Angular rende il guscio con 200. */

const normalizePagePath = (path: string): string => {
    const normalized = `/${path}`.replace(/\/+/g, '/').replace(/\/$/, '');
    return normalized || '/';
};

/** `request.path` arriva percent-encoded (`/caff%C3%A8`), i path delle pagine sono scritti in chiaro (`/caffè`):
 *  si decodifica segmento per segmento. Un segmento non decodificabile, o che diventerebbe un `/`, resta com'è. */
function decodePagePath(path: string): string {
    return path.split('/').map((segment) => {
        try {
            const decoded = decodeURIComponent(segment);
            return decoded.includes('/') ? segment : decoded;
        } catch {
            return segment;
        }
    }).join('/');
}

/** I percorsi delle pagine, spezzati in segmenti una volta al caricamento (`:param` vale qualunque segmento), con
 *  `noindex` per quelle protette o escluse dalla SEO. */
const pagePatterns: readonly { segments: readonly string[]; noindex: boolean }[] = ContestoSito.serverRenderEntries.map(entry => ({
    segments: normalizePagePath(entry.path).split('/'),
    noindex: Boolean(entry.requiresAuth || entry.noindex),
}));

function matches(pattern: readonly string[], path: readonly string[]): boolean {
    return pattern.length === path.length && pattern.every((seg, i) => seg.startsWith(':') || seg === path[i]);
}

/** Classifica un percorso in una passata: `status` è lo status da imporre (`null` = quello del render), `noindex` se una
 *  pagina che gli corrisponde è protetta o esclusa dalla SEO. `/error/NNN` vale NNN (solo 4xx/5xx), `/error` 500,
 *  `/error/offline` 503, un percorso che non corrisponde a nessuna pagina 404. */
export function classifyPagePath(path: string): { status: number | null; noindex: boolean } {
    const normalized = normalizePagePath(decodePagePath(path));
    const segments = normalized.split('/');
    let known = false;
    let noindex = false;
    for (const pattern of pagePatterns) {
        if (!matches(pattern.segments, segments)) continue;
        known = true;
        if (pattern.noindex) { noindex = true; break; }
    }
    return { status: errorStatus(normalized) ?? (known ? null : 404), noindex };
}

function errorStatus(normalized: string): number | null {
    const errorMatch = /^\/error\/(\d{3})$/.exec(normalized);
    if (errorMatch) {
        // Solo status HTTP di errore reali (4xx/5xx)
        const code = Number(errorMatch[1]);
        if (code >= 400 && code <= 599) return code;
    }
    if (normalized === '/error') return 500;
    // Pagina "sei offline / server non raggiungibile" (ErrorPageComponent, raggiunta dal browser): se la
    // chiede il server, l'unica risposta onesta è "adesso no, riprova" (503), non 404: la rotta esiste.
    if (normalized === '/error/offline') return 503;
    return null;
}
