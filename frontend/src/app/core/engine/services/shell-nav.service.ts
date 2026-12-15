import { ApplicationRef, computed, EnvironmentInjector, inject, Injectable, InjectionToken, linkedSignal, resource, runInInjectionContext, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, map, take, timeout, of } from 'rxjs';
import type { PageType } from '../../../site';
import { ContestoSito } from '../../../site';
import {
    createFooterSectionBuilder,
    createNavSectionBuilder,
    defaultFooterCopyright,
    defaultFooterResolver,
    defaultLegalStripResolver,
    resolveFooterItems,
    resolveNavItems,
    validateFooterBreadth,
    validateFooterDepth,
    validateNavDepth,
    type FooterEntry,
    type NavLink,
    type PageInfoLookup,
    type RawFooterEntry,
    type RawNavItem,
    type ShellNavContext,
    type ShellNavResolver,
} from '../shell-nav';
import { TranslateService } from './translate.service';
import { SessionStateService } from './session-state.service';
import { IdentityService } from './identity.service';
import { LocalizationService } from './localization.service';
import type { Identity } from '../dto/identity.dto';
import { injectIsBrowser } from '../utils/platform';

/** Sorgente delle voci di header/footer per questo sito, sovrascrivibile via DI per collegarle a un'API invece che a una dichiarazione statica. Default: nessuna voce, innocuo per chi non fornisce nulla. */
export const SHELL_NAV_RESOLVER = new InjectionToken<ShellNavResolver>('SHELL_NAV_RESOLVER', {
    providedIn: 'root',
    factory: () => ({}),
});

/** Oltre questo tempo la navigazione non aspetta più header e footer: meglio una pagina col menu vuoto che una rotella infinita. */
const SHELL_READY_TIMEOUT_MS = 5000;

/** Ciò da cui dipende il guscio: cambia una di queste e si ricompone, una volta. */
interface ShellKey { lang: string; loggedIn: boolean; identity: Identity | null }

interface ShellState {
    lang: string | null;
    header: NavLink[];
    footer: FooterEntry[];
    brandIcon: string;
    legalStrip: NavLink[];
    footerCopyright: string;
}

/** Voci di header/footer e icona di brand, condivise da NavbarComponent/FooterComponent: un `resource` sulla chiave
 *  (lingua, login, identità), che scarta da sé un giro superato da uno più nuovo. Nel browser non rifà le richieste del
 *  server: le risposte (identità, API del menu) arrivano dalla cache HTTP di Angular. */
@Injectable({ providedIn: 'root' })
export class ShellNavService {
    private readonly resolver = inject(SHELL_NAV_RESOLVER);
    private readonly translate = inject(TranslateService);
    private readonly sessionState = inject(SessionStateService);
    private readonly identityService = inject(IdentityService);
    private readonly localization = inject(LocalizationService);
    // Il resolver del progetto gira in questo contesto, ma solo fino al primo await: un `inject()` dopo lancia NG0203.
    private readonly injector = inject(EnvironmentInjector);

    /** Il login entra nella chiave solo dopo l'idratazione: l'HTML del server è sempre da ospite, e il primo render del
     *  browser deve coincidere con lui. */
    private readonly sessionVisible = signal(false);

    private readonly key = computed<ShellKey | undefined>(() =>
        // Si aspettano il primo catalogo (prima le voci tradotte resterebbero chiavi nude) e l'identità: comporre prima
        // e poi ricomporre farebbe comparire i suoi gruppi in un secondo momento.
        !this.translate.catalogLoaded() || this.identityService.loading() ? undefined : {
            lang: this.translate.currentLang(),
            loggedIn: this.sessionVisible() && this.sessionState.isLoggedIn(),
            identity: this.identityService.identity(),
        });

    private readonly composed = resource({ params: () => this.key(), loader: ({ params }) => this.compose(params) });

    /** L'ultimo guscio composto: mentre se ne compone uno nuovo resta a schermo quello di prima, mai un menu vuoto. */
    private readonly state = linkedSignal<ShellState | undefined, ShellState>({
        source: () => this.composed.hasValue() ? this.composed.value() : undefined,
        computation: (next, previous) => next ?? previous?.value ?? this.initialState(),
    });

    readonly header = computed(() => this.state().header);
    readonly footer = computed(() => this.state().footer);
    readonly brandIcon = computed(() => this.state().brandIcon);
    readonly legalStrip = computed(() => this.state().legalStrip);
    readonly footerCopyright = computed(() => this.state().footerCopyright);

    private readonly ready$ = toObservable(computed(() =>
        this.composed.hasValue() && !this.composed.isLoading() ? this.composed.value()?.lang ?? null : null));

    constructor() {
        if (injectIsBrowser()) {
            // Non `injectHydrated()` (che segue il primo `afterNextRender`): il guscio si compone in modo asincrono (catalogo,
            // identità), e il suo HTML va idratato con la chiave da ospite. `whenStable` aspetta che l'app sia stabile, cioè
            // idratazione e compiti in sospeso finiti: solo allora la chiave può cambiare senza una discrepanza col server.
            void inject(ApplicationRef).whenStable().then(() => this.sessionVisible.set(true));
        }
    }

    /** Si risolve quando il guscio di `lang` è composto, o dopo `SHELL_READY_TIMEOUT_MS`. */
    ready(lang: string): Promise<void> {
        return firstValueFrom(this.ready$.pipe(
            filter(composedLang => composedLang === lang),
            take(1),
            map(() => undefined),
            timeout({
                first: SHELL_READY_TIMEOUT_MS,
                with: () => {
                    console.error(`[ShellNavService] Header e footer per "${lang}" non pronti dopo ${SHELL_READY_TIMEOUT_MS} ms: la pagina parte senza aspettarli.`);
                    return of(undefined);
                },
            }),
        ));
    }

