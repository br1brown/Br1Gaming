import { Component, DestroyRef, ElementRef, ViewEncapsulation, afterRenderEffect, computed, effect, inject, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { CookieConsentService } from '../../services/cookie-consent.service';
import { AppearanceService } from '../../services/appearance.service';
import { TranslateService } from '../../services/translate.service';
import { PageMetaService } from '../../services/page-meta.service';
import { ContestoSito } from '../../../../site';
import { MarkdownLitePipe } from '../../pipes/markdown-lite.pipe';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { injectIsBrowser } from '../../utils/platform';
import { observeHeight } from '../../utils/element-height';

/** Id del pannello delle preferenze nella Cookie Policy: chiusa la barra su quella pagina, il focus va lì. */
const COOKIE_PANEL_ID = 'preferenze-cookie';

@Component({
    selector: 'app-cookie-banner',
    imports: [TranslatePipe, MarkdownLitePipe, NgTemplateOutlet],
    templateUrl: './cookie-banner.component.html',
    styleUrl: './cookie-banner.component.scss',
    encapsulation: ViewEncapsulation.None
})
export class CookieBannerComponent {
    readonly cookieConsent = inject(CookieConsentService);
    readonly theme = inject(AppearanceService);
    private readonly translate = inject(TranslateService);
    private readonly pageMeta = inject(PageMetaService);
    /** Pulsante di riapertura a schermo: consenso già dato, fuori dalla Cookie Policy (lì c'è il pannello). */
    readonly reopenVisible = computed(() => this.cookieConsent.responded() && !this.onCookiePolicy());
    /** Sulla Cookie Policy le preferenze sono nel pannello della pagina, non nel pulsante flottante. */
    private readonly onCookiePolicy = computed(() =>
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
    readonly pendingTechnicalOptional = this.pendingFrom('technicalOptional');
    readonly pendingAnalytics = this.pendingFrom('analytics');
    readonly pendingProfiling = this.pendingFrom('profiling');

    /** Feedback "preferenze salvate" mostrato nel pannello dopo un salvataggio (nel banner non serve: sparisce). */
    readonly justSaved = signal(false);

    /** Barra fissa in fondo, presente finché manca una risposta (mai in modalità pannello). */
    private readonly barEl = viewChild<ElementRef<HTMLElement>>('barEl');
    /** Pulsante flottante di riapertura. */
    private readonly fabEl = viewChild<ElementRef<HTMLElement>>('fabEl');
    /** Dove va il focus al prossimo disegno: nella barra appena riaperta, o al pulsante flottante dopo la chiusura. */
    private readonly focusPending = signal<'bar' | 'fab' | null>(null);

    constructor() {
        if (!injectIsBrowser()) return;
        afterRenderEffect(() => {
            const target = this.focusPending() === 'bar' ? this.barEl() : this.focusPending() === 'fab' ? this.fabEl() : undefined;
            if (!target) return;
            untracked(() => this.focusPending.set(null));
            target.nativeElement.focus();
        });
        // Altezza reale della barra → --cookieBarOffset su <html>: lo scroll-padding in fondo tiene il
        // focus fuori da sotto la barra (WCAG 2.4.11). Tolta quando la barra sparisce.
        const rootStyle = document.documentElement.style;
        effect((onCleanup) => {
            if (this.panelMode()) return;
            const el = this.barEl()?.nativeElement;
            if (!el) { rootStyle.removeProperty('--cookieBarOffset'); return; }
            onCleanup(untracked(() => observeHeight(el, h => rootStyle.setProperty('--cookieBarOffset', `${h}px`))));
        });
        inject(DestroyRef).onDestroy(() => {
            if (!this.panelMode()) rootStyle.removeProperty('--cookieBarOffset');
        });
    }

    /** Un pending che parte dal consenso salvato e lo riprende quando `savedConsent.sync` lo chiede. */
    private pendingFrom(category: 'technicalOptional' | 'analytics' | 'profiling') {
        return linkedSignal<ReturnType<typeof this.savedConsent>, boolean>({
            source: this.savedConsent,
            computation: (saved, prev) => prev === undefined || saved.sync ? saved[category] : prev.value,
        });
    }

    /** True se c'è almeno una categoria soggetta a consenso (TechnicalOptional/Analytics/Profiling):
     *  decide se mostrare "Salva scelte". Stessa formula di `CookieConsentService.isNeeded()`: anche un
     *  sito con la sola TechnicalOptional ha il suo Salva, accanto ad Accetta/Rifiuta tutto. */
    readonly hasDetailedCategories = computed(() =>
        this.cookieConsent.isTechnicalOptionalNeeded() || this.cookieConsent.isAnalyticsNeeded() || this.cookieConsent.isProfilingNeeded()
    );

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

    readonly bannerText = computed(() => {
        // La pagina Cookie Policy è quella valorizzata in `cookiePolicy` (site.ts), non un
        // PageType nominato qui: l'Engine resta agnostico ai nomi.
        const cookiePage = ContestoSito.config.cookiePolicy;
        const path = (cookiePage != null ? ContestoSito.getPath(cookiePage, this.translate.currentLang()) : null) ?? '';
        return this.translate.translate('introBannerCookie', path);
    });

    /** Riapre la barra dal pulsante flottante: i toggle ripartono dal consenso salvato, e la barra prende il focus, che
     *  altrimenti resterebbe sul pulsante (sparito con la riapertura) e ripartirebbe dall'inizio della pagina. */
    reopen(): void {
        this.pendingTechnicalOptional.set(this.cookieConsent.technicalOptionalAccepted());
        this.pendingAnalytics.set(this.cookieConsent.analyticsAccepted());
        this.pendingProfiling.set(this.cookieConsent.profilingAccepted());
        this.cookieConsent.reopen();
        this.focusPending.set('bar');
    }

    /** Alla chiusura della barra il focus, se era dentro, va al pulsante flottante che compare al suo posto, o sulla
     *  Cookie Policy al pannello delle preferenze: senza, sparirebbe con la barra e ripartirebbe dall'inizio della pagina. */
    private returnFocusAfterClose(): void {
        const bar = this.barEl()?.nativeElement;
        if (this.panelMode() || !bar?.contains(document.activeElement)) return;
        if (this.onCookiePolicy()) queueMicrotask(() => document.getElementById(COOKIE_PANEL_ID)?.focus());
        else this.focusPending.set('fab');
    }

    accept(): void {
        if (this.cookieConsent.isTechnicalOptionalNeeded()) this.pendingTechnicalOptional.set(true);
        if (this.cookieConsent.isAnalyticsNeeded()) this.pendingAnalytics.set(true);
        if (this.cookieConsent.isProfilingNeeded()) this.pendingProfiling.set(true);
        this.saveSelected();
    }

    reject(): void {
        if (this.cookieConsent.isTechnicalOptionalNeeded()) this.pendingTechnicalOptional.set(false);
        if (this.cookieConsent.isAnalyticsNeeded()) this.pendingAnalytics.set(false);
        if (this.cookieConsent.isProfilingNeeded()) this.pendingProfiling.set(false);
        this.saveSelected();
    }

    saveSelected(): void {
        this.returnFocusAfterClose();
        this.cookieConsent.saveSelected(
            this.pendingTechnicalOptional(),
            this.pendingAnalytics(),
            this.pendingProfiling(),
        );
        this.justSaved.set(true);
    }

    /** Aggiorna un pending e azzera il feedback di salvataggio (l'utente sta di nuovo modificando). */
    setPending(category: 'technicalOptional' | 'analytics' | 'profiling', value: boolean): void {
        if (category === 'technicalOptional') this.pendingTechnicalOptional.set(value);
        else if (category === 'analytics') this.pendingAnalytics.set(value);
        else this.pendingProfiling.set(value);
        this.justSaved.set(false);
    }
}
