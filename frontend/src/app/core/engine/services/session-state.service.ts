import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import type { SessionState } from '../dto/auth.dto';
import { injectIsBrowser } from '../utils/platform';
import { CookieConsentService } from './cookie-consent.service';

/** Stato della sessione nel browser: payload di sessione e scadenza, come li restituisce il backend al login e al rinnovo.
 *  Il token non passa di qui: sta nel cookie HttpOnly, che il browser manda da sé e nessuno script legge. Lo stato si ricorda nella
 *  voce `sessione` di ENGINE_COOKIE_MAP, attraverso CookieConsentService, per ridisegnare subito navbar e guard alla riapertura;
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
        if (!isSessionState(state) || state.expiresAt <= Date.now()) return false;

        this._rejected = false;
        this._logoutPending = false;   // il login nuovo sostituisce il cookie: niente più da chiudere
        this._state.set(state);
        this.stored = JSON.stringify(state);

        this.storage.set('sessione', this.stored);   // Technical: nessun consenso da chiedere

        this.scheduleExpiration(state.expiresAt, this.stored);
        return true;
    }

    /** Toglie lo stato (memoria e voce `sessione`) e ferma il timer di scadenza. `'rejected'`: il server ha respinto la sessione
     *  (revocata), e chi avvisa della scadenza lo tratta come tale invece che come un logout. */
    clear(reason: 'logout' | 'rejected' = 'logout'): void {
        this._rejected = reason === 'rejected';
        this.discard(false);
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
        if (this.expirationTimer !== null) {
            clearTimeout(this.expirationTimer);
            this.expirationTimer = null;
        }
    }

    /** Svuota lo stato in memoria e ferma il timer. Con `onlyIfOwn`, toglie dallo storage solo la sessione di questa scheda
     *  (non un login più recente fatto in un'altra). */
    private discard(onlyIfOwn: boolean): void {
        const own = this.stored;
        this._state.set(null);
        this.stored = null;
        if (this.expirationTimer !== null) {
            clearTimeout(this.expirationTimer);
            this.expirationTimer = null;
        }
        if (!onlyIfOwn || this.storage.get('sessione') === own) this.storage.remove('sessione');
    }

    /** Pianifica il logout automatico, ricorsivo per superare il limite di `setTimeout` a 32 bit (~24 giorni). */
    private scheduleExpiration(expiration: number, expected: string): void {
        if (!this.isBrowser) return; // I timer di scadenza non servono in SSR
        if (this.expirationTimer !== null) clearTimeout(this.expirationTimer);
        if (this.stored !== expected) return;

        const delay = expiration - Date.now();
        if (delay <= 0) { this.discard(true); return; }

        const nextDelay = Math.min(delay, 2147483647);
        this.expirationTimer = setTimeout(() => {
            // Un callback già accodato per una sessione precedente non deve scollegare un login più recente.
            if (this.stored !== expected) return;
            if (expiration <= Date.now()) {
                this.discard(true);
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
