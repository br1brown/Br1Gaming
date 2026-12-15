import { DOCUMENT } from '@angular/common';
import { Injectable, TemplateRef, Type, inject } from '@angular/core';
import { AppearanceService } from './appearance.service';
import { TranslateService } from './translate.service';
import { apiErrorMessageKeys, type ProblemDetails } from './base-api.service';
import { ModalHostService, type ModalOptions, type ModalRef } from './modal-host';
import { injectIsBrowser } from '../utils/platform';

// Le modali di contenuto vivono in modal-host.ts: i tipi restano importabili da qui come prima.
export type { ModalAction, ModalCloseReason, ModalOptions, ModalRef } from './modal-host';

type SwalType = typeof import('sweetalert2').default;


export interface ValidationResult {
    isValid: boolean;
    errors?: string[];
}

/** Esito di {@link NotificationService.choose}: `confirm` = bottone principale, `deny` = rifiuto
 *  esplicito (diverso da annullare), `cancel` = nessuna decisione (Annulla/ESC/clic fuori). */
export type ConfirmChoice = 'confirm' | 'deny' | 'cancel';

/** Dove compare un toast: i nove punti dello schermo, per nome. Tradotti in `notify.toast` nelle posizioni di SweetAlert2 (left/right seguono il verso di scrittura). */
export type ToastPosition =
    | 'top' | 'top-left' | 'top-right'
    | 'center' | 'center-left' | 'center-right'
    | 'bottom' | 'bottom-left' | 'bottom-right';

const TOAST_POSITIONS: Record<ToastPosition, 'top' | 'top-start' | 'top-end' | 'center' | 'center-start' | 'center-end' | 'bottom' | 'bottom-start' | 'bottom-end'> = {
    'top': 'top', 'top-left': 'top-start', 'top-right': 'top-end',
    'center': 'center', 'center-left': 'center-start', 'center-right': 'center-end',
    'bottom': 'bottom', 'bottom-left': 'bottom-start', 'bottom-right': 'bottom-end',
};

export interface ToastOptions {
    /** Dove compare il toast. Default `'top-right'`. */
    position?: ToastPosition;
    /** Durata ms prima dell'auto-dismiss. `null` = persistente (niente timer, mostra il pulsante di chiusura).
     *  Default 3000 per `success`/`info`, {@link TOAST_ALERT_DURATION_MS} per `error`/`warning`. */
    durationMs?: number | null;
    /** Bottone d'azione nel toast (es. "Ripristina"): se premuto esegue `run()`. Con `keepOpen`, `false` lascia il toast aperto; una stringa aggiorna il messaggio e lo lascia aperto. */
    action?: { text: string; run: () => void | boolean | string | Promise<void | boolean | string>; keepOpen?: boolean };
    /** Chiude il toast (o lo toglie dalla coda, se aspetta ancora) quando il segnale viene interrotto: per un toast persistente che non ha più senso (es. l'avviso di scadenza dopo un logout). */
    signal?: AbortSignal;
    /** All'apertura il focus va sul bottone d'azione, e alla chiusura torna dov'era: per un avviso che chiede di agire subito
     *  (es. «Resta connesso», WCAG 2.2.1), che da tastiera sarebbe altrimenti in fondo alla pagina. Senza `action` non fa niente. */
    focusAction?: boolean;
}

/** Il tipo (e l'icona) di un toast: una sola definizione per `toast`, `toastOnce`, le notifiche realtime e `ShareService`. */
export type ToastIcon = 'success' | 'error' | 'info' | 'warning';

/** Durata di serie di un toast d'errore o d'avviso: chi legge deve avere il tempo di leggerlo e capire cosa fare (WCAG 2.2.1),
 *  3 secondi bastano per un «Salvato», non per un problema. Una `durationMs` passata dal chiamante vince comunque. */
export const TOAST_ALERT_DURATION_MS = 15_000;
const TOAST_DEFAULT_DURATION_MS = 3000;

