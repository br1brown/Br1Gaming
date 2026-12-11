import { CSP_NONCE, inject, Injectable, InjectionToken, DOCUMENT, signal, Signal } from '@angular/core';

import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, Router } from '@angular/router';
import { ContestoSito, PageType } from '../../../site';
import { onNavigationEnd, mergeRouteParams } from '../routing';
import { applyPathParams, pickLocaleText, CHROME_DATA_KEY, type OgImageRef, type RouteChrome } from '../siteBuilder';
import { encodePath } from './sitemap-xml';
import { CdnCgi } from './asset.service';
import { tryParseUrl } from '../utils/url-parse';
import { normalizeLangTag, toOpenGraphLocale } from '../utils/lang-tag';
import { TranslateService } from './translate.service';
import { IdentityService } from './identity.service';
import { type Identity, type Address, type DayName } from '../dto/identity.dto';
import { type StructuredDataInput, buildStructuredDataGraph } from './structured-data';
import { BreadcrumbService, toJsonLdTrail } from './breadcrumb';
import { hasText, isValidOpeningInterval } from '../identity-format';
import { CODICE_TIPO, componiTestiOg } from '../og-derivato';

/** Input di {@link PageMetaService.setPageMeta}. Tutti i campi tranne `title` sono opzionali. */
export interface PageMetaInput {
    /** Titolo grezzo della pagina (es. "Home", non "Home | Template"). */
    title: string;
    /** Meta-description. Se assente/null si usa la `site.description` di default (localizzata). */
    description?: string | null;
    /** Immagine di anteprima (vedi {@link OgImageRef}); `false` = nessuna anteprima; assente = variante testuale. */
    imgId?: OgImageRef | null | false;
    /** Tipo Open Graph (es. 'website', 'article'). Default: 'website'. */
    ogType?: string | null;
    /** Timestamp ISO 8601 ultima modifica (og:updated_time). Se assente vale il valore di build. */
    updatedTime?: string | null;
    /** Dati strutturati ricchi tipizzati: un item o una lista (vedi `structured-data.ts`). Tradotti in JSON-LD. */
    structuredData?: StructuredDataInput | null;
    /** Se true, emette `<meta name="robots" content="noindex, nofollow">`. */
    noindex?: boolean | null;
    /** Per i testi dell'og:image: la pagina è la home, la sua lingua, e se il titolo l'ha messo il `contentLoader`. */
    og?: { home: boolean; lang: string; titleFromLoader: boolean };
}

/** Titolo del tag `<title>` (riusato da og:title/twitter:title/og:image:alt): applica `configSEO.formatBrowserTitle` se dichiarato, altrimenti `"${pageTitle} | ${appName}"`. Funzione pura, testabile senza TestBed. */
export function resolveBrowserTitle(
    pageTitle: string,
    appName: string,
    formatBrowserTitle?: (pageTitle: string, appName: string) => string,
): string {
    if (formatBrowserTitle) return formatBrowserTitle(pageTitle, appName);
    return pageTitle ? `${pageTitle} | ${appName}` : appName;
}

/** Annuncio aria-live per screen reader a ogni navigazione SPA: sempre non-vuoto, a differenza di `browserTitle` che un `formatBrowserTitle` custom può legittimamente svuotare (es. la home). */
export function resolveAnnouncedTitle(browserTitle: string, appName: string): string {
    return browserTitle || appName;
}

/** Funzione sincrona di cifratura del payload preview (disponibile solo in SSR). */
export const SSR_PREVIEW_ENCRYPT_FN =
    new InjectionToken<(payload: Record<string, string>) => string>('SSR_PREVIEW_ENCRYPT_FN');

/** Origin canonico del frontend letto da FRONTEND_BASE_URL (SSR). */
export const SSR_FRONTEND_ORIGIN =
    new InjectionToken<string>('SSR_FRONTEND_ORIGIN');

/** Gestisce l'aggiornamento dinamico del titolo della pagina e dei meta tag. */
@Injectable({ providedIn: 'root' })
export class PageMetaService {
    /** Direttive robots di una pagina indicizzabile: le stesse di `index.html`. */
    static readonly ROBOTS_DEFAULT = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

    private readonly title = inject(Title);
    private readonly meta = inject(Meta);
    private readonly document = inject(DOCUMENT);
    private readonly translate = inject(TranslateService);
    private readonly identity = inject(IdentityService);
    private readonly breadcrumb = inject(BreadcrumbService);
    private readonly router = inject(Router);
    private readonly cspNonce = inject(CSP_NONCE, { optional: true });

