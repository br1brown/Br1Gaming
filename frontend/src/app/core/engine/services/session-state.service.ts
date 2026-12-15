import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import type { SessionState } from '../dto/auth.dto';
import { injectIsBrowser } from '../utils/platform';
import { CookieConsentService } from './cookie-consent.service';

/** Il ritardo più lungo che `setTimeout` accetta (2^31 - 1 ms, circa 24,8 giorni): oltre, il browser lo tratta come 0 e il timer
 *  scatta subito. Chi pianifica una scadenza più lontana spezza l'attesa in tratti di questa lunghezza. */
export const MAX_TIMEOUT_MS = 2_147_483_647;

/** Stato della sessione nel browser: payload di sessione e scadenza, come li restituisce il backend al login e al rinnovo.
 *  Il token non passa di qui: sta nel cookie HttpOnly, che il browser manda da sé e nessuno script legge. Lo stato si ricorda nella
 *  voce `sessione` di ENGINE_CONSENT_MAP, attraverso CookieConsentService, per ridisegnare subito navbar e guard alla riapertura;
 *  non autentica niente, e il primo 401 lo toglie. Nessun import verso api/auth/base-api, per non chiudere il ciclo api → base-api → auth → api. */
@Injectable({ providedIn: 'root' })
export class SessionStateService implements OnDestroy {
    private readonly isBrowser = injectIsBrowser();
    private readonly storage = inject(CookieConsentService);

    private readonly _state = signal<SessionState | null>(null);

    /** Lo stato com'è scritto nella voce `sessione`: dice se contiene ancora la sessione di questa scheda. */
    private stored: string | null = null;

    // Riferimento al timer per il logout automatico alla scadenza della sessione
    private expirationTimer: ReturnType<typeof setTimeout> | null = null;

    /** `true` se l'ultima sessione è stata tolta perché il server l'ha respinta (401): non un logout voluto. */
    private _rejected = false;

    /** Un logout che il server non ha ancora ricevuto: il cookie HttpOnly lo toglie solo lui. */
    private _logoutPending = false;

    /** Cresce a ogni sessione tolta (logout, scadenza, 401, logout da un'altra scheda): chi aspetta una risposta partita prima
     *  (verifica, rinnovo) la confronta per non ridare vita a una sessione chiusa nel frattempo. */
    private _epoch = 0;

    /** Smette di seguire la voce `sessione` scritta dalle altre schede. */
    private readonly unwatch: () => void;

    constructor() {
        // Login, logout e rinnovo in un'altra scheda arrivano dalla voce `sessione`: navbar, guard e avvisi di scadenza la seguono anche qui.
        this.unwatch = this.storage.watch('sessione', () => this.syncFromStorage());
    }

    readonly isLoggedIn = computed(() => this._state() !== null);
    /** Scadenza della sessione (ms): per chi deve avvisare prima che scada (SessionExpiryNoticeService). `null` senza sessione. */
    readonly expiresAt = computed(() => this._state()?.expiresAt ?? null);

    /** Payload di sessione, tipizzato dal progetto (`sessionState.session<SessionInfo>()`, rispecchia il record C#). Reattivo. */
    session<T>(): T | null {
        return (this._state()?.session as T | undefined) ?? null;
    }

    /** Salva lo stato restituito da login, rinnovo o «esci dagli altri dispositivi». Uno stato malformato o già scaduto
     *  non sostituisce una sessione valida già attiva (anche se salvata da un'altra scheda): `false`. */
    store(state: unknown): boolean {
        if (!this.adopt(state)) return false;
        this.storage.set('sessione', this.stored!);   // Technical: nessun consenso da chiedere
        return true;
    }

    /** Numero della sessione corrente (vedi `_epoch`): se cambia fra l'invio di una richiesta e la risposta, la sessione è stata tolta nel frattempo. */
    get epoch(): number {
        return this._epoch;
    }

    /** Toglie lo stato (memoria e voce `sessione`) e ferma il timer di scadenza. `'rejected'`: il server ha respinto la sessione
     *  (revocata), e chi avvisa della scadenza lo tratta come tale invece che come un logout. */
    clear(reason: 'logout' | 'rejected' = 'logout'): void {
        this._rejected = reason === 'rejected';
        this.discard('any');
    }

    /** `true` se la sessione appena tolta è stata respinta dal server (`clear('rejected')`); torna `false` al login successivo. */
    get rejected(): boolean {
        return this._rejected;
    }

    /** `true` se un logout aspetta ancora la conferma del server (offline al momento dell'uscita). */
    get logoutPending(): boolean {
        return this._logoutPending;
    }

