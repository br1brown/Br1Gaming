import { afterNextRender, Component, type Type, computed, DestroyRef, DOCUMENT, effect, ElementRef, inject, Injector, input, isDevMode, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { mergeRouteParams } from '../../routing';
import { viewportAtLeastQuery } from '../../utils/breakpoints';
import { TranslateService } from '../../services/translate.service';
import { LocalizationService } from '../../services/localization.service';
import { PageMetaService } from '../../services/page-meta.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NavLinkComponent } from '../nav-link/nav-link.component';
import { NavDropdownComponent } from '../nav-dropdown/nav-dropdown.component';
import { NavPickerComponent, type NavPickerOption } from '../nav-picker/nav-picker.component';
import { ContestoSito } from '../../../../site';
import { applyPathParams, toRouterCommands } from '../../siteBuilder';
import { sessionRoles } from '../../utils/session-roles';
import { filterNavByAuth, isNavGroup, navLinkKey, NavLink } from '../../shell-nav';
import { ShellNavService } from '../../services/shell-nav.service';
import { AssetDirective } from '../../directives/asset.directive';
import { NotificationBellComponent } from '../notification-bell/notification-bell.component';
import { SessionStateService } from '../../services/session-state.service';
import { injectDismiss } from '../../utils/dismiss';
import { observeHeight } from '../../utils/element-height';
import { NavMenuState } from '../../nav-menu-state';
import { injectIsBrowser } from '../../utils/platform';
import { injectIsPathActive } from '../../utils/route-active';
import { injectBrand } from './brand';
import { injectNavOverflow } from './nav-overflow';
import { AppearanceService, type SceltaTono } from '../../services/appearance.service';

/** Soglia del solo warning dev (console) sul numero di voci di primo livello. Non attiva né
 *  spegne l'overflow "Altro", che è sempre attivo e dipende dalla larghezza reale misurata. */
const MAX_RECOMMENDED_TOP_LEVEL_ITEMS = 6;

/** Le voci del selettore del tema, nell'ordine in cui compaiono: icona e chiave i18n del nome. */
const TONO_OPZIONI: readonly { value: SceltaTono; icon: string; key: string }[] = [
    { value: 'light', icon: 'fa-sun', key: 'temaChiaro' },
    { value: 'dark', icon: 'fa-moon', key: 'temaScuro' },
    { value: 'auto', icon: 'fa-circle-half-stroke', key: 'temaDispositivo' },
];

/** Scorrimento oltre cui la navbar sopra l'apertura torna piena: appena la pagina si muove. */
const SOGLIA_VELO_PX = 8;

/** Quota massima dell'altezza visibile occupabile da una navbar `fissa` agganciata: oltre (zoom,
 *  testo ingrandito, voci a capo) torna nel flusso invece di coprire lettura e navigazione. */
const MAX_STICKY_VIEWPORT_SHARE = 0.2;

/** Il dropdown aperto della riga, uno alla volta: l'indice di un gruppo del menu, «Altro», la lingua o il tema. */
type OpenDropdown = number | 'altro' | 'lang' | 'tono' | null;

@Component({
    selector: 'app-navbar',
    imports: [TranslatePipe, AssetDirective, NavLinkComponent, NavDropdownComponent, NavPickerComponent, RouterLink, NotificationBellComponent, NgTemplateOutlet, NgComponentOutlet],
    templateUrl: './navbar.component.html',
    styleUrl: './navbar.component.scss',
    providers: [NavMenuState],
    host: {
        class: 'd-block',
        '[class.navbar-host--sticky]': 'stuck()',
        '[class.navbar-host--menu-open]': 'menuOpen()',
        '[class.navbar-host--sopra]': 'sopra()',
        // Sopra l'apertura la pagina parte da sotto la barra: l'host la tira su della sua altezza.
        '[style.margin-bottom.px]': 'sopra() ? -navHeight() : null',
    }
})
/** Barra di navigazione principale, configurata interamente da `site.ts` (via `ContestoSito`). Non modificare questo file: personalizza site.ts (`shell.menuUtente` per il menu utente). */
export class NavbarComponent {
    readonly translate = inject(TranslateService);
    private readonly localization = inject(LocalizationService);
    private readonly pageMeta = inject(PageMetaService);
    private readonly router = inject(Router);
    private readonly elRef = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly document = inject(DOCUMENT);
    private readonly destroyRef = inject(DestroyRef);
    private readonly injector = inject(Injector);
    private readonly sessionState = inject(SessionStateService);
    private readonly shellNav = inject(ShellNavService);
    private readonly menuState = inject(NavMenuState);
    private readonly isBrowser = injectIsBrowser();
    /** Chiave `track` per il template — vedi doc su `navLinkKey` in shell-nav.ts. */
    protected readonly navLinkKey = navLinkKey;

    /** Menu senza filtro auth, per le decisioni strutturali che devono restare stabili a prescindere
     *  dal login (overflow "Altro", warning) — il render usa `menuItems`. */
    private readonly rawMenuItems = computed(() => this.shellNav.header());
    /** Menu reso: toglie le voci che la sessione non può aprire (login e ruoli, anche dichiarati sulla pagina). In SSR l'utente
     *  è sempre sloggato, quindi anche i bot vedono solo le voci pubbliche. */
    readonly menuItems = computed(() =>
        filterNavByAuth(this.rawMenuItems(), this.sessionState.isLoggedIn(), sessionRoles(this.sessionState.session<unknown>())));
    /** Navbar agganciata in cima (`RouteChrome.navbarFissa ?? navbar.fissa`, calcolato da `AppComponent`). */
    readonly fissa = input<boolean>(ContestoSito.config.aspetto.navbar.fissa);
    /** Navbar sopra l'apertura della pagina (`RouteChrome.navbarSopra`): trasparente col velo finché la pagina è in cima. */
    readonly sopra = input<boolean>(false);
    /** La pagina è scesa oltre la cima: la navbar sopra l'apertura torna piena. */
    private readonly scrolled = signal(false);
    /** Stato trasparente: sopra l'apertura, pagina in cima, menu mobile chiuso. In SSR la pagina è in cima. */
    readonly velo = computed(() => this.sopra() && !this.scrolled() && !this.menuOpen());
    /** Nome del sito accanto all'icona (`RouteChrome.marchioNome ?? navbar.marchio.nome`). */
    readonly nome = input<boolean>(ContestoSito.config.aspetto.navbar.marchio.nome);
    /** Pulsante del menu mobile: etichetta «Menu» e bordo, entrambi spenti di serie (`navbar.etichettaMenu` / `navbar.bordoMenu` del design system). */
    readonly menuLabel = ContestoSito.config.aspetto.navbar.etichettaMenu;
    readonly menuBorder = ContestoSito.config.aspetto.navbar.bordoMenu;
    /** Se comparire — calcolato da `AppComponent` (`RouteChrome.showBrandIcon ?? aspetto.navbar.marchio.icona`):
     *  il ruolo della rotta può accenderla o spegnerla. QUALE icona resta un'altra fonte (`ShellNavResolver.brandIcon`, assente → `favIcon`). */
    readonly showBrandIcon = input<boolean>(true);
    /** Marchio (icona, nome, link alla home), con le stesse regole del footer. `nome: false` nasconde il nome solo finché l'icona
     *  c'è davvero: assente o rotta, il nome torna visibile. Nascosto resta nel DOM (`visually-hidden`): il link di casa tiene il nome. */
    protected readonly brand = injectBrand({ icona: this.showBrandIcon, nome: this.nome });
    /** Classe di altezza dell'icona (`navbar.marchio.dimensioneIcona`, solo del design system: nessun ruolo la cambia). */
    readonly brandIconClass = ContestoSito.config.aspetto.navbar.marchio.dimensioneIcona === 'grande'
        ? 'navbar-brand-icon navbar-brand-icon--grande' : 'navbar-brand-icon';
    /** Mostra il campanellino delle notifiche realtime (shell.showNotifications, default false). */
    readonly showNotifications = ContestoSito.config.showNotifications;
    // Set di lingue dalla config (coerente coi cataloghi i18n presenti → setLanguage funziona
    // sempre); il NOME mostrato è quello nativo derivato via Intl (LocalizationService).
    readonly languages = this.translate.availableLangs;
    private readonly appearance = inject(AppearanceService);
    /** Selettore del tema (`tono.sito: 'scelta'` del design system). */
    readonly tonoScelta = this.appearance.sceltaTonoDisponibile;
    protected readonly sceltaTono = this.appearance.sceltaTono;
    /** Le voci del selettore del tema, coi nomi nella lingua corrente. */
    protected readonly tonoOpzioni = computed<NavPickerOption[]>(() =>
        TONO_OPZIONI.map(o => ({ value: o.value, icon: o.icon, label: this.translate.translate(o.key) })));
    /** Le lingue, ognuna col suo nome nativo scritto nella sua lingua. */
    protected readonly lingueOpzioni = computed<NavPickerOption[]>(() =>
        this.languages().map(lang => ({ value: lang, label: this.langName(lang), lang })));
    /** C'è almeno un selettore (tema o lingua) sulla destra della riga. */
    get hasPickers(): boolean {
        return this.tonoScelta || this.languages().length > 1;
    }
    /** True se il sito ha un'area auth in navbar (`loginPage` configurata): governa il toggler mobile
     *  quando non ci sono altre voci di menu. Indipendente da `showLoginInHeader` (nasconde solo il link). */
    readonly hasAuthPage = ContestoSito.config.loginPage != null;
    readonly menuOpen = signal(false);
    /** Id del pannello del menu mobile, collegato al toggler con `aria-controls`. Fisso, non da `injectUniqueId`: la navbar è
     *  una per pagina, e la fisarmonica mobile dei menu a tendina (`styles/engine/nav/_dropdown.scss`) lo seleziona per id,
     *  il peso che le serve per vincere sulle regole della tendina flottante. */
    protected readonly menuId = 'navbar-menu';
    protected readonly openDropdown = signal<OpenDropdown>(null);
    private readonly tonoWrapEl = viewChild('tonoWrapEl', { read: ElementRef<HTMLElement> });
    private readonly tonoPicker = viewChild('tonoWrapEl', { read: NavPickerComponent });
    private readonly isPathActive = injectIsPathActive();
    private readonly navEl = viewChild<ElementRef<HTMLElement>>('navEl');
    private readonly togglerEl = viewChild<ElementRef<HTMLElement>>('togglerEl');
    private readonly menuEl = viewChild<ElementRef<HTMLElement>>('menuEl');
    /** Fratelli dello shell resi `inert` mentre il menu mobile è aperto (per ripristinare solo quelli). */
    private inertSiblings: HTMLElement[] = [];
    /** Altezza reale della navbar (custom property `--nav-height`): dove parte il pannello mobile aperto e scroll-padding della pagina con la barra agganciata. 56px = stima sicura pre-misura, poi segue l'elemento vero. */
    readonly navHeight = signal(56);
    /** Altezza dell'host: la barra più il margine sopra quando è staccata. È quella che copre la pagina da agganciata. */
    private readonly hostHeight = signal(56);
    /** Altezza visibile della finestra in px CSS: lo zoom del browser la riduce. Infinita in SSR e
     *  prima della misura, così il primo render di una navbar `fissa` è già agganciato. */
    private readonly viewportHeight = signal(Number.POSITIVE_INFINITY);
    /** Navbar agganciata in cima (sticky): `navbar.fissa` del design system o `navbarFissa` del ruolo, finché la barra resta
     *  entro MAX_STICKY_VIEWPORT_SHARE dell'altezza visibile. Sticky e non fixed: la barra resta nel
     *  flusso, quindi nessuna pagina (ruolo, fitViewport, zoom) deve compensarne l'altezza. */
    readonly stuck = computed(() => this.fissa() && this.hostHeight() <= this.viewportHeight() * MAX_STICKY_VIEWPORT_SHARE);

    // ── Overflow «Altro» (desktop): quante voci entrano in riga lo misura `injectNavOverflow` (nav-overflow.ts).
    private readonly containerFluidEl = viewChild<ElementRef<HTMLElement>>('containerFluidEl');
    private readonly brandEl = viewChild<ElementRef<HTMLElement>>('brandEl');
    private readonly navListEl = viewChild<ElementRef<HTMLElement>>('navListEl');
    private readonly navItemEls = viewChildren<ElementRef<HTMLElement>>('navItemEl');
    private readonly userNavWrapperEl = viewChild<ElementRef<HTMLElement>>('userNavWrapperEl');
    private readonly langWrapEl = viewChild<ElementRef<HTMLElement>>('langWrapEl');
    /** Esiste solo quando overflowMenuItems() non è vuoto (vedi template): la misura ne legge la larghezza vera. */
    private readonly altroToggleEl = viewChild<ElementRef<HTMLElement>>('altroToggleEl');
    /** Quante voci di primo livello entrano in riga; le altre finiscono in «Altro». */
    readonly visibleCount = injectNavOverflow(computed(() => this.menuItems().length), {
        container: this.containerFluidEl,
        list: this.navListEl,
        items: this.navItemEls,
        altro: this.altroToggleEl,
        others: [this.brandEl, this.userNavWrapperEl, this.langWrapEl],
    }, () => {
        this.translate.currentLang();
        this.sessionState.isLoggedIn();
    });
    readonly overflowMenuItems = computed(() => this.menuItems().slice(this.visibleCount()));
    /** Gruppo sintetico passato a <app-nav-dropdown>: stessa struttura di un gruppo dichiarato
     *  in site.ts (addGroup), così il rendering (incluso l'annidamento di eventuali sotto-gruppi
     *  finiti in overflow) è quello già esistente, nessuna duplicazione di template. */
    readonly altroGroup = computed<NavLink & { children: NavLink[] }>(() => ({
        label: 'altroNav',
        path: '',
        isExternal: false,
        children: this.overflowMenuItems(),
    }));
    /** Il menu utente del progetto (`shell.menuUtente`), caricato nel browser dopo il primo disegno: la sessione sta lì,
     *  e il server non disegna niente al suo posto (nessuna differenza da idratare). */
    protected readonly userNav = signal<Type<unknown> | null>(null);

    constructor() {
        const loadUserNav = ContestoSito.config.menuUtente;
        if (loadUserNav) afterNextRender(() => void loadUserNav().then(type => this.userNav.set(type)));
        if (isDevMode() && this.rawMenuItems().length > MAX_RECOMMENDED_TOP_LEVEL_ITEMS) {
            console.warn(
                `[Navbar] ${this.rawMenuItems().length} voci di primo livello nel menu ` +
                `(max consigliato: ${MAX_RECOMMENDED_TOP_LEVEL_ITEMS}). ` +
                `Quelle che non entrano in riga finiscono nel dropdown "Altro"; su mobile restano ` +
                `tutte nel pannello, ma richiedono scroll. Raggruppa le voci in dropdown per ridurre ` +
                `il numero di item orizzontali.`
            );
        }
        // A ogni navigazione riuscita si chiude tutto (menu mobile, dropdown, sottomenu).
        effect(() => {
            this.router.lastSuccessfulNavigation();
            untracked(() => this.closeNavigation());
        });
        // Chi sta dentro la navbar (menu utente, un componente del progetto) chiede di chiudere senza un output da collegare.
        effect(() => {
            if (this.menuState.closeRequests() === 0) return;
            untracked(() => this.closeNavigation());
        });

        // Chiusura condivisa (dismiss.ts): prima i dropdown (tema e lingua compresi), poi il menu mobile.
        // Escape chiude solo il più interno aperto e ridà il focus al suo trigger; il click fuori
        // dalla navbar chiude i dropdown (il menu mobile copre la pagina: fuori non c'è niente). I dropdown
        // hanno per regione la loro voce: il campanellino che si apre li chiude; il menu mobile ha tutta la navbar.
        injectDismiss({
            open: computed(() => this.openDropdown() !== null),
            close: () => this.closeAllDropdowns(),
            returnFocus: () => this.elRef.nativeElement.querySelector<HTMLElement>('.dropdown.show > .nav-dropdown-toggle'),
            region: () => this.openDropdownRegion(),
        });
        injectDismiss({
            open: this.menuOpen,
            close: () => this.closeNavigation(),
            returnFocus: () => this.togglerEl()?.nativeElement,
            outsideClick: false,
        });

        // Menu mobile aperto = pannello a tutto schermo sopra la pagina: il resto dello shell diventa
        // `inert` (fuori da Tab e screen reader, WCAG 2.4.3) e il focus entra nella prima voce —
        // altrimenti da tastiera si finirebbe sul contenuto nascosto dietro il pannello.
        effect(() => {
            const open = this.menuOpen();
            if (!this.isBrowser) return;
            untracked(() => {
                this.setBackgroundInert(open);
                if (open) {
                    afterNextRender(() => this.menuEl()?.nativeElement
                        .querySelector<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
                        ?.focus(), { injector: this.injector });
                }
            });
        });
        this.destroyRef.onDestroy(() => this.setBackgroundInert(false));

        // Navbar agganciata: la sua altezza reale diventa lo scroll-padding della pagina (--navOffset,
        // _base.scss), così focus da tastiera e ancore non finiscono coperti dalla barra. Sganciata
        // (zoom, finestra bassa) non copre niente, e lo scroll-padding torna a zero.
        // Sempre attiva in browser: `fissa` cambia con il ruolo della rotta, e `stuck()` spegne l'offset da solo.
        if (this.isBrowser) {
            const rootStyle = this.document.documentElement.style;
            effect(() => this.stuck()
                ? rootStyle.setProperty('--navOffset', `${this.hostHeight()}px`)
                : rootStyle.removeProperty('--navOffset'));
            this.destroyRef.onDestroy(() => rootStyle.removeProperty('--navOffset'));
            // Sopra l'apertura: --navSopra è l'altezza che la barra copre in cima alla pagina, per l'apertura che
            // vuole il suo testo sotto la barra (`padding-top: var(--navSopra, 0px)`). E si ascolta lo scorrimento,
            // che fa tornare piena la barra.
            effect(onCleanup => {
                if (!this.sopra()) {
                    rootStyle.removeProperty('--navSopra');
                    return;
                }
                rootStyle.setProperty('--navSopra', `${this.navHeight()}px`);
                const onScroll = (): void => this.scrolled.set(window.scrollY > SOGLIA_VELO_PX);
                onScroll();
                window.addEventListener('scroll', onScroll, { passive: true });
                onCleanup(() => window.removeEventListener('scroll', onScroll));
            });
            this.destroyRef.onDestroy(() => rootStyle.removeProperty('--navSopra'));
            afterNextRender(() => {
                const measure = (): void => this.viewportHeight.set(window.innerHeight);
                measure();
                window.addEventListener('resize', measure, { passive: true });   // lo zoom del browser è un resize
                this.destroyRef.onDestroy(() => window.removeEventListener('resize', measure));
            });
        }
        // Da md in su il pannello mobile non esiste più (voci in riga): se era aperto quando la
        // finestra si allarga, si chiude — altrimenti la pagina resterebbe inert senza un menu visibile.
        afterNextRender(() => {
            const desktop = viewportAtLeastQuery('md');
            const onChange = (e: MediaQueryListEvent): void => { if (e.matches) this.menuOpen.set(false); };
            desktop.addEventListener('change', onChange);
            this.destroyRef.onDestroy(() => desktop.removeEventListener('change', onChange));
        });

        // Sempre osservata (non solo se `fissa`): serve anche a dove parte il pannello mobile
        // aperto, indipendente dal fatto che la navbar sia agganciata o in flusso normale.
        afterNextRender(() => this.observeNavHeight());
    }

    private observeNavHeight(): void {
        const el = this.navEl()?.nativeElement;
        if (!el) return;
        const host = this.elRef.nativeElement;
        // Anche a menu aperto: il pannello mobile è position:fixed, fuori dal flusso di <nav>, e non
        // ne gonfia l'altezza. La riga superiore invece può cambiarla (l'etichetta "Menu" sparisce,
        // una riga che andava a capo rientra) e il pannello deve partire dal suo bordo reale. L'host cambia
        // anche da solo: il margine della barra staccata compare e sparisce passando da md.
        this.destroyRef.onDestroy(observeHeight(el, h => this.navHeight.set(h)));
        this.destroyRef.onDestroy(observeHeight(host, h => this.hostHeight.set(h)));
    }

    toggleMenu(): void {
        this.menuOpen.update(open => !open);
        if (!this.menuOpen()) {
            this.closeAllDropdowns();
        }
    }

    isRouteActive(path: string | null): boolean {
        return path !== null && this.isPathActive(path);
    }

    /** Type-guard riusato nel template per ramificare voce-gruppo (dropdown) / voce-link. */
    readonly isGroup = isNavGroup;

    /** Apre il dropdown `id`, chiudendo quello aperto; lo stesso lo chiude. */
    toggleDropdown(id: Exclude<OpenDropdown, null>): void {
        this.openDropdown.update(cur => cur === id ? null : id);
    }

    /** Il tono scelto vale subito (nessuna navigazione): il menu si chiude e il focus torna al suo bottone. */
    setTono(scelta: string): void {
        this.appearance.setSceltaTono(scelta as SceltaTono);
        this.openDropdown.set(null);
        this.tonoPicker()?.focusToggle();
    }

    onNavigationLinkClick(): void {
        this.closeNavigation();
    }

    /** Cambio lingua = navigazione al path equivalente, coi param sostituiti (`:slug` letterale sarebbe un 404); la lingua la imposta il resolver. */
    setLanguage(lang: string): void {
        const currentType = this.pageMeta.currentPageType();
        const homeType = ContestoSito.config.homePage;
        const template = (currentType != null ? ContestoSito.getPath(currentType, lang) : null)
            ?? (homeType != null ? ContestoSito.getPath(homeType, lang) : null)
            ?? '/';
        const params = mergeRouteParams(this.router.routerState.snapshot);
        const target = applyPathParams(template, params, 'NavbarComponent.setLanguage');
        // La query e il frammento restano (un filtro, un'ancora): cambia la lingua, non quello che si stava guardando.
        const snapshot = this.router.routerState.snapshot.root;
        void this.router.navigate(toRouterCommands(target), { queryParams: snapshot.queryParams, fragment: snapshot.fragment ?? undefined });
        this.closeNavigation();
    }

    /** Nome nativo della lingua dal codice (via Intl), con fallback al codice in MAIUSCOLO. */
    langName(code: string): string {
        return this.localization.nameOf()(code);
    }

    /** La voce del dropdown aperto (tema, lingua, «Altro» o un gruppo del menu): il campanellino che si apre fuori da lì lo chiude. */
    private openDropdownRegion(): HTMLElement | undefined {
        const open = this.openDropdown();
        if (open === 'tono') return this.tonoWrapEl()?.nativeElement;
        if (open === 'lang') return this.langWrapEl()?.nativeElement;
        if (open === 'altro') return this.altroToggleEl()?.nativeElement;
        return open === null ? undefined : this.navItemEls()[open]?.nativeElement;
    }

    private closeNavigation(): void {
        this.menuOpen.set(false);
        this.closeAllDropdowns();
    }

    private closeAllDropdowns(): void {
        this.openDropdown.set(null);
        this.menuState.requestCollapse();
    }

    /** `inert` sui fratelli dello shell (header escluso): contenuto, footer, FAB, banner. */
    private setBackgroundInert(inert: boolean): void {
        if (!inert) {
            this.inertSiblings.forEach(el => el.removeAttribute('inert'));
            this.inertSiblings = [];
            return;
        }
        const host = this.elRef.nativeElement;
        const root = host.closest('app-root') ?? host.ownerDocument.body;
        this.inertSiblings = Array.from(root.children)
            .filter((el): el is HTMLElement => el instanceof HTMLElement && !el.contains(host) && !el.hasAttribute('inert'));
        this.inertSiblings.forEach(el => el.setAttribute('inert', ''));
    }
}
