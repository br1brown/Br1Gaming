import { Component, ElementRef, afterRenderEffect, computed, inject, input, output } from '@angular/core';
import { injectIsPathActive } from '../../utils/route-active';
import { injectUniqueId } from '../../services/unique-id.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NavLinkComponent } from '../nav-link/nav-link.component';
import { NavSubmenuComponent } from '../nav-submenu/nav-submenu.component';
import { NavLink, isNavGroup, navLinkKey } from '../../shell-nav';
import { isNavTreeActive } from '../nav-link/nav-active';
import { setPanelMaxHeight } from './panel-height';


@Component({
    selector: 'app-nav-dropdown',
    imports: [TranslatePipe, NavLinkComponent, NavSubmenuComponent],
    templateUrl: './nav-dropdown.component.html',
})
export class NavDropdownComponent {
    private readonly isPathActive = injectIsPathActive();
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    readonly item = input.required<NavLink & { children: NavLink[] }>();
    /** Id del pannello, collegato al toggle con `aria-controls`. */
    protected readonly menuId = injectUniqueId('nav-dropdown');
    readonly open = input(false);

    readonly toggle = output<void>();
    readonly linkClick = output<void>();

    /** Type-guard riusato nel template per ramificare figlio-gruppo / figlio-link. */
    readonly isGroup = isNavGroup;
    /** Chiave `track` per il template — vedi doc su `navLinkKey` in shell-nav.ts. */
    readonly navLinkKey = navLinkKey;

    readonly isActive = computed(() => isNavTreeActive(this.item().children, this.isPathActive));

    constructor() {
        // Misura dopo il disegno del pannello aperto (solo nel browser: afterRenderEffect non gira in SSR).
        afterRenderEffect(() => {
            if (this.open()) this.updateMaxHeight();
        });
    }

    /** All'apertura del dropdown di 1° livello calcola il tetto d'altezza (scrolla al proprio
     *  interno invece di sforare il fondo pagina), da `rect.bottom` — non `rect.top` come nel
     *  submenu: il dropdown di 1° livello apre sotto il pulsante, non a fianco dell'ancora. */
    private updateMaxHeight(): void {
        const root = this.host.nativeElement.querySelector<HTMLElement>(':scope > .dropdown');
        const panel = root?.querySelector<HTMLElement>(':scope > .dropdown-menu');
        if (!root || !panel) return;
        setPanelMaxHeight(panel, root.getBoundingClientRect().bottom, '--dropdown-max-height');
    }
}
