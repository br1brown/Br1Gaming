/** Recupero di un'immagine blob dal backend, lato server — condiviso da `og-preview.ts`
 *  (`OgImageRef.blobGuid`) e `cdn-asset.ts` (icona di brand dinamica). `blob/{guid}` è la
 *  rotta del controller dei caricamenti del template (`BlobController`, base `EngineBlobController`): override in `backend.blobUrl` di `site.ts`.
 *  Le due rotte seguono gli stessi passi con le stesse risposte: un id che non ha la forma giusta, o che il backend ha
 *  appena detto assente, non arriva al backend; con la copia già in cache il backend conferma solo che c'è ancora;
 *  senza, si scarica. «Non c'è» e «il backend non ha risposto» restano distinti, perché il chiamante risponde 404 al
 *  primo e 503 al secondo. */

import { ContestoSito } from '../../../site';
import { ALLOWED_WIDTHS } from '../asset-config';
import { backendFetch, isDefinitiveMissing } from './backend-fetch';
import { BoundedTtlSet } from './bounded-memo';
import { fileExists } from './fs-utils';

/** Forma di un id di blob prima di chiederlo al backend: con la convenzione di serie lo slug che conia lo store dei
 *  caricamenti (GUID senza trattini, estensione facoltativa); con `backend.blobUrl` (`personalizzato`) un id
 *  qualunque purché innocuo in un percorso. Un id d'altra forma non esiste, e il backend non lo vede. */
const DEFAULT_BLOB_SLUG = /^[0-9a-f]{32}(\.[A-Za-z0-9]{1,16})?$/i;
const SAFE_BLOB_ID = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;
function blobIdValido(id: string, personalizzato: boolean): boolean {
    return (personalizzato ? SAFE_BLOB_ID : DEFAULT_BLOB_SLUG).test(id);
}

/** Id di blob a cui il backend ha appena risposto «non c'è» (o con un file che non è un'immagine): per un minuto non
 *  glieli si richiede, così un crawler che insiste su un'og:image cancellata non arriva al backend a ogni passaggio.
 *  Limitata, così una raffica di id inventati non la gonfia. */
const missingBlobs = new BoundedTtlSet(60_000, 1000);

/** Ricorda per un minuto che il blob `id` non c'è (o non si elabora): le richieste successive rispondono 404 da sole. */
export function rememberMissingBlob(id: string): void {
    missingBlobs.remember(id);
}

/** Lato lungo chiesto al backend: il massimo ammesso. Senza `size` il backend ripiega su 768, e nessuna copia lo supererebbe. */
const BLOB_SOURCE_SIZE = Math.max(...ALLOWED_WIDTHS);

/** Un blob da chiedere al backend: l'indirizzo ottimizzato (`webopt=true`: i consumatori ridimensionano comunque, la
 *  piena risoluzione non serve) e, solo con la convenzione di serie, l'originale come ripiego (un formato che `webopt`
 *  non ricodifica). */
export interface BlobSource {
    id: string;
    url: string;
    rawUrl: string | null;
}

/** L'indirizzo del blob `id`, se ha la forma giusta e non è già noto come assente. */
export function resolveBlobSource(id: string): BlobSource | null {
    const override = ContestoSito.config.blobUrl;
    if (!blobIdValido(id, !!override) || missingBlobs.has(id)) return null;
    const encoded = encodeURIComponent(id);
    return override
        ? { id, url: override(id), rawUrl: null }
        : { id, url: `blob/${encoded}?webopt=true&size=${BLOB_SOURCE_SIZE}`, rawUrl: `blob/${encoded}` };
}

/** Blob sparito fra il controllo della copia in cache e la sua generazione. */
export class BlobNotFound extends Error { }

/** Tetto ai byte di un'immagine scaricata dal backend: il corpo si tiene in memoria per Sharp, e uno slug di un file
 *  qualunque (un video, un archivio) non deve poterla riempire. Largo sul limite di upload di serie del backend (10 MB) e
 *  su quello che un progetto alza di solito; oltre, l'immagine non si elabora, come un formato che non è un'immagine. */
const MAX_BLOB_IMAGE_BYTES = 40 * 1024 * 1024;

/** Un content-type che non può essere un'immagine. `application/octet-stream` passa: `EngineBlobController` serve così
 *  anche le immagini che non manda inline (GIF, SVG), e i byte li giudica Sharp. */
function notAnImage(contentType: string | null): boolean {
    const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
    return type !== '' && !type.startsWith('image/') && type !== 'application/octet-stream';
}

/** Il corpo di `response`, o `null` se supera `max` byte: si smette di leggere al primo byte di troppo, senza tenerlo
 *  tutto in memoria. */
async function readCapped(response: Response, max: number): Promise<Buffer | null> {
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > max) {
        await response.body?.cancel();
        return null;
    }
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > max) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
    return Buffer.concat(chunks, total);
}

