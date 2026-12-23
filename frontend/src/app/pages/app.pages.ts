import { inject } from '@angular/core';
import { Router } from '@angular/router';
import type { SitePageInput, LeafPageInput, ContentLoader, ContentLoaderResult, PageInfo } from '../core/engine/siteBuilder';
import { ApiService } from '../core/services/api.service';
import { ApiError } from '../core/engine/services/base-api.service';
import { LandingPage } from '../core/dto/landing.dto';
import { CHECKOUT_QUERY_PARAM, decodeCheckout, encodeCheckout } from '../core/services/checkout-link';
import type { CheckoutRequest } from '../core/dto/checkout.dto';
import { GeneratorInfo, GenerateResponse, GeneratorPageContent, PiaciutiPageContent, ShareEntry } from '../core/dto/generator.dto';

/** Titolo della pagina dalla frase generata (frase condivisa, `/generatori/<slug>/:id`). Qui si
 *  normalizza solo il whitespace: il troncamento e l'eventuale ellissi sono delegati al livello a
 *  valle (setPageMeta / og-preview), che è l'unico punto dove si decide come tagliare. */
function titleFromGeneration(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
}

/** Solo un 404 vero del backend vale «non trovato» (il loader lo trasforma in pagina 404): ogni altro
 *  errore (backend irraggiungibile, 5xx, SSR senza backend) risale al resolver, che lo gestisce come
 *  errore di disponibilità invece di mostrare una falsa «Pagina non trovata». */
function nullOn404<T>(request: Promise<T>): Promise<T | null> {
    return request.catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
    });
}

/** ContentLoader del playground di un generatore (`/generatori/:slug`): un solo componente/rotta
 *  per tutti i generatori — `ctx.params['slug']` arriva dal catalogo (`dynamicParams` sotto), slug
 *  sconosciuto → 404 vero. La generazione la produce il client ("Ancora!"); la frase condivisa/
 *  recuperata vive nella rotta gemella `/generatori/:slug/:id`, vedi `generatorSharedContentLoader`. */
function generatorContentLoader(): ContentLoader {
    return (ctx) => {
        const api = inject(ApiService);
        return (async (): Promise<ContentLoaderResult> => {
            const slug = ctx.params['slug'];
            if (!slug) return { content: null };
            const gen = await nullOn404(api.getGenerator(slug));
            if (!gen) throw new ApiError(404, null);
            const info: Partial<PageInfo> = { title: gen.name, description: gen.description, ogImage: { id: `generator.${slug}.og` } };
            return { content: { generator: gen, result: null, recovered: false } satisfies GeneratorPageContent, info };
        })();
    };
}

/** ContentLoader della pagina "frase condivisa" di un generatore (`/generatori/:slug/:id`): `:id` è
 *  l'id content-addressed della generazione salvata (vedi Shares/IShareStore nel backend). Slug o id
 *  sconosciuto → 404 vero (redirect a /error/404 via contentLoaderResolver), non una pagina vuota.
 *  Deliberatamente FUORI da dynamicParams: non va nella sitemap, coerente col noindex sotto — la
 *  singola frase è contenuto sottile/potenzialmente duplicato, la raccolta pubblica
 *  (/generatori/piaciuti) resta invece indicizzata, vedi PiaciutiComponent. */
function generatorSharedContentLoader(): ContentLoader {
    return (ctx) => {
        const api = inject(ApiService);
        return (async (): Promise<ContentLoaderResult> => {
            const slug = ctx.params['slug'];
            const id = ctx.params['id'];
            if (!slug || !id) return { content: null };
            const [gen, entry] = await Promise.all([
                nullOn404(api.getGenerator(slug)),
                nullOn404(api.getGeneration(id)),
            ]);
            if (!gen || !entry) throw new ApiError(404, null);
            // sig vuota: una generazione recuperata è già nei condivisi, non si ri-condivide.
            const result: GenerateResponse = { text: entry.text, markdown: entry.markdown, score: entry.score, sig: '', scelte: entry.scelte };
            const info: Partial<PageInfo> = {
                title: titleFromGeneration(entry.text), description: gen.description,
                ogImage: { id: `generator.${slug}.og` }, noindex: true,
            };
            return { content: { generator: gen, result, recovered: true } satisfies GeneratorPageContent, info };
        })();
    };
}

