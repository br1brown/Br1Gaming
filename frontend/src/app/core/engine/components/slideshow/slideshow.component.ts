import { Component, ElementRef, Injector, computed, effect, inject, input, model, signal, untracked, viewChild } from '@angular/core';
import { ImgFallbackDirective } from '../../directives/img-fallback.directive';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { AssetService } from '../../services/asset.service';
import { ALLOWED_WIDTHS } from '../../asset-config';
import { injectPrefersReducedMotion } from '../../utils/breakpoints';
import { injectIsBrowser } from '../../utils/platform';

/** Una foto della presentazione: l'id di `mapping.json` o lo slug di un file caricato nel backend, e la sua descrizione. */
export interface SlideshowSlide { image: string; alt: string }

/** Una serie di foto che si danno il cambio in dissolvenza, dentro lo spazio che le dà chi la ospita (riempie l'host, `object-fit: cover`).
 *  `<app-slideshow [slides]="foto" [lightbox]="true" />` per una galleria; dietro un blocco di testo (una hero) `[controls]="false"`
 *  e `[(paused)]` legato a un pulsante di chi la ospita.
 *
 *  Cosa garantisce:
 *  - la prima foto è nell'HTML del server (`priority` per quella sopra la piega); delle altre si carica solo la successiva;
 *  - con due o più foto c'è il pulsante pausa/riprendi (WCAG 2.2.2), e con «riduci movimento» parte ferma;
 *  - un lettore di schermo sente solo la foto mostrata;
 *  - con `lightbox` un click la ingrandisce, e dal lightbox si sfoglia tutta la serie: intanto la presentazione è ferma, e alla
 *    chiusura riparte dalla foto a cui si è arrivati. */
@Component({
    selector: 'app-slideshow',
    imports: [ImgFallbackDirective, TranslatePipe],
    templateUrl: './slideshow.component.html',
    styleUrl: './slideshow.component.scss',
    // Nessuna posizione sull'host: la decide chi lo ospita (dentro una `.ratio`, o `position-absolute` dietro una hero).
    host: { class: 'd-block', '[style.--slideshow-fade.ms]': 'fadeMs()' },
})
export class SlideshowComponent {
    private readonly asset = inject(AssetService);
    private readonly injector = inject(Injector);
    private readonly isBrowser = injectIsBrowser();
    private readonly reducedMotion = injectPrefersReducedMotion();

    /** Le foto, nell'ordine in cui si mostrano, in tondo. */
    readonly slides = input.required<readonly SlideshowSlide[]>();
    /** Millisecondi fra un cambio e il successivo. */
    readonly intervalMs = input(5000);
    /** Durata della dissolvenza, in millisecondi. */
    readonly fadeMs = input(600);
    /** Larghezza chiesta al server per ogni foto (una di `ALLOWED_WIDTHS`). */
    readonly width = input<(typeof ALLOWED_WIDTHS)[number]>(1600);
    /** La prima foto è l'immagine principale sopra la piega (LCP): si carica subito e con precedenza. */
    readonly priority = input(false);
    /** Un click sulla foto la ingrandisce, e dal lightbox si sfoglia la serie. */
    readonly lightbox = input(false);
    /** Il pulsante pausa/riprendi sulla foto. `false` quando lo offre chi ospita la presentazione, con `[(paused)]`. */
    readonly controls = input(true);
    /** Presentazione ferma. Con «riduci movimento» parte `true`. */
    readonly paused = model(false);

    /** Due strati sovrapposti: quello attivo si vede, l'altro tiene già la foto successiva. */
    protected readonly active = signal<'a' | 'b'>('a');
    private readonly indexA = signal(0);
    private readonly indexB = signal(1);
    private readonly lightboxOpen = signal(false);
    private swapTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly zoomButton = viewChild<ElementRef<HTMLElement>>('zoom');

    protected readonly cycles = computed(() => this.slides().length > 1);
    protected readonly layerA = computed(() => this.layer(this.indexA()));
    /** Il secondo strato esiste solo nel browser e solo se c'è una seconda foto: il server ne manda una. */
    protected readonly layerB = computed(() => this.isBrowser && this.cycles() ? this.layer(this.indexB()) : null);
    protected readonly current = computed(() => this.slides()[this.currentIndex()] ?? null);

    constructor() {
        effect(() => { if (this.reducedMotion()) untracked(() => this.paused.set(true)); });
        effect(onCleanup => {
            if (!this.isBrowser || this.paused() || this.lightboxOpen() || !this.cycles()) return;
            const timer = setInterval(() => this.show(this.currentIndex() + 1), this.intervalMs());
            onCleanup(() => clearInterval(timer));
        });
        effect(onCleanup => onCleanup(() => { if (this.swapTimer !== null) clearTimeout(this.swapTimer); }));
    }

    private currentIndex(): number {
        return this.active() === 'a' ? this.indexA() : this.indexB();
    }

    private layer(index: number): { src: string; alt: string } | null {
        const slides = this.slides();
        const slide = slides[((index % slides.length) + slides.length) % slides.length];
        return slide ? { src: this.asset.getUrl(slide.image, this.width()), alt: slide.alt } : null;
    }

    /** Porta in vista la foto `index`: la mette nello strato nascosto, scambia gli strati e, a dissolvenza finita, prepara la successiva
     *  in quello appena nascosto (prima cambierebbe sotto gli occhi di chi guarda). */
    private show(index: number): void {
        const n = this.slides().length;
        if (n < 2) return;
        const target = ((index % n) + n) % n;
        if (target === this.currentIndex()) return;
        const hidden = this.active() === 'a' ? this.indexB : this.indexA;
        const shown = this.active() === 'a' ? this.indexA : this.indexB;
        hidden.set(target);
        this.active.update(l => l === 'a' ? 'b' : 'a');
        if (this.swapTimer !== null) clearTimeout(this.swapTimer);
        this.swapTimer = setTimeout(() => { this.swapTimer = null; shown.set((target + 1) % n); }, this.fadeMs());
    }

    protected async enlarge(): Promise<void> {
        const slides = this.slides();
        const index = this.currentIndex();
        const slide = slides[index];
        const trigger = this.zoomButton()?.nativeElement;
        if (!slide || !trigger) return;
        // Import dinamico, come le direttive del lightbox: fuori dal bundle iniziale di chi non ingrandisce niente.
        const { ImageLightboxService } = await import('../../services/image-lightbox.service');
        this.lightboxOpen.set(true);
        try {
            const end = await this.injector.get(ImageLightboxService).open({ assetId: slide.image }, slide.alt, trigger,
                { items: slides.map(s => ({ source: { assetId: s.image }, alt: s.alt })), index });
            this.show(end);
        } finally {
            this.lightboxOpen.set(false);
        }
    }
}
