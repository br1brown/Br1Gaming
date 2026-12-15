import { computed, inject, Injectable, type Signal } from '@angular/core';
import type { LoginRequest, SessionState } from '../dto/auth.dto';
import { hasAnyRole } from '../utils/session-roles';
import { ApiClient, ApiError, isAvailabilityError } from './base-api.service';
import { injectHydrated } from '../utils/platform';
import { SessionLogoutService } from './session-logout.service';
import { SessionRefreshService } from './session-refresh.service';

/** Esito di un'azione di autenticazione: l'errore è già tradotto, pronto da mostrare sotto il form. */
export interface AuthOutcome {
    valid: boolean;
    error?: string;
}

/**
 * Autenticazione dell'Engine: login, logout, sessione e ruoli. Il login va a `POST auth/login` (controller di progetto);
 * il token resta nel cookie HttpOnly e lo stato in `SessionStateService`. Le altre azioni sugli account (cambio o recupero della
 * password) sono del progetto, che dalla sottoclasse salva lo stato restituito con `this.sessionState.store(stato)`.
 *
 * Generico sul payload di sessione, che è del progetto: `core/services/auth.service.ts` lo estende con `SessionInfo`,
 * così il Dominio legge `auth.session()?.displayName` tipizzato. L'Engine usa questa classe e legge solo `roles`.
 */
@Injectable({ providedIn: 'root' })
export class EngineAuthService<S = unknown> extends ApiClient {
    private readonly sessionLogout = inject(SessionLogoutService);
    private readonly sessionRefresh = inject(SessionRefreshService);

    /** Vero con una sessione attiva. In SSR sempre falso: la sessione vive nel browser. */
    readonly isLoggedIn = this.sessionState.isLoggedIn;
    /** Payload di sessione (il `SessionInfo` del backend), `null` senza login. Reattivo a login e logout. */
    readonly session = computed(() => this.sessionState.session<S>());

    /** Vero se la sessione ha almeno uno dei ruoli (basta uno). Reattivo; vale da subito, anche prima dell'idratazione:
     *  per mostrare qualcosa nella pagina usa `injectHasRole`, che aspetta il browser. */
    hasRole(roles: string | readonly string[]): boolean {
        return hasAnyRole(this.sessionState.session<unknown>(), roles);
    }

    /** Login: la chiamata è silenziosa, l'errore torna tradotto per stato HTTP. Successo → cookie dal server, stato salvato. */
    async login(request: LoginRequest): Promise<AuthOutcome> {
        try {
            const state = await this.api_post<SessionState>('auth/login', request, { silent: true });
            // Uno stato che lo storage rifiuta (già scaduto, malformato) non è un login riuscito.
            if (this.sessionState.store(state)) return { valid: true };
            return { valid: false, error: this.translate.translate('loginErroreGenerico') };
        } catch (err) {
            return { valid: false, error: this.mapError(err) };
        }
    }

    /** Termina la sessione, anche sul server (solo su questo dispositivo). */
    logout(): void {
        this.sessionLogout.logout();
    }

    /** Rilegge lo stato della sessione salvato, in modo sincrono per i guard, poi lo fa confermare al server; riprova un logout
     *  che il server non aveva ricevuto. */
    restoreSession(): void {
        this.sessionState.restore();
        if (this.sessionState.isLoggedIn()) void this.sessionRefresh.verify();
        this.sessionLogout.resumePending();
    }

    /** Traduce un ApiError nel messaggio inline del form di login: un 400 col motivo nel `detail` lo mostra, il resto per stato. */
    private mapError(err: unknown): string {
        if (err instanceof ApiError) {
            // Backend giù o irraggiungibile (anche 502/504 dal proxy SSR), o l'endpoint di login che manca: il servizio non c'è.
            if (isAvailabilityError(err.status) || err.status === 404) return this.translate.translate('loginServizioNonDisponibile');
            switch (err.status) {
                case 400:
                    return err.problem?.detail || this.translate.translate('loginErroreGenerico');
                case 401:
                case 403:
                    return this.translate.translate('loginErroreGenerico');
                case 429:
                    return this.translate.translate('errore429Descrizione');
            }
        }
        return this.translate.translate('erroreImprevisto');
    }
}

/**
 * Vero se chi legge ha almeno uno dei ruoli, per mostrare o nascondere qualcosa nella pagina («Modifica» solo all'admin).
 * Falso finché la pagina non è attiva nel browser: la sessione vive lì, e il server, che non la vede, disegna la pagina
 * da visitatore. Così l'idratazione trova la stessa pagina e il bottone compare subito dopo. Va chiamato in un
 * injection context (campo o costruttore di un componente).
 *
 * Non è una protezione: il controllo vero resta quello del backend (`[Authorize(Roles = …)]`).
 */
export function injectHasRole(roles: string | readonly string[]): Signal<boolean> {
    const auth = inject(EngineAuthService);
    const hydrated = injectHydrated();
    return computed(() => hydrated() && auth.hasRole(roles));
}
