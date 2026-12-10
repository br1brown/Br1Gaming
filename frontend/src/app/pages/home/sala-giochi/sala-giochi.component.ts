import { Component } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';
import { GIOCHI } from '../../app.pages';

/** Un cabinato: una pagina del sito, col nome (chiave i18n), la copertina sullo schermo e la scritta sulla gettoniera. */
interface Cabinato {
    pageType: PageType;
    nome: string;
    copertina: string;
    gettoniera: string;
    /** Colore dell'insegna: i giochi in giallo, strumenti e app in azzurro. */
    insegna: 'warning' | 'info';
}

/** Strumenti e app: in fondo alla sala, dopo i giochi. */
const ALTRO: readonly Cabinato[] = [
    { pageType: PageType.UtilityTranslator, nome: 'translator', copertina: 'og.translator', gettoniera: 'salaFreePlay', insegna: 'info' },
    { pageType: PageType.AppEteroInAffitto, nome: 'homeAppTitolo', copertina: 'app.eteroinaffitto.og', gettoniera: 'salaAbbonamento', insegna: 'info' },
];

/**
 * La sala giochi della home: un cabinato per gioco, con l'insegna, lo schermo, la pulsantiera e la
 * gettoniera, poi gli strumenti e le app. I giochi vengono dal registro `GIOCHI` (pages/app.pages.ts),
 * lo stesso che genera le pagine: un gioco nuovo compare qui da solo. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-sala-giochi',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './sala-giochi.component.html',
})
export class SalaGiochiComponent {
    protected readonly cabinati: readonly Cabinato[] = [
        ...GIOCHI.map(g => ({ pageType: g.pageType, nome: g.nome, copertina: g.copertina, gettoniera: 'salaInsertCoin', insegna: 'warning' as const })),
        ...ALTRO,
    ];
}
