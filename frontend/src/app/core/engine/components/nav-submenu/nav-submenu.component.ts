import { Component, ElementRef, computed, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { injectIsPathActive } from '../../utils/route-active';
import { isDesktopViewport, supportsHover } from '../../utils/breakpoints';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NavLinkComponent } from '../nav-link/nav-link.component';
import { NavLink, isNavGroup, navLinkKey } from '../../shell-nav';
import { NavMenuState } from '../../nav-menu-state';
import { injectIsBrowser } from '../../utils/platform';
import { injectUniqueId } from '../../services/unique-id.service';
import { injectDismiss } from '../../utils/dismiss';

/** Margine dal bordo inferiore del viewport quando si calcola il tetto d'altezza del flyout. */
const SUBMENU_VIEWPORT_MARGIN = 16;
/** Sotto questa soglia non ha senso comprimere oltre: meglio uno scroll leggibile (poche righe
 *  visibili + indicazione che continua) che un pannello schiacciato a un dito di altezza. */
const SUBMENU_MIN_HEIGHT = 160;

/** Gruppo di navigazione dal secondo livello in giù, a disclosure: il toggle apre e chiude, Escape
 *  chiude il più interno e lascia il focus sul suo toggle. Desktop: flyout (destra, o ribaltato se
 *  sforerebbe il viewport), aperto anche dal passaggio del mouse. Mobile: accordion indentato. */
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

    /** Aperto dal toggle (click, Invio, Spazio). Torna chiuso quando la navbar chiude tutto (Escape,
     *  click fuori, navigazione): aperto "di nascosto", al prossimo giro sarebbe già espanso. */
    readonly expanded = linkedSignal(() => {
        this.menuState?.collapseAll();
        return false;
    });
    /** Mouse sopra il gruppo, solo da md in su con hover reale: apre il flyout finché resta sopra. */
    private readonly hovered = linkedSignal(() => {
        this.menuState?.collapseAll();
        return false;
    });
    /** Pannello visibile (classe `expanded` e `aria-expanded`): aperto dal toggle o dal mouse. */
    readonly isOpen = computed(() => this.expanded() || this.hovered());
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

    private readonly toggleEl = viewChild<ElementRef<HTMLElement>>('toggleEl');

    constructor() {
        // Escape chiude questo prima del dropdown che lo contiene; il focus torna sul toggle solo se era
        // dentro il gruppo (un flyout aperto dal mouse non lo sposta). Il click fuori lo gestisce la navbar.
        injectDismiss({
            open: this.isOpen,
            close: () => this.close(),
            returnFocus: () => this.host.nativeElement.contains(document.activeElement) ? this.toggleEl()?.nativeElement : null,
            outsideClick: false,
        });
    }

    /** Il toggle alterna lo stato visibile: un flyout aperto dal mouse si chiude al click. */
    toggle(): void {
        if (!this.isBrowser) return;
        const nowOpen = !this.isOpen();
        this.expanded.set(nowOpen);
        if (!nowOpen) this.hovered.set(false);
        if (nowOpen && isDesktopViewport()) this.updateFlip();
    }

    /** Solo il mouse su un dispositivo con hover reale: penna e tocco aprono col toggle. */
    onPointerEnter(event: PointerEvent): void {
        if (!this.isBrowser || event.pointerType !== 'mouse' || !isDesktopViewport() || !supportsHover()) return;
        this.hovered.set(true);
        this.updateFlip();
    }

    onPointerLeave(event: PointerEvent): void {
        if (event.pointerType === 'mouse') this.hovered.set(false);
    }

    /** Su desktop il flyout si chiude quando il focus passa a un elemento fuori dal gruppo. */
    onFocusOut(event: FocusEvent): void {
        const next = event.relatedTarget as Node | null;
        if (next && !this.host.nativeElement.contains(next) && isDesktopViewport()) this.expanded.set(false);
    }

    private close(): void {
        this.expanded.set(false);
        this.hovered.set(false);
    }

    onLinkClick(): void {
        this.close();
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
