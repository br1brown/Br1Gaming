import { Component } from '@angular/core';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { StyleGuideComponent } from '../../core/engine/components/style-guide/style-guide.component';
import { ContestoSito } from '../../site';
import { environment } from '../../../environments/environment';

/** Home: solo hero + catalogo stile (style guide). Il resto della demo vive in `CheFaccioComponent`
 *  (`/che-faccio`, `/en/what-i-do`). */
@Component({
    selector: 'app-home',
    imports: [
        TranslatePipe,
        StyleGuideComponent,
    ],
    templateUrl: './home.component.html',
})
export class HomeComponent extends PageBaseComponent<void> {
    readonly appName = ContestoSito.config.appName;

    /** Solo fatti che non invecchiano: un conteggio di servizi o direttive scritto a mano sarebbe sbagliato al
     *  primo merge. Le lingue vengono dalla configurazione, il resto sono garanzie dell'Engine. */
    readonly heroStats = [
        { value: 'AA', label: 'heroStatWcag' },
        { value: environment.availableLanguages.length, label: 'heroStatLingue' },
        { value: 'SSR', label: 'heroStatSsr' },
        { value: 'GDPR', label: 'heroStatLegali' },
    ] as const;
}
