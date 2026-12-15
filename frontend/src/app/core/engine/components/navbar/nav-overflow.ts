import { afterNextRender, DOCUMENT, effect, inject, Injector, signal, untracked, type ElementRef, type Signal } from '@angular/core';
import { isDesktopViewport } from '../../utils/breakpoints';
import { observeSize } from '../../utils/element-height';
import { injectIsBrowser } from '../../utils/platform';

/** Gli elementi della riga della navbar che la misura dell'overflow legge. Signal di `viewChild`: possono nascere e sparire. */
export interface NavOverflowElements {
    /** Il contenitore della riga: la sua larghezza interna è lo spazio di tutto. */
    container: Signal<ElementRef<HTMLElement> | undefined>;
    /** La lista delle voci di primo livello (il suo genitore porta il `gap` fra i blocchi). */
    list: Signal<ElementRef<HTMLElement> | undefined>;
    /** Una per voce di primo livello, nell'ordine del menu. */
    items: Signal<readonly ElementRef<HTMLElement>[]>;
    /** Il toggle «Altro», quando esiste: la sua larghezza vera al posto della stima. */
    altro: Signal<ElementRef<HTMLElement> | undefined>;
    /** Gli altri blocchi della riga (marchio, menu utente, selettori) che tolgono spazio alle voci. */
    others: Signal<ElementRef<HTMLElement> | undefined>[];
}

/** Larghezza stimata del toggle «Altro» prima che esista: generosa, nel peggiore dei casi una voce in più nel dropdown al primo giro,
 *  mai contenuto tagliato. */
const ALTRO_WIDTH_ESTIMATE_FALLBACK = 96;

/** Quante voci di primo livello della navbar entrano in riga; le altre vanno nel dropdown «Altro». Da md in su: Bootstrap forza
 *  `flex-wrap: nowrap` su `.navbar-expand-md`, e le voci in eccesso uscirebbero dalla finestra senza scroll. Sotto md il pannello
 *  impila già tutto: tutte visibili. Sempre attivo, qualunque sia il numero di voci: il conteggio non dice niente sulla larghezza
 *  reale (un'etichetta lunga può non entrare anche con poche voci). `remeasureOn` legge i signal che cambiano le larghezze senza
 *  cambiare la dimensione di un elemento osservato (lingua, login, il menu stesso). In un injection context. */
export function injectNavOverflow(count: Signal<number>, els: NavOverflowElements, remeasureOn: () => void): Signal<number> {
    const isBrowser = injectIsBrowser();
    const injector = inject(Injector);
    const document = inject(DOCUMENT);
    /** Parte da "tutte visibili" (come prima dell'idratazione) e si corregge appena il layout reale è misurabile. */
    const visibleCount = signal(count());
    const measured = signal(false);

    const recompute = (): void => {
        const total = count();
        if (!isBrowser || !isDesktopViewport()) {
            visibleCount.set(total);
            return;
        }
        const container = els.container()?.nativeElement;
        const items = els.items();
        if (!container || items.length !== total) return;

        // Letto dal CSS (.navbar-collapse { gap: var(--space-3) }), non duplicato qui: se il token cambia, il calcolo resta
        // allineato. 16px solo se non misurabile.
        const collapse = els.list()?.nativeElement.parentElement;
        const gap = (collapse && parseFloat(getComputedStyle(collapse).columnGap)) || 16;
        // clientWidth comprende il padding: con la linea del contenuto (.shell-line) è il rientro dal bordo, fino a centinaia
        // di px su uno schermo largo, e non è spazio per le voci.
        const style = getComputedStyle(container);
        const others = els.others.map(ref => ref()?.nativeElement.offsetWidth ?? 0);
        const available = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
            - others.reduce((a, b) => a + b, 0)
            - gap * others.length;   // un gap fra ogni blocco e il successivo

        const widths = items.map(ref => ref.nativeElement.offsetWidth);
        const fitCount = (budget: number): number => {
            let used = 0;
            let n = 0;
            for (const w of widths) {
                const next = used + (n > 0 ? gap : 0) + w;
                if (next > budget) break;
                used = next;
                n++;
            }
            return n;
        };
        let n = fitCount(available);
        if (n < widths.length) {
            // Non entrano tutte: si riserva anche lo spazio del toggle «Altro» e si ricalcola.
            const altroWidth = els.altro()?.nativeElement.offsetWidth || ALTRO_WIDTH_ESTIMATE_FALLBACK;
            n = fitCount(available - gap - altroWidth);
        }
        visibleCount.set(n);
    };

    afterNextRender(() => measured.set(true));
    // Un font custom può ancora scaricarsi alla prima misura (larghezze del font di fallback): fonts.ready corregge dopo il download.
    if (isBrowser) void document.fonts?.ready.then(recompute);
    // Le voci in overflow sono position:absolute: il loro cambio di larghezza non fa scattare l'osservatore, da qui il ricalcolo
    // esplicito (il menu tracciato perché un resolver async può leggere vuoto per un momento dopo l'idratazione).
    effect(() => {
        remeasureOn();
        count();
        afterNextRender(recompute, { injector });
    });
    // Gli elementi della riga possono nascere, sparire o cambiare dopo il primo render: la lista arriva con un menu risolto in
    // ritardo, il marchio cambia con il ruolo della rotta (`<span>` sulla home, `<a>` altrove), l'area login appare col login.
    // Si osservano quelli attuali, e a ogni cambio si rimisura.
    effect(onCleanup => {
        if (!measured()) return;
        const observed = [els.container(), els.list(), ...els.others.map(ref => ref())]
            .map(ref => ref?.nativeElement)
            .filter((el): el is HTMLElement => !!el);
        const stops = untracked(() => observed.map(el => observeSize(el, recompute)));
        afterNextRender(recompute, { injector });
        onCleanup(() => stops.forEach(stop => stop()));
    });
    return visibleCount.asReadonly();
}
