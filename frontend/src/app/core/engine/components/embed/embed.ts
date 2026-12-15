import type { ConsentKey } from '../../../services/consent-registry';
import { tryParseUrl } from '../../utils/url-parse';
import { ConsentCategory } from '../../services/cookie/cookie-type';
import { EMBED_FORNITORI } from '../../legal/embed-consent';

/** Embed di terze parti, parte pura: un provider valida l'id e costruisce l'indirizzo dell'iframe, `resolveEmbed` lo accetta solo `https:`
 *  e con l'host nella lista `hosts` del provider, altrimenti dà `null`. */

/** Un provider di embed. I cinque di serie sono in {@link EMBED_PROVIDERS}; uno proprio si scrive con {@link defineEmbedProvider}. */
export interface EmbedProvider {
    /** Chiave breve (`youtube`): serve anche a scegliere i colori e l'icona di marca. */
    key: string;
    /** Nome mostrato («YouTube»). */
    label: string;
    /** Glifo Font Awesome della facade. */
    glyph: string;
    /** Categoria tipica del servizio (di serie `Profiling`: i player di terzi leggono e scrivono cookie). Non decide il consenso di un embed, che dichiara le sue chiavi
     *  (`consent`): è il ripiego quando un contenuto arriva senza o con chiavi non valide, e il termine di confronto per l'avviso in sviluppo. */
    category: ConsentCategory;
    /** Informativa privacy del provider, linkata nell'avviso della facade. */
    privacyUrl: string;
    /** Gli host da cui il provider serve l'iframe, per la verifica dell'indirizzo. Solo nomi host esatti, senza schema né percorso. Non aprono la CSP: l'host
     *  lo dichiara una voce di `CONSENT_MAP` (`csp['frame-src']`, col fornitore e il paese dei server), che l'embed cita. */
    hosts: readonly string[];
    /** Gli id validi. Un id che non lo soddisfa non produce mai un indirizzo. */
    idPattern: RegExp;
    /** L'indirizzo dell'iframe per un id già validato. */
    embedUrl(id: string): string;
    /** L'indirizzo della pagina pubblica del contenuto (il link «Apri su…»). */
    openUrl(id: string): string;
    /** L'id che questo provider riconosce in un indirizzo (pagina pubblica o indirizzo dell'embed), o `null`. */
    parseUrl(url: URL): string | null;
    /** La forma del player: un rapporto (`16 / 9`) o un'altezza fissa in px; `height(id)` per chi cambia con l'id. */
    size: { ratio?: string; height?: number | ((id: string) => number) };
    /** Se il frame dice da solo quanto è alto (un `postMessage` al genitore): da quale origine e come si legge l'altezza. Vedi {@link EmbedSizeMessage}. */
    sizeMessage?: EmbedSizeMessage;
    /** Il `sandbox` dell'iframe; omesso = {@link EMBED_PLAYER_SANDBOX}. Lo scrive il codice del provider, mai un contenuto. */
    sandbox?: string;
    /** L'attributo `allow` dell'iframe; omesso = {@link EMBED_PLAYER_ALLOW}. */
    allow?: string;
}

/** Come un frame comunica la propria altezza: il componente ascolta `message` solo da `origin` (confronto esatto) e solo dal proprio iframe,
 *  passa il dato a `read` e applica un numero finito, limitato a un minimo e a un massimo. */
export interface EmbedSizeMessage {
    /** L'origine del frame (`https://www.instagram.com`), esatta: niente percorso, niente jolly. */
    origin: string;
    /** L'altezza in px che il messaggio dichiara, o `null` se non è un messaggio d'altezza. Riceve il dato come dato: non lo si esegue mai. */
    read(data: unknown): number | null;
}

/** Altezza massima accettata, dichiarata o misurata, e minima per un'altezza misurata. */
export const EMBED_MAX_HEIGHT = 1600;
export const EMBED_MIN_HEIGHT = 120;
/** Lunghezza massima di un indirizzo, controllata prima di `new URL`. */
export const EMBED_MAX_URL_LENGTH = 2048;
/** Permessi di serie di un player (provider): quelli che YouTube, Vimeo, Spotify e Spreaker chiedono. */
export const EMBED_PLAYER_SANDBOX = 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox';
export const EMBED_PLAYER_ALLOW = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
/** Permessi di serie di un frame senza provider: il minimo con cui un contenuto di terzi funziona. */
export const EMBED_FRAME_SANDBOX = 'allow-scripts allow-same-origin';
export const EMBED_FRAME_ALLOW = '';

