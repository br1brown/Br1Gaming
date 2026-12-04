import type { Request, Response } from 'express';
import { extname, join, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ContestoSito } from '../../../../site';
import { ALLOWED_WIDTHS } from '../../asset-config';
import { cacheDir } from '../server-paths';
import { resolveAssetPath } from '../asset-mapping';
import { AssetHandler, cleanFileName, withExtension } from '../asset-handler';
import { backendBlobStillPresent, defaultBlobUrl, defaultBlobUrlRaw, fetchBackendImage } from '../backend-blob';
import { dropCachedImages, ensureCachedImage } from '../image-cache';
import { contentFingerprint, fileFingerprint } from '../asset-fingerprint';
import { fileExists } from '../fs-utils';

/** Tetto al tempo di decode/resize per singola richiesta: blinda contro file patologici/decode lenti
 *  (il cap sui pixel d'ingresso lo dà già `limitInputPixels` di default di Sharp, ~268MP). */
const SHARP_TIMEOUT = { seconds: 15 };

/** Versione delle copie ridimensionate: entra nella cache key, così un cambio nel modo di generarle
 *  (2: orientamento EXIF applicato) non riusa le copie fatte prima. */
const DERIVATIVE_VERSION = 2;

/** Forma di un id di blob prima di chiederlo al backend: con la convenzione di serie lo slug di
 *  `EngineBlobController` (GUID senza trattini, estensione facoltativa); con `resolveBlobImageUrl` un id
 *  qualunque purché innocuo in un percorso. Un id d'altra forma non esiste, e il backend non lo vede. */
const DEFAULT_BLOB_SLUG = /^[0-9a-f]{32}(\.[A-Za-z0-9]{1,16})?$/i;
const SAFE_BLOB_ID = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;

/** Id di blob a cui il backend ha appena risposto «non c'è»: per un minuto non glieli si richiede.
 *  Limitata (le voci più vecchie escono per prime), così una raffica di id inventati non la gonfia. */
const MISSING_TTL_MS = 60_000;
const MISSING_MAX = 1000;
const missingBlobs = new Map<string, number>();

function isKnownMissing(id: string): boolean {
    const expiresAt = missingBlobs.get(id);
    if (expiresAt === undefined) return false;
    if (expiresAt > Date.now()) return true;
    missingBlobs.delete(id);
    return false;
}

function rememberMissing(id: string): void {
    missingBlobs.delete(id);
    missingBlobs.set(id, Date.now() + MISSING_TTL_MS);
    if (missingBlobs.size > MISSING_MAX) missingBlobs.delete(missingBlobs.keys().next().value!);
}

/** Indirizzo backend del blob `id`, se ha la forma giusta e non è già noto come assente. */
function blobUrl(id: string): string | null {
    const override = ContestoSito.config.configSEO.resolveBlobImageUrl;
    if (!(override ? SAFE_BLOB_ID : DEFAULT_BLOB_SLUG).test(id) || isKnownMissing(id)) return null;
    return override?.(id) ?? defaultBlobUrl(id);
}

/** Recupera dal backend il blob `id` all'indirizzo `url` (da {@link blobUrl}). */
async function fetchBlobSource(id: string, url: string, clientIp: string | undefined): Promise<Buffer | null> {
    const optimized = await fetchBackendImage(url, clientIp);
    if (optimized.buffer) return optimized.buffer;
    // Variante originale solo con la convenzione di serie (es. formato che `webopt` non ricodifica).
    const raw = ContestoSito.config.configSEO.resolveBlobImageUrl ? null : await fetchBackendImage(defaultBlobUrlRaw(id), clientIp);
    if (raw?.buffer) return raw.buffer;
    if (optimized.missing && (raw === null || raw.missing)) rememberMissing(id);
    return null;
}

/** Nome di file della risposta (`Content-Disposition: inline`): l'id chiesto, non il nome del file su disco. */
function assetFileName(id: string): string {
    return cleanFileName(id) || 'asset';
}

