import { InjectionToken, isDevMode, type Type } from '@angular/core';
import type { PageType } from '../../site';
import type { PageBaseComponent } from './pages/page-base.component';
import { environment } from '../../../environments/environment';
import { hasCookiesConfigured } from './services/cookie/cookie-utils';
import { assertConsentMap } from './legal/consent-hosts';
import { CONSENT_MAP } from '../services/consent-registry';
import { SITE_MAP_PAGE, buildPolicySection, buildSiteMapPage, filterManagedLegalPages, resolveLegalPages, type LegalDefinition, type LegalPageSpec } from './legal/legal-pages';
import type { StructuredDataInput } from './services/structured-data';
import type { BaseAperturaComponent } from './components/base/base-apertura.component';
import {
    chromeDiSerie, NAKED_CHROME,
    validaSeNonValidato, risolviAspetto,
    type ContentWidth,
    type DesignSystemFactory, type DesignSystemPreset, type PageRole, type SpecRuoloPagina, type ChromePiatta, type Aspetto, appiattisciRuolo,
} from './design-system-presets';
import { resolveFonts, type ResolvedFonts } from './font-system';
import { contestoSmoke, risolviSmokeRuolo, type SmokeSettings } from './smoke';
import { ariaDesignSystem } from '../../components/shared/design-systems/engine/aria.design-system';

export type { PageRole } from './design-system-presets';
export type { SmokeSettings, SmokeResolver, SmokeContesto, SmokeAtmosfera } from './smoke';

/** Pagine legali: tipi della sezione `legal` di `site.ts`. */
export type { LegalDefinition, LegalSlot, ExtraLegalPage, LegalPageSpec } from './legal/legal-pages';

/** Parametri delle rotte dinamiche e `contentLoader`: vivono in file loro, `siteBuilder.ts` resta il punto d'import di sempre. */
export * from './dynamic-params';
export * from './loader-info';
import { withoutUndefined } from './utils/object';
import { RESERVED_SEGMENTS, reservedMatch } from './reserved-segments';
import { pagePathProblem } from './page-path';
import { hasUnresolvedPathParam, type DynamicPageEntry, type DynamicParamsContext, type SlugNode } from './dynamic-params';
import type { ContentLoader } from './loader-info';

// ======================================================
// MODELLI DI CONFIGURAZIONE
// ======================================================

export const SITE_CONFIG = new InjectionToken<SiteConfig>('SITE_CONFIG');

/**
 * Il ruolo di una pagina GIÀ RISOLTO (da `resolveRuoloPagina`) contro il design system attivo: ogni interruttore è il valore
 * finale, con le regole già applicate (un ruolo spegne e basta ciò che il sito accende, `fitViewport` toglie footer, pannello,
 * smoke di serie e apertura). Chi lo legge (`AppComponent`, `routing.ts`, og:image) non le ripete: output del design system,
 * mai scritto a mano.
 */
export interface ChromeRuolo {
    /** Mostra la navbar. */
    showNav: boolean;
    /** Mostra il pannello contenuti. */
    showPanel: boolean;
    /** Mostra il footer. */
    showFooter: boolean;
    /** Vista full-bleed senza pannello/container. */
    fitViewport: boolean;
    /** Mostra l'effetto smoke su questa rotta. */
    showSmoke: boolean;
    /** L'atmosfera dello smoke su questa rotta, se il ruolo la cambia (`ruoloPagina.<ruolo>.smoke` funzione); assente: quella del sito. */
    smoke?: SmokeSettings;
    /** Mostra il breadcrumb su questa rotta. */
    showBreadcrumb: boolean;
    /** Fade d'ingresso della pagina (le transizioni del design system, se il ruolo non lo spegne). */
    pageFade: boolean;
    /** Mostra l'icona di brand nella navbar su questa rotta. */
    showBrandIcon: boolean;
    /** Larghezza del contenuto su questa rotta, se il ruolo la sceglie (assente: quella del design system, senza override
     *  sulla shell). */
    larghezza?: ContentWidth;
    /** Navbar agganciata in cima su questa rotta. */
    navbarFissa: boolean;
    /** Nome del sito accanto all'icona su questa rotta. */
    marchioNome: boolean;
    /** Mostra l'apertura del sito (`shell.apertura`) su questa rotta: dichiarata dalla shell, accesa dal ruolo, mai con `fitViewport`. */
    showApertura: boolean;
    /** Navbar trasparente sopra l'apertura, piena allo scorrimento (`ruoloPagina.<ruolo>.navbar.sopra`, solo con l'apertura accesa). */
    navbarSopra: boolean;
    /** Il ruolo della pagina (`layout.role`), per chi deve sapere che pagina è senza leggere il design system (l'apertura). */
    ruolo: PageRole;
}

/** La chrome della rotta attiva, in `route.data[CHROME_DATA_KEY]`: il ruolo risolto senza `pageFade`, che viaggia a parte
 *  (input di `PageBaseComponent`). `AppComponent` la legge così com'è. `ruolo` manca solo prima della prima navigazione
 *  (`chromeSenzaRotta`). */
export type RouteChrome = Omit<ChromeRuolo, 'pageFade' | 'ruolo'> & { ruolo?: PageRole };

/** Chiave in `route.data` riservata a `RouteChrome`. */
export const CHROME_DATA_KEY = 'engineChrome';

/** Esposizione di contatti/dati facoltativi nel JSON-LD pubblico (nodo brand). */
export interface JsonLdContactExposure {
    email?: boolean;
    telefono?: boolean;
    indirizzo?: boolean;
    partitaIva?: boolean;
    codiceFiscale?: boolean;
}

/** Configurazione generale del sito. */
export interface SiteConfig {
    /** Nome applicativo del sito. */
    appName: string;
    /** Il design system attivo con ogni default applicato (`risolviAspetto`): unica fonte per navbar,
     *  footer, pannello, colori, movimento e il resto dell'aspetto del sito. */
    aspetto: Aspetto;
    /** Font risolti via `resolveFonts()` (stack per ruolo e per chiave, @font-face, font custom): unica fonte per il tema, le
     *  immagini generate e il server. */
    fonts: ResolvedFonts;
    /** Configurazione SEO di sito con ogni default applicato (`SiteDefinition.configSEO`). */
    configSEO: ConfigSEORisolta;
    /** Versione canonica dell'applicazione (es. "1.2.0"). */
    version: string;
    /** Descrizione generale del sito per-lingua (chiavi = tag lingua). */
    description: Record<string, string>;
    /** Link di login in navbar: `Features.PublicLogin` (global-settings.json). */
    showLoginInHeader: boolean;
    /** Mostra il campanellino delle notifiche realtime. Default: false. */
    showNotifications: boolean;
    /** Abilita funzionalità PWA (Service Worker e installazione offline). Default: `false`. */
    isWebApp: boolean;
    /** L'apertura del sito (`shell.apertura`), `null` se la shell non la dichiara. */
    apertura: (() => Promise<Type<BaseAperturaComponent>>) | null;
    /** Il menu utente del progetto (`shell.menuUtente`), o `null` senza login. */
    menuUtente: (() => Promise<Type<unknown>>) | null;
    /** La pagina d'errore (`errore`), coi default già applicati. */
    errore: Readonly<{ suggerimenti: readonly PageType[]; pagina: (() => Promise<Type<unknown>>) | null }>;
    /** Chrome del ruolo 'error', già risolta dal design system: `routing.ts` la applica alle rotte di errore (404/401...), che restano nell'Engine e non passano dalla DSL delle pagine. */
    errorChrome: ChromeRuolo;
    /** L'aspetto da cui nasce l'og:image di ogni ruolo (di serie e del design system): `aspetto` col pannello e la navbar che il
     *  ruolo spegne e il suo gruppo `og` fuso sopra quello del sito. Un ruolo assente qui vale `default`. */
    ogRuoli: Readonly<Record<string, Aspetto>>;
    /** Pagina a cui reindirizzare l'utente se non autenticato; senza, la guard mostra una modale d'errore. */
    loginPage?: PageType | null;
    /** Pagina home usata dal logo nella navbar. */
    homePage?: PageType | null;
    /** Pagine legali create dall'Engine (risolte dalla sezione `legal` di `site.ts`). */
    legalPages: readonly LegalPageSpec[];
    /** `PageType` della Cookie Policy, o `null` se il sito non usa cookie (nessuna Cookie Policy). */
    cookiePolicy: PageType | null;
    /** Scarica il codice di una pagina quando chi naviga mostra l'intento: `shell.prefetch` ({@link SiteShellConfig.prefetch}). */
    prefetch: boolean;
    /** Aggiornamento di versione (`aggiornamento` di `site.ts`). */
    aggiornamento: SiteAggiornamento;
    /** Percorso backend di un'immagine blob dato il GUID (`backend.blobUrl` di `site.ts`); assente = la convenzione di `EngineBlobController`. */
    blobUrl?: (guid: string) => string;
}

