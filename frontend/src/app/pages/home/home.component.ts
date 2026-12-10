import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { CitofonoComponent } from './citofono/citofono.component';
import { DistributoreComponent } from './distributore/distributore.component';
import { PalinsestoComponent } from './palinsesto/palinsesto.component';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { SITE_CONFIG } from '../../core/engine/siteBuilder';

/**
 * Home: in cima, sotto la firma, il citofono dei generatori (CitofonoComponent): un pulsante per
 * generatore, dal più caustico al più innocuo, che apre una modale con un testo appena generato.
 * Sotto, il distributore automatico (DistributoreComponent: i giochi dal registro GIOCHI, poi
 * strumenti e app) e il palinsesto della sera (PalinsestoComponent: le storie dal backend).
 * Ogni modulo si carica i propri dati da sé; la home è solo l'impaginazione.
 */
@Component({
    selector: 'app-home',
    imports: [
        TranslatePipe,
        CitofonoComponent,
        DistributoreComponent,
        PalinsestoComponent,
    ],
    templateUrl: './home.component.html',
    styleUrl: './home.component.scss',
})
export class HomeComponent extends PageBaseComponent<unknown> {
    /** Nome del sito dalla config (niente stringhe hardcoded nell'hero). */
    protected readonly appName = inject(SITE_CONFIG).appName;
}
