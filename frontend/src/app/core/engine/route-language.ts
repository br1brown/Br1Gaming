import { inject, Injector } from '@angular/core';
import { NavigationCancel, NavigationCancellationCode, NavigationEnd, NavigationError, ResolveFn, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { ShellNavService } from './services/shell-nav.service';
import { TranslateService } from './services/translate.service';

/** Resolver e non guard: gira dopo `authGuard`/`roleGuard`, così una navigazione respinta non cambia lingua.
 *  Sta sul nodo di ogni lingua (`routing.ts`), che finisce prima dei resolver delle pagine: il `contentLoader` la trova già a posto.
 *  Se la navigazione poi fallisce (un `contentLoader` che lancia) o viene annullata senza redirect, la lingua torna quella di prima:
 *  si resta sulla pagina di partenza, che deve restare nella sua lingua. */
export const languageResolver: ResolveFn<void> = async (route) => {
    const translate = inject(TranslateService);
    const injector = inject(Injector);
    const router = inject(Router);
    const lang = route.data['lang'] as string;
    const previous = translate.currentLang();
    if (lang !== previous) {
        const navigationId = router.currentNavigation()?.id;
        router.events.pipe(
            filter((e): e is NavigationEnd | NavigationCancel | NavigationError =>
                (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) && e.id === navigationId),
            take(1),
        ).subscribe(e => {
            // NavigationEnd tiene quella nuova; un redirect o una navigazione che subentra portano altrove, e la destinazione
            // fissa la sua lingua (ripristinare qui correrebbe contro il suo resolver).
            const failed = e instanceof NavigationError
                || (e instanceof NavigationCancel
                    && e.code !== NavigationCancellationCode.Redirect
                    && e.code !== NavigationCancellationCode.SupersededByNewNavigation);
            if (failed && translate.currentLang() === lang) void translate.setLanguage(previous);
        });
        await translate.setLanguage(lang);
    }
    // Atteso qui: la navbar legge il menu alla costruzione, e pagina e guscio devono uscire nella stessa lingua.
    // Dall'Injector preso prima dell'await (dopo, `inject` non ha più contesto).
    await injector.get(ShellNavService).ready(lang);
};
