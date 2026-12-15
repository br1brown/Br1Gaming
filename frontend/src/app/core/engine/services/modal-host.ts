import { DOCUMENT } from '@angular/common';
import { ApplicationRef, DestroyRef, EffectRef, EnvironmentInjector, Injectable, TemplateRef, Type, createComponent, effect, inject, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { TranslateService } from './translate.service';
import { injectIsBrowser } from '../utils/platform';

type ModalType = typeof import('bootstrap/js/src/modal.js').default;

/** Un pulsante del piè di una modale (`ModalOptions.actions`): stessa forma di una voce di menu contestuale (testo, icona, funzione), più cosa fa alla modale. */
export interface ModalAction {
    /** Chiave i18n o testo del pulsante. */
    label: string;
    /** Classi di un glifo Font Awesome (`fa-solid fa-check`), facoltativo. */
    icon?: string;
    /** Eseguita al clic. Può essere asincrona: finché non finisce i pulsanti del piè sono disabilitati (`aria-busy`). Se risolve `false` o lancia, la modale resta aperta anche con `closes`. */
    action?: () => void | boolean | Promise<void | boolean>;
    /** Il pulsante chiude la modale, dopo l'azione e rispettando `canClose`. Default `false`. Senza `action` è un semplice «Annulla»/«Chiudi». */
    closes?: boolean;
    /** Aspetto: `primary` (azione principale), `secondary` (default), `danger`, `link`. */
    variant?: 'primary' | 'secondary' | 'danger' | 'link';
    /** Pulsante disabilitato quando la funzione dà `true`. Si legge in un `effect`: se legge dei signal, il pulsante li segue da solo finché la modale è aperta. */
    disabled?: () => boolean;
}

const MODAL_ACTION_CLASS: Record<NonNullable<ModalAction['variant']>, string> = {
    primary: 'btn-primary', secondary: 'btn-outline-secondary', danger: 'btn-danger', link: 'btn-link',
};

/** Opzioni di {@link NotificationService.modal}. */
export interface ModalOptions {
    /** Elemento a cui ridare il focus alla chiusura (di norma il bottone che ha aperto la modale). */
    returnFocusTo?: HTMLElement | null;
    /** Input iniziali di un componente (`setInput`). */
    inputs?: Record<string, unknown>;
    /** Prima di chiudere (Escape, click fuori, `close()`): `false` tiene la modale aperta. */
    canClose?: () => boolean | Promise<boolean>;
    /** `false`: Escape non chiude (il focus resta comunque intrappolato). Default `true`. */
    escape?: boolean;
    /** Etichetta del dialog per gli screen reader. */
    ariaLabel?: string;
    /** Classi Bootstrap sul `.modal-dialog`: `modal-lg`, `modal-dialog-centered`, `modal-dialog-fit`... */
    dialogClass?: string;
    /** `true`: niente pannello `.modal-content` (il contenuto porta la sua `.card`, o è un'immagine). */
    bare?: boolean;
    /** Titolo della modale (già tradotto): il servizio disegna da sé l'intestazione standard, con la X di chiusura (`.btn-close`, 44 px, «Chiudi»), e dà
     *  al dialogo il titolo come nome (`aria-labelledby`). Il contenuto allora non scrive un suo `.modal-header`. Senza `title` né `closeButton` la modale resta com'era:
     *  l'intestazione, se c'è, è del contenuto. Ignorato con `bare`. */
    title?: string;
    /** Glifo Font Awesome davanti al titolo (`fa-solid fa-pen`), decorativo. Solo con `title`. */
    titleIcon?: string;
    /** Pulsanti del piè, descritti come le voci di un menu contestuale (testo, icona, funzione) più `closes`: il servizio disegna il `.modal-footer` e le funzioni girano quando si preme.
     *  Il contenuto resta il corpo della modale (`.modal-body`), senza piè scritto a mano. Ignorato con `bare`. */
    actions?: readonly ModalAction[];
    /** Con `title` la X c'è sempre (`false` la toglie: una modale che si chiude solo con un'azione sua). Da sola, senza `title`, `true` disegna un'intestazione con la sola X. */
    closeButton?: boolean;
    /** Con intestazione o piè disegnati dal servizio (`title`, `closeButton`, `actions`) il corpo scorre e intestazione e piè restano fermi (`modal-dialog-scrollable`). `false` lascia scorrere l'intera modale. Default `true`. */
    scrollable?: boolean;
    /** Una sola modale per chiave: se ce n'è già una aperta con la stessa `key`, `modal()` restituisce la sua maniglia invece di aprirne un'altra (un doppio clic sul bottone che apre non ne apre due).
     *  Contenuto e opzioni della seconda chiamata si ignorano. */
    key?: string;
    /** Il componente (o servizio) che apre la modale: quando viene distrutto la modale si chiude da sé, senza `canClose` (`afterClosed` dice `'owner'`). Di solito `inject(DestroyRef)`. */
    owner?: DestroyRef;
    /** `'none'`: il focus iniziale lo mette il contenuto, o se ci prova a modale ancora nascosta il suo `[autofocus]`
     *  (default: `[autofocus]`, `.btn-close`, primo focusabile). */
    initialFocus?: 'auto' | 'none';
}

/** Come si è chiusa una modale (`ModalRef.afterClosed`): `action` = un pulsante di `actions` con `closes`; `closed` = `ref.close()` chiamato dal codice (di solito a lavoro finito);
 *  `dismiss` = la X, Escape o un clic fuori (l'utente ha rinunciato); `navigation` = cambio pagina; `owner` = il componente che l'aveva aperta è stato distrutto (`owner`). */
export type ModalCloseReason = 'action' | 'closed' | 'dismiss' | 'navigation' | 'owner';

/** Maniglia di una modale aperta con {@link NotificationService.modal}. */
export interface ModalRef<T = unknown> {
    /** Istanza del componente montato; `null` per un template. */
    readonly instance: T | null;
    /** Chiude rispettando `canClose`; `true` se chiusa davvero. */
    close(): Promise<boolean>;
    /** Risolve alla chiusura, da qualunque via (anche un cambio pagina), dicendo come (`ModalCloseReason`). */
    readonly afterClosed: Promise<ModalCloseReason>;
}

const MODAL_FOCUS_TARGETS = '[autofocus], .btn-close, button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Le modali di contenuto (Bootstrap Modal) che `NotificationService.modal()` apre: costruzione del DOM, piè d'azioni, chiusura
 *  (key, owner, cambio pagina) e ciclo di vita Bootstrap. Separate da SweetAlert perché con lui condividono solo la pila delle
 *  modali aperte (`topModalHost`, dove SweetAlert monta i suoi popup). Il punto d'ingresso per il resto dell'app resta `notify.modal()`. */
@Injectable({ providedIn: 'root' })
export class ModalHostService {
    private readonly translate = inject(TranslateService);
    private readonly isBrowser = injectIsBrowser();
    private readonly document = inject(DOCUMENT);
    private readonly appRef = inject(ApplicationRef);
    private readonly envInjector = inject(EnvironmentInjector);
    private readonly router = inject(Router);
    private modalPromise?: Promise<ModalType>;
    private readonly openModalHosts: HTMLElement[] = [];   // modali Bootstrap aperte, l'ultima in cima
    private readonly modalsByKey = new Map<string, ModalRef<unknown>>();
    private modalSeq = 0;   // id univoci per i titoli delle modali

    /** La modale aperta in cima, se c'è: SweetAlert ci monta dentro i suoi popup e, chiuso un popup, le ridà il focus. */
    topModalHost(): HTMLElement | undefined {
        return this.openModalHosts.at(-1);
    }

    private loadModal(): Promise<ModalType> | null {
        if (!this.isBrowser) return null;
        // Solo il componente Modal dai sorgenti ESM: il bundle intero porterebbe anche Popper.
        return this.modalPromise ??= import('bootstrap/js/src/modal.js').then(module => module.default);
    }

    /** Modale che ospita un componente o un `<ng-template>`: focus intrappolato, Escape, click fuori e
     *  scroll bloccato li dà Bootstrap. Alla chiusura il focus torna a `returnFocusTo` o, senza, all'elemento
     *  che lo aveva all'apertura. Il contenuto può chiamare `confirm`/`toast`:
     *  il popup SweetAlert si apre dentro la modale (`swalTarget`). */
    open<T>(content: Type<T> | TemplateRef<unknown>, options: ModalOptions = {}): ModalRef<T> {
        const open = options.key != null ? this.modalsByKey.get(options.key) : undefined;
        if (open) return open as ModalRef<T>;
        const opener = options.returnFocusTo ?? (this.document.activeElement instanceof HTMLElement ? this.document.activeElement : null);
        const host = this.document.createElement('div');
        host.className = 'modal fade';
        host.tabIndex = -1;
        host.setAttribute('role', 'dialog');
        host.setAttribute('aria-modal', 'true');
        if (options.ariaLabel) host.setAttribute('aria-label', options.ariaLabel);
        const dialog = this.document.createElement('div');
        // Un titolo vuoto o di soli spazi vale come nessun titolo: un `h2` vuoto lascerebbe il dialogo senza nome.
        const title = options.title?.trim() || undefined;
        const drawsChrome = !options.bare && (title != null || options.closeButton != null || (options.actions?.length ?? 0) > 0);
        dialog.className = `modal-dialog ${drawsChrome && (options.scrollable ?? true) ? 'modal-dialog-scrollable' : ''} ${options.dialogClass ?? ''}`.replace(/\s+/g, ' ').trim();
        const slot = this.document.createElement('div');
        slot.className = options.bare ? 'modal-content modal-content-bare' : 'modal-content';
        dialog.appendChild(slot);
        host.appendChild(dialog);

        // Intestazione standard (`title` / `closeButton`): titolo e X sono del servizio, così tutte le modali si chiudono allo stesso modo.
        // `close` è definita più sotto: il clic arriva a modale già costruita.
        const wantsX = options.closeButton ?? title != null;
        if (!options.bare && (title != null || wantsX)) {
            const titleId = `modal-title-${++this.modalSeq}`;
            const header = buildModalHeader(this.document, {
                title, titleId, titleIcon: options.titleIcon,
                closeLabel: wantsX ? this.translate.translate('chiudiAzione') : null,
                onClose: () => void closeWith('dismiss'),
            });
            if (title != null && !options.ariaLabel) host.setAttribute('aria-labelledby', titleId);
            slot.appendChild(header);
        }

        let instance: T | null = null;
        let view: { destroy(): void };
        if (content instanceof TemplateRef) {
            const embedded = content.createEmbeddedView(undefined);
            this.appRef.attachView(embedded);
            for (const node of embedded.rootNodes as Node[]) slot.appendChild(node);
            view = embedded;
        } else {
            const ref = createComponent(content, { environmentInjector: this.envInjector });
            for (const [name, value] of Object.entries(options.inputs ?? {})) ref.setInput(name, value);
            this.appRef.attachView(ref.hostView);
            // Con intestazione/piè del servizio il suo `.modal-body` deve essere figlio diretto del pannello per scorrere: l'elemento host non fa da scatola.
            if (drawsChrome) (ref.location.nativeElement as HTMLElement).style.display = 'contents';
            slot.appendChild(ref.location.nativeElement);
            instance = ref.instance;
            view = ref;
        }
        const effectRefs: EffectRef[] = [];
        // Intestazione o piè del servizio e contenuto senza un suo `.modal-body`: il servizio lo avvolge, così il corpo scorre e non viene tagliato.
        if (drawsChrome && !slot.querySelector('.modal-body')) {
            const body = this.document.createElement('div');
            body.className = 'modal-body';
            for (const node of Array.from(slot.childNodes)) if (!(node instanceof HTMLElement && node.classList.contains('modal-header'))) body.appendChild(node);
            slot.appendChild(body);
        }
        // Piè standard (`actions`): pulsanti, uno alla volta in azione; `closes` chiude dopo la funzione.
        if (!options.bare && options.actions?.length) {
            slot.appendChild(buildModalFooter(this.document, options.actions, {
                label: key => this.translate.translate(key),
                onClose: () => void closeWith('action'),
                watch: fn => effectRefs.push(effect(fn, { injector: this.envInjector })),
            }));
        }

        this.document.body.appendChild(host);
        this.openModalHosts.push(host);

        let resolveClosed!: (reason: ModalCloseReason) => void;
        const afterClosed = new Promise<ModalCloseReason>(resolve => { resolveClosed = resolve; });
        let reason: ModalCloseReason = 'closed';
        let unregisterOwner: (() => void) | undefined;
        let allowed = false;
        let checking = false;
        let bsModal: InstanceType<ModalType> | null = null;
        let shown = false;

        const teardown = (): void => {
            const index = this.openModalHosts.indexOf(host);
            if (index >= 0) this.openModalHosts.splice(index, 1);
            // Un popup SweetAlert ancora aperto qui dentro (es. cambio pagina) sopravvive alla modale.
            const swalContainer = host.querySelector('.swal2-container');
            if (swalContainer) this.document.body.appendChild(swalContainer);
            for (const ref of effectRefs) ref.destroy();
            view.destroy();
            bsModal?.dispose();
            host.remove();
            if (opener?.isConnected) opener.focus({ preventScroll: true });
            unregisterOwner?.();
            releaseKey();
            resolveClosed(reason);
        };
        // La key si libera appena la chiusura è decisa, non a fine animazione: chi chiude e riapre subito la stessa modale ne ottiene una nuova, non la maniglia che sta sparendo.
        const releaseKey = (): void => { if (options.key != null && this.modalsByKey.get(options.key) === ref) this.modalsByKey.delete(options.key); };
        const closeWith = async (why: ModalCloseReason): Promise<boolean> => {
            if (allowed || checking || !host.isConnected) return false;
            checking = true;
            try {
                if (options.canClose && !(await options.canClose())) return false;
            } finally {
                checking = false;
            }
            reason = why;
            allowed = true;
            releaseKey();
            hide();
            return true;
        };
        const close = (): Promise<boolean> => closeWith('closed');
        // Chiusura imposta (cambio pagina, componente distrutto): senza `canClose`, nessuna domanda.
        const force = (why: ModalCloseReason): void => {
            if (!allowed) reason = why;
            allowed = true;
            releaseKey();
            hide();
        };
        // Durante l'apertura Bootstrap ignora hide(): la modale resterebbe aperta, quindi si chiude appena aperta.
        const hide = (): void => {
            if (!bsModal) teardown();
            else if (shown) bsModal.hide();
            else host.addEventListener('shown.bs.modal', () => bsModal?.hide(), { once: true });
        };

        const ref: ModalRef<T> = { instance, close, afterClosed };
        if (options.key != null) this.modalsByKey.set(options.key, ref as ModalRef<unknown>);
        if (options.owner) {
            try { unregisterOwner = options.owner.onDestroy(() => force('owner')); }
            catch { queueMicrotask(() => force('owner')); }   // l'owner era già distrutto
        }

        const loaded = this.loadModal();
        if (!loaded) {
            teardown();
            return ref;
        }
        void loaded.then(Modal => {
            if (allowed) return;
            bsModal = new Modal(host, { backdrop: true, keyboard: options.escape ?? true, focus: true });
            // Escape, click fuori e hide(): tutto passa da qui, dove decide canClose.
            host.addEventListener('hide.bs.modal', e => { if (!allowed) { e.preventDefault(); void closeWith('dismiss'); } });
            host.addEventListener('hidden.bs.modal', teardown);
            // A fine apertura Bootstrap mette il focus sulla modale: con 'none' torna dove l'ha messo il contenuto.
            let contentFocus: HTMLElement | null = null;
            const trackFocus = (e: FocusEvent): void => { if (e.target instanceof HTMLElement && e.target !== host) contentFocus = e.target; };
            host.addEventListener('focusin', trackFocus);
            host.addEventListener('shown.bs.modal', () => {
                shown = true;
                host.removeEventListener('focusin', trackFocus);
                if (options.initialFocus !== 'none') host.querySelector<HTMLElement>(MODAL_FOCUS_TARGETS)?.focus();
                else (contentFocus?.isConnected ? contentFocus : host.querySelector<HTMLElement>('[autofocus]'))?.focus();
            });
            bsModal.show();
        });
        // Cambio pagina avvenuto: via la modale senza domande. Non a NavigationStart: il guard delle modifiche
        // non salvate può ancora annullarlo, e chiede dentro la modale ancora aperta. Solo una navigazione partita dopo l'apertura:
        // una modale aperta durante l'attivazione di una pagina (dal suo costruttore) non si chiude alla fine di quella stessa navigazione.
        const openedDuring = untracked(() => this.router.currentNavigation())?.id ?? -1;
        const nav = this.router.events.subscribe(e => {
            if (!(e instanceof NavigationEnd) || e.id <= openedDuring) return;
            force('navigation');
        });
        void afterClosed.then(() => nav.unsubscribe());

        return ref;
    }
}

/** Intestazione standard di una modale: titolo (con glifo) e X. Funzione pura sul DOM, senza Angular: `onClose` arriva a modale già costruita. */
function buildModalHeader(doc: Document, o: {
    title?: string; titleId: string; titleIcon?: string; closeLabel: string | null; onClose: () => void;
}): HTMLElement {
    const header = doc.createElement('div');
    header.className = 'modal-header';
    if (o.title != null) {
        const titleEl = doc.createElement('h2');
        titleEl.className = 'modal-title h5 mb-0';
        titleEl.id = o.titleId;
        if (o.titleIcon) {
            const icon = doc.createElement('i');
            icon.className = `${o.titleIcon} me-2`;
            icon.setAttribute('aria-hidden', 'true');
            titleEl.appendChild(icon);
        }
        titleEl.appendChild(doc.createTextNode(o.title));
        header.appendChild(titleEl);
    }
    if (o.closeLabel != null) {
        const x = doc.createElement('button');
        x.type = 'button';
        x.className = 'btn-close';
        x.setAttribute('aria-label', o.closeLabel);
        x.addEventListener('click', o.onClose);
        header.appendChild(x);
    }
    return header;
}

/** Piè standard (`actions`): un'azione alla volta (finché non finisce i pulsanti sono `aria-disabled` e `aria-busy`, e il click è
 *  ignorato), `closes` chiude dopo la funzione salvo che risolva `false`. `watch` tiene lo stato `disabled` dell'azione allineato ai
 *  signal che legge. L'attributo `disabled` va solo a un pulsante fermo e senza focus: durante un'azione, o sul pulsante che ha il
 *  focus, lo stato è `aria-disabled` e il click è ignorato, come in `BaseActionComponent`. Un pulsante disabilitato perde il focus, che
 *  cadrebbe su <body> a chi ha appena premuto da tastiera (e lì resterebbe, con la modale ancora aperta). */
function buildModalFooter(doc: Document, actions: readonly ModalAction[], o: {
    label: (key: string) => string; onClose: () => void; watch: (fn: () => void) => void;
}): HTMLElement {
    const footer = doc.createElement('div');
    footer.className = 'modal-footer';
    const buttons: { el: HTMLButtonElement; action: ModalAction; off: boolean }[] = [];
    let busy = false;
    const sync = (b: { el: HTMLButtonElement; action: ModalAction; off: boolean }): void => {
        b.el.disabled = b.off && !busy && doc.activeElement !== b.el;
        const soloAria = !b.el.disabled && (busy || b.off);
        b.el.classList.toggle('disabled', soloAria);
        if (soloAria) b.el.setAttribute('aria-disabled', 'true'); else b.el.removeAttribute('aria-disabled');
    };
    const setBusy = (value: boolean): void => {
        busy = value;
        for (const b of buttons) { sync(b); if (value) b.el.setAttribute('aria-busy', 'true'); else b.el.removeAttribute('aria-busy'); }
    };
    for (const action of actions) {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = `btn btn-touch ${MODAL_ACTION_CLASS[action.variant ?? 'secondary']}`;
        if (action.icon) {
            const icon = doc.createElement('i');
            icon.className = `${action.icon} me-2`;
            icon.setAttribute('aria-hidden', 'true');
            button.appendChild(icon);
        }
        button.appendChild(doc.createTextNode(o.label(action.label)));
        button.addEventListener('click', () => {
            if (busy || entry.off) return;
            void (async () => {
                setBusy(true);
                let keepOpen = false;
                try {
                    keepOpen = (await action.action?.()) === false;
                } finally {
                    setBusy(false);
                }
                if (action.closes && !keepOpen) o.onClose();
            })();
        });
        const entry = { el: button, action, off: false };
        buttons.push(entry);
        if (action.disabled) {
            const fn = action.disabled;
            o.watch(() => { entry.off = fn(); sync(entry); });
        }
        footer.appendChild(button);
    }
    return footer;
}
