import { DOCUMENT, Injectable, inject } from '@angular/core';
import { ApiClient, ApiError } from './base-api.service';
import { injectIsBrowser } from '../utils/platform';

/** Logout con effetto sul server (`POST /session/logout`): il login di questo dispositivo smette di valere anche lì e il cookie sparisce, gli altri restano. */
@Injectable({ providedIn: 'root' })
export class SessionLogoutService extends ApiClient {
    private readonly isBrowser = injectIsBrowser();
    private readonly view = inject(DOCUMENT).defaultView;
    private waitingOnline = false;
    private retryTimer: ReturnType<typeof setTimeout> | null = null;
    /** Tentativi falliti di fila: l'attesa raddoppia da 15 secondi fino a 5 minuti. */
    private failures = 0;

    /** Toglie subito lo stato e avvisa il server, senza aspettare la risposta. Il cookie HttpOnly lo toglie solo il server: se la
     *  richiesta non arriva (offline, server giù) il logout resta in sospeso e si riprova a tempo, al ritorno della rete e alla prossima apertura. */
    logout(): void {
        const loggedIn = this.sessionState.isLoggedIn();
        this.sessionState.clear();
        if (loggedIn) this.sendLogout();
    }

    /** Riprova un logout rimasto in sospeso; chiamato all'avvio da `EngineAuthService.restoreSession`. */
    resumePending(): void {
        if (this.sessionState.logoutPending) this.sendLogout();
    }

    private sendLogout(): void {
        if (this.retryTimer !== null) { clearTimeout(this.retryTimer); this.retryTimer = null; }
        this.sessionState.setLogoutPending(true);
        // Fuori dall'interceptor degli errori: un 401 qui (sessione già respinta) non è un avviso di sessione scaduta.
        this.api_post<void>('session/logout', {}, { intercept: false }).then(() => this.done(), (err: unknown) => {
            // 401/403: il cookie non vale già più, non c'è niente da chiudere.
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) { this.done(); return; }
            const view = this.view;
            if (!this.isBrowser || !view) return;
            // Server giù a rete accesa: l'evento `online` non arriva, quindi si riprova anche a tempo.
            const delay = Math.min(15_000 * 2 ** this.failures++, 300_000);
            this.retryTimer = setTimeout(() => { this.retryTimer = null; this.resumePending(); }, delay);
            if (!this.waitingOnline) {
                this.waitingOnline = true;
                view.addEventListener('online', () => { this.waitingOnline = false; this.resumePending(); }, { once: true });
            }
        });
    }

    private done(): void {
        this.failures = 0;
        this.sessionState.setLogoutPending(false);
    }
}
