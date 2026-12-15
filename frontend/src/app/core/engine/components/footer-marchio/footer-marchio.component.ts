import { Component, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AssetDirective } from '../../directives/asset.directive';
import { injectIsPathActive } from '../../utils/route-active';
import { injectBrand } from '../navbar/brand';

/** Prima colonna del footer con `footer.marchio`: icona e nome del sito come nella navbar (`navbar.marchio` del design
 *  system: icona, nome, font), link alla home, e sotto la descrizione del sito. Sulla home il marchio non è un link. */
@Component({
    selector: 'app-footer-marchio',
    imports: [NgTemplateOutlet, RouterLink, AssetDirective],
    templateUrl: './footer-marchio.component.html',
})
export class FooterMarchioComponent {
    protected readonly isActive = injectIsPathActive();

    /** Descrizione del sito nella lingua corrente; vuota = niente paragrafo. */
    readonly description = input<string | null | undefined>(null);

    /** Icona e nome come nella navbar, dal design system: la colonna non segue i ruoli della rotta. Spenti entrambi, resta la sola descrizione. */
    protected readonly brand = injectBrand();
}
