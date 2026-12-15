import { Component, DOCUMENT, DestroyRef, Directive, ElementRef, Injector, Renderer2, REQUEST, afterNextRender, computed, effect, inject, input, isDevMode, signal, viewChild } from '@angular/core';
import { AssetDirective } from '../../directives/asset.directive';
import { NuovaSchedaDirective } from '../../directives/new-tab.directive';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { CookieConsentService } from '../../services/cookie-consent.service';
import { CONSENT_MAP } from '../../../services/consent-registry';
import { ConsentCategory, type ConsentEntry } from '../../services/cookie/cookie-type';
import { SSR_FRONTEND_ORIGIN } from '../../services/page-meta.service';
import { IconComponent } from '../icon/icon.component';
import { brandColors } from '../social-link/social-networks';
import { EMBED_MAX_HEIGHT, EMBED_MIN_HEIGHT, EMBED_PROVIDERS, resolveEmbed, type EmbedProvider, type EmbedSizeMessage, type EmbedSource } from './embed';
import { injectHydrated, injectIsBrowser } from '../../utils/platform';
import { tryParseUrl } from '../../utils/url-parse';
import { entriesCoverFrame } from '../../legal/consent-hosts';

// Un solo ascolto per pagina, non uno per istanza: gli host bloccati dalla CSP si segnalano una volta ciascuno.
const warnedHosts = new Set<string>();
let cspListening = false;

/** Dopo quante modifiche d'altezza in quanti millisecondi si smette di ascoltare un frame: uno che reagisce all'altezza ricevuta crescerebbe fino al tetto. */
const SIZE_BRAKE_CHANGES = 30;
const SIZE_BRAKE_WINDOW_MS = 10_000;
/** Variazioni sotto questa soglia (px) si ignorano. */
const SIZE_MIN_DELTA = 2;

/** I permessi e l'indirizzo dell'iframe, scritti nell'ordine giusto: Angular non ammette un binding su `sandbox` o `allow` di un `<iframe>`, e `sandbox` deve esserci prima di `src`.
 *  L'indirizzo arriva già verificato da `resolveEmbed`: è una stringa `https:`, non passa dal sanitizer. */
@Directive({ selector: 'iframe[appEmbedFrame]' })
export class EmbedFrameDirective {
    private readonly iframe = inject<ElementRef<HTMLIFrameElement>>(ElementRef).nativeElement;
    private readonly renderer = inject(Renderer2);

    readonly appEmbedFrame = input.required<string>();
    readonly frameSandbox = input.required<string>();
    readonly frameAllow = input.required<string>();

    constructor() {
        effect(() => {
            // Riscrivere lo stesso `src` fa ricaricare il frame: si scrive solo ciò che è cambiato.
            const set = (name: string, value: string): void => { if (this.iframe.getAttribute(name) !== value) this.renderer.setAttribute(this.iframe, name, value); };
            set('sandbox', this.frameSandbox());
            set('allow', this.frameAllow());
            set('referrerpolicy', 'strict-origin-when-cross-origin');
            set('src', this.appEmbedFrame());
        });
    }
}

/** Un contenuto di terzi descritto da un `EmbedSource`. Le voci di `CONSENT_MAP` che cita (`consent`) devono dichiarare l'host del frame in `csp['frame-src']`,
 *  col fornitore e il paese dei server: senza, non si disegna niente (in sviluppo un errore in console dice quale voce scrivere). Con una categoria di consenso: prima
 *  una facade senza richieste a terzi, poi il frame al clic su «Carica» o da solo, dopo l'idratazione, con la categoria accettata; il clic vale per quel contenuto,
 *  non per l'istanza. Con sole voci `Technical` (un collegamento senza archiviazione, `storage: 'none'`) il frame si carica subito. Un oggetto non valido non disegna niente. */