/** Cosa fa il sito quando ne esce una versione nuova (`aggiornamento` di `site.ts`). */
export interface SiteAggiornamento {
    /** Intervallo (ms) del controllo periodico del meta `app-version` di `index.html` (`VersionCheckService`). Default 10
     *  minuti. Un sito con contenuto che cambia raramente può volerlo più diradato (meno richieste); non tocca `SwUpdate`
     *  (PWA), che resta guidato dal Service Worker. */
    intervalloMs?: number;
    /** Al posto del dialog di serie (bloccante, «Aggiorna» ricarica): `applica` attiva il nuovo Service Worker, se c'è, e
     *  ricarica; il progetto decide solo quando chiamarlo. Una callback che lancia ricade sul dialog di serie. */
    quandoDisponibile?: (applica: () => void) => void;
}

/** Le pagine a cui l'Engine dà un significato fuori da `legal` (`slot` di `site.ts`). */
export interface SiteSlot {
    /** La home: il marchio della navbar ci porta, il breadcrumb parte da lei, la pagina d'errore ci rimanda. */
    home?: PageType | null;
    /** La pagina di login: target di `authGuard` e di `appLoginLink`. Se esiste e se è linkata in navbar lo decide
     *  `Features.Login`/`PublicLogin` in global-settings.json, non questo slot. */
    login?: PageType | null;
}

/** La pagina d'errore (404, 403, 500, offline…), `errore` di `site.ts`. */
export interface SiteErrore {
    /** Pagine da proporre sotto il messaggio («Prova con»): link alle sezioni principali del sito. Default: nessuna. */
    suggerimenti?: readonly PageType[];
    /** Una pagina d'errore del progetto al posto di quella di serie: un componente qualunque, senza `PageType`, che riceve
     *  l'input `errorCode` (numero, `0` per offline). Di solito una sottoclasse di `ErrorPageComponent` con un template
     *  suo, così codice, testi e «Riprova» restano dell'Engine. Per cambiare solo i testi basta `addon.<lang>.json`. */
    pagina?: () => Promise<Type<unknown>>;
}

/** Il backend visto dal frontend (`backend` di `site.ts`). */
export interface SiteBackend {
    /** Percorso backend per un'immagine blob dato il GUID (og:image, icona di brand, `/cdn-cgi/asset`). Default: la
     *  convenzione di `EngineBlobController` (`blob/{guid}?webopt=true`); un endpoint blob diverso nel progetto cambia solo questo. */
    blobUrl?: (guid: string) => string;
}

// ======================================================
// MODELLI DELLE PAGINE
// ======================================================

/** Segmento di path: uno per tutte le lingue, o uno per lingua. */
export type LocalizedPath = string | Partial<Record<string, string>>;

/** Proprietà comuni a tutte le tipologie di pagina. */
type BasePageInput = {
    /** Segmento di path relativo (stringa singola o record per-lingua). */
    path: LocalizedPath;
    /** Titolo o chiave di traduzione associata alla pagina. */
    title: string;
    /** Inclusione della pagina nella build finale. Default: true */
    enabled?: boolean;
    /** Richiede autenticazione per l'accesso (forza `renderMode: 'client'`). */
    requiresAuth?: boolean;
    /** Richiede uno dei ruoli indicati (basta averne uno), letti da `roles` nel payload di sessione. Implica
     *  `requiresAuth` (login, SSR spento); chi è loggato ma senza il ruolo va alla pagina 403. Su una pagina
     *  contenitore vale per l'intero sottoalbero. La protezione vera resta `[Authorize(Roles = "...")]` nel backend. */
    requiresRole?: string | readonly string[];
    /** Dati arbitrari aggiuntivi associati alla pagina. */
    data?: Record<string, unknown>;
    /** Compare nella Mappa del sito in HTML (`legal.siteMap`). Default `true` per ogni pagina pubblica senza `:param`, anche `noindex`;
     *  `false` per una pagina che non è una meta (un «grazie»). Login e pagine riservate non compaiono mai. */
    inSiteMap?: boolean;
};

/** Discriminante esplicito delle varianti di pagina supportate dalla DSL. */
export type SitePageKind = 'parent' | 'leaf' | 'external';

/** Strategia di rendering dichiarativa associabile a una pagina interna. */
export type SiteRenderMode = 'client' | 'server';

/** Pagina contenitore per raggruppare altre pagine nell'albero. */
export type ParentPageInput = BasePageInput & {
    kind?: 'parent';
    /** Figli annidati della pagina contenitore. */
    children: SitePageInput[];
    pageType?: never;
    component?: never;
    externalUrl?: never;
    layout?: never;
    renderMode?: never;
    keepOldInstance?: never;
    liveAudit?: never;
};

/** Immagine di anteprima social: `id` = asset statico (mapping.json); `blobGuid` = immagine
 *  caricata nel backend, risolta a runtime. Entrambi valorizzati → vince `blobGuid`.
 *  `soloSfondo`: `true` = immagine intatta, senza titolo né favicon; `false` = con titolo e favicon;
 *  omesso = vale `og.soloFoto` del design system (o del ruolo della pagina). Ha effetto solo con un'immagine (`id` o `blobGuid`). */
export type OgImageRef = { id?: string; blobGuid?: string; soloSfondo?: boolean };

/** Configurazione SEO di sito (`SiteDefinition.configSEO`): valori che valgono per tutto il sito. L'aspetto dell'og:image
 *  (anche se le foto portano il titolo) sta nel gruppo `og` del design system. */
export interface ConfigSEO {
    /** Personalizza il tag `<title>` (e og:title/twitter:title/og:image:alt). Default: `"${pageTitle} | ${appName}"`. */
    formatBrowserTitle?: (pageTitle: string, appName: string) => string;
    /** Quali dati facoltativi di `identity` finiscono nel JSON-LD del brand. */
    jsonld?: JsonLdContactExposure;
    /** Cache in-process per l'endpoint `/sitemap.xml` delle pagine con `dynamicParams`. Default `true`. */
    dynamicSitemapCache?: boolean;
}

/** {@link ConfigSEO} con ogni default applicato. */
export interface ConfigSEORisolta {
    formatBrowserTitle?: (pageTitle: string, appName: string) => string;
    jsonld: JsonLdContactExposure;
    dynamicSitemapCache: boolean;
}

/** Pagina interna con componente lazy e rotta Angular. */
export type LeafPageInput = BasePageInput & {
    kind?: 'leaf';
    /** Tipo logico della pagina interna. */
    pageType: PageType;
    /** Loader lazy del componente Angular associato alla pagina. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    component: () => Promise<Type<PageBaseComponent<any>>>;
    children?: never;
    /** Cosa È questa pagina — non come appare. */
    layout?: {
        /** Ruolo della pagina (vedi `PageRole` in `design-system-presets.ts`) — governa nav/footer/
         *  pannello/fitViewport/smoke/breadcrumb/fade tramite il design system attivo, non la pagina
         *  stessa. Default: `'default'`. */
        role?: PageRole;
    };
    /** Strategia di rendering della pagina ('server' o 'client'). */
    renderMode?: SiteRenderMode;
    /** Tiene l'istanza del componente quando cambiano solo i parametri di percorso (es. un player con
     *  transizioni interne). Default: false, la pagina si ricrea con stato pulito. */
    keepOldInstance?: boolean;
    /** Come gli audit live (Pa11y/Lighthouse) aprono la pagina. Default: il suo percorso nudo.
     *  `{ query }` per una pagina che senza un query param non ha contenuto (risponde 404): l'audit la apre
     *  con quei valori d'esempio. `false` la toglie dagli audit. */
    liveAudit?: false | { query: Readonly<Record<string, string>> };
    /** Descrizione della pagina per social sharing (og:description). */
    description?: string;
    /** Metadati SEO/social per la pagina. */
    otherSEO?: {
        /** Immagine di anteprima (vedi {@link OgImageRef}). `false` disabilita l'immagine,
         *  `undefined` genera una preview solo testuale. */
        ogImage?: OgImageRef | false;
        /** Tipo Open Graph (default 'website'). */
        ogType?: string;
        /** Dati strutturati (JSON-LD) per la pagina. */
        structuredData?: StructuredDataInput;
        /** Esclude la pagina dall'indicizzazione dei motori di ricerca. */
        noindex?: boolean;
    };
    /** Catalogo runtime di valori per i parametri di rotta `:param`. */
    dynamicParams?: (ctx: DynamicParamsContext) => Promise<SlugNode[]>;
    /** Carica il contenuto della pagina prima del rendering. */
    contentLoader?: ContentLoader;
    externalUrl?: never;
};

