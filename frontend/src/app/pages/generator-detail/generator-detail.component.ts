import { Component, computed, signal, viewChild } from '@angular/core';
import { LoadingComponent } from '../../core/engine/components/loading/loading.component';
import { GeneratorInfo, GeneratorPageContent } from '../../core/dto/generator.dto';
import { PageType } from '../../site';
import { AssetDirective } from '../../core/engine/directives/asset.directive';
import { PageDirective } from '../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { VariantWheelComponent } from '../../components/shared/variant-wheel/variant-wheel.component';
import { SegmentedControlComponent, type SegmentedOption } from '../../core/engine/components/segmented-control/segmented-control.component';
import { VariantButtonsComponent } from '../../components/shared/variant-buttons/variant-buttons.component';
import { GeneratorPlayComponent } from '../../components/shared/generator-play/generator-play.component';

/**
 * Pagina di un generatore: testata (copertina, nome, descrizione), l'eventuale scelta della variante
 * (es. il segno dell'oroscopo) e il riquadro del generatore (`app-generator-play`, lo stesso della
 * modale del citofono in home), che genera, rigenera e porta le azioni.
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
        GeneratorPlayComponent,
    ],
    templateUrl: './generator-detail.component.html',
    styles: [`
        /* Cover rotta (AssetDirective la nasconde): via il contenitore. */
        .gen-cover:has(> img.asset-broken--decorative) { display: none; }
    `],
})
export class GeneratorDetailComponent extends PageBaseComponent<GeneratorPageContent> {
    /** Esposto al template per i link interni via [appPage] (es. verso i condivisi). */
    protected readonly PageType = PageType;

    readonly generator = computed<GeneratorInfo | null>(() => this.pageContent()?.generator ?? null);

    /** La variante del generatore (es. i 12 segni dell'oroscopo), o null per i generatori normali. */
    readonly variant = computed(() => this.generator()?.variant ?? null);
    /** Opzione scelta dall'utente (chiave), o null finché non ne tocca una. */
    private readonly pickedVariant = signal<string | null>(null);
    /** Opzione attiva: quella scelta, altrimenti la prima (default). */
    readonly activeVariant = computed<string | null>(() =>
        this.pickedVariant() ?? this.variant()?.options?.[0]?.key ?? null);
    /** Dizionario d'ingresso passato al riquadro: cambiarlo rigenera. */
    readonly variantInputs = computed<Record<string, string> | undefined>(() => {
        const v = this.variant();
        return v ? { [v.key]: this.activeVariant() ?? '' } : undefined;
    });

    /** Le opzioni della variante nella forma del selettore dell'Engine (due voci: cursore a pillola). */
    protected readonly segmentOptions = computed<SegmentedOption<string>[]>(() =>
        (this.variant()?.options ?? []).map(o => ({ value: o.key, label: o.label })));

    /** Sceglie un'opzione della variante; il riquadro rigenera da sé. Arrow function: passata come valore ai selettori. */
    readonly pickVariant = (key: string): void => {
        this.pickedVariant.set(key);
    };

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
