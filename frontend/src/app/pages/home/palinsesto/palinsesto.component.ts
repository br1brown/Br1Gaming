import { Component, computed, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';

/** Prima serata: la prima storia va in onda alle 20:30, le altre ogni 45 minuti. */
const INIZIO_MINUTI = 20 * 60 + 30;
const DURATA_MINUTI = 45;

/**
 * Il palinsesto della sera: una riga per storia, con l'orario di messa in onda calcolato dalla
 * posizione. Le storie arrivano dal backend (`/stories`): una nuova entra nel palinsesto da sola.
 * La prima è «prima visione». Solo Bootstrap ed Engine.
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
    protected readonly storie = computed(() => (this.resource.value() ?? []).map((s, i) => ({
        slug: s.slug,
        title: s.title,
        description: s.description ?? null,
        copertina: `story.${s.slug}.og`,
        orario: orario(INIZIO_MINUTI + i * DURATA_MINUTI),
    })));
}

function orario(minuti: number): string {
    const m = minuti % (24 * 60);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
