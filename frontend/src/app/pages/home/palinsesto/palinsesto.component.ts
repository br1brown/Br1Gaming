import { Component, computed, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';

/**
 * Il palinsesto della sera: una riga per storia, con copertina, titolo e descrizione. Le storie
 * arrivano dal backend (`/stories`): una nuova entra nel palinsesto da sola. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-palinsesto',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './palinsesto.component.html',
})
export class PalinsestoComponent {
    private readonly api = inject(ApiService);
    protected readonly PageType = PageType;

    private readonly resource = this.api.storiesResource();
    protected readonly storie = computed(() => (this.resource.value() ?? []).map(s => ({
        slug: s.slug,
        title: s.title,
        description: s.description ?? null,
        copertina: `story.${s.slug}.og`,
    })));
}
