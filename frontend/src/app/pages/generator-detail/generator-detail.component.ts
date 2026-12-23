import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoadingComponent } from '../../core/engine/components/loading/loading.component';
import { GeneratorInfo, GeneratorPageContent, GeneratorTextField, GeneratorVariant } from '../../core/dto/generator.dto';
import { injectUniqueId } from '../../core/engine/services/unique-id.service';
import { PageType } from '../../site';
import { AssetDirective } from '../../core/engine/directives/asset.directive';
import { PageDirective } from '../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { VariantWheelComponent } from '../../components/shared/variant-wheel/variant-wheel.component';
import { SegmentedControlComponent, type SegmentedOption } from '../../core/engine/components/segmented-control/segmented-control.component';
import { VariantButtonsComponent } from '../../components/shared/variant-buttons/variant-buttons.component';
import { VariantSliderComponent } from '../../components/shared/variant-slider/variant-slider.component';
import { GeneratorPlayComponent } from '../../components/shared/generator-play/generator-play.component';
import { joinList } from '../../core/engine/utils/list-format';
import { etichetteScelte, vociScelte } from '../../core/services/scelte-generatore';
import { injectIsBrowser } from '../../core/engine/utils/platform';

/**
 * Pagina di un generatore: testata (copertina, nome, descrizione), le eventuali scelte delle varianti
 * (es. il segno dell'oroscopo, tono e rapporto delle buche) e il riquadro del generatore (`app-generator-play`), che genera, rigenera e porta le azioni.
 */
@Component({
    selector: 'app-generator-detail',
    imports: [
        LoadingComponent,
        TranslatePipe,
        AssetDirective,
        PageDirective,
        VariantWheelComponent,
        SegmentedControlComponent,
        VariantButtonsComponent,
        VariantSliderComponent,
        GeneratorPlayComponent,
    ],
    templateUrl: './generator-detail.component.html',
    styles: [`
        /* Cover rotta (AssetDirective la nasconde): via il contenitore. */
        .gen-cover:has(> img.asset-broken--decorative) { display: none; }
        /* Esempi dei campi di testo: scorciatoie, più piccole del campo e dei bottoni della variante. */
        .gen-esempio { font-size: var(--fs-xs); padding: var(--space-1) var(--space-2); }
    `],
})
export class GeneratorDetailComponent extends PageBaseComponent<GeneratorPageContent> {
    /** Esposto al template per i link interni via [appPage] (es. verso i condivisi). */
    protected readonly PageType = PageType;

    readonly generator = computed<GeneratorInfo | null>(() => this.pageContent()?.generator ?? null);

    /** Le varianti del generatore (es. i 12 segni dell'oroscopo; tono e rapporto), vuote per i generatori normali. */
    readonly variants = computed<GeneratorVariant[]>(() => this.generator()?.variants ?? []);
    private readonly router = inject(Router);
    private readonly isBrowser = injectIsBrowser();
    /** Le scelte scritte nell'indirizzo (`?segno=gemelli&ascendente=gemelli`), lette all'apertura: un link
     *  porta con sé segno, tono o evento. Si tengono grezze e si filtrano contro il generatore sotto. */
    private readonly dallIndirizzo: Record<string, string> = { ...inject(ActivatedRoute).snapshot.queryParams };

    /** Opzioni scelte dall'utente, per chiave di variante; una variante non toccata parte da quella
     *  dell'indirizzo, poi dalla sua predefinita. */
    private readonly pickedVariants = signal<Record<string, string>>(this.dallIndirizzo);
    /** Opzione attiva per ogni variante: quella scelta (se esiste), altrimenti la predefinita, altrimenti la prima. */
    readonly activeVariants = computed<Record<string, string>>(() => {
        const scelte = this.pickedVariants();
        const attive: Record<string, string> = {};
        for (const v of this.variants()) {
            const scelta = scelte[v.key];
            attive[v.key] = (scelta && v.options.some(o => o.key === scelta) ? scelta : null)
                ?? v.default ?? v.options[0]?.key ?? '';
        }
        return attive;
    });
    /** I campi di testo libero del generatore (es. l'evento delle buche), o nessuno. */
    readonly textFields = computed<GeneratorTextField[]>(() => this.generator()?.textFields ?? []);
    /** Il generatore ha qualcosa da scegliere o da scrivere prima di generare: colonna dei parametri. */
    readonly hasParams = computed(() => this.variants().length > 0 || this.textFields().length > 0);
    /** Il testo scritto nei campi, per chiave: si conferma all'evento `change` (uscita dal campo o
     *  Invio), non a ogni tasto, così non si rigenera mentre si scrive. */
    protected readonly writtenText = signal<Record<string, string>>(this.dallIndirizzo);
    /** Prefisso degli id dei campi (per `for` delle etichette), uguale in SSR e nel browser. */
    protected readonly fieldIdPrefix = injectUniqueId('gen-campo');

