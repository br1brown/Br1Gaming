import type { StructuredDataInput } from './services/structured-data';
import type { OgImageRef, PageInfo } from './siteBuilder';

/** Il `contentLoader` di una pagina: contesto, esito e come il suo `info` si fonde sul `PageInfo` statico. Lo usano il resolver
 *  (browser e SSR) e il builder; i tipi di pagina restano in `siteBuilder.ts` (import solo di tipo, nessun ciclo a runtime). */

/** Contesto passato a `LeafPageInput.contentLoader`. */
export interface ContentLoaderContext {
    lang: string;
    /** I valori dei `:segmenti` della rotta. */
    params: Record<string, string>;
    /** I parametri di query dell'indirizzo (il primo valore per chiave), come al momento della risoluzione:
     *  un cambio della sola query sulla stessa pagina non rilancia il `contentLoader`. */
    query: Record<string, string>;
}

/** Esito di `LeafPageInput.contentLoader`. */
export interface ContentLoaderResult {
    content: unknown;
    info?: ContentLoaderInfo;
    structuredData?: StructuredDataInput | null;
}

/** I metadati che un `contentLoader` fonde sopra il `PageInfo` statico della pagina (titolo, descrizione, `noindex`…).
 *  Un campo assente, `undefined` o `null` vale «nessun valore»: resta quello della pagina (`mergeLoaderInfo`). */
export type ContentLoaderInfo = Partial<Omit<PageInfo, 'updatedOn'>> & {
    /** Ultimo aggiornamento REALE del contenuto caricato (es. la data dell'articolo o della scheda), per
     *  `og:updated_time` e `dateModified` del JSON-LD. `Date` o stringa ISO 8601 (`2026-09-22` o con l'ora);
     *  assente, `null` o non valida = resta la data di build. Una `Date` diventa il suo giorno in UTC (`YYYY-MM-DD`),
     *  come `updated` delle pagine legali: `new Date('2026-09-22')` è quel giorno, mentre una data a mezzanotte
     *  locale (`new Date(2026, 8, 22)`) in un fuso a est di UTC cade il giorno prima. Per l'ora esatta, la stringa ISO. */
    updatedOn?: Date | string | null;
};

/** I campi di {@link PageInfo} che un `contentLoader` può restituire, ognuno col tipo che il resolver accetta. */
const CAMPI_INFO_DEL_LOADER: Record<string, (valore: unknown) => boolean> = {
    title: v => typeof v === 'string',
    path: v => typeof v === 'string',
    description: v => typeof v === 'string',
    ogType: v => typeof v === 'string',
    isExternal: v => typeof v === 'boolean',
    noindex: v => typeof v === 'boolean',
    structuredData: v => typeof v === 'object' && v !== null,
    canonicalQuery: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
    languages: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
    head: v => Array.isArray(v) && v.every(x => typeof x === 'object' && x !== null),
};

/** Un `ogImage` di loader ammesso: `false` (nessuna immagine) o un oggetto con `id`/`blobGuid` stringhe e `soloSfondo` booleano. */
function ogImageValido(valore: unknown): boolean {
    if (valore === false) return true;
    if (typeof valore !== 'object' || valore === null || Array.isArray(valore)) return false;
    const { id, blobGuid, soloSfondo } = valore as Record<string, unknown>;
    return (id === undefined || typeof id === 'string') && (blobGuid === undefined || typeof blobGuid === 'string')
        && (soloSfondo === undefined || typeof soloSfondo === 'boolean');
}

/** Filtra l'`info` di un `contentLoader` prima della fusione col `PageInfo` statico.
 *  - Un campo assente, `undefined` o `null` (e un `ogType` vuoto) è «nessun valore»: non entra, e vale quello della pagina.
 *    Il «no» esplicito si scrive `ogImage: false`, `noindex: false`.
 *  - Un campo noto col tipo sbagliato, e ogni campo sconosciuto, non entra: la pagina tiene il suo valore, e `onScartato` lo segnala.
 *  `updatedOn` è a parte (`mergeLoaderInfo`). */
