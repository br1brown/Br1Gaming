import { DestroyRef, Directive, ElementRef, inject, Injector, input, isDevMode } from '@angular/core';
import { TranslateService } from '../services/translate.service';
import type { LightboxSource } from '../components/image-lightbox/image-lightbox-overlay.component';
import { injectIsBrowser } from '../utils/platform';

let altMancanteSegnalato = false;

/** Le immagini ingrandibili ora in pagina: una serie (`appLightboxGroup`) si compone cercando qui quelle con lo stesso nome. */
const inPagina = new Set<LightboxActivatable>();

/** Attivazione lightbox condivisa da `AssetDirective` e `LightboxDirective`. `ImageLightboxService`
 *  (CDK Overlay) si importa dinamicamente solo dentro `onLightboxActivate()`, mai in cima al file:
 *  un `import` statico lo trascinerebbe nel bundle eager anche dove il lightbox resta spento. */
@Directive({
    host: {
        '[class.cursor-zoom-in]': 'lightboxCursor',
        '[attr.tabindex]': 'lightboxTabIndex',
        '[attr.role]': 'lightboxRole',
        '[attr.aria-haspopup]': 'lightboxHasPopup',
        '[attr.aria-label]': 'lightboxAriaLabel',
        '(click)': 'onLightboxActivate($event)',
        '(keydown.enter)': 'onLightboxActivate($event)',
        '(keydown.space)': 'onLightboxActivate($event)',
    },
})
export abstract class LightboxActivatable {
    private readonly injector = inject(Injector);
    private readonly translate = inject(TranslateService);
    protected readonly hostEl = inject(ElementRef).nativeElement as HTMLElement;
    protected readonly isBrowser = injectIsBrowser();

    /** Nome di una serie: le immagini ingrandibili con lo stesso nome si sfogliano dal lightbox con le frecce (e i tasti ← →),
     *  nell'ordine in cui stanno nella pagina. `<img appAsset="foto1" [appAssetLightbox]="true" appLightboxGroup="galleria">`. */
    readonly appLightboxGroup = input('');

    constructor() {
        inPagina.add(this);
        inject(DestroyRef).onDestroy(() => inPagina.delete(this));
    }

    /** Falso: nessuna affordance (cursore/tabindex/role) e attivazione no-op. */
    protected abstract lightboxEnabled(): boolean;
    /** Cosa aprire; `null` per non aprire nulla anche a `lightboxEnabled()` vero. */
    protected abstract lightboxSource(): LightboxSource | null;

    protected get lightboxCursor(): boolean {
        return this.lightboxEnabled();
    }

    protected get lightboxTabIndex(): number | null {
        return this.lightboxEnabled() ? 0 : null;
    }

    protected get lightboxRole(): string | null {
        return this.lightboxEnabled() ? 'button' : null;
    }

    /** Dice a chi usa uno screen reader che il bottone apre un dialog, non un'azione sul posto. */
    protected get lightboxHasPopup(): string | null {
        return this.lightboxEnabled() ? 'dialog' : null;
    }

    /** Con `role="button"` `alt` smette di contare: lo specchiamo qui. Senza `alt` il bottone resterebbe
     *  senza nome (WCAG 4.1.2), quindi ripieghiamo su un'etichetta di serie. */
    protected get lightboxAriaLabel(): string | null {
        if (!this.lightboxEnabled()) return null;
        const alt = this.altText();
        if (!alt && isDevMode() && this.isBrowser && !altMancanteSegnalato) {
            altMancanteSegnalato = true;
            console.warn('Immagine ingrandibile senza alt: uso il nome di serie, che non è una descrizione.', this.hostEl);
        }
        return alt || this.translate.translate('lightboxIngrandisci');
    }

    protected altText(): string {
        return this.hostEl.getAttribute('alt')?.trim() ?? '';
    }

    protected async onLightboxActivate(event?: Event): Promise<void> {
        if (!this.lightboxEnabled() || !this.isBrowser) return;
        const source = this.lightboxSource();
        if (!source) return;
        event?.preventDefault();
        const { ImageLightboxService } = await import('../services/image-lightbox.service');
        void this.injector.get(ImageLightboxService).open(source, this.altText(), this.hostEl, this.series());
    }

    /** Le immagini della stessa serie ancora apribili, nell'ordine della pagina, e la posizione di questa. */
    private series(): { items: { source: LightboxSource; alt: string }[]; index: number } | undefined {
        const nome = this.appLightboxGroup();
        if (!nome) return undefined;
        const voci = [...inPagina]
            .filter(v => v.appLightboxGroup() === nome && v.lightboxEnabled())
            .map(v => ({ v, source: v.lightboxSource() }))
            .filter((x): x is { v: LightboxActivatable; source: LightboxSource } => x.source !== null)
            .sort((a, b) => (a.v.hostEl.compareDocumentPosition(b.v.hostEl) & 4) ? -1 : 1);   // 4 = DOCUMENT_POSITION_FOLLOWING
        return { items: voci.map(x => ({ source: x.source, alt: x.v.altText() })), index: Math.max(0, voci.findIndex(x => x.v === this)) };
    }
}
