import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, InjectionToken } from '@angular/core';
import { throwError, timeout } from 'rxjs';

/** Millisecondi entro cui una richiesta fatta durante il render sul server deve rispondere. Fornito da
 *  app.config.server.ts (`PROXY_TIMEOUT_MS`, lo stesso tetto del proxy `/api`); null nel browser, dove
 *  decide il browser. */
export const SSR_REQUEST_TIMEOUT = new InjectionToken<number | null>(
    'SsrRequestTimeout', { providedIn: 'root', factory: () => null }
);

/** Sul server una risposta che non arriva terrebbe ferma la pagina senza limite: scaduto il tetto, la
 *  richiesta fallisce come un 504 del gateway, e chi la gestisce la tratta come ogni problema di
 *  disponibilità (pagina d'errore con «Riprova»). Va dopo `apiErrorInterceptor`, che così vede il 504. */
export const ssrTimeoutInterceptor: HttpInterceptorFn = (req, next) => {
    const ms = inject(SSR_REQUEST_TIMEOUT);
    if (ms === null) return next(req);
    return next(req).pipe(timeout({
        // `each`, non `first`: il primo evento (Sent) parte subito, il tetto vale fino alla risposta.
        each: ms,
        with: () => throwError(() => new HttpErrorResponse({ status: 504, statusText: 'Gateway Timeout', url: req.urlWithParams })),
    }));
};