/** Blob sparito fra il controllo della copia in cache e la sua generazione. */
class BlobNotFound extends Error { }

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
        if (typeof id !== 'string' || !id) { res.status(400).send('Missing id'); return; }

        // Larghezza: il massimo consentito se omessa; un valore fuori whitelist si rifiuta prima di
        // cercare la sorgente (nessuna chiamata al backend per una richiesta già sbagliata).
        let requestedWidth = parseInt(req.query['w'] as string);
        if (isNaN(requestedWidth)) {
            requestedWidth = Math.max(...ALLOWED_WIDTHS);
        } else if (!(ALLOWED_WIDTHS as readonly number[]).includes(requestedWidth)) {
            res.status(400).send(`Invalid width. Allowed: ${ALLOWED_WIDTHS.join(', ')}`);
            return;
        }

        // Mapping prima (fonte reale), blob del backend come ripiego (es. icona di brand dinamica).
        const absolutePath = await resolveAssetPath(id);
        const url = absolutePath ? null : blobUrl(id);
        if (!absolutePath && !url) { res.status(404).send('Asset not found'); return; }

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
        const fingerprint = absolutePath ? await fileFingerprint(absolutePath) : contentFingerprint(Buffer.from(url!));

        /** Chiave cache basata su ID, dimensione e impronta del sorgente: identifica univocamente la
         *  miniatura generata, e un sorgente cambiato non ritrova la copia di prima. L'id è del client (anche un
         *  GUID di blob, o ciò che `resolveBlobImageUrl` accetta): nel nome del file entra solo se innocuo,
         *  altrimenti il suo hash, come fa og-preview. Un `../` nell'id non deve poter scrivere fuori da cacheDir. */
        const safeId = /^[A-Za-z0-9._-]{1,128}$/.test(id) && !id.startsWith('.') ? id : createHash('sha1').update(id).digest('hex');
        const cacheKey = `${safeId}_v${DERIVATIVE_VERSION}_w${finalWidth}_${fingerprint}.${format}`;
        const cacheFile = join(cacheDir, cacheKey);
        if (!resolve(cacheFile).startsWith(resolve(cacheDir) + sep)) { res.status(400).send('Invalid id'); return; }

        // Blob senza copia in cache: si scarica qui, fuori dagli slot dei job sharp, e un blob assente è un 404.
        // Con la copia in cache si chiede al backend se il blob c'è ancora: uno cancellato smette di uscire
        // (404) e le sue copie lasciano il disco.
        let source: string | Buffer | null = absolutePath;
        if (url && await fileExists(cacheFile)) {
            if (!(await backendBlobStillPresent(url, req.ip))) {
                rememberMissing(id);
                await dropCachedImages(`${safeId}_v`);
                res.status(404).send('Asset not found');
                return;
            }
        } else if (url) {
            source = await fetchBlobSource(id, url, req.ip);
            if (!source) { res.status(404).send('Asset not found'); return; }
        }

        /** Miniatura già in cache o in generazione: la si aspetta; altrimenti la si genera, ruotata
         *  secondo l'EXIF (la copia non porta il tag Orientation). AVIF rende qualità equivalente a WebP
         *  con quality più bassa (file più piccoli). */
        try {
            await ensureCachedImage(cacheFile, cacheKey, async (tmpFile) => {
                // La copia può essere sparita dopo il controllo sopra (sweep): il blob si scarica ora.
                source ??= await fetchBlobSource(id, url!, req.ip);
                if (!source) throw new BlobNotFound();
                await sharp(source, { autoOrient: true })
                    .timeout(SHARP_TIMEOUT)
                    .resize(finalWidth, null, { withoutEnlargement: true, fastShrinkOnLoad: true })
                    .toFormat(format, { quality: format === 'avif' ? 55 : 80 })
                    .toFile(tmpFile);
            });
        } catch (err) {
            if (err instanceof BlobNotFound) { res.status(404).send('Asset not found'); return; }
            throw err;
        }

        // Lo slug di un blob può avere già un'estensione (quella originale): la sostituisce quella servita.
        const name = absolutePath ? `${assetFileName(id)}.${format}` : withExtension(assetFileName(id), format);
        AssetHandler.serveImage(res, cacheFile, cacheKey, name);
    } catch (err) {
        console.error('[Asset Error]:', err);
        res.status(500).send('Error processing asset');
    }
}
