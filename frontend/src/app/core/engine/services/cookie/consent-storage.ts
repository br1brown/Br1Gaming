/** Il ponte verso cookie e Web Storage di `CookieConsentService`: nomi fisici, serializzazione, attributi di sicurezza,
 *  scrittura e cancellazione. Niente consenso qui: il gate (categoria accettata, voce censita) lo decide il servizio, che è
 *  l'unico a chiamare queste funzioni. Ogni accesso allo storage è best-effort: un browser che lo nega (modalità privata,
 *  quota piena) non fa fallire il chiamante. */
import { isDevMode } from '@angular/core';
import { CONSENT_MAP, type ConsentKey } from '../../../services/consent-registry';
import { ConsentCategory, ENGINE_CONSENT_MAP, ESSENTIAL_ENGINE_STORAGE_KEYS, type ConsentEntry, type CookieValueType, type EngineConsentKey } from './cookie-type';

/** Tutte le voci censite, del motore e del progetto, attive o no in questa configurazione. */
export const ALL_STORAGE_ENTRIES: Readonly<Record<string, ConsentEntry | undefined>> = { ...ENGINE_CONSENT_MAP, ...CONSENT_MAP };

/** Max-Age di serie di un cookie scritto con `set`: un anno. */
export const DEFAULT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** Mezzi Web Storage. */
export type WebStorageMedium = 'local' | 'session';

/** Nome fisico con cui il cookie viene salvato: `{categoria}_{chiave}`, salvo i nomi decisi da altri (`provider`, `rawName`) e il
 *  Service Worker, che restano quelli veri. Null se `rawKey` non è censita. */
export function buildPhysicalCookieKey(rawKey: ConsentKey | EngineConsentKey, config?: ConsentEntry): string | null {
    const cfg = config ?? ALL_STORAGE_ENTRIES[rawKey];
    if (!cfg) {
        console.error(`[CookieConsentService] Cookie "${rawKey}" non censito.`);
        return null;
    }

    // Un nome che decide un altro (`_ga` di un provider, `__Host-session` del backend): prefissarlo darebbe in Cookie Policy un
    // cookie che non esiste e alla revoca cancellerebbe quello sbagliato.
    if (cfg.provider || cfg.rawName || cfg.storage === 'serviceWorker') return rawKey;

    // Solo alfanumerici, trattino e underscore: un altro carattere romperebbe il parser di `document.cookie`.
    const safeKey = rawKey.replace(/[^a-zA-Z0-9_-]/g, '');
    return `${ConsentCategory[cfg.category].toLowerCase()}_${safeKey}`;
}

/** Il valore del cookie `name` in un header `Cookie` (o in `document.cookie`), decodificato; null se manca o non si decodifica. */
export function readCookie(header: string, name: string): string | null {
    for (const part of header.split(';')) {
        const cookie = part.trim();
        if (cookie.startsWith(name + '=')) {
            try { return decodeURIComponent(cookie.substring(name.length + 1)); } catch { return null; }
        }
    }
    return null;
}

/** Serializza un valore secondo il `valueType`. `null` se non è serializzabile (JSON circolare, `undefined`): la scrittura si
 *  salta invece di propagare un'eccezione al chiamante. */
export function serializeStorageValue(value: unknown, type: CookieValueType = 'string'): string | null {
    try {
        if (type === 'boolean') return value ? '1' : '0';
        if (type === 'number') return String(value);
        if (type === 'json') return JSON.stringify(value) ?? null;
        return String(value);
    } catch (err) {
        if (isDevMode()) console.warn('[CookieConsentService] valore non serializzabile, scrittura saltata', err);
        return null;
    }
}

/** Deserializza una stringa nel tipo dichiarato (`valueType`); null se non è del tipo. */
export function deserializeStorageValue<T>(raw: string, type: CookieValueType = 'string'): T | null {
    if (type === 'boolean') return (raw === '1' || raw === 'true') as T;
    if (type === 'number') { const n = parseFloat(raw); return isNaN(n) ? null : (n as T); }
    if (type === 'json') { try { return JSON.parse(raw) as T; } catch { return null; } }
    return raw as T;
}

