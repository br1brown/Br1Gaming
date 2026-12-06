import { Directive, computed, inject, type Signal } from '@angular/core';
import type { PageType } from '../../../../site';
import { TranslateService } from '../../services/translate.service';
import { PageMetaService } from '../../services/page-meta.service';
import { onNavigationEnd } from '../../routing';
import { CHROME_DATA_KEY, type PageRole, type RouteChrome } from '../../siteBuilder';
import type { ResolvedPage } from '../../pages/content.resolver';

/**
 * Base dell'apertura del sito (`shell.apertura` in `site.ts`): il componente del progetto che la shell disegna in cima
 * al contenuto di ogni pagina, a tutta larghezza, prima di breadcrumb e pannello, dentro `<main>`.
 *
 * Dà a chi estende quello che serve per decidere cosa mostrare, aggiornato a ogni navigazione: la pagina (`pagina`), il
 * suo ruolo (`ruolo`), la lingua (`lingua`) e il contenuto che il `contentLoader` della pagina ha già caricato
 * (`contenuto`, `null` senza). Il template è libero: un'apertura uguale per tutto il sito, una per ruolo, una per pagina;
 * per un'immagine con testo sopra c'è `app-apertura-immagine`. Se non disegna niente, non occupa spazio, e una navbar
 * `navbar.sopra` resta piena: nessun velo su una pagina senza apertura.
 *
 * Il titolo della pagina, se l'apertura lo porta (`<h1>`), è dentro `<main>`: il link «Salta al contenuto» ci arriva.
 * Una pagina che mostra già il proprio `<h1>` non ne vuole un secondo qui.
 */
@Directive()
export abstract class BaseAperturaComponent<T = unknown> {
    private readonly foglia = onNavigationEnd(router => PageMetaService.getLeaf(router.routerState.snapshot), null);

    /** La pagina corrente (`PageType`), `null` sulle rotte d'errore. */
    protected readonly pagina: Signal<PageType | null> = computed(() => (this.foglia()?.data['pageType'] ?? null) as PageType | null);
    /** Il ruolo della pagina corrente (`layout.role`, `'default'` se non lo dichiara). */
    protected readonly ruolo: Signal<PageRole | null> = computed(() => (this.foglia()?.data[CHROME_DATA_KEY] as RouteChrome | undefined)?.ruolo ?? null);
    /** Il contenuto caricato dal `contentLoader` della pagina, `null` senza. Il tipo lo sceglie chi estende. */
    protected readonly contenuto: Signal<T | null> = computed(() =>
        ((this.foglia()?.data['contentByResolve'] as ResolvedPage<T> | undefined)?.content ?? null));
    /** La lingua della pagina. */
    protected readonly lingua: Signal<string> = inject(TranslateService).currentLang;
}
