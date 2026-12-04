import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { mergeRouteParams } from '../../routing';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PageMetaService } from '../../services/page-meta.service';
import { TranslateService } from '../../services/translate.service';
import { BreadcrumbService, type BreadcrumbItem } from '../../services/breadcrumb';
import { ContestoSito } from '../../../../site';
import { BREADCRUMB_SEPARATORE } from '../../design-system-presets';

/** Voce visualizzata dal template: stessa forma per una voce vera del trail e per il segnaposto di
 *  troncamento (`ellipsis: true`, `label`/`path` inutilizzati) — niente unione discriminata, il
 *  template legge `item.ellipsis`/`item.label`/`item.path` senza narrowing, e nessuna stringa
 *  magica (`label === '...'`) da confrontare per riconoscerlo. */
type DisplayedBreadcrumbItem = BreadcrumbItem & { ellipsis?: boolean };

/** Percorso Home → ... → pagina corrente, da `BreadcrumbService` (stessa fonte del JSON-LD
 *  `BreadcrumbList` in `PageMetaService`, le due gerarchie non possono divergere). Compare se
 *  `show` è acceso, mai sulla home; oltre `breadcrumb.maxVoci` voci diventa "Home … penultimo
 *  ultimo". L'ultimo elemento non è mai un link, anche quando porta un `path` (usato invece dal JSON-LD). */
@Component({
    selector: 'app-breadcrumb',
    imports: [RouterLink, TranslatePipe],
    templateUrl: './breadcrumb.component.html',
    styleUrl: './breadcrumb.component.scss',
})
export class BreadcrumbComponent {
    private readonly router = inject(Router);
    private readonly translate = inject(TranslateService);
    private readonly breadcrumb = inject(BreadcrumbService);
    private readonly pageMeta = inject(PageMetaService);

    /** Visibilità decisa dallo shell: `breadcrumb.show` del design system, spento dal ruolo della pagina se lo chiede. */
    readonly show = input<boolean>(false);

    /** Separatore fra le voci, deciso dal design system attivo — `DesignSystemPreset.breadcrumb.stile`
     *  (default `'traccia'`, cioè `/`). */
    readonly separator = BREADCRUMB_SEPARATORE[ContestoSito.config.aspetto.breadcrumb.stile];

    readonly items = computed<BreadcrumbItem[]>(() => {
        const type = this.pageMeta.currentPageType();
        if (type == null) return [];
        // Dipendenza dalla navigazione: fra due pagine dello stesso tipo cambiano solo i parametri (`:slug`).
        this.router.lastSuccessfulNavigation();
        return this.breadcrumb.trailFor(type, {
            lang: this.translate.currentLang(),
            params: mergeRouteParams(this.router.routerState.snapshot),
            currentTitle: this.pageMeta.resolvedTitle() || undefined,
        });
    });

    readonly displayedItems = computed<DisplayedBreadcrumbItem[]>(() => {
        const all = this.items();
        const maxItems = ContestoSito.config.aspetto.breadcrumb.maxVoci;
        if (maxItems !== 'none' && all.length > maxItems) {
            return [
                all[0],
                { label: '', ellipsis: true },
                all[all.length - 2],
                all[all.length - 1]
            ];
        }
        return all;
    });

    readonly visible = computed(() => {
        const type = this.pageMeta.currentPageType();
        const isNotHome = type != null && type !== ContestoSito.config.homePage;
        return this.show() && isNotHome;
    });
}
