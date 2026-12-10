import { Component } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';
import { GIOCHI } from '../../app.pages';

/** Un cabinato: una pagina del sito, col nome (chiave i18n) e la copertina sullo schermo. */
interface Cabinato {
    pageType: PageType;
    nome: string;
    copertina: string;
}

/**
 * La sala giochi della home: un cabinato per gioco, con l'insegna, lo schermo, la pulsantiera e la
 * gettoniera. I giochi vengono dal registro `GIOCHI` (pages/app.pages.ts),
 * lo stesso che genera le pagine: un gioco nuovo compare qui da solo. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-sala-giochi',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './sala-giochi.component.html',
})
export class SalaGiochiComponent {
    protected readonly cabinati: readonly Cabinato[] = GIOCHI.map(g => ({ pageType: g.pageType, nome: g.nome, copertina: g.copertina }));
}
