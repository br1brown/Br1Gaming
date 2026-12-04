import { computed, Injectable, isDevMode, OnDestroy, signal } from '@angular/core';
import { injectIsBrowser } from '../utils/platform';

/** Conserva il token JWT (in localStorage): unica sorgente di verità sulla sessione attiva. Modulo foglia a sé (nessun import verso api/auth/base-api), separato da AuthService per non chiudere il ciclo api → base-api → auth → api. */
@Injectable({ providedIn: 'root' })
export class TokenService implements OnDestroy {
    /** Chiave nel Web Storage (`bearerToken` in ENGINE_COOKIE_MAP). */
    private static readonly STORAGE_KEY = 'bearerToken';

    // Identifica se il codice sta girando nel browser o sul server (SSR)
    private readonly isBrowser = injectIsBrowser();

    // Signal reattivo per lo stato del token
    private readonly _token = signal<string | null>(null);

    // Riferimento al timer per il logout automatico alla scadenza del token
    private expirationTimer: ReturnType<typeof setTimeout> | null = null;

    private readonly _expiresAt = signal<number | null>(null);

    /** `true` se l'ultima sessione è stata tolta perché il server ha respinto il token (401): non un logout voluto. */
    private _rejected = false;

    // Esposizione pubblica dei dati in sola lettura
    readonly token = this._token.asReadonly();
    readonly isLoggedIn = computed(() => this._token() !== null);
    /** Scadenza del token (`exp`, ms): per chi deve avvisare prima che scada (SessionExpiryNoticeService). `null` senza sessione. */
    readonly expiresAt = this._expiresAt.asReadonly();

    /** Rilegge il payload di sessione dal claim "session" del JWT, tipizzato dal progetto (`tokenService.session<SessionInfo>()`, rispecchia il record C#). Reattivo: legge il signal del token. */
    session<T>(): T | null {
        const token = this._token();
        if (!token) return null;
        const raw = this.decodePayload(token)?.['session'];
        if (typeof raw !== 'string') return null;
        try {
            return JSON.parse(raw) as T;
        } catch {
            return null;
        }
    }

    store(token: string): boolean {
        const expiration = this.getExpirationTime(token);

        // Un token malformato o già scaduto non deve sovrascrivere né cancellare una sessione
        // valida già attiva (anche se salvata da un'altra scheda).
        if (expiration === null || expiration <= Date.now()) {
            if (this.isBrowser) {
                try {
                    if (localStorage.getItem(TokenService.STORAGE_KEY) === token) {
                        localStorage.removeItem(TokenService.STORAGE_KEY);
                    }
                } catch { }
            }
            return false;
        }

        this._rejected = false;
        this._token.set(token);
        this._expiresAt.set(expiration);

        // localStorage diretto: evita cicli di dipendenza col consenso; censito in ENGINE_COOKIE_MAP.
        if (this.isBrowser) {
            try { localStorage.setItem(TokenService.STORAGE_KEY, token); } catch { }
        }

        this.scheduleExpiration(expiration, token);
        return true;
    }

    /** Rimuove il token (memoria e storage) e ferma il timer di scadenza. `'rejected'`: il server l'ha respinto
     *  (sessione revocata), e chi avvisa della scadenza lo tratta come tale invece che come un logout. */
    clear(reason: 'logout' | 'rejected' = 'logout'): void {
        this._rejected = reason === 'rejected';
        this.discard(false);
    }

    /** `true` se la sessione appena tolta è stata respinta dal server (`clear('rejected')`); torna `false` al login successivo. */
    get rejected(): boolean {
        return this._rejected;
    }

    /** Tenta di ripristinare una sessione esistente da localStorage. */
    restore(): void {
        if (!this.isBrowser) return;
        let token: string | null = null;
        try { token = localStorage.getItem(TokenService.STORAGE_KEY); } catch { }
        if (token) this.store(token);
    }

    /** Ferma il timer alla distruzione del servizio senza toccare lo storage. */
    ngOnDestroy(): void {
        if (this.expirationTimer !== null) {
            clearTimeout(this.expirationTimer);
            this.expirationTimer = null;
        }
    }

    /** Svuota lo stato in memoria e ferma il timer. Con `onlyIfOwn`, rimuove dallo storage solo se il token corrisponde (evita di sovrascrivere un login più recente di un'altra scheda). */
    private discard(onlyIfOwn: boolean): void {
        const own = this._token();
        this._token.set(null);
        this._expiresAt.set(null);
        if (this.expirationTimer !== null) {
            clearTimeout(this.expirationTimer);
            this.expirationTimer = null;
        }
        if (!this.isBrowser) return;
        try {
            if (!onlyIfOwn || localStorage.getItem(TokenService.STORAGE_KEY) === own) {
                localStorage.removeItem(TokenService.STORAGE_KEY);
            }
        } catch { }
    }

    /** Pianifica il logout automatico, ricorsivo per superare il limite di `setTimeout` a 32 bit (~24 giorni). */
    private scheduleExpiration(expiration: number, expectedToken: string): void {
        if (!this.isBrowser) return; // I timer di scadenza non servono in SSR
        if (this.expirationTimer !== null) clearTimeout(this.expirationTimer);
        if (this._token() !== expectedToken) return;

        const delay = expiration - Date.now();
        if (delay <= 0) { this.discard(true); return; }

        // Il delay massimo supportato da setTimeout è un intero a 32 bit
        const nextDelay = Math.min(delay, 2147483647);
        this.expirationTimer = setTimeout(() => {
            // Un callback già accodato per una sessione precedente non deve scollegare un login più recente.
            if (this._token() !== expectedToken) return;
            if (expiration <= Date.now()) {
                this.discard(true);
                return;
            }
            // Se il token scade tra molto tempo, ri-schedula ricorsivamente
            this.scheduleExpiration(expiration, expectedToken);

        }, nextDelay);
    }

    private getExpirationTime(token: string): number | null {
        const payload = this.decodePayload(token) as { exp?: unknown } | null;
        // Il campo 'exp' nei JWT è solitamente in secondi, lo convertiamo in ms
        return payload && typeof payload.exp === 'number' ? payload.exp * 1000 : null;
    }

    private decodePayload(token: string): Record<string, unknown> | null {
        const payloadSegment = token.split('.')[1];
        if (!payloadSegment) return null;
        try {
            // Normalizzazione Base64URL in Base64 standard + padding
            const normalized = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
            const padded = normalized.padEnd(
                normalized.length + ((4 - (normalized.length % 4)) % 4), '='
            );
            // atob decodifica la stringa Base64
            return JSON.parse(atob(padded)) as Record<string, unknown>;
        } catch (err) {
            // Token corrotto: fail closed. In dev logghiamo per diagnosi.
            if (isDevMode()) console.warn('[auth] decoding del token JWT fallito', err);
            return null;
        }
    }
}
