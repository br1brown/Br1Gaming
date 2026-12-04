/** Recupero di un'immagine blob dal backend, lato server — condiviso da `og-preview.ts`
 *  (`OgImageRef.blobGuid`) e `cdn-asset.ts` (icona di brand dinamica). `blob/{guid}` è la
 *  convenzione di `EngineBlobController` (Engine, `sealed`): override in `configSEO.resolveBlobImageUrl`. */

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
