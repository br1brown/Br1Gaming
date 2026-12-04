import { afterRenderEffect, computed, Directive, effect, ElementRef, inject, input, isDevMode, Renderer2 } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContestoSito, PageType } from '../../../site';
import { applyPathParams } from '../siteBuilder';
import { TranslateService } from '../services/translate.service';

/** Risolve un `PageType` in un link. Pagina interna: naviga via `RouterLink` (hostDirective), che
 *  calcola anche l'`href` (base href e query comprese). Pagina esterna (`isExternal`): `href` all'URL,
 *  nuova scheda salvo un `target` esplicito, `rel="noopener noreferrer"`; il click lo gestisce il browser. In nuova scheda il link
 *  porta in coda l'avviso nascosto «apre in una nuova scheda», lo stesso di NavLink e LinkBadge (nel browser, dopo il primo disegno). */
@Directive({
    selector: '[appPage]',
    hostDirectives: [RouterLink],
    host: {
        '[attr.href]': '_external() ?? routerLink.href',
        '[attr.rel]': '_external() ? "noopener noreferrer" : null',
    },
})
export class PageDirective {
    protected readonly routerLink = inject(RouterLink);
    private readonly translate = inject(TranslateService);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    private readonly renderer = inject(Renderer2);
    /** L'avviso di nuova scheda aggiunto in coda al link, finché serve. */
    private newTabHint: HTMLElement | null = null;

    readonly appPage = input.required<PageType>();
    /** Valori per gli eventuali segmenti `:xxx` del path risolto — vedi `NavItemOptions.params`
     *  in shell-nav.ts, stessa regola di sostituzione. */
    readonly appPageParams = input<Record<string, string>>();
    /** Query params del link, bindati a parte su RouterLink — mai concatenati nel path. */
    readonly appPageQueryParams = input<Record<string, string>>();
    /** `target` del link, passato a RouterLink: con `_blank` il click apre una nuova scheda invece di navigare nell'app. */
    readonly target = input<string>();

    private readonly _page = computed(() => {
        const type = this.appPage();
        const info = ContestoSito.getPageInfo(type, this.translate.currentLang());
        if (info == null && isDevMode()) {
            console.warn(`[appPage] "${String(type)}" non risolve a nessuna pagina registrata (disabilitata o mai dichiarata in pages): link puntato a "/".`);
        }
        return { path: info?.path ?? '/', isExternal: info?.isExternal === true, type };
    });

    /** URL della pagina esterna, o `null` per una pagina interna. */
    protected readonly _external = computed(() => {
        const page = this._page();
        return page.isExternal ? page.path : null;
    });

    constructor() {
        effect(() => {
            const page = this._page();
            if (page.isExternal) {
                // Senza routerLink il click non passa dal router: il browser segue l'href esterno.
                this.routerLink.routerLink = null;
                this.routerLink.queryParams = null;
                this.routerLink.target = this.target() ?? '_blank';
                return;
            }
            this.routerLink.routerLink = applyPathParams(page.path, this.appPageParams(), `[appPage]="${String(page.type)}"`);
            this.routerLink.queryParams = this.appPageQueryParams() ?? null;
            this.routerLink.target = this.target();
        });

        // Dopo il render, fuori dall'idratazione: il nodo in più non è del template e Angular non lo tocca.
        afterRenderEffect({
            write: () => {
                const text = this._external() !== null && (this.target() ?? '_blank') === '_blank'
                    ? ` (${this.translate.translate('apreNuovaSchedaNav')})`
                    : null;
                if (text === null) {
                    if (this.newTabHint) this.renderer.removeChild(this.host, this.newTabHint);
                    this.newTabHint = null;
                    return;
                }
                if (!this.newTabHint) {
                    this.newTabHint = this.renderer.createElement('span') as HTMLElement;
                    this.renderer.addClass(this.newTabHint, 'visually-hidden');
                    this.renderer.appendChild(this.host, this.newTabHint);
                }
                this.renderer.setProperty(this.newTabHint, 'textContent', text);
            },
        });
    }
}
