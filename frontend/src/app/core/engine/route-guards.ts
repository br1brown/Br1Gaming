import { CanActivateFn, CanDeactivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { ContestoSito } from '../../site';
import { environment } from '../../../environments/environment';
import { NotificationService } from './services/notification.service';
import { SessionStateService } from './services/session-state.service';
import { TranslateService } from './services/translate.service';
import { LeaveGuardService } from './services/leave-guard.service';
import { loginQueryParams } from './login-return';
import { requiredRoles, sessionRoles } from './utils/session-roles';

/** Prima di lasciare una pagina foglia (link navbar, [appPage], back del browser): chiede a
 *  `LeaveGuardService` se c'è qualcosa di non salvato e cosa farne. Messo su ogni rotta foglia
 *  da `routing.ts`; senza registrati risponde subito `true`. */
export const leaveGuard: CanDeactivateFn<unknown> = () => inject(LeaveGuardService).canLeave();

/**
 * GUARD DI AUTENTICAZIONE — protegge le route con `requiresAuth: true`.
 * Se l'utente non è loggato: al login (se configurato); senza login, alla pagina d'errore 401 al primo ingresso,
 * una modale di errore navigando dentro il sito.
 */
export const authGuard: CanActivateFn = (route, state) => {
    const sessionState = inject(SessionStateService);
    const router = inject(Router);
    const notification = inject(NotificationService);
    const translate = inject(TranslateService);

    if (sessionState.isLoggedIn()) {
        return true; // loggato: nessun blocco, il resto della funzione non gira nemmeno.
    }

    // La lingua della pagina cercata, non `currentLang()`: i guard girano prima del resolver di lingua,
    // e su un deep-link a /en/… lo stato è ancora quello del bootstrap.
    const lang = (route.data['lang'] as string | undefined) ?? environment.defaultLang;

    const redirectPage = ContestoSito.config.loginPage; // PageType della pagina di login, se configurata in site.ts.
    if (redirectPage != null) {
        const path = ContestoSito.getPath(redirectPage, lang); // path del login NELLA lingua della pagina target.
        if (path) {
            return router.createUrlTree([path], {
                // Il ritorno (letto da loginReturnTarget()), il PageType come ripiego e il motivo, che fa mostrare alla
                // pagina di login l'avviso inline "richiesto login".
                queryParams: loginQueryParams(state.url, lang, route.data['pageType']),
            });
        }
    }

    // Nessuna pagina di login. Al primo ingresso (indirizzo aperto a mano, link da fuori, ricarica) non c'è una
    // pagina di partenza su cui restare: bloccare lascerebbe la pagina vuota, quindi si va alla pagina d'errore 401.
    if (!router.navigated) return router.createUrlTree(['/error/401']);

    // Navigando dentro il sito si resta sulla pagina di partenza, e il messaggio esce nella sua lingua.
    // Cambiarla qui lascerebbe la lingua cambiata dopo una navigazione respinta.
    notification.error(
        translate.translate('errore401Titolo'),
        translate.translate('errore401Descrizione')
    );
    return false; // blocca la navigazione, l'utente resta sulla pagina di partenza.
};

/** GUARD DI RUOLO — su `requiresRole`, dopo `authGuard`: passa chi ha almeno uno dei ruoli in `roles` del payload di sessione,
 *  gli altri vanno a `/error/403`. Un `requiresRole` malformato o un `roles` che non è un array non fanno passare nessuno. */
export const roleGuard: CanActivateFn = (route) => {
    const declared: unknown = route.data['requiresRole'];
    if (declared === undefined) return true; // la rotta non chiede un ruolo
    // Chiuso nel dubbio: un `requiresRole` presente ma senza nemmeno un ruolo valido (dato malformato) non apre la pagina.
    const required = requiredRoles(declared);
    if (!required) return inject(Router).createUrlTree(['/error/403']);

    // Solo `roles` del payload (utils/session-roles.ts, la stessa regola di menu e `injectHasRole`).
    const roles = sessionRoles(inject(SessionStateService).session<unknown>());
    return required.some(r => roles.includes(r)) ? true : inject(Router).createUrlTree(['/error/403']);
};
