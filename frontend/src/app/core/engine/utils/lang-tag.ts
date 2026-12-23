/** Il sottotag lingua (ISO 639, di 2 o 3 lettere: `it`, `fil`) di un tag BCP-47, o `null` se il valore non è una stringa, è vuoto o è malformato.
 *  Senza Angular: lo usano la configurazione del server e del browser, il traduttore e lo script di build, con la stessa regola.
 *  Esempi: `"it-IT"` → `"it"`, `"en-US"` → `"en"`, `"pt-BR"` e `"pt-PT"` → `"pt"`, `"it_IT"` (underscore) → `null`. */
export function normalizeLangTag(tag: unknown): string | null {
    if (typeof tag !== 'string' || !tag.trim()) return null;
    try { return new Intl.Locale(tag.trim()).language ?? null; } catch { return null; }
}

/** La regione di una lingua (`it` → `IT`, `en` → `US`), ricavata da `Intl`; `null` se non si risolve. */
export function languageRegion(lang: string): string | null {
    try { return new Intl.Locale(lang).maximize().region ?? null; } catch { return null; }
}

/** Il locale nel formato di `og:locale` (`it` → `it_IT`, `en` → `en_US`); se `Intl` non lo risolve, `lingua_LINGUA`. */
export function toOpenGraphLocale(lang: string): string {
    try {
        const locale = new Intl.Locale(lang).maximize();
        return locale.region ? `${locale.language}_${locale.region}` : locale.language;
    } catch {
        const [base] = lang.split('-');
        return `${base}_${base.toUpperCase()}`;
    }
}

// Lingue scritte da destra a sinistra: arabo, ebraico, persiano, urdu, pashto, sindhi, yiddish, divehi, uiguro, curdo sorani.
// Lista statica invece di `Intl.Locale.prototype.getTextInfo()`: quell'API non è ancora baseline (Firefox non la supporta).
const RTL_LANGUAGES: ReadonlySet<string> = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'yi', 'dv', 'ug', 'ckb']);

/** `true` se la lingua del tag (`ar`, `ar-EG`) si scrive da destra a sinistra. Una sola lista per `dir` della pagina, index.html e og:image. */
export function isRtlLang(tag: unknown): boolean {
    const lang = normalizeLangTag(tag);
    return lang !== null && RTL_LANGUAGES.has(lang);
}

/** `true` se la prima lettera di `text` è di una scrittura da destra a sinistra: la regola di `dir="auto"`, per un testo di cui non si sa la lingua. */
export function isRtlText(text: string): boolean {
    const first = /\p{L}/u.exec(text)?.[0];
    return first !== undefined && /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(first);
}