/** Esito del download di un blob: i byte, oppure `'missing'` se il backend ha risposto che non c'è (un 4xx definitivo)
 *  o con un file che non si elabora (un content-type non immagine, oltre il tetto di byte), oppure `'unreachable'` se non
 *  ha risposto (irraggiungibile, timeout, 5xx, 408, 429). */
export type BlobLoad = { buffer: Buffer } | 'missing' | 'unreachable';

/** Scarica un'immagine dal backend (body binario). Backend irraggiungibile, timeout e 5xx finiscono nel log, altrimenti
 *  diventerebbero un 404 muto. */
async function fetchBackendImage(path: string, clientIp?: string): Promise<BlobLoad> {
    try {
        const response = await backendFetch(path, { clientIp });
        if (response.status >= 500) console.warn(`[backend-blob] ${path}: HTTP ${response.status} dal backend`);
        if (!response.ok) {
            await response.body?.cancel();
            return isDefinitiveMissing(response.status) ? 'missing' : 'unreachable';
        }
        // Un file che non è un'immagine, o troppo grande per elaborarlo, è una risposta definitiva come un 404: il
        // chiamante la ricorda e non lo riscarica a ogni richiesta.
        if (notAnImage(response.headers.get('content-type'))) {
            await response.body?.cancel();
            return 'missing';
        }
        const buffer = await readCapped(response, MAX_BLOB_IMAGE_BYTES);
        if (!buffer) console.warn(`[backend-blob] ${path}: oltre ${MAX_BLOB_IMAGE_BYTES} byte, non elaborato`);
        return buffer ? { buffer } : 'missing';
    } catch (err) {
        console.warn(`[backend-blob] ${path}: backend non raggiunto`, err);
        return 'unreachable';
    }
}

/** Scarica il blob: l'indirizzo ottimizzato, poi l'originale se c'è. «Non c'è» solo se lo dicono entrambi, e allora lo
 *  si ricorda (`rememberMissingBlob`). */
export async function fetchBlob(source: BlobSource, clientIp: string | undefined): Promise<BlobLoad> {
    const optimized = await fetchBackendImage(source.url, clientIp);
    if (typeof optimized === 'object' || !source.rawUrl) return remembered(source, optimized);
    const raw = await fetchBackendImage(source.rawUrl, clientIp);
    if (typeof raw === 'object') return raw;
    return remembered(source, optimized === 'missing' && raw === 'missing' ? 'missing' : 'unreachable');
}

function remembered(source: BlobSource, load: BlobLoad): BlobLoad {
    if (load === 'missing') rememberMissingBlob(source.id);
    return load;
}

/** Il blob per una copia `cacheFile` da servire. Con la copia già in cache il backend conferma solo che il blob c'è
 *  ancora (`buffer: null`: i byte non servono, la copia c'è), e uno cancellato è `'missing'`, ricordato: la copia va tolta.
 *  Senza copia si scarica qui, fuori dagli slot dei job sharp. */
export async function loadBlob(source: BlobSource, cacheFile: string, clientIp: string | undefined): Promise<{ buffer: Buffer | null } | 'missing' | 'unreachable'> {
    if (!(await fileExists(cacheFile))) return fetchBlob(source, clientIp);
    if (await backendBlobStillPresent(source.url, clientIp)) return { buffer: null };
    rememberMissingBlob(source.id);
    return 'missing';
}

/** Blob confermati presenti dal backend da poco: per un minuto una copia già in cache si serve senza
 *  richiederglielo. È il ritardo massimo con cui un blob cancellato smette di uscire dalla cache del Node.
 *  Limitata (le voci più vecchie escono per prime). */
const presentBlobs = new BoundedTtlSet(60_000, 5000);
const PROBE_TIMEOUT_MS = 3000;

/** Il blob all'indirizzo `path` c'è ancora? Si chiede al backend con `If-None-Match: *`, che risponde
 *  304 senza corpo se c'è e 404 se è stato cancellato. Solo un «non c'è» del backend dà `false`: con il
 *  backend irraggiungibile o in errore la copia già fatta resta servibile. */
async function backendBlobStillPresent(path: string, clientIp?: string): Promise<boolean> {
    if (presentBlobs.has(path)) return true;
    try {
        // Tetto breve: con il backend lento la copia in cache esce comunque, invece di aspettare tutto il timeout del proxy.
        const response = await backendFetch(path, { clientIp, timeoutMs: PROBE_TIMEOUT_MS, headers: { 'if-none-match': '*' } });
        await response.body?.cancel();
        if (isDefinitiveMissing(response.status)) { presentBlobs.forget(path); return false; }
        if (response.status === 304 || response.ok) presentBlobs.remember(path);
        return true;
    } catch {
        return true;
    }
}
