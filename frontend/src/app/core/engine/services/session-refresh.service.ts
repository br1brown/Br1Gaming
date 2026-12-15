import { Injectable } from '@angular/core';
import type { SessionState } from '../dto/auth.dto';
import { ApiError, ApiClient } from './base-api.service';

/** Esito del rinnovo: `ok` sessione prolungata, `limit` tetto di durata raggiunto (serve un nuovo login), `error` il resto (rete, server). */
export type SessionRefreshOutcome = 'ok' | 'limit' | 'error';

/** Rinnovo della sessione (`POST /session/refresh`): il «Resta connesso» dell'avviso di scadenza. Un token nuovo nel cookie con gli stessi dati, una nuova scadenza,
 *  mai oltre il tetto di sessione (`MaxSessionSeconds`: `ExpirationSeconds + 10 × (ExpirationSeconds − 120 s)`, al massimo 20 ore) dal login. Il nuovo stato sostituisce il vecchio in `SessionStateService`, e chi ne ascolta la scadenza si ripianifica da solo. */
@Injectable({ providedIn: 'root' })
export class SessionRefreshService extends ApiClient {
    /** Chiede al server lo stato della sessione del cookie (`GET /session`, senza rinnovarla) e lo sostituisce a quello ricordato.
     *  Un 401 (cookie cancellato, scaduto o revocato, stato contraffatto) lo toglie l'interceptor come una sessione respinta. */
    async verify(): Promise<void> {
        const epoch = this.sessionState.epoch;
        try {
            const state = await this.api_get<SessionState>('session', undefined, { silent: true });
            // Sessione tolta mentre la risposta era in viaggio (un logout): non la si riporta in vita.
            if (this.sessionState.epoch === epoch) this.sessionState.store(state);
        } catch { /* 401: già tolto dall'interceptor; rete o server giù: resta lo stato ricordato */ }
    }

    async refresh(): Promise<SessionRefreshOutcome> {
        const epoch = this.sessionState.epoch;
        try {
            const state = await this.api_post<SessionState>('session/refresh', {}, { silent: true });
            if (this.sessionState.epoch !== epoch) return 'error';   // logout nel frattempo: la sessione resta chiusa
            return this.sessionState.store(state) ? 'ok' : 'error';
        } catch (err) {
            return err instanceof ApiError && err.status === 403 ? 'limit' : 'error';
        }
    }
}