    /** Cifratura preview: disponibile solo in SSR, null nel browser. */
    private readonly encryptFn = inject(SSR_PREVIEW_ENCRYPT_FN, { optional: true });
    /** Origin del frontend: fornito in SSR, null nel browser. */
    private readonly frontendOrigin = inject(SSR_FRONTEND_ORIGIN, { optional: true });

    /** `og:updated_time` scritto dal build in index.html (letto alla prima pagina, e tenuto nel `data-build` del
     *  meta per il browser che idrata una pagina SSR): torna su ogni pagina senza una data propria, così una
     *  navigazione non si porta dietro quella della pagina precedente. */
    private buildUpdatedTime: string | null | undefined;

    /** Legge una volta il valore di build di `og:updated_time`: dal `data-build` se il server ha già scritto lì sopra la
     *  data di una pagina (SSR + idratazione), altrimenti dal contenuto (index.html di build, render client). */
    private leggiDataBuild(): void {
        if (this.buildUpdatedTime !== undefined) return;
        const tag = this.meta.getTag('property="og:updated_time"');
        this.buildUpdatedTime = tag?.getAttribute('data-build') || tag?.content || null;
    }

    /** Titolo browser dell'ultima navigazione per annunci aria-live. */
    readonly announcedTitle = signal('');

    /** Titolo risolto dell'ultima pagina senza il suffisso dell'app. */
    readonly resolvedTitle = signal('');

    /** Trova l'ultima rotta figlia attiva nell'albero delle rotte. */
    static getLeaf(route: ActivatedRouteSnapshot | RouterStateSnapshot): ActivatedRouteSnapshot {
        let leaf = route instanceof RouterStateSnapshot ? route.root : route;
        while (leaf.firstChild) leaf = leaf.firstChild;
        return leaf;
    }

