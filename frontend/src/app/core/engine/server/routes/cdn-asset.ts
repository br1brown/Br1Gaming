import type { Request, Response } from 'express';
import { extname, join, resolve, sep } from 'node:path';
import sharp from 'sharp';
import { ALLOWED_WIDTHS } from '../../asset-config';
import { ensureCacheDir } from '../server-paths';
import { resolveAssetPath } from '../asset-mapping';
import { AssetHandler, cleanFileName, withExtension } from '../asset-handler';
import { BlobNotFound, fetchBlob, loadBlob, rememberMissingBlob, resolveBlobSource } from '../backend-blob';
import { dropCachedImages, ensureCachedImage } from '../image-cache';
import { contentFingerprint, fileFingerprint } from '../asset-fingerprint';
import { sendBackendUnreachable, sendProblem } from '../problem';

/** Tetto al tempo di decode/resize per singola richiesta: blinda contro file patologici/decode lenti
 *  (il cap sui pixel d'ingresso lo dà già `limitInputPixels` di default di Sharp, ~268MP). */
const SHARP_TIMEOUT = { seconds: 15 };

/** Versione delle copie ridimensionate: entra nella cache key, così un cambio nel modo di generarle
 *  (2: orientamento EXIF applicato) non riusa le copie fatte prima. */
const DERIVATIVE_VERSION = 2;


/** Asset inesistente (né nel mapping né fra i blob del backend). */
function notFound(res: Response): void {
    sendProblem(res, 404, 'Immagine non trovata.');
}

/** Nome di file della risposta (`Content-Disposition: inline`): l'id chiesto, non il nome del file su disco. */
function assetFileName(id: string): string {
    return cleanFileName(id) || 'asset';
}

/** Blob scaricato che Sharp non sa decodificare. */
class UnreadableBlob extends Error { }

/** `name` è una copia in cache dell'id `safeId`, di qualunque versione, larghezza e formato (forma di `cacheKey` sotto).
 *  Confronto della forma intera: l'impronta non contiene `_`, quindi un id che ne contiene (`foo_v2_w1`) non si
 *  scambia con le copie di un altro (`foo`). */
function isCopyOf(name: string, safeId: string): boolean {
    if (!name.startsWith(`${safeId}_v`)) return false;
    return /^\d+_w\d+_[0-9a-f]+\.(?:avif|webp)$/.test(name.slice(safeId.length + 2));
}

/** Endpoint CDN Asset: risolve l'ID nel file sorgente, valida la larghezza contro la whitelist,
 *  serve (o genera al volo) una miniatura in cache — richieste concorrenti per la stessa chiave
 *  riusano lo stesso job sharp (`ensureCachedImage`). Formato AVIF se il browser lo dichiara in
 *  `Accept`, altrimenti WebP; il formato entra nella cache key e la risposta porta `Vary: Accept`
 *  perché cache/CDN intermedie non servano la variante sbagliata a un client diverso.
 *  Per un file locale l'impronta del contenuto entra nella cache key (un file cambiato genera una
 *  copia nuova; la vecchia, non più chiesta, è la prima che lo sweep LRU scarta) ed è l'ETag con cui
 *  il browser rivalida. Un blob ha uno slug immutabile: chiave ed ETag vengono dal suo indirizzo, e
 *  con la copia già in cache il backend conferma solo che c'è ancora (al più una volta al minuto). La risposta porta `Content-Disposition: inline`
 *  con l'id (per un blob lo slug) e l'estensione del formato servito. */
