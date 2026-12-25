import { LocalizationService } from '../../core/engine/services/localization.service';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { ShareService } from '../../core/engine/services/share.service';
import { EmptyStateComponent } from '../../core/engine/components/empty-state/empty-state.component';
import { DOCUMENT } from '@angular/common';
import { MarkdownNoIdPipe } from '../../core/engine/pipes/markdown-no-id.pipe';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { PageDirective } from '../../core/engine/directives/page.directive';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { ContentResolver } from '../../core/engine/pages/content.resolver';
import { ShareEntry, GeneratorInfo, PiaciutiPageContent } from '../../core/dto/generator.dto';
import { ContestoSito, PageType } from '../../site';
import { applyPathParams } from '../../core/engine/siteBuilder';
import { etichetteScelte } from '../../core/services/scelte-generatore';
import { injectIsBrowser } from '../../core/engine/utils/platform';

interface PiaciutoCard {
    id: string;
    markdown: string;
    /** Punteggio (peso/rarità) della generazione, arrotondato per la visualizzazione. */
    score: number;
    /** Istante in cui è stata messa tra i piaciuti (ISO), per il "tempo fa". */
    createdUtc: string;
    /** Le scelte con cui è nata, già in parole («Tono: Informale»); vuote se non ne ha. */
    scelte: string[];
}

/** Un blocco dei piaciuti: le generazioni piaciute di uno stesso generatore. */
interface PiaciutoGroup {
    slug: string;
    name: string;
    /** Path REALE (già risolto sullo slug) del playground del generatore: `${path}/${card.id}` è il
     *  link diretto alla singola voce. */
    path: string;
    /** Tutte le carte caricate per questo generatore: niente anteprima né "Vedi tutte". */
    cards: PiaciutoCard[];
}

/**
 * Raccolta pubblica dei piaciuti, con due modalità distinte dal query param `?gen=<slug>` (bind via
 * withComponentInputBinding):
 *  - panoramica (senza `gen`): una sezione per generatore, in ordine di catalogo, con tutte le
 *    generazioni caricate (le 200 più recenti), senza anteprima né "Vedi tutte";
 *  - per generatore (`?gen=auto`): la lista completa di quel solo generatore (filtrata server-side).
 * Entrambe indicizzate: risolte in SSR via `piaciutiContentLoader` (app.pages.ts), non più caricate
 * lato client — a differenza della SINGOLA frase condivisa (`/generatori/<slug>/:id`), sempre
 * `noindex` (vedi generatorSharedContentLoader). Il cambio di `?gen=` a pagina già montata ricarica
 * qui, richiamando lo stesso resolver: la resource generica di PageBaseComponent osserva solo
 * pageType/lang/:slug di rotta, non i query param.
 */
@Component({
    selector: 'app-piaciuti',
    imports: [EmptyStateComponent, PageDirective, MarkdownNoIdPipe, TranslatePipe],
    templateUrl: './piaciuti.component.html',
    styles: [`
        /* position: relative è richiesto da .stretched-link (Bootstrap) sul bottone "Leggi tutto":
           estende l'area cliccabile a tutta la card, non solo al bottone. */
        .piaciuti-card { position: relative; cursor: pointer; }
        /* Anteprima troncata: si vede solo l'inizio della generazione, il resto si apre cliccando
           la card o il bottone "Leggi tutto" (link a <path del generatore>/<id> della voce). */
        .piaciuti-preview {
            position: relative;
            display: -webkit-box;
            -webkit-line-clamp: 4;
            -webkit-box-orient: vertical;
            line-clamp: 4;
            overflow: hidden;
        }
        /* Titoli dentro l'anteprima: poco più del testo, se no si mangiano le righe e gareggiano col nome del generatore. */
        .piaciuti-preview ::ng-deep :is(h1, h2, h3, h4) { font-size: 1.15rem; line-height: 1.25; margin-bottom: .25rem; }
        @media (max-width: 767.98px) { .piaciuti-preview { -webkit-line-clamp: 3; line-clamp: 3; } }
        /* Sfumatura sull'ultima riga: segnala che il testo continua oltre il taglio,
           altrimenti il troncamento sembra un contenuto interrotto per errore. */
        .piaciuti-preview::after {
            content: '';
            position: absolute;
            bottom: 0; left: 0; right: 0;
            height: 1.4em;
            background: linear-gradient(to bottom, transparent, var(--bs-card-bg, Canvas));
            pointer-events: none;
        }
    `],
})
export class PiaciutiComponent extends PageBaseComponent<PiaciutiPageContent> {
    private readonly isBrowser = injectIsBrowser();
    private readonly document = inject(DOCUMENT);
    private readonly share = inject(ShareService);
    private readonly contentResolver = inject(ContentResolver);

    private readonly localization = inject(LocalizationService);

