import type { Response } from 'express';
import { utimes } from 'node:fs';
import { basename, extname } from 'node:path';
import { lookup as mimeLookup } from 'mime-types';
import { CacheControl } from './http-cache';
import { sendProblem } from './problem';

/** Pattern per identificare asset con hash nel nome (`outputHashing: "all"` in angular.json) e
 *  abilitarne la cache immutabile. Il builder Angular/esbuild produce `nome-HASH.ext` (trattino,
 *  MAI la notazione a punto di webpack), hash di 8 caratteri SOLO MAIUSCOLO [0-9A-Z] — es.
 *  `chunk-3FVXKXES.js`. Il case-sensitive su maiuscolo è anche ciò che esclude gli statici non
 *  hashati (`ngsw-worker.js`, `theme-init.js`): sono minuscoli, non combaciano. Almeno una lettera: un nome con una data
 *  (`evento-20260310.jpg`) non è un hash. Da solo non basta: vedi {@link isImmutableBuildAsset}. */
const immutableAssetPattern = /-(?=[0-9A-Z]*[A-Z])[0-9A-Z]{6,10}\.(?:js|css|woff2?|ttf|eot|svg|png|jpe?g|gif|webp|avif|ico)$/;

/** Il file `relativePath` (relativo alla cartella `browser` del build, separatori `/`) è un output con hash di Angular,
 *  da servire `immutable`? Solo dove il builder li scrive: la radice (`main-…`, `chunk-…`, `styles-…`) e `media/` (i file
 *  citati dai CSS, es. i font di Font Awesome). Mai sotto `assets/` né in altre cartelle copiate da `public/`: lì i nomi
 *  li sceglie il progetto, e un file sostituito sotto lo stesso nome resterebbe un anno nella cache del browser. */
export function isImmutableBuildAsset(relativePath: string): boolean {
    const parts = relativePath.split('/');
    const inBuildFolder = parts.length === 1 || (parts.length === 2 && parts[0] === 'media');
    return inBuildFolder && immutableAssetPattern.test(parts[parts.length - 1]);
}

/** Caratteri che restano tali nella forma ASCII di Content-Disposition: ASCII stampabili, tranne `"` e `\`. */
const ASCII_FILENAME_CHAR = /^[\x20\x21\x23-\x5b\x5d-\x7e]$/;

/** Nome di file innocuo in un header: solo l'ultimo segmento di percorso, senza caratteri di controllo né
 *  spazi ai bordi, al più 150 caratteri. Vuoto se non resta niente. */
export function cleanFileName(name: string): string {
    return (name.split(/[\\/]/).pop() ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 150);
}

/** `name` con l'estensione `ext` (senza punto) al posto della sua: il nome del formato davvero servito. */
export function withExtension(name: string, ext: string): string {
    return `${basename(name, extname(name)) || name}.${ext}`;
}

/** Valore di `Content-Disposition: inline` (RFC 6266): `filename` in ASCII sicuro (gli altri caratteri
 *  diventano `_`) e, se il nome non è tutto ASCII stampabile, `filename*` in UTF-8 percent-encoded (RFC 8187). */
export function inlineContentDisposition(name: string): string {
    const ascii = [...name].map(c => ASCII_FILENAME_CHAR.test(c) ? c : '_').join('');
    if (ascii === name) return `inline; filename="${ascii}"`;
    // encodeURIComponent lascia in chiaro `'()*`, che in `filename*` non sono ammessi.
    const encoded = encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    return `inline; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Raggruppa le utility per gestire l'invio dei file e il controllo dei formati. */
export class AssetHandler {
    /** Verifica se il file è un'immagine raster (no SVG) supportata per il resize. */
    static isSharpCompatible(filename: string): boolean {
        const mime = mimeLookup(filename);
        if (mime) return mime.startsWith('image/') && mime !== 'image/svg+xml';
        return false;
    }

    /** Intestazioni di cache comuni a immagini e file: `no-cache`, il browser rivalida a ogni vista e riceve
     *  304 finché l'ETag resta. Mai `immutable`, nemmeno per lo slug di un blob: un blob cancellato deve
     *  smettere di vedersi anche dove era già stato scaricato. */
    private static setCacheHeaders(res: Response, etag: string): void {
        res.setHeader('Cache-Control', CacheControl.revalidate);
        res.setHeader('ETag', `"${etag}"`);
    }

    /** Spedisce l'immagine al browser deducendo il Content-Type dall'estensione (WebP, AVIF, PNG,
     *  JPEG, ...). `etag` è il nome della copia in cache, che porta già l'impronta del sorgente.
     *  `fileName`, se c'è, è il nome con cui il browser la mostra o la salva (sempre `inline`). */
    static serveImage(res: Response, path: string, etag: string, fileName?: string): void {
        // Rinfresca mtime (fire-and-forget) per la politica LRU dello sweep: un hit
        // marca il file come "caldo" e lo protegge dall'eviction. L'errore è ininfluente.
        const now = new Date();
        utimes(path, now, now, () => { /* best-effort */ });
        res.setHeader('Content-Type', mimeLookup(path) || 'image/webp');
        AssetHandler.setCacheHeaders(res, etag);
        if (fileName) res.setHeader('Content-Disposition', inlineContentDisposition(fileName));
        // Niente Last-Modified: l'mtime della copia cambia a ogni hit (LRU sopra) e farebbe
        // sembrare nuova la risposta a ogni rivalidazione. Decide l'ETag.
        res.sendFile(path, { lastModified: false, dotfiles: 'allow' }, err => AssetHandler.erroreInvio(res, err));
    }

    /** Un invio fallito (Range fuori dal file, copia sparita dalla cache) risponde col suo stato, senza gli header
     *  dell'immagine e senza la pagina d'errore di Express. */
    private static erroreInvio(res: Response, err: Error | undefined): void {
        if (!err || res.headersSent) return;
        for (const h of ['ETag', 'Content-Disposition', 'Content-Type', 'Cache-Control']) res.removeHeader(h);
        const stato = (err as { status?: number }).status;
        sendProblem(res, stato && stato >= 400 && stato < 600 ? stato : 500,
            stato === 416 ? 'Intervallo richiesto fuori dal file.' : 'File non disponibile.', { noStore: true });
    }

    /** Spedisce un file non-immagine (PDF, ecc) mantenendo il formato originale, col nome `fileName` (`inline`). */
    static serveFile(res: Response, path: string, etag: string, fileName?: string): void {
        AssetHandler.setCacheHeaders(res, etag);
        if (fileName) res.setHeader('Content-Disposition', inlineContentDisposition(fileName));
        // Il percorso lo decide il server: una cartella che comincia per punto (`.claude/`, `.cache/`) nel percorso del progetto è lecita.
        res.sendFile(path, { dotfiles: 'allow' }, err => AssetHandler.erroreInvio(res, err));
    }
}
