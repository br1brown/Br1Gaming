import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** L'immagine dell'apertura: `src` già risolto (asset, blob, URL), `alt` obbligatorio (`''` se è solo decorativa, WCAG 1.1.1). */
export interface ImmagineApertura {
    src: string;
    alt: string;
}

/**
 * Un'apertura pronta: immagine a tutta larghezza (o il colore primario senza immagine) e sopra il contenuto proiettato
 * (titolo, testo, bottoni), da usare nel template di un `BaseAperturaComponent`. Sale sotto una navbar `navbar.sopra`
 * da sé (`.sotto-navbar`), col contenuto sempre sotto la barra.
 *
 * Il testo è bianco su un velo nero al 60%, su tutta l'immagine (`velo: 'pieno'`) o solo dietro al testo
 * (`'riquadro'`): su qualunque immagine il fondo resta al massimo #666 e il bianco ci sta sopra a 5.7:1 (WCAG 1.4.3),
 * che la foto sia chiara o scura. Link sottolineati e anello di focus bianchi, per la stessa ragione.
 *
 * L'immagine è il primo elemento grande della pagina (LCP): parte subito (`fetchpriority="high"`, mai in differita) e
 * copre il riquadro senza deciderne l'altezza, quindi niente salti mentre arriva. L'altezza la dà `altezza`, come
 * minimo: con il testo ingrandito o il telefono in orizzontale il riquadro cresce invece di tagliarlo (WCAG 1.4.4, 1.4.10).
 */
@Component({
    selector: 'app-apertura-immagine',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="apertura-immagine sotto-navbar" [class]="'apertura-immagine--' + altezza()" [class.apertura-immagine--riquadro]="velo() === 'riquadro'">
            @if (immagine(); as img) {
                <img class="apertura-immagine__img" [src]="img.src" [alt]="img.alt" fetchpriority="high" loading="eager" decoding="async" />
            }
            <div class="apertura-immagine__corpo shell-line">
                <div class="apertura-immagine__testo ultimo-a-filo">
                    <ng-content />
                </div>
            </div>
        </div>
    `,
    styleUrl: './apertura-immagine.component.scss',
})
export class AperturaImmagineComponent {
    /** L'immagine di sfondo; `null` = il colore primario del tema. */
    readonly immagine = input<ImmagineApertura | null>(null);
    /** Altezza minima: `'schermo'` tutta la finestra, `'meta'` metà (di serie), `'contenuto'` quanto serve al testo. */
    readonly altezza = input<'schermo' | 'meta' | 'contenuto'>('meta');
    /** Dove sta il velo che garantisce il contrasto: su tutta l'immagine (di serie) o solo dietro al testo. */
    readonly velo = input<'pieno' | 'riquadro'>('pieno');
}
