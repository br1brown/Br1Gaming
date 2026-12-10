import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { SimulatorsHeroComponent } from './simulators-hero/simulators-hero.component';
import { TranslatorWidgetComponent } from '../../components/shared/translator-widget/translator-widget.component';
import { LombrosoWidgetComponent } from '../../components/shared/lombroso-widget/lombroso-widget.component';
import { GeneratorsSectionComponent } from '../../components/shared/generators-section/generators-section.component';
import { DilemmaSectionComponent } from './dilemma-section/dilemma-section.component';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { SITE_CONFIG } from '../../core/engine/siteBuilder';

/**
 * Home: Bento Grid a blocchi. In cima, subito sotto la firma, la griglia completa dei generatori
 * (GeneratorsSectionComponent, la stessa della pagina /generatori), dal più caustico al più innocuo:
 * sono il cuore del sito. Poi i Pesi Massimi (i due simulatori e la parodia Etero in Affitto, tre
 * sportelli pari peso), i micro-tool (traduttore, Lombroso Scanner) e il dilemma narrativo.
 * Ogni modulo si carica i propri dati da sé — la home resta solo l'orchestratore del layout.
 * `@defer (hydrate on viewport)` su tutto ciò che non è above-the-fold.
 */
@Component({
    selector: 'app-home',
    imports: [
        TranslatePipe,
        GeneratorsSectionComponent,
        SimulatorsHeroComponent,
        TranslatorWidgetComponent,
        LombrosoWidgetComponent,
        DilemmaSectionComponent,
    ],
    templateUrl: './home.component.html',
    styleUrl: './home.component.scss',
})
export class HomeComponent extends PageBaseComponent<unknown> {
    /** Nome del sito dalla config (niente stringhe hardcoded nell'hero). */
    protected readonly appName = inject(SITE_CONFIG).appName;
}
