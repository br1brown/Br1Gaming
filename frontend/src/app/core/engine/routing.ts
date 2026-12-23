import { ActivatedRouteSnapshot, CanActivateFn, Route, Router, RouterStateSnapshot, Routes } from '@angular/router';
import { computed, inject, Signal, untracked, type Type } from '@angular/core';
import { ContestoSito } from '../../site';
import { environment } from '../../../environments/environment';
import { contentLoaderResolver } from './pages/content.resolver';
import { InternalSitePage, isInternalPage, isParentPage, resolvePagePath, RouteChrome, CHROME_DATA_KEY } from './siteBuilder';
import { authGuard, leaveGuard, roleGuard } from './route-guards';
import { languageResolver } from './route-language';
import { TranslateService } from './services/translate.service';
import { ShellNavService } from './services/shell-nav.service';
import { KEEP_OLD_INSTANCE_DATA_KEY } from './route-reuse';

/**
 * Signal che vale `project(router)` dopo ogni navigazione riuscita (`Router.lastSuccessfulNavigation`),
 * `initial` prima della prima. Usato dalla shell di `app.component` e per la pagina corrente in
 * `PageMetaService`. Va chiamata in un injection context (inietta `Router`).
 */
export function onNavigationEnd<T>(project: (router: Router) => T, initial: T): Signal<T> {
    const router = inject(Router);
    // `project` legge lo stato del router, non signal: si ricalcola solo quando cambia la navigazione.
    return computed(() => router.lastSuccessfulNavigation() ? untracked(() => project(router)) : initial);
}

/** La rotta foglia attiva (l'ultima figlia) di uno stato del router o di una sua rotta. */
export function leafRoute(route: ActivatedRouteSnapshot | RouterStateSnapshot): ActivatedRouteSnapshot {
    let leaf = route instanceof RouterStateSnapshot ? route.root : route;
    while (leaf.firstChild) leaf = leaf.firstChild;
    return leaf;
}

/** Merge dei param di rotta lungo tutta la catena attiva (root → foglia) di uno snapshot del
 *  router: una rotta annidata porta il proprio `:param` solo sul segmento che lo dichiara. Usata
 *  ovunque serva risolvere un `PageType` parametrico verso un link/URL concreto (navbar, meta
 *  hreflang) — vedi `applyPathParams` in siteBuilder.ts. */
export function mergeRouteParams(state: RouterStateSnapshot): Record<string, string> {
    let node = state.root;
    let params: Record<string, string> = { ...node.params };
    while (node.firstChild) {
        node = node.firstChild;
        params = { ...params, ...node.params };
    }
    return params;
}

// Guard in route-guards.ts, lingua in route-language.ts: qui solo l'albero delle route.

/** Route finali di provideRouter(): un nodo per ogni lingua di `environment.availableLanguages`; con una lingua sola, nessun prefisso. */
export const routes: Routes = [
    // Prima le lingue col prefisso, poi le rotte d'errore, per ultima la lingua di default: il suo nodo non ha segmento e la
    // sua `**` prenderebbe tutto ciò che sta dopo.
    ...environment.availableLanguages.filter(lang => lang !== environment.defaultLang).map(languageNode),
    ...buildErrorRoutes(),
    languageNode(environment.defaultLang),
];

/** Il nodo di una lingua: prefissare un sottoalbero, nel router, vuol dire annidarlo; il resolver del padre finisce prima
 *  di quelli delle pagine. La `**` dentro il nodo fa del 404 una pagina di quella lingua. */
function languageNode(lang: string): Route {
    return {
        path: lang === environment.defaultLang ? '' : lang,
        resolve: { languageSync: languageResolver },
        data: { lang },
        children: [...buildRoutes(ContestoSito.pages, lang), notFoundRoute({ path: '**' })],
    };
}

/** Cammina l'albero pagine di site.ts e produce le Route Angular corrispondenti, per UNA lingua. Esportata per `route-invariants.ts`. */
export function buildRoutes(pages: InternalSitePage[], lang: string): Routes {
    return pages
        .filter(page => page.enabled) // pagine disabilitate (enabled: false): fuori ovunque, anche dalle route.
        .map(page => toAngularRoute(page, lang));
}

