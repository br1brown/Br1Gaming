import { DOCUMENT } from '@angular/common';
import { LoadingComponent } from '../../core/engine/components/loading/loading.component';
import { afterNextRender, ChangeDetectorRef, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { StoryPlayerFacade } from '../../core/services/story-player.facade';
import { ApiError } from '../../core/engine/services/base-api.service';
import { StorySummary } from '../../core/dto/story.dto';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { MarkdownNoIdPipe } from '../../core/engine/pipes/markdown-no-id.pipe';
import { BarraFondoDirective } from '../../core/engine/directives/bottom-bar.directive';
import { ImgFallbackDirective } from '../../core/engine/directives/img-fallback.directive';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { prefersReducedMotion } from '../../core/engine/utils/breakpoints';
import { ShareService, shareResultNotice } from '../../core/engine/services/share.service';

@Component({
    selector: 'app-story-player',
    imports: [LoadingComponent,
        TranslatePipe,
        MarkdownNoIdPipe,
        ImgFallbackDirective,
        NgTemplateOutlet,
        BarraFondoDirective,
    ],
    templateUrl: './story-player.component.html',
    host: { '(document:keydown)': 'onKey($event)', '(window:resize)': 'adatta()' },
    styles: [`
        /* Immagine rotta (ImgFallbackDirective la nasconde): via l'intero contenitore, niente banda vuota. */
        .story-cover:has(> img.asset-broken--decorative) { display: none; }
        /* Ogni paragrafo rivelato entra con una dissolvenza breve, senza spostarsi (lo scorrimento ne misura la posizione); ferma con prefers-reduced-motion. */
        .story-par { animation: storyPar .35s ease-out; }
        @keyframes storyPar { from { opacity: 0; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .story-par { animation: none; } }
        /* Cover intera: sfondo morbido (tone-adaptive Bootstrap) dietro le bande del contain;
           altezza cappata in base alla viewport così le immagini strane si vedono tutte senza dominare.
           La proporzione riserva lo spazio prima che l'immagine arrivi: il testo sotto non salta. */
        .story-cover { background: var(--bs-tertiary-bg); }
        .story-cover img { display: block; aspect-ratio: 16 / 9; max-height: clamp(220px, 38vh, 420px); }
        /* Le risposte sono ciò che si tocca: bordo nel colore delle azioni, più forte di ogni altro in pagina. */
        .story-risposta { border-color: var(--bs-primary); }
        .story-titolo-breve { font-size: var(--fs-sm); letter-spacing: normal; }
        /* Su telefono l'immagine lascia posto alle risposte. */
        @media (max-width: 767.98px) {
            .story-cover img { max-height: clamp(120px, 22vh, 220px); }
        }
        /* Palco: fermo accanto al testo, sotto la navbar fissa; l'immagine sta tutta nella finestra. */
        .story-palco { position: sticky; top: calc(var(--navOffset, 0px) + 1rem); }
        .story-palco img { max-height: calc(var(--altezzaUtile) - 2rem); }
    `],
})
export class StoryPlayerComponent extends PageBaseComponent<StorySummary> {
    private readonly router = inject(Router);
    private readonly document = inject(DOCUMENT);
    private readonly cdr = inject(ChangeDetectorRef);
    readonly facade = inject(StoryPlayerFacade);
    private readonly share = inject(ShareService);

    readonly storyInfo = computed(() => this.pageContent());

    // La timeline si divide all'ULTIMA scelta: tutto ciò che viene prima va nella cronologia
    // collassabile ("Cosa è successo finora"), dall'ultima scelta in poi (scelta → conseguenza →
    // scena/finale corrente) resta in evidenza. Così la pagina non cresce all'infinito e, anche
    // alla ripresa, si atterra subito sul punto attuale invece che in cima a tutta la storia.
    private readonly splitIndex = computed(() => {
        const tl = this.facade.timeline();
        for (let i = tl.length - 1; i >= 0; i--) if (tl[i].type === 'choice') return i;
        return 0;
    });
    readonly pastTimeline = computed(() => this.facade.timeline().slice(0, this.splitIndex()));
    readonly currentTimeline = computed(() => this.facade.timeline().slice(this.splitIndex()));
    /** Numero di scelte fatte finora (indicatore di avanzamento). */
    readonly choicesMade = computed(() => this.facade.timeline().filter(i => i.type === 'choice').length);
    /** Immagine della scena o del finale corrente: sul palco da lg, sopra il testo sotto. */
    readonly immagine = computed(() => {
        const image = this.facade.snapshot()?.image;
        return image ? this.api.getBlobUrl(image, true, 1024) : null;
    });

    // ── Lettore a paragrafi ───────────────────────────────────────────
    // La scena (o il finale) corrente si legge un paragrafo alla volta: «Continua» ne mostra
    // un altro, «Mostra tutto» li apre tutti, e le scelte compaiono solo dopo l'ultimo. I
    // paragrafi sono quelli del Markdown della scena (righe vuote). Una partita ripresa o una
    // scena già passata si vedono per intero: il ritmo vale solo per ciò che si legge adesso.

    /** Paragrafi della scena/finale corrente (ultimo elemento della timeline). */
    readonly paragrafi = computed(() => {
        const last = this.facade.timeline().at(-1);
        if (!last || (last.type !== 'scene' && last.type !== 'ending')) return [];
        return last.text.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0);
    });
    /** Quanti paragrafi della scena corrente sono visibili (Infinity = tutti). */
    readonly rivelati = signal(Number.POSITIVE_INFINITY);
    readonly tuttoRivelato = computed(() => this.rivelati() >= this.paragrafi().length);
    /** Primo paragrafo in vista: da desktop la pagina è ferma e il testo che non ci sta volta pagina; altrove resta 0. */
    readonly primo = signal(0);
    readonly paragrafiVisibili = computed(() => this.paragrafi().slice(this.primo(), this.rivelati()));

    // ── Titoli di coda ────────────────────────────────────────────────
    // A fine partita: quanti finali hai scoperto su quanti ce ne sono, quelli visti col titolo e gli
    // altri coperti, e da lì «Rigioca» e «Condividi». L'elenco arriva dal backend (StorySummary.endings).

    /** Finali della storia con lo stato visto/corrente, nell'ordine in cui sono scritti. */
    readonly finali = computed(() => {
        const visti = new Set(this.facade.finaliVisti());
        const corrente = this.facade.snapshot()?.isEnding ? this.facade.snapshot()!.sceneId : null;
        return (this.storyInfo()?.endings ?? []).map(e => ({ ...e, visto: visti.has(e.id), corrente: e.id === corrente }));
    });
    readonly finaliScoperti = computed(() => this.finali().filter(f => f.visto).length);

    constructor() {
        super();
        afterNextRender(() => {
            const slug = this.storyInfo()?.slug;
            if (!slug) return; // pageContent() non ancora arrivato: niente da avviare.
            void this.facade.init(slug).then(() => {
                // Partita nuova (solo la prima scena): si legge a paragrafi. Ripresa: tutto aperto.
                if (this.facade.timeline().length <= 1) this.rivelati.set(1);
                this.adatta();
                void this.document.fonts?.ready.then(() => this.adatta());   // il font vero cambia l'altezza delle righe
            }).catch(error => {
                if (error instanceof ApiError && error.status === 404) {
                    void this.router.navigateByUrl('/error/404');
                }
            });
        });
    }

    async choose(choiceId: string): Promise<void> {
        if (this.facade.loading()) return;
        await this.facade.choose(choiceId);
        this.daCapo();
        this.afterRender(() => {
            // La scena nuova prende il posto della vecchia: si riparte dall'alto, o appena più giù se serve
            // a far vedere le risposte.
            this.mostraFinoAlleAzioni(this.document.querySelector('[data-scena]'), true);
            this.focusContinua();
        });
    }

    continua(): void {
        this.rivelati.update(n => n + 1);
        this.adatta(true);
        this.afterRender(() => {
            const pars = this.document.querySelectorAll('.story-par');
            this.mostraFinoAlleAzioni(pars[pars.length - 1]);
            if (this.tuttoRivelato()) this.focusPrimaScelta();
        });
    }

    mostraTutto(): void {
        this.rivelati.set(Number.POSITIVE_INFINITY);
        this.adatta();
        this.afterRender(() => this.focusPrimaScelta());
    }

    /** Torna alla pagina di testo precedente (solo da desktop, dove la pagina non scorre). */
    indietro(): void {
        this.rivelati.set(this.primo());
        this.primo.set(0);
        this.adatta();
        this.afterRender(() => this.focusContinua());
    }

    /** Scena nuova: si legge dal primo paragrafo. */
    private daCapo(): void {
        this.primo.set(0);
        this.rivelati.set(1);
        this.adatta();
    }

    /** Da desktop (la colonna ha `overflow-y: auto`, vedi styles/app/_storia.scss) fa stare nella finestra il testo e i
     *  comandi, lasciando fuori i paragrafi già letti. `volta`: se non ci sta, la pagina riparte dall'ultimo paragrafo. */
    protected adatta(volta = false): void {
        const colonna = this.document.querySelector<HTMLElement>('.story-testo');
        const win = this.document.defaultView;
        if (!colonna || !win) return;
        if (win.getComputedStyle(colonna).overflowY !== 'auto') {
            this.primo.set(0);
            return;
        }
        colonna.querySelector('details')?.removeAttribute('open');
        const ultimo = Math.min(this.rivelati(), this.paragrafi().length) - 1;
        const trabocca = () => {
            this.cdr.detectChanges();
            return colonna.scrollHeight > colonna.clientHeight + 1;
        };
        if (volta && trabocca()) this.primo.set(Math.max(ultimo, 0));
        while (trabocca() && this.primo() < ultimo) this.primo.update(n => n + 1);
        colonna.scrollTop = 0;
    }

    async restart(): Promise<void> {
        // Azione distruttiva: conferma prima di cancellare la timeline salvata.
        // Usa la modale dell'engine (NotificationService → SweetAlert2, già a tema chiaro/scuro),
        // non il confirm() nativo del browser: coerenza visiva con il resto dell'app.
        const confirmed = await this.notify.confirm(
            this.translate.translate('riavvia'),
            this.translate.translate('riavvia_conferma'),
            { icon: 'warning' }
        );
        if (!confirmed) return;
        await this.facade.restart();
        this.daCapo();
        this.document.defaultView?.scrollTo(0, 0);
    }

    /** Nuova partita dal finale: niente conferma, non c'è niente da perdere. */
    async rigioca(): Promise<void> {
        await this.facade.restart();
        this.daCapo();
        this.document.defaultView?.scrollTo(0, 0);
    }

    /** Condivide il finale trovato con il link alla storia (Web Share API, o appunti). */
    async condividi(): Promise<void> {
        const finale = this.finali().find(f => f.corrente);
        const storia = this.facade.title() || this.storyInfo()?.title || '';
        const testo = this.translate.translate('storiaCondividiTesto', finale?.title ?? '', storia, this.finaliScoperti(), this.finali().length);
        const url = this.document.location.href.split(/[?#]/)[0];
        const notice = shareResultNotice(await this.share.shareText(storia, `${testo}\n${url}`));
        if (notice) this.notify.toast(this.translate.translate(notice.key), notice.type);
    }

    /** Tasti 1–9 = scelta corrispondente, quando le scelte sono visibili e non si scrive in un campo. */
    onKey(event: KeyboardEvent): void {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target as HTMLElement | null;
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
        const n = Number.parseInt(event.key, 10);
        const snap = this.facade.snapshot();
        if (!snap || snap.isEnding || !this.tuttoRivelato() || this.facade.loading()) return;
        const choice = Number.isInteger(n) && n >= 1 ? snap.choices[n - 1] : undefined;
        if (!choice) return;
        event.preventDefault();
        void this.choose(choice.id);
    }

    private afterRender(fn: () => void): void {
        this.document.defaultView?.requestAnimationFrame(fn);
    }

    private scorrimento(): ScrollBehavior {
        return prefersReducedMotion() ? 'auto' : 'smooth';
    }

    /** Se «Continua» o le risposte sono in vista non si muove niente. Se no volta pagina: `inizio` (il
     *  paragrafo appena comparso) va in cima, così i prossimi ci stanno senza un altro scorrimento.
     *  `ancheSu` (scena nuova): risale all'inizio della scena, o quel che basta a vedere le azioni, senza animazione. */
    private mostraFinoAlleAzioni(inizio: Element | null | undefined, ancheSu = false): void {
        const win = this.document.defaultView;
        if (!win || !inizio) return;
        const margini = win.getComputedStyle(this.document.documentElement);
        const sopra = Number.parseFloat(margini.scrollPaddingTop) || 0;
        const sotto = Number.parseFloat(margini.scrollPaddingBottom) || 0;
        const fine = (this.visibile('[data-azioni]') ?? [...this.document.querySelectorAll('.story-par')].at(-1) ?? inizio).getBoundingClientRect().bottom;
        const mancante = fine + sotto - win.innerHeight;
        const inCima = inizio.getBoundingClientRect().top - sopra - 8;   // 8px: un filo d'aria sotto la navbar
        if (ancheSu) win.scrollBy({ top: Math.min(mancante, inCima), behavior: 'instant' });
        else if (mancante > 0 && inCima > 0) win.scrollBy({ top: inCima, behavior: this.scorrimento() });
    }

    /** Il primo elemento disegnato: «Continua» c'è due volte (sotto il testo e nella barra), una sola si vede. */
    private visibile(selettore: string): HTMLElement | undefined {
        return [...this.document.querySelectorAll<HTMLElement>(selettore)].find(el => el.getClientRects().length > 0);
    }

    private focusContinua(): void {
        const el = this.visibile('[data-continua]') ?? this.document.querySelector<HTMLElement>('[data-scelta]');
        el?.focus({ preventScroll: true });
    }

    private focusPrimaScelta(): void {
        this.document.querySelector<HTMLElement>('[data-scelta]')?.focus({ preventScroll: true });
    }
}
