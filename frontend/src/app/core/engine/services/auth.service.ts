import { afterNextRender, computed, inject, Injectable, signal, type Signal } from '@angular/core';
import type { LoginRequest, LoginResult } from '../dto/auth.dto';
import { hasAnyRole } from '../utils/session-roles';
import { ApiError, BaseApiService } from './base-api.service';
import { SessionLogoutService } from './session-logout.service';

/** Esito di un'azione di autenticazione: l'errore è già tradotto, pronto da mostrare sotto il form. */
export interface AuthOutcome {
    valid: boolean;
    error?: string;
}

/**
 * Autenticazione dell'Engine: login, logout, sessione e ruoli. Il login va a `POST auth/login` (controller di progetto);
 * lo stato sta in `TokenService`. Le altre azioni sugli account (cambio o recupero della password) sono del progetto, che
 * dalla sottoclasse salva un token nuovo con `this.tokenService.store(token)`.
 *
 * Generico sul payload di sessione, che è del progetto: `core/services/auth.service.ts` lo estende con `SessionInfo`,
 * così il Dominio legge `auth.session()?.displayName` tipizzato. L'Engine usa questa classe e legge solo `roles`.
 */
@Injectable({ providedIn: 'root' })
export class EngineAuthService<S = unknown> extends BaseApiService {
    private readonly sessionLogout = inject(SessionLogoutService);

    /** Vero con un token valido salvato. In SSR sempre falso: la sessione vive nel browser. */
    readonly isLoggedIn = this.tokenService.isLoggedIn;
    readonly token = this.tokenService.token;
    /** Payload di sessione dal claim "session" del token, `null` senza login. Reattivo a login e logout. */
    readonly session = computed(() => this.tokenService.session<S>());

    /** Vero se la sessione ha almeno uno dei ruoli (basta uno). Reattivo; vale da subito, anche prima dell'idratazione:
     *  per mostrare qualcosa nella pagina usa `injectHasRole`, che aspetta il browser. */
    hasRole(roles: string | readonly string[]): boolean {
        return hasAnyRole(this.tokenService.session<unknown>(), roles);
    }

    /** Login: la chiamata è silenziosa, l'errore torna tradotto per stato HTTP. Successo → token salvato. */
    async login(request: LoginRequest): Promise<AuthOutcome> {
        try {
            const result = await this.api_post<LoginResult>('auth/login', request, { silent: true });
            // Un token che lo storage rifiuta (già scaduto, malformato) non è un login riuscito.
            if (result.valid && result.token && this.tokenService.store(result.token)) return { valid: true };
            return { valid: false, error: this.translate.translate('loginErroreGenerico') };
        } catch (err) {
            return { valid: false, error: this.mapError(err) };
        }
    }

    /** Termina la sessione, anche sul server (solo su questo dispositivo). */
    logout(): void {
        this.sessionLogout.logout();
    }

    /** Rilegge il token salvato in localStorage. */
    restoreSession(): void {
        this.tokenService.restore();
    }

    /** Traduce un ApiError nel messaggio inline del form di login: un 400 col motivo nel `detail` lo mostra, il resto per stato. */
    private mapError(err: unknown): string {
        if (err instanceof ApiError) {
            switch (err.status) {
                case 400:
                    return err.problem?.detail || this.translate.translate('loginErroreGenerico');
                case 401:
                case 403:
                    return this.translate.translate('loginErroreGenerico');
                case 429:
                    return this.translate.translate('errore429Descrizione');
                case 503:
                case 404:
                case 0:
                    return this.translate.translate('loginServizioNonDisponibile');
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
    const hydrated = signal(false);
    afterNextRender(() => hydrated.set(true));
    return computed(() => hydrated() && auth.hasRole(roles));
}
