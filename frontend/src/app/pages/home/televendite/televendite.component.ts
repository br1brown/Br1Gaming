import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { STRUMENTI, type Strumento } from '../../app.pages';

/**
 * Le televendite della notte, dopo il palinsesto: strumenti e app presentati come in TV, col bollino
 * «Chiamate ora!» e uno slogan. Vengono dal registro `STRUMENTI` (pages/app.pages.ts),
 * lo stesso che genera le pagine: uno strumento nuovo diventa una televendita da solo. Due affiancate
 * e grandi; da tre in su, tre colonne al massimo.
 * Le pagine indice /utility e /app riusano lo stesso componente, filtrato per `categoria` e col
 * titolo come h1. Solo Bootstrap ed Engine.
 */
@Component({
    selector: 'app-televendite',
    imports: [NgTemplateOutlet, AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './televendite.component.html',
})
export class TelevenditeComponent {
    /** Solo gli strumenti di una categoria (pagine /utility e /app); senza, tutti (la home). */
    readonly categoria = input<Strumento['categoria']>();
    /** Chiave i18n del titolo della sezione. */
    readonly titolo = input('televenditeTitolo');
    /** true quando il componente è l'intera pagina: il titolo diventa l'h1 e spariscono i vezzi
     *  della home (bollino «Chiamate ora!», bordo giallo, «Stasera in TV»), che restano solo lì. */
    readonly pagina = input(false);

    protected readonly televendite = computed(() => {
        const categoria = this.categoria();
        return categoria ? STRUMENTI.filter(s => s.categoria === categoria) : STRUMENTI;
    });
}