/** Pagina esterna con reindirizzamento o link fuori dal sito. */
export type ExternalPageInput = Omit<BasePageInput, 'path'> & {
    kind?: 'external';
    /** Tipo logico della pagina esterna. */
    pageType: PageType;
    /** URL di destinazione esterna. */
    externalUrl: string;
    path?: never;
    component?: never;
    children?: never;
    layout?: never;
    renderMode?: never;
    keepOldInstance?: never;
    liveAudit?: never;
    /** Un link esterno non passa da `routing.ts` (nessun `canActivate`): "richiedi login" non ha
     *  un effetto da applicare. Per nasconderlo a chi non è loggato usa `authOnly` su `addLink`. */
    requiresAuth?: never;
    requiresRole?: never;
};

/** Un elemento dell'albero pagine, dichiarato nel file di area (`pages/*.pages.ts`), non in site.ts (che assembla più aree con uno spread). `kind` è opzionale: il builder lo ricava dalla forma dell'oggetto. */
export type SitePageInput = ParentPageInput | LeafPageInput | ExternalPageInput;

/** Versione normalizzata della pagina contenitore: da qui in poi `kind` è sempre presente. */
export type ParentPage = Omit<ParentPageInput, 'children' | 'kind'> & {
    kind: 'parent';
    children: SitePage[];
    /** Ruoli dei contenitori sopra di lei che il suo `requiresRole` non ripete: vedi `PageInfo.inheritedRoles`. */
    inheritedRoles?: readonly (readonly string[])[];
};

/** Versione normalizzata della pagina foglia: `otherSEO` appiattito al top-level, le levette di chrome raggruppate in `chrome` (viaggia fino a `route.data[CHROME_DATA_KEY]`); `pageFade` resta a parte, flat, input di PageBaseComponent. */
export type LeafPage = Omit<LeafPageInput, 'kind' | 'layout' | 'otherSEO'> & {
    kind: 'leaf';
    /** Levette di chrome raggruppate, lette dal root via `route.data[CHROME_DATA_KEY]`. */
    chrome: RouteChrome;
    /** Ruoli dei contenitori sopra di lei che il suo `requiresRole` non ripete: vedi `PageInfo.inheritedRoles`. */
    inheritedRoles?: readonly (readonly string[])[];
    pageFade?: boolean;
    ogImage?: OgImageRef | false;
    ogType?: string;
    structuredData?: StructuredDataInput;
    noindex?: boolean;
};

/** Versione interna normalizzata della pagina esterna. */
export type ExternalPage = Omit<ExternalPageInput, 'kind'> & {
    kind: 'external';
};

export type SitePage = ParentPage | LeafPage | ExternalPage;
export type InternalSitePage = ParentPage | LeafPage;

// Navigazione (header/footer): tipi e risoluzione vivono in `shell-nav.ts`, non qui — dato
// risolvibile a runtime, non struttura del sito. `legalStripPages` sotto ne è il seme: la fascia
// in fondo al footer DERIVA da `legalPages`, quella sì build-time, e la compone shell-nav.ts.

// ======================================================
// TYPE GUARDS
// ======================================================

export const isParentPage = (page: SitePage): page is ParentPage =>
    page.kind === 'parent';

export const isExternalPage = (page: SitePage): page is ExternalPage =>
    page.kind === 'external';

/** Complemento di `isExternalPage`: filtra le pagine valide per Angular Router. */
export const isInternalPage = (page: SitePage): page is InternalSitePage =>
    page.kind === 'parent' || page.kind === 'leaf';

/** Controllo strutturale (non su `kind`): permette a site.ts di restare privo del discriminante esplicito. */
const isParentPageInput = (page: SitePageInput): page is ParentPageInput =>
    'children' in page;

const isExternalPageInput = (page: SitePageInput): page is ExternalPageInput =>
    'externalUrl' in page;

const isLeafPageInput = (page: SitePageInput): page is LeafPageInput =>
    'component' in page;

/** Garantisce che un eventuale `kind` scritto a mano sia coerente con la forma reale dell'oggetto. */
const assertDeclaredKind = (
    page: SitePageInput,
    inferredKind: SitePageKind,
    context: string
): void => {
    if (page.kind && page.kind !== inferredKind) {
        throw new Error(
            `[SiteBuilder] Pagina non valida in ${context}: kind="${page.kind}" non coincide con il tipo dedotto "${inferredKind}".`
        );
    }
};

/** Normalizza una pagina dichiarata dall'utente aggiungendo il `kind` interno e ricorsivamente tutti i figli. Lancia se non specifica `children`, `component` o `externalUrl`. */
const normalizeSitePage = (
    page: SitePageInput,
    context: string,
    ruoli: RuoliDelSito,
    inheritedRoles: readonly (readonly string[])[] = []
): SitePage => {
    if (!isExternalPageInput(page) && page.requiresRole !== undefined) {
        if (page.requiresAuth === false) {
            throw new Error(`[SiteBuilder] Pagina non valida in ${context}: requiresRole richiede il login, ma requiresAuth è false.`);
        }
        const roles: readonly unknown[] = [page.requiresRole].flat();
        if (roles.length === 0 || roles.some(r => typeof r !== 'string' || r.trim() === '')) {
            throw new Error(`[SiteBuilder] Pagina non valida in ${context}: requiresRole vuole un ruolo (o un elenco di ruoli) non vuoti.`);
        }
        page = { ...page, requiresAuth: true }; // requiresRole implica il login: spegne l'SSR e mette authGuard, come requiresAuth.
    }

    if (isParentPageInput(page)) {
        assertDeclaredKind(page, 'parent', context);

        // Un figlio pubblico sotto un contenitore riservato resterebbe dietro il guard del padre, ma SSR, in sitemap e indicizzabile.
        if (page.requiresAuth) {
            page.children.forEach((child, index) => {
                if (!isExternalPageInput(child) && child.requiresAuth === false) {
                    throw new Error(`[SiteBuilder] Pagina non valida in ${context}.children[${index}]: requiresAuth è false, ma il contenitore richiede il login. Togli requiresAuth dal figlio o spostalo fuori dal contenitore.`);
                }
            });
        }

        const parentRoles = page.requiresRole === undefined ? undefined : [page.requiresRole].flat();
        return {
            ...page,
            enabled: page.enabled ?? true,
            kind: 'parent',
            ...(inheritedRoles.length > 0 && { inheritedRoles }),
            // `requiresAuth` sul contenitore vale per l'intero sottoalbero: senza propagarlo il router
            // metterebbe il guard sul padre, ma i figli resterebbero SSR, in sitemap e indicizzabili.
            children: page.children.map((child, index) => {
                const internal = page.requiresAuth && !isExternalPageInput(child);
                // Un figlio con un `requiresRole` suo prende il posto di quello del contenitore nel suo guard, ma il router
                // controlla anche il contenitore: per il menu i ruoli del contenitore restano una condizione in più.
                const childInherited = internal && parentRoles && child.requiresRole !== undefined
                    ? [...inheritedRoles, parentRoles]
                    : inheritedRoles;
                return normalizeSitePage(
                    internal
                        ? { ...child, requiresAuth: child.requiresAuth ?? true, requiresRole: child.requiresRole ?? page.requiresRole }
                        : child,
                    `${context}.children[${index}]`, ruoli, childInherited);
            })
        };
    }

    if (isExternalPageInput(page)) {
        assertDeclaredKind(page, 'external', context);

        return {
            ...page,
            enabled: page.enabled ?? true,
            kind: 'external'
        };
    }

    if (isLeafPageInput(page)) {
        assertDeclaredKind(page, 'leaf', context);

        const { layout, otherSEO, ...rest } = page;
        const role: PageRole = layout?.role ?? 'default';
        assertRuoloConosciuto(role, ruoli, context);
        const ruoloPagina = resolveRuoloPagina(role, ruoli);
        return {
            ...rest,
            enabled: page.enabled ?? true,
            kind: 'leaf',
            ...(inheritedRoles.length > 0 && { inheritedRoles }),
            // Il ruolo già risolto per route.data; `pageFade` resta a parte, input di PageBaseComponent.
            chrome: routeChromeDi(ruoloPagina),
            pageFade: ruoloPagina.pageFade,
            ogImage: otherSEO?.ogImage,
            ogType: otherSEO?.ogType,
            structuredData: otherSEO?.structuredData,
            noindex: otherSEO?.noindex,
        };
    }

    throw new Error(
        `[SiteBuilder] Pagina non valida in ${context}: specificare una delle proprietà "children", "component" o "externalUrl".`
    );
};

