import type { Type } from '@angular/core';
import type { PageBaseComponent } from '../pages/page-base.component';
import type { PageType } from '../../../site';
import type { LocalizedPath, ParentPageInput, SitePageInput } from '../siteBuilder';
import { CONSENT_MAP } from '../../services/consent-registry';
import { ConsentCategory, type ConsentEntry } from '../services/cookie/cookie-type';
import { environment } from '../../../../environments/environment';
import { FooterField } from '../footer-field';

/** Funzioni del sito che cambiano il testo delle pagine legali: login pubblico, moduli, posta, segnalazioni di errore, strumenti di
 *  statistica e profilazione (e `tracking` se ce n'è uno), esistenza della Cookie Policy. Le prime due hanno anche una parte Markdown
 *  del progetto (`assets/legal/<pagina>/<nome>/<lingua>.md`, la finalità), obbligatoria a funzione accesa e mai letta a funzione spenta;
 *  il resto lo scrive l'Engine (`legal-texts.ts`). */
export type LegalPartial = 'login' | 'form' | 'mail' | 'errorReporting' | 'analytics' | 'profiling' | 'tracking' | 'cookiePolicy' | 'userContent';

/** Parti Markdown del progetto legate a una funzione: le sole che una pagina può dichiarare in `LegalRecipe.partials`. */
export type LegalMarkdownPartial = Extract<LegalPartial, 'login' | 'form' | 'userContent'>;

/** Sezione d'identità in coda a una policy: titolo (chiave i18n) e campi di `Identity` che la pagina
 *  deve mostrare, nell'ordine; un campo non valorizzato non compare, e senza campi la sezione non c'è. */
export interface LegalIdentity {
    titleKey: string;
    fields: readonly FooterField[];
}

/** Quale testo l'Engine scrive in una pagina composta, accanto ai Markdown del progetto (`legal-texts.ts`). */
export type LegalEngineText = 'privacy' | 'cookie' | 'termini' | 'noteLegali' | 'accessibilita';

/** Come si compone una policy: parti Markdown del progetto per funzione, testo dell'Engine, elenco cookie dopo l'intro, identità in coda. */
export interface LegalRecipe {
    partials?: readonly LegalMarkdownPartial[];
    cookieList?: boolean;
    /** Testo calcolato dall'Engine; assente nelle pagine con `markdown`, che sono il file e basta. */
    engine?: LegalEngineText;
    identity?: LegalIdentity;
    /** La pagina chiude con un testo del progetto (`outro/`). Solo le Note legali: nella Privacy e nei Termini la chiusura la scrive
     *  l'Engine, e un `outro/` rimasto da prima la ripeterebbe, quindi `generate:statics` lo rifiuta. */
    outro?: boolean;
}

const F = FooterField;
const CONTATTI = [F.Email, F.Pec, F.Telefono] as const;
/** Privacy e Cookie (art. 13 GDPR): chi è il titolare e come contattarlo, DPO compreso. */
const IDENTITA_TITOLARE: LegalIdentity = {
    titleKey: 'titolareDelTrattamentoAzienda',
    fields: [F.RagioneSociale, F.SedeLegale, F.PartitaIvaCodiceFiscale, F.TitolareDelTrattamento, F.ResponsabileProtezioneDati, ...CONTATTI],
};
/** Termini: chi fornisce il servizio e come contattarlo. */
const IDENTITA_GESTORE: LegalIdentity = {
    titleKey: 'gestoreSitoPolicy',
    fields: [F.RagioneSociale, F.SedeLegale, F.PartitaIvaCodiceFiscale, ...CONTATTI],
};
/** Note legali (D.Lgs. 70/2003 art. 7, art. 2250 c.c.): identità completa dell'impresa. */
const IDENTITA_NOTE_LEGALI: LegalIdentity = {
    titleKey: 'gestoreSitoPolicy',
    fields: [F.RagioneSociale, F.SedeLegale, F.PartitaIvaCodiceFiscale, F.RegistroImprese, F.NumeroRea, F.Albo,
        F.TitoloProfessionale, F.StatoRilascio, F.NormeProfessionali, F.AutoritaVigilanza,
        F.CapitaleSociale, F.CapitaleVersato, F.CapitaleVersatoImporto, F.SocioUnico, F.InLiquidazione, ...CONTATTI],
};
/** Dichiarazione di accessibilità: i recapiti per segnalare una barriera. Email e PEC entrambe: l'identità ha sempre almeno una delle due
 *  (`GET /identity`), quindi la pagina ha sempre un indirizzo a cui scrivere. */
