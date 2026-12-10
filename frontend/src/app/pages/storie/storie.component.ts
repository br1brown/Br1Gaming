import { Component } from '@angular/core';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { PalinsestoComponent } from '../home/palinsesto/palinsesto.component';

/**
 * Indice delle storie, all'URL `/avventura`: lo stesso palinsesto della home («Stasera in TV»), come
 * pagina a sé. Estende la base solo per i meta SEO: le storie le carica il palinsesto.
 */
@Component({
    selector: 'app-storie',
    imports: [PalinsestoComponent],
    template: `
        <div class="col-12 col-md-10 offset-md-1 col-lg-10 offset-lg-1">
            <app-palinsesto [titoloPagina]="true" />
        </div>
    `,
})
export class StorieComponent extends PageBaseComponent<unknown> { }
