/** Chiama `onHeight` con l'altezza dell'elemento (`offsetHeight`) subito e a ogni cambio, anche quando un breakpoint lo
 *  nasconde (0). Restituisce la funzione che smette di osservare. Solo nel browser: `ResizeObserver` in SSR non c'è. */
export function observeHeight(el: HTMLElement, onHeight: (height: number) => void): () => void {
    const write = (): void => onHeight(el.offsetHeight);
    write();
    const observer = new ResizeObserver(write);
    observer.observe(el);
    return () => observer.disconnect();
}