@Component({
    selector: 'app-embed',
    imports: [AssetDirective, EmbedFrameDirective, IconComponent, TranslatePipe, NuovaSchedaDirective],
    host: { class: 'd-block' },
    template: `
        @if (resolved(); as r) {
            <!-- Proporzione e altezza del player valgono sul frame. La facade le prende come minimo (--embed-ratio, --embed-height) e cresce col suo testo. -->
            <div class="embed rounded-4 overflow-hidden" [class.embed--facade]="!loaded()"
                 [style.aspect-ratio]="loaded() ? ratio() : null" [style.height.px]="loaded() ? height() : null"
                 [style.--embed-ratio]="loaded() ? null : ratio()" [style.--embed-height.px]="loaded() ? null : height()"
                 [attr.data-embed-provider]="r.key || null">
                @if (loaded()) {
                    <iframe #frame class="w-100 h-100 border-0" [appEmbedFrame]="r.embedUrl" [frameSandbox]="sandboxText()" [frameAllow]="allowText()" [title]="source().title" loading="lazy"></iframe>
                } @else {
                    <div class="embed__facade card h-100 border">
                        <div class="card-body embed__body d-flex gap-3">
                            @if (source().cover) {
                                <img [appAsset]="source().cover!" [appAssetWidth]="125" alt="" aria-hidden="true" class="embed__cover rounded-3 flex-shrink-0">
                            } @else {
                                <app-icon [glyph]="r.glyph" [color]="brand().color" [glyphColor]="brand().fg" shape="rounded" animation="none" />
                            }
                            <div class="flex-grow-1 min-w-0">
                                <p class="fw-semibold mb-0 text-break">{{ source().title }}</p>
                                @if (source().subtitle) { <p class="small text-body-secondary mb-1 text-break">{{ source().subtitle }}</p> }
                                <p class="small text-body-secondary mb-2">{{ 'embedAvviso' | translate: r.label }}
                                    @if (r.privacyUrl) { <a [href]="r.privacyUrl" appNuovaScheda>{{ 'embedPrivacy' | translate: r.label }}</a> }</p>
                                <div class="d-flex flex-wrap align-items-center gap-2">
                                    <button type="button" class="btn btn-primary btn-touch" (click)="load()">
                                        <i class="fa-solid fa-circle-play me-1" aria-hidden="true"></i>{{ 'embedCarica' | translate }}<span class="visually-hidden">: {{ source().title }}</span>
                                    </button>
                                    <a class="btn btn-link btn-touch" [href]="r.openUrl" appNuovaScheda>{{ 'embedApriSu' | translate: r.label }}</a>
                                </div>
                            </div>
                        </div>
                    </div>
                }
            </div>
            @if (loaded()) {
                <!-- Un frame che mostra un errore (profilo privato, X-Frame-Options) non lo dice al componente: la via d'uscita resta sempre raggiungibile. -->
                <p class="small mb-0 mt-1 text-end"><a [href]="r.openUrl" appNuovaScheda>{{ 'embedApriSu' | translate: r.label }}</a></p>
            }
        }
    `,
    styles: `
        .embed { background: var(--bs-tertiary-bg); }
        /* Facade: alta almeno quanto il player (lo spessore con la proporzione sta nella stessa cella), mai più larga del
           contenitore. L'altezza minima sta solo qui: insieme ad aspect-ratio diventerebbe una larghezza minima
           (12rem × 16/9 = 341px su uno schermo da 320), quindi il frame caricato ha la proporzione e nessun minimo. */
        .embed--facade { display: grid; grid-template-columns: minmax(0, 1fr); min-height: max(12rem, var(--embed-height, 0px)); container-type: inline-size; }
        .embed--facade::before { content: ''; grid-area: 1 / 1; aspect-ratio: var(--embed-ratio, auto); }
        .embed--facade > .embed__facade { grid-area: 1 / 1; }
        /* Icona accanto al testo solo se il riquadro è largo abbastanza: conta la sua larghezza, non quella dello schermo
           (una colonna stretta su desktop è stretta come un telefono). */
        .embed__body { flex-direction: column; }
        @container (min-width: 30rem) { .embed__body { flex-direction: row; align-items: center; } }
        .embed__cover { width: 125px; height: auto; max-width: 40%; }
        .embed__facade { border-radius: inherit; }
    `,
})
export class EmbedComponent {
    private readonly consent = inject(CookieConsentService);
    private readonly document = inject(DOCUMENT);
    private readonly injector = inject(Injector);
    private readonly isBrowser = injectIsBrowser();
    private readonly ssrOrigin = inject(SSR_FRONTEND_ORIGIN, { optional: true });

