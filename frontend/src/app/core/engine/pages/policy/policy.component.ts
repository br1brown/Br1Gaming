import { Component, TransferState, computed, inject, resource } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LocationStrategy, NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { catchError, firstValueFrom, of } from 'rxjs';
import { MarkdownPipe } from '../../pipes/markdown.pipe';
import { PageBaseComponent } from '../../pages/page-base.component';
import { CookieConsentService } from '../../services/cookie-consent.service';
import { ConsentCategory } from '../../services/cookie/cookie-type';
import { CONSENT_MAP } from '../../../services/consent-registry';
import { ContestoSito } from '../../../../site';
import { IdentityService } from '../../services/identity.service';
import { SITE_CONFIG } from '../../siteBuilder';
import { CookieBannerComponent } from '../../components/cookie-banner/cookie-banner.component';
import { AccessibilityStatementComponent } from '../../components/accessibility-statement/accessibility-statement.component';
import { LocalizationService } from '../../services/localization.service';
import { hasDeclaredDates, siteLegalPartials, type LegalContent } from '../../legal/legal-pages';
import { LEGAL_ARCHIVE, LEGAL_ARCHIVE_ID, legalArchiveStateKey, type LegalArchiveView } from '../../legal/legal-archive';
import { internalPathOf } from '../../services/page-prefetch';
import { tryParseUrl } from '../../utils/url-parse';
import { composeLegalIdentity, composeLegalPage } from '../../legal/legal-compose';
import { buildCookieInventory } from '../../legal/cookie-inventory';
import { InternalPaths } from '../../asset-config';
import { languageRegion } from '../../utils/lang-tag';
import { LEGAL_FACTS, legalVersionKey, type LegalFacts } from '../../legal/hosting-info';
import { NuovaSchedaDirective } from '../../directives/new-tab.directive';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
    selector: 'app-policy',
    imports: [MarkdownPipe, TranslatePipe, NgComponentOutlet, NgTemplateOutlet, CookieBannerComponent, AccessibilityStatementComponent, NuovaSchedaDirective],
    templateUrl: './policy.component.html',
    host: { '(click)': 'onTextClick($event)' },
    // Gruppi collassabili via <details> nativo (niente JS: il progetto bundle solo il CSS di
    // Bootstrap, non il suo JS — stessa scelta del cookie-banner). Marcatore e freccia sono `.apribile`;
    // qui resta solo il suggerimento «apri» che sparisce a gruppo aperto.
    styles: [`
        .cookie-group[open] > summary .cookie-group__hint { display: none; }
        /* Nomi cookie: token lunghi senza spazi (es. _ga_ABCDEF…) devono andare a capo,
           altrimenti sforano la riga e vengono tagliati dall'overflow-hidden della card. */
        .cookie-group code { word-break: break-all; min-width: 0; }
    `]
})
export class PolicyComponent extends PageBaseComponent<LegalContent> {
    private readonly cookieConsent = inject(CookieConsentService);
    private readonly identityService = inject(IdentityService);
    private readonly siteConfig = inject(SITE_CONFIG);
    private readonly localization = inject(LocalizationService);
    private readonly http = inject(HttpClient);

    /** Traduttore passato alle funzioni pure che scrivono le sezioni generate (`legal/hosting-info.ts`, `legal/cookie-inventory.ts`). */
    private readonly tr = (key: string, ...args: unknown[]): string => this.translate.translate(key, ...args);

    /** Fatti passati dall'SSR in TransferState; null se la sessione non è mai passata da un render server
     *  (primo caricamento su una pagina `requiresAuth`). */
    private readonly serverFacts = inject(LEGAL_FACTS);

    /** Ripiego una tantum, solo senza i fatti dell'SSR: `/internal/legal-facts`, stessa fonte lato server (testi della Privacy e
     *  data di ultimo aggiornamento di ogni pagina legale). Un errore di rete lascia null, cioè il testo generico e nessuna data,
     *  mai un errore in pagina. */
    private readonly fetchedFacts = resource({
        params: () => this.serverFacts === null && this.legalPage() ? true : undefined,
        loader: () => firstValueFrom(this.http.get<LegalFacts>(InternalPaths.legalFacts).pipe(catchError(() => of(null)))),
    });

    /** Fatti per le pagine legali: dall'SSR, altrimenti dal ripiego. */
    private readonly legalFacts = computed(() => this.serverFacts ?? this.fetchedFacts.value() ?? null);

    readonly ConsentCategory = ConsentCategory;

    /** True solo sulla pagina Cookie Policy (`siteConfig.cookiePolicy`): abilita la sezione
     *  "come controllare i cookie", che su privacy / termini / note legali non ha senso. */
    readonly isCookiePolicy = computed(() =>
        this.siteConfig.cookiePolicy != null && this.pageType() === this.siteConfig.cookiePolicy
    );

