import { CdnCgi, HEALTH_PATH, InternalPaths } from './asset-config';

/** Primo segmento di un percorso del server (`/cdn-cgi/asset` → `cdn-cgi`). */
const primoSegmento = (path: string): string => path.split('/')[1];

/** Segmenti che il server Node serve da sé (`server.ts`) o che l'Engine usa come rotta (`error`): né `Api.Prefix` né il primo
 *  segmento di una pagina della lingua di default possono prenderli, o smetterebbero di rispondere. Un elenco solo per il
 *  controllo del build (`api-prefix.ts`) e per quello delle pagine (`siteBuilder.ts`): sta qui, senza dipendenze da Node,
 *  perché `siteBuilder.ts` entra anche nel bundle del browser. */
export const RESERVED_SEGMENTS: readonly string[] = [...new Set([
    'assets', 'icons', 'error', primoSegmento(HEALTH_PATH), primoSegmento(CdnCgi.asset), primoSegmento(InternalPaths.legalFacts), '.well-known',
])];

/** File che il server serve alla radice, da `server.ts` o dal build: una pagina con lo stesso percorso non si aprirebbe mai. */
const RESERVED_ROOT_FILES: readonly string[] = [
    'sitemap.xml', 'llms.txt', 'robots.txt', 'manifest.webmanifest', 'favicon.ico', 'theme-init.js', 'index.csr.html',
    'ngsw.json', 'ngsw-worker.js', 'safety-worker.js', 'worker-basic.min.js',
];

/** Il segmento o il file del server che copre `path` (percorso intero, lingua di default), o `null`. Senza maiuscole, come le rotte di Express. */
export function reservedMatch(path: string): string | null {
    const segments = path.toLowerCase().split('/').filter(Boolean);
    if (segments.length === 0) return null;
    if (RESERVED_SEGMENTS.includes(segments[0])) return segments[0];
    const isFile = segments.length === 1 && (RESERVED_ROOT_FILES.includes(segments[0]) || /^sitemap-\d+\.xml$/.test(segments[0]));
    return isFile ? segments[0] : null;
}