    /** Cosa incorporare e come presentarlo: vedi {@link EmbedSource}. */
    readonly source = input.required<EmbedSource>();
    /** I provider fra cui cercare un `provider` dato per chiave: di serie i cinque dell'Engine; per un provider proprio nominato da una chiave (arriva da un contenuto) si passa `{ ...EMBED_PROVIDERS, mio }`. */
    readonly providers = input<Readonly<Record<string, EmbedProvider>>>(EMBED_PROVIDERS);
    /** I permessi (`sandbox`) del frame al posto di quelli di serie. Sono del codice che scrive il template, mai di un contenuto: chi li allarga ne risponde.
     *  Con `allow-scripts` e `allow-same-origin` insieme un frame della stessa origine toglierebbe da sé la sandbox: per questo un frame del sito si rifiuta. */
    readonly sandbox = input<string | null>(null);
    /** L'attributo `allow` del frame al posto di quello di serie. Non può superare la Permissions-Policy della pagina (`security-headers.override.json`). */
    readonly allow = input<string | null>(null);
    /** Come il frame comunica la propria altezza, per un `frame` senza provider (un provider lo porta già). */
    readonly sizeMessage = input<EmbedSizeMessage | null>(null);
    /** Limiti dell'altezza misurata (px). */
    readonly minHeight = input(EMBED_MIN_HEIGHT);
    readonly maxHeight = input(EMBED_MAX_HEIGHT);

    private readonly request = inject(REQUEST, { optional: true });

    // Nel browser l'origine del sito è quella della pagina; sul server quella configurata, o in sua assenza quella della richiesta
    // (così server e browser decidono allo stesso modo anche in sviluppo). Senza nessuna delle due un `frame` non si disegna.
    private readonly siteOrigin = computed(() => {
        if (this.isBrowser) return this.document.location?.origin ?? null;
        return tryParseUrl(this.ssrOrigin)?.origin ?? tryParseUrl(this.request?.url)?.origin ?? null;
    });

    /** L'embed che passa i controlli di `resolveEmbed`, prima della copertura del registro. */
    private readonly candidate = computed(() => resolveEmbed(this.source(), this.providers(), { siteOrigin: this.siteOrigin(), maxHeight: this.maxHeight() }));
    /** Le voci citate da `consent` che il registro ha. */
    private readonly citedEntries = computed<readonly ConsentEntry[]>(() => {
        const registry = CONSENT_MAP as Readonly<Record<string, ConsentEntry>>;
        return (this.candidate()?.consent ?? []).filter(key => Object.hasOwn(registry, key)).map(key => registry[key]);
    });
    /** Il frame è coperto dalla mappatura: una voce citata ne dichiara l'host in `frame-src`, quindi la CSP lo ammette e la Privacy dice chi
     *  lo fornisce, dove vanno i dati e su che base. Un embed non coperto non si disegna. */
    private readonly covered = computed(() => {
        const r = this.candidate();
        const host = r ? tryParseUrl(r.embedUrl)?.hostname : null;
        return !!host && entriesCoverFrame(this.citedEntries(), host);
    });
    protected readonly resolved = computed(() => this.covered() ? this.candidate() : null);
    protected readonly brand = computed(() => brandColors(this.resolved()?.key ?? ''));
    protected readonly sandboxText = computed(() => this.sandbox() ?? this.resolved()?.sandbox ?? '');
    protected readonly allowText = computed(() => this.allow() ?? this.resolved()?.allow ?? '');
    private readonly sizeConfig = computed(() => this.sizeMessage() ?? this.resolved()?.sizeMessage ?? null);
    /** L'indirizzo dell'iframe: una stringa, quindi un `source` nuovo ma identico non fa ricaricare il frame. */
    private readonly frameUrl = computed(() => this.resolved()?.embedUrl ?? null);