/** ContentLoader dell'unica pagina storia (`/avventura/:slug`): titolo/descrizione SEO dal
 *  contenuto caricato, slug sconosciuto → 404 vero. */
function storyContentLoader(): ContentLoader {
    return (ctx) => {
        const api = inject(ApiService);
        return (async (): Promise<ContentLoaderResult> => {
            const slug = ctx.params['slug'];
            if (!slug) return { content: null };
            const story = await nullOn404(api.getStory(slug));
            if (!story) throw new ApiError(404, null);
            const info: Partial<PageInfo> = { title: story.title, description: story.description, ogImage: story.cover ? { blobGuid: story.cover } : undefined };
            return { content: story, info };
        })();
    };
}

/** ContentLoader della landing parodia EteroInAffitto: un solo endpoint porta titolo, descrizione e
 *  tutte le sezioni; titolo e descrizione SEO arrivano da lì. */
function eteroInAffittoContentLoader(): ContentLoader {
    return () => {
        const api = inject(ApiService);
        return (async (): Promise<ContentLoaderResult> => {
            const page = await api.getEteroInAffitto();
            const info: Partial<PageInfo> = { title: page.title, description: page.description };
            return { content: page satisfies LandingPage, info };
        })();
    };
}

/** Ordine con cui gli audit live (Pa11y, Lighthouse) aprono `/checkout`, che senza `vdc` risponde 404:
 *  una voce con nota, l'IVA e la ricevuta, così l'audit vede ogni parte della pagina. */
const CHECKOUT_AUDIT_SAMPLE: CheckoutRequest = {
    merchant: 'Br1Gaming',
    title: 'Riepilogo ordine',
    items: [{ label: 'Abbonamento mensile', amount: 10, note: 'Voce di esempio.', noteIcon: 'fa-solid fa-circle-info' }],
    currency: 'EUR',
    vatRate: 22,
    payLabel: 'Paga ora',
    outcome: { title: 'Pagamento riuscito', message: 'Ordine di esempio.', confirmLabel: 'Ho capito' },
    receiptNote: 'Ricevuta di esempio.',
};

/** ContentLoader del checkout condiviso (`/checkout?vdc=…`): i dati arrivano dall'URL, non dal backend.
 *  `vdc` mancante o non valido → 404 vero. Si legge dal Router perché `ctx.params` porta solo i `:segmenti`. */
function checkoutContentLoader(): ContentLoader {
    return () => {
        const router = inject(Router);
        const tree = router.getCurrentNavigation()?.finalUrl ?? router.parseUrl(router.url);
        const request = decodeCheckout(tree.queryParamMap.get(CHECKOUT_QUERY_PARAM));
        if (!request) throw new ApiError(404, null);
        return Promise.resolve<ContentLoaderResult>({ content: request, info: { title: request.title } });
    };
}

/** ContentLoader della pagina Piaciuti (panoramica o filtrata via `?gen=<slug>`): sempre
 *  indicizzata (a differenza della singola frase condivisa sopra), quindi risolta in SSR come
 *  qualunque altra pagina — niente più caricamento client-only. `?gen=` non passa da
 *  `ContentLoaderContext.params` (solo i `:segmenti` della rotta, questa non ne ha): letto qui dal
 *  Router. Riusata anche per il ricaricato client al cambio filtro, vedi piaciuti.component.ts. */