/** Normalizza l'intero albero pagine dichiarato, secondo come il design system attivo interpreta il ruolo di ciascuna pagina. */
const normalizeSitePages = (pages: SitePageInput[], ruoli: RuoliDelSito): SitePage[] =>
    pages.map((page, index) => normalizeSitePage(page, `sitePages[${index}]`, ruoli));

/** Raccoglie i `PageType` dichiarati dal figlio nell'albero `pages`. */
const collectDeclaredPageTypes = (pages: SitePageInput[], acc: Set<PageType>): Set<PageType> => {
    for (const page of pages) {
        if (isParentPageInput(page)) {
            collectDeclaredPageTypes(page.children, acc);
        } else if (page.pageType != null) {
            acc.add(page.pageType);
        }
    }
    return acc;
};

// ======================================================
// BUILDER PUBBLICI
// ======================================================

/** Sottoinsieme della configurazione esposto alla factory di `defineSitePages`. */
export type SitePageContext = {
    readonly isWebApp: boolean;
    readonly showLoginInHeader: boolean;
};

/** Comportamento della shell: quale design system è attivo e le funzionalità che non sono estetica (notifiche). Navbar, footer e pannello li decide il design system. */
export interface SiteShellConfig {
    /**
     * Design system attivo — l'UNICA fonte di tono/superfici/`ruoloPagina`/palette (vedi
     * `DesignSystemPreset`, `design-system-presets.ts`). Sempre una factory importata, preset
     * pronto (`components/shared/design-systems/engine/`) o scritto da zero. Assente: `ariaDesignSystem`
     * (tono dall'OS, pannello chiaro, Liberation), il preset con i default.
     */
    designSystem?: DesignSystemFactory;
    /** Mostra il campanellino delle notifiche realtime. Default: false. Disponibilità di una
     *  funzionalità, non estetica — resta una decisione di sito, non del design system. */
    showNotifications?: boolean;
    /**
     * L'apertura del sito: un componente del progetto che estende `BaseAperturaComponent`, disegnato in cima al contenuto
     * di ogni pagina, a tutta larghezza, prima di breadcrumb e pannello (dentro `<main>`). Riceve pagina, ruolo, lingua e
     * contenuto caricato e decide lui cosa mostrare; se non disegna niente non occupa spazio. Un ruolo la spegne
     * (`ruoloPagina.<ruolo>.apertura: false`); di serie è spenta in `'legal'`, `'error'` e `'naked'`, e con `fitViewport`
     * non c'è mai. Assente: nessuna apertura. Si carica in differita come le pagine (`() => import(...)`): fuori dal
     * bundle iniziale, e senza import circolari con `site.ts`. Il server aspetta il caricamento: l'HTML la contiene già.
     */
    apertura?: () => Promise<Type<BaseAperturaComponent>>;
    /**
     * Il menu utente della navbar («Accedi», e da loggati chi si è ed «Esci»): un componente del progetto, caricato nel
     * browser dopo il primo disegno, quindi legge la sessione direttamente da `AuthService`. Le azioni sono le direttive
     * `appLoginLink` e `appLogout`. Obbligatorio con il login acceso (`slot.login`):
     * senza, chi entra non avrebbe come uscire.
     */
    menuUtente?: () => Promise<Type<unknown>>;
    /** Scarica il codice di una pagina interna prima del clic (puntatore fermo 100 ms, focus, tocco), una volta per
     *  pagina; non con `saveData`, in 2G o a scheda nascosta (`PagePrefetchService`). Default `false`. */
    prefetch?: boolean;
}

/** Struttura e comportamento del sito passati a `buildSite`. */
export interface SiteDefinition {
    /** Home e login: le pagine a cui l'Engine dà un significato, come gli slot di `legal`. */
    slot?: SiteSlot;
    /** Pagine legali: uno slot per pagina standard, valorizzato col `PageType` del progetto. */
    legal: LegalDefinition;
    /** Comportamento della shell. */
    shell?: SiteShellConfig;
    /** Abilita funzionalità PWA. Default: `false`. */
    isWebApp?: boolean;
    /** Cosa fa il sito quando ne esce una versione nuova: ogni quanto controlla e come lo dice. */
    aggiornamento?: SiteAggiornamento;
    /** Il backend visto dal frontend (percorso delle immagini blob). */
    backend?: SiteBackend;
    /** La pagina d'errore: suggerimenti, o una pagina del progetto. */
    errore?: SiteErrore;
    /** Configurazione SEO di sito (og:image, titolo, JSON-LD, sitemap). Vedi {@link ConfigSEO}. */
    configSEO?: ConfigSEO;
    /** Factory dell'albero pagine. */
    pages: (ctx: SitePageContext) => SitePageInput[];
}

export type ServerRenderEntry = {
    /** Path completo normalizzato della pagina interna foglia. */
    path: string;
    /** Strategia di rendering finale da esporre al layer server. */
    renderMode: SiteRenderMode;
    /** Richiede login (`requiresAuth`). */
    requiresAuth: boolean;
    /** Esclusa dall'indicizzazione via `otherSEO.noindex`. */
    noindex: boolean;
};

/** Un tag in più nell'`<head>` di una pagina, per ciò che l'Engine non scrive da sé: il feed del blog, l'audio di un episodio,
 *  la pagina precedente e successiva di un elenco.
 *  - `{ link: { rel: 'alternate', type: 'application/rss+xml', href: '/api/feed.xml', title: 'Feed' } }`: `rel` fra `alternate`,
 *    `prev`, `next`, `author`, `license`, `me`, `search`, `help`; `href` un indirizzo `http(s)` o un percorso del sito.
 *  - `{ meta: { property: 'og:audio', content: 'https://…' } }`: `name` o `property`, e `content`.
 *  Un tag con altro (uno `stylesheet`, un `http-equiv`) è scartato con un avviso: i valori possono arrivare dal backend. Titolo,
 *  descrizione, canonical, `og:image` e gli altri tag dell'Engine non si riscrivono da qui. */
export type HeadTag =
    | { link: { rel: string; href: string; type?: string; title?: string; hreflang?: string } }
    | { meta: { name?: string; property?: string; content: string } };

/** Metadati di una singola pagina esposti da ContestoSito. */
export type PageInfo = {
    /** Chiave i18n o testo del titolo. */
    title: string;
    /** Path Angular interno o URL esterno. */
    path: string;
    /** Link verso una risorsa esterna. */
    isExternal: boolean;
    /** Descrizione SEO (chiave i18n o testo statico). */
    description?: string;
    /** Immagine di anteprima (vedi {@link OgImageRef}), o false per disabilitarla. */
    ogImage?: OgImageRef | false;
    /** Tipo Open Graph della pagina. */
    ogType?: string;
    /** Dati strutturati statici (JSON-LD). */
    structuredData?: StructuredDataInput;
    /** Esclusione dall'indicizzazione. */
    noindex?: boolean;
    /** Ultimo aggiornamento REALE del contenuto (ISO 8601), per `og:updated_time` e `dateModified` del JSON-LD.
     *  Lo porta solo l'`info` di un `contentLoader` (vedi {@link ContentLoaderInfo}); assente = data di build. */
    updatedOn?: string;
    /** I parametri di query che fanno parte dell'indirizzo della pagina (`['pagina']` per un elenco a pagine): restano nel
     *  canonical e in `og:url`, nell'ordine scritto qui. Ogni altro parametro (un filtro, un tracciamento) ne resta fuori, come
     *  di serie. Lo porta l'`info` di un `contentLoader`. */
    canonicalQuery?: readonly string[];
    /** Le lingue in cui QUESTO contenuto esiste (`['it']` per un articolo non tradotto): gli `hreflang` dichiarano solo quelle.
     *  Assente = tutte le lingue del sito. Lo porta l'`info` di un `contentLoader`; per la sitemap lo stesso elenco sta sulla
     *  voce di `dynamicParams` (`SlugNode.languages`). */
    languages?: readonly string[];
    /** Tag in più per l'`<head>` di questa pagina, vedi {@link HeadTag}. Lo porta l'`info` di un `contentLoader`. */
    head?: readonly HeadTag[];
    /** La pagina chiede il login (anche implicito in `requiresRole`): il menu la mostra solo a chi è loggato. */
    requiresAuth?: boolean;
    /** Ruoli della pagina (`requiresRole`), in elenco: il menu la mostra solo a chi ne ha uno. */
    requiresRole?: readonly string[];
    /** Ruoli dei contenitori sopra la pagina quando il suo `requiresRole` è un altro: il router li controlla tutti, quindi
     *  il menu la mostra solo a chi ha almeno un ruolo di ogni elenco, oltre a uno di `requiresRole`. */
    inheritedRoles?: readonly (readonly string[])[];
};