const IDENTITA_CONTATTI: LegalIdentity = {
    titleKey: 'contattiAzienda',
    fields: [F.RagioneSociale, F.Email, F.Pec, F.Telefono],
};

/** Testi del progetto di una policy, come caricati: l'intro (aperta dal titolo `# `), le parti Markdown delle funzioni accese e l'outro
 *  facoltativo. Il PolicyComponent li compone col testo dell'Engine (`composeLegalPage`). Una pagina scritta tutta dall'Engine (Cookie
 *  Policy, accessibilità) non ha testi: intro vuota. Con `markdown` l'intro è il file intero. */
export interface LegalContent {
    intro: string;
    parts: Partial<Record<LegalMarkdownPartial, string>>;
    outro: string | null;
}

/** Una voce di CONSENT_MAP con un fornitore: un terzo che riceve i dati dal browser come titolare autonomo. */
export function hasThirdPartyConsentEntries(): boolean {
    return (Object.values(CONSENT_MAP) as ConsentEntry[]).some(c => c.provider != null);
}

/** Quali parti contestuali sono attive: `Features` compilato (login solo se pubblico: quello riservato
 *  è degli amministratori), categorie di CONSENT_MAP, esistenza della Cookie Policy. */
export function activeLegalPartials(
    features: { publicLogin: boolean; forms: boolean; mail: boolean; errorReporting: boolean; userContent: boolean } | undefined,
    hasCookiePolicy: boolean,
): Record<LegalPartial, boolean> {
    const categories = (Object.values(CONSENT_MAP) as ConsentEntry[]).map(c => c.category);
    const analytics = categories.includes(ConsentCategory.Analytics);
    const profiling = categories.includes(ConsentCategory.Profiling);
    return {
        login: features?.publicLogin ?? false,
        form: features?.forms ?? false,
        mail: features?.mail ?? false,
        errorReporting: features?.errorReporting ?? false,
        userContent: features?.userContent ?? false,
        analytics,
        profiling,
        tracking: analytics || profiling,
        cookiePolicy: hasCookiePolicy,
    };
}

const partialsDelSito = new Map<boolean, Readonly<Record<LegalPartial, boolean>>>();
/** Le parti attive del sito servito (`environment.features` compilato e CONSENT_MAP non cambiano a processo avviato): calcolate una volta,
 *  per il resolver che carica i testi e per la pagina che li compone. `hasCookiePolicy` = `SiteConfig.cookiePolicy != null`. */
export function siteLegalPartials(hasCookiePolicy: boolean): Readonly<Record<LegalPartial, boolean>> {
    let attive = partialsDelSito.get(hasCookiePolicy);
    if (!attive) partialsDelSito.set(hasCookiePolicy, attive = activeLegalPartials(environment.features, hasCookiePolicy));
    return attive;
}

/** Segmento della rotta sotto `policy/`: uno per tutte le lingue, o uno per lingua (stessa forma di
 *  `path` delle pagine). Negli slot standard una lingua senza chiave usa il segmento inglese dell'Engine; nelle
 *  `extra`, come nelle pagine, quello della lingua di default. */
export type LegalPath = LocalizedPath;

/** Una pagina legale in uno slot: il suo `PageType`, con il segmento di rotta e un Markdown sostitutivo se servono
 *  (stessa forma di `loginPage`: il `PageType` nudo basta). La data di ultimo aggiornamento non si dichiara: la calcola
 *  il server dal testo composto (`server/legal-versions.ts`), salvo nella Dichiarazione di accessibilità.
 *  `markdown: 'nome'` fa della pagina il file `assets/legal/<nome>.<lingua>.md`: niente testi composti
 *  dall'Engine (dati di navigazione compresi), stato di accessibilità né sezione identità; la Cookie Policy tiene
 *  elenco cookie e pannello. */
export type LegalSlot = PageType | LegalSlotFields;

/** I campi di uno slot dato in forma d'oggetto. */
interface LegalSlotFields { page: PageType; path?: LegalPath; markdown?: string }

/** Campi della Dichiarazione di accessibilità formale, tolta dall'Engine: uno slot che li ha ancora ferma il build e dice cosa fare. */
const CAMPI_DICHIARAZIONE = ['obbligato', 'stato', 'nonAccessibili', 'redatta', 'updated'] as const;

