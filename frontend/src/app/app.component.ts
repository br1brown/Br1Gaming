import { Component, computed, effect, inject, makeStateKey, PendingTasks, signal, TransferState, type Type } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

import { ContestoSito } from './site';
import { RouteChrome, CHROME_DATA_KEY, chromeShowsSmoke } from './core/engine/siteBuilder';
import { CONTENT_WIDTH_CLASSES, CONTENT_WIDTH_OFFSET_LG, CONTENT_WIDTH_SHELL_MAX } from './core/engine/design-system-presets';
import { onNavigationEnd } from './core/engine/routing';
import { AppearanceService } from './core/engine/services/appearance.service';
import { FooterComponent } from './core/engine/components/footer/footer.component';
import { NavbarComponent } from './core/engine/components/navbar/navbar.component';
import { SmokeEffectComponent } from './core/engine/components/smoke-effect/smoke-effect.component';
import { BackToTopComponent } from './core/engine/components/back-to-top/back-to-top.component';
import { MotionPauseComponent } from './core/engine/components/motion-pause/motion-pause.component';
import { CookieBannerComponent } from './core/engine/components/cookie-banner/cookie-banner.component';
import { OfflineBannerComponent } from './core/engine/components/offline-banner/offline-banner.component';
import { NavProgressComponent } from './core/engine/components/nav-progress/nav-progress.component';
import { BreadcrumbComponent } from './core/engine/components/breadcrumb/breadcrumb.component';
import { PageMetaService } from './core/engine/services/page-meta.service';
import { VersionCheckService } from './core/engine/services/version-check.service';
import { WebVitalsService } from './core/engine/services/web-vitals.service';
import { TranslatePipe } from './core/engine/pipes/translate.pipe';
import type { BaseAperturaComponent } from './core/engine/components/base/base-apertura.component';
import { injectIsBrowser } from './core/engine/utils/platform';

/** Chiave TransferState della chrome risolta: l'SSR la serializza, il client la rilegge come valore iniziale del signal, così il primo render combacia con l'HTML SSR senza flash navbar/pannello. */
const ROUTE_CHROME_STATE_KEY = makeStateKey<RouteChrome>(CHROME_DATA_KEY);

const aspetto = ContestoSito.config.aspetto;

/** Shell principale dell'app: non decide quali pagine esistono, consuma le route già trasformate e reagisce alla chrome della pagina attiva (decisa dal design system e dal ruolo della pagina, vedi `RouteChrome`). */
@Component({
    selector: 'app-root',
    imports: [RouterOutlet, NgComponentOutlet, NavbarComponent, FooterComponent, SmokeEffectComponent, MotionPauseComponent, BackToTopComponent, CookieBannerComponent, OfflineBannerComponent, NavProgressComponent, BreadcrumbComponent, TranslatePipe],
    templateUrl: './app.component.html',
    // L'altezza minima a tutto schermo è gestita nativamente su `app-root` in base.scss con
    // `min-height: 100dvh` (altezza dinamica reale su mobile, evita i problemi del 100vh fisso).
    host: {
        class: 'd-flex flex-column',
        '[attr.style]': 'shellStyle()',
    }
})
export class AppComponent {
    private readonly isBrowser = injectIsBrowser();
    private readonly transferState = inject(TransferState);
    readonly theme = inject(AppearanceService);
    readonly pageMeta = inject(PageMetaService);

    readonly smoke = aspetto.smoke;

    /** Classi Bootstrap della colonna del breadcrumb e del pannello: `larghezza` del ruolo della rotta, o
     *  quella del design system (default `'ampio'`). Senza pannello la pagina usa tutta la riga (`col-12`). */
    readonly contentWidthClass = computed(() => CONTENT_WIDTH_CLASSES[this.routeChrome().larghezza ?? aspetto.impaginazione.larghezza]);

    /** Chrome risolta della rotta attiva. `initialValue` = chrome serializzata dall'SSR: il primo render client usa gli stessi flag dell'HTML SSR, niente sfarfallio prima del primo NavigationEnd. */
    private readonly routeChrome = onNavigationEnd(
        router => (PageMetaService.getLeaf(router.routerState.snapshot).data[CHROME_DATA_KEY] ?? {}) as RouteChrome,
        this.transferState.get(ROUTE_CHROME_STATE_KEY, {} as RouteChrome)
    );

    // Ogni parte della chrome: accesa solo se il design system risolto la tiene accesa, e il ruolo
    // della pagina attiva può solo spegnerla (`false`); ruolo che non la nomina → segue il design system.
    readonly showPanel = computed(() => aspetto.pannello && (this.routeChrome().showPanel ?? true));

    // Vista full-bleed del ruolo della pagina attiva (SpecRuoloPagina.fitViewport, deciso dal design
    // system attivo): lo shell rende il <main> senza container/padding e senza pannello, e
    // .fit-viewport (base.scss) fa riempire l'altezza al contenuto. Quando attivo prevale su
    // showPanel.
    readonly fitViewport = computed(() => this.routeChrome().fitViewport ?? false);

    readonly showNavbar = computed(() => aspetto.navbar.show && (this.routeChrome().showNav ?? true));

    readonly showFooter = computed(() => aspetto.footer.show && (this.routeChrome().showFooter ?? true));

    // Passato a NavbarComponent — `marchio.icona` è il default, il ruolo lo cambia in entrambe le direzioni; QUALE icona resta ShellNavService.brandIcon (dato, non chrome),
    // risolto da NavbarComponent stessa.
    readonly showBrandIcon = computed(() => this.routeChrome().showBrandIcon ?? aspetto.navbar.marchio.icona);