    private readonly frame = viewChild<ElementRef<HTMLIFrameElement>>('frame');
    /** L'indirizzo per cui chi legge ha premuto «Carica»: il clic vale per quel contenuto, non per l'istanza. */
    private readonly clickedFor = signal<string | null>(null);
    // Il server non conosce il consenso: la prima disegnata (server e idratazione) è sempre la facade, poi si guarda il consenso.
    private readonly hydrated = injectHydrated();
    /** Le categorie da cui dipende il frame, ricavate dalle sue voci di `CONSENT_MAP`: una voce che cambia categoria la cambia per ogni embed che la cita.
     *  `null` = iframe diretto (sole voci `Technical`). Con una voce sconosciuta alle categorie delle voci note si aggiunge quella di
     *  ripiego, e il frame non è mai diretto: una chiave scritta male non toglie un consenso che le altre voci chiedono. */
    private readonly gate = computed<{ categories: readonly ConsentCategory[]; unknownKeys: readonly string[]; fallback: boolean } | null>(() => {
        const r = this.candidate();
        if (!r) return null;
        const registry = CONSENT_MAP as Readonly<Record<string, ConsentEntry>>;
        const unknownKeys = (r.consent ?? []).filter(key => !Object.hasOwn(registry, key));
        const categories = [...new Set(this.citedEntries().map(e => e.category))];
        if (r.consent === null || unknownKeys.length > 0) {
            return { categories: [...new Set([...categories, r.fallbackCategory])], unknownKeys, fallback: true };
        }
        return categories.every(c => c === ConsentCategory.Technical) ? null : { categories, unknownKeys, fallback: false };
    });
    private readonly autoloaded = computed(() => {
        const gate = this.gate();
        return this.hydrated() && !!gate && gate.categories.every(category => this.consent.isCategoryAccepted(category));
    });
    /** Sole voci `Technical`: niente da autorizzare, il frame c'è subito. */
    protected readonly loaded = computed(() => {
        const r = this.resolved();
        return !!r && (this.gate() === null || this.clickedFor() === r.embedUrl || this.autoloaded());
    });

    /** L'altezza comunicata dal frame, per l'indirizzo che l'ha mandata. */
    protected readonly measured = computed(() => {
        const m = this.measuredFor();
        return m && m.url === this.frameUrl() ? m.height : null;
    });
    private readonly measuredFor = signal<{ url: string; height: number } | null>(null);
    protected readonly height = computed(() => this.measured() ?? this.resolved()?.height ?? null);
    protected readonly ratio = computed(() => (this.measured() !== null ? null : this.resolved()?.ratio ?? null));

    private sizeChanges: number[] = [];
    private sizeBraked = false;
    private pendingHeight = 0;
    private rafId = 0;

    constructor() {
        if (this.isBrowser) {
            const view = this.document.defaultView;
            const onMessage = (event: MessageEvent): void => this.onSizeMessage(event);
            view?.addEventListener('message', onMessage);
            inject(DestroyRef).onDestroy(() => { view?.removeEventListener('message', onMessage); if (this.rafId) cancelAnimationFrame(this.rafId); });
            // Un altro contenuto riparte da zero: altezza, freno e conteggio.
            effect(() => { this.frameUrl(); this.sizeBraked = false; this.sizeChanges = []; });
        }
        effect(() => { if (isDevMode()) this.devChecks(); });
        if (this.isBrowser && isDevMode()) this.listenForCspBlocks();
    }

    /** Il clic su «Carica»: da qui il frame è caricato, per questo contenuto; il focus passa all'iframe appena c'è. */
    protected load(): void {
        this.clickedFor.set(this.frameUrl());
        afterNextRender(() => this.frame()?.nativeElement.focus(), { injector: this.injector });
    }

    /** Un messaggio d'altezza: solo dall'origine dichiarata, solo dal proprio iframe, solo un numero finito, limitato e non troppo spesso. */
    private onSizeMessage(event: MessageEvent): void {
        const config = this.sizeConfig();
        const frameWindow = this.frame()?.nativeElement.contentWindow;
        if (!config || !frameWindow || this.sizeBraked) return;
        if (event.origin !== config.origin || event.source !== frameWindow) return;
        let value: number | null;
        try { value = config.read(event.data); } catch { return; }
        if (typeof value !== 'number' || !Number.isFinite(value)) return;
        const next = Math.round(Math.min(Math.max(value, this.minHeight()), this.maxHeight()));
        const current = this.height();
        if (current !== null && Math.abs(next - current) < SIZE_MIN_DELTA) return;

        const now = Date.now();
        this.sizeChanges = this.sizeChanges.filter(t => now - t < SIZE_BRAKE_WINDOW_MS);
        this.sizeChanges.push(now);
        if (this.sizeChanges.length > SIZE_BRAKE_CHANGES) {
            this.sizeBraked = true;
            if (isDevMode()) console.warn('[app-embed] il frame cambia altezza di continuo: si smette di ascoltarlo (forse reagisce all\'altezza che riceve).', this.source());
            return;
        }
        // Una sola applicazione per disegno, con l'ultimo valore arrivato.
        this.pendingHeight = next;
        if (this.rafId) return;
        this.rafId = requestAnimationFrame(() => {
            this.rafId = 0;
            const url = this.frameUrl();
            if (url) this.measuredFor.set({ url, height: this.pendingHeight });
        });
    }