/** Pagina legale in più (es. diritto di recesso): stesso trattamento delle standard (rotta sotto
 *  `policy/`, markdown in `assets/legal`, link nella fascia del footer), ma rotta e testi li dichiari tu. */
export interface ExtraLegalPage {
    page: PageType;
    /** Segmento sotto `policy/`, uno solo o uno per lingua. */
    path: LegalPath;
    /** Chiave i18n del titolo. */
    titleKey: string;
    /** Chiave i18n della descrizione. */
    descriptionKey: string;
    /** Nome del file: `assets/legal/<markdown>.<lingua>.md`, uno per lingua, aperto dal titolo `# `. */
    markdown: string;
}

/** Sezione `legal` di `site.ts`: uno slot per pagina standard, valorizzato col `PageType` che il
 *  progetto sceglie. È lo slot a dare il significato: rotta, titolo e markdown li sa l'Engine. */
export interface LegalDefinition {
    /** Privacy Policy: obbligatoria, ogni sito riceve almeno l'IP dei visitatori. */
    privacy: LegalSlot;
    /** Cookie Policy: obbligatoria se il sito usa cookie di progetto o PWA (errore al build se manca);
     *  senza cookie la pagina non viene creata anche se lo slot è valorizzato. */
    cookie?: LegalSlot;
    termsOfService?: LegalSlot;
    legalNotice?: LegalSlot;
    /** «Impegno per l'accessibilità», scritto dall'Engine. Una Dichiarazione di accessibilità (dovuta dalla Pubblica Amministrazione,
     *  Legge 4/2004) è un testo del progetto: `markdown`. */
    accessibility?: LegalSlot;
    /** Pagine legali in più, in coda alle standard. */
    extra?: readonly ExtraLegalPage[];
    /** Mappa del sito in HTML (WCAG 2.4.5, secondo modo di trovare le pagine): **accesa di serie**, nella fascia delle policy del footer, senza dichiarare niente.
     *  `false` la spegne (e con lei la rotta e il link). Non è una pagina legale: ne condivide solo la fascia del footer. */
    siteMap?: boolean;
}

/** Pagina legale risolta: quella che l'Engine crea davvero. */
export interface LegalPageSpec {
    page: PageType;
    path: LegalPath;
    titleKey: string;
    descriptionKey: string;
    /** Cartella `assets/legal/<folder>/` dei testi del progetto di una pagina composta; assente con `markdown` e nelle pagine scritte
     *  tutte dall'Engine (Cookie Policy, accessibilità). */
    folder?: string;
    recipe: LegalRecipe;
    /** Markdown sostitutivo: la pagina è `assets/legal/<markdown>.<lingua>.md`, senza composizione. */
    markdown?: string;
    /** True per le pagine di `extra` (sempre con `markdown`). */
    extra?: boolean;
    /** Slot standard da cui viene la pagina (bersaglio dei link `policy:<slot>`); assente per le `extra`. */
    slot?: StandardSlot;
}

/** Slot standard, nell'ordine della fascia del footer: validi anche come bersaglio di `policy:<slot>`. */
export const STANDARD_SLOTS = ['privacy', 'cookie', 'termsOfService', 'legalNotice', 'accessibility'] as const;
export type StandardSlot = (typeof STANDARD_SLOTS)[number];

/** Rotta, chiavi i18n, cartella e ricetta di ogni slot standard, nell'ordine della fascia del footer. */
const STANDARD: Record<StandardSlot, Omit<LegalPageSpec, 'page' | 'slot'>> = {
    privacy: {
        path: 'privacy', titleKey: 'privacyPolicyMenu', descriptionKey: 'privacyPolicyDescrizione', folder: 'privacy',
        recipe: { engine: 'privacy', partials: ['login', 'form', 'userContent'], identity: IDENTITA_TITOLARE },
    },
    cookie: {
        path: 'cookie', titleKey: 'cookiePolicyMenu', descriptionKey: 'cookiePolicyDescrizione',
        recipe: { engine: 'cookie', cookieList: true, identity: IDENTITA_TITOLARE },
    },
    termsOfService: {
        path: { it: 'termini', en: 'terms' }, titleKey: 'terminiPolicyMenu', descriptionKey: 'terminiPolicyDescrizione', folder: 'TOS',
        recipe: { engine: 'termini', partials: ['login', 'form', 'userContent'], identity: IDENTITA_GESTORE },
    },
    legalNotice: {
        path: 'legal', titleKey: 'noteLegaliPolicyMenu', descriptionKey: 'noteLegaliPolicyDescrizione', folder: 'legal',
        recipe: { engine: 'noteLegali', identity: IDENTITA_NOTE_LEGALI, outro: true },
    },
    accessibility: {
        path: { it: 'accessibilita', en: 'accessibility' }, titleKey: 'accImpegnoMenu', descriptionKey: 'accImpegnoDescrizione',
        recipe: { engine: 'accessibilita', identity: IDENTITA_CONTATTI },
    },
};