    // Default del design system che il ruolo cambia liberamente (non interruttori): `??` sul valore del
    // design system. Passati alla navbar come input.
    readonly navbarFissa = computed(() => this.routeChrome().navbarFissa ?? aspetto.navbar.fissa);
    readonly marchioNome = computed(() => this.routeChrome().marchioNome ?? aspetto.navbar.marchio.nome);
    private readonly router = inject(Router);
    /** Il componente dell'apertura (`shell.apertura`), caricato in differita; `null` finché non arriva o se il sito non la dichiara.
     *  Il caricamento è un'attività in sospeso: il server aspetta lui prima di rendere, e l'HTML la contiene già. */
    readonly aperturaComponent = signal<Type<BaseAperturaComponent> | null>(null);
    /** Apertura su questa rotta: dichiarata dalla shell, accesa dal ruolo (mai con `fitViewport`, già escluso nel builder).
     *  Solo a navigazione conclusa: l'apertura legge pagina e contenuto dal router, e nel browser il primo disegno può
     *  arrivare prima; il blocco reso dal server aspetta lì e si idrata quando compare, come la pagina nel router-outlet. */
    readonly showApertura = computed(() => (this.routeChrome().showApertura ?? false) && this.router.lastSuccessfulNavigation() != null);
    /** Navbar sopra l'apertura: dal ruolo (`navbarSopra`, già spento senza apertura). Il velo si accende solo se
     *  nell'apertura c'è qualcosa sotto la barra (`.sotto-navbar`, regola CSS in `_layout.scss`). */
    readonly navbarSopra = computed(() => this.routeChrome().navbarSopra ?? false);

    // Geometria della shell per ruolo: variabili CSS sull'host `app-root`, che navbar, contenuto e footer
    // ereditano insieme (leggono tutti le stesse `--larghezzaShell`/`--larghezzaColonne`). `null` = il ruolo
    // non sceglie: resta il valore di `:root` generato dal design system.
    protected readonly shellLarghezza = computed(() => this.routeChrome().larghezza ?? null);
    /** Attributo `style` dell'host come stringa, non `[style.--x]`: il DOM del server abbassa in minuscolo i nomi
     *  delle custom property, che invece distinguono le maiuscole (`--larghezzashell` non è `--larghezzaShell`),
     *  e l'HTML del server ignorerebbe l'override fino all'idratazione. `null` = nessun override. */
    protected readonly shellStyle = computed(() => {
        const l = this.shellLarghezza();
        const vars: string[] = [];
        if (l) vars.push(`--larghezzaShell: ${CONTENT_WIDTH_SHELL_MAX[l]}`, `--larghezzaColonne: ${aspetto.pannello ? CONTENT_WIDTH_OFFSET_LG[l] : 0}`);
        return vars.length ? vars.join('; ') : null;
    });

    readonly showBreadcrumb = computed(() => aspetto.breadcrumb.show && (this.routeChrome().showBreadcrumb ?? true));

    // Stesso gate su `smoke.enable`, poi la stessa regola del build (`chromeShowsSmoke`).
    // Nota: prefers-reduced-motion è delegata internamente allo SmokeEffectComponent per non rompere l'idratazione.
    readonly showSmoke = computed(() => this.smoke.enable && chromeShowsSmoke(this.routeChrome(), aspetto.pannello));

    constructor() {
        // SSR: serializza i flag risolti in TransferState così il client li ha già al primo render.
        // L'effect riscrive ad ogni cambio rotta; in SSR l'ultimo valore prima della serializzazione
        // è quello della pagina richiesta. Solo server: nel browser sarebbe inutile.
        if (!this.isBrowser) {
            effect(() => this.transferState.set(ROUTE_CHROME_STATE_KEY, this.routeChrome()));
        }

        const caricaApertura = ContestoSito.config.apertura;
        if (caricaApertura) {
            const tasks = inject(PendingTasks);
            void tasks.run(async () => { this.aperturaComponent.set(await caricaApertura()); });
        }

        inject(VersionCheckService).init();
        inject(WebVitalsService).init();

        // Riapre temporaneamente in stampa i tag <details> chiusi (es. Cookie Policy) 
        // per renderne visibile l'intero contenuto.
        if (this.isBrowser) {
            let reopenedByPrint: HTMLDetailsElement[] = [];
            window.matchMedia('print').addEventListener('change', ({ matches }) => {
                if (matches) {
                    reopenedByPrint = Array.from(document.querySelectorAll('details:not([open])'));
                    reopenedByPrint.forEach(d => { d.open = true; });
                } else {
                    reopenedByPrint.forEach(d => { d.open = false; });
                    reopenedByPrint = [];
                }
            });

            // Focus su #main-content al cambio pagina (A11y): solo se cambia il percorso, non per query o
            // frammento (filtri, schede, ancore), e mai al load iniziale. Senza scroll: lo gestisce il router.
            const router = inject(Router);
            const pathOf = (url: string): string => url.split(/[?#]/, 1)[0];
            let lastPath: string | null = router.navigated ? pathOf(router.url) : null;
            router.events.pipe(
                filter((e): e is NavigationEnd => e instanceof NavigationEnd),
                takeUntilDestroyed()
            ).subscribe(e => {
                const path = pathOf(e.urlAfterRedirects);
                const changed = lastPath !== null && path !== lastPath;
                lastPath = path;
                if (changed) document.getElementById('main-content')?.focus({ preventScroll: true });
            });
        }
    }
}