/** Converte UN nodo della DSL (pagina Parent o Leaf) in UNA Route Angular, per la lingua data. */
function toAngularRoute(page: InternalSitePage, lang: string): Route {
    // Solo decisioni di accesso: la lingua la imposta il resolver del padre, dopo i guard.
    const canActivate: CanActivateFn[] = [];
    // authGuard solo se la pagina lo richiede esplicitamente in site.ts (requiresAuth: true).
    if (page.requiresAuth) canActivate.push(authGuard);
    // requiresRole (implica requiresAuth): dopo authGuard, così il ruolo si controlla solo su un utente loggato.
    if (page.requiresRole !== undefined) canActivate.push(roleGuard);

    const route: Route = {
        // Segmento dichiarato in site.ts, risolto sulla lingua corrente — letterale o per-lingua
        // (vedi resolvePagePath in siteBuilder.ts). STESSA risoluzione di processPages() lì: le
        // due devono produrre lo stesso path per la stessa pagina+lingua, o i link interni
        // smetterebbero di corrispondere alla rotta Angular vera qui.
        path: resolvePagePath(page.path, lang, environment.defaultLang),
        canActivate,
        data: {
            ...page.data,       // data liberi del figlio (site.ts) — diventano @Input() via withComponentInputBinding.
            pageType: page.pageType, // identità stabile della pagina — letto da guard/resolver/PageBaseComponent.
            requiresAuth: page.requiresAuth ?? false, // letto da SessionExpiryNoticeService lungo la catena attiva.
            requiresRole: page.requiresRole, // letto da roleGuard.
            lang,                // lingua della rotta: letta da authGuard e dall'input `lang` di PageBaseComponent.
            ...(isParentPage(page) ? {} : {
                // pageFade: già risolto dal builder col ruolo (le transizioni del design system, che il ruolo può solo spegnere).
                pageFade: page.pageFade,
                // Letto da EngineRouteReuseStrategy (route-reuse.ts).
                [KEEP_OLD_INSTANCE_DATA_KEY]: page.keepOldInstance ?? false,
                // CHROME_DATA_KEY: i flag di layout (showNav/showFooter/fitViewport...) letti SOLO dalla
                // shell (app.component, fuori dal <router-outlet>) via snapshot — mai spacchettati qui.
                [CHROME_DATA_KEY]: page.chrome,
            }),
        }
    };

    if (isParentPage(page)) {
        // Pagina-contenitore (menu annidato, es. /policy/*): nessun componente proprio, solo figli. In coda il 404 del suo
        // indirizzo esatto: senza, il router accetta /policy con zero figli e disegna una pagina vuota. Una figlia con `path: ''`
        // viene prima e vince. Mai un `**` qui: sotto un contenitore con `path: ''` (la home col suo editor) prenderebbe ogni
        // altra pagina del sito. Un contenitore così non ha un indirizzo suo, quindi nessun 404.
        const children = buildRoutes(page.children.filter(isInternalPage), lang);
        route.children = route.path ? [...children, notFoundRoute({ path: '', pathMatch: 'full' })] : children;
    } else {
        // Pagina foglia (LeafPage): carica il componente lazy dichiarato in site.ts.
        route.loadComponent = page.component;
        // Modifiche non salvate (LeaveGuardService): consultato da qualunque navigazione che lascia
        // la pagina — link navbar compresi, che un guard di Dominio non potrebbe intercettare.
        route.canDeactivate = [leaveGuard];
        // La lingua della rotta, fissata qui: ogni nodo lingua ha il suo albero di rotte.
        route.resolve = { contentByResolve: contentLoaderResolver(page.pageType, lang) };
    }

    return route;
}

/** Header e footer pronti nella lingua corrente, senza cambiarla: per le rotte d'errore, che non hanno una lingua propria. */
function currentLanguageShellResolver(): Promise<void> {
    return inject(ShellNavService).ready(inject(TranslateService).currentLang());
}

/** `error/…`: rotte uniche, senza prefisso, nella lingua corrente (il 404 sta invece nel nodo di ogni lingua). */
function buildErrorRoutes(): Routes {
    const routes: Routes = [];
    const authPage = ContestoSito.config.loginPage;
    // Redirect calcolato a ogni uso e non a module-load: porta al login nella lingua in cui si sta navigando
    // (su un caricamento diretto vale il default: raro, e la pagina è noindex).
    if (authPage != null && ContestoSito.getPath(authPage) != null) {
        routes.push({
            path: 'error/401',
            redirectTo: () => ContestoSito.getPath(authPage, inject(TranslateService).currentLang())!,
            pathMatch: 'full'
        });
    }

    routes.push(
        {
            // :errorCode letto da ErrorPageComponent via route param → @Input(). Niente `title` nativa
            // qui: come ogni altra pagina del sito, ErrorPageComponent imposta document.title da sé
            // (tradotto) — una `title` statica finirebbe su schermo verbatim, mai tradotta.
            path: 'error/:errorCode',
            loadComponent: loadErrorPage,
            // Una sola rotta per tutte le lingue, senza prefisso: tiene la lingua in cui si stava navigando (una 404 su
            // /en/… resta in inglese; su un caricamento diretto è quella di default). Aspetta solo il guscio in quella lingua.
            resolve: { shellReady: currentLanguageShellResolver },
            // Rotta di errore: resta nell'Engine (non passa dalla DSL delle pagine), ma la sua chrome
            // è comunque il ruolo 'error' risolto dal design system attivo — non un valore hardcoded
            // qui (vedi ERROR_CHROME_DEFAULT/ruoloPagina.error in design-system-presets.ts).
            data: errorRouteData()
        },
        {
            path: 'error',
            redirectTo: 'error/500', // /error senza codice = 500 di default.
            pathMatch: 'full'
        },
    );

    return routes;
}

/** `data` delle rotte d'errore (`error/:errorCode` e il 404 di ogni lingua): il ruolo 'error' già risolto (`errorChrome`), con
 *  `pageFade` a parte come per ogni altra pagina. */
function errorRouteData(): Route['data'] {
    const { pageFade, ...chrome } = ContestoSito.config.errorChrome;
    return { pageFade, [CHROME_DATA_KEY]: chrome satisfies RouteChrome };
}

/** La pagina d'errore: quella del progetto (`errore.pagina` in site.ts) o quella di serie dell'Engine. */
function loadErrorPage(): Promise<Type<unknown>> {
    const custom = ContestoSito.config.errore.pagina;
    return custom ? custom() : import('./components/error-page/error-page.component').then(m => m.ErrorPageComponent);
}

/** Il 404, ultimo figlio del suo nodo: la lingua la eredita dal padre. `match` dice cosa prende: tutto ciò che resta (`**`, uno
 *  per lingua) o il solo indirizzo esatto di un contenitore (`''` con `pathMatch: 'full'`). */
export function notFoundRoute(match: Pick<Route, 'path' | 'pathMatch'>): Route {
    return {
        ...match,
        // Il componente e non un redirect: su una rotta solo-client il server riscrive un 3xx in 404 (SEO), e il browser,
        // vedendo 404, ignorerebbe il Location lasciando la pagina bianca.
        loadComponent: loadErrorPage,
        data: errorRouteData(),
    };
}
