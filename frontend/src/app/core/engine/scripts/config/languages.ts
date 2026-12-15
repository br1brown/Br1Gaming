import type { GlobalSettings } from '../../global-settings.types';
import { normalizeLangTag } from '../../utils/lang-tag';

/** Le lingue del build da `Localization` di global-settings.json: la lingua di default e quelle servite, normalizzate
 *  (`en-GB` → `en`). Un tag malformato, due tag con la stessa lingua o una lingua di default fuori da `SupportedLanguages`
 *  fermano il build: scartarli in silenzio toglierebbe rotte e cataloghi senza dirlo. */
export function readLanguages(localization: NonNullable<GlobalSettings['Localization']>): { defaultLang: string; availableLangs: string[] } {
    const defaultRaw = localization.DefaultLanguage;
    const supportedRaw = localization.SupportedLanguages;

    if (defaultRaw != null && normalizeLangTag(defaultRaw) === null) {
        throw new Error(`[statics] Localization.DefaultLanguage "${defaultRaw}" non è un tag lingua valido (es. "it", "en-GB") in global-settings.json.`);
    }
    const defaultLang = normalizeLangTag(defaultRaw) ?? 'it';
    const malformedSupported = (supportedRaw ?? []).filter(tag => normalizeLangTag(tag) === null);
    if (malformedSupported.length > 0) {
        throw new Error(`[statics] Localization.SupportedLanguages contiene tag lingua non validi (${malformedSupported.map(t => `"${t}"`).join(', ')}) in global-settings.json.`);
    }
    // Due tag diversi con la stessa lingua (pt-BR e pt-PT, zh-Hans e zh-Hant) finirebbero sullo stesso prefisso e
    // sullo stesso catalogo: gli URL distinguono solo la lingua, quindi il build si ferma invece di tenerne uno a caso.
    const byLanguage = new Map<string, string[]>();
    for (const tag of supportedRaw ?? []) {
        const lang = normalizeLangTag(tag)!;
        const tags = byLanguage.get(lang) ?? [];
        if (!tags.some(t => t.trim().toLowerCase() === tag.trim().toLowerCase())) tags.push(tag);
        byLanguage.set(lang, tags);
    }
    const collidingLangs = [...byLanguage].filter(([, tags]) => tags.length > 1);
    if (collidingLangs.length > 0) {
        throw new Error(`[statics] Localization.SupportedLanguages: ${collidingLangs.map(([lang, tags]) => `${tags.map(t => `"${t}"`).join(' e ')} sono entrambe "${lang}"`).join('; ')}. `
            + 'Gli URL e i cataloghi distinguono solo la lingua, non la regione o la scrittura: tienine una per lingua in global-settings.json.');
    }
    // Un `SupportedLanguages` assente o vuoto vale la sola lingua di default: zero lingue = zero rotte.
    const availableLangs = (supportedRaw && supportedRaw.length > 0 ? supportedRaw : [defaultLang])
        .map(tag => normalizeLangTag(tag)!)
        .filter((v, i, a) => a.indexOf(v) === i); // deduplication
    if (!availableLangs.includes(defaultLang)) {
        throw new Error(`[statics] Localization.DefaultLanguage "${defaultLang}" non è fra le SupportedLanguages (${availableLangs.join(', ')}) in global-settings.json.`);
    }
    return { defaultLang, availableLangs };
}
