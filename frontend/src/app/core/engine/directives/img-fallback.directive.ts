import { computed, Directive, ElementRef, inject, input, signal } from '@angular/core';

/** Segnaposto di un'immagine non raggiungibile: una cornice col glifo "immagine" in grigio medio,
 *  leggibile su fondo chiaro e scuro (lo sfondo lo dà `.asset-broken` dal tema). Inline: non può
 *  fallire a sua volta, e `img-src data:` è già nella CSP del template. */
export const BROKEN_IMAGE_PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#8a8f98" stroke-width="3" '
    + 'stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="14" width="44" height="36" rx="4"/>'
    + '<circle cx="24" cy="27" r="4"/><path d="M12 46l13-13 9 9 7-7 11 11"/></svg>');

/** Per un `<img>` con `src` diretto (`[src]="url"`): se il file non si carica mostra un segnaposto invece dell'icona rotta
 *  del browser, o nulla se l'immagine è decorativa (`alt=""`). Stesso stato e stesse classi di `AssetDirective`: la
 *  directive riceve `src` e `srcset` come input e li riscrive lei, così il segnaposto non è un DOM toccato a mano che
 *  il prossimo cambio di `src` lascerebbe lì. */
@Directive({
    selector: 'img[appImgFallback]',
    host: {
        '[attr.src]': 'currentSrc()',
        '[attr.srcset]': 'currentSrcset()',
        '[class.asset-broken]': 'isBroken()',
        '[class.asset-broken--decorative]': 'isBroken() && isDecorative()',
        '(error)': 'onError()',
    },
})
export class ImgFallbackDirective {
    private readonly img = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;

    readonly src = input<string | null>();
    readonly srcset = input<string | null>();

    /** Il `src` che non si è caricato: legato al valore, così un `src` nuovo riprova invece di restare sul segnaposto. */
    private readonly broken = signal<{ src: string | null | undefined } | null>(null);
    protected readonly isBroken = computed(() => {
        const b = this.broken();
        return b !== null && b.src === this.src();
    });

    protected readonly currentSrc = computed(() => this.isBroken() ? BROKEN_IMAGE_PLACEHOLDER : (this.src() ?? null));
    protected readonly currentSrcset = computed(() => this.isBroken() ? null : (this.srcset() ?? null));

    protected onError(): void {
        if (!this.isBroken()) this.broken.set({ src: this.src() });
    }

    /** Decorativa (alt=""): nessun segnaposto, sparisce (stessa regola di AssetDirective). */
    protected isDecorative(): boolean {
        return this.img.getAttribute('alt') === '';
    }
}
