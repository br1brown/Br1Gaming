import { Component, computed } from '@angular/core';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { TelevenditeComponent } from '../home/televendite/televendite.component';
import { AppPages } from '../app.pages';

/**
 * Indice di una categoria di strumenti, agli URL `/utility` e `/app`: le stesse televendite della
 * home, filtrate per categoria, come pagina a sé. Un solo componente per le due pagine: la categoria
 * la dice il PageType. Estende la base solo per i meta SEO.
 */
@Component({
    selector: 'app-strumenti',
    imports: [TelevenditeComponent],
    template: `
        <div class="col-12 col-md-10 offset-md-1 col-lg-10 offset-lg-1">
            <app-televendite [categoria]="categoria()" [titolo]="titolo()" [titoloPagina]="true" />
        </div>
    `,
})
export class StrumentiComponent extends PageBaseComponent<unknown> {
    protected readonly categoria = computed(() => this.pageType() === AppPages.App ? 'app' : 'utility');
    protected readonly titolo = computed(() => this.categoria() === 'app' ? 'appFinte' : 'utility');
}