export interface BuiltSite {
    /** Configurazione finale del sito normalizzata. */
    config: SiteConfig;
    /** Pagine interne per Angular Router. */
    pages: InternalSitePage[];
    /** Le pagine della fascia in fondo al footer, nel loro ordine: la Mappa del sito (se accesa) e le pagine legali. */
    legalStripPages: readonly PageType[];
    /** Piano di rendering server-only per ogni lingua. */
    serverRenderEntries: ServerRenderEntry[];
    /** Risolve il path associato a un `PageType` nella lingua richiesta. */
    getPath: (type: PageType, lang?: string) => string | null;
    /** Restituisce i metadati completi associati a un PageType nella lingua richiesta. */
    getPageInfo: (type: PageType, lang?: string) => PageInfo | null;
    /** `loginPage` valorizzato in site.ts, anche se il login è spento (`Features`): per i controlli di build. */
    hasLoginPageSlot: boolean;
    /** Pagina legale gestita dall'Engine per un PageType (markdown, data), o null. */
    getLegalPage: (type: PageType) => LegalPageSpec | null;
    /** Voci della sitemap per ogni pagina e lingua. */
    getSitemapEntries: () => SitemapEntry[];
    /** Pagine della Mappa del sito in HTML, per ogni lingua: le pubbliche senza `:param`, anche fuori indice, tranne login e `inSiteMap: false`. */
    getSiteMapPages: () => SitemapEntry[];
    /** Percorsi pubblici SSR per gli audit live. */
    getAuditPaths: () => string[];
    /** Pagine con `dynamicParams` dichiarato per la sitemap dinamica. */
    getDynamicPages: () => DynamicPageEntry[];
    /** Content loader dichiarato dalla pagina, o null. */
    getContentLoader: (type: PageType) => ContentLoader | null;
}

/** Voce arricchita per la generazione della sitemap. */
export type SitemapEntry = {
    path: string;
    description?: string;
    /** Lingua della variante URL. */
    lang: string;
    /** Identità stabile della pagina logica attraverso le lingue. */
    pageType: PageType;
    /** Data (YYYY-MM-DD) di ultima modifica dell'entità. */
    lastmod?: string | null;
    /** Chiave di raggruppamento hreflang aggiuntiva. */
    groupKey?: string;
    /** Titoli (chiave i18n o testo) dei contenitori che portano alla pagina, dal più esterno: la struttura della Mappa del sito in HTML. Solo in `getSiteMapPages()`. */
    trail?: readonly string[];
};

// ======================================================
// ENGINE PRINCIPALE
// ======================================================

/** Risolve un testo per-lingua con fallback a cascata: la lingua chiesta, quella di default (di serie quella dell'environment,
 *  come `resolvePagePath` la riceve da chi chiama), la prima che c'è. */
export function pickLocaleText(map: Record<string, string> | undefined, lang: string, defaultLang: string = environment.defaultLang): string {
    if (!map) return '';
    return map[lang] ?? map[defaultLang] ?? Object.values(map)[0] ?? '';
}

/** Risolve il path (stringa singola o record per-lingua) sulla lingua richiesta. */
export function resolvePagePath(path: LocalizedPath, lang: string, defaultLang: string): string {
    if (typeof path === 'string') return path;
    const resolved = path[lang] ?? path[defaultLang];
    if (resolved === undefined && isDevMode()) {
        console.warn(`[SiteBuilder] path per-lingua senza segmento per "${lang}" né fallback su "${defaultLang}": ${JSON.stringify(path)} — path vuoto, la pagina rischia di collassare sul genitore.`);
    }
    return resolved ?? '';
}

/** Restituisce il prefisso di rotta per la lingua ('/en' o stringa vuota per default). */
export function resolveLangPrefix(lang: string, defaultLang: string): string {
    return lang === defaultLang ? '' : `/${lang}`;
}

/** Chiave di lookup in `pageMap`: PageType per lingua default, `type::lang` per altre lingue. */
function pageMapKey(type: PageType, lang: string, defaultLang: string): string {
    return lang === defaultLang ? type : `${type}::${lang}`;
}

/** Tiene solo `[a-zA-Z0-9.\-_]`: evita che stringhe arbitrarie finiscano in header HTTP o manifest PWA. */
function normalizeVersion(v?: string): string {
    return typeof v === 'string' ? v.trim().replace(/[^a-zA-Z0-9.\-_]/g, '') : '';
}

/** Risolve lo slot `loginPage` con `Features` di global-settings.json: login spento → slot come
 *  assente (il backend non ha gli endpoint); `PublicLogin` → link in navbar. */
function normalizeLoginPage(input: SiteSlot['login']): { page: PageType | null; showInHeader: boolean } {
    if (input == null || !environment.features?.login) return { page: null, showInHeader: false };
    return { page: input, showInHeader: environment.features.publicLogin };
}


/** Risolve `shell.designSystem` eseguendo la sua factory, `ariaDesignSystem` se non impostato. Un design
 *  system è codice (`DesignSystemFactory`), non un dato: qui è dove viene chiamato. */
function resolveDesignSystemPreset(designSystem: DesignSystemFactory | undefined): DesignSystemPreset {
    return (designSystem ?? ariaDesignSystem)();
}

/** Quello che serve per interpretare i ruoli di pagina: le spec dichiarate e il design system risolto che le vincola. */
interface RuoliDelSito {
    ruoloPagina: Partial<Record<PageRole, SpecRuoloPagina>>;
    aspetto: Aspetto;
    /** La shell dichiara un'apertura (`shell.apertura`): senza, nessun ruolo la accende. */
    apertura: boolean;
}

/** Gli interruttori di un ruolo in forma piatta, risolti contro il design system: un ruolo può solo spegnere gli interruttori
 *  del sito (navbar, footer, pannello, breadcrumb, smoke, fade), che restano spenti se il design system risolto li tiene spenti;
 *  `fitViewport` lo decide il ruolo e toglie footer, pannello, apertura e (se il ruolo non lo dice) lo smoke; icona e nome del
 *  marchio, navbar fissa e larghezza sono default del design system che il ruolo cambia nei due versi. L'apertura è un
 *  interruttore della shell: accesa solo se `shell.apertura` c'è, e la navbar sopra di lei la segue. Unico posto della regola. */
function chromeRisolta(spec: ChromePiatta, ruoli: RuoliDelSito, role: PageRole): Omit<ChromeRuolo, 'smoke'> {
    const { aspetto } = ruoli;
    const fitViewport = spec.fitViewport ?? false;
    const showApertura = ruoli.apertura && spec.showApertura !== false && !fitViewport;
    return {
        showNav: aspetto.navbar.show && (spec.showNav ?? true),
        showPanel: aspetto.pannello && (spec.showPanel ?? true) && !fitViewport,
        showFooter: aspetto.footer.show && (spec.showFooter ?? true) && !fitViewport,
        fitViewport,
        showSmoke: aspetto.smoke.enable && (spec.showSmoke ?? !fitViewport),
        showBreadcrumb: aspetto.breadcrumb.show && (spec.showBreadcrumb ?? true),
        pageFade: aspetto.transizioni && (spec.pageFade ?? true),
        showBrandIcon: spec.showBrandIcon ?? aspetto.navbar.marchio.icona,
        ...(spec.larghezza !== undefined && { larghezza: spec.larghezza }),
        navbarFissa: spec.navbarFissa ?? aspetto.navbar.fissa,
        marchioNome: spec.marchioNome ?? aspetto.navbar.marchio.nome,
        showApertura,
        navbarSopra: showApertura && spec.navbarSopra === true,
        ruolo: role,
    };
}

/** La chrome di una rotta da un ruolo risolto: tutto tranne `pageFade`. */
function routeChromeDi({ pageFade: _pageFade, ...chrome }: ChromeRuolo): RouteChrome {
    return chrome;
}

/** La chrome prima che una rotta ne dia una (il primo disegno prima della prima navigazione, una rotta senza dati): quella di
 *  un ruolo che non dice niente, senza apertura. `AppComponent` parte da qui. */
export function chromeSenzaRotta(aspetto: Aspetto): RouteChrome {
    return senzaRuolo(routeChromeDi(chromeRisolta({}, { ruoloPagina: {}, aspetto, apertura: false }, 'default')));
}

/** Senza rotta non c'è un ruolo da dichiarare: la chrome resta quella di `default`, ma `ruolo` non compare. */
function senzaRuolo({ ruolo: _ruolo, ...chrome }: RouteChrome): RouteChrome {
    return chrome;
}

/** I 4 ruoli di serie dell'Engine — sempre validi, a prescindere dal design system attivo. */
const RUOLI_DI_SERIE = new Set<PageRole>(['default', 'legal', 'error', 'naked']);

