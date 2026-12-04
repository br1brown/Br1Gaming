/** Prefisso delle API (`Api.Prefix` di global-settings.json): lettura unica per build e server SSR. */

export const API_PREFIX_DEFAULT = '/api';

/** Stessa regola dello schema e di `ApiPrefix.Pattern` nel backend: un segmento, minuscolo, lettere, cifre e trattini. */
export const API_PREFIX_PATTERN = /^\/[a-z0-9]+(-[a-z0-9]+)*$/;

/** Segmenti che il server Node serve da sé (`server.ts`) o che l'Engine usa come rotta: il proxy li coprirebbe. */
const RESERVED_SEGMENTS = ['assets', 'health', 'internal', 'icons', 'cdn-cgi', 'error'] as const;

/** Build: `Api.Prefix` esattamente come da schema, altrimenti errore. Il backend legge le chiavi senza badare alle
 *  maiuscole: una grafia diversa qui passerebbe inosservata e i due lati userebbero prefissi diversi. */
export function readApiPrefixStrict(settings: Record<string, unknown>): string {
    const errors: string[] = [];
    for (const key of Object.keys(settings)) {
        if (key !== 'Api' && key.toLowerCase() === 'api') errors.push(`chiave "${key}": si scrive "Api"`);
    }
    const section = settings['Api'];
    if (section === undefined) {
        if (errors.length) throw new Error(`[api-prefix] global-settings.json: ${errors.join('; ')}`);
        return API_PREFIX_DEFAULT;
    }
    if (typeof section !== 'object' || section === null || Array.isArray(section)) {
        throw new Error('[api-prefix] global-settings.json: "Api" deve essere un oggetto, es. { "Prefix": "/api" }.');
    }
    for (const key of Object.keys(section)) {
        if (key !== 'Prefix') errors.push(`Api.${key} non esiste (chiavi: Prefix)`);
    }
    const prefix = (section as Record<string, unknown>)['Prefix'];
    if (prefix === undefined) {
        if (errors.length) throw new Error(`[api-prefix] global-settings.json: ${errors.join('; ')}`);
        return API_PREFIX_DEFAULT;
    }
    if (typeof prefix !== 'string' || !API_PREFIX_PATTERN.test(prefix)) {
        errors.push(`Api.Prefix ${JSON.stringify(prefix)} non è valido: un segmento solo che inizia con "/", minuscolo, lettere, cifre e trattini (es. "/api")`);
    }
    if (errors.length) throw new Error(`[api-prefix] global-settings.json: ${errors.join('; ')}`);
    return prefix as string;
}

/** Server SSR: `Api.Prefix` come lo legge il backend dallo stesso file montato (chiavi senza distinzione di maiuscole),
 *  per confrontarlo con quanto compilato. */
export function readApiPrefixLikeBackend(settings: Record<string, unknown>): string {
    const sectionKey = Object.keys(settings).find(k => k.toLowerCase() === 'api');
    const section = sectionKey ? settings[sectionKey] : undefined;
    if (!section || typeof section !== 'object' || Array.isArray(section)) return API_PREFIX_DEFAULT;
    const prefixKey = Object.keys(section).find(k => k.toLowerCase() === 'prefix');
    const prefix = prefixKey ? (section as Record<string, unknown>)[prefixKey] : undefined;
    return typeof prefix === 'string' ? prefix : API_PREFIX_DEFAULT;
}

/** Il prefisso prende tutto ciò che comincia col suo segmento: una lingua, una pagina della lingua di default o un
 *  percorso del server con lo stesso nome smetterebbero di rispondere. */
export function apiPrefixCollisions(prefix: string, languages: readonly string[], defaultLangSegments: readonly string[]): string[] {
    const segment = prefix.slice(1);
    const errors: string[] = [];
    if (languages.includes(segment)) errors.push(`coincide con la lingua "${segment}"`);
    if ((RESERVED_SEGMENTS as readonly string[]).includes(segment)) errors.push(`"/${segment}" è un percorso del server (${RESERVED_SEGMENTS.join(', ')})`);
    if (defaultLangSegments.includes(segment)) errors.push(`coincide con il primo segmento di una pagina ("/${segment}")`);
    return errors;
}
