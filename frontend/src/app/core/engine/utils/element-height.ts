/** Chiama `onHeight` con l'altezza dell'elemento (`offsetHeight`) subito e a ogni cambio, anche quando un breakpoint lo
 *  nasconde (0). Restituisce la funzione che smette di osservare. Solo nel browser: `ResizeObserver` in SSR non c'è. */
export function observeHeight(el: HTMLElement, onHeight: (height: number) => void): () => void {
    const write = (): void => onHeight(el.offsetHeight);
    write();
    const observer = new ResizeObserver(write);
    observer.observe(el);
    return () => observer.disconnect();
}

/** Chiama `onResize` a ogni cambio di larghezza o altezza dell'elemento, compresa la prima notifica che il browser manda quando
 *  l'osservazione parte. Per chi misura più elementi insieme (quante voci entrano in una riga) e non ha bisogno del solo valore
 *  dell'altezza. Restituisce la funzione che smette di osservare. Solo nel browser, come {@link observeHeight}. */
export function observeSize(el: HTMLElement, onResize: () => void): () => void {
    const observer = new ResizeObserver(() => onResize());
    observer.observe(el);
    return () => observer.disconnect();
}