export async function cdnAssetHandler(req: Request, res: Response): Promise<void> {
    try {
        const id = req.query['id'];
        if (typeof id !== 'string' || !id) { sendProblem(res, 400, 'Parametro id mancante.'); return; }

        // Larghezza: il massimo consentito se omessa, perché qui un URL senza `w` è quello che l'Engine scrive per l'immagine
        // intera (`AssetService.getUrl` senza larghezza: il `src` di ripiego, un link all'immagine). Il backend, che risponde a
        // client qualunque, ripiega invece sulla mediana (`DefaultWebOptSize`). Un valore fuori whitelist si rifiuta prima di
        // cercare la sorgente (nessuna chiamata al backend per una richiesta già sbagliata).
        let requestedWidth = parseInt(req.query['w'] as string);
        if (isNaN(requestedWidth)) {
            requestedWidth = Math.max(...ALLOWED_WIDTHS);
        } else if (!(ALLOWED_WIDTHS as readonly number[]).includes(requestedWidth)) {
            sendProblem(res, 400, `Larghezza non ammessa: ${ALLOWED_WIDTHS.join(', ')}.`);
            return;
        }

        // Mapping prima (fonte reale), blob del backend come ripiego (es. icona di brand dinamica).
        const absolutePath = await resolveAssetPath(id);
        const blob = absolutePath ? null : resolveBlobSource(id);
        if (!absolutePath && !blob) { notFound(res); return; }

        // File locale non-immagine: serve diretto senza elaborazione, con la sua estensione. Un blob del backend
        // non ha un path fisico da servire tal quale — si tenta sempre la rasterizzazione sharp.
        if (absolutePath && !AssetHandler.isSharpCompatible(absolutePath)) {
            AssetHandler.serveFile(res, absolutePath, await fileFingerprint(absolutePath), assetFileName(id) + extname(absolutePath));
            return;
        }

        // Formato: AVIF se il browser lo supporta (Accept), altrimenti WebP. La risposta
        // varia in base ad Accept, quindi le cache intermedie devono distinguerla.
        const format = (req.headers['accept'] ?? '').includes('image/avif') ? 'avif' : 'webp';
        res.setHeader('Vary', 'Accept');

        // Larghezza della copia: per un file locale non oltre l'originale (letta dopo l'orientamento
        // EXIF, una foto verticale scattata ruotata ha i lati scambiati), così un'immagine piccola ha
        // una copia sola; per un blob quella chiesta, senza scaricarlo (sharp non ingrandisce comunque).
        let finalWidth = requestedWidth;
        if (absolutePath) {
            const metadata = await sharp(absolutePath).timeout(SHARP_TIMEOUT).metadata();
            const originalWidth = metadata.autoOrient?.width || metadata.width || 0;
            finalWidth = Math.min(originalWidth, requestedWidth);
        }

        // Impronta: del contenuto per un file locale (si sostituisce sotto lo stesso id), dell'indirizzo
        // per un blob (EngineBlobController dà uno slug nuovo a ogni sostituzione, lo slug non cambia mai
        // contenuto). Il browser rivalida comunque a ogni vista (`no-cache`): un blob cancellato non resta
        // nella sua cache.
        const fingerprint = absolutePath ? await fileFingerprint(absolutePath) : contentFingerprint(blob!.url);

        /** Chiave cache basata su ID, dimensione e impronta del sorgente: identifica univocamente la
         *  miniatura generata, e un sorgente cambiato non ritrova la copia di prima. L'id è del client (anche un
         *  GUID di blob, o ciò che `backend.blobUrl` accetta): nel nome del file entra solo se innocuo,
         *  altrimenti il suo hash, come fa og-preview. Un `../` nell'id non deve poter scrivere fuori da cacheDir. */
        const safeId = /^[A-Za-z0-9._-]{1,128}$/.test(id) && !id.startsWith('.') ? id : contentFingerprint(id, 40);
        const cacheKey = `${safeId}_v${DERIVATIVE_VERSION}_w${finalWidth}_${fingerprint}.${format}`;
        const cacheDir = ensureCacheDir();
        const cacheFile = join(cacheDir, cacheKey);
        if (!resolve(cacheFile).startsWith(resolve(cacheDir) + sep)) { sendProblem(res, 400, 'Id non valido.'); return; }

        // Un blob cancellato smette di uscire (404) e le sue copie, di ogni larghezza e formato, lasciano il disco.
        let source: string | Buffer | null = absolutePath;
        if (blob) {
            const loaded = await loadBlob(blob, cacheFile, req.ip);
            if (loaded === 'unreachable') { sendBackendUnreachable(res); return; }
            if (loaded === 'missing') {
                await dropCachedImages(name => isCopyOf(name, safeId));
                notFound(res);
                return;
            }
            source = loaded.buffer;
        }

        /** Miniatura già in cache o in generazione: la si aspetta; altrimenti la si genera, ruotata
         *  secondo l'EXIF (la copia non porta il tag Orientation). AVIF rende qualità equivalente a WebP
         *  con quality più bassa (file più piccoli). */
        try {
            await ensureCachedImage(cacheFile, cacheKey, async (tmpFile) => {
                // La copia può essere sparita dopo il controllo sopra (sweep): il blob si scarica ora.
                if (!source) {
                    const loaded = await fetchBlob(blob!, req.ip);
                    if (typeof loaded !== 'object') throw new BlobNotFound();
                    source = loaded.buffer;
                }
                try {
                    await sharp(source, { autoOrient: true })
                        .timeout(SHARP_TIMEOUT)
                        .resize(finalWidth, null, { withoutEnlargement: true, fastShrinkOnLoad: true })
                        // effort 2: molto più veloce del 4 di serie, a 1920 px con lo stesso peso.
                        .toFormat(format, format === 'avif' ? { quality: 55, effort: 2 } : { quality: 80 })
                        .toFile(tmpFile);
                } catch (err) {
                    // Solo i byte di un blob, e non per un timeout (può essere solo il carico del momento).
                    if (Buffer.isBuffer(source) && !/timeout/i.test(err instanceof Error ? err.message : String(err))) {
                        console.warn('[Asset] blob %s non leggibile come immagine:', id, err);
                        throw new UnreadableBlob();
                    }
                    throw err;
                }
            });
        } catch (err) {
            if (err instanceof BlobNotFound) { notFound(res); return; }
            if (err instanceof UnreadableBlob) {
                // Un blob che Sharp non sa leggere (un file che non è un'immagine, servito come octet-stream) resta tale:
                // per un minuto non lo si riscarica, e intanto è un 404 come un blob assente.
                rememberMissingBlob(id);
                notFound(res);
                return;
            }
            throw err;
        }

        // Lo slug di un blob può avere già un'estensione (quella originale): la sostituisce quella servita.
        const name = absolutePath ? `${assetFileName(id)}.${format}` : withExtension(assetFileName(id), format);
        AssetHandler.serveImage(res, cacheFile, cacheKey, name);
    } catch (err) {
        console.error('[Asset Error]:', err);
        if (!res.headersSent) sendProblem(res, 500, 'Elaborazione dell\'immagine non riuscita.', { noStore: true });
    }
}