function piaciutiContentLoader(): ContentLoader {
    return () => {
        const api = inject(ApiService);
        const router = inject(Router);
        return (async (): Promise<ContentLoaderResult> => {
            const tree = router.getCurrentNavigation()?.finalUrl ?? router.parseUrl(router.url);
            const filterSlug = tree.queryParamMap.get('gen');
            const [shares, generators] = await Promise.all([
                api.getShares(200, filterSlug ?? undefined).catch((): ShareEntry[] => []),
                api.getGenerators().catch((): GeneratorInfo[] => []),
            ]);
            const content: PiaciutiPageContent = { shares, generators, filterSlug };
            return { content };
        })();
    };
}

// ═══════════════════════════════════════════════════════════════════════
// Area "app": tutte le pagine di prodotto (home, generatori, avventure, giochi).
// Un file per area, assemblato in site.ts con uno spread. Gli ID (prefisso "app.")
// sono l'identità stabile di ogni pagina — leggibili in query string/log.
// ═══════════════════════════════════════════════════════════════════════
export const AppPages = {
    Home: 'app.home',
    Generatori: 'app.generatori',
    // Un solo PageType per TUTTI i generatori (playground, /generatori/:slug): il catalogo arriva
    // dal backend via dynamicParams, un generatore nuovo compare da solo, senza toccare qui.
    Generatore: 'app.generatore',
    // Frase condivisa (/generatori/:slug/:id — vedi generatorSharedContentLoader): stessa identità
    // per tutti i generatori, pagina/route a sé (noindex, mai in dynamicParams/nav).
    GeneratoreCondiviso: 'app.generatore.condiviso',
    // Un solo PageType per tutte le storie (/avventura/:slug), stesso motivo.
    Storia: 'app.avventura.storia',
    // Pagine indice delle sezioni senza una pagina propria: /avventura, /utility, /app.
    Storie: 'app.avventura.indice',
    Utility: 'app.utility.indice',
    App: 'app.parodia.indice',
    GameDuceNonDuce: 'app.gioco.ducenonduce',
    GameBurocrazia: 'app.gioco.burocrazia',
    GameUmarell: 'app.gioco.umarell',
    GameLombroso: 'app.gioco.lombroso',
    Piaciuti: 'app.piaciuti',
    // Utility: strumenti che non sono giochi (il traduttore).
    UtilityTranslator: 'app.utility.translator',
    // Landing parodie (vibe coding): pagine finte che prendono in giro le app nate con un prompt.
    AppEteroInAffitto: 'app.parodia.eteroinaffitto',
    // Checkout condiviso (/checkout?vdc=…): pagina di pagamento finta, riusabile da qualunque parte.
    Checkout: 'app.checkout',
} as const;

/**
 * Un gioco: la sua pagina (una dichiarazione normale, top-level) più quello che serve per mostrarlo
 * nella strada della home. Un gioco nuovo si aggiunge solo qui: la rotta, la sitemap
 * e la home lo prendono da questo elenco, nell'ordine in cui è scritto.
 */
export type Gioco = LeafPageInput & {
    /** Chiave i18n del nome mostrato in vetrina. */
    nome: string;
    /** Id in `assets/mapping.json` del suo edificio nella strada della home (`blender/strada_home.py`). */
    edificio: string;
};

