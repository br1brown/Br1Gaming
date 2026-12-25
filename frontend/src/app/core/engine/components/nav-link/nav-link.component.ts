import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { injectIsPathActive } from '../../utils/route-active';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NavLink } from '../../shell-nav';
import { NuovaSchedaDirective } from '../../directives/new-tab.directive';
import { isNavLeafActive } from './nav-active';
import { toRouterCommands } from '../../dynamic-params';

/** Atomo presentazionale per il singolo link di navigazione, con i tre rami: esterno (`<a href
 *  appNuovaScheda>`), rotta corrente (`<span aria-current="page">`, non
 *  cliccabile), interno (`<a [routerLink]>`) — centralizza l'a11y e la marcatura "rotta attiva" così
 *  i contenitori (footer-nav, navbar) si concentrano solo sul proprio layout. `activeCssClass`
 *  (opzionale) si appende a `cssClass` solo quando la rotta corrisponde. */
@Component({
    selector: 'app-nav-link',
    imports: [RouterLink, TranslatePipe, NuovaSchedaDirective],
    templateUrl: './nav-link.component.html',
})
export class NavLinkComponent {
    private readonly isPathActive = injectIsPathActive();

    readonly link = input.required<NavLink>();
    /** Il path della voce come comandi del Router: i parametri già codificati non si codificano due volte. */
    protected readonly routerCommands = toRouterCommands;
    readonly cssClass = input<string>('');
    readonly activeCssClass = input<string>('');

    /** Notifica il click su un elemento navigabile (esterno/interno). Lo span attivo non emette. */
    readonly linkClick = output<void>();

    readonly isActive = computed(() => isNavLeafActive(this.link(), this.isPathActive));

    readonly resolvedClass = computed(() => {
        const base = this.cssClass();
        const active = this.activeCssClass();
        return this.isActive() && active ? `${base} ${active}`.trim() : base;
    });

    onClick(): void {
        this.linkClick.emit();
    }
}
