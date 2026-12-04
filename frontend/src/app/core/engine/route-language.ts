import { inject, Injector } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { ShellNavService } from './services/shell-nav.service';
import { TranslateService } from './services/translate.service';

/** Resolver e non guard: gira dopo `authGuard`/`roleGuard`, così una navigazione respinta non cambia lingua.
 *  Sta sul nodo di ogni lingua (`routing.ts`), che finisce prima dei resolver delle pagine: il `contentLoader` la trova già a posto. */
export const languageResolver: ResolveFn<void> = async (route) => {
    const translate = inject(TranslateService);
    const injector = inject(Injector);
    const lang = route.data['lang'] as string;
    if (lang !== translate.currentLang()) {
        await translate.setLanguage(lang);
    }
    // Atteso qui: la navbar legge il menu alla costruzione, e pagina e guscio devono uscire nella stessa lingua.
    // Dall'Injector preso prima dell'await (dopo, `inject` non ha più contesto).
    await injector.get(ShellNavService).ready(lang);
};