export const GIOCHI: readonly Gioco[] = [
    {
        path: 'ducenonduce',
        title: 'ducenonduce',
        nome: 'ducenonduce',
        edificio: 'strada.duce',
        description: 'Indovina se la persona è un duce o non duce',
        pageType: AppPages.GameDuceNonDuce,
        layout: { role: 'giochini' },
        // Anteprima social: OG intera, senza favicon né titolo sopra.
        otherSEO: { ogImage: { id: 'og.ducenonduce', soloSfondo: true } },
        component: () => import('./duce-non-duce/duce-non-duce.component')
            .then(m => m.DuceNonDuceComponent),
    },
    {
        path: 'burocrazia',
        title: 'burocrazia',
        nome: 'heroBurocraziaTitolo',
        edificio: 'strada.burocrazia',
        description: 'Attraversa la città a colpi di passaggi in auto e chiudi la pratica prima che chiudano gli sportelli.',
        pageType: AppPages.GameBurocrazia,
        // Come Umarell: naked (niente nav/footer) + fitViewport, così la città ha tutto lo schermo.
        layout: { role: 'cantiere' },
        otherSEO: { ogImage: { id: 'og.burocrazia', soloSfondo: true } },
        component: () => import('./burocrazia/burocrazia.component')
            .then(m => m.BurocraziaComponent),
    },
    {
        path: 'umarell',
        title: 'umarell',
        nome: 'heroUmarellTitolo',
        edificio: 'strada.umarell',
        description: 'Contempla il cantiere con le mani dietro la schiena e intervieni al momento giusto.',
        pageType: AppPages.GameUmarell,
        // "Il vecchio che guarda i cantieri": naked (niente nav/footer/pannello) + fitViewport.
        layout: { role: 'cantiere' },
        otherSEO: { ogImage: { id: 'og.umarell', soloSfondo: true } },
        component: () => import('./umarell/umarell.component')
            .then(m => m.UmarellComponent),
    },
    {
        path: 'lombroso',
        title: 'lombroso',
        nome: 'lombroso',
        edificio: 'strada.lombroso',
        description: 'Inquadrati, scatta e scopri il tuo vero archetipo criminale secondo lo scanner antropometrico di Lombroso — scienza vera del 1876.',
        pageType: AppPages.GameLombroso,
        // 'NoFooter', non 'giochini': niente fitViewport (bloccherebbe l'altezza al viewport,
        // sbagliato con un verdetto di lunghezza variabile) — solo il footer sparisce, per il resto
        // è una pagina normale che scorre da sé (vedi lombroso.component.css).
        layout: { role: 'NoFooter' },
        otherSEO: { ogImage: { id: 'og.lombroso', soloSfondo: true } },
        component: () => import('./lombroso/lombroso.component')
            .then(m => m.LombrosoComponent),
    },
];

/**
 * Uno strumento o un'app: la sua pagina (sotto /utility o /app, secondo `categoria`) più quello che
 * serve per mostrarlo nella strada della home e nelle pagine indice. Uno strumento nuovo si aggiunge solo qui: rotta, sitemap e
 * home lo prendono da questo elenco, nell'ordine in cui è scritto.
 */
export type Strumento = LeafPageInput & {
    /** Sotto quale prefisso sta la pagina: `utility` (strumenti) o `app` (parodie di app). */
    categoria: 'utility' | 'app';
    /** Chiave i18n del nome nella televendita. */
    nome: string;
    /** Chiave i18n del nome nel menu, se `nome` è troppo lungo per la barra (di serie `nome`). */
    nomeMenu?: string;
    /** Chiave i18n dello slogan della televendita. */
    slogan: string;
    /** Id in `assets/mapping.json` della copertina (l'og:image: stesse proporzioni per tutti). */
    copertina: string;
    /** Id in `assets/mapping.json` del suo edificio nella strada della home. */
    edificio: string;
};