/** Attributi comuni: `Secure` se la pagina è su HTTPS, deciso a runtime dal protocollo (zero-config). */
function securityAttributes(doc: Document): string {
    return `; Path=/; SameSite=Lax${doc.location?.protocol === 'https:' ? '; Secure' : ''}`;
}

/** Scrive un cookie di prima parte. */
export function writeCookie(doc: Document, fullKey: string, value: string, maxAgeSeconds: number): void {
    doc.cookie = `${fullKey}=${encodeURIComponent(value)}; Max-Age=${maxAgeSeconds}${securityAttributes(doc)}`;
}

/** Fa scadere un cookie. `thirdParty`: anche con `Domain=` sul dominio corrente e sui suoi genitori, perché un SDK terzo scrive di
 *  solito con `Domain=.dominio.tld` e senza lo stesso Domain la cancellazione non lo tocca. Best-effort: il gate vero resta non
 *  caricare l'SDK prima del consenso. */
export function expireCookie(doc: Document, fullKey: string, thirdParty: boolean): void {
    const attributes = securityAttributes(doc);
    doc.cookie = `${fullKey}=; Max-Age=0${attributes}`;
    if (!thirdParty) return;
    const parts = (doc.location?.hostname ?? '').split('.');
    for (let i = 0; i < parts.length - 1; i++) {
        const domain = parts.slice(i).join('.');
        doc.cookie = `${fullKey}=; Max-Age=0; Domain=${domain}${attributes}`;
        doc.cookie = `${fullKey}=; Max-Age=0; Domain=.${domain}${attributes}`;
    }
}

function webStorage(medium: WebStorageMedium): Storage {
    return medium === 'session' ? sessionStorage : localStorage;
}

/** Legge dal Web Storage (chiave raw, non prefissata come i cookie). */
export function readWebStorage(rawKey: string, medium: WebStorageMedium): string | null {
    try { return webStorage(medium).getItem(rawKey); } catch { return null; }
}

/** Scrive nel Web Storage (chiave raw). */
export function writeWebStorage(rawKey: string, value: string, medium: WebStorageMedium): void {
    try { webStorage(medium).setItem(rawKey, value); } catch { }
}

/** Rimuove una voce dal Web Storage. Con `match: 'prefix'` l'intera famiglia di chiavi che iniziano per `rawKey` (telemetria di
 *  terza parte con suffisso dinamico), salvo le chiavi Technical del motore: un prefisso del progetto non può conoscerle, e
 *  cancellarle farebbe perdere l'ultima scelta di consenso, la sessione o le preferenze. */
export function removeWebStorage(rawKey: string, medium: WebStorageMedium, match: 'exact' | 'prefix' = 'exact'): void {
    try {
        const store = webStorage(medium);
        if (match === 'exact') {
            store.removeItem(rawKey);
            return;
        }
        // Snapshot delle chiavi: removeItem muta l'indice dello Storage durante il ciclo.
        for (const k of Object.keys(store)) {
            if (k.startsWith(rawKey) && !ESSENTIAL_ENGINE_STORAGE_KEYS.includes(k)) store.removeItem(k);
        }
    } catch { }
}

/** Segue i cambi di `rawKey` in `localStorage` fatti da un'altra scheda (evento `storage`). Restituisce la funzione che smette. */
export function watchLocalStorage(view: Window, rawKey: string, onChange: () => void): () => void {
    const listener = (e: StorageEvent): void => {
        // key null: `clear()` dell'intero storage in un'altra scheda.
        if (e.key === null || e.key === rawKey) onChange();
    };
    view.addEventListener('storage', listener);
    return () => view.removeEventListener('storage', listener);
}
