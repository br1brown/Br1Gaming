/**
 * Config Angular (punto d'ingresso): provider di servizi, interceptor, router e PWA.
 * La struttura del sito vive in `site.ts` (condivisa con gli script di build).
 */

import { ApplicationConfig, ErrorHandler, TransferState, inject, isDevMode, provideAppInitializer, provideZonelessChangeDetection, type Type } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideServiceWorker } from '@angular/service-worker';
import { provideRouter, RouteReuseStrategy, withComponentInputBinding, withEnabledBlockingInitialNavigation, withInMemoryScrolling, withViewTransitions } from '@angular/router';
import { routes } from './core/engine/routing';
import { EngineRouteReuseStrategy } from './core/engine/route-reuse';
import { EngineAuthService } from './core/engine/services/auth.service';
import { AuthService } from './core/services/auth.service';
import { AppearanceService } from './core/engine/services/appearance.service';
import { SessionExpiryNoticeService } from './core/engine/services/session-expiry-notice.service';
import { PagePrefetchService } from './core/engine/services/page-prefetch.service';
import { TranslateService } from './core/engine/services/translate.service';
import { apiErrorInterceptor } from './core/engine/interceptors/api-error.interceptor';
import { ssrTimeoutInterceptor } from './core/engine/interceptors/ssr-timeout.interceptor';
import { isTechnicalOptionalConsentGiven } from './core/engine/services/cookie-consent.service';
import { NGSW_WORKER } from './core/engine/services/cookie/cookie-type';
import { ClientErrorReportingService } from './core/engine/services/client-error-reporting.service';
import { ContestoSito } from './site';
import { SITE_CONFIG } from './core/engine/siteBuilder';
import { SHELL_NAV_RESOLVER } from './core/engine/services/shell-nav.service';
import { navResolver } from './nav';
import { APP_CUSTOM, CUSTOM_STATE_KEY, type AppCustom } from './core/engine/app-custom';
import { LEGAL_FACTS, LEGAL_FACTS_STATE_KEY, type LegalFacts } from './core/engine/legal/hosting-info';
import { environment } from '../environments/environment';

