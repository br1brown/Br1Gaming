/** Recupero di un'immagine blob dal backend, lato server — condiviso da `og-preview.ts`
 *  (`OgImageRef.blobGuid`) e `cdn-asset.ts` (icona di brand dinamica). `blob/{guid}` è la
 *  convenzione di `EngineBlobController` (Engine, `sealed`): override in `backend.blobUrl` di `site.ts`. */

import { serverEnv } from './server-env';

/** Percorso di default (ottimizzato, `webopt=true`) per un blob dato il GUID: i consumatori
 *  ridimensionano comunque, la piena risoluzione originale non serve. */
export function defaultBlobUrl(guid: string): string {
    return `blob/${encodeURIComponent(guid)}?webopt=true`;
}

/** Variante "raw" (senza `webopt`): ripiego se l'ottimizzata fallisce (es. formato non ricodificabile). */
export function defaultBlobUrlRaw(guid: string): string {
    return `blob/${encodeURIComponent(guid)}`;
}

/** Esito di {@link fetchBackendImage}: i byte, oppure `null` con `missing` vero se il backend ha risposto che
 *  l'immagine non c'è (4xx), falso se non ha risposto (irraggiungibile, timeout, 5xx, 408, 429). */
export interface BackendImage {
    buffer: Buffer | null;
    missing: boolean;
}

/** Recupera un'immagine dal backend lato server (stesso backend/API key del proxy `/api/*`, body
 *  binario). `clientIp` è l'IP del visitatore, se la richiesta ne ha uno: va al backend in
 *  `x-forwarded-for`, che limita le richieste per IP. Un 4xx è una risposta (blob inesistente,
 *  formato non ricodificabile); backend irraggiungibile, timeout e 5xx finiscono nel log,
 *  altrimenti diventerebbero un 404 muto. Il chiamante decide il fallback. */
/** Forma di un id di blob prima di chiederlo al backend: con la convenzione di serie lo slug di
 *  `EngineBlobController` (GUID senza trattini, estensione facoltativa); con `backend.blobUrl` (`personalizzato`) un id
 *  qualunque purché innocuo in un percorso. Un id d'altra forma non esiste, e il backend non lo vede. */
const DEFAULT_BLOB_SLUG = /^[0-9a-f]{32}(\.[A-Za-z0-9]{1,16})?$/i;
const SAFE_BLOB_ID = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;
export function blobIdValido(id: string, personalizzato: boolean): boolean {
    return (personalizzato ? SAFE_BLOB_ID : DEFAULT_BLOB_SLUG).test(id);
}

export async function fetchBackendImage(path: string, clientIp?: string): Promise<BackendImage> {
    try {
        const url = `${serverEnv.backend.origin}${path.startsWith('/') ? path : `/${path}`}`;
        const headers: Record<string, string> = { 'x-api-key': serverEnv.backend.apiKey };
        if (clientIp) headers['x-forwarded-for'] = clientIp;
        const response = await fetch(url, {
            headers,
            signal: AbortSignal.timeout(serverEnv.server.proxyTimeout),
        });
        if (response.status >= 500) console.warn(`[backend-blob] ${path}: HTTP ${response.status} dal backend`);
        // 408 e 429 sono 4xx ma dicono «non ora», non «non c'è».
        const missing = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
        if (!response.ok) return { buffer: null, missing };
        return { buffer: Buffer.from(await response.arrayBuffer()), missing: false };
    } catch (err) {
        console.warn(`[backend-blob] ${path}: backend non raggiunto`, err);
        return { buffer: null, missing: false };
    }
}

/** Blob confermati presenti dal backend da poco: per un minuto una copia già in cache si serve senza
 *  richiederglielo. È il ritardo massimo con cui un blob cancellato smette di uscire dalla cache del Node.
 *  Limitata (le voci più vecchie escono per prime). */
const PRESENT_TTL_MS = 60_000;
const PRESENT_MAX = 5000;
const PROBE_TIMEOUT_MS = 3000;
const presentBlobs = new Map<string, number>();

/** Il blob all'indirizzo `path` c'è ancora? Si chiede al backend con `If-None-Match: *`, che risponde
 *  304 senza corpo se c'è e 404 se è stato cancellato. Solo un «non c'è» del backend dà `false`: con il
 *  backend irraggiungibile o in errore la copia già fatta resta servibile. */
export async function backendBlobStillPresent(path: string, clientIp?: string): Promise<boolean> {
    const expiresAt = presentBlobs.get(path);
    if (expiresAt !== undefined && expiresAt > Date.now()) return true;
    try {
        const url = `${serverEnv.backend.origin}${path.startsWith('/') ? path : `/${path}`}`;
        const headers: Record<string, string> = { 'x-api-key': serverEnv.backend.apiKey, 'if-none-match': '*' };
        if (clientIp) headers['x-forwarded-for'] = clientIp;
        // Tetto breve: con il backend lento la copia in cache esce comunque, invece di aspettare tutto il timeout del proxy.
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(Math.min(serverEnv.server.proxyTimeout, PROBE_TIMEOUT_MS)) });
        await response.body?.cancel();
        const missing = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
        if (missing) { presentBlobs.delete(path); return false; }
        if (response.status === 304 || response.ok) {
            presentBlobs.delete(path);
            presentBlobs.set(path, Date.now() + PRESENT_TTL_MS);
            if (presentBlobs.size > PRESENT_MAX) presentBlobs.delete(presentBlobs.keys().next().value!);
        }
        return true;
    } catch {
        return true;
    }
}
