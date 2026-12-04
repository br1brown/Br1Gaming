import { inject } from '@angular/core';
import { containsTree, IsActiveMatchOptions, Router } from '@angular/router';

/** Solo il percorso, esatto: query, frammento e parametri matrix non contano. */
const EXACT_PATH: IsActiveMatchOptions = { paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored' };

/** In un injection context: rende una funzione che dice se `path` è la rotta corrente. Legge
 *  `Router.lastSuccessfulNavigation` (signal): chiamata in un `computed` o in un template si aggiorna
 *  a ogni navigazione riuscita, senza subscription al router. */
export function injectIsPathActive(): (path: string) => boolean {
    const router = inject(Router);
    return path => {
        const current = router.lastSuccessfulNavigation()?.finalUrl ?? router.parseUrl(router.url);
        return containsTree(current, router.parseUrl(path), EXACT_PATH);
    };
}
