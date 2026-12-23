import type { Request, Response } from 'express';
import { extname } from 'node:path';
import { FONT_SUBSETS, isSystemFont, SYSTEM_FONTS, type FontSubset } from '../../font-system';
import { ContestoSito } from '../../../../site';
import { customWebFont } from '../custom-web-fonts';
import { customFontFacePath } from '../font-paths';
import { webFontFile } from '../system-font-paths';
import { fileExists } from '../fs-utils';
import { CacheControl } from '../http-cache';

/** MIME del file originale di un font del progetto, servito com'è quando è già WOFF2 o non si è convertito
 *  (`custom-web-fonts.ts`). */
const FONT_CONTENT_TYPE: Record<string, string> = {
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
};

/** Endpoint `/cdn-cgi/font/:key/:index/:subset` — serve i file dei font scritti nel gruppo `font` del design system, per il
 *  `@font-face` self-hosted: di un `SystemFont` il WOFF2 che `generate:statics` ha convertito dal file del catalogo
 *  (`fonts-web/`, `system-font-paths.ts`), di un font custom il WOFF2 che il server ha convertito all'avvio dal file della
 *  cartella `fonts/` (`custom-web-fonts.ts`), o il file com'è se è già WOFF2 o non si è convertito. `:key` prova prima i `SystemFont` del
 *  design system, poi i suoi font custom; qualunque altra stringa è 404. `:index` è la posizione nell'array `faces` risolto, mai un nome file
 *  dall'esterno, e `:subset` una voce di `FONT_SUBSETS`: nessun path traversal per costruzione. Un font di sistema assente è un'immagine
 *  Docker mal costruita (`apk add` a build-time); un font custom assente è normale (volume di
 *  progetto) — in entrambi i casi 404 esplicito invece di un crash. Il 404 è senza corpo: chi chiede è un `@font-face`, che
 *  un corpo non lo legge. */
export async function systemFontHandler(req: Request, res: Response): Promise<void> {
    const rawKey = req.params['key'];
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
    const rawIndex = req.params['index'];
    // `Number('')` vale `0`, non `NaN` — un :index vuoto risolverebbe silenziosamente alla faccia 0
    // invece di 404 se si saltasse questo controllo esplicito (Number.isInteger da solo non basta).
    const index = rawIndex ? Number(rawIndex) : NaN;
    const subset = req.params['subset'] as FontSubset | undefined;
    if (!key || !Number.isInteger(index) || index < 0 || !subset || !FONT_SUBSETS.includes(subset)) {
        res.status(404).end();
        return;
    }

    const { systemFonts, customFonts } = ContestoSito.config.fonts;
    if (isSystemFont(key)) {
        if (!systemFonts.includes(key)) {
            res.status(404).end();
            return;
        }
        if (index >= SYSTEM_FONTS[key].faces.length) {
            res.status(404).end();
            return;
        }
        res.setHeader('Content-Type', 'font/woff2');
        // Eterna: stesso file per tutta la vita dell'immagine Docker (mai un aggiornamento a runtime), e l'URL del
        // `@font-face` porta `?v=` con l'impronta di ciò che lo produce (`fontFaceUrl` in `font-system.ts`): un file
        // diverso dopo un deploy (stile, sottoinsiemi, ordine delle facce) arriva a un URL nuovo, mai dalla cache.
        res.setHeader('Cache-Control', CacheControl.immutable);
        // Nessun controllo del disco per richiesta: i file non cambiano finché vive l'immagine, e uno che manca (immagine
        // mal costruita) lo dice l'invio stesso, senza gli header del font.
        // `dotfiles`: il percorso lo decide il server, e il progetto può stare sotto una cartella che comincia per punto.
        res.sendFile(webFontFile(key, index, subset), { dotfiles: 'allow' }, (err) => {
            if (!err || res.headersSent) return;
            res.removeHeader('Content-Type');
            res.removeHeader('Cache-Control');
            res.status((err as { status?: number }).status === 416 ? 416 : 404).end();   // 416: Range oltre la fine del file
        });
        return;
    }

    const custom = customFonts.find(c => c.key === key);
    const face = custom?.faces[index];
    if (!face) {
        res.status(404).end();
        return;
    }
    const path = customFontFacePath(face.file);
    if (!(await fileExists(path))) {
        res.status(404).end();
        return;
    }
    // Non immutabile: un font custom è un volume di progetto, può essere sostituito senza
    // rinominare il file (a differenza dei SystemFont, fissi per l'intera vita dell'immagine).
    res.setHeader('Cache-Control', CacheControl.publicFor(3600));
    const woff2 = await customWebFont(path, subset, face, `${key} (${face.file})`, ContestoSito.config.fonts.features);
    if (woff2) {
        res.setHeader('Content-Type', 'font/woff2');
        res.end(woff2);
        return;
    }
    res.setHeader('Content-Type', FONT_CONTENT_TYPE[extname(path).toLowerCase()] ?? 'application/octet-stream');
    res.sendFile(path, { dotfiles: 'allow' });
}