/** Classi Bootstrap dei bottoni SweetAlert: `customClass` del mixin si sostituisce per intero, non campo per campo, quindi chi ne cambia uno parte da qui. */
const SWAL_BUTTON_CLASSES = {
    confirmButton: 'btn btn-success',
    cancelButton:  'btn btn-outline-secondary ms-2',
    denyButton:    'btn btn-danger ms-2',
} as const;

/** Opzioni di {@link NotificationService.prompt}: stessa forma di `confirm`/`choose`. */
export interface PromptOptions {
    confirmText?: string;
    cancelText?: string;
    defaultValue?: string;
    /** Senza, il valore vuoto è rifiutato con «Campo obbligatorio». */
    validator?: (value: string) => ValidationResult;
}

/** Attributo che marca il toast persistente aperto: come un dialogo, nessun altro toast lo sostituisce. */
const PERSISTENT_TOAST_ATTR = 'data-toast-persistente';
/** Toast in attesa al massimo: oltre si scartano i nuovi (un flusso di notifiche durante un dialogo lungo non accumula senza fine). */
const MAX_PENDING_TOASTS = 10;

/** Configurazione di {@link NotificationService.promise}: messaggi del ciclo di vita async. */
export interface PromiseToastConfig<T> {
    /** Testo dello spinner bloccante mentre il lavoro è in corso. */
    loading?: string;
    /** Toast di successo a lavoro riuscito (stringa o funzione del risultato). */
    success?: string | ((value: T) => string);
    /** Toast d'errore se il lavoro fallisce. L'eccezione viene comunque rilanciata. */
    error?: string;
}

/** Ogni interazione non "in pagina" passa da qui, senza che il chiamante sappia la libreria: messaggi,
 *  domande e toast (SweetAlert2), modali che ospitano un componente (`modal`, Bootstrap Modal).
 *  `handleApiError()` legge `ProblemDetails` (RFC 9457) dal backend o traduce lo status HTTP via i18n. */
@Injectable({ providedIn: 'root' })
export class NotificationService {
    private translate = inject(TranslateService);
    private theme = inject(AppearanceService);
    private readonly isBrowser = injectIsBrowser();
    private readonly document = inject(DOCUMENT);
    private readonly modals = inject(ModalHostService);
    private swalPromise?: Promise<SwalType>;
    private shownOnceKeys = new Set<string>();   // chiavi già mostrate da toastOnce() in questa sessione
    /** Toast arrivati mentre era aperto un dialogo o un toast persistente: SweetAlert mostra un popup alla volta, e un toast li avrebbe distrutti
     *  (risolvendo la loro promessa come annullata). Si mostrano, uno alla volta, appena il popup si chiude. */
    private readonly pendingToasts: (() => void)[] = [];

    private loadSwal(): Promise<SwalType> | null {
        if (!this.isBrowser) return null;
        // Build "senza stile": la variante bare inietta il proprio CSS via <style> senza nonce, che
        // la CSP di questo template scarta in silenzio (modale in fondo alla pagina, mai in overlay).
        // Il CSS base va quindi caricato staticamente via <link> (angular.json), qui solo il JS puro.
        return this.swalPromise ??= import('sweetalert2/dist/sweetalert2.esm.js').then(module => module.default);
    }

    /** SwAl pre-configurato col tema: theme light/dark segue `themeTone` (i colori del popup vengono dal ponte `--swal2-*` → token brand in `_bootstrap-theme.scss`), bottoni Bootstrap (success/outline-secondary/danger, `buttonsStyling: false`). Ricreato ad ogni call per seguire themeTone e la modale aperta (`swalTarget`). */
    private loadThemedSwal(): Promise<SwalType> | null {
        const base = this.loadSwal();
        if (!base) return null;
        const themeVariant = this.theme.themeTone() === 'dark'
            ? 'bootstrap-5-dark'
            : 'bootstrap-5-light';
        return base.then(Swal => Swal.mixin({
            theme: themeVariant,
            target: this.swalTarget(),
            // Dopo un clic il focus da ridare può mancare (resta su <body>): dentro una modale torna a lei, o Escape non la chiude.
            didClose: () => {
                const host = this.modals.topModalHost();
                if (host?.isConnected && !host.contains(this.document.activeElement)) host.focus({ preventScroll: true });
                if (this.pendingToasts.length) setTimeout(() => this.showPendingToast(), 0);
            },
            buttonsStyling: false,
            // Stringhe di serie di SweetAlert («Cancel», «No», «Close this dialog»): inglese a prescindere dalla lingua del sito. Qui nella lingua corrente
            // (il mixin si ricrea a ogni chiamata, quindi segue un cambio lingua); chi passa i propri testi (`confirmText`…) li ha comunque vinti.
            // Il testo del bottone di conferma no: ogni `fire` dà il suo.
            denyButtonText: this.translate.translate('noAzione'),
            cancelButtonText: this.translate.translate('annullaAzione'),
            closeButtonAriaLabel: this.translate.translate('chiudiAzione'),
            customClass: { ...SWAL_BUTTON_CLASSES },
        }));
    }

