import { STATUS_CODES } from 'node:http';
import type { Response } from 'express';
import { CacheControl } from './http-cache';

/** Una risposta d'errore del server Node nello stesso formato del backend: ProblemDetails (RFC 9457) in
 *  `application/problem+json`, `title` la frase standard dello status, `detail` in italiano come i messaggi del log.
 *  `noStore` per un errore transitorio, che una cache non deve ricordare; `retryAfter` (secondi) per un 503 o un 429.
 *  Le rotte che non la usano rispondono senza corpo, e lo dicono accanto: il loro client (un `@font-face`, un crawler)
 *  un corpo non lo legge. */
export function sendProblem(res: Response, status: number, detail: string, options: { noStore?: boolean; retryAfter?: number } = {}): void {
    if (options.noStore) res.setHeader('Cache-Control', CacheControl.none);
    if (options.retryAfter !== undefined) res.setHeader('Retry-After', String(options.retryAfter));
    res.status(status).type('application/problem+json').send(JSON.stringify({ status, title: STATUS_CODES[status] ?? 'Error', detail }));
}

/** Il backend non ha risposto a una richiesta che ne aveva bisogno (un blob da scaricare): 503 senza cache, che browser e
 *  crawler riprovano, e non un 404 che ricorderebbero come «niente immagine». */
export function sendBackendUnreachable(res: Response): void {
    sendProblem(res, 503, 'Il backend non ha risposto: riprova fra poco.', { noStore: true, retryAfter: 60 });
}