    /** Segna (o toglie) il logout in sospeso, anche nella voce `sessione`: si riprova alla prossima apertura del sito. */
    setLogoutPending(pending: boolean): void {
        this._logoutPending = pending;
        if (this._state() !== null) return;   // con una sessione attiva la voce tiene lei
        if (pending) this.storage.set('sessione', LOGOUT_PENDING);
        else if (this.storage.get('sessione') === LOGOUT_PENDING) this.storage.remove('sessione');
    }

    /** Rilegge lo stato salvato, in modo sincrono: i guard della prima navigazione lo vedono già. */
    restore(): void {
        if (!this.isBrowser) return;
        const raw = this.storage.get('sessione');
        if (!raw) return;
        if (raw === LOGOUT_PENDING) { this._logoutPending = true; return; }
        let state: unknown = null;
        try { state = JSON.parse(raw); } catch { }
        if (!this.store(state)) this.storage.remove('sessione');
    }

    /** Ferma il timer alla distruzione del servizio senza toccare lo storage. */
    ngOnDestroy(): void {
        this.stopTimer();
        this.unwatch();
    }

    /** Prende uno stato valido in memoria (senza scriverlo nella voce `sessione`) e ne pianifica la scadenza. */
    private adopt(state: unknown): state is SessionState {
        if (!isSessionState(state) || state.expiresAt <= Date.now()) return false;
        this._rejected = false;
        this._logoutPending = false;   // il login nuovo sostituisce il cookie: niente più da chiudere
        this._state.set(state);
        this.stored = JSON.stringify(state);
        this.scheduleExpiration(state.expiresAt, this.stored);
        return true;
    }

    /** La voce `sessione` è cambiata in un'altra scheda: login o rinnovo → lo stesso stato qui; tolta (logout, 401, scadenza) → via anche qui,
     *  come un logout (l'altra scheda ha già avvisato e chiamato il server). Non riscrive la voce: è già quella. */
    private syncFromStorage(): void {
        const raw = this.storage.get('sessione');
        if (raw === this.stored) return;
        let state: unknown = null;
        if (raw && raw !== LOGOUT_PENDING) { try { state = JSON.parse(raw); } catch { } }
        if (this.adopt(state)) return;
        if (this._state() === null) return;
        this._rejected = false;
        this.discard('none');
    }

    /** Svuota lo stato in memoria e ferma il timer. Nella voce `sessione`: `'any'` la toglie, `'own'` solo se è ancora la sessione
     *  di questa scheda (non un login più recente fatto in un'altra), `'none'` la lascia (è già cambiata da sé, in un'altra scheda). */
    private discard(storage: 'own' | 'any' | 'none'): void {
        const own = this.stored;
        this._state.set(null);
        this.stored = null;
        this._epoch++;
        this.stopTimer();
        if (storage === 'any' || (storage === 'own' && this.storage.get('sessione') === own)) this.storage.remove('sessione');
    }

    private stopTimer(): void {
        if (this.expirationTimer === null) return;
        clearTimeout(this.expirationTimer);
        this.expirationTimer = null;
    }

    /** Pianifica il logout automatico, ricorsivo per superare il limite di `setTimeout` a 32 bit (~24 giorni). */
    private scheduleExpiration(expiration: number, expected: string): void {
        if (!this.isBrowser) return; // I timer di scadenza non servono in SSR
        this.stopTimer();
        if (this.stored !== expected) return;

        const delay = expiration - Date.now();
        if (delay <= 0) { this.discard('own'); return; }

        const nextDelay = Math.min(delay, MAX_TIMEOUT_MS);
        this.expirationTimer = setTimeout(() => {
            // Un callback già accodato per una sessione precedente non deve scollegare un login più recente.
            if (this.stored !== expected) return;
            if (expiration <= Date.now()) {
                this.discard('own');
                return;
            }
            this.scheduleExpiration(expiration, expected);
        }, nextDelay);
    }
}

/** Valore della chiave `sessione` per un logout che il server non ha ancora ricevuto. */
const LOGOUT_PENDING = '{"uscita":true}';

/** Forma restituita dal backend (`SessionState` in C#): un payload oggetto e una scadenza numerica. */
function isSessionState(value: unknown): value is SessionState {
    if (typeof value !== 'object' || value === null) return false;
    const { session, expiresAt } = value as Partial<SessionState>;
    return typeof session === 'object' && session !== null && typeof expiresAt === 'number' && Number.isFinite(expiresAt);
}
