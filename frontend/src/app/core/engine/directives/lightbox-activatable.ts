import { Directive, ElementRef, inject, Injector, isDevMode } from '@angular/core';
import { TranslateService } from '../services/translate.service';
import type { LightboxSource } from '../components/image-lightbox/image-lightbox-overlay.component';
import { injectIsBrowser } from '../utils/platform';

let altMancanteSegnalato = false;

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

    private altText(): string {
        return this.hostEl.getAttribute('alt')?.trim() ?? '';
    }

    protected async onLightboxActivate(event?: Event): Promise<void> {
        if (!this.lightboxEnabled() || !this.isBrowser) return;
        const source = this.lightboxSource();
        if (!source) return;
        event?.preventDefault();
        const { ImageLightboxService } = await import('../services/image-lightbox.service');
        this.injector.get(ImageLightboxService).open(source, this.altText(), this.hostEl);
    }
}
