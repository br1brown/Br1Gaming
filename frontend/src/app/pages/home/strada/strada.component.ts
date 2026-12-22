import { Component, input } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { ImgFallbackDirective } from '../../../core/engine/directives/img-fallback.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import type { PageType } from '../../../site';

/** Un edificio della strada: la pagina che apre e come si presenta. */
export interface Edificio {
    id: string;
    pageType: PageType;
    params?: Record<string, string>;
    /** Chiave i18n, o il testo già pronto (il titolo di una storia). */
    nome: string;
    /** Che cos'è, in una frase (chiave i18n o testo pronto). */
    descrizione?: string;
    /** Id dell'immagine in `assets/mapping.json`. */
    immagine?: string;
    /** Senza edificio disegnato: la copertina della storia. */
    copertina?: string;
}

/**
 * Un tratto di strada, di notte: gli edifici di una sezione della home, uno accanto all'altro, e
 * toccarne uno è entrare. Le immagini (`blender/strada_home.py`) hanno il marciapiede alla stessa
 * altezza: accostate senza spazio fanno una via sola. Un edificio con la descrizione (storie, app) è una
 * scheda da leggere, uno senza (i giochi) è solo il nome. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-strada',
    imports: [AssetDirective, ImgFallbackDirective, PageDirective, TranslatePipe],
    templateUrl: './strada.component.html',
})
export class StradaComponent {
    readonly edifici = input.required<readonly Edificio[]>();
    /** Colore del tema dei pulsanti (`btn-*`): lo stesso del titolo della sezione. */
    readonly colore = input.required<'primary' | 'secondary' | 'rosa'>();
    /** Colonne per breakpoint, in classi `row-cols-*`. */
    readonly colonne = input.required<string>();
    /** La sezione in cima alla pagina: le sue immagini si caricano subito. */
    readonly subito = input(false);
}
