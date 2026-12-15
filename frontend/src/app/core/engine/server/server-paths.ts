import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { serverEnv } from './server-env';
import { contentFingerprint } from './asset-fingerprint';

/** Alias sulla sezione site, valutata al caricamento del modulo. */
const { site } = serverEnv;

/** Individua la cartella dove risiede il codice server eseguito da Node. */
export const serverDistFolder = dirname(fileURLToPath(import.meta.url));

/** Risolve il percorso della cartella 'browser' che contiene gli asset statici finali. */
export const browserDistFolder = resolve(serverDistFolder, '../browser');

/** Definisce la sorgente dei file: usa ASSETS_DIR se impostata, altrimenti la cartella di build. */
export const assetFilesDir = site.assetsDir
    ? resolve(site.assetsDir)
    : join(browserDistFolder, 'assets/files');

/**
 * Percorso cache (effimero e isolato) per le miniature Sharp.
 * Vive in `os.tmpdir()` per evitare cicli di reload su `ng serve` o l'inclusione forzata in `dist`.
 * Sovrascrivibile tramite `IMAGE_CACHE_DIR` per puntarla a un volume persistente in produzione.
 */
export const cacheDir = serverEnv.cache.imageCacheDir
    ?? join(tmpdir(), `br1-image-cache-${contentFingerprint(assetFilesDir)}`);

let cacheReady = false;

/**
 * Prepara la cartella di cache: la crea se non esiste e, se il server è di un'altra versione (un deploy), la svuota: le
 * chiavi seguono già il contenuto dei file, ma non un cambio del codice che li elabora. Il segno è dimensione e data del
 * bundle del server; un riavvio della stessa versione tiene la cache calda.
 *
 * Una volta per processo: la chiama l'avvio del server prima di accettare richieste, e chi scrive in cache prima di
 * scrivere (`ng serve` non passa dall'avvio). Mai all'import: il build importa questo modulo durante l'estrazione delle
 * rotte, e non deve toccare il disco. Sincrona: gira una volta sola, prima del traffico o alla prima scrittura.
 */
export function ensureCacheDir(): string {
    if (cacheReady) return cacheDir;
    mkdirSync(cacheDir, { recursive: true });
    const buildMarker = join(cacheDir, '.build');
    const bundle = statSync(fileURLToPath(import.meta.url), { throwIfNoEntry: false });
    const buildId = bundle ? `${bundle.size}-${Math.trunc(bundle.mtimeMs)}` : '';
    let previousBuild = '';
    try { previousBuild = readFileSync(buildMarker, 'utf-8'); } catch { /* primo avvio: nessun segno */ }
    if (buildId && previousBuild !== buildId) {
        for (const entry of readdirSync(cacheDir)) rmSync(join(cacheDir, entry), { recursive: true, force: true });
        writeFileSync(buildMarker, buildId);
    }
    cacheReady = true;
    return cacheDir;
}
