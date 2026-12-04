import type { Request, Response } from 'express';
import { join, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ContestoSito } from '../../../../site';
import { ALLOWED_WIDTHS } from '../../asset-config';
import { cacheDir } from '../server-paths';
import { resolveAssetPath } from '../asset-mapping';
import { AssetHandler } from '../asset-handler';
import { defaultBlobUrl, defaultBlobUrlRaw, fetchBackendImage } from '../backend-blob';
import { ensureCachedImage } from '../image-cache';
import { contentFingerprint, fileFingerprint } from '../asset-fingerprint';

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

/** Recupera dal backend il blob `id`, se ha la forma giusta e non è già noto come assente. */
async function fetchBlobSource(id: string, clientIp: string | undefined): Promise<Buffer | null> {
    const override = ContestoSito.config.configSEO.resolveBlobImageUrl;
    if (!(override ? SAFE_BLOB_ID : DEFAULT_BLOB_SLUG).test(id) || isKnownMissing(id)) return null;
    const optimized = await fetchBackendImage(override?.(id) ?? defaultBlobUrl(id), clientIp);
    if (optimized.buffer) return optimized.buffer;
    // Variante originale solo con la convenzione di serie (es. formato che `webopt` non ricodifica).
    const raw = override ? null : await fetchBackendImage(defaultBlobUrlRaw(id), clientIp);
    if (raw?.buffer) return raw.buffer;
    if (optimized.missing && (raw === null || raw.missing)) rememberMissing(id);
    return null;
}

/** Endpoint CDN Asset: risolve l'ID nel file sorgente, valida la larghezza contro la whitelist,
 *  serve (o genera al volo) una miniatura in cache — richieste concorrenti per la stessa chiave
 *  riusano lo stesso job sharp (`ensureCachedImage`). Formato AVIF se il browser lo dichiara in
 *  `Accept`, altrimenti WebP; il formato entra nella cache key e la risposta porta `Vary: Accept`
 *  perché cache/CDN intermedie non servano la variante sbagliata a un client diverso.
 *  L'impronta del contenuto sorgente entra nella cache key (un file cambiato genera una copia
 *  nuova; la vecchia, non più chiesta, è la prima che lo sweep LRU scarta) ed è l'ETag con cui il
 *  browser rivalida. */
export async function cdnAssetHandler(req: Request, res: Response): Promise<void> {
    try {
        const id = req.query['id'];
        if (typeof id !== 'string' || !id) { res.status(400).send('Missing id'); return; }

        const absolutePath = await resolveAssetPath(id);
        let sharpSource: string | Buffer | null = absolutePath;

        if (!sharpSource) {
            // Non è una chiave di mapping.json: prova come GUID di un blob del backend (es. icona
            // di brand dinamica). Mapping prima (fonte reale), blob come fallback.
            sharpSource = await fetchBlobSource(id, req.ip);
        }
        if (!sharpSource) { res.status(404).send('Asset not found'); return; }
        const source: string | Buffer = sharpSource; // stabile da qui in poi, evita di ri-allargare a `| null` sotto

        // Impronta del contenuto servito: chiave della copia su disco ed ETag. Un file locale si
        // sostituisce sotto lo stesso id, quindi il browser lo rivalida (`no-cache`, 304 finché
        // l'impronta resta quella). Un blob no: EngineBlobController dà uno slug nuovo a ogni
        // sostituzione, lo slug non cambia mai contenuto e può restare in cache per un anno.
        const fingerprint = typeof source === 'string' ? await fileFingerprint(source) : contentFingerprint(source);
        const immutable = typeof source !== 'string';

        // File locale non-immagine: serve diretto senza elaborazione. Un blob del backend non ha
        // un path fisico da servire tal quale — si tenta sempre la rasterizzazione sharp.
        if (typeof source === 'string') {
            const filename = source.split(/[\\/]/).pop()!;
            if (!AssetHandler.isSharpCompatible(filename)) { AssetHandler.serveFile(res, source, fingerprint, immutable); return; }
        }

        // Formato: AVIF se il browser lo supporta (Accept), altrimenti WebP. La risposta
        // varia in base ad Accept, quindi le cache intermedie devono distinguerla.
        const format = (req.headers['accept'] ?? '').includes('image/avif') ? 'avif' : 'webp';
        res.setHeader('Vary', 'Accept');

        // Larghezza: usa il massimo consentito se non specificata; rifiuta valori fuori whitelist
        let requestedWidth = parseInt(req.query['w'] as string);

        /** Gestione larghezza: usa il massimo consentito se omessa, valida contro la whitelist */
        if (isNaN(requestedWidth)) {
            requestedWidth = Math.max(...ALLOWED_WIDTHS);
        } else if (!(ALLOWED_WIDTHS as readonly number[]).includes(requestedWidth)) {
            res.status(400).send(`Invalid width. Allowed: ${ALLOWED_WIDTHS.join(', ')}`);
            return;
        }

        /** Analizza i metadati dell'originale per evitare di ingrandire immagini piccole (pixel sgranati). La
         *  larghezza è quella dopo l'orientamento EXIF: una foto verticale scattata ruotata ha i lati scambiati. */
        const metadata = await sharp(source).timeout(SHARP_TIMEOUT).metadata();
        const originalWidth = metadata.autoOrient?.width || metadata.width || 0;
        const finalWidth = originalWidth < requestedWidth ? originalWidth : requestedWidth;

        /** Chiave cache basata su ID, dimensione e impronta del sorgente: identifica univocamente la
         *  miniatura generata, e un sorgente cambiato non ritrova la copia di prima. L'id è del client (anche un GUID di blob, o ciò che `resolveBlobImageUrl` accetta): nel nome
         *  del file entra solo se innocuo, altrimenti il suo hash, come fa og-preview. Un `../` nell'id
         *  non deve poter scrivere fuori da cacheDir. */
        const safeId = /^[A-Za-z0-9._-]{1,128}$/.test(id) && !id.startsWith('.') ? id : createHash('sha1').update(id).digest('hex');
        const cacheKey = `${safeId}_v${DERIVATIVE_VERSION}_w${finalWidth}_${fingerprint}.${format}`;
        const cacheFile = join(cacheDir, cacheKey);
        if (!resolve(cacheFile).startsWith(resolve(cacheDir) + sep)) { res.status(400).send('Invalid id'); return; }

        /** Miniatura già in cache o in generazione: la si aspetta; altrimenti la si genera, ruotata
         *  secondo l'EXIF (la copia non porta il tag Orientation). AVIF rende qualità equivalente a WebP
         *  con quality più bassa (file più piccoli). */
        await ensureCachedImage(cacheFile, cacheKey, (tmpFile) => sharp(source, { autoOrient: true })
            .timeout(SHARP_TIMEOUT)
            .resize(finalWidth, null, { withoutEnlargement: true, fastShrinkOnLoad: true })
            .toFormat(format, { quality: format === 'avif' ? 55 : 80 })
            .toFile(tmpFile));

        AssetHandler.serveImage(res, cacheFile, cacheKey, immutable);
    } catch (err) {
        console.error('[Asset Error]:', err);
        res.status(500).send('Error processing asset');
    }
}
