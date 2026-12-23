import { DestroyRef, Directive, effect, inject, input, output, signal } from '@angular/core';
import { ImgBuilderService, type CardOptions, type ImgBuildOptions, type ImgBuildSpec } from '../services/img-builder.service';
import { injectIsBrowser } from '../utils/platform';

/**
 * Configurazione per renderizzare un'immagine via ImgBuilderService:
 * estende ImgBuildOptions col testo da disegnare. L'`alt` non e' qui dentro
 * — va sull'<img> come attributo HTML standard.
 */
export interface ImgRenderConfig extends ImgBuildOptions {
    text: string;
}

/** Una card nello stile delle og:image del sito (`style: 'card'` di ImgBuilderService). */
export interface ImgCardConfig extends CardOptions {
    style: 'card';
    title: string;
    subtitle?: string;
}

/** Trasforma un `<img>` nel render di un'immagine canvas da ImgBuilderService:
 *  `<img [appImgRender]="config" (canvasChange)="...">`. Su server o errore rimuove il `src`
 *  (ripiega su `alt`); ignora i risultati di build asincrone resi obsoleti da nuovi input. */
@Directive({
    selector: 'img[appImgRender]',
    host: { '[src]': 'src()' },
})
export class ImgRenderDirective {
    private readonly imgBuilder = inject(ImgBuilderService);
    private readonly isBrowser = injectIsBrowser();

    readonly appImgRender = input<ImgRenderConfig | ImgCardConfig | null>(null);

    readonly canvasChange = output<HTMLCanvasElement | null>();

    protected readonly src = signal<string | null>(null);

    private renderToken = 0;

    constructor() {
        inject(DestroyRef).onDestroy(() => { this.renderToken++; });
        effect(() => {
            const cfg = this.appImgRender();
            if (!this.isBrowser || !cfg) {
                this.reset();
                return;
            }
            void this.render(cfg);
        });
    }

    private async render(cfg: ImgRenderConfig | ImgCardConfig): Promise<void> {
        const token = ++this.renderToken;
        let canvas: HTMLCanvasElement | null = null;
        let src = '';
        try {
            canvas = await this.imgBuilder.buildCanvas(this.toSpec(cfg));
            if (token !== this.renderToken) return;
            // WebP: più leggero del PNG a parità di qualità visiva per questo tipo di composito
            // (testo su sfondo), supportato da canvas.toDataURL in tutti i browser rilevanti.
            src = canvas?.toDataURL('image/webp') ?? '';
        } catch (err) {
            if (token !== this.renderToken) return;
            console.warn('[appImgRender] immagine non generata:', err);
        }
        if (!canvas || !src) {
            this.reset();
            return;
        }
        this.canvasChange.emit(canvas);
        this.src.set(src);
    }

    private toSpec(cfg: ImgRenderConfig | ImgCardConfig): ImgBuildSpec {
        if ('style' in cfg) {
            const { style, title, subtitle, ...opts } = cfg;
            return { style, title, subtitle, opts };
        }
        const { text, ...opts } = cfg;
        return { style: 'plain', text, opts };
    }

    private reset(): void {
        this.renderToken++;   // un disegno ancora in corso non deve ricomparire
        this.src.set(null);
        this.canvasChange.emit(null);
    }
}