export const appConfig: ApplicationConfig = {
    providers: [
        // Zoneless: niente zone.js. La change detection è guidata dai signal e dagli
        // eventi gestiti da Angular (template/host). L'app è interamente signal-based.
        provideZonelessChangeDetection(),
        // Idratazione incrementale (di serie): i blocchi `@defer (hydrate ...)` vengono comunque
        // renderizzati dall'SSR (SEO invariata) ma idratati solo al trigger — sotto,
        // l'event replay conserva i click avvenuti prima dell'idratazione.
        provideClientHydration(withEventReplay()),

        provideRouter(
            routes,
            // Collega piu' facilmente input componente e stato router.
            withComponentInputBinding(),
            // La prima navigazione, resolver di lingua compreso, finisce prima che il componente radice si crei:
            // senza, il primo render uscirebbe nella lingua di default e cambierebbe subito dopo.
            // In sviluppo Angular avvisa (NG05001, «hydration and enabledBlocking… a contradiction»): l'avviso è
            // atteso, non va «corretto» togliendo questa riga. Angular presume che con l'idratazione il DOM del server
            // basti; qui il guscio legge la lingua, che decide il router. Misurato: senza, su /en/ `<html lang>` e
            // menu passano all'italiano per ~200 ms prima di tornare all'inglese; con, l'idratazione finisce allo
            // stesso momento (nessun secondo giro) e il primo disegno, che è l'HTML del server, non cambia.
            withEnabledBlockingInitialNavigation(),
            // Gestisce il ripristino scroll quando si passa tra pagine diverse del sito.
            withInMemoryScrolling({
                scrollPositionRestoration: 'enabled',
                anchorScrolling: 'enabled'
            }),
            // Transizioni di pagina (View Transitions API), solo con `aspetto.transizioni` del design
            // system attivo; la durata la dà `movimento`. skipInitialTransition: il primo load non è un cambio pagina.
            ...(ContestoSito.config.aspetto.transizioni ? [withViewTransitions({ skipInitialTransition: true })] : [])
        ),

        // Cambio dei parametri di percorso sulla stessa rotta = nuova istanza della pagina (stato pulito).
        { provide: RouteReuseStrategy, useClass: EngineRouteReuseStrategy },

        // HttpClient con supporto fetch (migliore performance/compatibilità) e l'interceptor
        // che normalizza gli errori HTTP in ApiError e li notifica in automatico (opt-out via
        // { silent: true } per chi ha una UI d'errore propria, es. il login).
        provideHttpClient(withInterceptors([apiErrorInterceptor, ssrTimeoutInterceptor])),

        /** Inizializzazione app: sessione, traduzioni, tema */
        provideAppInitializer(async () => {
            const translateService = inject(TranslateService);
            const authService = inject(EngineAuthService);
            // inject() PRIMA di ogni await: dopo il primo, l'injection context non è più garantito.
            // Istanzia AppearanceService subito così il listener prefersReducedMotion
            // è attivo prima che i componenti inizino a leggerne il signal.
            inject(AppearanceService);
            // Avvisi di scadenza della sessione (toast prima e alla scadenza, via dalle pagine riservate).
            inject(SessionExpiryNoticeService);
            // Precaricamento delle pagine per intento (`shell.prefetch` in site.ts): non fa niente se è spento.
            inject(PagePrefetchService);

            // Sessione ripristinata in modo sincrono PRIMA di ogni await: la navigazione iniziale bloccante
            // parte in parallelo agli initializer, e authGuard/roleGuard devono già vedere il token salvato.
            authService.restoreSession();

            // I cataloghi del default, per ciò che traduce prima che il resolver della rotta dica la lingua della pagina.
            await translateService.setInitialLanguage();
        }),

        /** PWA: abilitato solo se isWebApp, fuori da devMode e con consenso tecnico già salvato e ancora valido (dato per le
         *  voci di adesso: decaduto per un cambio delle voci, il SW non si registra, e CookieConsentService lo toglie).
         *  Al primo accesso è disabilitato; CookieConsentService (persistConsent) lo registra
         *  nella stessa sessione dopo l'accettazione, e da qui in poi parte integrato. */
        provideServiceWorker(NGSW_WORKER, {
            enabled: !isDevMode() && ContestoSito.config.isWebApp && isTechnicalOptionalConsentGiven(ContestoSito.config),
            registrationStrategy: 'registerWhenStable:30000'
        }),
        // Con `Features.ErrorReporting` acceso segnala al backend (diagnostics/ui-fault →
        // IErrorReportingService) ogni eccezione JS non gestita nel browser, mai in sviluppo. Spento,
        // resta l'ErrorHandler di Angular: solo console, nessuna chiamata che il backend scarterebbe.
        ...(environment.features.errorReporting
            ? [{ provide: ErrorHandler, useClass: ClientErrorReportingService }]
            : []),
        {
            provide: SITE_CONFIG,
            useValue: ContestoSito.config,
        },
        {
            provide: SHELL_NAV_RESOLVER,
            useValue: navResolver,
        },
        // Un'istanza sola: chi chiede `EngineAuthService` (form di login, `appLogout`, l'avvio qui sopra) riceve
        // l'`AuthService` del progetto, così un metodo che il progetto ridefinisce vale anche per l'Engine.
        { provide: EngineAuthService, useExisting: AuthService satisfies Type<EngineAuthService> },
        {
            // Sezione `Custom` serializzata dall'SSR: la rileggiamo in idratazione.
            // Senza SSR (ng serve / client diretto) la chiave non c'è → fallback `{}`.
            provide: APP_CUSTOM,
            useFactory: (transferState: TransferState): AppCustom =>
                transferState.hasKey(CUSTOM_STATE_KEY) ? transferState.get(CUSTOM_STATE_KEY, {}) : {},
            deps: [TransferState],
        },
        {
            // Fatti per la Privacy Policy passati dall'SSR; senza SSR restano null (testo generico).
            provide: LEGAL_FACTS,
            useFactory: (transferState: TransferState): LegalFacts | null => transferState.get(LEGAL_FACTS_STATE_KEY, null),
            deps: [TransferState],
        },
    ]
};
