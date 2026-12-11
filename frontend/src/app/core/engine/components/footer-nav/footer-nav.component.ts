import { Component, computed, input } from '@angular/core';
import { FooterNavGroupComponent } from '../footer-nav-group/footer-nav-group.component';
import { FooterMarchioComponent } from '../footer-marchio/footer-marchio.component';
import { ContestoSito } from '../../../../site';
import { FooterEntry } from '../../shell-nav';

/** La griglia del footer: il marchio (`footer.marchio`) e i mattoncini risolti da `ShellNavService.footer()`, ognuno
 *  una cella (`FooterNavGroupComponent`) che occupa le colonne della sua `larghezza`. */
@Component({
    selector: 'app-footer-nav',
    imports: [FooterNavGroupComponent, FooterMarchioComponent],
    templateUrl: './footer-nav.component.html',
})
export class FooterNavComponent {
    readonly links = input.required<FooterEntry[]>();
    /** Descrizione del sito, per il marchio. */
    readonly description = input<string | null | undefined>(null);
    /** Colonne del marchio in testa alla griglia (`footer.marchio`), `null` = niente marchio. */
    readonly marchio = input(ContestoSito.config.aspetto.footer.marchio);
    /** Il marchio ha qualcosa da mostrare: icona o nome (come nella navbar) o la descrizione. Senza, nessuna cella vuota. */
    readonly marchioVisibile = computed(() => this.marchio() !== null
        && (ContestoSito.config.aspetto.navbar.marchio.icona || ContestoSito.config.aspetto.navbar.marchio.nome || !!this.description()));

    private readonly colonne = ContestoSito.config.aspetto.footer.colonne;

    /** Colonne occupate da un mattoncino: la sua larghezza (di serie, le colonne interne del gruppo), mai oltre le colonne
     *  del sito. Senza colonne fissate, 1. */
    spanDi(larghezza: number | undefined): number {
        return this.colonne === null ? 1 : Math.min(larghezza ?? 1, this.colonne);
    }
}