    /** SweetAlert monta dentro la modale Bootstrap in cima, se ce n'è una: su `<body>` il focus trap
     *  della modale (in ascolto su tutto il documento) strapperebbe il focus al popup. */
    private swalTarget(): HTMLElement {
        return this.modals.topModalHost() ?? this.document.body;
    }

    // --- MODALI (Bootstrap) ---

    /** Modale che ospita un componente o un `<ng-template>`: focus intrappolato, Escape, click fuori,
     *  scroll bloccato e focus di ritorno li dà Bootstrap. Il contenuto può chiamare `confirm`/`toast`:
     *  il popup SweetAlert si apre dentro la modale (`swalTarget`). Costruzione e ciclo di vita stanno in `ModalHostService`. */
    modal<T>(content: Type<T> | TemplateRef<unknown>, options: ModalOptions = {}): ModalRef<T> {
        return this.modals.open(content, options);
    }


    // --- FEEDBACK STANDARD ---

    /** Dialogo di esito positivo: risolve alla chiusura, come `alert()` (`await notify.success(…)` e poi l'azione). `onClose` resta per chi lo usa già. In SSR non fa niente. */
    async success(message: string, onClose?: () => void): Promise<void> {
        const swal = this.loadThemedSwal();
        if (!swal) return;   // solo in SSR: nel browser SweetAlert si carica sempre
        const Swal = await swal;
        // titleText/text, mai title/html: SweetAlert2 non sanifica, e il messaggio può venire dal backend o da una notifica.
        await Swal.fire({ titleText: this.translate.translate('ottimoStato') + '!', text: message, icon: 'success', confirmButtonText: this.translate.translate('chiudiAzione') });
        onClose?.();
    }

    /** Dialogo d'errore: chiude il popup aperto (un caricamento) e risolve alla chiusura. Un toast persistente non lo chiude: lo
     *  sostituisce il dialogo, e il toast torna in coda. In SSR non fa niente. */
    async error(title: string, message: string): Promise<void> {
        const swal = this.loadThemedSwal();
        if (!swal) return;
        const Swal = await swal;
        if (!Swal.getPopup()?.hasAttribute(PERSISTENT_TOAST_ATTR)) Swal.close();
        await Swal.fire({ titleText: title, text: message, icon: 'error', confirmButtonText: this.translate.translate('chiudiAzione') });
    }

    /** Dialogo a un solo bottone: risolve alla chiusura (bottone/ESC/clic fuori), comodo per un `await` seguito da un'azione. Per esiti specifici usa `success()`/`error()`. */
    async alert(title: string, text = '', opts?: {
        icon?: 'success' | 'error' | 'info' | 'warning' | 'question';
        confirmText?: string;
        allowOutsideClick?: boolean;
    }): Promise<void> {
        const swal = this.loadThemedSwal();
        if (!swal) return;
        const Swal = await swal;
        await Swal.fire({
            titleText: title,
            text: text || undefined,
            icon: opts?.icon,
            confirmButtonText: opts?.confirmText ?? this.translate.translate('chiudiAzione'),
            allowOutsideClick: opts?.allowOutsideClick ?? true,
            // un bottone solo: showCancelButton/showDenyButton restano false (default di Swal.fire)
        });
    }

