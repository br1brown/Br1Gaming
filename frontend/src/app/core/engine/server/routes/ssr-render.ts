import type { NextFunction, Request, Response } from 'express';
import { Readable, type Transform, pipeline } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { randomBytes } from 'node:crypto';
import type { AngularNodeAppEngine } from '@angular/ssr/node';
import { classifyPagePath } from '../page-status';
import { cspFor } from '../security-headers';
import { injectCspNonceIntoAppRoot } from '../csp';
import { filtraHeadPaginaErrore } from '../error-head';
import { CacheControl } from '../http-cache';
import type { SsrRequestContext } from '../request-context';
import { ensureLegalVersionsWatch } from '../legal-identity';

/** Header della risposta di Angular che il server decide da sé: cache, CSP (col nonce), lunghezza (il corpo può essere
 *  filtrato) e cookie (a parte: l'iterazione di `Headers` ne dà una voce per cookie, e `setHeader` terrebbe l'ultima). */
const OWN_HEADERS = new Set(['cache-control', 'content-security-policy', 'content-length', 'set-cookie']);

/** Catch-all: rendering delle pagine tramite Angular SSR. Lo status lo decide il server (`classifyPagePath`), la CSP porta
 *  un nonce per risposta (in produzione; in sviluppo `devMode`, 'unsafe-inline'), e una pagina d'errore esce con l'`<head>`
 *  filtrato e fuori dall'indice. */
export function ssrRenderHandler(angularApp: AngularNodeAppEngine, devMode: boolean) {
    return async (request: Request, response: Response, next: NextFunction): Promise<void> => {
        const nonce = devMode ? null : randomBytes(16).toString('base64url');
        // Nel dev server (che non passa da runStartupChecks) le date delle pagine legali partono dalla prima richiesta.
        ensureLegalVersionsWatch();

        try {
            const context: SsrRequestContext = { nonce: nonce ?? undefined, clientIp: request.ip };
            const renderedResponse = await angularApp.handle(request, context);
            if (!renderedResponse) { next(); return; }

            // Un redirect di Angular (es. `/error` → `error/500`) esce com'è: forzarne lo status lo renderebbe una pagina
            // d'errore senza corpo né `Location` seguito.
            const isRedirect = renderedResponse.status >= 300 && renderedResponse.status < 400;
            const page = classifyPagePath(request.path);
            const seoStatus = isRedirect ? null : page.status;
            response.status(seoStatus ?? renderedResponse.status);
            // 503 = "adesso no, riprova": Retry-After è l'indicazione che crawler e client si aspettano
            // con quello status (RFC 9110 §10.2.3); per gli altri codici d'errore non è definito.
            if (seoStatus === 503) response.setHeader('Retry-After', '60');
            // Una pagina d'errore (rotta solo-client: il guscio di index.html) non va indicizzata e non dichiara anteprima,
            // canonico né descrizione del sito: il suo <head> si filtra prima di uscire.
            const paginaErrore = seoStatus !== null && seoStatus >= 400;
            response.setHeader('Cache-Control', CacheControl.revalidate);

            // Header noindex per pagine protette o escluse da SEO
            if (paginaErrore || page.noindex) {
                response.setHeader('X-Robots-Tag', 'noindex, nofollow');
            }

            // Inoltra gli header Angular, escludendo quelli che gestiamo noi
            renderedResponse.headers.forEach((value, key) => {
                if (!OWN_HEADERS.has(key.toLowerCase())) response.setHeader(key, value);
            });
            const cookies = renderedResponse.headers.getSetCookie();
            if (cookies.length > 0) response.append('Set-Cookie', cookies);

            // CSP con il nonce di questa risposta (prod) o 'unsafe-inline' (dev).
            const csp = cspFor(nonce, true);
            if (csp) response.setHeader('Content-Security-Policy', csp);

            if (renderedResponse.body) {
                // Il `ReadableStream` di `fetch` e quello di `node:stream/web` sono lo stesso oggetto a runtime, con due tipi.
                const stream = Readable.fromWeb(renderedResponse.body as NodeReadableStream<Uint8Array>);
                // pipeline chiude tutti gli stream al primo errore (risposta compresa) e alla chiusura del
                // client: si logga l'errore, non il client che se ne va (ERR_STREAM_PREMATURE_CLOSE).
                const done = (err: NodeJS.ErrnoException | null): void => {
                    if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
                        console.error('[SSR stream]', `requestId=${response.locals['requestId']}`, err);
                    }
                };
                // Propaga il nonce al bootstrap client (RenderMode.Client, requiresAuth, navigazioni
                // successive): senza, gli <style> di encapsulation restano bloccati da style-src-elem.
                const filtri: Transform[] = [
                    ...(paginaErrore ? [filtraHeadPaginaErrore()] : []),
                    ...(nonce ? [injectCspNonceIntoAppRoot(nonce)] : []),
                ];
                pipeline([stream, ...filtri, response], done);
            } else {
                response.end();
            }
        } catch (err) {
            next(err);
        }
    };
}
