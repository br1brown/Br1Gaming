import { Component } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';

/** Una televendita: la pagina dello strumento o dell'app, coi testi (chiavi i18n) e i due prezzi. */
interface Televendita {
    pageType: PageType;
    nome: string;
    slogan: string;
    copertina: string;
    /** Il prezzo barrato, «di listino». */
    prima: string;
    /** Il prezzo dell'offerta, quello grande. */
    ora: string;
}

/** Strumenti e app in vendita: una voce nuova qui è una televendita in più. */
const TELEVENDITE: readonly Televendita[] = [
    { pageType: PageType.UtilityTranslator, nome: 'translator', slogan: 'televenditaTraduttoreSlogan', copertina: 'og.translator', prima: '99,99 €', ora: 'televenditaGratis' },
    { pageType: PageType.AppEteroInAffitto, nome: 'homeAppTitolo', slogan: 'televenditaEteroSlogan', copertina: 'app.eteroinaffitto.og', prima: '199,99 €', ora: 'televenditaEteroPrezzo' },
];

/**
 * Le televendite della notte, dopo il palinsesto: strumenti e app venduti come in TV, col prezzo
 * barrato, l'offerta e il numero verde (finto). Ognuna porta alla sua pagina. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-televendite',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './televendite.component.html',
})
export class TelevenditeComponent {
    protected readonly televendite = TELEVENDITE;
}