export const STRUMENTI: readonly Strumento[] = [
    {
        categoria: 'utility',
        path: 'translator',
        title: 'translator',
        nome: 'translator',
        nomeMenu: 'translatorMenu',
        slogan: 'televenditaTraduttoreSlogan',
        copertina: 'og.translator',
        edificio: 'strada.translator',
        description: 'Traduttore italiano spagnolo, ma giuro che traduce le cose vere, giuste e perfette',
        pageType: AppPages.UtilityTranslator,
        // Anteprima social: OG intera, senza favicon né titolo sopra.
        otherSEO: { ogImage: { id: 'og.translator', soloSfondo: true } },
        component: () => import('./translator/translator.component')
            .then(m => m.TranslatorComponent),
    },
    {
        categoria: 'app',
        path: 'etero-in-affitto',
        title: 'Etero in Affitto',
        nome: 'homeAppTitolo',
        slogan: 'televenditaEteroSlogan',
        copertina: 'app.eteroinaffitto.og',
        edificio: 'strada.etero',
        pageType: AppPages.AppEteroInAffitto,
        layout: { role: 'landing' },
        // Pagina di sola lettura, tutta dal backend: il titolo/descrizione vengono dal contentLoader.
        // Anteprima social: la OG fatta a mano (col testo), intera, senza favicon né titolo sopra.
        otherSEO: { ogImage: { id: 'app.eteroinaffitto.og', soloSfondo: true } },
        component: () => import('./etero-in-affitto/etero-in-affitto.component')
            .then(m => m.EteroInAffittoComponent),
        contentLoader: eteroInAffittoContentLoader(),
    },
];

/** La sola dichiarazione di pagina di uno strumento: via i campi della televendita. */
function soloPagina({ categoria: _c, nome: _n, slogan: _s, copertina: _k, edificio: _e, nomeMenu: _m, ...pagina }: Strumento): LeafPageInput {
    return pagina;
}