export function sanitizeContentLoaderInfo(
    info: Record<string, unknown>,
    onScartato: (campo: string, valore: unknown) => void,
): Partial<Omit<PageInfo, 'updatedOn'>> {
    const pulita: Record<string, unknown> = {};
    for (const [campo, valore] of Object.entries(info)) {
        if (valore === undefined || valore === null) continue;
        if (campo === 'ogType' && typeof valore === 'string' && valore.trim() === '') continue;
        if (campo === 'ogImage') {
            if (ogImageValido(valore)) pulita[campo] = valore; else onScartato(campo, valore);
            continue;
        }
        // Solo le chiavi PROPRIE: `'__proto__'`, `'constructor'` e `'toString'` non sono campi del loader.
        const ammesso = Object.hasOwn(CAMPI_INFO_DEL_LOADER, campo) ? CAMPI_INFO_DEL_LOADER[campo] : undefined;
        if (ammesso?.(valore)) pulita[campo] = valore; else onScartato(campo, valore);
    }
    return pulita as Partial<Omit<PageInfo, 'updatedOn'>>;
}

/** Fonde l'`info` di un `contentLoader` sul `PageInfo` statico della pagina: ciò che il loader dichiara (filtrato da
 *  {@link sanitizeContentLoaderInfo}) vince, il resto resta quello della pagina; `ogImage` si fonde con {@link mergeOgImage};
 *  `updatedOn` entra già in ISO, o non entra (resta la data di build). */
export function mergeLoaderInfo(
    base: PageInfo,
    loaderInfo: ContentLoaderInfo,
    onScartato: (campo: string, valore: unknown) => void,
): PageInfo {
    const { updatedOn, ...grezzo } = loaderInfo;
    const rest = sanitizeContentLoaderInfo(grezzo, onScartato);
    const iso = normalizeUpdatedOn(updatedOn);
    const info: PageInfo = { ...base, ...rest, ...(iso && { updatedOn: iso }) };
    if ('ogImage' in rest) info.ogImage = mergeOgImage(base.ogImage, rest.ogImage);
    return info;
}

/** `info.updatedOn` di un `contentLoader` in stringa ISO: una `Date` diventa `YYYY-MM-DD` del giorno UTC (come le pagine legali),
 *  una stringa valida resta com'è. Una data non valida non diventa un meta sbagliato: torna null. */
export function normalizeUpdatedOn(value: Date | string | null | undefined): string | null {
    if (value == null) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
    const text = value.trim();
    return text !== '' && !Number.isNaN(Date.parse(text)) ? text : null;
}

export type ContentLoader = (ctx: ContentLoaderContext) => Promise<ContentLoaderResult>;

/** Fonde l'`ogImage` di un `contentLoader` con quello statico: un `id`/`blobGuid` non vuoto del loader sostituisce
 *  l'immagine della pagina, altrimenti resta quella della pagina (o la card generata); `soloSfondo` del loader vince
 *  se dichiarato. `false` del loader = nessuna og:image. */
export function mergeOgImage(base: OgImageRef | false | undefined, over: OgImageRef | false | undefined): OgImageRef | false | undefined {
    if (over === false) return false;
    if (!over || typeof over !== 'object') return base;
    const pagina = base && typeof base === 'object' ? base : undefined;
    const soloSfondo = over.soloSfondo ?? pagina?.soloSfondo;
    const immagine = over.id || over.blobGuid ? over : pagina;
    // Senza immagine né nel loader né nella pagina resta il valore della pagina (assente o `false`): card generata o niente.
    if (!immagine) return base;
    const ref: OgImageRef = {};
    if (immagine.id) ref.id = immagine.id;
    if (immagine.blobGuid) ref.blobGuid = immagine.blobGuid;
    if (soloSfondo !== undefined) ref.soloSfondo = soloSfondo;
    return ref;
}
