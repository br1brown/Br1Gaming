import { buildPhysicalCookieKey } from '../services/cookie-consent.service';
import { ConsentCategory, type ConsentEntry, type EngineConsentKey, type StorageMedium, type TransferSafeguard } from '../services/cookie/cookie-type';
import type { ConsentKey } from '../../services/consent-registry';
import { joinList } from '../utils/list-format';

type Translate = (key: string, ...args: unknown[]) => string;

/** Una voce dell'elenco cookie della Cookie Policy, già tradotta. */
export interface CookieInventoryItem {
    name: string;
    category: ConsentCategory;
    description: string;
    medium: StorageMedium;
    mediumLabel: string;
    provider: string;
    /** Il fornitore è una terza parte dichiarata (`provider`), non il sito stesso. */
    thirdParty: boolean;
    /** Solo per le terze parti che lo dichiarano: il nome del fornitore diventa un link. */
    providerUrl?: string;
    /** Paese dei server del fornitore terzo e, fuori dallo SEE, la base del trasferimento: l'intro della Cookie Policy dice dove vanno i dati. */
    providerCountry?: string;
    transferSafeguard?: TransferSafeguard;
    /** Mesi di conservazione presso il fornitore, o `'non-indicata'` (`providerRetentionMonths`). */
    providerRetentionMonths?: number | 'non-indicata';
    duration: string;
}

/** Le voci di una categoria, per il gruppo collassabile della Cookie Policy. */
export interface CookieInventoryGroup {
    category: ConsentCategory;
    name: string;
    description: string;
    countLabel: string;
    cookies: CookieInventoryItem[];
}

/** Nome e descrizione (chiavi i18n) di ogni categoria di consenso. */
const CATEGORIE: Readonly<Record<ConsentCategory, { label: string; description: string }>> = {
    [ConsentCategory.Technical]: { label: 'tecniciCategoriaCookie', description: 'tecniciDescrizioneCategoriaCookie' },
    [ConsentCategory.TechnicalOptional]: { label: 'tecniciNonObbligatoriCategoriaCookie', description: 'tecniciNonObbligatoriDescrizioneCategoriaCookie' },
    [ConsentCategory.Analytics]: { label: 'analyticsCategoriaCookie', description: 'analyticsDescrizioneCategoriaCookie' },
    [ConsentCategory.Profiling]: { label: 'profilazioneCategoriaCookie', description: 'profilazioneDescrizioneCategoriaCookie' },
};

/** Ordine dei gruppi: i tecnici subito seguiti dai tecnici non obbligatori, poi statistiche e profilazione (non quello dell'enum). */
const ORDINE: readonly ConsentCategory[] = [ConsentCategory.Technical, ConsentCategory.TechnicalOptional, ConsentCategory.Analytics, ConsentCategory.Profiling];

/** Etichetta del mezzo; un cookie non ha bisogno di una voce qui (è il ripiego). */
const MEZZO: Readonly<Partial<Record<StorageMedium, string>>> = {
    local: 'mezzoLocalStorageListaCookie', session: 'mezzoSessionStorageListaCookie', serviceWorker: 'mezzoServiceWorkerListaCookie',
};

/** Nome tradotto della categoria di consenso. */
export function cookieCategoryLabel(category: ConsentCategory, t: Translate): string {
    const keys = CATEGORIE[category];
    return keys ? t(keys.label) : '';
}

/** Durata dichiarata: «Sessione» per il session storage; per local storage e cookie `durationKey`, di serie «Persistente» o «1 anno». */
function durata(config: ConsentEntry, medium: StorageMedium, t: Translate): string {
    if (medium === 'session') return t('durataSessioneListaCookie');
    return t(config.durationKey ?? (medium === 'local' ? 'durataPersistenteListaCookie' : 'durataAnnoListaCookie'));
}

/** Elenco della Cookie Policy, una voce per chiave: il mezzo (cookie, local, session) lo decide `config.storage`, e il nome è quello fisico
 *  (con il prefisso del sito per i cookie, tale e quale per lo storage). Raggruppato per categoria presente, con il conteggio. `all` = voci
 *  attive dell'Engine più `CONSENT_MAP`, senza le voci di solo collegamento (`storage: 'none'`). */
export function buildCookieInventory(all: Readonly<Record<string, ConsentEntry>>, t: Translate): CookieInventoryGroup[] {
    // Una voce `storage: 'none'` non scrive sul dispositivo: è un servizio di terze parti della Privacy, non una riga dell'elenco.
    const list: CookieInventoryItem[] = Object.entries(all).filter(([, config]) => config.storage !== 'none').map(([rawKey, config]) => {
        const medium = config.storage ?? 'cookie';
        return {
            name: medium === 'cookie' ? buildPhysicalCookieKey(rawKey as ConsentKey | EngineConsentKey, config) ?? rawKey : rawKey,
            category: config.category,
            description: config.descriptionKey ? t(config.descriptionKey) : '',
            medium,
            mediumLabel: t(MEZZO[medium] ?? 'mezzoCookieListaCookie'),
            // Senza fornitore dichiarato è il sito stesso: «Prima parte».
            provider: config.provider ?? t('primaParteListaCookie'),
            thirdParty: config.provider != null,
            providerUrl: config.provider ? config.providerUrl : undefined,
            ...(config.provider && config.providerCountry ? { providerCountry: config.providerCountry, transferSafeguard: config.transferSafeguard } : {}),
            ...(config.provider && config.providerRetentionMonths ? { providerRetentionMonths: config.providerRetentionMonths } : {}),
            duration: durata(config, medium, t),
        };
    });
    return ORDINE
        .map(category => {
            const cookies = list.filter(c => c.category === category);
            return {
                category,
                name: cookieCategoryLabel(category, t),
                description: t(CATEGORIE[category].description),
                countLabel: `${cookies.length} ${t(cookies.length === 1 ? 'voceListaCookie' : 'vociListaCookie')}`,
                cookies,
            };
        })
        .filter(g => g.cookies.length > 0);
}

/** Riepilogo "in sintesi" della Cookie Policy: quante voci, in quali categorie, e se serve il consenso (tutte le categorie salvo
 *  Technical lo richiedono). Stessi fatti che l'elenco mostra per esteso, nessuna informazione in più; `null` senza voci. */
export function cookieInventorySummary(groups: readonly CookieInventoryGroup[], t: Translate, lang: string): string | null {
    if (groups.length === 0) return null;
    const totale = groups.reduce((n, g) => n + g.cookies.length, 0);
    const soloTecnici = groups.every(g => g.category === ConsentCategory.Technical);
    return [
        t('cookieSintesi', totale, joinList(lang, groups.map(g => g.name))),
        t(soloTecnici ? 'cookieSintesiSoloTecnici' : 'cookieSintesiConsenso'),
    ].join(' ');
}
