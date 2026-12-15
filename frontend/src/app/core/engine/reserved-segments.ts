import { CdnCgi, HEALTH_PATH, InternalPaths } from './asset-config';

/** Primo segmento di un percorso del server (`/cdn-cgi/asset` → `cdn-cgi`). */
const primoSegmento = (path: string): string => path.split('/')[1];

/** Segmenti che il server Node serve da sé (`server.ts`) o che l'Engine usa come rotta (`error`): né `Api.Prefix` né il primo
 *  segmento di una pagina della lingua di default possono prenderli, o smetterebbero di rispondere. Un elenco solo per il
 *  controllo del build (`api-prefix.ts`) e per quello delle pagine (`siteBuilder.ts`): sta qui, senza dipendenze da Node,
 *  perché `siteBuilder.ts` entra anche nel bundle del browser. */
export const RESERVED_SEGMENTS: readonly string[] = [...new Set([
    'assets', 'icons', 'error', primoSegmento(HEALTH_PATH), primoSegmento(CdnCgi.asset), primoSegmento(InternalPaths.legalFacts),
])];
