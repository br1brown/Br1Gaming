import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';
import { BottomBarsService } from '../services/bottom-bars.service';

/**
 * Una barra fissa in fondo allo schermo del progetto («Chiama», «Salva / Annulla»): `<div appBarraFondo>…</div>`. La classe
 * `barra-fondo` la mette in fondo, a tutta larghezza, col fondo della pagina e lo spazio della zona sicura del telefono; la
 * direttiva ne misura l'altezza (anche quando cambia o la barra si nasconde con `d-md-none`) e la dichiara a `BottomBarsService`.
 * Così «torna su», banner dei cookie e scorrimento da tastiera le restano sopra senza CSS a mano.
 */
@Directive({
    selector: '[appBarraFondo]',
    host: { class: 'barra-fondo' },
})
export class BarraFondoDirective {
    constructor() {
        const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
        const bars = inject(BottomBarsService);
        let observer: ResizeObserver | null = null;
        afterNextRender(() => {
            const measure = (): void => bars.set(this, el.offsetHeight);
            measure();
            observer = new ResizeObserver(measure);
            observer.observe(el);
        });
        inject(DestroyRef).onDestroy(() => {
            observer?.disconnect();
            bars.remove(this);
        });
    }
}