    // --- LOADING ---

    openLoading(message?: string): void {
        void this.loadThemedSwal()?.then(Swal =>
            Swal.fire({
                titleText: message ?? this.translate.translate('caricamentoStato'),
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
            })
        );
    }

    /** Chiude il caricamento. Se al suo posto c'è già un toast persistente, resta. */
    closeLoading(): void {
        void this.loadThemedSwal()?.then(Swal => { if (!Swal.getPopup()?.hasAttribute(PERSISTENT_TOAST_ATTR)) Swal.close(); });
    }

    /** Esegue un lavoro asincrono mostrandone il ciclo di vita: spinner bloccante → toast di esito.
     *  Rilancia SEMPRE l'eccezione (il toast d'errore è solo UX), il chiamante decide il resto. In
     *  SSR esegue il lavoro senza UI (loading/toast no-op) e ne ritorna il valore. */
    async promise<T>(work: Promise<T> | (() => Promise<T>), config: PromiseToastConfig<T> = {}): Promise<T> {
        const run = typeof work === 'function' ? work() : work;
        this.openLoading(config.loading);
        try {
            const value = await run;
            this.closeLoading();
            if (config.success != null) {
                const msg = typeof config.success === 'function' ? config.success(value) : config.success;
                this.toast(msg, 'success');
            }
            return value;
        } catch (err) {
            this.closeLoading();
            if (config.error != null) this.toast(config.error, 'error');
            throw err;
        }
    }

    // --- INTERAZIONE ---

    async confirm(title: string, text: string, options?: {
        confirmText?: string;
        cancelText?: string;
        icon?: 'question' | 'info' | 'warning';
        allowOutsideClick?: boolean;
        /** Azione che toglie qualcosa (elimina, esci senza salvare): conferma in rosso e il focus su «Annulla», così un Invio distratto non cancella niente. */
        danger?: boolean;
    }): Promise<boolean> {
        const swal = this.loadThemedSwal();
        if (!swal) return false;

        const Swal = await swal;
        const result = await Swal.fire({
            titleText: title,
            text,
            icon: options?.icon ?? 'question',
            showCancelButton: true,
            ...(options?.danger ? {
                focusCancel: true,
                customClass: { ...SWAL_BUTTON_CLASSES, confirmButton: 'btn btn-danger' },
            } : {}),
            confirmButtonText: options?.confirmText ?? this.translate.translate('siAzione'),
            cancelButtonText: options?.cancelText ?? this.translate.translate('annullaAzione'),
            allowOutsideClick: options?.allowOutsideClick ?? true,
        });
        return result.isConfirmed;
    }

    /** Dialogo a TRE vie: conferma / rifiuto esplicito / annulla (es. "modifiche non salvate" →
     *  Salva / Non salvare / Annulla) — distinzione che {@link confirm} booleano non coglie.
     *  Ritorna 'cancel' anche su ESC/clic fuori e in SSR. */
    async choose(title: string, text: string, options?: {
        confirmText?: string;
        denyText?: string;
        cancelText?: string;
        icon?: 'question' | 'info' | 'warning';
        allowOutsideClick?: boolean;
    }): Promise<ConfirmChoice> {
        const swal = this.loadThemedSwal();
        if (!swal) return 'cancel';

        const Swal = await swal;
        const result = await Swal.fire({
            titleText: title,
            text,
            icon: options?.icon ?? 'question',
            showDenyButton: true,
            showCancelButton: true,
            confirmButtonText: options?.confirmText ?? this.translate.translate('siAzione'),
            denyButtonText:    options?.denyText    ?? this.translate.translate('noAzione'),
            cancelButtonText:  options?.cancelText  ?? this.translate.translate('annullaAzione'),
            allowOutsideClick: options?.allowOutsideClick ?? true,
        });
        if (result.isConfirmed) return 'confirm';
        if (result.isDenied) return 'deny';
        return 'cancel';
    }