/** Link a un'altra pagina legale nei testi Markdown: `[Cookie Policy](policy:cookie)`, bersaglio = nome dello slot. */
export const LEGAL_LINK = /\[([^\]]*)\]\(policy:([A-Za-z]+)\)/g;

/** Riscrive i link `policy:<slot>` nel percorso della pagina di quello slot (`pathOf`, già nella lingua giusta);
 *  una pagina che non esiste lascia il solo testo del link. */
export function resolveLegalLinks(markdown: string, pathOf: (slot: string) => string | null): string {
    return markdown.replace(LEGAL_LINK, (_, text: string, slot: string) => {
        const path = pathOf(slot);
        return path != null ? `[${text}](${path})` : text;
    });
}

/** Nome di un Markdown sostitutivo o di una pagina `extra`: un solo nome di file, senza estensione né lingua. */
export const LEGAL_MARKDOWN_NAME = /^[A-Za-z0-9_-]+$/;

function unwrap(slot: LegalSlot): LegalSlotFields {
    return typeof slot === 'object' ? slot : { page: slot };
}

/** Nome valido e non già usato da un'altra pagina (senza maiuscole: su Windows e macOS coincidono). */
function checkMarkdownName(name: string, where: string, seen: Set<string>): void {
    if (!LEGAL_MARKDOWN_NAME.test(name)) {
        throw new Error(`[SiteBuilder] ${where}: markdown "${name}" non valido (lettere, cifre, "_" e "-": il file è assets/legal/<markdown>.<lingua>.md).`);
    }
    if (seen.has(name.toLowerCase())) throw new Error(`[SiteBuilder] ${where}: markdown "${name}" usato da più pagine legali.`);
    seen.add(name.toLowerCase());
}

/** Segmento per ogni lingua del sito: quello dichiarato dal progetto, poi quello dell'Engine, poi
 *  l'inglese dell'Engine per una lingua che nessuno dei due nomina (es. `fr`). */
export function pathPerLingua(engine: LegalPath, progetto: LegalPath | undefined): LegalPath {
    if (typeof progetto === 'string') return progetto;
    if (typeof engine === 'string' && progetto == null) return engine;
    const base: Partial<Record<string, string>> = typeof engine === 'string' ? {} : engine;
    const neutro = typeof engine === 'string' ? engine : (engine['en'] ?? Object.values(engine)[0] ?? '');
    return Object.fromEntries(environment.availableLanguages.map(lang =>
        [lang, progetto?.[lang] ?? base[lang] ?? neutro]));
}

/** Pagine legali del sito: gli slot valorizzati, con la Cookie Policy solo se `usesCookies`
 *  (`hasCookiesConfigured`), poi `extra`. */