    /** Dizionario d'ingresso passato al riquadro: varianti e testi scritti. Cambiarlo rigenera. */
    readonly variantInputs = computed<Record<string, string> | undefined>(() => {
        const inputs: Record<string, string> = { ...this.activeVariants() };
        const scritti = this.writtenText();
        for (const campo of this.textFields())
            if (scritti[campo.key]) inputs[campo.key] = scritti[campo.key];
        return Object.keys(inputs).length ? inputs : undefined;
    });

    /** Parametri aperti su telefono (da md si vedono sempre). */
    protected readonly parametriAperti = signal(false);
    /** Le scelte attive in una riga, per il bottone che apre i parametri («Tono: Neutro · Rapporto: Amico»);
     *  se nessuna dice qualcosa («Qualsiasi»), che cosa si può scegliere («Scegli settore»). */
    protected readonly riepilogoScelte = computed(() => {
        const gen = this.generator() ?? undefined;
        return etichetteScelte(gen, this.variantInputs()).join(' · ')
            || `${this.translate.translate('generatoreScegli')} ${joinList(this.translate.currentLang(), vociScelte(gen))}`;
    });

    /** Conferma il testo di un campo; il riquadro rigenera da sé se è cambiato. */
    protected commitText(key: string, value: string): void {
        const trimmed = value.trim();
        if ((this.writtenText()[key] ?? '') === trimmed) return;
        this.writtenText.update(t => ({ ...t, [key]: trimmed }));
        this.scriviIndirizzo();
    }

    /** Le opzioni di ogni variante nella forma del selettore dell'Engine (due voci: cursore a pillola). */
    protected readonly segmentOptions = computed<Record<string, SegmentedOption<string>[]>>(() =>
        Object.fromEntries(this.variants().map(v => [v.key, v.options.map(o => ({ value: o.key, label: o.label }))])));

    /** Sceglie un'opzione di una variante; il riquadro rigenera da sé. */
    protected pickVariant(variantKey: string, key: string): void {
        this.pickedVariants.update(p => ({ ...p, [variantKey]: key }));
        this.scriviIndirizzo();
    }

    /** Riporta le scelte nell'indirizzo, al posto di quello corrente (niente voci in più nella
     *  cronologia): il link copiato dalla barra riapre il generatore con le stesse scelte. Il resolver
     *  della pagina non osserva la query, quindi non si ricarica niente. `scroll: 'manual'`: è la stessa
     *  pagina, il router non deve riportarla in cima (lo farebbe a ogni scelta, con la scroll restoration accesa). */
    private scriviIndirizzo(): void {
        if (!this.isBrowser || this.recovered()) return;
        void this.router.navigate([], { queryParams: this.variantInputs() ?? {}, replaceUrl: true, scroll: 'manual' });
    }

    /** Su una frase piaciuta, le scelte con cui è nata, in parole («Tono: Informale»). */
    readonly etichettePiaciuto = computed<string[]>(() =>
        etichetteScelte(this.generator() ?? undefined, this.pageContent()?.result?.scelte));

    /** Una funzione di scelta per variante, stabile fra un disegno e l'altro: i selettori la ricevono come valore. */
    protected readonly pickers = computed<Record<string, (key: string) => void>>(() =>
        Object.fromEntries(this.variants().map(v => [v.key, (key: string) => this.pickVariant(v.key, key)])));

    readonly coverAssetId = computed(() => {
        const slug = this.generator()?.slug;
        return slug ? `generator.${slug}` : null;
    });

    private readonly play = viewChild(GeneratorPlayComponent);
    /** Generazione in corso: i selettori della variante restano fermi finché non arriva. */
    readonly loading = computed(() => this.play()?.loading() ?? false);

    /** Rotta della frase piaciuta (`/generatori/<slug>/:id`): si guarda un pezzo già fatto. */
    readonly recovered = computed(() => this.pageContent()?.recovered ?? false);

    /** Indirizzo di questa pagina: base del link condivisibile (sulla rotta piaciuta è già il link alla frase). */
    readonly pageUrl = computed(() => {
        this.pageContent();
        return this.getCurrentUrl();
    });
}
