import { inject, Injectable, isDevMode, REQUEST, signal, DOCUMENT } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { normalizeLangTag } from '../utils/lang-tag';
import { InjectionToken, makeStateKey } from '@angular/core';

export interface LocaleConfig {
    readonly defaultLang: string;
    readonly availableLanguages: readonly string[];
}

/** Token DI per la configurazione locale */
export const LOCALE_CONFIG = new InjectionToken<LocaleConfig>('LOCALE_CONFIG', {
    factory: () => ({ defaultLang: 'it', availableLanguages: ['it'] })
});

/** Chiave TransferState per propagare la config locale server→browser. */
export const LOCALE_STATE_KEY = makeStateKey<LocaleConfig>('br1_locale');

// Lingue RTL (right-to-left) note: arabo, ebraico, persiano, urdu, pashto, sindhi, yiddish,
// divehi, curdo sorani. Confrontata sul sottotag base già normalizzato (es. "ar", non "ar-SA").
// Lista statica invece di `Intl.Locale.prototype.getTextInfo()`: quell'API non è ancora baseline
// (Firefox non la supporta, verificato 2026) — girerebbe rotto proprio nel browser dove serve di più.
const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'yi', 'dv', 'ckb']);

type TranslationDictionary = Record<string, string>;

/** Legge un catalogo del build (`file` come `basic.en.json`): null se manca o non si legge. */
export type CatalogReader = (file: string) => Promise<TranslationDictionary | null>;

/** Fornita da app.config.server.ts quando il build servito ha `assets/i18n` su disco: in SSR i cataloghi
 *  si leggono da lì, non con una richiesta del server al dominio pubblico (che dal container può non
 *  essere raggiungibile). Null nel browser e in `ng serve`: si usa l'HTTP. */
export const CATALOG_READER = new InjectionToken<CatalogReader | null>(
    'CatalogReader', { providedIn: 'root', factory: () => null }
);

/** Gestisce lingue, caricamento JSON e formattazione stringhe; punto canonico per le utility BCP-47 (`normalizeBcp47`). Lingue disponibili da `LOCALE_CONFIG` (global-settings.json); se un catalogo manca, `fetchCatalogs` fallisce silenziosamente e ricade su `defaultLang`. */
@Injectable({ providedIn: 'root' })
export class TranslateService {
    private readonly localeConfig = inject(LOCALE_CONFIG);
    private readonly document = inject(DOCUMENT);
    private readonly http = inject(HttpClient);
    private readonly request = inject(REQUEST, { optional: true });
    private readonly catalogReader = inject(CATALOG_READER);

    readonly currentLang = signal<string>(this.localeConfig.defaultLang);
    private translations = signal<TranslationDictionary>({});

    // Token di sequenza per setLanguage(): senza, due chiamate concorrenti (es. click veloce su due
    // lingue diverse, o guard + effect che scattano nello stesso istante) potrebbero risolversi fuori
    // ordine — l'ultima a partire non è detto sia l'ultima ad arrivare — lasciando currentLang/<html
    // lang> allineati a una lingua diversa da quella dell'URL corrente finché una nuova navigazione
    // non li corregge per caso. Stesso pattern di `renderToken` in img-render.directive.ts.
    private setLanguageToken = 0;
    /** Lingua dell'ultima `setLanguage` non ancora applicata; null quando non ce n'è una in corso. */
    private pendingLang: string | null = null;

    private readonly _catalogLoaded = signal(false);
    /** True dalla prima `setLanguage` conclusa: prima, `translate()` restituisce le chiavi nude. */
    readonly catalogLoaded = this._catalogLoaded.asReadonly();

    /** Lingua predefinita, come dichiarata in global-settings.json via LOCALE_CONFIG. */
    readonly defaultLang = this.localeConfig.defaultLang;

    /** Lingue disponibili, come dichiarate in global-settings.json via LOCALE_CONFIG. */
    readonly availableLangs = signal<readonly string[]>(this.localeConfig.availableLanguages);

    // ─── BCP-47 ───────────────────────────────────────────────────────────

    /**
     * Normalizza un tag lingua BCP-47 estraendo solo il sottotag lingua (ISO 639-1).
     * Ritorna null se il tag è malformato (es. "it_IT", con l'underscore).
     * Esempi: "it-IT" → "it", "en-US" → "en", "it" → "it". Vedi `normalizeLangTag`.
     */
    static normalizeBcp47(tag: string | null | undefined): string | null {
        return normalizeLangTag(tag);
    }

    // ─── Pubblico ─────────────────────────────────────────────────────────

    /** Imposta la lingua quando i cataloghi sono arrivati; fra due richieste vince l'ultima, mai una risposta in ritardo. */
    async setLanguage(lang: string): Promise<void> {
        const resolved = this.resolveLanguage(lang);
        const token = ++this.setLanguageToken;
        this.pendingLang = resolved;
        const merged = await this.fetchAndMergeCatalogs(resolved);
        if (token !== this.setLanguageToken) return;
        this.pendingLang = null;
        this.translations.set(merged);
        this._catalogLoaded.set(true);
        this.currentLang.set(resolved);
        this.updateDocumentLanguage(resolved);
    }

