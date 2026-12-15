/** Se un indirizzo scritto da altri (un contenuto, il backend, un utente) si può mettere in un `href` o in un `src` senza eseguire codice.
 *  Senza Angular e senza `marked`: lo usano le pipe Markdown e chiunque metta un link ricevuto in una pagina. */

/** I riferimenti a carattere che possono comporre uno schema: tutte le lettere si scrivono solo in forma numerica, i segni anche per nome. */
const NAMED_REFS: Readonly<Record<string, string>> = {
    Tab: '\t', NewLine: '\n', colon: ':', sol: '/', bsol: '\\', period: '.', plus: '+', hyphen: '-', dash: '-', num: '#', quest: '?', amp: '&', percnt: '%',
};

/** Il testo dopo la decodifica dei riferimenti a carattere che il browser fa leggendo un attributo: `&#106;`, `&#x6A;` (anche senza `;`), `&colon;`.
 *  Serve quando l'indirizzo finisce scritto in un `href` dentro un HTML (come fa `marked`): `"&#106;avascript:"` lì è `javascript:`.
 *  Su un indirizzo assegnato come proprietà rifiuta qualcosa in più del necessario, mai qualcosa in meno. */
function decodeCharRefs(value: string): string {
    return value
        .replace(/&#x([0-9a-f]+);?/gi, (m, hex: string) => codePoint(parseInt(hex, 16), m))
        .replace(/&#(\d+);?/g, (m, dec: string) => codePoint(parseInt(dec, 10), m))
        .replace(/&([A-Za-z]+);/g, (m, name: string) => NAMED_REFS[name] ?? m);
}
function codePoint(n: number, original: string): string {
    return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : original;
}

/** L'indirizzo come lo legge il browser prima di cercarne lo schema (WHATWG URL): riferimenti a carattere decodificati, via spazi e
 *  caratteri di controllo ai bordi, via tabulazioni e a capo ovunque, `\` come `/`. Senza questo passo `"java\tscript:…"` o
 *  `"\x01javascript:…"` sembrerebbero senza schema, mentre il browser li esegue come `javascript:`. */
function asBrowserReads(url: string): string {
    return decodeCharRefs(url).replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '').replace(/[\t\n\r]/g, '').replace(/\\/g, '/');
}

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** Schema ammesso, oppure indirizzo relativo o àncora; mai un indirizzo senza schema che inizia con `//` (punterebbe a un altro host). */
function isSafe(url: string, schemes: readonly string[]): boolean {
    if (typeof url !== 'string') return false;
    const u = asBrowserReads(url);
    const scheme = SCHEME.exec(u);
    if (scheme) return schemes.includes(scheme[1].toLowerCase());
    return !u.startsWith('//');
}

/** Un link sicuro: `http`, `https`, `mailto`, `tel`, o relativo/àncora. Tutto il resto (`javascript:`, `data:`, `vbscript:`, `//altro-host`) no. */
export function isSafeLinkUrl(url: string): boolean {
    return isSafe(url, ['http', 'https', 'mailto', 'tel']);
}

/** Come {@link isSafeLinkUrl}, per il `src` di un'immagine: anche `data:image/`, niente `mailto`/`tel`. */
export function isSafeImageUrl(url: string): boolean {
    if (typeof url === 'string' && /^data:image\//i.test(asBrowserReads(url))) return true;
    return isSafe(url, ['http', 'https']);
}

/** Lunghezza massima di un indirizzo interno ricevuto da fuori: codificato in base64url sono circa 5,4 kB, sotto gli 8 kB della riga
 *  di richiesta di nginx. */
const MAX_INTERNAL_PATH = 4000;

/** Un percorso di questo sito ricevuto da fuori (un query param, un ritorno dopo il login) su cui si può navigare: una sola `/`
 *  iniziale, niente spazi né `\` (`/\altro-host` il browser lo legge come `//altro-host`), al più 4000 caratteri. Tutto il resto, un
 *  URL esterno compreso, no. */
export function isInternalPath(raw: string | null | undefined): raw is string {
    return typeof raw === 'string' && raw.length > 0 && raw.length <= MAX_INTERNAL_PATH
        && raw.startsWith('/') && !raw.startsWith('//') && !/[\s\\]/.test(raw);
}
