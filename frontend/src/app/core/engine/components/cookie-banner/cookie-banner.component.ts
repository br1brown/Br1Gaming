import { Component, DOCUMENT, DestroyRef, ElementRef, ViewEncapsulation, afterNextRender, afterRenderEffect, computed, effect, inject, input, linkedSignal, signal, untracked, viewChild, type Signal, type WritableSignal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { CookieConsentService } from '../../services/cookie-consent.service';
import { AppearanceService } from '../../services/appearance.service';
import { TranslateService } from '../../services/translate.service';
import { PageMetaService } from '../../services/page-meta.service';
import { ContestoSito } from '../../../../site';
import { ConsentCategory } from '../../services/cookie/cookie-type';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { injectIsBrowser } from '../../utils/platform';
import { observeSize } from '../../utils/element-height';
import { joinList } from '../../utils/list-format';
import { PageDirective } from '../../directives/page.directive';

/** Id del pannello delle preferenze nella Cookie Policy: chiusa la barra su quella pagina, il focus va lì. */
const COOKIE_PANEL_ID = 'preferenze-cookie';
/** Caratteri dell'elenco dei fornitori terzi nella barra (circa due righe di telefono): oltre, la barra dice solo quanti sono. */
const MAX_ELENCO_TERZI = 100;

/** Quota massima dell'altezza visibile che la barra fissa può coprire: oltre (zoom, testo ingrandito, schermo basso) torna nel
 *  flusso in cima alla pagina, invece di lasciare alla lettura una fessura. Si confronta l'altezza NATURALE della barra (quella che
 *  avrebbe senza il tetto `max-height` della shell), non quella già tagliata dal tetto. Il 60%, lo stesso del tetto, così la barra
 *  fissa non scorre mai dentro di sé se non quando il contenuto cresce dopo (una tendina aperta). Uguale su telefono e desktop:
 *  la barra resta in fondo come quella degli altri siti, e passa in cima solo quando coprirebbe più di metà dello schermo. */
const MAX_FIXED_VIEWPORT_SHARE = 0.6;

/** Isteresi del ritorno al fisso: una barra nel flusso torna fissa solo quando la sua altezza naturale scende sotto questa frazione
 *  della quota. L'altezza naturale è la stessa nei due stati (fissa sotto la quota non scorre, quindi niente barra di scorrimento che
 *  le tolga larghezza), e la barra nel flusso, allungando la pagina, al più si stringe per la barra di scorrimento della pagina e
 *  cresce: niente può farla alternare. Il margine copre solo gli arrotondamenti al pixel a cavallo della soglia. */
const FIXED_RETURN_RATIO = 0.98;

/** Altezza della barra senza il tetto: quella del box, più ciò che la shell e il contenuto nascondono sotto il loro scorrimento
 *  interno (nel flusso non c'è tetto, e le due aggiunte valgono 0). */
function naturalBarHeight(bar: HTMLElement): number {
    const hidden = (el: Element | null): number => el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0;
    return bar.offsetHeight + hidden(bar.querySelector('.cookie-banner__shell')) + hidden(bar.querySelector('.cookie-banner__content'));
}

/** Le categorie a consenso nella frase d'apertura del banner, nell'ordine in cui si elencano: ognuna con la sua finalità, al
 *  singolare (una voce) o al plurale. Il SW/PWA e le voci tecniche facoltative del progetto sono `TechnicalOptional`. */
const CONSENT_PHRASES: readonly { category: ConsentCategory; uno: string; piu: string }[] = [
    { category: ConsentCategory.TechnicalOptional, uno: 'cookieBannerFacoltativoUno', piu: 'cookieBannerFacoltativiPiu' },
    { category: ConsentCategory.Analytics, uno: 'cookieBannerStatisticaUno', piu: 'cookieBannerStatisticaPiu' },
    { category: ConsentCategory.Profiling, uno: 'cookieBannerProfilazioneUno', piu: 'cookieBannerProfilazionePiu' },
];

/** Le categorie con uno switch: quelle a consenso. */
type OptionalCategory = 'technicalOptional' | 'analytics' | 'profiling';

/** Una riga delle categorie nel banner e nel pannello: titolo e spiegazione, e lo switch se è a consenso (`key`).
 *  Senza `key` è la categoria tecnica, esente: solo dichiarata, col badge «Necessari». */
interface CategoryRow {
    key: OptionalCategory | null;
    needed: Signal<boolean>;
    titleKey: string;
    descriptionKey: string;
}

@Component({
    selector: 'app-cookie-banner',
    imports: [TranslatePipe, NgTemplateOutlet, PageDirective],
    templateUrl: './cookie-banner.component.html',
    styleUrl: './cookie-banner.component.scss',
    encapsulation: ViewEncapsulation.None
})
export class CookieBannerComponent {
    readonly cookieConsent = inject(CookieConsentService);
    readonly theme = inject(AppearanceService);
    private readonly translate = inject(TranslateService);
    private readonly pageMeta = inject(PageMetaService);
    private readonly document = inject(DOCUMENT);
    /** Pulsante di riapertura a schermo: consenso già dato, fuori dalla Cookie Policy (lì c'è il pannello). */
    readonly reopenVisible = computed(() => this.cookieConsent.responded() && !this.onCookiePolicy());
    /** Sulla Cookie Policy le preferenze sono nel pannello in cima alla pagina: niente barra né pulsante flottante. */
    protected readonly onCookiePolicy = computed(() =>
        ContestoSito.config.cookiePolicy != null && this.pageMeta.currentPageType() === ContestoSito.config.cookiePolicy);

    /** `'discreto'` (default): FAB di riapertura più piccolo del `.fab`
     *  standard. `'standard'`: stessa dimensione di `.fab` (es. `back-to-top`) — il LATO
     *  resta comunque opposto a `back-to-top` in entrambi i casi, apposta: stessa area di
     *  `inset-inline-end` raddoppierebbe la probabilità di sovrapporsi a un controllo di pagina.
     *  `DesignSystemPreset.fab.cookie`. */
    readonly reopenStandard = ContestoSito.config.aspetto.fab.cookie === 'standard';

    /**
     * Modalità pannello: invece del banner fisso in overlay, rende gli stessi controlli di consenso
     * come blocco in-flusso (es. in fondo alla Cookie Policy) sempre visibile — per gestire le
     * preferenze senza riaprire il banner. Default `false` = comportamento banner classico.
     */
    readonly panelMode = input<boolean>(false);
    readonly panelId = COOKIE_PANEL_ID;

    /** Consenso salvato, e se i toggle lo devono seguire: in modalità pannello, dopo una risposta
     *  (prima vale il default, tutto spento), anche quando cambia altrove (banner fisso). `accepted*`
     *  cambia solo al salvataggio, quindi le modifiche in corso non vengono toccate. */
    private readonly savedConsent = computed(() => ({
        sync: this.panelMode() && this.cookieConsent.responded(),
        technicalOptional: this.cookieConsent.technicalOptionalAccepted(),
        analytics: this.cookieConsent.analyticsAccepted(),
        profiling: this.cookieConsent.profilingAccepted(),
    }));

    /** Stato locale dei pending — inizializzati dal consenso già salvato, spenti alla prima apertura:
     *  TechnicalOptional è a consenso come Analytics/Profiling, e uno switch pre-attivato non è
     *  consenso valido (CGUE Planet49, C-673/17). */
    readonly pending: Readonly<Record<OptionalCategory, WritableSignal<boolean>>> = {
        technicalOptional: this.pendingFrom('technicalOptional'),
        analytics: this.pendingFrom('analytics'),
        profiling: this.pendingFrom('profiling'),
    };

    /** Le righe delle categorie, nell'ordine del banner: una categoria in più è una riga qui, non un blocco di markup. */
    readonly categories: readonly CategoryRow[] = [
        // Technical: esente da consenso (art. 122 Codice Privacy / 5.3 ePrivacy), solo dichiarata. Uno switch mentirebbe o
        // romperebbe il sito; un tecnico facoltativo va in TechnicalOptional.
        { key: null, needed: this.cookieConsent.hasTechnicalCategory, titleKey: 'tecniciCategoriaCookie', descriptionKey: 'tecniciDescrizioneCategoriaCookie' },
        // TechnicalOptional: Service Worker/PWA più i cookie di progetto della stessa categoria, un solo switch. Non indispensabile
        // al servizio richiesto, quindi a consenso esplicito.
        { key: 'technicalOptional', needed: this.cookieConsent.isTechnicalOptionalNeeded, titleKey: 'tecniciNonObbligatoriCategoriaCookie', descriptionKey: 'tecniciNonObbligatoriDescrizioneCategoriaCookie' },
        { key: 'analytics', needed: this.cookieConsent.isAnalyticsNeeded, titleKey: 'analyticsCategoriaCookie', descriptionKey: 'analyticsDescrizioneCategoriaCookie' },
        { key: 'profiling', needed: this.cookieConsent.isProfilingNeeded, titleKey: 'profilazioneCategoriaCookie', descriptionKey: 'profilazioneDescrizioneCategoriaCookie' },
    ];
    private readonly optionalCategories = this.categories.filter((c): c is CategoryRow & { key: OptionalCategory } => c.key !== null);

    /** Feedback "preferenze salvate" mostrato nel pannello dopo un salvataggio (nel banner non serve: sparisce). */
    readonly justSaved = signal(false);

    /** Barra fissa in fondo, presente finché manca una risposta (mai in modalità pannello). */
    private readonly barEl = viewChild<ElementRef<HTMLElement>>('barEl');
    /** Pulsante flottante di riapertura. */
    private readonly fabEl = viewChild<ElementRef<HTMLElement>>('fabEl');
    /** Dove va il focus al prossimo disegno: nella barra appena riaperta, o al pulsante flottante dopo la chiusura. */
    private readonly focusPending = signal<'bar' | 'fab' | null>(null);

    /** Altezza della barra (quella vera, per lo spazio da riservarle in fondo), la sua altezza naturale senza tetto (per decidere se
     *  sta nel flusso) e quella della finestra (px CSS: lo zoom del browser riduce la terza). Infinita prima della misura. */
    private readonly barHeight = signal(0);
    private readonly naturalHeight = signal(0);
    private readonly viewportHeight = signal(Number.POSITIVE_INFINITY);
    private readonly fixedLimit = computed(() => this.viewportHeight() * MAX_FIXED_VIEWPORT_SHARE);
    /** La barra, senza tetto, coprirebbe più della quota MAX_FIXED_VIEWPORT_SHARE della finestra: sta nel flusso in cima alla pagina,
     *  senza tetto d'altezza, e non copre niente (niente spazio da riservarle in fondo). Ci resta finché non scende sotto
     *  FIXED_RETURN_RATIO della quota. */
    readonly inFlow = linkedSignal<{ natural: number; limit: number }, boolean>({
        source: () => ({ natural: this.naturalHeight(), limit: this.fixedLimit() }),
        computation: ({ natural, limit }, prev) =>
            prev?.value === true ? natural > limit * FIXED_RETURN_RATIO : natural > limit,
    }).asReadonly();

    constructor() {
        if (!injectIsBrowser()) return;
        const destroyRef = inject(DestroyRef);
        afterRenderEffect(() => {
            const target = this.focusPending() === 'bar' ? this.barEl() : this.focusPending() === 'fab' ? this.fabEl() : undefined;
            if (!target) return;
            untracked(() => this.focusPending.set(null));
            target.nativeElement.focus();
        });
        // Altezza reale della barra → --cookieBarOffset su <html>: lo scroll-padding in fondo tiene il
        // focus fuori da sotto la barra (WCAG 2.4.11). Tolta quando la barra sparisce o sta nel flusso.
        const rootStyle = this.document.documentElement.style;
        effect((onCleanup) => {
            if (this.panelMode()) return;
            const el = this.barEl()?.nativeElement;
            if (!el) { this.barHeight.set(0); this.naturalHeight.set(0); return; }
            const measure = (): void => {
                this.barHeight.set(el.offsetHeight);
                this.naturalHeight.set(naturalBarHeight(el));
            };
            // La barra, e i blocchi dentro la shell: con la barra fissa al tetto, una tendina aperta fa crescere il contenuto senza
            // cambiare l'altezza della barra.
            const watched = [el, ...Array.from(el.querySelectorAll<HTMLElement>('.cookie-banner__content > *, .cookie-banner__actions'))];
            onCleanup(untracked(() => {
                measure();
                const stops = watched.map(w => observeSize(w, measure));
                return () => stops.forEach(stop => stop());
            }));
        });
        effect(() => {
            const h = this.barHeight();
            if (this.panelMode()) return;
            if (h > 0 && !this.inFlow()) rootStyle.setProperty('--cookieBarOffset', `${h}px`);
            else rootStyle.removeProperty('--cookieBarOffset');
        });
        afterNextRender(() => {
            const view = this.document.defaultView;
            const measure = (): void => this.viewportHeight.set(view?.innerHeight ?? Number.POSITIVE_INFINITY);
            measure();
            view?.addEventListener('resize', measure, { passive: true });   // lo zoom del browser è un resize
            destroyRef.onDestroy(() => view?.removeEventListener('resize', measure));
        });
        destroyRef.onDestroy(() => {
            if (!this.panelMode()) rootStyle.removeProperty('--cookieBarOffset');
        });
    }

    /** Un pending che parte dal consenso salvato e lo riprende quando `savedConsent.sync` lo chiede. */
    private pendingFrom(category: OptionalCategory) {
        return linkedSignal<ReturnType<typeof this.savedConsent>, boolean>({
            source: this.savedConsent,
            computation: (saved, prev) => prev === undefined || saved.sync ? saved[category] : prev.value,
        });
    }

    /** True se c'è almeno una categoria soggetta a consenso (TechnicalOptional/Analytics/Profiling):
     *  decide se mostrare "Salva scelte". Stessa formula di `CookieConsentService.isNeeded()`: anche un
     *  sito con la sola TechnicalOptional ha il suo Salva, accanto ad Accetta/Rifiuta tutto. */
    readonly hasDetailedCategories = computed(() => this.optionalCategories.some(c => c.needed()));

    /** Sempre "tutto/tutti", a prescindere dal numero di categorie attive: un'etichetta che
     *  cambia forma in base al conteggio confonde più di quanto chiarisca. */
    readonly rejectLabel = computed(() => this.translate.translate('rifiutaTuttiBannerCookie'));
    readonly acceptLabel = computed(() => this.translate.translate('accettaTuttiBannerCookie'));

    /** Chiave dell'avviso GPC: nomina solo le categorie che il segnale tiene davvero spente
     *  (`gpcOptedOut`); null se nessuna, e l'avviso non compare. */
    readonly gpcNoticeKey = computed(() => {
        const { analytics, profiling } = this.cookieConsent.gpcOptedOut();
        if (analytics && profiling) return 'gpcRilevatoBannerCookie';
        if (analytics) return 'gpcRilevatoAnalyticsBannerCookie';
        if (profiling) return 'gpcRilevatoProfilazioneBannerCookie';
        return null;
    });

    /** Il testo del primo livello, calcolato dalle voci attive (`CONSENT_MAP` e voci dell'Engine), mai scritto dal progetto: un testo
     *  a mano resta indietro alla prima voce aggiunta, e il banner direbbe meno di quello che il sito fa. Frasi brevi di `basic`, ognuna
     *  col suo compito e una chiave per il singolare e una per il plurale, scelte qui e messe in fila:
     *  1. apertura: i cookie tecnici e, col consenso, le categorie in uso con la loro finalità (Linee guida cookie del Garante,
     *     10/06/2021, §7.1: il primo livello dice se ci sono cookie di profilazione o altri strumenti di tracciamento e a cosa servono);
     *  2. i terzi che ricevono i dati, per nome;
     *  3. cosa fa la X (le scelte per categoria sono subito sotto, non serve dirlo);
     *  poi il link alla Cookie Policy, a parte (`policyPage`). Segue la lingua. */
    readonly bannerText = computed(() => {
        const lang = this.translate.currentLang();
        const t = (key: string, ...args: string[]): string => this.translate.translate(key, ...args);
        const count = (category: ConsentCategory): number => this.cookieConsent.entryCount(category);
        const consentiti = CONSENT_PHRASES
            .filter(p => this.cookieConsent.entryCount(p.category) > 0)
            .map(p => t(count(p.category) === 1 ? p.uno : p.piu));
        const tecnici = count(ConsentCategory.Technical);
        const frasi: string[] = [];
        if (consentiti.length > 0) {
            const elenco = joinList(lang, consentiti);
            frasi.push(tecnici === 0 ? t('cookieBannerAperturaSoloConsenso', elenco)
                : t(tecnici === 1 ? 'cookieBannerAperturaTecnicoUno' : 'cookieBannerAperturaTecniciPiu', elenco));
        }
        // Più fornitori il cui elenco supera MAX_ELENCO_TERZI caratteri non si nominano (uno solo sì, sempre): conta la lunghezza,
        // non il numero dei nomi, perché due nomi lunghi pesano quanto cinque corti. Per esteso, su un telefono la barra superava
        // l'altezza dello schermo e i bottoni finivano sotto la piega. Chi sono lo dice la Cookie Policy, a un link.
        const terzi = this.cookieConsent.thirdPartyProviders;
        const elencoTerzi = joinList(lang, terzi);
        if (terzi.length > 1 && elencoTerzi.length > MAX_ELENCO_TERZI) frasi.push(t('cookieBannerTerziMolti', String(terzi.length)));
        else if (terzi.length > 0) frasi.push(t(terzi.length === 1 ? 'cookieBannerTerzoUno' : 'cookieBannerTerziPiu', elencoTerzi));
        frasi.push(t('cookieBannerChiusura'));
        // La pagina Cookie Policy è quella valorizzata in `cookiePolicy` (site.ts), non un PageType nominato qui: il link passa
        // dal router con [appPage], che segue la lingua da sé.
        return { text: frasi.join(' '), policyPage: ContestoSito.config.cookiePolicy ?? null };
    });

    /** Riapre la barra dal pulsante flottante: i toggle ripartono dal consenso salvato, e la barra prende il focus, che
     *  altrimenti resterebbe sul pulsante (sparito con la riapertura) e ripartirebbe dall'inizio della pagina. */
    reopen(): void {
        const saved = this.savedConsent();
        for (const { key } of this.optionalCategories) this.pending[key].set(saved[key]);
        this.cookieConsent.reopen();
        this.reopened = true;
        this.focusPending.set('bar');
    }

    /** Barra riaperta dal pulsante flottante, con una scelta già salvata. */
    private reopened = false;

    /** La X. Alla prima visita vale «Rifiuta tutto» (Linee guida cookie del Garante: chiudere mantiene i default). Su una
     *  barra riaperta per guardare chiude e basta: le scelte restano quelle salvate, o la X ritirerebbe un consenso già dato. */
    close(): void {
        if (!this.reopened) { this.reject(); return; }
        const saved = this.savedConsent();
        for (const { key } of this.optionalCategories) this.pending[key].set(saved[key]);
        this.saveSelected();
    }

    /** Alla chiusura della barra il focus, se era dentro, va al pulsante flottante che compare al suo posto: senza,
     *  sparirebbe con la barra e ripartirebbe dall'inizio della pagina. */
    private returnFocusAfterClose(): void {
        const bar = this.barEl()?.nativeElement;
        if (this.panelMode() || !bar?.contains(this.document.activeElement)) return;
        this.focusPending.set('fab');
    }

    accept(): void {
        this.setAll(true);
        this.saveSelected();
    }

    reject(): void {
        this.setAll(false);
        this.saveSelected();
    }

    /** Ogni categoria a consenso in uso nel sito, accesa o spenta: quelle che il sito non usa restano come sono. */
    private setAll(value: boolean): void {
        for (const { key, needed } of this.optionalCategories) if (needed()) this.pending[key].set(value);
    }

    saveSelected(): void {
        this.reopened = false;
        this.returnFocusAfterClose();
        this.cookieConsent.saveSelected(this.pending.technicalOptional(), this.pending.analytics(), this.pending.profiling());
        this.justSaved.set(true);
    }

    /** Aggiorna un pending dallo switch e azzera il feedback di salvataggio (l'utente sta di nuovo modificando). */
    setPending(category: OptionalCategory, event: Event): void {
        this.pending[category].set((event.target as HTMLInputElement).checked);
        this.justSaved.set(false);
    }
}