/** Spec di un ruolo fra le chiavi PROPRIE di `ruoloPagina`: `'toString'`/`'constructor'` non sono ruoli. */
function specDi(ruoli: RuoliDelSito, role: PageRole): SpecRuoloPagina | undefined {
    return Object.hasOwn(ruoli.ruoloPagina, role) ? ruoli.ruoloPagina[role] : undefined;
}

/** Un ruolo CUSTOM è valido solo se è una chiave di `ruoloPagina` del design system attivo — l'unico punto
 *  che lo scopre, al primo `buildSite()`, non a livello di tipo (vedi `PageRole`). */
function assertRuoloConosciuto(role: PageRole, ruoli: RuoliDelSito, context: string): void {
    if (RUOLI_DI_SERIE.has(role) || Object.hasOwn(ruoli.ruoloPagina, role)) return;
    const noti = [...RUOLI_DI_SERIE, ...Object.keys(ruoli.ruoloPagina)];
    throw new Error(
        `[SiteBuilder] ${context}: layout.role="${role}" non è un ruolo di serie né registrato con ` +
        `ruoloPagina: { "${role}": {...} } dal design system attivo — probabile typo. Ruoli noti: ${noti.join(', ')}.`
    );
}

/** Risolve il ruolo di una pagina nel bundle di comportamento dettato dal design system attivo.
 *  `'naked'` è fisso (`NAKED_CHROME`); `'error'`/`'legal'` hanno un default di Engine sovrascrivibile. */
function resolveRuoloPagina(role: PageRole, ruoli: RuoliDelSito): ChromeRuolo {
    // In forma piatta i campi sono tutti allo stesso livello: il ruolo vince campo per campo sul default dell'Engine.
    const spec = role === 'naked'
        ? appiattisciRuolo(NAKED_CHROME)
        : { ...appiattisciRuolo(chromeDiSerie(role)), ...appiattisciRuolo(specDi(ruoli, role)) };
    // L'atmosfera del ruolo parte da quella del sito, già risolta; solo dove lo smoke non è spento.
    const fnSmoke = role === 'naked' ? undefined : specDi(ruoli, role)?.smoke;
    const { aspetto } = ruoli;
    const smoke = typeof fnSmoke === 'function' && aspetto.smoke.enable && spec.showSmoke !== false
        ? risolviSmokeRuolo(aspetto.smoke, fnSmoke, contestoSmoke(aspetto.movimento, aspetto.colori.campioni, aspetto.colori.palette), role)
        : undefined;
    return { ...chromeRisolta(spec, ruoli, role), ...(smoke ? { smoke } : {}) };
}

/** L'aspetto dell'og:image di un ruolo: pannello e navbar come li lascia il ruolo (un ruolo spegne e basta, `fitViewport` toglie
 *  il pannello), e il suo `og` sopra quello del sito. Il tono resta quello del sito: l'og:image ne ha uno solo. */
function aspettoOgDiRuolo(role: PageRole, ruoli: RuoliDelSito): Aspetto {
    const { aspetto } = ruoli;
    const chrome = resolveRuoloPagina(role, ruoli);
    // Il default di Engine del ruolo (`'legal'` in `editoriale`) sotto quello che il design system scrive per lui.
    const og = role === 'naked' ? undefined : { ...chromeDiSerie(role).og, ...withoutUndefined(specDi(ruoli, role)?.og ?? {}) };
    return {
        ...aspetto,
        pannello: chrome.showPanel,
        navbar: { ...aspetto.navbar, show: chrome.showNav },
        og: {
            ...aspetto.og,
            tipo: og?.tipo ?? aspetto.og.tipo,
            fondo: og?.fondo ?? aspetto.og.fondo,
            marchio: { ...aspetto.og.marchio, ...withoutUndefined(og?.marchio ?? {}) },
            soloFoto: og?.soloFoto ?? aspetto.og.soloFoto,
            descrizione: og?.descrizione ?? aspetto.og.descrizione,
        },
    };
}

/** Un ruolo con `navbar.sopra` in un sito senza `shell.apertura`: la barra non avrebbe niente sopra cui stare. */
function assertNavbarSopraConApertura(ruoli: RuoliDelSito): void {
    if (ruoli.apertura) return;
    const ruoliSopra = Object.entries(ruoli.ruoloPagina).filter(([, spec]) => spec?.navbar?.sopra === true).map(([r]) => r);
    if (ruoliSopra.length === 0) return;
    throw new Error(
        `[SiteBuilder] ruoloPagina.${ruoliSopra.join(', ')}: navbar.sopra mette la navbar sopra l'apertura del sito, ma ` +
        `shell.apertura non c'è. Dichiara l'apertura in buildSite({ shell: { apertura } }), o togli navbar.sopra.`);
}

/** Un booleano di `configSEO`: se dichiarato deve esserlo davvero, altrimenti il build si ferma. */
function booleanoSEO(percorso: string, valore: unknown, predefinito: boolean): boolean {
    if (valore !== undefined && typeof valore !== 'boolean') {
        throw new Error(`[SiteBuilder] ${percorso}=${JSON.stringify(valore)} deve essere un booleano.`);
    }
    return valore ?? predefinito;
}

/** Una funzione di `configSEO`: se dichiarata deve esserlo davvero. */
function funzioneSEO<F extends (...args: never[]) => unknown>(percorso: string, valore: F | undefined): F | undefined {
    if (valore !== undefined && typeof valore !== 'function') {
        throw new Error(`[SiteBuilder] ${percorso} deve essere una funzione.`);
    }
    return valore;
}

/** Risolve `SiteDefinition.configSEO` con ogni default applicato. */
function risolviConfigSEO(definition: SiteDefinition): ConfigSEORisolta {
    const seo = definition.configSEO;
    if (seo && Object.hasOwn(seo, 'ogImage')) {
        throw new Error(
            `[SiteBuilder] configSEO.ogImage non c'è più: l'aspetto dell'og:image sta nel design system. configSEO: { ogImage: ` +
            `{ soloSfondo } } diventa og: { soloFoto } nel design system (extendDesignSystem), e un ruolo lo cambia con ` +
            `ruoloPagina.<ruolo>.og.soloFoto; otherSEO.ogImage.soloSfondo della pagina resta com'è.`);
    }
    for (const [percorso, valore] of [['configSEO', seo], ['configSEO.jsonld', seo?.jsonld]] as const) {
        if (valore !== undefined && (typeof valore !== 'object' || valore === null || Array.isArray(valore))) {
            throw new Error(`[SiteBuilder] ${percorso}=${JSON.stringify(valore)} deve essere un oggetto.`);
        }
    }
    return {
        formatBrowserTitle: funzioneSEO('configSEO.formatBrowserTitle', seo?.formatBrowserTitle),
        jsonld: {
            email: booleanoSEO('configSEO.jsonld.email', seo?.jsonld?.email, false),
            telefono: booleanoSEO('configSEO.jsonld.telefono', seo?.jsonld?.telefono, false),
            indirizzo: booleanoSEO('configSEO.jsonld.indirizzo', seo?.jsonld?.indirizzo, false),
            partitaIva: booleanoSEO('configSEO.jsonld.partitaIva', seo?.jsonld?.partitaIva, true),
            codiceFiscale: booleanoSEO('configSEO.jsonld.codiceFiscale', seo?.jsonld?.codiceFiscale, false),
        },
        dynamicSitemapCache: booleanoSEO('configSEO.dynamicSitemapCache', seo?.dynamicSitemapCache, true),
    };
}

/** Assembla e normalizza la SiteConfig finale combinando environment e definition. Espone anche i
 *  ruoli del design system attivo: servono a `normalizeSitePages` per interpretare i ruoli di pagina,
 *  senza rieseguire `shell.designSystem`. */
