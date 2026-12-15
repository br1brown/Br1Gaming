import { serverEnv } from './server-env';

/** Chiamata diretta del server Node al backend (sitemap, security.txt, blob delle immagini): stesso backend e stessa
 *  chiave API del proxy `/api/*`, senza passare da lui perché questo codice gira già lato server. Un posto solo per gli
 *  header che ogni chiamata porta: un header nuovo (es. `x-request-id`, come fa il proxy) si aggiunge qui.
 *  - `clientIp`: l'IP del visitatore, se la richiesta ne ha uno; va al backend in `x-forwarded-for`, che limita le
 *    richieste per IP. Senza, il backend le conta come fatte dal server Node.
 *  - `timeoutMs`: di serie il timeout del proxy (`PROXY_TIMEOUT_MS`): senza, un backend che accetta la connessione ma non
 *    risponde mai lascerebbe la richiesta appesa. Un valore più alto del timeout del proxy non vale.
 *  - `headers`: header in più (es. `if-none-match`). */
export function backendFetch(path: string, options: { clientIp?: string; timeoutMs?: number; headers?: Record<string, string> } = {}): Promise<Response> {
    const url = `${serverEnv.backend.origin}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = { ...options.headers, 'x-api-key': serverEnv.backend.apiKey };
    if (options.clientIp) headers['x-forwarded-for'] = options.clientIp;
    const timeout = Math.min(options.timeoutMs ?? Infinity, serverEnv.server.proxyTimeout);
    return fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
}

/** Una risposta del backend che dice «non c'è», definitiva: un 4xx, tranne 408 e 429, che dicono «non ora». */
export function isDefinitiveMissing(status: number): boolean {
    return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
