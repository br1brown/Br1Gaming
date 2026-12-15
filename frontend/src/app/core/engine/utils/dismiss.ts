import { DestroyRef, DOCUMENT, ElementRef, Signal, effect, inject, untracked } from '@angular/core';
import { injectIsBrowser } from './platform';

/** Opzioni di `injectDismiss`. */
export interface DismissOptions {
    /** Stato di apertura del pannello: mentre è `true` il pannello è in cima alla pila e ascolta. */
    open: Signal<boolean>;
    /** Chiude il pannello (Escape o click fuori). */
    close: () => void;
    /** Dove riportare il focus quando si chiude con Escape (di solito il bottone che l'ha aperto):
     *  letto al momento della chiusura, prima di `close()`. Il click fuori non sposta il focus. */
    returnFocus?: () => HTMLElement | null | undefined;
    /** Chiude al click fuori dall'host del componente. Default `true`. */
    outsideClick?: boolean;
    /** Elemento che contiene il pannello aperto e il suo trigger: un altro pannello che si apre fuori da lì
     *  chiude questo. Default l'host; da stringere quando lo stesso host ospita pannelli indipendenti. */
    region?: () => HTMLElement | null | undefined;
}

interface Layer {
    close: () => void;
    returnFocus?: () => HTMLElement | null | undefined;
    region: () => HTMLElement;
}

const stacks = new WeakMap<Document, Layer[]>();
/** Contenitori che gestiscono Escape per conto loro. */
const ESCAPE_OWNERS = '.cdk-overlay-container, .modal.show, .swal2-container';

/** Escape chiude solo il pannello più recente della pila (nested: prima il dropdown, poi il menu che
 *  lo contiene) e ridà il focus al trigger; clic fuori chiude; aprirne uno chiude quelli che non lo contengono. Non riguarda CDK Overlay, che ha un
 *  dispatcher proprio. Da chiamare in un injection context. */
export function injectDismiss(options: DismissOptions): void {
    if (!injectIsBrowser()) return;
    const doc = inject(DOCUMENT);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const stack = stackFor(doc);
    const layer: Layer = {
        close: options.close,
        returnFocus: options.returnFocus,
        region: () => options.region?.() ?? host,
    };

    const remove = (): void => {
        const i = stack.indexOf(layer);
        if (i !== -1) stack.splice(i, 1);
    };

    effect(() => {
        if (options.open()) {
            if (stack.includes(layer)) return;
            // Un pannello alla volta, salvo gli annidati: chi si apre chiude i pannelli che non lo contengono.
            untracked(() => {
                const mine = layer.region();
                for (const other of [...stack]) if (!other.region().contains(mine)) other.close();
            });
            stack.push(layer);
        } else {
            remove();
        }
    });

    if (options.outsideClick !== false) {
        const onClick = (event: MouseEvent): void => {
            if (options.open() && !host.contains(event.target as Node)) options.close();
        };
        doc.addEventListener('click', onClick);
        destroyRef.onDestroy(() => doc.removeEventListener('click', onClick));
    }
    destroyRef.onDestroy(remove);
}

function stackFor(doc: Document): Layer[] {
    let stack = stacks.get(doc);
    if (!stack) {
        const layers: Layer[] = [];
        stack = layers;
        stacks.set(doc, layers);
        // Un solo listener per documento: decide la pila, non l'ordine di registrazione dei componenti.
        doc.addEventListener('keydown', (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            const top = layers.at(-1);
            if (!top) return;
            // Un Escape nato dentro un livello che si chiude da sé (overlay CDK, modale Bootstrap, SweetAlert) è suo: chiude quello,
            // non anche il pannello sotto. Salvo che il pannello stia lì dentro (un dropdown in una modale): allora è lui il più interno.
            const owner = event.target instanceof Element ? event.target.closest(ESCAPE_OWNERS) : null;
            if (owner && !owner.contains(top.region())) return;
            const target = top.returnFocus?.();
            top.close();
            if (target) returnFocusTo(target);
        });
    }
    return stack;
}

/** Da chiamare al clic su `trigger` che apre qualcosa (una modale, una conferma); la funzione restituita, chiamata alla
 *  chiusura, ridà il focus. Se `trigger` sta in un menu che si chiude col clic (una voce di dropdown, il menu mobile
 *  della navbar), sparisce con lui e il focus finirebbe sul `body`: allora va al bottone che apre quel menu, trovato da
 *  `aria-controls` o, per convenzione Bootstrap, dall'`aria-expanded` dello stesso `.dropdown`, e così via verso
 *  l'esterno. Vince il primo ancora visibile alla chiusura (WCAG 2.4.3). */
export function captureFocusReturn(trigger: HTMLElement): () => void {
    const chain: HTMLElement[] = [trigger];
    const doc = trigger.ownerDocument;
    for (let el = trigger.parentElement; el && el !== doc.body; el = el.parentElement) {
        const last = chain.at(-1)!;
        let toggle: HTMLElement | undefined;
        if (el.id) {
            const t = doc.querySelector<HTMLElement>(`[aria-controls~="${CSS.escape(el.id)}"]`);
            if (t && !el.contains(t)) toggle = t;
        }
        if (!toggle && el.matches('.dropdown, .dropup, .dropstart, .dropend, .btn-group')) {
            toggle = Array.from(el.querySelectorAll<HTMLElement>('[aria-expanded]')).find(t => !t.contains(last));
        }
        if (toggle && !chain.includes(toggle)) chain.push(toggle);
    }
    return () => {
        const target = chain.find(el => el.isConnected && el.checkVisibility());
        if (target) returnFocusTo(target);
    };
}

/** Il focus torna al trigger senza scroll automatico: un `focus()` semplice su un elemento sticky
 *  nella fascia coperta da `scroll-padding-top` lo farebbe scorrere per "scoprirlo". Solo se il
 *  trigger è davvero fuori schermo lo si riporta in vista (WCAG 2.4.7). */
function returnFocusTo(target: HTMLElement): void {
    target.focus({ preventScroll: true });
    requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        const view = target.ownerDocument.defaultView;
        if (view && (rect.bottom <= 0 || rect.top >= view.innerHeight)) target.scrollIntoView({ block: 'nearest' });
    });
}
