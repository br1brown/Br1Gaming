import { Component } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';
import { GIOCHI } from '../../app.pages';

/** Un prodotto del distributore: una pagina del sito, col nome (chiave i18n), la copertina e il prezzo. */
interface Prodotto {
    pageType: PageType;
    nome: string;
    copertina: string;
    prezzo: string;
}

/** Una fila del distributore: la lettera dà il codice ai prodotti (A1, A2…). */
interface Fila {
    lettera: string;
    prodotti: Prodotto[];
}

/** Gli strumenti e le app: la seconda fila, dopo i giochi. */
const ALTRO: readonly Prodotto[] = [
    { pageType: PageType.UtilityTranslator, nome: 'translator', copertina: 'og.translator', prezzo: 'gratis' },
    { pageType: PageType.AppEteroInAffitto, nome: 'homeAppTitolo', copertina: 'app.eteroinaffitto.og', prezzo: '49,99 €/mese' },
];

/**
 * Il distributore automatico della home: i giochi nella fila A, strumenti e app nella fila B, ognuno
 * col suo codice e il suo prezzo. La fila A viene dal registro `GIOCHI` (pages/app.pages.ts), lo
 * stesso che genera le pagine: un gioco nuovo compare qui da solo. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-distributore',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './distributore.component.html',
})
export class DistributoreComponent {
    protected readonly file: readonly Fila[] = [
        { lettera: 'A', prodotti: GIOCHI.map(g => ({ pageType: g.pageType, nome: g.nome, copertina: g.copertina, prezzo: '0,50 €' })) },
        { lettera: 'B', prodotti: [...ALTRO] },
    ];
}
