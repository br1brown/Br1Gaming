import { Component } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { STRUMENTI } from '../../app.pages';

/**
 * Le televendite della notte, dopo il palinsesto: strumenti e app presentati come in TV, col bollino
 * «Chiamate ora!» e uno slogan. Vengono dal registro `STRUMENTI` (pages/app.pages.ts),
 * lo stesso che genera le pagine: uno strumento nuovo diventa una televendita da solo. Due affiancate
 * e grandi; da tre in su, tre colonne al massimo.
 * Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-televendite',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './televendite.component.html',
})
export class TelevenditeComponent {
    protected readonly televendite = STRUMENTI;
}