    /** Ricompone header e footer con la chiave attuale: per le voci che vengono da un'API, dopo che i loro dati sono cambiati.
     *  Fino al nuovo guscio resta a schermo quello di prima. */
    refresh(): void {
        this.composed.reload();
    }

    private readonly getPath = (type: PageType, lang: string): string | null => ContestoSito.getPath(type, lang);
    /** Una pagina senza titolo (la home, che nel `<title>` mostra solo il nome del sito) entra nei menu col nome del sito:
     *  mai un link senza testo. */
    private readonly getPageInfo: PageInfoLookup = (type, lang) => {
        const info = ContestoSito.getPageInfo(type, lang);
        return info && !info.title.trim() ? { ...info, title: ContestoSito.config.appName, titoloTesto: true } : info;
    };

    private initialState(): ShellState {
        // La fascia di serie è sincrona: c'è già prima che il guscio sia composto.
        const lang = this.translate.currentLang();
        const raw: RawNavItem[] = [];
        defaultLegalStripResolver(createNavSectionBuilder(raw), this.context(lang, null));
        return { lang: null, header: [], footer: [], brandIcon: 'favIcon', legalStrip: resolveNavItems(raw, this.getPageInfo, lang), footerCopyright: this.defaultCopyright() };
    }

    private context(lang: string, identity: Identity | null): ShellNavContext {
        return { lang, getPath: this.getPath, identity, legalPages: ContestoSito.legalStripPages };
    }

    private defaultCopyright(): string {
        return defaultFooterCopyright(ContestoSito.config.appName, new Date().getFullYear(), key => this.translate.translate(key));
    }

    /** Le cinque parti sono indipendenti: una che fallisce (API giù, gruppo annidato oltre il limite) ricade sul suo
     *  default, mai sulle voci dello stato precedente, che potevano essere di un altro login o di un'altra lingua. */
    private async compose(key: ShellKey): Promise<ShellState> {
        const ctx = this.context(key.lang, key.identity);
        const [header, footer, legalStrip, brandIcon, footerCopyright] = await Promise.all([
            this.composeHeader(ctx),
            this.composeFooter(ctx),
            this.composeLegalStrip(ctx),
            this.composeValue('brandIcon', ctx, 'favIcon'),
            this.composeValue('footerCopyright', ctx, this.defaultCopyright()),
        ]);
        return { lang: key.lang, header, footer, legalStrip, brandIcon, footerCopyright };
    }

    private async composeHeader(ctx: ShellNavContext): Promise<NavLink[]> {
        const run = this.resolver.header;
        if (!run) return [];
        try {
            const raw: RawNavItem[] = [];
            await runInInjectionContext(this.injector, () => run(createNavSectionBuilder(raw), ctx));
            const resolved = resolveNavItems(raw, this.getPageInfo, ctx.lang);
            validateNavDepth(resolved, 'header');
            return resolved;
        } catch (err) {
            console.error('[ShellNavService] Risoluzione header fallita:', err);
            return [];
        }
    }

    /** Senza `footer` in nav.ts vale `defaultFooterResolver`. */
    private async composeFooter(ctx: ShellNavContext): Promise<FooterEntry[]> {
        const run = this.resolver.footer ?? defaultFooterResolver;
        try {
            const entries: RawFooterEntry[] = [];
            await runInInjectionContext(this.injector, () => run(createFooterSectionBuilder(entries), ctx));
            const resolved = resolveFooterItems(entries, this.getPageInfo, ctx.identity, { translate: this.translate, localization: this.localization }, ctx.lang);
            validateFooterDepth(resolved);
            validateFooterBreadth(resolved);
            return resolved;
        } catch (err) {
            console.error('[ShellNavService] Risoluzione footer fallita:', err);
            return [];
        }
    }

    /** Senza `legalStrip` in nav.ts vale `defaultLegalStripResolver`; un resolver che fallisce ricade su quello di serie,
     *  perché le pagine legali non spariscano per un errore. */
    private async composeLegalStrip(ctx: ShellNavContext): Promise<NavLink[]> {
        const resolve = async (run: NonNullable<ShellNavResolver['legalStrip']>): Promise<NavLink[]> => {
            const raw: RawNavItem[] = [];
            await runInInjectionContext(this.injector, () => run(createNavSectionBuilder(raw), ctx));
            return resolveNavItems(raw, this.getPageInfo, ctx.lang);
        };
        // Anche la fascia di serie può fallire (una pagina legale che non si risolve): resta vuota, le altre parti no.
        const diSerie = (): Promise<NavLink[]> => resolve(defaultLegalStripResolver).catch((err: unknown) => {
            console.error('[ShellNavService] Fascia legale di serie non risolta, resta vuota:', err);
            return [];
        });
        const run = this.resolver.legalStrip;
        if (!run) return diSerie();
        try {
            return await resolve(run);
        } catch (err) {
            console.error('[ShellNavService] Risoluzione fascia legale fallita, vale quella di serie:', err);
            return diSerie();
        }
    }

    /** `brandIcon` e `footerCopyright`: un valore e non un builder; assente o fallito, il default di serie. */
    private async composeValue(name: 'brandIcon' | 'footerCopyright', ctx: ShellNavContext, fallback: string): Promise<string> {
        const run = this.resolver[name];
        if (!run) return fallback;
        try {
            return await runInInjectionContext(this.injector, () => run(ctx));
        } catch (err) {
            console.error(`[ShellNavService] Risoluzione ${name} fallita:`, err);
            return fallback;
        }
    }
}