/** Dichiara un provider proprio, controllandone la forma subito (un host con schema o percorso, una chiave vuota, un `idPattern` con flag globale che avrebbe uno stato fra una prova e l'altra). */
export function defineEmbedProvider(provider: EmbedProvider): EmbedProvider {
    if (provider.sizeMessage) {
        const origin = tryParseUrl(provider.sizeMessage.origin)?.origin ?? '';
        if (origin !== provider.sizeMessage.origin || !origin.startsWith('https://') || origin.includes('*')) throw new Error(`[embed] sizeMessage.origin di "${provider.key}" non è un'origine https esatta: "${provider.sizeMessage.origin}".`);
    }
    if (!/^[a-z][a-z0-9-]*$/.test(provider.key)) throw new Error(`[embed] chiave del provider non valida: "${provider.key}".`);
    if (provider.hosts.length === 0) throw new Error(`[embed] il provider "${provider.key}" non dichiara nessun host.`);
    for (const host of provider.hosts) {
        if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(host) || host.includes('..')) throw new Error(`[embed] host non valido in "${provider.key}": "${host}" (solo il nome host, senza schema né percorso).`);
    }
    if (provider.idPattern.global || provider.idPattern.sticky) throw new Error(`[embed] l'idPattern di "${provider.key}" non può avere i flag g o y.`);
    return provider;
}

const hostIs = (url: URL, ...names: string[]): boolean => names.includes(url.hostname.toLowerCase());