    /** Applica metadati, Open Graph, Twitter card e structured data alla pagina corrente. */
    setPageMeta(input: PageMetaInput): void {
        const { title: pageTitle, description, imgId, ogType, updatedTime, structuredData, noindex } = input;

        const { appName, configSEO: { formatBrowserTitle } } = ContestoSito.config;
        const browserTitle = resolveBrowserTitle(pageTitle, appName, formatBrowserTitle);

        // Aggiorna il tag <title> del browser
        this.title.setTitle(browserTitle);
        this.announcedTitle.set(resolveAnnouncedTitle(browserTitle, appName));
        this.resolvedTitle.set(pageTitle || appName);

        // noindex di istanza: assente/false → nessun tag (la pagina segue l'indicizzazione di
        // default, eventualmente già coperta dall'header statico). true → meta esplicito, letto
        // dai crawler sull'HTML SSR esattamente come l'header, senza bisogno di eseguire JS.
        if (noindex) {
            this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
        } else {
            // Il meta di base di index.html (max-image-preview ecc.) va ripristinato, non rimosso:
            // il primo setPageMeta in SSR arriva prima che un crawler lo veda.
            this.meta.updateTag({ name: 'robots', content: PageMetaService.ROBOTS_DEFAULT });
        }

        // Aggiorna i tag per i social (Open Graph e Twitter)
        this.meta.updateTag({ name: 'twitter:title', content: browserTitle });
        this.meta.updateTag({ property: 'og:title', content: browserTitle });

        // twitter:site (@handle del brand) derivato dai profili social, se ce n'è uno Twitter/X.
        const twitterSite = this.twitterSiteHandle();
        if (twitterSite) this.meta.updateTag({ name: 'twitter:site', content: twitterSite });

        // Description: se la pagina non ne ha una, si ricade sulla description di default del
        // sito (localizzata) anziché lasciare quella della pagina precedente — che in navigazione
        // SPA resterebbe "stantia". I crawler vedono l'SSR fresco, ma così è coerente anche lato client.
        const metaDescription = description
            ?? pickLocaleText(ContestoSito.config.description, this.translate.currentLang());
        if (metaDescription) {
            this.meta.updateTag({ name: 'description', content: metaDescription });
            this.meta.updateTag({ property: 'og:description', content: metaDescription });
            this.meta.updateTag({ name: 'twitter:description', content: metaDescription });
        }

        const canonicalUrl = this.getCanonicalUrl();
        const origin = this.getCanonicalOrigin(canonicalUrl);

        this.meta.updateTag({ property: 'og:url', content: canonicalUrl });

        // Gestione del tag rel="canonical"
        this.updateCanonical(canonicalUrl);

        // Aggiorna og:type (default: website)
        this.meta.updateTag({ property: 'og:type', content: ogType?.trim() || 'website' });

        // Override per-pagina di og:updated_time. Se assente vale il valore globale di build (segnale di
        // refresh per gli scraper social a ogni deploy), ripristinato: non quello della pagina precedente.
        // Il valore di build si prende alla prima pagina.
        this.leggiDataBuild();
        const effectiveUpdatedTime = updatedTime || this.buildUpdatedTime;
        if (effectiveUpdatedTime) {
            this.meta.updateTag({
                property: 'og:updated_time', content: effectiveUpdatedTime,
                ...(this.buildUpdatedTime && { 'data-build': this.buildUpdatedTime }),
            });
        }

        // Aggiorna og:locale e og:locale:alternate per i18n
        this.updateLocaleMetaTags();
        // hreflang: per le pagine con più varianti lingua (URL distinti per lingua).
        this.updateHreflangTags(origin);

        // Anteprima social: in SSR cifra il payload e genera l'URL
        let imageUrl: string | null = null;
        let ogAlt = browserTitle;
        if (imgId === false) {
            this.meta.removeTag('property="og:image"');
            this.meta.removeTag('name="twitter:image"');
            this.removeImageDimensionTags();
            this.meta.updateTag({ name: 'twitter:card', content: 'summary' });
        } else if (this.encryptFn) {
            const hasImage = !!(imgId?.blobGuid || imgId?.id);
            const lang = input.og?.lang ?? this.translate.currentLang();
            // Il ruolo di design della pagina: l'og:image segue il suo pannello, la sua navbar e il suo gruppo `og`.
            const ruolo = this.ruoloCorrente();
            const aspetto = ContestoSito.config.ogRuoli[ruolo] ?? ContestoSito.config.aspetto;
            // I testi si compongono qui, prima di cifrarli: quello che l'immagine mostra è nell'URL, e un testo cambiato cambia l'URL.
            const testi = componiTestiOg({
                aspetto, appName, pageTitle, description: description ?? null,
                descrizioneSito: pickLocaleText(ContestoSito.config.description, lang),
                lang, home: input.og?.home ?? false, titleFromLoader: input.og?.titleFromLoader ?? false,
            });
            ogAlt = testi.alt;
            const payload: Record<string, string> = { title: testi.title, t: CODICE_TIPO[testi.tipo] };
            if (testi.subtitle) payload['subtitle'] = testi.subtitle;
            if (testi.descrizioneSito) payload['ds'] = testi.descrizioneSito;
            if (testi.fontKey) payload['f'] = testi.fontKey;
            if (testi.rtl) payload['r'] = '1';
            if (ruolo !== 'default') payload['ru'] = ruolo;
            const lingua = normalizeLangTag(lang);
            if (lingua) payload['l'] = lingua;
            // Campi distinti nel payload, non un unico valore da reinterpretare: blobGuid vince se
            // sono valorizzati entrambi (stessa precedenza di OgImageRef, vedi siteBuilder.ts).
            if (imgId?.blobGuid) payload['blobGuid'] = imgId.blobGuid;
            else if (imgId?.id) payload['id'] = imgId.id;
            // `soloSfondo` della pagina se è un booleano, altrimenti `og.soloFoto` del design system (o del ruolo della pagina).
            // Un altro tipo (es. la stringa `"false"` da un `ogImage` in JSON) non conta.
            const soloSfondo = typeof imgId?.soloSfondo === 'boolean' ? imgId.soloSfondo : aspetto.og.soloFoto;
            if (soloSfondo) payload['plain'] = 'true';
            // version nel payload: l'IV di PreviewCrypto è deterministico sul payload (URL stabili e
            // cacheable), quindi senza questo campo un bump di versione non cambierebbe mai l'URL
            // esposto ai crawler social, che non ri-scansionerebbero mai l'immagine dopo un redesign
            // a parità di titolo pagina (updatedTime copre solo il contenuto, non l'aspetto del sito).
            if (ContestoSito.config.version) payload['version'] = ContestoSito.config.version;
            const blob = this.encryptFn(payload);
            imageUrl = `${origin}${CdnCgi.preview}?p=${blob}`;
            this.meta.updateTag({ property: 'og:image', content: imageUrl });
            this.meta.updateTag({ name: 'twitter:image', content: imageUrl });

            this.meta.updateTag({ property: 'og:image:width', content: '1200' });
            this.meta.updateTag({ property: 'og:image:height', content: '630' });
            this.meta.updateTag({ property: 'og:image:type', content: hasImage ? 'image/jpeg' : 'image/png' });
            this.meta.updateTag({ property: 'og:image:alt', content: ogAlt });
            this.meta.updateTag({ name: 'twitter:image:alt', content: ogAlt });
            if (imageUrl.startsWith('https:')) {
                this.meta.updateTag({ property: 'og:image:secure_url', content: imageUrl });
            }
            this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
        }

        // Aggiorna JSON-LD structured data (usa la description risolta, coerente con i meta tag)
        this.updateStructuredData(pageTitle || appName, metaDescription, imageUrl, canonicalUrl, structuredData, updatedTime);
    }