    /** Chiede un testo: il valore confermato, o `null` se annullato (e in SSR). */
    async prompt(title: string, inputLabel: string, options?: PromptOptions): Promise<string | null> {
        const { confirmText, cancelText, defaultValue, validator } = options ?? {};
        const swal = this.loadThemedSwal();
        if (!swal) return null;

        const Swal = await swal;
        const result = await Swal.fire({
            titleText: title,
            input: 'text',
            inputLabel,
            inputPlaceholder: inputLabel,
            inputValue: defaultValue ?? '',
            showCancelButton: true,
            confirmButtonText: confirmText ?? this.translate.translate('siAzione'),
            cancelButtonText: cancelText ?? this.translate.translate('annullaAzione'),
            inputValidator: (value: string) => {
                if (validator) {
                    const res = validator(value);
                    return !res.isValid ? this.formatErrors(res.errors) : null;
                }
                if (!value) {
                    return this.translate.translate('campoObbligatorioErrore');
                }
                return null;
            }
        });
        return result.isConfirmed ? (result.value as string) : null;
    }

    private formatErrors(errors?: string[]): string {
        if (!errors?.length) return this.translate.translate('fallbackErrore');
        return errors.join('\n');
    }

    // --- TOAST ---

    toast(message: string, icon: ToastIcon = 'success', opts?: ToastOptions): void {
        void this.loadThemedSwal()?.then(Swal => {
            if (opts?.signal?.aborted) return;
            // Un dialogo (confirm/choose/prompt/alert, caricamento) o un toast persistente aperto: il toast aspetta che si chiuda.
            if (this.toastBlocked(Swal)) {
                if (this.pendingToasts.length < MAX_PENDING_TOASTS) this.pendingToasts.push(() => this.toast(message, icon, opts));
                return;
            }
            // error/warning → annuncio assertivo (interrompe lo screen reader);
            // success/info → polite (non interrompe).
            const assertive = icon === 'error' || icon === 'warning';
            // undefined → la durata di serie per tipo (un errore resta più a lungo); null → persistente
            const timer = opts?.durationMs !== undefined ? opts.durationMs
                : icon === 'error' || icon === 'warning' ? TOAST_ALERT_DURATION_MS : TOAST_DEFAULT_DURATION_MS;
            const persistent = timer == null;
            const action = opts?.action;
            let focusBeforeToast: HTMLElement | null = null;   // da dove è arrivato il focus da tastiera
            let chiusoDaSe = false;   // willClose: chiuso da chi legge, da un'azione o dal segnale, non sostituito da un altro popup
            let focusWasOnAction = false;   // l'azione in corso è partita col focus nel toast: SweetAlert disabilita i bottoni e il focus cade su <body>
            const Toast = Swal.mixin({
                toast: true,
                position: TOAST_POSITIONS[opts?.position ?? 'top-right'],
                showConfirmButton: !!action,
                confirmButtonText: action?.text,
                showCloseButton: persistent,                       // persistente → serve comunque un modo per chiuderlo
                timer: persistent ? undefined : timer,
                timerProgressBar: !persistent,
                didOpen: (toast) => {
                    // a11y (WCAG 2.2.1 + 4.1.3): il toast deve essere annunciato dagli
                    // screen reader e il suo timer pausabile sia col mouse sia da tastiera.
                    // Un toast persistente con un'azione chiede una risposta: è un `alertdialog`, col testo come nome.
                    const chiedeRisposta = persistent && !!action;
                    toast.setAttribute('role', chiedeRisposta ? 'alertdialog' : assertive ? 'alert' : 'status');
                    if (chiedeRisposta) {
                        toast.removeAttribute('aria-live');
                        const titolo = Swal.getTitle();
                        if (titolo?.id) toast.setAttribute('aria-labelledby', titolo.id);
                    } else {
                        toast.setAttribute('aria-live', assertive ? 'assertive' : 'polite');
                    }
                    // Col timer, tabindex=0 rende il toast raggiungibile da tastiera, così il focus mette in pausa la chiusura.
                    // Un toast persistente non ha timer e ha già i suoi bottoni: una fermata in più non serve.
                    if (!persistent) toast.setAttribute('tabindex', '0');
                    if (persistent) toast.setAttribute(PERSISTENT_TOAST_ATTR, '');
                    opts?.signal?.addEventListener('abort', () => {
                        if (Swal.getPopup() !== toast) return;   // già chiuso o sostituito
                        toast.removeAttribute(PERSISTENT_TOAST_ATTR);
                        Swal.close();
                    }, { once: true });
                    if (!persistent) {                              // solo se c'è un timer da mettere in pausa
                        // focusin/focusout risalgono dal bottone d'azione: il passaggio dal toast al suo bottone (o ritorno) non
                        // fa ripartire il timer, che riparte solo quando il focus esce dal toast.
                        const focusInside = (): boolean => toast.contains(this.document.activeElement);
                        toast.addEventListener('mouseenter', Swal.stopTimer);
                        toast.addEventListener('mouseleave', () => { if (!focusInside()) Swal.resumeTimer(); });
                        toast.addEventListener('focusin', Swal.stopTimer);
                        toast.addEventListener('focusout', (e) => {
                            const to = e.relatedTarget;
                            if (!(to instanceof Node && toast.contains(to)) && !toast.matches(':hover')) Swal.resumeTimer();
                        });
                    }
                    // Escape chiude il toast quando ha il focus, e solo lui (non la modale che lo contiene).
                    toast.addEventListener('keydown', (e) => {
                        if (e.key !== 'Escape') return;
                        e.stopPropagation();
                        void Swal.close();
                    });
                    toast.addEventListener('focusin', (e) => {
                        const from = e.relatedTarget;
                        if (from instanceof HTMLElement && !toast.contains(from)) focusBeforeToast = from;
                    });
                    if (action && opts?.focusAction) {
                        const active = this.document.activeElement;
                        if (active instanceof HTMLElement && active !== this.document.body) focusBeforeToast = active;
                        Swal.getConfirmButton()?.focus({ preventScroll: true });
                    }
                },
                // Chiuso col focus dentro (o dopo un'azione partita da dentro): il focus torna da dove veniva, non su <body> (fuori da
                // un'eventuale modale).
                willClose: (toast) => {
                    chiusoDaSe = true;
                    if (toast.contains(this.document.activeElement) || focusWasOnAction) focusBeforeToast?.focus({ preventScroll: true });
                },
                // Un dialogo aperto (confirm, alert, caricamento) prende il posto del popup visibile: SweetAlert ne mostra uno alla volta.
                // Un toast persistente sostituito così non si perde: torna in testa alla coda e riappare alla chiusura del dialogo. Per
                // l'avviso di scadenza della sessione è un requisito (WCAG 2.2.1: chi legge deve poter prolungare); il segnale, se
                // interrotto nel frattempo (logout, scadenza), lo toglie dalla coda.
                didDestroy: () => {
                    if (persistent && !chiusoDaSe && !opts?.signal?.aborted) this.pendingToasts.unshift(() => this.toast(message, icon, opts));
                },
            });
            // `keepOpen`: l'azione gira in `preConfirm`, prima che SweetAlert chiuda il toast; `false` lo lascia aperto.
            const preConfirm = action?.keepOpen ? async (): Promise<boolean> => {
                Swal.stopTimer();
                focusWasOnAction = !!Swal.getPopup()?.contains(this.document.activeElement);
                let outcome: unknown = false;
                try { outcome = await action.run(); } catch { /* resta aperto, si può riprovare */ }
                if (outcome !== false && typeof outcome !== 'string') return true;
                if (typeof outcome === 'string') queueMicrotask(() => Swal.update({ titleText: outcome as string }));
                // Resta aperto: i bottoni si riabilitano dopo il ritorno, e il focus partito da qui torna sul bottone.
                if (focusWasOnAction) setTimeout(() => {
                    focusWasOnAction = false;
                    if (!Swal.getPopup()?.contains(this.document.activeElement)) Swal.getConfirmButton()?.focus({ preventScroll: true });
                }, 0);
                Swal.resumeTimer();
                return false;
            } : undefined;
            void Toast.fire({ icon, titleText: message, preConfirm }).then(result => {
                if (result.isConfirmed && action && !action.keepOpen) action.run();
            });
        });
    }