const youtube = defineEmbedProvider({
    key: 'youtube', label: 'YouTube', glyph: 'fa-brands fa-youtube', category: ConsentCategory.Profiling,
    privacyUrl: EMBED_FORNITORI.youtube.providerUrl,
    // youtube-nocookie.com: lo stesso player senza cookie finché non si preme play; l'host va in `csp['frame-src']` della voce di CONSENT_MAP che l'embed cita.
    hosts: ['www.youtube-nocookie.com'],
    idPattern: /^[A-Za-z0-9_-]{11}$/,
    embedUrl: id => `https://www.youtube-nocookie.com/embed/${id}`,
    openUrl: id => `https://www.youtube.com/watch?v=${id}`,
    parseUrl: url => {
        if (hostIs(url, 'youtu.be')) return url.pathname.split('/')[1] || null;
        if (!hostIs(url, 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com')) return null;
        const [, kind, id] = url.pathname.split('/');
        if (kind === 'watch') return url.searchParams.get('v');
        return kind === 'embed' || kind === 'shorts' || kind === 'live' ? id || null : null;
    },
    size: { ratio: '16 / 9' },
});

const vimeo = defineEmbedProvider({
    key: 'vimeo', label: 'Vimeo', glyph: 'fa-brands fa-vimeo-v', category: ConsentCategory.Profiling,
    privacyUrl: EMBED_FORNITORI.vimeo.providerUrl,
    hosts: ['player.vimeo.com'],
    // `12345` oppure `12345/hash` (video non in elenco: l'hash è nell'indirizzo pubblico e va nell'embed come `?h=`).
    idPattern: /^\d{1,12}(\/[A-Fa-f0-9]{6,20})?$/,
    // `dnt=1` dopo l'hash (Vimeo vuole l'hash per primo): niente nuovi cookie di tracciamento durante la visione.
    embedUrl: id => { const [num, hash] = id.split('/'); return `https://player.vimeo.com/video/${num}?${hash ? `h=${hash}&` : ''}dnt=1`; },
    openUrl: id => `https://vimeo.com/${id}`,
    parseUrl: url => {
        if (hostIs(url, 'player.vimeo.com')) { const m = /^\/video\/(\d{1,12})/.exec(url.pathname); const h = url.searchParams.get('h'); return m ? (h ? `${m[1]}/${h}` : m[1]) : null; }
        if (!hostIs(url, 'vimeo.com', 'www.vimeo.com')) return null;
        const m = /^\/(\d{1,12})(?:\/([A-Fa-f0-9]{6,20}))?\/?$/.exec(url.pathname);
        return m ? (m[2] ? `${m[1]}/${m[2]}` : m[1]) : null;
    },
    size: { ratio: '16 / 9' },
});

const spotify = defineEmbedProvider({
    key: 'spotify', label: 'Spotify', glyph: 'fa-brands fa-spotify', category: ConsentCategory.Profiling,
    privacyUrl: EMBED_FORNITORI.spotify.providerUrl,
    hosts: ['open.spotify.com'],
    idPattern: /^(episode|show|track|album|playlist|artist)\/[A-Za-z0-9]{22}$/,
    embedUrl: id => `https://open.spotify.com/embed/${id}`,
    openUrl: id => `https://open.spotify.com/${id}`,
    parseUrl: url => {
        if (!hostIs(url, 'open.spotify.com')) return null;
        const m = /^\/(?:intl-[a-z]{2}\/)?(?:embed\/)?(episode|show|track|album|playlist|artist)\/([A-Za-z0-9]{22})\/?$/.exec(url.pathname);
        return m ? `${m[1]}/${m[2]}` : null;
    },
    // Un brano o un episodio sta in un player compatto; un album, una playlist o una serie vogliono la lista.
    size: { height: id => /^(episode|track)\//.test(id) ? 232 : 352 },
});

const spreaker = defineEmbedProvider({
    key: 'spreaker', label: 'Spreaker', glyph: 'fa-solid fa-podcast', category: ConsentCategory.Profiling,
    privacyUrl: 'https://www.spreaker.com/privacy',
    hosts: ['widget.spreaker.com'],
    // `episode/12345` (quell'episodio) o `show/678` (l'ultimo episodio della serie), come `episode_id` e `show_id` del player.
    idPattern: /^(episode|show)\/\d{1,12}$/,
    embedUrl: id => { const [kind, num] = id.split('/'); return `https://widget.spreaker.com/player?${kind}_id=${num}`; },
    openUrl: id => `https://www.spreaker.com/${id}`,
    parseUrl: url => {
        if (hostIs(url, 'widget.spreaker.com')) {
            const episode = url.searchParams.get('episode_id'); const show = url.searchParams.get('show_id');
            return episode ? `episode/${episode}` : show ? `show/${show}` : null;
        }
        if (!hostIs(url, 'spreaker.com', 'www.spreaker.com')) return null;
        // `/episode/titolo--12345` o `/episode/12345`: l'id è dopo l'ultimo `--` (o l'intero segmento).
        const m = /^\/(episode|show)\/(?:[^/]*--)?(\d{1,12})\/?$/.exec(url.pathname);
        return m ? `${m[1]}/${m[2]}` : null;
    },
    size: { height: 200 },
});

// Percorsi di instagram.com che non sono un profilo: un indirizzo così non diventa un riquadro.
const INSTAGRAM_RISERVATI = new Set(['explore', 'accounts', 'about', 'developer', 'legal', 'direct', 'stories', 'reels', 'p', 'reel', 'tv']);

const instagram = defineEmbedProvider({
    key: 'instagram', label: 'Instagram', glyph: 'fa-brands fa-instagram', category: ConsentCategory.Profiling,
    privacyUrl: EMBED_FORNITORI.instagram.providerUrl,
    hosts: ['www.instagram.com'],
    // Un post (`p/CODICE`), un reel (`reel/CODICE`) o il riquadro di un profilo (il nome utente).
    idPattern: /^(?:(?:p|reel)\/[A-Za-z0-9_-]{5,40}|[A-Za-z0-9._]{1,30})$/,
    embedUrl: id => `https://www.instagram.com/${id}/embed`,
    openUrl: id => `https://www.instagram.com/${id}/`,
    parseUrl: url => {
        if (!hostIs(url, 'instagram.com', 'www.instagram.com')) return null;
        const post = /^\/(p|reel)\/([A-Za-z0-9_-]{5,40})\/?(?:embed\/?)?$/.exec(url.pathname);
        if (post) return `${post[1]}/${post[2]}`;
        const profile = /^\/([A-Za-z0-9._]{1,30})\/?(?:embed\/?)?$/.exec(url.pathname);
        return profile && !INSTAGRAM_RISERVATI.has(profile[1].toLowerCase()) ? profile[1] : null;
    },
    size: { height: 640 },
});

/** I provider di serie. Uno proprio si passa come oggetto in `EmbedSource.provider`: nessun registro globale da mutare. */
export const EMBED_PROVIDERS: Readonly<Record<string, EmbedProvider>> = Object.freeze({ youtube, vimeo, spotify, spreaker, instagram });

/**
 * Lo stesso provider con parametri in più nell'indirizzo del player (aspetto, tema, pulsanti nascosti), senza ridefinirlo:
 * `withEmbedParams(EMBED_PROVIDERS['spreaker'], { theme: 'light', 'hide-logo': 'on' })`. Host, id, consenso e forma restano
 * quelli del provider; un parametro che il provider scrive già viene sostituito.
 */
export function withEmbedParams(provider: EmbedProvider, params: Readonly<Record<string, string>>): EmbedProvider {
    return defineEmbedProvider({
        ...provider,
        embedUrl: id => {
            const url = new URL(provider.embedUrl(id));
            for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
            return url.toString();
        },
    });
}

/** Cosa si mostra (titolo, sottotitolo, copertina, altezza, link) e da quale consenso dipende, sommato a cosa si incorpora.
 *  `title` è obbligatorio: nomina l'iframe per chi usa un lettore di schermo. */
export interface EmbedPresentation {
    /** Il nome del contenuto, già tradotto: titolo della facade e `title` dell'iframe. */
    title: string;
    /** Da quali voci di `CONSENT_MAP` dipende il frame, **sempre da dichiarare**: le chiavi dei cookie e dello storage che quel contenuto scrive o legge, e almeno
     *  una voce che dichiari l'host del frame in `csp['frame-src']` (con fornitore e paese dei server): senza, l'embed non si disegna. Per un frame che non scrive
     *  niente sul dispositivo basta una voce `storage: 'none'`. La categoria si ricava dalle voci, quindi se una voce cambia categoria ogni embed che la cita la
     *  segue; il frame parte da solo quando **tutte** le categorie delle sue voci sono accettate, altrimenti c'è la facade fino al clic su «Carica». Con sole voci
     *  `Technical` il frame si carica subito, senza facade (il browser contatta comunque il terzo e gli dà IP e intestazioni: la Privacy lo dice legittimo interesse).
     *  Un elenco con una voce che `CONSENT_MAP` non ha (un contenuto da un file o dal backend) vale la categoria tipica del provider, o `Profiling` senza provider. */
    consent: readonly ConsentKey[];
    subtitle?: string;
    /** Id di un asset (`mapping.json`) per la copertina della facade, al posto del glifo. */
    cover?: string;
    /** Altezza in px al posto di quella del provider (al massimo {@link EMBED_MAX_HEIGHT}). */
    height?: number;
    /** Dove porta «Apri su…» al posto della pagina pubblica del provider, o dell'indirizzo del frame (solo `https:`). */
    link?: string;
    /** Il nome del servizio mostrato nella facade; senza provider, di serie l'host del frame. */
    label?: string;
    /** L'informativa del servizio, linkata nell'avviso della facade; senza provider il link compare solo se la passi (solo `https:`). */
    privacyUrl?: string;
}

/** Un embed: un indirizzo (`url`, pagina pubblica o embed: il provider si riconosce da sé), un provider con il suo id, oppure un indirizzo qualunque (`frame`, senza provider),
 *  più la presentazione. Può arrivare tale e quale da un file di contenuti o dal backend. La porta vera è la CSP (`frame-src`): l'host lo dichiara una voce di `CONSENT_MAP`. */
export type EmbedSource = EmbedPresentation & ({ url: string } | { provider: string | EmbedProvider; id: string } | { frame: string });

/** Un embed verificato: tutto ciò che serve a disegnarlo, e niente che non sia passato dai controlli. */
export interface ResolvedEmbed {
    /** Il provider, o `null` per un `frame`. */
    provider: EmbedProvider | null;
    id: string | null;
    /** Chiave per i colori di marca: quella del provider, vuota per un `frame`. */
    key: string;
    label: string;
    glyph: string;
    /** L'informativa linkata nella facade, o `null`. */
    privacyUrl: string | null;
    /** L'indirizzo dell'iframe: `https:`, senza credenziali né porta, mai della stessa origine del sito; con un provider, host fra i suoi. */
    embedUrl: string;
    /** Il link «Apri su…». */
    openUrl: string;
    /** L'altezza in px, o `null` se il player ha un rapporto fisso. */
    height: number | null;
    ratio: string | null;
    /** Le chiavi di `CONSENT_MAP` da cui dipende il frame (la forma è controllata, l'esistenza della voce e la copertura dell'host le verifica il componente), o
     *  `null` se `consent` mancava o non era valido. */
    consent: readonly string[] | null;
    /** `true` se `consent` dell'embed mancava o non era valido: vale {@link ResolvedEmbed.fallbackCategory}. */
    consentFallback: boolean;
    /** La categoria di ripiego: quella tipica del provider, o `Profiling` senza provider. */
    fallbackCategory: ConsentCategory;
    sizeMessage: EmbedSizeMessage | null;
    sandbox: string;
    allow: string;
}

/** Cosa sa il chiamante del sito che ospita il frame. */
export interface EmbedContext {
    /** L'origine del sito (`https://esempio.it`): un frame della stessa origine si rifiuta (con `allow-scripts` + `allow-same-origin` toglierebbe da sé la sandbox).
     *  Senza, un `frame` non si risolve: non si può dire che non sia del sito. */
    siteOrigin?: string | null;
    /** Tetto all'altezza dichiarata; di serie {@link EMBED_MAX_HEIGHT}. */
    maxHeight?: number;
}

/** Un indirizzo `https:` assoluto, o `null`: per i link «Apri su…» e all'informativa, che non sono un iframe ma non devono mai essere `javascript:`. */
function safeHttps(value: unknown): string | null {
    if (typeof value !== 'string' || value === '' || value.length > EMBED_MAX_URL_LENGTH) return null;
    const u = tryParseUrl(value);
    return u?.protocol === 'https:' ? u.href : null;
}

/** Un indirizzo di frame accettabile: `https:`, nome host senza punto finale, niente credenziali né porta; la lunghezza si controlla prima di analizzarlo. */
function parseFrameUrl(value: unknown): URL | null {
    if (typeof value !== 'string' || value.length > EMBED_MAX_URL_LENGTH) return null;
    const url = tryParseUrl(value);
    if (!url) return null;
    if (url.protocol !== 'https:' || url.hostname === '' || url.hostname.endsWith('.') || url.username !== '' || url.password !== '' || url.port !== '') return null;
    return url;
}

/** Il provider e l'id che un indirizzo (pagina pubblica o embed) descrive, fra i provider dati; `null` se nessuno lo riconosce o l'id non è valido. */
export function detectEmbed(url: string, providers: Readonly<Record<string, EmbedProvider>> = EMBED_PROVIDERS): { provider: EmbedProvider; id: string } | null {
    if (typeof url !== 'string' || url.length > EMBED_MAX_URL_LENGTH) return null;
    const parsed = tryParseUrl(url);
    if (!parsed) return null;
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    for (const provider of Object.values(providers)) {
        const id = provider.parseUrl(parsed);
        if (id && provider.idPattern.test(id)) return { provider, id };
    }
    return null;
}

/** Quante voci al massimo; oltre, il dato non è credibile. */
const MAX_CONSENT_KEYS = 64;

/** Le voci da cui dipende un frame: un elenco non vuoto di stringhe vale se stesso (senza doppioni); qualunque altra cosa (`null`, `undefined`, una stringa, un elenco
 *  vuoto, un elemento che non è una stringa, un numero) cade sul ripiego: un dato sbagliato chiude, non apre. Che le voci esistano in `CONSENT_MAP` e coprano l'host lo
 *  verifica il componente. */
export function normalizeConsent(value: unknown): { keys: readonly string[] | null; fallback: boolean } {
    // `Array.from`: `every` salterebbe i buchi di un elenco sparso, che poi entrerebbero come `undefined`.
    if (Array.isArray(value) && value.length > 0 && value.length <= MAX_CONSENT_KEYS && Array.from(value).every(k => typeof k === 'string' && k !== '')) {
        return { keys: [...new Set<string>(value)], fallback: false };
    }
    return { keys: null, fallback: true };
}

/** L'embed pronto da disegnare, o `null` se il provider manca, l'id non è valido o l'indirizzo non passa i controlli.
 *  Non lancia mai. `providers` sostituisce i cinque di serie. */
export function resolveEmbed(source: EmbedSource, providers: Readonly<Record<string, EmbedProvider>> = EMBED_PROVIDERS, context: EmbedContext = {}): ResolvedEmbed | null {
    // Un contenuto può arrivare da un file o dal backend: `null`, una stringa, un provider senza `idPattern` o una funzione di un provider proprio che lancia
    // non devono mai rompere la pagina. Qualunque cosa vada storta, `null`.
    try {
        return resolve(source, providers, context);
    } catch {
        return null;
    }
}

function resolve(source: EmbedSource, providers: Readonly<Record<string, EmbedProvider>>, context: EmbedContext): ResolvedEmbed | null {
    if (source === null || typeof source !== 'object') return null;
    let provider: EmbedProvider | null = null;
    let id: string | null = null;
    let embed: URL | null;

    if ('frame' in source) {
        embed = parseFrameUrl(source.frame);
        if (!embed || !context.siteOrigin) return null;
    } else {
        let found: EmbedProvider | undefined;
        let foundId: string | undefined;
        if ('url' in source) {
            const detected = typeof source.url === 'string' ? detectEmbed(source.url, providers) : null;
            found = detected?.provider; foundId = detected?.id;
        } else {
            found = typeof source.provider === 'string' ? (Object.hasOwn(providers, source.provider) ? providers[source.provider] : undefined) : source.provider;
            foundId = source.id;
        }
        if (!found || typeof foundId !== 'string' || !found.idPattern.test(foundId)) return null;
        provider = found; id = foundId;
        try { embed = new URL(provider.embedUrl(id)); } catch { return null; }
        // https, host esatto fra quelli del provider, e nient'altro: né credenziali (`utente:pw@host`) né una porta, che la CSP (`frame-src` con il solo host) non ammetterebbe comunque.
        if (embed.protocol !== 'https:' || !provider.hosts.includes(embed.hostname.toLowerCase()) || embed.username !== '' || embed.password !== '' || embed.port !== '') return null;
    }
    if (context.siteOrigin && embed.origin === context.siteOrigin) return null;

    const maxHeight = context.maxHeight !== undefined && Number.isFinite(context.maxHeight) && context.maxHeight > 0 ? context.maxHeight : EMBED_MAX_HEIGHT;
    const declared = typeof source.height === 'number' && Number.isFinite(source.height) && source.height > 0 ? Math.min(source.height, maxHeight) : undefined;
    const size = provider?.size;
    const providerHeight = size ? (typeof size.height === 'function' ? size.height(id as string) : size.height) : undefined;
    const height = declared ?? (providerHeight !== undefined ? Math.min(providerHeight, maxHeight) : null);

    const { keys, fallback } = normalizeConsent(source.consent);
    const label = (typeof source.label === 'string' && source.label !== '' ? source.label : provider?.label) ?? embed.hostname;
    return {
        provider, id, key: provider?.key ?? '', label,
        glyph: provider?.glyph ?? 'fa-solid fa-up-right-from-square',
        privacyUrl: safeHttps(source.privacyUrl) ?? safeHttps(provider?.privacyUrl),
        embedUrl: embed.href,
        openUrl: safeHttps(source.link) ?? (provider ? safeHttps(provider.openUrl(id as string)) : null) ?? embed.href,
        height, ratio: height === null ? size?.ratio ?? '16 / 9' : null,
        consent: keys, consentFallback: fallback, fallbackCategory: provider?.category ?? ConsentCategory.Profiling,
        sizeMessage: provider?.sizeMessage ?? null,
        sandbox: provider ? provider.sandbox ?? EMBED_PLAYER_SANDBOX : EMBED_FRAME_SANDBOX,
        allow: provider ? provider.allow ?? EMBED_PLAYER_ALLOW : EMBED_FRAME_ALLOW,
    };
}
