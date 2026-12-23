import { scelteValide } from '../../../core/services/scelte-generatore';
import { afterNextRender, Component, computed, effect, ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { GeneratorInfo, GenerateResponse } from '../../../core/dto/generator.dto';
import { ContestoSito, PageType } from '../../../site';
import { ApiService } from '../../../core/services/api.service';
import { SpeechService } from '../../../core/engine/services/speech.service';
import { ImgBuilderService } from '../../../core/engine/services/img-builder.service';
import { AssetService } from '../../../core/engine/services/asset.service';
import { prefersReducedMotion } from '../../../core/engine/utils/breakpoints';
import { BarraFondoDirective } from '../../../core/engine/directives/bottom-bar.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { MarkdownPipe } from '../../../core/engine/pipes/markdown.pipe';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { BusyIconComponent } from '../../../core/engine/components/busy-icon/busy-icon.component';
import { LikeActionComponent } from '../../../core/engine/components/like-action/like-action.component';
import { ShareActionComponent } from '../../../core/engine/components/share-action/share-action.component';
import { SpeechActionComponent } from '../../../core/engine/components/speech-action/speech-action.component';

/**
 * Il riquadro di un generatore: il testo generato e, sotto, le azioni (ascolta, mi piace,
 * condividi). La leva «Ancora!» rigenera qui.
 *
 * - `recovered`: una frase già piaciuta (rotta `/generatori/:slug/:id`): niente leva né «mi piace».
 *
 * `pageUrl` è l'indirizzo della pagina del generatore: il link condivisibile di un «mi piace» è
 * `pageUrl/<id>`.
 */
@Component({
    selector: 'app-generator-play',
    imports: [NgTemplateOutlet, BarraFondoDirective, PageDirective, MarkdownPipe, TranslatePipe, BusyIconComponent, LikeActionComponent, ShareActionComponent, SpeechActionComponent],
    templateUrl: './generator-play.component.html',
    // Il riquadro compare con un'animazione la prima volta; a ogni generazione il testo vecchio resta
    // velato (aria-busy) finché arriva il nuovo, così l'altezza non salta.
    styles: [`
        .gen-card { scroll-margin-top: var(--space-3); }
        .gen-result { min-height: 9rem; animation: genPop .28s ease-out; transition: opacity .2s; }
        .gen-result[aria-busy="true"] { opacity: .45; }
        @keyframes genPop {
            from { opacity: 0; transform: translateY(8px); }
            to   { opacity: 1; transform: none; }
        }
        /* Finestra bassissima (zoom al 400%): la barra fissa ne prenderebbe metà e coprirebbe il pulsante col focus (WCAG 2.4.11).
           Le azioni tornano nel piè del riquadro, come da md. Stessa soglia dell'Engine per la pausa dello smoke. */
        @media (max-height: 20rem) {
            .gen-card > .card-footer { display: flex !important; }
            .barra-fondo { display: none !important; }
        }
        @media (prefers-reduced-motion: reduce) {
            .gen-result { animation: none; }
        }
    `],
})
export class GeneratorPlayComponent {
    protected readonly PageType = PageType;
    private readonly api = inject(ApiService);
    private readonly document = inject(DOCUMENT);
    private readonly speech = inject(SpeechService);
    private readonly imgBuilder = inject(ImgBuilderService);
    private readonly asset = inject(AssetService);

    readonly generator = input.required<GeneratorInfo>();
    /** Indirizzo assoluto della pagina del generatore (base del link condivisibile). */
    readonly pageUrl = input.required<string>();
    /** Testo già pronto (rotta della frase piaciuta, risolta in SSR): se c'è non si genera all'avvio. */
    readonly initial = input<GenerateResponse | null>(null);
    readonly recovered = input(false);
    /** Dizionario d'ingresso della variante (es. `{ segno: 'leone' }`); assente = a caso. */
    readonly variantInputs = input<Record<string, string> | undefined>(undefined);

    private readonly riquadro = viewChild.required<ElementRef<HTMLElement>>('riquadro');
    private readonly localResult = signal<GenerateResponse | null>(null);
    /** Numero dell'ultima generazione chiesta: cambiando parametri in fretta, conta solo l'ultima risposta. */
    private richiesta = 0;
    readonly result = computed<GenerateResponse | null>(() => this.localResult() ?? this.initial());
    readonly loading = signal(false);
    /** Id della generazione registrata tra i piaciuti in questa sessione. */
    private readonly savedId = signal<string | null>(null);
    /** Il testo mostrato è la frase piaciuta arrivata dalla rotta, non una generazione nuova. */
    readonly showingRecovered = computed(() => this.localResult() === null && this.recovered());
    /** Le scelte della frase piaciuta che il generatore conosce ancora, come query della sua pagina. */
    readonly scelteDelPiaciuto = computed(() => scelteValide(this.generator(), this.result()?.scelte));
    readonly hasScelte = computed(() => Object.keys(this.scelteDelPiaciuto()).length > 0);
    readonly liked = computed(() => this.savedId() !== null || this.showingRecovered());

    constructor() {
        afterNextRender(() => {
            if (!this.result()) void this.generate();
        });
        // Cambia la variante (un altro segno): si rigenera subito, SENZA scroll. Chi sta scegliendo i
        // parametri resta dov'è: la frase cambia sotto i suoi occhi, la pagina non si muove. Il primo giro
        // dell'effetto è il valore di partenza, già coperto dalla generazione iniziale.
        let precedente: string | undefined;
        effect(() => {
            const chiave = JSON.stringify(this.variantInputs() ?? null);
            if (precedente !== undefined && chiave !== precedente) untracked(() => void this.generate());
            precedente = chiave;
        });
    }

    /** Genera un testo nuovo. `scroll` = true (clic su «Ancora!») porta il risultato in vista.
     *  Il testo di prima resta (velato) finché arriva il nuovo: svuotare il riquadro lo farebbe
     *  collassare sullo scheletro e tutto ciò che sta sotto salterebbe su e giù a ogni generazione. */
    async generate(scroll = false): Promise<void> {
        this.speech.stop();
        this.loading.set(true);
        const slug = this.generator().slug;
        const questa = ++this.richiesta;
        try {
            const res = await this.api.generate(slug, this.variantInputs());
            // nel frattempo si è chiesta un'altra generazione, o si è passati a un altro generatore
            if (questa !== this.richiesta || this.generator().slug !== slug) return;
            this.savedId.set(null);
            this.localResult.set(res);
            if (scroll) this.document.defaultView?.requestAnimationFrame(() => this.mostraInizio());
        } catch {
            if (questa === this.richiesta) this.localResult.set(null);   // l'errore l'ha già notificato l'interceptor
        } finally {
            if (questa === this.richiesta) this.loading.set(false);
        }
    }

    /** «Ancora!» si preme anche a metà di un testo lungo: se l'inizio del riquadro è uscito in alto, ci torna. */
    private mostraInizio(): void {
        const el = this.riquadro().nativeElement;
        const margine = Number.parseFloat(getComputedStyle(this.document.documentElement).scrollPaddingTop) || 0;
        if (el.getBoundingClientRect().top < margine)
            el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }

    /** Registra il testo mostrato tra i piaciuti (una volta sola) e ne dà il link condivisibile. */
    private async ensureSavedLink(): Promise<string> {
        const base = this.pageUrl();
        if (this.showingRecovered()) return base;
        if (this.savedId()) return `${base}/${this.savedId()}`;
        const res = this.result();
        if (!res?.sig) return base;
        const { id } = await this.api.saveGeneration(this.generator().slug, { markdown: res.markdown, score: res.score, sig: res.sig, scelte: res.scelte });
        this.savedId.set(id);
        return `${base}/${id}`;
    }

    readonly speakText = (): string => this.result()?.text ?? '';

    readonly likeThis = async (): Promise<void> => {
        await this.ensureSavedLink();
    };

    /** La card immagine del generatore con il testo sopra; senza immagine, solo testo e link. */
    readonly buildShareData = async (): Promise<HTMLCanvasElement | string> => {
        const res = this.result();
        const gen = this.generator();
        if (!res) throw new Error('Nessun risultato da condividere');
        try {
            const canvas = await this.imgBuilder.buildCanvas({
                style: 'fittedCaption',
                imageSrc: this.asset.getUrl(`generator.${gen.slug}.og`),
                captionOpts: {
                    text: res.text,
                    subtitle: `${gen.name} | ${ContestoSito.config.appName}`,
                },
                imgOpts: { width: 1200 },
            });
            if (canvas) return canvas;
        } catch {
            // Immagine assente o non caricabile: ripiega sul solo testo.
        }
        return `${res.text}\n\n${this.shareTitle()}`;
    };

    readonly shareTitle = computed(() => {
        const id = this.savedId();
        const url = this.showingRecovered() || !id ? this.pageUrl() : `${this.pageUrl()}/${id}`;
        return `${this.generator().name}: ${url}`;
    });

    readonly shareFilename = computed(() => `${this.generator().slug}.png`);
}
