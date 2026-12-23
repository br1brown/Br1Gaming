/** Ogni pagina si apre al suo indirizzo, e un indirizzo che non c'è dà il 404. Le rotte passano dal riconoscimento del Router di
 *  Angular, non da una sua imitazione: è lì che una rotta dichiarata prima può coprirne un'altra, e il build non se ne accorge
 *  (la pagina coperta risponde 200 col testo del 404). Lo chiama `site-builder-invariants.ts`. */
import { DOCUMENT } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter, Router, RoutesRecognized, type Route, type Routes } from '@angular/router';
import { ContestoSito } from '../../../../site';
import { environment } from '../../../../../environments/environment';
import { buildRoutes, leafRoute, notFoundRoute, routes } from '../../routing';
import { isParentPage, type InternalSitePage, type ParentPage } from '../../siteBuilder';

/** Dove deve portare un indirizzo: il nome della rotta, o il 404. */
const NOT_FOUND = '404';
interface Expectation { url: string; target: string }

class EmptyPage { }

/** Il 404 di `routing.ts`: la rotta che carica una pagina senza dichiararne una e senza un indirizzo suo. */
const isNotFound = (route: Route): boolean => route.path === '**' || (route.path === '' && !!route.loadComponent && !route.data?.['pageType']);

/** Le stesse rotte ridotte a ciò che il riconoscimento guarda (percorso, ordine, annidamento), con il nome in `data`: niente guard,
 *  resolver né componenti veri, che qui non servono. Raccoglie intanto gli indirizzi da provare. */
function strip(source: Routes, parentUrl: string, expected: Expectation[]): Routes {
    return source.filter(route => route.redirectTo === undefined).map(({ path = '', pathMatch, children, ...rest }) => {
        const url = [parentUrl, path.replace(/:(\w+)/g, 'prova-$1')].filter(Boolean).join('/');
        const base: Route = pathMatch ? { path, pathMatch } : { path };
        if (children) {
            const kept = strip(children, url, expected);
            // Dentro un contenitore, un indirizzo che non c'è: più profondo di qualunque `:param` delle sue pagine.
            expected.push({ url: [url, 'pagina', 'che', 'non', 'esiste'].filter(Boolean).join('/'), target: NOT_FOUND });
            // Il suo indirizzo esatto, se nessuna figlia lo prende.
            if (path && !children.some(child => child.path === '' && !isNotFound(child))) expected.push({ url, target: NOT_FOUND });
            return { ...base, children: kept };
        }
        const target = isNotFound({ path, ...rest }) ? NOT_FOUND : `${rest.data?.['pageType'] ?? path} (/${url})`;
        if (target !== NOT_FOUND) expected.push({ url, target });
        return { ...base, component: EmptyPage, data: { target } };
    });
}

/** Prova ogni indirizzo di `source` col Router; ritorna quanti ne ha provati. */
async function verify(source: Routes, where: string, fail: (message: string) => void): Promise<number> {
    const collected: Expectation[] = [];
    const config = strip(source, '', collected);
    // L'indirizzo di un contenitore può essere di una pagina accanto (`servizi` e `servizi/:slug`): lì vale la pagina, non il 404.
    const pageUrls = new Set(collected.filter(({ target }) => target !== NOT_FOUND).map(({ url }) => url));
    const expected = collected.filter(({ url, target }) => target !== NOT_FOUND || !pageUrls.has(url));
    // Qui non c'è un browser e il riconoscimento non disegna niente: del documento il Router tocca il solo titolo.
    TestBed.resetTestingModule().configureTestingModule({
        providers: [provideRouter(config), provideLocationMocks(), { provide: DOCUMENT, useValue: { title: '' } }],
    });
    const router = TestBed.inject(Router);
    let reached: string | undefined;
    router.events.subscribe(event => {
        if (event instanceof RoutesRecognized) reached = leafRoute(event.state).data['target'] as string | undefined;
    });

    for (const { url, target } of expected) {
        reached = undefined;
        await router.navigateByUrl(`/${url}`, { onSameUrlNavigation: 'reload' }).catch(() => false);
        if (reached !== target) fail(`${where}: /${url} apre ${reached ?? 'una pagina vuota'} invece di ${target}.`);
    }
    return expected.length;
}

/** Le pagine vere del sito con la home (`slot.home` di `site.ts`) spostata dentro un contenitore senza indirizzo, davanti a tutte: la
 *  forma di un sito che tiene l'editor della home accanto alla home. Il template non la usa e un figlio può sceglierla, quindi si
 *  prova ovunque. `null` se la home manca o sta già in un contenitore: allora la provano le rotte del sito. */
function pagesWithNestedHome(): InternalSitePage[] | null {
    const { homePage } = ContestoSito.config;
    const home = ContestoSito.pages.find(page => !isParentPage(page) && page.pageType === homePage);
    if (!home) return null;
    return [{ kind: 'parent', path: '', enabled: true, children: [home] } as ParentPage, ...ContestoSito.pages.filter(page => page !== home)];
}

/** Le rotte del sito, così come sono e con la home dentro un contenitore; ritorna quanti indirizzi ha provato. */
export async function checkRoutes(fail: (message: string) => void): Promise<number> {
    TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    let checked = await verify(routes, 'rotte del sito', fail);
    const nested = pagesWithNestedHome();
    if (nested) checked += await verify([...buildRoutes(nested, environment.defaultLang), notFoundRoute({ path: '**' })], 'home dentro un contenitore', fail);
    return checked;
}