    /** "2 ore fa" / "ieri" nella lingua del sito (Intl, via il formatter dell'Engine). */
    ago(iso: string): string {
        return this.localization.formatter.relativeTime(iso);
    }

    /** Copia negli appunti il link diretto (`<path>/<id>`) della singola voce, senza doverla aprire. */
    async copyLink(path: string, id: string): Promise<void> {
        const url = `${this.document.location.origin}${path}/${id}`;
        // ShareService (Engine): appunti con fallback; se non disponibili, mostra l'URL.
        const ok = await this.share.copyText(url);
        this.notify.toast(ok ? this.translate.translate('condivisiLinkCopiato') : url, ok ? 'success' : 'info');
    }

    /** Query param `?gen=<slug>`: se presente, mostra i piaciuti del solo generatore. */
    readonly gen = input<string>();

    /** Esposto al template per i link interni via [appPage] (Piaciuti, frase condivisa). */
    protected readonly PageType = PageType;
    /** Per il link al generatore nel template: un solo PageType per tutti (/generatori/:slug), lo
     *  slug viaggia a parte via `[appPageParams]`. */
    protected readonly generatorPageType = PageType.Generatore;

    private readonly entries = signal<ShareEntry[] | null>(null);
    /** Catalogo dei generatori in ordine, per raggruppare e dare i nomi. */
    private readonly generators = signal<GeneratorInfo[]>([]);

    /** Slug del generatore attualmente filtrato (modalità per-generatore), o null (panoramica). */
    readonly filterSlug = computed(() => this.gen() || null);

    /** Nome del generatore filtrato, per l'intestazione della modalità per-generatore. */
    readonly filterName = computed(() => {
        const slug = this.filterSlug();
        if (!slug) return null;
        return this.generators().find(g => g.slug === slug)?.name ?? slug;
    });

    /** null = ancora in caricamento; [] = caricata ma vuota. */
    readonly groups = computed<PiaciutoGroup[] | null>(() => {
        const list = this.entries();
        if (list === null) return null;
        const filtered = this.filterSlug();

        // Indice slug → carte, poi ordinate per punteggio decrescente (le generazioni "migliori"
        // — più rare/estreme — in cima a ogni generatore).
        const bySlug = new Map<string, PiaciutoCard[]>();
        const perSlug = new Map(this.generators().map(g => [g.slug, g]));
        for (const e of list) {
            const cards = bySlug.get(e.slug) ?? [];
            cards.push({ id: e.id, markdown: e.markdown, score: Math.round(e.score), createdUtc: e.createdUtc,
                         scelte: etichetteScelte(perSlug.get(e.slug), e.scelte) });
            bySlug.set(e.slug, cards);
        }
        for (const cards of bySlug.values()) cards.sort((a, b) => b.score - a.score);

        // I generatori da mostrare: solo quello filtrato, oppure tutti (in ordine di catalogo).
        const sources = this.generators().filter(g =>
            bySlug.has(g.slug) && (!filtered || g.slug === filtered));

        // Un solo PageType per tutti i generatori (/generatori/:slug): il path REALE (per il link
        // da copiare negli appunti) si risolve qui, sostituendo :slug.
        const generatorPath = ContestoSito.getPath(PageType.Generatore) ?? '/generatori/:slug';
        return sources.map(g => ({
            slug: g.slug,
            name: g.name,
            path: applyPathParams(generatorPath, { slug: g.slug }, 'PiaciutiComponent'),
            cards: bySlug.get(g.slug)!,
        }));
    });

    constructor() {
        super();
        // Contenuto: SSR + prima idratazione arrivano già risolti da pageContent() (il contentLoader
        // di questa pagina legge ?gen= dal Router — vedi piaciutiContentLoader in app.pages.ts).
        effect(() => {
            const content = this.pageContent();
            if (!content) return;
            this.entries.set(content.shares);
            this.generators.set(content.generators);
        });

        // Cambio di `?gen=` a pagina già montata (link "Tutti i generatori", o dalla pagina di un generatore): la
        // resource generica di PageBaseComponent osserva solo pageType/lang/:slug di rotta, non i
        // query param, quindi non si ri-esegue da sola per questo — richiamiamo qui lo STESSO
        // resolver (nessuna logica di fetch duplicata). Il valore iniziale di `gen` arriva già
        // dall'effect sopra: il primo giro si salta, altrimenti ri-fetcheremmo due volte all'avvio.
        if (this.isBrowser) {
            let first = true;
            effect(() => {
                this.filterSlug(); // dipendenza
                if (first) { first = false; return; }
                void this.reload();
            });
        }
    }

    private async reload(): Promise<void> {
        const resolved = await this.contentResolver.loadResolved(this.pageType(), this.lang());
        const content = resolved.content as PiaciutiPageContent | null;
        if (!content) return;
        this.entries.set(content.shares);
        this.generators.set(content.generators);
    }
}