    /** Metadati di una pagina d'errore (404, 403, 500, offline…): titolo dell'errore, `noindex` e nessuna dichiarazione
     *  che la pagina non può fare. Niente og:image, canonical, og:url, hreflang, description né dati strutturati: un
     *  indirizzo che non esiste non è la home, e non ha un'anteprima da mostrare. Toglie anche quelli lasciati dalla
     *  pagina precedente in una navigazione dentro il sito. */
    setErrorMeta(errorTitle: string): void {
        const { appName, configSEO: { formatBrowserTitle } } = ContestoSito.config;
        const browserTitle = resolveBrowserTitle(errorTitle, appName, formatBrowserTitle);
        this.title.setTitle(browserTitle);
        this.announcedTitle.set(resolveAnnouncedTitle(browserTitle, appName));
        this.resolvedTitle.set(errorTitle || appName);

        this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
        this.meta.updateTag({ property: 'og:title', content: browserTitle });
        this.meta.updateTag({ name: 'twitter:title', content: browserTitle });
        this.meta.updateTag({ name: 'twitter:card', content: 'summary' });
        // La data di build si legge prima di togliere il tag: una pagina d'errore aperta per prima non la perde per le
        // pagine visitate dopo.
        this.leggiDataBuild();
        for (const sel of ['property="og:image"', 'name="twitter:image"', 'property="og:url"', 'name="description"',
            'property="og:description"', 'name="twitter:description"', 'property="og:updated_time"']) {
            this.meta.removeTag(sel);
        }
        this.removeImageDimensionTags();
        this.document.querySelector('link[rel="canonical"]')?.remove();
        this.document.querySelectorAll('link[rel="alternate"][hreflang], meta[property="og:locale:alternate"], meta[property^="article:"], script[type="application/ld+json"][data-br1-jsonld]')
            .forEach(el => el.remove());
    }

    /** Aggiorna i meta tag Open Graph `article:*`. */
    private updateArticleMeta(ogMeta: { property: string; content: string }[]): void {
        this.document.querySelectorAll('meta[property^="article:"]').forEach(tag => tag.remove());
        for (const { property, content } of ogMeta) {
            this.meta.addTag({ property, content });
        }
    }

    /** Estrae l'handle Twitter/X dai profili social per `twitter:site`. */
    private twitterSiteHandle(): string | null {
        const social = this.identity.identity()?.social;
        if (!Array.isArray(social)) return null;
        for (const entry of social) {
            if (typeof entry?.url !== 'string') continue;
            const parsed = tryParseUrl(entry.url);
            if (!parsed) continue;
            const host = parsed.hostname.replace(/^www\./, '');
            if (host !== 'twitter.com' && host !== 'x.com') continue;
            const handle = parsed.pathname.split('/').filter(Boolean)[0]?.replace(/^@/, '');
            if (handle && /^[A-Za-z0-9_]{1,15}$/.test(handle)) return `@${handle}`;
        }
        return null;
    }