    /** La lingua in cui si finirà: quella dell'ultima `setLanguage` ancora in corso, altrimenti la corrente. */
    targetLang(): string {
        return this.pendingLang ?? this.currentLang();
    }

    /** Cataloghi basic+addon di `resolved`, con fallback al defaultLang se mancanti, uniti in un unico dizionario. */
    private async fetchAndMergeCatalogs(resolved: string): Promise<TranslationDictionary> {
        const primary = await this.fetchCatalogs(resolved);
        // Fallback al defaultLang solo se diverso da resolved — evita di scaricare
        // gli stessi file due volte quando resolved è già la lingua di default.
        const catalogs = primary
            ?? (resolved !== this.localeConfig.defaultLang
                ? await this.fetchCatalogs(this.localeConfig.defaultLang)
                : undefined)
            ?? [];
        return Object.assign({}, ...catalogs);
    }

    /** Cataloghi del default al bootstrap; la lingua della pagina la imposta poi il resolver della rotta, prima del primo render. */
    async setInitialLanguage(): Promise<void> {
        await this.setLanguage(this.localeConfig.defaultLang);
    }

    /**
     * Cerca la chiave nelle traduzioni e sostituisce i segnaposto posizionali.
     * Es: translate("saluto", "Mario") → "Ciao {0}" diventa "Ciao Mario"
     */
    translate(key: string, ...args: unknown[]): string {
        const catalog = this.translations();
        const template = catalog[key];
        if (!template) {
            // Prima che setLanguage() carichi il primo catalogo, translations() è {}: ogni chiave
            // risulterebbe "non trovata", falso allarme. Un catalogo caricato ma senza quella chiave è
            // il solo caso da segnalare.
            const loaded = Object.keys(catalog).length > 0;
            if (key !== '' && loaded && this.availableLangs().length > 1 && isDevMode()) {
                console.warn(`Translation key "${key}" not found`);
            }
            return key;
        }
        if (args.length === 0) return template;

        // Un solo passaggio: un argomento che contiene a sua volta `{1}` (es. un nome fornitore) non viene
        // sostituito di nuovo. Un segnaposto senza argomento resta com'è.
        return template.replace(/\{(\d+)\}/g, (match, i: string) => +i < args.length ? String(args[+i] ?? '') : match);
    }

    t(key: string, ...args: unknown[]): string {
        return this.translate(key, ...args);
    }

    // ─── Privato ──────────────────────────────────────────────────────────

    private async fetchCatalogs(lang: string): Promise<TranslationDictionary[] | undefined> {
        if (!this.isSupportedLanguage(lang)) return undefined;
        if (this.catalogReader) {
            const [basic, addon] = await Promise.all([
                this.catalogReader(`basic.${lang}.json`),
                this.catalogReader(`addon.${lang}.json`),
            ]);
            return basic && addon ? [basic, addon] : undefined;
        }
        try {
            const [basic, addon] = await Promise.all([
                firstValueFrom(this.http.get<TranslationDictionary>(this.assetUrl(`/assets/i18n/basic.${lang}.json`))),
                firstValueFrom(this.http.get<TranslationDictionary>(this.assetUrl(`/assets/i18n/addon.${lang}.json`))),
            ]);
            return [basic, addon];
        } catch {
            // In produzione non dovrebbe accadere: scripts/test/i18n-check.sh verifica
            // a CI time che basic.{lang}.json e addon.{lang}.json esistano per ogni lingua
            // configurata in global-settings.json. Se arriva qui, l'app ricade sul defaultLang.
            console.warn(`[TranslateService] Impossibile caricare i cataloghi per "${lang}". Eseguire scripts/test/i18n-check.sh per diagnosticare.`);
            return undefined;
        }
    }

    /** Costruisce URL assoluti in SSR senza build su disco (`ng serve`), relativi nel browser. */
    private assetUrl(path: string): string {
        return this.request ? new URL(path, this.request.url).toString() : path;
    }

    private isSupportedLanguage(lang: string | null | undefined): lang is string {
        return typeof lang === 'string' && this.availableLangs().includes(lang);
    }

    private resolveLanguage(lang: string | null | undefined): string {
        const normalized = TranslateService.normalizeBcp47(lang);
        return normalized && this.isSupportedLanguage(normalized)
            ? normalized
            : this.localeConfig.defaultLang;
    }

    private updateDocumentLanguage(lang: string): void {
        const root = this.document.documentElement; // <html> — sia in SSR (DOM del renderer) sia nel browser.
        if (!root) return;
        root.setAttribute('lang', lang); // annuncio agli screen reader/motori di ricerca della lingua della pagina.
        // dir: senza, una lingua RTL avrebbe il TESTO letto giusto ma il LAYOUT (allineamento, ordine
        // flex/grid, scroll) ancora da sinistra a destra — pagina rotta, non solo "meno elegante".
        root.setAttribute('dir', RTL_LANGUAGES.has(lang) ? 'rtl' : 'ltr');
    }
}
