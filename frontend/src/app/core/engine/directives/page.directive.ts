import { computed, Directive, effect, inject, input, isDevMode } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContestoSito, PageType } from '../../../site';
import { applyPathParams, toRouterCommands } from '../siteBuilder';
import { TranslateService } from '../services/translate.service';
import { injectNewTabHint } from './new-tab.directive';

/** Risolve un `PageType` in un link. Pagina interna: naviga via `RouterLink` (hostDirective), che
 *  calcola anche l'`href` (base href e query comprese). Pagina esterna (`isExternal`): `href` all'URL,
 *  nuova scheda salvo un `target` esplicito, `rel="noopener noreferrer"`; il click lo gestisce il browser. In nuova scheda il link
 *  porta in coda l'avviso nascosto «apre in una nuova scheda», lo stesso di `appNuovaScheda`. */
@Directive({
    selector: '[appPage]',
    hostDirectives: [RouterLink],
    host: {
        '[attr.href]': 'externalUrl() ?? routerLink.href',
        '[attr.rel]': 'externalUrl() ? "noopener noreferrer" : null',
    },
})
export class PageDirective {
    protected readonly routerLink = inject(RouterLink);
    private readonly translate = inject(TranslateService);

    readonly appPage = input.required<PageType>();
    /** Valori per gli eventuali segmenti `:xxx` del path risolto — vedi `NavItemOptions.params`
     *  in shell-nav.ts, stessa regola di sostituzione. */
    readonly appPageParams = input<Record<string, string>>();
    /** Query params del link, bindati a parte su RouterLink — mai concatenati nel path. */
    readonly appPageQueryParams = input<Record<string, string>>();
    /** `target` del link, passato a RouterLink: con `_blank` il click apre una nuova scheda invece di navigare nell'app. */
    readonly target = input<string>();

    private readonly page = computed(() => {
        const type = this.appPage();
        const info = ContestoSito.getPageInfo(type, this.translate.currentLang());
        if (info == null && isDevMode()) {
            console.warn(`[appPage] "${String(type)}" non risolve a nessuna pagina registrata (disabilitata o mai dichiarata in pages): link puntato a "/".`);
        }
        return { path: info?.path ?? '/', isExternal: info?.isExternal === true, type };
    });

    /** URL della pagina esterna, o `null` per una pagina interna. */
    protected readonly externalUrl = computed(() => {
        const page = this.page();
        return page.isExternal ? page.path : null;
    });

    constructor() {
        effect(() => {
            const page = this.page();
            if (page.isExternal) {
                // Senza routerLink il click non passa dal router: il browser segue l'href esterno.
                this.routerLink.routerLink = null;
                this.routerLink.queryParams = null;
                this.routerLink.target = this.target() ?? '_blank';
                return;
            }
            this.routerLink.routerLink = toRouterCommands(applyPathParams(page.path, this.appPageParams(), `[appPage]="${String(page.type)}"`));
            this.routerLink.queryParams = this.appPageQueryParams() ?? null;
            this.routerLink.target = this.target();
        });

        injectNewTabHint(() => this.externalUrl() !== null && (this.target() ?? '_blank') === '_blank');
    }
}