    /** Un toast non può prendere il posto del popup aperto: un dialogo (la sua promessa si risolverebbe come annullata) o un toast persistente (es. «Resta connesso»). */
    private toastBlocked(Swal: SwalType): boolean {
        const popup = Swal.isVisible() ? Swal.getPopup() : null;
        return popup != null && (!popup.classList.contains('swal2-toast') || popup.hasAttribute(PERSISTENT_TOAST_ATTR));
    }

    /** Chiuso un popup: il primo toast in attesa, se nel frattempo non se n'è aperto un altro che lo blocca (`toast()` ricontrolla e lo rimette in coda). */
    private showPendingToast(): void {
        const swal = this.loadSwal();
        if (!swal || !this.pendingToasts.length) return;
        void swal.then(Swal => { if (!this.toastBlocked(Swal)) this.pendingToasts.shift()?.(); });
    }

    /** Come `toast()`, ma mostrato al massimo una volta per sessione per `key` (dedup interna): avvisi di sistema che non devono ripetersi, senza un flag tenuto dal chiamante. */
    toastOnce(key: string, message: string, icon: ToastIcon = 'info', opts?: ToastOptions): void {
        if (this.shownOnceKeys.has(key)) return;
        this.shownOnceKeys.add(key);
        this.toast(message, icon, opts);
    }

