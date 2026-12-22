import { Component, computed, inject } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { ApiService } from '../../../core/services/api.service';
import { PageType } from '../../../site';

/**
 * I generatori nella home: il palazzo e la sua pulsantiera, un campanello per generatore, nell'ordine del
 * catalogo (`Info.Order` nel backend). Pulsanti piccoli e tutti in vista, diversi dagli edifici di giochi
 * e storie. In fondo, la raccolta delle frasi piaciute. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-campanelli',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './campanelli.component.html',
})
export class CampanelliComponent {
    private readonly resource = inject(ApiService).generatorsResource();
    protected readonly PageType = PageType;
    protected readonly generatori = computed(() => this.resource.value() ?? []);
}
