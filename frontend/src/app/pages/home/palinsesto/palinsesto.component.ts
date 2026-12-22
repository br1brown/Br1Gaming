import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { ImgFallbackDirective } from '../../../core/engine/directives/img-fallback.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';

/**
 * Le storie: una scheda per storia, con la copertina grande, titolo e descrizione. Arrivano dal
 * backend (`/stories`): una nuova compare qui da sola. La pagina indice /avventura riusa lo stesso
 * componente, col titolo come h1.
 * Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-palinsesto',
    imports: [NgTemplateOutlet, ImgFallbackDirective, PageDirective, TranslatePipe],
    templateUrl: './palinsesto.component.html',
})
export class PalinsestoComponent {
    private readonly api = inject(ApiService);
    protected readonly PageType = PageType;
    /** true quando il componente è l'intera pagina: il titolo diventa l'h1. */
    readonly pagina = input(false);

    private readonly resource = this.api.storiesResource();
    protected readonly storie = computed(() => (this.resource.value() ?? []).map(s => ({
        slug: s.slug,
        title: s.title,
        description: s.description ?? null,
        copertina: s.cover ? this.api.getBlobUrl(s.cover, true, 640) : null,
    })));
}
