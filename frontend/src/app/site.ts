import { buildSite } from './core/engine/siteBuilder';
import { AppPages, appPagesDecl } from './pages/app.pages';
import { demoDesignSystem } from './components/shared/design-systems/demo.design-system';

export type {
    SiteConfig,
    SitePageInput,
    SmokeSettings
} from './core/engine/siteBuilder';

export const PageType = {
    PrivacyPolicy: 'legal.privacy',
    CookiePolicy: 'legal.cookie',
    TermsOfService: 'legal.tos',
    LegalNotice: 'legal.notice',
    AccessibilityStatement: 'legal.accessibility',
    ...AppPages,
} as const;
export type PageType = (typeof PageType)[keyof typeof PageType];

// Struttura del sito: slot globali e pagine. Identita' minima (nome, versione, lingue, colore
// tema) vive in global-settings.json; tutta l'estetica (smoke incluso) è il design system attivo.
export const ContestoSito = buildSite({

    // home: il marchio della navbar ci porta, il breadcrumb parte da lei. login: dove vanno gli utenti non
    // autenticati (assente → /error/401 aprendo l'indirizzo, un avviso navigando nel sito), noindex di default; se esiste e se è linkato in navbar lo decide
    // Features.Login/PublicLogin (global-settings.json): la demo ha il login pubblico.
    slot: { home: PageType.Home, login: PageType.Login },

    isWebApp: true, // default: false — la demo mostra anche il lato PWA (Service Worker, install offline)

    // Pagine legali (rotte /policy/* create dall'Engine): lo slot dice cos'è la pagina, il PageType
    // la identifica nel sito. Privacy obbligatoria; Cookie Policy obbligatoria con cookie o PWA (qui
    // c'è: la demo è una PWA); slot assente = pagina non creata. La data di ultimo aggiornamento la calcola
    // il server dal testo composto; solo la Dichiarazione di accessibilità formale (`obbligato: true`) ha le sue
    // (`redatta`, la prima redazione, e `updated`, l'ultimo riesame).
    legal: {
        privacy: PageType.PrivacyPolicy,
        cookie: PageType.CookiePolicy,
        termsOfService: PageType.TermsOfService,
        legalNotice: PageType.LegalNotice,
        // Impegno per l'accessibilità, scritto dall'Engine. Chi è tenuto alla Dichiarazione di accessibilità formale (Legge 4/2004):
        // `{ page, obbligato: true, redatta: new Date('…'), updated: new Date('…'), stato?, nonAccessibili?: [{ descrizioneKey, motivo, … }] }`.
        accessibility: PageType.AccessibilityStatement,
    },

    // Comportamento di navbar/footer/header/pannello: il design system attivo decide tutto (navbar
    // fissa/mostrata, breadcrumb, tono, pannello...) — vedi demo.design-system.ts (estende Carta).
    // Oltre al design system, `shell` collega i pezzi del progetto (menuUtente, apertura) e qualche interruttore
    // (showNotifications, prefetch): l'elenco completo è in SiteShellConfig.
    shell: {
        designSystem: demoDesignSystem,
        // Menu utente: il componente del progetto (AuthService e le direttive appLoginLink/appLogout), obbligatorio con il login acceso.
        menuUtente: () => import('./components/shared/user-nav/user-nav.component').then(m => m.UserNavComponent),
    },

    // Pagina d'errore: sotto il messaggio, le pagine da cui ripartire.
    errore: { suggerimenti: [PageType.CheFaccio] },


    // Le dichiarazioni pagina vivono nei file di area (pages/*.pages.ts): qui solo gli spread.
    pages: () => [
        ...appPagesDecl,
    ],

});
