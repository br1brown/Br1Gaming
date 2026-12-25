import { computed, Directive, effect, HostBinding, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { AssetService } from '../services/asset.service';
import { NotificationService } from '../services/notification.service';
import { TranslateService } from '../services/translate.service';
import { PageMetaService } from '../services/page-meta.service';
import { ContestoSito, PageType } from '../../../site';
import type { ResolvedPage } from './content.resolver';

/** Base comune per tutte le pagine. Il generic T è il tipo del contenuto caricato dal resolver
 *  (`class ArticoloComponent extends PageBaseComponent<ArticoloDTO>`): `pageContent()` è già
 *  tipizzato come T | null, nessun cast nei figli. I meta SEO si aggiornano via effect(). */
@Directive()
export abstract class PageBaseComponent<T> {
    private readonly pageMeta = inject(PageMetaService);
    readonly translate = inject(TranslateService);
    readonly api = inject(ApiService);
    readonly asset = inject(AssetService);
    readonly notify = inject(NotificationService);

    /** Tipo logico della pagina. Iniettato via route.data con withComponentInputBinding. */
    protected readonly pageType = input.required<PageType>();

    /** Lingua della route corrente (es. "it", "en"), iniettata via route.data come `pageType`. TranslateService è già
     *  allineato su di lei: lo fa il resolver del nodo lingua prima che la pagina esista. */
    protected readonly lang = input.required<string>();

    /** Dati grezzi dal resolver al momento della navigazione (SSR + client). */
    protected readonly contentByResolve = input<ResolvedPage<T> | null>(null);

    /** Flag pageFade già risolto in routing.ts, iniettato via route.data. Alias necessario: deve combaciare con la chiave route.data['pageFade'], il nome interno resta libero per il getter @HostBinding `pageFade` sotto. */
    // eslint-disable-next-line @angular-eslint/no-input-rename
    protected readonly pageFadeEnabled = input<boolean>(false, { alias: 'pageFade' });

    /** Il fade è "tra pagine": non deve scattare al primo caricamento (SSR+idratazione), dove mostrerebbe lo stato sbagliato. `router.navigated` è false durante la prima navigazione: catturato alla costruzione, la pagina d'ingresso non sfuma. */
    private readonly engineRouter = inject(Router);
    private readonly fadeAllowed = this.engineRouter.navigated;

    /** Applica `.page-fade` sull'host. DEVE essere @HostBinding, non `host: {}` del decoratore: solo il primo si eredita nelle sottoclassi @Component. */
    @HostBinding('class.page-fade')
    protected get pageFade(): boolean {
        return this.fadeAllowed && this.pageFadeEnabled();
    }

    /** Contenuto risolto dal resolver del router: SSR, idratazione, cambio lingua (naviga alla rotta
     *  dell'altra lingua, quindi nuova istanza) e cambio parametri (il router riesegue il resolver). */
    private readonly _resolved = computed(() => this.contentByResolve());

    /** Titolo della pagina corrente, tradotto (lo stesso del `<title>` senza il nome del sito): per
     *  l'`<h1>` di una pagina che non ne ha uno suo nel contenuto — ogni pagina ne dichiara uno. */
    protected readonly pageTitle = this.pageMeta.resolvedTitle.asReadonly();

    /** Contenuto sempre aggiornato della pagina corrente, tipizzato come T. */
    protected readonly pageContent = computed<T | null>(() =>
        (this._resolved()?.content ?? null) as T | null
    );

    /** URL canonico della pagina corrente: esposto così le pagine figlie non hanno accesso all'intero PageMetaService. */
    protected getCurrentUrl(): string {
        return this.pageMeta.getCanonicalUrl();
    }

    /** Data ISO (YYYY-MM-DD) di ultimo aggiornamento REALE del contenuto, per `og:updated_time` e
     *  `dateModified` JSON-LD (non la data di build). Default `null`: vale allora l'`info.updatedOn` del
     *  `contentLoader` della pagina (site.ts), la via normale per una pagina di progetto. Override per una
     *  data che il componente conosce da sé (es. PolicyComponent, dalla sezione `legal` di site.ts). */
    protected pageUpdatedOn(): string | null {
        return null;
    }

    constructor() {
        effect(() => {
            const resolved = this._resolved();
            const info = resolved?.info;
            if (!info) return;
            const title = info.title ? this.translate.translate(info.title) : '';
            const description = info.description ? this.translate.translate(info.description) : null;
            // structuredData dinamico (dal resolver, derivato dal contenuto) ha la precedenza sullo
            // statico dichiarato in site.ts (otherSEO.structuredData → info.structuredData).
            const structuredData = resolved?.structuredData ?? info.structuredData ?? null;
            this.pageMeta.setPageMeta({
                title, description,
                imgId: info.ogImage, ogType: info.ogType,
                updatedTime: this.pageUpdatedOn() ?? info.updatedOn ?? null,
                structuredData,
                noindex: info.noindex,
                canonicalQuery: info.canonicalQuery, languages: info.languages, head: info.head,
                og: { home: this.pageType() === ContestoSito.config.homePage, lang: this.lang(), titleFromLoader: resolved?.titleFromLoader ?? false },
            });
        });
    }
}