    /** `PostalAddress` da un indirizzo dell'identità (sede legale o operativa). Null se nessun campo utile. */
    private buildPostalAddress(a: Address | null | undefined): Record<string, unknown> | null {
        if (!a) return null;
        const street = [a.via, a.civico].filter(hasText).join(' ').trim();
        const addr: Record<string, unknown> = { '@type': 'PostalAddress' };
        if (hasText(street)) addr['streetAddress'] = street;
        if (hasText(a.cap)) addr['postalCode'] = a.cap.trim();
        if (hasText(a.citta)) addr['addressLocality'] = a.citta.trim();
        if (hasText(a.provincia)) addr['addressRegion'] = a.provincia.trim();
        // Codice ISO 3166-1 alpha-2
        if (hasText(a.nazione)) addr['addressCountry'] = a.nazione.trim();
        return Object.keys(addr).length > 1 ? addr : null;
    }

    /** Costruisce il nodo schema.org `ContactPoint` con contatti, orari e lingue. */
    private buildContactPoint(identity: Identity | null, includeHours = true): Record<string, unknown> | null {
        const telefono = identity?.contatti?.telefono;
        const email = identity?.contatti?.email;
        const hours = includeHours ? this.buildOpeningHours(identity) : [];
        const cp: Record<string, unknown> = { '@type': 'ContactPoint', contactType: 'customer service' };
        const { jsonld } = ContestoSito.config.configSEO;
        if (jsonld.telefono && hasText(telefono)) cp['telephone'] = telefono.trim();
        if (jsonld.email && hasText(email)) cp['email'] = email.trim();
        if (hours.length) cp['hoursAvailable'] = hours;
        if (!cp['telephone'] && !cp['email'] && !hours.length) return null;
        const langs = this.translate.availableLangs();
        if (Array.isArray(langs) && langs.length) cp['availableLanguage'] = langs;
        return cp;
    }