function buildFinalConfig(definition: SiteDefinition): { config: SiteConfig; ruoli: RuoliDelSito } {
    const cfg = environment.config;
    const shell = definition.shell ?? {};
    const preset = resolveDesignSystemPreset(shell.designSystem);
    // Un DesignSystemFactory scritto a mano (non via extendDesignSystem) non è validato altrove finché qualcuno lo seleziona;
    // uno di extendDesignSystem lo è già, col nome del file che lo scrive.
    validaSeNonValidato('shell.designSystem', preset);
    const aspetto = risolviAspetto(preset);
    const ruoli: RuoliDelSito = { ruoloPagina: preset.ruoloPagina ?? {}, aspetto, apertura: shell.apertura != null };
    assertNavbarSopraConApertura(ruoli);
    const login = normalizeLoginPage(definition.slot?.login);
    // Il registro del consenso: host di terzi, fornitore e paese dei server validati qui, quindi al build (`generate:statics`) e all'avvio.
    assertConsentMap(CONSENT_MAP);
    const legalPages = resolveLegalPages(definition.legal, hasCookiesConfigured(definition.isWebApp ?? false, login.page != null && login.showInHeader));
    const cookieSlot = definition.legal.cookie;
    const cookiePage = cookieSlot == null ? null : typeof cookieSlot === 'object' ? cookieSlot.page : cookieSlot;
    const config: SiteConfig = {
        appName: environment.appName,
        aggiornamento: { ...definition.aggiornamento },
        version: normalizeVersion(environment.version) || '1.0.0',
        description: cfg.description ?? {},
        aspetto,
        showLoginInHeader: login.showInHeader,
        showNotifications: shell.showNotifications ?? false,
        isWebApp: definition.isWebApp ?? false,
        // Lo stile dei bottoni può chiedere funzioni OpenType come quello dei font: il taglio le tiene per entrambi.
        fonts: resolveFonts({ ...aspetto.font, stile: { ...aspetto.font.stile, bottoni: aspetto.bottoni.stile, footerTitoli: aspetto.footer.titoli } }),
        configSEO: risolviConfigSEO(definition),
        prefetch: shell.prefetch ?? false,
        blobUrl: definition.backend?.blobUrl,
        apertura: shell.apertura ?? null,
        menuUtente: shell.menuUtente ?? null,
        errore: { suggerimenti: definition.errore?.suggerimenti ?? [], pagina: definition.errore?.pagina ?? null },
        errorChrome: resolveRuoloPagina('error', ruoli),
        ogRuoli: Object.fromEntries([...RUOLI_DI_SERIE, ...Object.keys(ruoli.ruoloPagina)].map(r => [r, aspettoOgDiRuolo(r, ruoli)])),
        loginPage: login.page,
        homePage: definition.slot?.home ?? null,
        legalPages,
        cookiePolicy: legalPages.find(spec => spec.page === cookiePage)?.page ?? null,
    };
    return { config, ruoli };
}

/** Quello che `processPages` riempie, lingua dopo lingua: un oggetto solo, creato da `buildSite`. */
interface RaccoltaPagine {
    pageMap: Map<string, PageInfo>;
    serverRenderEntries: ServerRenderEntry[];
    dynamicPages: Map<PageType, DynamicPageEntry>;
    contentLoaders: Map<PageType, ContentLoader>;
    auditPaths: string[];
    siteMapPages: SitemapEntry[];
}

/**
 * Percorre l'albero pagine e popola mappe di lookup, configurazione SSR e sitemap per la lingua data.
 * @throws Se rileva PageType duplicati o path interni duplicati.
 */
function processPages(pages: SitePage[], acc: RaccoltaPagine, loginPageType: PageType | null, lang: string, defaultLang: string): SitemapEntry[] {
    const { pageMap, serverRenderEntries, dynamicPages, contentLoaders, auditPaths, siteMapPages } = acc;
    const seenInternalPaths = new Map<string, PageType>();
    /** Registra la pagina in `pageMap`: un PageType già visto in questa lingua ferma il build. */
    const registerPage = (type: PageType, info: PageInfo): void => {
        const key = pageMapKey(type, lang, defaultLang);
        if (pageMap.has(key)) {
            throw new Error(`[SiteBuilder] PageType duplicato rilevato: "${String(type)}" (lingua "${lang}"). Ogni pagina deve avere un pageType unico.`);
        }
        pageMap.set(key, info);
    };

    const walk = (nodes: SitePage[], parent: string, trail: readonly string[]): SitemapEntry[] =>
        nodes.flatMap((page) => {
            if (!page.enabled) return [];

            if (isExternalPage(page)) {
                registerPage(page.pageType, { title: page.title, path: page.externalUrl, isExternal: true });
                return [];
            }

            const pathProblem = pagePathProblem(page.path, lang, defaultLang);
            if (pathProblem) {
                const chi = isParentPage(page) ? `del contenitore${page.title ? ` "${page.title}"` : ''}` : `di "${String(page.pageType)}"`;
                throw new Error(`[SiteBuilder] Il path ${JSON.stringify(page.path) ?? 'undefined'} ${chi} ${pathProblem}: la pagina non si aprirebbe mai.`);
            }
            const resolvedSegment = resolvePagePath(page.path, lang, defaultLang);
            const fullPath = `/${[parent, resolvedSegment].filter(Boolean).join('/')}`.replace(/\/+/g, '/');

            if (isParentPage(page)) return walk(page.children, fullPath, page.title ? [...trail, page.title] : trail);

            // Lingua di default, senza prefisso: le rotte delle altre lingue e quelle d'errore vengono prima nel router
            // (routing.ts), e i percorsi che il server Node serve da sé non arrivano mai ad Angular: una pagina che comincia
            // con uno di quei segmenti non si aprirebbe mai.
            if (lang === defaultLang) {
                const first = fullPath.split('/').find(Boolean);
                const riservato = reservedMatch(fullPath);
                if (riservato || (first !== undefined && first !== defaultLang && environment.availableLanguages.includes(first))) {
                    throw new Error(`[SiteBuilder] Il percorso "${fullPath}" di "${String(page.pageType)}" ${riservato ? `è di "/${riservato}", ` : `comincia con "${first}", `}`
                        + (riservato ? `servito dal server o dall'Engine (segmenti: ${RESERVED_SEGMENTS.join(', ')}; e i file alla radice come sitemap.xml)` : `il prefisso della lingua "${first}"`)
                        + ': la pagina non si aprirebbe mai. Scegli un altro percorso.');
                }
            }

            if (seenInternalPaths.has(fullPath)) {
                const engineMap = page.pageType === SITE_MAP_PAGE || seenInternalPaths.get(fullPath) === SITE_MAP_PAGE;
                throw new Error(`[SiteBuilder] Path interno duplicato rilevato: "${fullPath}".` + (engineMap
                    ? ' È l\'indirizzo della Mappa del sito che l\'Engine aggiunge da sé: per usare una tua pagina dichiara `legal: { siteMap: false }` in site.ts (oppure scegli un altro percorso).'
                    : ''));
            }
            const noindex = page.pageType === loginPageType ? (page.noindex ?? true) : !!page.noindex;
            registerPage(page.pageType, {
                title: page.title,
                path: fullPath,
                isExternal: false,
                description: page.description,
                ogImage: page.ogImage,
                ogType: page.ogType ?? 'website',
                structuredData: page.structuredData,
                noindex,
                requiresAuth: !!page.requiresAuth,
                requiresRole: page.requiresRole === undefined ? undefined : [page.requiresRole].flat(),
                ...(page.inheritedRoles && { inheritedRoles: page.inheritedRoles }),
            });
            seenInternalPaths.set(fullPath, page.pageType);
            if (page.contentLoader) contentLoaders.set(page.pageType, page.contentLoader);

            const renderMode = page.requiresAuth ? 'client' : (page.renderMode ?? 'server');
            serverRenderEntries.push({ path: fullPath, renderMode, requiresAuth: !!page.requiresAuth, noindex });

            const isLiveAuditEndpoint = page.liveAudit !== false && !page.requiresAuth && renderMode === 'server' && !hasUnresolvedPathParam(fullPath) && lang === defaultLang;
            if (isLiveAuditEndpoint) {
                auditPaths.push(page.liveAudit ? `${fullPath}?${new URLSearchParams(page.liveAudit.query)}` : fullPath);
            }

            // Mappa del sito in HTML: anche le pagine fuori indice, che la `sitemap.xml` non elenca ma sono posti dove andare.
            if (!page.requiresAuth && page.inSiteMap !== false && page.pageType !== loginPageType && !hasUnresolvedPathParam(fullPath)) {
                siteMapPages.push({ path: fullPath, description: page.description, lang, pageType: page.pageType, trail });
            }
            if (page.requiresAuth || noindex) return [];
            if (hasUnresolvedPathParam(fullPath)) {
                if (page.dynamicParams) {
                    const existing = dynamicPages.get(page.pageType);
                    if (existing) {
                        existing.pathByLang[lang] = fullPath;
                    } else {
                        dynamicPages.set(page.pageType, {
                            pageType: page.pageType,
                            description: page.description,
                            pathByLang: { [lang]: fullPath },
                            dynamicParams: page.dynamicParams,
                        });
                    }
                } else if (isDevMode()) {
                    console.warn(`[SiteBuilder] "${fullPath}" è una rotta parametrica: esclusa da sitemap/llms.txt statici (il catalogo concreto arriva da un'API a runtime, non enumerabile a build time). Aggiungi \`dynamicParams\` alla pagina per includerla in sitemap.xml e llms.txt dinamici.`);
                }
                return [];
            }
            return [{ path: fullPath, description: page.description, lang, pageType: page.pageType }];
        });

    return walk(pages, resolveLangPrefix(lang, defaultLang), []);
}