export function resolveLegalPages(legal: LegalDefinition, usesCookies: boolean): LegalPageSpec[] {
    if (usesCookies && legal.cookie == null) {
        throw new Error(
            '[SiteBuilder] Il sito usa cookie (PWA, login pubblico o voci in CONSENT_MAP) ma `legal.cookie` non è ' +
            'valorizzato in site.ts: la Cookie Policy è obbligatoria, assegnale un PageType.'
        );
    }
    // Le regole sui contenuti caricati (TOS/userContent: cosa è vietato, come si segnala, come si contesta una rimozione) stanno nei Termini.
    if (environment.features?.userContent && legal.termsOfService == null) {
        throw new Error(
            '[SiteBuilder] Features.UserContent è acceso ma `legal.termsOfService` non è valorizzato in site.ts: le regole sui ' +
            'contenuti caricati dagli utenti (Digital Services Act, artt. 14, 16 e 17) stanno nei Termini, assegna loro un PageType.'
        );
    }
    const markdownNames = new Set<string>();
    const standard = STANDARD_SLOTS
        .filter(slot => legal[slot] != null && (slot !== 'cookie' || usesCookies))
        .map((slot): LegalPageSpec => {
            const declared = unwrap(legal[slot]!);
            // Un site.ts scritto per la Dichiarazione formale: le date le calcola il server, e il testo di una Dichiarazione è del progetto.
            const residui = CAMPI_DICHIARAZIONE.filter(k => (declared as unknown as Record<string, unknown>)[k] !== undefined);
            if (residui.length) {
                throw new Error(`[SiteBuilder] legal.${slot}: ${residui.join(', ')} non esistono più. La pagina sull'accessibilità dell'Engine è l'Impegno, ` +
                    'con la data calcolata dal server; una Dichiarazione di accessibilità (Pubblica Amministrazione) è un testo tuo: `markdown` nello slot.');
            }
            const spec: LegalPageSpec = { ...STANDARD[slot], ...declared, slot, path: pathPerLingua(STANDARD[slot].path, declared.path) };
            if (declared.markdown == null) return spec;
            checkMarkdownName(declared.markdown, `legal.${slot}`, markdownNames);
            // Il testo è del progetto; l'elenco cookie resta dell'Engine, perché lo genera CONSENT_MAP.
            return { ...spec, recipe: { cookieList: spec.recipe.cookieList } };
        });
    const extra = (legal.extra ?? []).map((page): LegalPageSpec => {
        checkMarkdownName(page.markdown, 'legal.extra', markdownNames);
        return { ...page, recipe: {}, extra: true };
    });
    return [...standard, ...extra];
}

// import dinamico → nessun arco statico Engine→dominio; un solo chunk condiviso per le policy.
const loadPolicyComponent = (): Promise<Type<PageBaseComponent<LegalContent>>> =>
    import('../pages/policy/policy.component').then(m => m.PolicyComponent);

/** Sottoinsieme gestito dall'Engine: esclude le pagine il cui `PageType` il progetto ha già
 *  dichiarato a mano in `pages` (override — la sua vince, l'Engine non la crea e non ne carica il
 *  Markdown). */
export function filterManagedLegalPages(
    legalPages: readonly LegalPageSpec[],
    declared: ReadonlySet<PageType>,
): readonly LegalPageSpec[] {
    return legalPages.filter(spec => !declared.has(spec.page));
}

/** Nodo `policy/` con le pagine legali gestite dall'Engine (già filtrate da `filterManagedLegalPages`); null se vuota. Iniettato automaticamente da `buildSite`, stesso trattamento per ogni voce: la differenza vive solo nei dati. */
export function buildPolicySection(managed: readonly LegalPageSpec[]): ParentPageInput | null {
    if (managed.length === 0) return null;
    // role: 'legal' le affida al design system attivo tramite ruoloPagina.legal. Di serie niente
    // smoke (LEGAL_CHROME_DEFAULT); il ruolo può spegnere altro, mai accendere ciò che il design system tiene spento.
    const children: SitePageInput[] = managed.map(spec => ({
        path: spec.path,
        title: spec.titleKey,
        description: spec.descriptionKey,
        pageType: spec.page,
        component: loadPolicyComponent,
        layout: { role: 'legal' },
        // Pagine di servizio: fuori indice e fuori sitemap per default (crawl budget sprecato su
        // contenuti che non portano traffico). Un figlio che le volesse indicizzate dichiara la
        // pagina a mano con `otherSEO.noindex: false` (override standard, vedi filterManagedLegalPages).
        otherSEO: { noindex: true },
    }));
    return { path: 'policy', title: 'policies', children };
}


/** `PageType` della mappa del sito dell'Engine: non lo sceglie il progetto (la pagina si imposta da sola), ma `[appPage]` e `[routerLink]` lo risolvono come gli altri. */
const SITE_MAP_PAGE_ID: string = 'engine.siteMap';
export const SITE_MAP_PAGE = SITE_MAP_PAGE_ID as PageType;

/** Mappa del sito: pagina di servizio in fondo all'albero, fuori indice (come le policy). Il ruolo `legal` le dà il chrome da testo lungo. */
export function buildSiteMapPage(): SitePageInput {
    return {
        path: pathPerLingua({ it: 'mappa-del-sito', en: 'site-map' }, undefined),
        title: 'siteMapMenu',
        description: 'siteMapDescrizione',
        pageType: SITE_MAP_PAGE,
        component: () => import('../pages/site-map/site-map-page.component').then(m => m.SiteMapPageComponent),
        layout: { role: 'legal' },
        otherSEO: { noindex: true },
        inSiteMap: false,   // non elenca sé stessa
    };
}