    /** Converte gli orari di apertura in `OpeningHoursSpecification[]`. */
    private buildOpeningHours(identity: Identity | null): Record<string, unknown>[] {
        const list = identity?.openingHours;
        if (!Array.isArray(list)) return [];

        const byRange = new Map<string, { opens: string; closes: string; days: DayName[] }>();
        for (const it of list) {
            if (!isValidOpeningInterval(it)) continue;
            const group = byRange.get(`${it.opens}-${it.closes}`);
            if (group) { if (!group.days.includes(it.day)) group.days.push(it.day); }
            else byRange.set(`${it.opens}-${it.closes}`, { opens: it.opens, closes: it.closes, days: [it.day] });
        }

        const out: Record<string, unknown>[] = [];
        for (const { opens, closes, days } of byRange.values()) {
            out.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: days.map(d => `https://schema.org/${d}`), opens, closes });
        }
        return out;
    }

    /** Rimuove i tag accessori dell'immagine di anteprima. */
    private removeImageDimensionTags(): void {
        this.meta.removeTag('property="og:image:width"');
        this.meta.removeTag('property="og:image:height"');
        this.meta.removeTag('property="og:image:type"');
        this.meta.removeTag('property="og:image:alt"');
        this.meta.removeTag('property="og:image:secure_url"');
        this.meta.removeTag('name="twitter:image:alt"');
    }

    /** Aggiorna og:locale e og:locale:alternate per la lingua corrente e le alternative. */
    private updateLocaleMetaTags(): void {
        const currentLang = this.translate.currentLang();
        const allLangs = this.translate.availableLangs();

        this.meta.updateTag({ property: 'og:locale', content: toOpenGraphLocale(currentLang) });

        // Alternate locales per le altre lingue disponibili
        this.document
            .querySelectorAll('meta[property="og:locale:alternate"]')
            .forEach(tag => tag.remove());
        allLangs
            .filter(l => l !== currentLang)
            .forEach(lang => {
                this.meta.addTag({ property: 'og:locale:alternate', content: toOpenGraphLocale(lang) });
            });
    }

    /** Aggiorna i tag `<link rel="alternate" hreflang="...">` e `x-default`. */
    private updateHreflangTags(origin: string): void {
        this.document
            .querySelectorAll('link[rel="alternate"][hreflang]')
            .forEach(tag => tag.remove());

        const allLangs = this.translate.availableLangs();
        if (allLangs.length <= 1) return;

        const pageType = this.currentPageType();
        if (pageType == null) return;

        const params = mergeRouteParams(this.router.routerState.snapshot);

        const addHreflang = (hreflang: string, path: string): void => {
            const link = this.document.createElement('link');
            link.rel = 'alternate';
            link.setAttribute('hreflang', hreflang);
            // Codificato come canonical e sitemap: le tre stringhe coincidono.
            link.href = `${origin}${encodePath(path)}`;
            this.document.head.appendChild(link);
        };

        for (const lang of allLangs) {
            const path = ContestoSito.getPath(pageType, lang);
            if (path) addHreflang(lang, applyPathParams(path, params, 'PageMetaService.updateHreflangTags'));
        }
        const defaultPath = ContestoSito.getPath(pageType, this.translate.defaultLang);
        if (defaultPath) addHreflang('x-default', applyPathParams(defaultPath, params, 'PageMetaService.updateHreflangTags'));
    }

    /** Aggiorna gli script JSON-LD con structured data coerenti con il canonical. */
    private updateStructuredData(
        title: string,
        description?: string | null,
        imageUrl?: string | null,
        canonicalUrl: string = this.getCanonicalUrl(),
        structuredData?: StructuredDataInput | null,
        dateModified?: string | null,
    ): void {
        const { appName } = ContestoSito.config;
        const siteUrl = this.getSiteUrl(canonicalUrl);
        const currentLang = this.translate.currentLang();
        const identity = this.identity.identity();
        const businessType = typeof identity?.businessType === 'string' && identity.businessType.trim()
            ? identity.businessType.trim() : null;
        const isPerson = (identity?.personal ?? false) && !businessType;
        const publisherId = `${siteUrl}#${isPerson ? 'person' : 'organization'}`;
        const websiteId = `${siteUrl}#website`;
        const pageId = `${canonicalUrl}#webpage`;

        const social = Array.isArray(identity?.social)
            ? identity.social.map(s => s?.url).filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
            : [];
        const brandImage = `${siteUrl}icons/icon-512x512.png`;
        // L'indirizzo esce solo con `configSEO.jsonld.indirizzo`, anche per un `businessType` (Google lo chiede per il
        // rich result LocalBusiness, ma pubblicarlo resta una scelta del titolare: il deploy avvisa se manca).
        const address = ContestoSito.config.configSEO.jsonld.indirizzo
            ? this.buildPostalAddress(
                (businessType && identity?.sedeOperativa) ? identity.sedeOperativa : identity?.sedeLegale)
            : null;
        const openingHours = businessType ? this.buildOpeningHours(identity) : [];
        const contactPoint = this.buildContactPoint(identity, !businessType);
        const publisher = {
            '@type': businessType ?? (isPerson ? 'Person' : 'Organization'),
            name: identity?.ragioneSociale || appName,
            url: siteUrl,
            ...(isPerson ? { image: brandImage } : { logo: brandImage }),
            ...(!isPerson && identity?.ragioneSociale && { legalName: identity.ragioneSociale }),
            ...(!isPerson && ContestoSito.config.configSEO.jsonld.partitaIva && identity?.partitaIva && { vatID: identity.partitaIva }),
            ...(!isPerson && ContestoSito.config.configSEO.jsonld.codiceFiscale && identity?.codiceFiscale && { taxID: identity.codiceFiscale }),
            ...(social.length > 0 && { sameAs: social }),
            ...(address && { address }),
            ...(openingHours.length > 0 && { openingHoursSpecification: openingHours }),
            ...(contactPoint && { contactPoint }),
            ...(identity?.extra && typeof identity.extra === 'object' ? identity.extra : {}),
            '@context': 'https://schema.org',
            '@id': publisherId,
        };

        const siteDescription = pickLocaleText(ContestoSito.config.description, currentLang);
        const website = {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            '@id': websiteId,
            url: siteUrl,
            name: appName,
            ...(siteDescription && { description: siteDescription }),
            inLanguage: currentLang,
            publisher: { '@id': publisherId },
        };

        const sd = buildStructuredDataGraph(structuredData, {
            pageName: title, imageUrl, dateModified: dateModified ?? undefined, publisherId, pageUrl: canonicalUrl, pageId,
        });

        this.updateArticleMeta(sd.ogMeta);

        const webPage = {
            '@context': 'https://schema.org',
            '@type': sd.pageType ?? 'WebPage',
            '@id': pageId,
            name: title,
            ...(description && { description }),
            url: canonicalUrl,
            inLanguage: currentLang,
            ...(dateModified && { dateModified }),
            isPartOf: { '@id': websiteId },
            publisher: { '@id': publisherId },
            ...(imageUrl && {
                image: {
                    '@type': 'ImageObject',
                    url: imageUrl
                }
            }),
            ...sd.pageProps,
        };

        const graph: object[] = [publisher, website, webPage, ...sd.nodes];
        // Solo dove il breadcrumb si vede: dati strutturati senza il loro riscontro nella pagina non vanno dichiarati.
        const breadcrumb = this.isBreadcrumbShown() ? this.buildBreadcrumbData(title, siteUrl) : null;
        if (breadcrumb) graph.push(breadcrumb);

        this.document
            .querySelectorAll('script[type="application/ld+json"][data-br1-jsonld]')
            .forEach(script => script.remove());

        graph.forEach((data, index) => {
            const script = this.document.createElement('script');
            script.type = 'application/ld+json';
            script.setAttribute('data-br1-jsonld', String(index));
            if (this.cspNonce) script.nonce = this.cspNonce;
            // Escape caratteri speciali per prevenzione XSS
            script.textContent = JSON.stringify(data)
                .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
            this.document.head.appendChild(script);
        });
    }

    /** Costruisce il canonical URL rimuovendo query e hash (con origin forzato in SSR). */
    public getCanonicalUrl(): string {
        try {
            const parsed = new URL(this.document.URL);
            parsed.search = '';
            parsed.hash = '';

            const configuredOrigin = this.frontendOrigin?.replace(/\/$/, '');
            if (configuredOrigin) {
                const configured = new URL(configuredOrigin);
                parsed.protocol = configured.protocol;
                parsed.host = configured.host;
            }

            return parsed.toString();
        } catch {
            return this.frontendOrigin?.replace(/\/$/, '') || '/';
        }
    }

    public readonly currentPageType: Signal<PageType | undefined> = onNavigationEnd(
        router => PageMetaService.getLeaf(router.routerState.snapshot).data['pageType'] as PageType | undefined,
        PageMetaService.getLeaf(inject(Router).routerState.snapshot).data['pageType'] as PageType | undefined
    );

    private getCanonicalOrigin(canonicalUrl: string): string {
        return tryParseUrl(canonicalUrl)?.origin ?? '';
    }

    private getSiteUrl(canonicalUrl: string): string {
        const origin = this.getCanonicalOrigin(canonicalUrl);
        return origin ? `${origin}/` : '/';
    }

    /** Il ruolo di design della pagina corrente, fra quelli che il sito conosce; altrimenti `'default'`. */
    private ruoloCorrente(): string {
        const chrome = (PageMetaService.getLeaf(this.router.routerState.snapshot).data[CHROME_DATA_KEY] ?? {}) as RouteChrome;
        const ruolo = chrome.ruolo;
        return ruolo && Object.hasOwn(ContestoSito.config.ogRuoli, ruolo) ? ruolo : 'default';
    }

    /** Il breadcrumb è visibile sulla pagina corrente: stesso interruttore della shell (design system, poi il ruolo della pagina che può solo spegnerlo). */
    private isBreadcrumbShown(): boolean {
        const chrome = (PageMetaService.getLeaf(this.router.routerState.snapshot).data[CHROME_DATA_KEY] ?? {}) as RouteChrome;
        return ContestoSito.config.aspetto.breadcrumb.show && (chrome.showBreadcrumb ?? true);
    }

    /** Costruisce il nodo schema.org `BreadcrumbList` per la pagina corrente. */
    private buildBreadcrumbData(title: string, siteUrl: string): object | null {
        const pageType = this.currentPageType();
        if (pageType == null) return null;

        const trail = this.breadcrumb.trailFor(pageType, {
            lang: this.translate.currentLang(),
            params: mergeRouteParams(this.router.routerState.snapshot),
            currentTitle: title,
        });
        const collapsed = toJsonLdTrail(trail);
        if (!collapsed) return null;

        const origin = siteUrl.endsWith('/') ? siteUrl.slice(0, -1) : siteUrl;
        return {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: collapsed.map((item, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: item.label,
                ...(item.path && { item: `${origin}${encodePath(item.path)}` }),
            })),
        };
    }

    /** Aggiorna o inserisce il tag `<link rel="canonical">` nel `<head>`. */
    private updateCanonical(url: string): void {
        const existing = this.document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (existing) {
            existing.href = url;
            return;
        }
        const link = this.document.createElement('link');
        link.rel = 'canonical';
        link.href = url;
        this.document.head.appendChild(link);
    }
}