    // --- VALIDAZIONE ---

    validationErrors(title: string, errors: string[] | Record<string, string[]>): void {
        const items = Array.isArray(errors)
            ? errors
            : Object.values(errors).flat();

        void this.loadThemedSwal()?.then(Swal => {
            const ul = this.document.createElement('ul');
            ul.className = 'text-start small mb-0 mt-2';
            items.forEach(msg => {
                const li = this.document.createElement('li');
                li.textContent = msg;
                ul.appendChild(li);
            });
            return Swal.fire({
                titleText: title,
                html: ul,
                icon: 'warning',
                confirmButtonText: this.translate.translate('chiudiAzione'),
            });
        });
    }

    // --- ERRORI API ---

    /** Mostra un errore API. I testi per stato li sceglie `apiErrorMessageKeys` (base-api.service.ts), la stessa tabella
     *  dell'interceptor; senza `overrideKeys` vale quella di una chiamata diretta dopo un'azione (un 401 è «Sessione scaduta»).
     *  Qui si compone soltanto: il `detail` del backend vince sulla descrizione, il suo `title` vale solo se manca una traduzione. */
    handleApiError(
        httpStatus: number,
        problem: ProblemDetails | null,
        overrideKeys?: { titleKey?: string, descKey?: string }
    ): void {
        if (httpStatus === 400 && problem?.errors) {
            this.validationErrors(this.translate.translate('errore400Titolo'), problem.errors);
            return;
        }

        const defaults = apiErrorMessageKeys(httpStatus, problem !== null, true);
        const keyInfo = overrideKeys?.titleKey ?? defaults.titleKey;
        const keyDesc = overrideKeys?.descKey ?? defaults.descKey;

        let errorInfo = this.translate.translate(keyInfo);
        let errorMessage = this.translate.translate(keyDesc);
        // `translate` restituisce la chiave stessa quando non c'è traduzione (es. "errore418Titolo").
        const hasSpecificTitle = errorInfo !== keyInfo;
        if (errorMessage === keyDesc) errorMessage = this.translate.translate('erroreImprevisto');

        // Status 0 = nessuna risposta: non è un codice HTTP, "0:" davanti al titolo non direbbe niente.
        if (!hasSpecificTitle) {
            errorInfo = problem?.title ? `${httpStatus}: ${problem.title}` : `${this.translate.translate('erroreGenerico')} ${httpStatus}`;
        } else if (httpStatus !== 0) {
            errorInfo = `${httpStatus}: ${errorInfo}`;
        }
        if (problem?.detail) errorMessage = problem.detail;

        void this.error(errorInfo, errorMessage);
    }
}