/** Lancia errore se lo slot punta a un PageType non registrato o disabilitato. */
function assertSlotResolved(slotName: string, type: PageType, pageMap: Map<string, PageInfo>): void {
    if (!pageMap.has(type)) {
        throw new Error(
            `[SiteBuilder] Slot "${slotName}" punta a "${String(type)}", non registrato: ` +
            `dichiaralo in "pages" (e verifica che non sia "enabled: false"), oppure rimuovi lo slot.`
        );
    }
}

/** Valida che tutti gli slot di ruolo pagina puntino a pagine registrate. */
function validatePageRefs(config: SiteConfig, legalPages: readonly LegalPageSpec[], pageMap: Map<string, PageInfo>): void {
    if (config.loginPage) assertSlotResolved('loginPage', config.loginPage, pageMap);
    // Una pagina di login riservata (anche solo perché sta in un contenitore riservato) rimanderebbe authGuard a sé stessa, senza fine.
    if (config.loginPage && pageMap.get(config.loginPage)?.requiresAuth) {
        throw new Error(`[SiteBuilder] Slot "loginPage" punta a "${String(config.loginPage)}", che richiede il login (requiresAuth o requiresRole, `
            + 'anche ereditati da un contenitore): chi non è loggato tornerebbe al login senza fine. Spostala fuori dal contenitore riservato.');
    }
    if (config.loginPage && !config.menuUtente) {
        throw new Error('[SiteBuilder] Login acceso (slot.login) senza shell.menuUtente: serve il menu utente del progetto, '
            + "un componente del progetto (es. menuUtente: () => import('./components/shared/user-nav/user-nav.component').then(m => m.UserNavComponent)).");
    }
    if (config.homePage) assertSlotResolved('homePage', config.homePage, pageMap);
    // L'Engine ci rimanda senza parametri (marchio, authGuard, ritorno dopo il login): con un `:param` il link sarebbe `/login/:x`, alla lettera.
    for (const [slot, type] of [['loginPage', config.loginPage], ['homePage', config.homePage]] as const) {
        const path = type ? pageMap.get(type)?.path : undefined;
        if (path !== undefined && hasUnresolvedPathParam(path)) {
            throw new Error(`[SiteBuilder] Slot "${slot}" punta a "${String(type)}", il cui percorso ha un parametro ("${path}"): serve una pagina con un indirizzo fisso.`);
        }
    }
    for (const spec of legalPages) {
        assertSlotResolved(`legal["${spec.markdown ?? spec.folder}"]`, spec.page, pageMap);
    }
}

/** Le pagine della fascia in fondo al footer (`ShellNavContext.legalPages`): `legalPages` (non filtrata dall'override) più la
 *  mappa del sito, se accesa. L'ordine è deciso qui, non dal footer né dal figlio: Mappa del sito, poi le policy nell'ordine
 *  di `STANDARD` in legal-pages.ts (privacy, cookie, termini, note legali, accessibilità) e le `extra`. Una pagina che non
 *  risolve in `pageMap` resta fuori. */
function legalStripPageList(legalPages: readonly LegalPageSpec[], pageMap: Map<string, PageInfo>, defaultLang: string, siteMap: boolean): PageType[] {
    return [...(siteMap ? [SITE_MAP_PAGE] : []), ...legalPages.map(spec => spec.page)]
        .filter(page => pageMap.has(pageMapKey(page, defaultLang, defaultLang)));
}

/** Almeno una pagina mostra lo smoke? Stessa regola di `AppComponent.showSmoke` (`chromeShowsSmoke`). */
function anyPageShowsSmoke(pages: readonly SitePage[]): boolean {
    return pages.some(page => {
        if (!page.enabled) return false;
        if (isParentPage(page)) return anyPageShowsSmoke(page.children);
        if (page.kind !== 'leaf') return false;
        return chromeShowsSmoke(page.chrome);
    });
}

/** Lo smoke su una rotta, a smoke acceso nel design system: lo decide il ruolo (`showSmoke`), e un ruolo che non lo dice lo
 *  mostra, tranne in una vista full-bleed (`fitViewport`). Il pannello non conta. Regola unica per il build
 *  (`anyPageShowsSmoke`) e per la shell (`AppComponent.showSmoke`). */
export function chromeShowsSmoke(chrome: RouteChrome): boolean {
    return chrome.showSmoke ?? !(chrome.fitViewport ?? false);
}

/** Spegne (`enabled: false`) la pagina con quel PageType, ovunque sia nell'albero. */
function disablePage(pages: SitePage[], type: PageType): void {
    for (const page of pages) {
        if (page.pageType === type) page.enabled = false;
        if (isParentPage(page)) disablePage(page.children, type);
    }
}

/** Costruisce e valida il ContestoSito dalla SiteDefinition.
 *  @throws Se ci sono duplicati, slot non risolti o la Cookie Policy manca a un sito con cookie. */
export function buildSite(definition: SiteDefinition): BuiltSite {

    const { config: finalConfig, ruoli } = buildFinalConfig(definition);

    const ctx: SitePageContext = {
        isWebApp: finalConfig.isWebApp,
        showLoginInHeader: finalConfig.showLoginInHeader,
    };
    const declaredPages = definition.pages(ctx);

    const declaredPageTypes = collectDeclaredPageTypes(declaredPages, new Set<PageType>());
    const allLegalPages = finalConfig.legalPages;
    const managedLegalPages = filterManagedLegalPages(allLegalPages, declaredPageTypes);

    const policySection = buildPolicySection(managedLegalPages);
    // Mappa del sito: accesa di serie (`legal.siteMap: false` la spegne), in coda alle pagine dichiarate e alle policy.
    const siteMapOn = definition.legal.siteMap !== false;
    const sitePages = normalizeSitePages([...declaredPages, ...(policySection ? [policySection] : []), ...(siteMapOn ? [buildSiteMapPage()] : [])], ruoli);
    // Lo smoke acceso dal design system ma che nessuna pagina mostra (tutti i ruoli lo spengono) è come spento: così `AppearanceService.smokeAvailable`
    // e il controllo di pausa non compaiono per un effetto che non si vede mai, e la voce `smokePaused` non entra nella Cookie Policy.
    // Contano anche le pagine d'errore (ruolo 'error', fuori dalla DSL delle pagine): uno smoke acceso solo lì resta acceso.
    if (finalConfig.aspetto.smoke.enable && !anyPageShowsSmoke(sitePages) && !chromeShowsSmoke(finalConfig.errorChrome)) {
        finalConfig.aspetto.smoke.enable = false;
    }
    // Login spento (Features.Login): la pagina puntata da `loginPage` resta dichiarata ma non viene
    // creata, come una pagina con `enabled: false`.
    if (definition.slot?.login != null && !environment.features?.login) {
        disablePage(sitePages, definition.slot.login);
    }

    const acc: RaccoltaPagine = {
        pageMap: new Map<string, PageInfo>(),
        serverRenderEntries: [],
        dynamicPages: new Map<PageType, DynamicPageEntry>(),
        contentLoaders: new Map<PageType, ContentLoader>(),
        auditPaths: [],
        siteMapPages: [],
    };
    const { pageMap, serverRenderEntries, dynamicPages, contentLoaders, auditPaths, siteMapPages } = acc;
    const defaultLang = environment.defaultLang;
    let sitemap: SitemapEntry[] = [];

    for (const lang of environment.availableLanguages) {
        sitemap = sitemap.concat(processPages(sitePages, acc, finalConfig.loginPage ?? null, lang, defaultLang));
    }

    validatePageRefs(finalConfig, allLegalPages, pageMap);

    return {
        config: finalConfig,
        pages: sitePages.filter(isInternalPage),
        legalStripPages: legalStripPageList(allLegalPages, pageMap, defaultLang, siteMapOn),
        serverRenderEntries,
        getPath: (type: PageType, lang = defaultLang) => pageMap.get(pageMapKey(type, lang, defaultLang))?.path ?? null,
        getPageInfo: (type: PageType, lang = defaultLang) => pageMap.get(pageMapKey(type, lang, defaultLang)) ?? null,
        hasLoginPageSlot: definition.slot?.login != null,
        getLegalPage: (type: PageType) => managedLegalPages.find(spec => spec.page === type) ?? null,
        getSitemapEntries: () => sitemap,
        getSiteMapPages: () => siteMapPages,
        getAuditPaths: () => auditPaths,
        getDynamicPages: () => Array.from(dynamicPages.values()),
        getContentLoader: (type: PageType) => contentLoaders.get(type) ?? null,
    };
}
