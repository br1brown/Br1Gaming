import { Component } from '@angular/core';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { PageType } from '../../../site';

/**
 * Una "cabina": i due simulatori pesi massimi più la parodia Etero in Affitto nella stessa riga, tre
 * launcher pari peso. I Generatori non stanno più qui: hanno la loro griglia completa in cima alla
 * home, e un quarto sportello che ci rimanda sarebbe un doppione.
 */
interface SimulatorTile {
    slug: string;
    titleKey: string;
    taglineKey: string;
    ctaKey: string;
    imageId: string;
    pageType: PageType;
}

const SIMULATORS: SimulatorTile[] = [
    {
        slug: 'burocrazia',
        titleKey: 'heroBurocraziaTitolo',
        taglineKey: 'heroBurocraziaTagline',
        ctaKey: 'heroAvvia',
        imageId: 'game.burocrazia',
        pageType: PageType.GameBurocrazia,
    },
    {
        slug: 'umarell',
        titleKey: 'heroUmarellTitolo',
        taglineKey: 'heroUmarellTagline',
        ctaKey: 'heroAvvia',
        imageId: 'game.umarell',
        pageType: PageType.GameUmarell,
    },
    {
        slug: 'etero-in-affitto',
        titleKey: 'homeAppTitolo',
        taglineKey: 'homeAppTagline',
        ctaKey: 'homeAppCta',
        imageId: 'app.eteroinaffitto.banner',
        pageType: PageType.AppEteroInAffitto,
    },
];

/**
 * Sezione "I Pesi Massimi": i due simulatori (Burocrazia, Umarell) più la parodia Etero in Affitto,
 * tre cabine/schermi pronti all'avvio nella stessa riga, subito sotto la griglia dei generatori. Il bundle
 * di gioco (canvas, sprite) resta lazy: qui c'è solo il launcher (link + immagine di copertina o
 * icona), il componente vero si carica al click sulla sua rotta (`component: () => import(...)` in
 * app.pages.ts) — nessun import pesante qui.
 */
@Component({
    selector: 'app-simulators-hero',
    standalone: true,
    imports: [TranslatePipe, AssetDirective, PageDirective],
    templateUrl: './simulators-hero.component.html',
    styleUrl: './simulators-hero.component.scss',
})
export class SimulatorsHeroComponent {
    protected readonly tiles = SIMULATORS;
}
