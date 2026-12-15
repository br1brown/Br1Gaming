import { DOCUMENT, Injectable, inject } from '@angular/core';
import { injectIsBrowser } from '../utils/platform';

/**
 * Le fasce fisse in fondo allo schermo (fascia offline dell'Engine, barre del progetto con `appBarraFondo`): ognuna dichiara la sua
 * altezza, il servizio scrive la somma in `--bottomBarOffset` sulla radice. Da lì la leggono già pulsante «torna su», pausa
 * dell'animazione, banner dei cookie, spazio in fondo al footer e `scroll-padding-bottom` (il focus da tastiera non finisce
 * sotto una barra, WCAG 2.4.11). Una barra sola che scrive la variabile a mano cancellerebbe quella delle altre.
 */
@Injectable({ providedIn: 'root' })
export class BottomBarsService {
    private readonly isBrowser = injectIsBrowser();
    private readonly document = inject(DOCUMENT);
    private readonly heights = new Map<object, number>();

    /** Altezza attuale di una barra (0 se nascosta); `owner` è una chiave qualunque, la stessa per `remove`. */
    set(owner: object, height: number): void {
        this.heights.set(owner, Math.max(0, height));
        this.write();
    }

    /** La barra non c'è più. */
    remove(owner: object): void {
        if (this.heights.delete(owner)) this.write();
    }

    private write(): void {
        if (!this.isBrowser) return;
        const total = [...this.heights.values()].reduce((sum, h) => sum + h, 0);
        const style = this.document.documentElement.style;
        if (total > 0) style.setProperty('--bottomBarOffset', `${total}px`);
        else style.removeProperty('--bottomBarOffset');
    }
}
