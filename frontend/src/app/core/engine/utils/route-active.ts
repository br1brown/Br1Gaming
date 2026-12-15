import { inject } from '@angular/core';
import { containsTree, IsActiveMatchOptions, Router } from '@angular/router';

/** Solo il percorso, esatto: query, frammento e parametri matrix non contano. */
const EXACT_PATH: IsActiveMatchOptions = { paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored' };

/** Il percorso esatto e, in più, i parametri di query indicati (gli altri dell'URL non contano). */
const EXACT_PATH_SUBSET_QUERY: IsActiveMatchOptions = { ...EXACT_PATH, queryParams: 'subset' };

/** In un injection context: rende una funzione che dice se `path` è la rotta corrente. Con `queryParams` (una voce di
 *  menu che li porta) contano anche quelli: due voci sullo stesso percorso con query diverse non sono entrambe correnti.
 *  Legge `Router.lastSuccessfulNavigation` (signal): chiamata in un `computed` o in un template si aggiorna a ogni
 *  navigazione riuscita, senza subscription al router. */
export function injectIsPathActive(): (path: string, queryParams?: Record<string, string>) => boolean {
    const router = inject(Router);
    return (path, queryParams) => {
        const current = router.lastSuccessfulNavigation()?.finalUrl ?? router.parseUrl(router.url);
        const target = router.parseUrl(path);
        if (queryParams && Object.keys(queryParams).length > 0) {
            target.queryParams = { ...target.queryParams, ...queryParams };
            return containsTree(current, target, EXACT_PATH_SUBSET_QUERY);
        }
        return containsTree(current, target, EXACT_PATH);
    };
}
