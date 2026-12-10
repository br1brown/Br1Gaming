import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { CitofonoComponent } from './citofono/citofono.component';
import { SalaGiochiComponent } from './sala-giochi/sala-giochi.component';
import { PalinsestoComponent } from './palinsesto/palinsesto.component';
import { TelevenditeComponent } from './televendite/televendite.component';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { SITE_CONFIG } from '../../core/engine/siteBuilder';

/**
 * Home: in cima, sotto la firma, il citofono dei generatori (CitofonoComponent): un pulsante per
 * generatore, dal più caustico al più innocuo, che apre una modale con un testo appena generato.
 * Sotto, la sala giochi (SalaGiochiComponent: un cabinato per gioco dal registro GIOCHI), il
 * palinsesto della sera (PalinsestoComponent: le storie dal backend) e le televendite della notte
 * (TelevenditeComponent: strumenti e app).
 * Ogni modulo si carica i propri dati da sé; la home è solo l'impaginazione.
 */
@Component({
    selector: 'app-home',
    imports: [
        TranslatePipe,
        CitofonoComponent,
        SalaGiochiComponent,
        PalinsestoComponent,
        TelevenditeComponent,
    ],
    templateUrl: './home.component.html',
    styleUrl: './home.component.scss',
})
export class HomeComponent extends PageBaseComponent<unknown> {
    /** Nome del sito dalla config (niente stringhe hardcoded nell'hero). */
    protected readonly appName = inject(SITE_CONFIG).appName;
}