    /** True quando l'utente ha già risposto al consenso: solo allora mostriamo il pannello di
     *  gestione in pagina. Pre-consenso ci pensa il banner fisso — così non ci sono due UI di
     *  consenso insieme sulla Cookie Policy. */
    readonly consentResponded = computed(() => this.cookieConsent.responded());

    /** Link alle guide browser per i cookie. Ogni vendor vuole il suo formato di locale (verificato):
     *  Microsoft/Mozilla/Opera la sola lingua; Google il parametro `hl`; Apple il locale completo
     *  `lingua-regione` (es. `it-it`, regione ricavata da `Intl`). IE escluso (EOL 2022). */
    readonly browserLinks = computed(() => {
        const lang = this.translate.currentLang().toLowerCase();
        const region = languageRegion(lang);
        const appleLocale = region ? `${lang}-${region.toLowerCase()}` : lang;
        return [
            { name: 'Microsoft Edge',  url: `https://support.microsoft.com/${lang}/edge/manage-cookies-in-microsoft-edge-view-allow-block-delete-and-use` },
            { name: 'Chrome',          url: `https://support.google.com/accounts/answer/61416?hl=${lang}` },
            { name: 'Safari',          url: `https://support.apple.com/${appleLocale}/guide/safari/sfri11471/mac` },
            { name: 'Mozilla Firefox', url: `https://support.mozilla.org/${lang}/products/firefox/protect-your-privacy` },
            { name: 'Opera',           url: `https://help.opera.com/${lang}/latest/web-preferences/` },
        ];
    });

    /** Identità del sito (risorsa condivisa dell'Engine, già chiesta dal footer), per la sezione in coda. */
    readonly identity = this.identityService.identity;

    /** Pagina legale corrente come risolta dalla sezione `legal` di site.ts (ricetta, slot, forma e date della pagina sull'accessibilità). */
    private readonly legalPage = computed(() => ContestoSito.getLegalPage(this.pageType()));

    /** Stato di conformità della Dichiarazione di accessibilità formale (`obbligato: true`), con i contenuti non accessibili dichiarati
     *  nello slot; null sulle altre pagine e sull'impegno per l'accessibilità. */
    readonly accessibilityStatus = computed(() => {
        const page = this.legalPage();
        return page?.recipe.engine === 'accessibilita' && page.obbligato
            ? { nonAccessibili: page.nonAccessibili ?? [], stato: page.stato ?? 'parziale' } : null;
    });

    /** Elenco cookie per categoria (riepilogo-first: un pannello collassabile per categoria presente, con conteggio), dalle voci attive
     *  dell'Engine più `CONSENT_MAP`: lo compone `buildCookieInventory`. */
    readonly cookieGroups = computed(() => buildCookieInventory({ ...this.cookieConsent.activeEngine(), ...CONSENT_MAP }, this.tr));

    /** Data "ultimo aggiornamento" della pagina corrente, in ISO (YYYY-MM-DD) per il `datetime` del `<time>` semantico — sorgente unica
     *  anche per og:updated_time/dateModified (PageBaseComponent), così i due non possono disallinearsi. La calcola il server dal testo
     *  composto (`LegalFacts.versioni`); la Dichiarazione di accessibilità formale ha invece il suo `updated`, l'ultimo riesame dichiarato. */
    protected override pageUpdatedOn(): string | null {
        const page = this.legalPage();
        if (!page) return null;
        if (hasDeclaredDates(page)) {
            return page.updated && !isNaN(page.updated.getTime()) ? page.updated.toISOString().slice(0, 10) : null;
        }
        const since = this.legalFacts()?.versioni?.[legalVersionKey(page.page, this.lang())];
        return since && /^\d{4}-\d{2}-\d{2}$/.test(since) ? since : null;
    }

    /** Date sotto il titolo: l'ultimo aggiornamento e, nella Dichiarazione di accessibilità formale, la prima redazione (`redatta`): il
     *  modello dell'AgID le chiede entrambe. Etichetta, data ISO per il `<time>` e data formattata. */
    private policyDates(): { label: string; iso: string; formatted: string }[] {
        const page = this.legalPage();
        const iso = this.pageUpdatedOn();
        const redatta = page && hasDeclaredDates(page) && page.redatta && !isNaN(page.redatta.getTime()) ? page.redatta : null;
        return [
            ...(redatta ? [{ label: this.tr('redattaPolicy'), iso: redatta.toISOString().slice(0, 10), formatted: this.localization.formatter.date(redatta) }] : []),
            ...(iso
                ? [{ label: this.tr(redatta ? 'ultimoRiesamePolicy' : 'ultimoAggiornamentoPolicy'), iso, formatted: this.localization.formatter.date(new Date(iso)) }]
                : []),
        ];
    }

    /** Sezione dell'identità, ultima della pagina: titolo e campi dalla ricetta della policy (`composeLegalIdentity`, la stessa da cui il
     *  server data la pagina). La pagina esce solo con l'identità (`ContentResolver`), che ha sempre una mail del titolare: la sezione
     *  manca solo nel browser, finché la risorsa condivisa non l'ha caricata. */
    readonly identitySection = computed(() =>
        composeLegalIdentity(this.legalPage(), this.identity(), { translate: this.translate, localization: this.localization }, this.tr));

