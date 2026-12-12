import { afterNextRender, Component, type Type, computed, DestroyRef, effect, ElementRef, inject, Injector, input, isDevMode, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { mergeRouteParams } from '../../routing';
import { toKebabCaseLabel } from '../../design-system-presets';
import { isDesktopViewport, viewportAtLeastQuery } from '../../utils/breakpoints';
import { TranslateService } from '../../services/translate.service';
import { LocalizationService } from '../../services/localization.service';
import { PageMetaService } from '../../services/page-meta.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NavLinkComponent } from '../nav-link/nav-link.component';
import { NavDropdownComponent } from '../nav-dropdown/nav-dropdown.component';
import { ContestoSito } from '../../../../site';
import { applyPathParams } from '../../siteBuilder';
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

@Component({
    selector: 'app-navbar',
    imports: [TranslatePipe, AssetDirective, NavLinkComponent, NavDropdownComponent, RouterLink, NotificationBellComponent, NgTemplateOutlet, NgComponentOutlet],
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
    private readonly elRef = inject(ElementRef);
    private readonly destroyRef = inject(DestroyRef);
    private readonly injector = inject(Injector);
    private readonly sessionState = inject(SessionStateService);
    private readonly shellNav = inject(ShellNavService);
    private readonly menuState = inject(NavMenuState);
    private readonly isBrowser = injectIsBrowser();
    /** Chiave `track` per il template — vedi doc su `navLinkKey` in shell-nav.ts. */
    protected readonly navLinkKey = navLinkKey;

    readonly appName = ContestoSito.config.appName;
    // Path della home da `slot.home`, nella lingua corrente; `null` se non valorizzato →
    // il brand non è un link. Reattivo: il link resta coerente con la lingua dopo uno switch.
    readonly homePath = computed<string | null>(() => ContestoSito.config.homePage != null
        ? ContestoSito.getPath(ContestoSito.config.homePage, this.translate.currentLang())
        : null);
    /** Menu senza filtro auth, per le decisioni strutturali che devono restare stabili a prescindere
     *  dal login (overflow "Altro", warning, `altroDropdownIndex`) — il render usa `menuItems`. */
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
     *  il ruolo della rotta può accenderla o spegnerla. QUALE icona resta un'altra fonte (sotto). */
    readonly showBrandIcon = input<boolean>(true);
    /** Valore per `[appAsset]`, o `null` se `showBrandIcon()` è spento: chiave mapping.json o GUID
     *  blob (`ShellNavResolver.brandIcon`, assente → `favIcon`). */
    readonly brandIconAsset = computed<string | null>(() => this.showBrandIcon() ? this.shellNav.brandIcon() : null);

    /** Asset dell'icona di brand che non si è caricato (404): legato all'id, così un'icona nuova riprova. */
    private readonly brandIconFailed = signal<string | null>(null);
    /** Classe di altezza dell'icona (`navbar.marchio.dimensioneIcona`, solo del design system: nessun ruolo la cambia). */
    readonly brandIconClass = ContestoSito.config.aspetto.navbar.marchio.dimensioneIcona === 'grande'
        ? 'navbar-brand-icon navbar-brand-icon--grande' : 'navbar-brand-icon';
    /** Font del nome del sito (`navbar.marchio.font`, una chiave di `font.aggiuntivi`): la sua classe `.font-<chiave>`. */
    readonly brandNameClass = ContestoSito.config.aspetto.navbar.marchio.font
        ? `font-${toKebabCaseLabel(ContestoSito.config.aspetto.navbar.marchio.font)}` : '';
    /** Nome del sito visibile accanto all'icona. `nome: false` lo nasconde, ma solo finché l'icona c'è
     *  davvero: assente o rotta, il nome torna visibile (fallback). Nascosto resta nel DOM, `visually-hidden`,
     *  così il link di casa mantiene il nome accessibile. */
    readonly brandNameVisible = computed(() => this.nome() || !this.brandIconShown());
    /** Icona da disegnare: quella risolta, tolta dal DOM se non si è caricata (niente segnaposto rotto né spazio vuoto). */
    readonly brandIconShown = computed<string | null>(() => {
        const icon = this.brandIconAsset();
        return icon && this.brandIconFailed() !== icon ? icon : null;
    });
    /** Il brand esiste solo con icona o nome accesi: spenti entrambi (design system o ruolo) sparisce l'oggetto intero. */
    readonly brandVisible = computed(() => this.showBrandIcon() || this.nome());
    onBrandIconError(): void {
        const icon = this.brandIconAsset();
        if (icon) this.brandIconFailed.set(icon);
    }
    /** Mostra il campanellino delle notifiche realtime (shell.showNotifications, default false). */
    readonly showNotifications = ContestoSito.config.showNotifications;
    // Set di lingue dalla config (coerente coi cataloghi i18n presenti → setLanguage funziona
    // sempre); il NOME mostrato è quello nativo derivato via Intl (LocalizationService).
    readonly languages = this.translate.availableLangs;
    private readonly appearance = inject(AppearanceService);
    /** Selettore del tema (`tono.sito: 'scelta'` del design system). */
    readonly tonoScelta = this.appearance.sceltaTonoDisponibile;
    protected readonly sceltaTono = this.appearance.sceltaTono;
    protected readonly tonoOpzioni = TONO_OPZIONI;
    /** La voce della scelta corrente: la sua icona sul bottone, il suo nome nel nome accessibile. */
    protected readonly tonoCorrente = computed(() => TONO_OPZIONI.find(o => o.value === this.sceltaTono()) ?? TONO_OPZIONI[2]);
    /** C'è almeno un selettore (tema o lingua) sulla destra della riga. */
    get hasPickers(): boolean {
        return this.tonoScelta || this.languages().length > 1;
    }
    /** True se il sito ha un'area auth in navbar (`loginPage` configurata): governa il toggler mobile
     *  quando non ci sono altre voci di menu. Indipendente da `showLoginInHeader` (nasconde solo il link). */
    readonly hasAuthPage = ContestoSito.config.loginPage != null;
    readonly menuOpen = signal(false);
    protected readonly openDropdownIndex = signal(-1);
    protected readonly langOpen = signal(false);
    protected readonly tonoOpen = signal(false);
    private readonly tonoWrapEl = viewChild<ElementRef<HTMLElement>>('tonoWrapEl');
    private readonly tonoToggleEl = viewChild<ElementRef<HTMLElement>>('tonoToggleEl');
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

    // ── Overflow "Altro" (desktop) ── Bootstrap forza flex-wrap:nowrap su .navbar-expand-md: le voci
    // in eccesso uscirebbero dalla viewport senza scroll, da qui il calcolo in TS di quante entrano.
    private readonly containerFluidEl = viewChild<ElementRef<HTMLElement>>('containerFluidEl');
    private readonly brandEl = viewChild<ElementRef<HTMLElement>>('brandEl');
    /** ResizeObserver dell'overflow «Altro», creato dopo il primo render (solo browser); cosa osserva lo decide un effect. */
    private readonly overflowObserver = signal<ResizeObserver | null>(null);
    private readonly navListEl = viewChild<ElementRef<HTMLElement>>('navListEl');
    private readonly navItemEls = viewChildren<ElementRef<HTMLElement>>('navItemEl');
    private readonly userNavWrapperEl = viewChild<ElementRef<HTMLElement>>('userNavWrapperEl');
    private readonly langWrapEl = viewChild<ElementRef<HTMLElement>>('langWrapEl');
    /** Esiste solo quando overflowMenuItems() non è vuoto (vedi template): usato per misurare
     *  la larghezza vera del toggle "Altro" una volta che esiste, invece della sola stima
     *  fissa iniziale (vedi ALTRO_WIDTH_ESTIMATE_FALLBACK in recomputeOverflow). */
    private readonly altroToggleEl = viewChild<ElementRef<HTMLElement>>('altroToggleEl');
    /** Quante voci di primo livello entrano in riga; le altre finiscono in "Altro".
     *  Parte da "tutte visibili" (coerente col comportamento pre-misura, prima dell'idratazione)
     *  e viene corretta da recomputeOverflow() appena il layout reale è misurabile. */
    readonly visibleCount = signal(this.menuItems().length);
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
    /** Indice sentinella per isNavDropdownOpen/onNavDropdownToggle: basato su rawMenuItems.length,
     *  così non collide mai con un indice reale del menu filtrato né con -1. */
    readonly altroDropdownIndex = this.rawMenuItems().length;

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
            open: computed(() => this.openDropdownIndex() !== -1 || this.langOpen() || this.tonoOpen()),
            close: () => this.closeAllDropdowns(),
            returnFocus: () => this.elRef.nativeElement.querySelector('.dropdown.show > .nav-dropdown-toggle') as HTMLElement | null,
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
            const rootStyle = document.documentElement.style;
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

        // Overflow "Altro" SEMPRE attivo, indipendente dal numero di voci: il conteggio non
        // garantisce nulla sulla larghezza reale (un'etichetta lunga può non entrare anche con
        // poche voci). MAX_RECOMMENDED_TOP_LEVEL_ITEMS resta solo un avviso, non una condizione di layout.
        afterNextRender(() => {
            const observer = new ResizeObserver(() => this.recomputeOverflow());
            this.overflowObserver.set(observer);
            this.destroyRef.onDestroy(() => observer.disconnect());
        });
        // Un font custom può ancora scaricarsi alla prima misura (larghezze del font di fallback):
        // document.fonts.ready corregge il calcolo dopo il download.
        if (this.isBrowser && typeof document !== 'undefined' && document.fonts) {
            void document.fonts.ready.then(() => this.recomputeOverflow());
        }
        // Le voci in overflow sono position:absolute: il loro cambio di larghezza non fa scattare da
        // solo il ResizeObserver, da qui il ricalcolo esplicito (`menuItems()` tracciato perché un
        // resolver async può leggere transitoriamente vuoto dopo l'idratazione).
        effect(() => {
            this.translate.currentLang();
            this.sessionState.isLoggedIn();
            this.menuItems();
            afterNextRender(() => this.recomputeOverflow(), { injector: this.injector });
        });
        // Gli elementi della riga possono nascere, sparire o cambiare dopo il primo render: la lista delle
        // voci arriva con un menu risolto in ritardo, il marchio cambia con il ruolo della rotta (`<span>` sulla
        // home, `<a>` altrove), l'area login appare col login. L'osservatore segue gli elementi attuali, e a
        // ogni cambio si rimisura subito.
        effect(onCleanup => {
            const observer = this.overflowObserver();
            if (!observer) return;
            const els = [this.containerFluidEl(), this.navListEl(), this.brandEl(), this.userNavWrapperEl(), this.langWrapEl()]
                .map(ref => ref?.nativeElement)
                .filter((el): el is HTMLElement => !!el);
            for (const el of els) observer.observe(el);
            afterNextRender(() => this.recomputeOverflow(), { injector: this.injector });
            onCleanup(() => els.forEach(el => observer.unobserve(el)));
        });
    }

    private observeNavHeight(): void {
        const el = this.navEl()?.nativeElement;
        if (!el) return;
        const host = this.elRef.nativeElement as HTMLElement;
        // Anche a menu aperto: il pannello mobile è position:fixed, fuori dal flusso di <nav>, e non
        // ne gonfia l'altezza. La riga superiore invece può cambiarla (l'etichetta "Menu" sparisce,
        // una riga che andava a capo rientra) e il pannello deve partire dal suo bordo reale. L'host cambia
        // anche da solo: il margine della barra staccata compare e sparisce passando da md.
        this.destroyRef.onDestroy(observeHeight(el, h => this.navHeight.set(h)));
        this.destroyRef.onDestroy(observeHeight(host, h => this.hostHeight.set(h)));
    }

    /** Ricalcola quante voci di primo livello entrano in riga, dalla larghezza reale disponibile.
     *  Sotto md il pannello collassabile impila già tutto verticalmente: nessun overflow da gestire,
     *  si mostra sempre l'insieme completo. */
    private recomputeOverflow(): void {
        const currentItems = this.menuItems();
        // isDesktopViewport() è solo-browser per contratto (breakpoints.ts) — guardia necessaria
        // perché l'effect() che chiama questo metodo (sotto) gira anche in SSR.
        if (!this.isBrowser || !isDesktopViewport()) {
            this.visibleCount.set(currentItems.length);
            return;
        }

        const container = this.containerFluidEl()?.nativeElement;
        const items = this.navItemEls();
        if (!container || items.length !== currentItems.length) return;

        const brand = this.brandEl()?.nativeElement;
        const userNav = this.userNavWrapperEl()?.nativeElement;
        const langWrap = this.langWrapEl()?.nativeElement;
        // Letto dal CSS (.navbar-collapse { gap: var(--space-3) }), non duplicato qui: se il token
        // cambia, il calcolo resta allineato. 16px solo se non misurabile.
        const collapse = this.navListEl()?.nativeElement.parentElement;
        const GAP = (collapse && parseFloat(getComputedStyle(collapse).columnGap)) || 16;
        // clientWidth comprende il padding: con la linea del contenuto (.shell-line) è il rientro
        // dal bordo, fino a centinaia di px su uno schermo largo, e non è spazio per le voci.
        const style = getComputedStyle(container);
        const available = container.clientWidth
            - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
            - (brand?.offsetWidth ?? 0)
            - (userNav?.offsetWidth ?? 0)
            - (langWrap?.offsetWidth ?? 0)
            - GAP * 3; // brand↔collapse, ul↔user-nav, user-nav↔lingua

        const widths = items.map(ref => ref.nativeElement.offsetWidth);
        const fitCount = (budget: number): number => {
            let used = 0;
            let count = 0;
            for (const w of widths) {
                const next = used + (count > 0 ? GAP : 0) + w;
                if (next > budget) break;
                used = next;
                count++;
            }
            return count;
        };

        let count = fitCount(available);
        if (count < widths.length) {
            // Non entrano tutte: si riserva anche lo spazio del toggle "Altro" e si ricalcola. Se
            // "Altro" esiste già se ne misura la larghezza vera; altrimenti una stima generosa —
            // nel peggiore dei casi una voce in più nel dropdown al primo giro, mai contenuto tagliato.
            const ALTRO_WIDTH_ESTIMATE_FALLBACK = 96;
            const altroWidth = this.altroToggleEl()?.nativeElement.offsetWidth || ALTRO_WIDTH_ESTIMATE_FALLBACK;
            count = fitCount(available - GAP - altroWidth);
        }
        if (count !== this.visibleCount()) {
            this.visibleCount.set(count);
        }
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

    isNavDropdownOpen(i: number): boolean {
        return this.openDropdownIndex() === i;
    }

    onNavDropdownToggle(i: number): void {
        this.langOpen.set(false);
        this.tonoOpen.set(false);
        this.openDropdownIndex.update(cur => cur === i ? -1 : i);
    }

    toggleLang(): void {
        this.openDropdownIndex.set(-1);
        this.tonoOpen.set(false);
        this.langOpen.update(v => !v);
    }

    toggleTono(): void {
        this.openDropdownIndex.set(-1);
        this.langOpen.set(false);
        this.tonoOpen.update(v => !v);
    }

    /** Il tono scelto vale subito (nessuna navigazione): il menu si chiude e il focus torna al suo bottone. */
    setTono(scelta: SceltaTono): void {
        this.appearance.setSceltaTono(scelta);
        this.tonoOpen.set(false);
        this.tonoToggleEl()?.nativeElement.focus();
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
        void this.router.navigate([target]);
        this.closeNavigation();
    }

    /** Nome nativo della lingua dal codice (via Intl), con fallback al codice in MAIUSCOLO. */
    langName(code: string): string {
        return this.localization.nameOf()(code);
    }

    /** La voce del dropdown aperto (tema, lingua, «Altro» o un gruppo del menu): il campanellino che si apre fuori da lì lo chiude. */
    private openDropdownRegion(): HTMLElement | undefined {
        if (this.tonoOpen()) return this.tonoWrapEl()?.nativeElement;
        if (this.langOpen()) return this.langWrapEl()?.nativeElement;
        const i = this.openDropdownIndex();
        if (i === this.altroDropdownIndex) return this.altroToggleEl()?.nativeElement;
        return i >= 0 ? this.navItemEls()[i]?.nativeElement : undefined;
    }

    private closeNavigation(): void {
        this.menuOpen.set(false);
        this.closeAllDropdowns();
    }

    private closeAllDropdowns(): void {
        this.openDropdownIndex.set(-1);
        this.langOpen.set(false);
        this.tonoOpen.set(false);
        this.menuState.requestCollapse();
    }

    /** `inert` sui fratelli dello shell (header escluso): contenuto, footer, FAB, banner. */
    private setBackgroundInert(inert: boolean): void {
        if (!inert) {
            this.inertSiblings.forEach(el => el.removeAttribute('inert'));
            this.inertSiblings = [];
            return;
        }
        const host = this.elRef.nativeElement as HTMLElement;
        const root = host.closest('app-root') ?? host.ownerDocument.body;
        this.inertSiblings = Array.from(root.children)
            .filter((el): el is HTMLElement => el instanceof HTMLElement && !el.contains(host) && !el.hasAttribute('inert'));
        this.inertSiblings.forEach(el => el.setAttribute('inert', ''));
    }
}
