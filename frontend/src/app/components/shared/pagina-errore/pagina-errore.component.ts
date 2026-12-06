import { Component } from '@angular/core';
import { ErrorPageComponent } from '../../../core/engine/components/error-page/error-page.component';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { PageType } from '../../../site';

/** La pagina d'errore di Br1Gaming («System glitch»): markup e stile del progetto, mentre codice
 *  d'errore, testi e «Riprova» restano quelli della pagina di serie che estende. */
@Component({
    selector: 'app-pagina-errore',
    imports: [TranslatePipe, PageDirective],
    templateUrl: './pagina-errore.component.html',
    styleUrl: './pagina-errore.component.css',
    host: { class: 'd-flex align-items-center justify-content-center', style: 'min-height: 60vh;' }
})
export class PaginaErroreComponent extends ErrorPageComponent {
    protected readonly PageType = PageType;
}
