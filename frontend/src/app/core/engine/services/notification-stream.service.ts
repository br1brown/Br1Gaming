import { HttpClient } from '@angular/common/http';
import { DestroyRef, ErrorHandler, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { NotificationService, type ToastIcon } from './notification.service';
import { TranslateService } from './translate.service';
import { API_PREFIX } from '../asset-config';
import { NotificationConnection } from './notification-connection';
import { SessionStateService } from './session-state.service';
import { injectIsBrowser } from '../utils/platform';

/** Notifica realtime via SSE. Volutamente generica: `type` guida il dispatch, `payload` è libero (link, immagini, dati, avanzamento...). Il toast di default copre il caso semplice, per il resto un handler per tipo via {@link NotificationStreamService.on}. */
export interface StreamNotification<T = unknown> {
    /** Identificativo univoco del messaggio (per dedup/lista). */
    id: string;
    /** Tipo logico: seleziona la reazione lato client. */
    type: string;
    /** Dati applicativi della notifica (forma decisa dal mittente). */
    payload?: T;
    /** Istante di emissione (ISO 8601, UTC). */
    timestamp: string;
}

/** Forma attesa dal toast di default (tipo "toast"). Per l'i18n il server manda preferibilmente `messageKey` (tradotta lato client), `message` resta per contenuto letterale/dinamico senza chiave. */
export interface ToastPayload {
    /** Testo letterale (contenuto dinamico senza chiave di traduzione). */
    message?: string;
    /** Chiave di traduzione (preferita): tradotta lato client nella lingua corrente. */
    messageKey?: string;
    /** Parametri posizionali per l'interpolazione `{0}`, `{1}`… della chiave. */
    messageParams?: unknown[];
    /** Icona del toast / del campanellino. */
    icon?: ToastIcon;
}

/** Reazione registrata per un tipo di notifica. */
export type NotificationHandler<T = unknown> = (notification: StreamNotification<T>) => void;

/** Trasporto realtime SSE e dispatch delle notifiche; inerte in SSR. Stato reattivo via signal (lista, non-letti, connectionId), dispatch per tipo (toast di default o handler custom via `on()`), attivazione lazy alla prima iniezione nel browser. */
@Injectable({ providedIn: 'root' })
export class NotificationStreamService {
    /** Tetto della lista lato client: in una scheda longeva le notifiche non crescono all'infinito. */
    private static readonly MAX_ITEMS = 50;
    /** Riconnessione dopo un errore terminale: 3 s, poi il doppio a ogni fallimento di fila, fino a un minuto. */
    private static readonly RETRY_BASE_MS = 3000;
    private static readonly RETRY_MAX_MS = 60_000;

    private readonly isBrowser = injectIsBrowser();
    private readonly apiPrefix = API_PREFIX;
    private readonly notify = inject(NotificationService);
    private readonly translate = inject(TranslateService);
    private readonly http = inject(HttpClient);
    // Holder inerte e condiviso: lo popoliamo qui, lo legge il BaseApiService (header X-Connection-Id)
    // senza dover iniettare questo servizio e quindi senza aprire una SSE non richiesta.
    private readonly connection = inject(NotificationConnection);
    private readonly errorHandler = inject(ErrorHandler);
    private readonly sessionState = inject(SessionStateService);

    private readonly _connected = signal(false);
    private readonly _notifications = signal<readonly StreamNotification[]>([]);
    private readonly _unread = signal(0);
    private readonly _lastLive = signal('');

    /** Id di questa connessione, comunicato dal server. Da allegare alle richieste che avviano un
     *  job per ricevere la notifica mirata di fine elaborazione. `null` finché non connesso. */
    readonly connectionId = this.connection.id;
    /** `true` mentre lo stream è aperto e ha ricevuto l'handshake iniziale. */
    readonly connected = this._connected.asReadonly();
    /** Storico reattivo delle notifiche ricevute in questa sessione (le più recenti in coda). */
    readonly notifications = this._notifications.asReadonly();
    /** Notifiche arrivate dal vivo e non ancora viste (badge del campanellino). Reset con {@link markAllRead}. */
    readonly unread = this._unread.asReadonly();
    /** Testo dell'ultima notifica arrivata dal vivo: usato come regione `aria-live` per gli screen reader. */
    readonly lastLive = this._lastLive.asReadonly();

    private source?: EventSource;
    /** Riconnessione programmata dopo un errore terminale: `disconnect()` la annulla. */
    private retry?: ReturnType<typeof setTimeout>;
    private readonly handlers = new Map<string, NotificationHandler>();
    /** Errori terminali di fila: allungano l'attesa prima di riconnettersi, si azzerano a stream aperto. */
    private failures = 0;
    /** Cresce a ogni cambio di utente: uno storico chiesto per l'utente di prima non entra nella lista di quello nuovo. */
    private generation = 0;

    constructor() {
        // Connessione lazy: parte solo se iniettato lato browser. In SSR resta inerte.
        if (this.isBrowser) {
            this.connect();
            // Il server sceglie il gruppo delle notifiche all'apertura dello stream, da chi è loggato: a login e logout
            // si riapre, e la lista dell'utente di prima (anche le sue notifiche di gruppo) non resta a quello nuovo.
            let loggedIn = untracked(() => this.sessionState.isLoggedIn());
            effect(() => {
                const now = this.sessionState.isLoggedIn();
                if (now === loggedIn) return;
                loggedIn = now;
                untracked(() => this.restartForNewUser());
            });
        }
        inject(DestroyRef).onDestroy(() => this.disconnect());
    }

    /** Apre lo stream SSE (idempotente). No-op in SSR o se già connesso. */
    connect(): void {
        if (!this.isBrowser || this.source) return;

        const source = new EventSource(`${this.apiPrefix}/notifications/stream`);
        this.source = source;

        // Handshake: il server invia il connectionId come primo frame.
        source.addEventListener('connection', event => {
            try {
                this.connection.set((JSON.parse((event as MessageEvent).data) as { connectionId: string }).connectionId);
                this._connected.set(true);
            } catch { /* frame malformato: ignora */ }
        });

        // Notifica applicativa.
        source.addEventListener('notification', event => {
            let notification: StreamNotification;
            try { notification = JSON.parse((event as MessageEvent).data) as StreamNotification; }
            catch { return; /* frame malformato: ignora */ }
            this.ingest(notification);
        });

        // Su errore transitorio EventSource ritenta da sé (con Last-Event-ID). 
        // Su errore terminale (CLOSED) forziamo un nostro retry periodico.
        source.onopen = () => {
            this._connected.set(true);
            this.failures = 0;
            // Ri-idrata lo storico a ogni (ri)apertura: al primo collegamento popola il campanellino;
            // dopo una riconnessione recupera l'eventuale buco anche quando manca Last-Event-ID
            // (es. caduta subito dopo l'handshake, che è senza id). La dedup per id evita i doppioni.
            this.loadHistory();
        };
        source.onerror = () => {
            this._connected.set(false);
            this.connection.set(null); // connectionId non più valido finché non arriva un nuovo frame `connection`
            if (source.readyState === EventSource.CLOSED) {
                source.close();
                this.source = undefined;
                const delay = Math.min(NotificationStreamService.RETRY_BASE_MS * 2 ** this.failures++, NotificationStreamService.RETRY_MAX_MS);
                this.retry = setTimeout(() => { this.retry = undefined; this.connect(); }, delay);
            }
        };
    }

    /**
     * Recupera lo storico dal server e lo fonde nello stato (dedup per id). Best-effort:
     * un errore è silenzioso, lo stream dal vivo resta la fonte principale. Lo storico recuperato
     * NON conta come "non letto" (sono notifiche già passate).
     */
    loadHistory(): void {
        if (!this.isBrowser) return;
        const generation = this.generation;
        this.http.get<StreamNotification[]>(`${this.apiPrefix}/notifications/history`).subscribe({
            next: history => {
                if (!history?.length || generation !== this.generation) return;
                this._notifications.update(current => {
                    const seen = new Set(current.map(n => n.id));
                    // In ordine di emissione (le più recenti in coda, come nella lista): il tetto taglia le più vecchie, non quelle appena recuperate.
                    // Lo storico arriva dal server già dal più vecchio; `sort` è stabile, quindi a parità di istante l'ordine resta quello di arrivo.
                    const merged = [...current, ...history.filter(n => !seen.has(n.id))]
                        .sort((a, b) => emittedAt(a) - emittedAt(b));
                    return this.capped(merged);
                });
            },
            error: () => { /* storico best-effort: nessuna notifica d'errore */ }
        });
    }

    /** Azzera il contatore delle notifiche non lette (es. all'apertura del campanellino). */
    markAllRead(): void {
        this._unread.set(0);
    }

    /** Chiude lo stream e azzera lo stato di connessione. */
    disconnect(): void {
        clearTimeout(this.retry);
        this.retry = undefined;
        this.source?.close();
        this.source = undefined;
        this._connected.set(false);
        this.connection.set(null);
    }

    /** Registra la reazione per un tipo di notifica, sovrascrivendo il default (toast): un modale ricco, un'immagine, un link/azione, o un componente che legge {@link notifications}.
     *  Con `destroyRef` (di solito `inject(DestroyRef)` del componente che la registra) la reazione si toglie da sola quando il componente viene distrutto. */
    on<T = unknown>(type: string, handler: NotificationHandler<T>, destroyRef?: DestroyRef): void {
        this.handlers.set(type, handler as NotificationHandler);
        destroyRef?.onDestroy(() => {
            // Solo se è ancora la sua: un'altra registrazione per lo stesso tipo nel frattempo resta.
            if (this.handlers.get(type) === (handler as NotificationHandler)) this.handlers.delete(type);
        });
    }

    /** Rimuove la reazione registrata per un tipo (torna al default). */
    off(type: string): void {
        this.handlers.delete(type);
    }

    /** Svuota lo storico reattivo delle notifiche. */
    clear(): void {
        this._notifications.set([]);
    }

    /**
     * Risolve il testo di una notifica per la visualizzazione: preferisce la chiave di traduzione
     * (`messageKey` + `messageParams`), poi il testo letterale (`message`), infine il tipo come
     * fallback. Riusato dal campanellino così la logica di testo vive in un solo posto.
     */
    resolveText(notification: StreamNotification): string {
        return this.toastText(notification) ?? notification.type;
    }

    private ingest(notification: StreamNotification): void {
        // Idempotente: un id già presente (replay dopo riconnessione, o overlap con lo storico)
        // non viene riaggiunto né riconteggiato. È la dedup che rende sicuro il recupero SSE.
        if (this._notifications().some(n => n.id === notification.id)) return;

        // Stato reattivo (signal), con tetto sulla lunghezza per non crescere all'infinito.
        this._notifications.update(list => this.capped([...list, notification]));
        this._unread.update(count => count + 1);

        // Testo mostrabile (chiave tradotta o letterale): pilota sia l'annuncio aria-live sia il
        // toast di default. Un payload di solo `type` non ha testo → niente stringa tecnica letta
        // dallo screen reader e niente toast vuoto (resta comunque nello storico del campanellino).
        const text = this.toastText(notification);
        if (text) this._lastLive.set(text);

        // Dispatch per tipo: handler custom se registrato, altrimenti toast di default.
        const handler = this.handlers.get(notification.type);
        if (handler) {
            // Un errore nella reazione del progetto non è un frame malformato: si segnala, e lo stream continua.
            try { handler(notification); }
            catch (err) { this.errorHandler.handleError(err); }
            return;
        }
        if (text) {
            const icon = ((notification.payload ?? {}) as Partial<ToastPayload>).icon ?? 'info';
            this.notify.toast(text, icon);
        }
    }

    /** Testo mostrabile del toast: chiave tradotta (`messageKey` + `messageParams`) o testo
     *  letterale (`message`); `undefined` se assenti — un payload di solo `type` non produce testo. */
    private toastText(notification: StreamNotification): string | undefined {
        const payload = (notification.payload ?? {}) as Partial<ToastPayload>;
        return payload.messageKey
            ? this.translate.translate(payload.messageKey, ...(payload.messageParams ?? []))
            : payload.message;
    }

    /** Cambio di utente (login o logout): lista, non letti e stream di prima non valgono più. */
    private restartForNewUser(): void {
        this.generation++;
        this.disconnect();
        this.failures = 0;
        this._notifications.set([]);
        this._unread.set(0);
        this._lastLive.set('');
        this.connect();
    }

    /** Tiene solo le ultime {@link MAX_ITEMS} notifiche (le più recenti sono in coda). */
    private capped(list: readonly StreamNotification[]): readonly StreamNotification[] {
        return list.length > NotificationStreamService.MAX_ITEMS
            ? list.slice(-NotificationStreamService.MAX_ITEMS)
            : list;
    }
}

/** Istante di emissione in ms, per ordinare la lista; un timestamp illeggibile conta come il più vecchio. */
function emittedAt(notification: StreamNotification): number {
    const ms = Date.parse(notification.timestamp);
    return Number.isNaN(ms) ? 0 : ms;
}