    /** Solo sviluppo: ciò che il compilatore non vede, dichiarato male o in contrasto con la configurazione del sito. */
    private devChecks(): void {
        const r = this.candidate();
        if (!r) {
            console.warn('[app-embed] contenuto non valido: provider sconosciuto, id non valido, indirizzo non https, di troppo lunghezza o della stessa origine del sito, host fuori dalla lista del provider. Non si disegna niente.', this.source());
            return;
        }
        if (!this.covered()) {
            const host = tryParseUrl(r.embedUrl)?.hostname ?? r.embedUrl;
            console.error(`[app-embed] "${r.label}": nessuna voce citata in consent (${(r.consent ?? []).join(', ') || 'nessuna'}) dichiara l'host ${host} in csp["frame-src"] di CONSENT_MAP. ` +
                `Non si disegna niente: scrivi in consent-registry.ts la voce del servizio con csp: { 'frame-src': ['https://${host}'] }, provider, providerCountry ` +
                '(e transferSafeguard fuori dallo SEE), e citala nell\'embed: la Privacy dice così chi riceve i dati e dove vanno.', this.source());
            return;
        }
        const gate = this.gate();
        if (gate?.unknownKeys.length) {
            console.warn(`[app-embed] "${r.label}": voci di consent che CONSENT_MAP non ha (${gate.unknownKeys.join(', ')}): si usa ${ConsentCategory[r.fallbackCategory]}. Registrale in consent-registry.ts.`, this.source());
        } else if (r.consentFallback) {
            console.warn(`[app-embed] "${r.label}": consent assente o non valido (serve un elenco non vuoto di chiavi di CONSENT_MAP): si usa ${ConsentCategory[r.fallbackCategory]}.`, this.source());
        }
        if (gate === null && r.provider && r.provider.category !== ConsentCategory.Technical) {
            console.warn(`[app-embed] "${r.label}": le voci citate sono tutte Technical, ma il provider di solito imposta cookie (${ConsentCategory[r.provider.category]}). L'iframe si carica subito: verifica che per questo contenuto sia vero.`);
        }
        // Con le voci dichiarate la categoria esiste per costruzione; solo il ripiego può puntare a una categoria che nessuna voce copre.
        if (gate?.fallback) {
            const covered = r.fallbackCategory === ConsentCategory.Analytics ? this.consent.isAnalyticsNeeded()
                : r.fallbackCategory === ConsentCategory.Profiling ? this.consent.isProfilingNeeded()
                : r.fallbackCategory === ConsentCategory.TechnicalOptional ? this.consent.isTechnicalOptionalNeeded()
                : true;
            if (!covered) {
                console.warn(`[app-embed] "${r.label}" dipende dalla categoria di ripiego ${ConsentCategory[r.fallbackCategory]}, ma nessuna voce di CONSENT_MAP la copre: il banner non mostra l'interruttore, la categoria non diventa mai accettata e il frame non parte da solo, nemmeno dopo «Accetta tutto». Dichiara le voci del frame in "consent".`);
            }
        }
        if (this.sizeConfig() && !this.sandboxText().split(/\s+/).includes('allow-same-origin')) {
            console.warn(`[app-embed] "${r.label}": con un sandbox senza allow-same-origin l'origine dei messaggi è "null" e l'altezza dal frame non funziona.`);
        }
    }

    /** In sviluppo: se la CSP blocca l'host del player, dice quale riga aggiungere a `frame-src` invece di lasciare un riquadro vuoto. */
    private listenForCspBlocks(): void {
        if (cspListening) return;
        cspListening = true;
        this.document.addEventListener('securitypolicyviolation', event => {
            if (!event.violatedDirective.startsWith('frame-src') && !event.violatedDirective.startsWith('child-src')) return;
            const host = tryParseUrl(event.blockedURI)?.origin;
            if (!host) return;
            if (warnedHosts.has(host)) return;
            warnedHosts.add(host);
            console.warn(`[app-embed] la CSP ha bloccato ${host}: dichiaralo in csp["frame-src"] della voce del servizio in CONSENT_MAP (consent-registry.ts).`);
        });
    }
}
