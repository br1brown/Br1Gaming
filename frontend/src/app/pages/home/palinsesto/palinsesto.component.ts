import { Component, computed, inject, input } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';

/**
 * Il palinsesto della sera: una riga per storia, con copertina, titolo e descrizione. Le storie
 * arrivano dal backend (`/stories`): una nuova entra nel palinsesto da sola. La pagina indice
 * /avventura riusa lo stesso componente, col titolo come h1. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-palinsesto',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './palinsesto.component.html',
})
export class PalinsestoComponent {
    private readonly api = inject(ApiService);
    protected readonly PageType = PageType;
    /** true quando il componente è l'intera pagina: il titolo diventa l'h1 e spariscono i vezzi
     *  della home (bollino «Chiamate ora!», bordo giallo, «Stasera in TV»), che restano solo lì. */
    readonly pagina = input(false);

    private readonly resource = this.api.storiesResource();
    protected readonly storie = computed(() => (this.resource.value() ?? []).map(s => ({
        slug: s.slug,
        title: s.title,
        description: s.description ?? null,
        copertina: `story.${s.slug}.og`,
    })));
}