    /** Elenco cookie subito dopo l'intro, se la ricetta lo prevede (Cookie Policy). */
    readonly showCookieList = computed(() => this.legalPage()?.recipe.cookieList === true);

    /** Pagina col Markdown sostitutivo del progetto: l'elenco cookie va dopo il suo testo, non dopo l'intro. */
    readonly isMarkdownPage = computed(() => this.legalPage()?.markdown != null);

    /** La pagina composta (`composeLegalPage`, la stessa composizione da cui il server ne calcola la data), con le date sotto il titolo.
     *  Segue la lingua: ogni frase dell'Engine passa da `tr`, che legge il catalogo corrente. */
    readonly parts = computed(() => {
        const content = this.pageContent();
        if (!content) return null;
        const lang = this.lang();
        const page = this.legalPage();
        const composed = composeLegalPage(page, content, {
            lang,
            tr: this.tr,
            facts: this.legalFacts(),
            partials: siteLegalPartials(this.siteConfig.cookiePolicy != null),
            pathOf: slot => {
                const target = this.siteConfig.legalPages.find(spec => spec.slot === slot);
                return target ? ContestoSito.getPath(target.page, lang) : null;
            },
            pageOf: slot => this.siteConfig.legalPages.find(spec => spec.slot === slot) ?? null,
            cookieGroups: page?.recipe.cookieList ? this.cookieGroups() : null,
            identity: this.identity(),
        });
        return { ...composed, dates: this.policyDates() };
    });

    // ── Versioni precedenti ─────────────────────────────────────────────────

    private readonly archiveReader = inject(LEGAL_ARCHIVE);
    private readonly transferState = inject(TransferState);
    private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, { initialValue: null });

    /** Percorso della pagina nella lingua corrente, per i link dell'archivio. */
    readonly pagePath = computed(() => ContestoSito.getPath(this.pageType(), this.lang()));

    /** La pagina ha versioni archiviate: tutte quelle con la data calcolata dal server (non la Dichiarazione formale, datata a mano). */
    readonly hasArchive = computed(() => { const page = this.legalPage(); return page != null && !hasDeclaredDates(page); });

    /** Vista dell'archivio, al posto del testo in vigore: `?versioni` l'elenco, `?versione=<id>` un testo. La legge il server dal disco
     *  (`LEGAL_ARCHIVE`) durante il render e la passa al browser in TransferState: per questo i link verso l'archivio ricaricano la
     *  pagina. Un id che non ha la forma di una versione non arriva al lettore. */
    readonly archive = computed((): LegalArchiveView | null => {
        const q = this.query();
        const page = this.legalPage();
        if (!q || !page || !this.hasArchive()) return null;
        const id = q.get('versione');
        if (id == null && !q.has('versioni')) return null;
        const lang = this.lang();
        const key = legalArchiveStateKey(page.page, lang, id ?? '');
        if (!this.archiveReader) return this.transferState.get(key, null) ?? { kind: 'assente' };
        let view: LegalArchiveView;
        if (id == null) {
            view = { kind: 'elenco', entries: this.archiveReader.list(page.page, lang) ?? [] };
        } else {
            const found = LEGAL_ARCHIVE_ID.test(id) ? this.archiveReader.read(page.page, lang, id) : null;
            view = found ? { kind: 'versione', ...found } : { kind: 'assente' };
        }
        this.transferState.set(key, view);
        return view;
    });

    /** Un giorno dell'archivio (`YYYY-MM-DD`) nel formato della lingua. */
    protected formatDay(day: string): string {
        return this.localization.formatter.date(new Date(`${day}T00:00:00Z`));
    }

    // ── Link interni del testo ──────────────────────────────────────────────

    private readonly router = inject(Router);
    private readonly locationStrategy = inject(LocationStrategy);

    /** I link interni dei testi (Markdown del progetto e frasi dell'Engine, resi in `innerHTML`) passano dal router come quelli scritti
     *  con `[appPage]`: niente ricaricamento della pagina. Un click con un tasto modificatore, un `target`, un download o un altro sito
     *  restano al browser. */
    protected onTextClick(event: MouseEvent): void {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
        // I link dell'archivio ricaricano la pagina: l'archivio lo legge il server.
        if (!anchor || anchor.hasAttribute('data-archivio')) return;
        const origin = anchor.ownerDocument.location.origin;
        const path = internalPathOf(anchor, origin, this.locationStrategy.getBaseHref());
        const url = tryParseUrl(anchor.href, origin);
        if (path == null || !url) return;
        // Un'àncora sulla stessa pagina la gestisce il browser.
        if (url.hash && url.pathname === anchor.ownerDocument.location.pathname) return;
        event.preventDefault();
        void this.router.navigateByUrl(path + url.search + url.hash);
    }
}