/** Dichiarazioni pagina di quest'area, assemblate in site.ts → pages(). */
export const appPagesDecl: SitePageInput[] = [
    {
        path: '',
        // Titolo vuoto: scheda del browser e anteprima social usano il nome del sito.
        title: '',
        pageType: AppPages.Home,
        // La home espone già Generatori/Storie/Giochi come sezioni: la navbar sarebbe ridondante.
        layout: { role: 'home' },
        description: 'Generatori casuali, avventure interattive e tanto altro da Br1.',
        otherSEO: { ogImage: { id: 'og.home', soloSfondo: true } },
        component: () => import('./home/home.component').then(m => m.HomeComponent),
    },

    // ── Generatori (+ Piaciuti) sotto /generatori ────────────────
    // Parent senza component: fa solo da prefisso di path (gli URL figli restano /generatori/:slug,
    // /generatori/:slug/:id e /generatori/piaciuti).
    {
        path: 'generatori',
        title: 'generatori',
        children: [
            // Index del gruppo: `/generatori` rende l'elenco di tutti i generatori
            // (la home li mostra come campanelli). Path vuoto → l'URL resta `/generatori`.
            {
                path: '',
                title: 'generatori',
                description: 'Tutti i generatori di testo demenziali di Br1: incel, startup, locali e altri.',
                pageType: AppPages.Generatori,
                component: () => import('./generatori/generatori.component')
                    .then(m => m.GeneratoriComponent),
            },
            // "piaciuti" PRIMA di ":slug": Angular Router prova le rotte nell'ordine dell'array, e
            // ":slug" (un segmento, combacia con qualunque stringa) intercetterebbe "piaciuti" se
            // venisse prima — un letterale deve sempre precedere un parametrico che lo eclisserebbe.
            {
                path: 'piaciuti',
                title: 'condivisi',
                description: 'Le frasi più belle piaciute agli utenti: la raccolta pubblica dei generatori.',
                pageType: AppPages.Piaciuti,
                component: () => import('./piaciuti/piaciuti.component')
                    .then(m => m.PiaciutiComponent),
                contentLoader: piaciutiContentLoader(),
            },
            {
                path: ':slug',
                title: 'generatore',
                pageType: AppPages.Generatore,
                layout: { role: 'generatore' },
                component: () => import('./generator-detail/generator-detail.component')
                    .then(m => m.GeneratorDetailComponent),
                // Catalogo dal backend: un generatore nuovo compare in sitemap/route da solo.
                dynamicParams: async (ctx) => {
                    const all = await ctx.fetchBackendJson<{ slug: string }[]>('/generators');
                    return all.map(g => ({ slug: g.slug }));
                },
                contentLoader: generatorContentLoader(),
            },
            {
                // Path gemello (non annidato) del playground sopra — stesso schema di
                // social-feed/social-feed/:slug del motore demo. Niente dynamicParams: fuori sitemap,
                // coerente col noindex del contentLoader (vedi generatorSharedContentLoader).
                path: ':slug/:id',
                title: 'generatore',
                pageType: AppPages.GeneratoreCondiviso,
                layout: { role: 'generatore' },
                component: () => import('./generator-detail/generator-detail.component')
                    .then(m => m.GeneratorDetailComponent),
                contentLoader: generatorSharedContentLoader(),
            },
        ],
    },

    // ── Avventure sotto /avventura ───────────────────────────────
    {
        path: 'avventura',
        title: 'avventura',
        children: [
            // Index del gruppo: `/avventura` rende il palinsesto delle storie, come pagina a sé.
            {
                path: '',
                title: 'storie',
                description: 'Le avventure interattive a bivi di Br1: scegli tu come va a finire.',
                pageType: AppPages.Storie,
                component: () => import('./storie/storie.component').then(m => m.StorieComponent),
            },
            {
                path: ':slug',
                title: 'avventura',
                pageType: AppPages.Storia,
                // Unica pagina che riaccende il pannello (spento globalmente dal design system).
                layout: { role: 'storia' },
                component: () => import('./story-player/story-player.component')
                    .then(m => m.StoryPlayerComponent),
                dynamicParams: async (ctx) => {
                    const all = await ctx.fetchBackendJson<{ slug: string }[]>('/stories');
                    return all.map(s => ({ slug: s.slug }));
                },
                contentLoader: storyContentLoader(),
            },
        ],
    },

    // ── Giochi (top-level): generati dal registro GIOCHI sopra ──
    ...GIOCHI.map(({ nome: _nome, edificio: _edificio, ...pagina }) => pagina),

    // ── Strumenti e app: generati dal registro STRUMENTI sopra ──
    // Ogni categoria ha la sua pagina indice (/utility, /app: le televendite di quella categoria),
    // poi le pagine degli strumenti (/utility/translator, /app/etero-in-affitto).
    {
        path: 'utility',
        title: 'utility',
        children: [
            {
                path: '',
                title: 'utility',
                description: 'Gli strumenti di Br1: utili, più o meno.',
                pageType: AppPages.Utility,
                component: () => import('./strumenti/strumenti.component').then(m => m.StrumentiComponent),
            },
            ...STRUMENTI.filter(s => s.categoria === 'utility').map(soloPagina),
        ],
    },
    {
        path: 'app',
        title: 'appFinte',
        children: [
            {
                path: '',
                title: 'appFinte',
                description: 'Le app finte di Br1: parodie delle app nate con un prompt.',
                pageType: AppPages.App,
                component: () => import('./strumenti/strumenti.component').then(m => m.StrumentiComponent),
            },
            ...STRUMENTI.filter(s => s.categoria === 'app').map(soloPagina),
        ],
    },

    // ── Checkout condiviso ───────────────────────────────────────
    // Pagina di pagamento finta e generica: quello che mostra (venditore, voci di costo, esito) lo decide
    // chi ci manda l'utente, nel parametro `vdc` (vedi core/services/checkout-link.ts). Nuda come una
    // vera pagina di pagamento, fuori da indice e sitemap, e non salva né invia niente di ciò che si digita.
    {
        path: 'checkout',
        title: 'checkout',
        pageType: AppPages.Checkout,
        layout: { role: 'naked' },
        otherSEO: { noindex: true },
        inSiteMap: false,
        liveAudit: { query: { [CHECKOUT_QUERY_PARAM]: encodeCheckout(CHECKOUT_AUDIT_SAMPLE) } },
        component: () => import('./checkout/checkout.component').then(m => m.CheckoutComponent),
        contentLoader: checkoutContentLoader(),
    },
];
