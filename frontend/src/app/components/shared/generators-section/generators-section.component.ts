import { Component, computed, inject, input } from '@angular/core';
import { EmptyStateComponent } from '../../../core/engine/components/empty-state/empty-state.component';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { CardGridComponent, CardEntry } from '../card-grid/card-grid.component';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { ApiService } from '../../../core/services/api.service';
import { PageType } from '../../../site';

/**
 * Sezione "Generatori": titolo, CTA verso i Piaciuti in cima (ne raccolgono gli output) e griglia
 * completa dei generatori. È la "lista di generatori" riusabile sia in home sia nella pagina
 * dedicata `/generatori`: recupera da sé l'elenco (resource reattiva, attiva anche in SSR) e fa il
 * mapping slug→card/rotta — chi la ospita non deve passarle i dati.
 */
@Component({
    selector: 'app-generators-section',
    imports: [EmptyStateComponent, TranslatePipe, CardGridComponent, PageDirective],
    templateUrl: './generators-section.component.html',
})
export class GeneratorsSectionComponent {
    private readonly api = inject(ApiService);

    /** Colonne della griglia: card con copertina verticale, due per riga su telefono e cinque da
     *  desktop (dieci generatori = due righe piene). */
    protected readonly rowClass = 'row-cols-2 row-cols-lg-5';
    /** Mostra la CTA verso i Piaciuti. Default: true (vivono accanto ai generatori). */
    readonly showPiaciutiCta = input(true);
    /** Livello del titolo: 1 nella pagina dedicata, 2 dove la pagina ha già il suo h1 (la home). */
    readonly headingLevel = input<1 | 2>(1);
    /** Riga facoltativa sotto il titolo (chiave i18n). */
    readonly subtitleKey = input<string | null>(null);

    /** Per il link interno nel template (CTA verso i Piaciuti). */
    protected readonly PageType = PageType;
    /** Slot per lo scheletro mostrato durante il caricamento. */
    protected readonly skeletonSlots = [0, 1, 2, 3, 4];

    /** Catalogo generatori: la sezione se lo carica da sé (reattivo + SSR). */
    private readonly resource = this.api.generatorsResource();
    /** true finché l'elenco è in caricamento (per non mostrare "vuoto" mentre arriva). */
    readonly loading = this.resource.isLoading;

    /** Ogni generatore del catalogo, mappato a card pronte per la griglia — un solo PageType per
     *  tutti (/generatori/:slug), niente più filtro: ogni generatore del backend ha già una pagina. */
    readonly cards = computed<CardEntry[]>(() =>
        (this.resource.value() ?? [])
            .map(g => ({
                title: g.name,
                subtitle: g.description ?? null,
                imageId: `generator.${g.slug}`,
                pageType: PageType.Generatore,
                params: { slug: g.slug },
            }))
    );
}
