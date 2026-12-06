import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Dove stanno i file dei `SystemFont`, nel container e fuori. Nessun import del sito: lo usano il build
 *  (`scripts/build/system-font-files.ts`, dentro `generate:statics`) e il server.
 *
 *  - I file originali (TTF/OTF, quelli che le og:image registrano) stanno nel percorso di `SYSTEM_FONTS`
 *    (`/usr/share/fonts/...`) nel container, dove li installano i pacchetti Alpine. Fuori dal container `generate:statics`
 *    scarica gli stessi pacchetti, della stessa versione di Alpine del Dockerfile, in una cache dentro `node_modules`, con
 *    lo stesso albero: in sviluppo il sito e le og:image usano gli stessi file della produzione.
 *  - I file per il browser sono le stesse facce tagliate nei sottoinsiemi di `FONT_SUBSETS` e convertite in WOFF2 da
 *    `generate:statics`, in `fonts-web/` accanto a
 *    `package.json` (nel container, `/app/fonts-web`, copiata dallo stage di build): l'endpoint `/cdn-cgi/font` serve
 *    quelli. `root` è la cartella del frontend: in sviluppo e nel container coincide con la cartella di lavoro. */

/** Cache dei pacchetti Alpine scaricati fuori dal container. Dentro `node_modules`, dove gli strumenti tengono le loro
 *  cache: fuori da git e dal contesto Docker, e un `npm ci` la svuota come ogni altra cache. */
export function systemFontCacheDir(root = process.cwd()): string {
    return join(root, 'node_modules', '.cache', 'br1-fonts');
}

/** Il file originale di una faccia di `SYSTEM_FONTS` (percorso assoluto del container): quello installato se c'è, se no
 *  la sua copia nella cache di sviluppo, se no `null`. */
export function systemFontSource(file: string, root = process.cwd()): string | null {
    if (existsSync(file)) return file;
    const cached = join(systemFontCacheDir(root), file);
    return existsSync(cached) ? cached : null;
}

/** Cartella dei WOFF2 per il browser. */
export function webFontsDir(root = process.cwd()): string {
    return join(root, 'fonts-web');
}

/** Il WOFF2 del sottoinsieme `subset` della faccia `index` del `SystemFont` `key`. Solo il percorso: che esista lo
 *  verifica chi lo serve. */
export function webFontFile(key: string, index: number, subset: string, root = process.cwd()): string {
    return join(webFontsDir(root), key, `${index}-${subset}.woff2`);
}
