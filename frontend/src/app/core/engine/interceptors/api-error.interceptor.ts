import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { NotificationService } from '../services/notification.service';
import { SessionStateService } from '../services/session-state.service';
import { API_NOTIFY, ApiError, apiErrorMessageKeys, extractProblemDetails, isAvailabilityError } from '../services/base-api.service';
import { injectIsBrowser } from '../utils/platform';

/** Per le richieste marcate "gestite" ({@link API_NOTIFY}) normalizza l'errore in `ApiError` e, se
 *  non `silent`, avvisa via NotificationService; le richieste non marcate passano intatte. */
export const apiErrorInterceptor: HttpInterceptorFn = (req, next) => {
    const mode = req.context.get(API_NOTIFY);
    if (mode === null) return next(req);

    const notify = inject(NotificationService);
    const sessionState = inject(SessionStateService);
    // La richiesta parte col cookie di una sessione: un 401 vuol dire che il server non la riconosce più.
    const withSession = sessionState.isLoggedIn();
    const router = inject(Router);
    const isBrowser = injectIsBrowser();
    return next(req).pipe(
        catchError((error: unknown) => {
            if (!(error instanceof HttpErrorResponse)) return throwError(() => error);

            // Il server ha respinto la sessione (revocata dopo DELETE /me/data o un logout con
            // effetto sul server, scaduta): tenerla lascerebbe navbar e guard convinti di una sessione
            // che non c'è più, con una modale a ogni chiamata. Via subito, marcato come respinto:
            // SessionExpiryNoticeService lo tratta come una scadenza (avviso e ritorno al login), non come un logout. Le altre schede
            // la tolgono quando sparisce la voce `sessione` (SessionStateService), come un logout: l'avviso lo dà questa.
            // Partita con una sessione (anche se un'altra chiamata in volo l'ha già tolta): l'avviso di scadenza basta, niente modale 401.
            const sessionRejected = error.status === 401 && withSession;
            if (sessionRejected && sessionState.isLoggedIn()) sessionState.clear('rejected');

            const problem = extractProblemDetails(error.error);
            // Niente modale quando sarebbe un doppione: offline (lo dice già OfflineBannerComponent),
            // un problema di disponibilità durante una navigazione (la pagina "Riprova" lo dice già)
            // o una sessione respinta (lo dice l'avviso di scadenza).
            const offline = error.status === 0 && isBrowser && navigator.onLine === false;
            const pageWillSayIt = isAvailabilityError(error.status) && router.currentNavigation() !== null;
            if (mode && !offline && !pageWillSayIt && !sessionRejected) {
                /* try/catch: degrado grazioso se la NotificationService non riesce a mostrare
                   l'errore (es. SweetAlert2 non ancora caricato) — non blocca il flusso. */
                try {
                    notify.handleApiError(error.status, problem, apiErrorMessageKeys(error.status, problem !== null));
                } catch {
                    console.error('[API Error]', error.status, error.message);
                }
            }
            return throwError(() => new ApiError(error.status, problem));
        }),
    );
};
