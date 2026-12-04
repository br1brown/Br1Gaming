import { inject, Injector } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationCancel, NavigationCancellationCode, NavigationEnd, NavigationError, ResolveFn, Router } from '@angular/router';
import { ShellNavService } from './services/shell-nav.service';
import { TranslateService } from './services/translate.service';

/** Router che hanno già il riallineamento della lingua agganciato (uno per app: in SSR uno per richiesta). */
const alignedRouters = new WeakSet<Router>();

/** Resolver e non guard: gira dopo `authGuard`/`roleGuard`, così una navigazione respinta non cambia lingua.
 *  Sta sul nodo di ogni lingua (`routing.ts`), che finisce prima dei resolver delle pagine: il `contentLoader` la trova già a posto.
 *  A navigazione conclusa (o fallita) la lingua si riallinea comunque alla rotta attiva: vedi `keepLanguageAligned`. */
export const languageResolver: ResolveFn<void> = async (route) => {
    const translate = inject(TranslateService);
    const injector = inject(Injector);
    keepLanguageAligned(inject(Router), translate);
    const lang = route.data['lang'] as string;
    // Confronto con la lingua di arrivo, non con la corrente: un cambio ancora in corso verso un'altra lingua va superato.
    if (lang !== translate.targetLang()) await translate.setLanguage(lang);
    // Atteso qui: la navbar legge il menu alla costruzione, e pagina e guscio devono uscire nella stessa lingua.
    // Dall'Injector preso prima dell'await (dopo, `inject` non ha più contesto).
    await injector.get(ShellNavService).ready(lang);
};

/** A ogni navigazione conclusa, e a ogni navigazione fallita o annullata senza che un'altra subentri, riporta la lingua
 *  a quella della rotta attiva. Copre ciò che il resolver non vede: una navigazione superata da una verso il nodo lingua
 *  già attivo (il cui resolver non riparte) o un `contentLoader` che lancia dopo il cambio. Le rotte senza lingua
 *  (`error/…`) tengono quella in cui si stava navigando. */
function keepLanguageAligned(router: Router, translate: TranslateService): void {
    if (alignedRouters.has(router)) return;
    alignedRouters.add(router);
    router.events.subscribe(e => {
        const settled = e instanceof NavigationEnd
            || e instanceof NavigationError
            || (e instanceof NavigationCancel
                && e.code !== NavigationCancellationCode.Redirect
                && e.code !== NavigationCancellationCode.SupersededByNewNavigation);
        if (!settled) return;
        const lang = activeRouteLang(router.routerState.snapshot.root);
        if (lang !== null && lang !== translate.targetLang()) void translate.setLanguage(lang);
    });
}

/** `data.lang` del nodo più profondo della catena attiva che lo dichiara; null se nessuno lo fa. */
function activeRouteLang(root: ActivatedRouteSnapshot): string | null {
    let lang: string | null = null;
    for (let node: ActivatedRouteSnapshot | null = root; node; node = node.firstChild) {
        const value: unknown = node.data['lang'];
        if (typeof value === 'string') lang = value;
    }
    return lang;
}
