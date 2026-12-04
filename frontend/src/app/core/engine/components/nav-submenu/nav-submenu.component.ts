import { Component, ElementRef, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { injectIsPathActive } from '../../utils/route-active';
import { isDesktopViewport, supportsHover } from '../../utils/breakpoints';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NavLinkComponent } from '../nav-link/nav-link.component';
import { NavLink, isNavGroup, navLinkKey } from '../../shell-nav';
import { NavMenuState } from '../../nav-menu-state';
import { injectIsBrowser } from '../../utils/platform';
import { injectUniqueId } from '../../services/unique-id.service';

/** Margine dal bordo inferiore del viewport quando si calcola il tetto d'altezza del flyout. */
const SUBMENU_VIEWPORT_MARGIN = 16;
/** Sotto questa soglia non ha senso comprimere oltre: meglio uno scroll leggibile (poche righe
 *  visibili + indicazione che continua) che un pannello schiacciato a un dito di altezza. */
const SUBMENU_MIN_HEIGHT = 160;

/** Gruppo di navigazione dal secondo livello in giù. Desktop: flyout su hover/focus (destra, o
 *  ribaltato se sforerebbe il viewport). Mobile: accordion indentato al tap. */
@Component({
    selector: 'app-nav-submenu',
    imports: [TranslatePipe, NavLinkComponent, NavSubmenuComponent],
    templateUrl: './nav-submenu.component.html',
})
export class NavSubmenuComponent {
    private readonly isPathActive = injectIsPathActive();
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly isBrowser = injectIsBrowser();
    private readonly menuState = inject(NavMenuState, { optional: true });

    readonly item = input.required<NavLink & { children: NavLink[] }>();

    readonly linkClick = output<void>();

    /** Id del pannello, collegato al toggle con `aria-controls`. */
    protected readonly menuId = injectUniqueId('nav-submenu');

    /** Stato di apertura usato su mobile (su desktop il flyout apre via CSS hover/focus). Torna chiuso
     *  quando la navbar chiude tutto (Escape, click fuori, navigazione): aperto "di nascosto", al
     *  prossimo giro sarebbe già espanso. */
    readonly expanded = linkedSignal(() => {
        this.menuState?.collapseAll();
        return false;
    });
    /** Puntatore sopra il gruppo / focus dentro il gruppo, solo da md in su: lì il CSS apre il flyout
     *  su `:hover`/`:focus-within`, e `aria-expanded` deve dire lo stesso. */
    private readonly hovered = signal(false);
    private readonly focusWithin = signal(false);
    /** Pannello visibile: accordion aperto, o flyout desktop aperto da hover/focus. */
    readonly isOpen = computed(() => this.expanded() || this.hovered() || this.focusWithin());
    /** true quando il flyout desktop va aperto verso sinistra per restare dentro il viewport. */
    readonly flipLeft = signal(false);

    /** Type-guard riusato nel template per ramificare figlio-gruppo / figlio-link. */
    readonly isGroup = isNavGroup;
    /** Chiave `track` per il template — vedi doc su `navLinkKey` in shell-nav.ts. */
    readonly navLinkKey = navLinkKey;

    readonly isActive = computed(() => this.hasActiveDescendant(this.item().children));

    /** True se una qualsiasi foglia interna del sottoalbero è la rotta corrente. */
    private hasActiveDescendant(children: NavLink[]): boolean {
        return children.some(child =>
            isNavGroup(child)
                ? this.hasActiveDescendant(child.children)
                : !child.isExternal && this.isPathActive(child.path));
    }

    /** Apertura/chiusura dell'accordion mobile: no-op su desktop con hover reale (già guidato da CSS),
     *  necessario invece su un touchscreen >= md (tablet, laptop touch) dove l'hover non esiste. */
    toggle(): void {
        if (!this.isBrowser || (isDesktopViewport() && supportsHover())) return;
        const nowOpen = !this.expanded();
        this.expanded.set(nowOpen);
        if (nowOpen && isDesktopViewport()) this.updateFlip();
    }

    onPointerEnter(): void {
        if (!this.isBrowser || !isDesktopViewport()) return;
        this.hovered.set(true);
        this.updateFlip();
    }

    onPointerLeave(): void {
        this.hovered.set(false);
    }

    onFocusIn(): void {
        if (!this.isBrowser || !isDesktopViewport()) return;
        this.focusWithin.set(true);
        this.updateFlip();
    }

    /** Il focus esce dal gruppo (non verso un suo discendente): `:focus-within` non vale più. */
    onFocusOut(event: FocusEvent): void {
        if (!this.host.nativeElement.contains(event.relatedTarget as Node | null)) this.focusWithin.set(false);
    }

    onLinkClick(): void {
        this.expanded.set(false);
        this.linkClick.emit();
    }

    /** Sceglie il lato del flyout desktop (destra, sinistra se manca spazio) e il tetto d'altezza
     *  dallo spazio libero REALE sotto l'ancora, non un vh fisso. */
    updateFlip(): void {
        if (!this.isBrowser) return;
        const root = this.host.nativeElement.querySelector<HTMLElement>(':scope > .dropdown-submenu');
        const panel = root?.querySelector<HTMLElement>(':scope > .submenu-panel');
        if (!root || !panel) return;
        const rect = root.getBoundingClientRect();
        const spaceRight = window.innerWidth - rect.right;
        this.flipLeft.set(spaceRight < (panel.offsetWidth || 220));

        const available = window.innerHeight - rect.top - SUBMENU_VIEWPORT_MARGIN;
        panel.style.setProperty('--submenu-max-height', `${Math.max(available, SUBMENU_MIN_HEIGHT)}px`);
    }
}
