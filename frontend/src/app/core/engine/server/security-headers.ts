import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { serverEnv } from './server-env';
import { extendCsp } from './csp';
import { extendPermissionsPolicy } from './permissions-policy';

/** Header di sicurezza di fallback se security-headers.json non è presente. */
export const FALLBACK_SECURITY_HEADERS: Record<string, string> = {
    'X-Frame-Options': 'SAMEORIGIN',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
    'Content-Security-Policy':
        "default-src 'self'; script-src 'self' {NONCE_PLACEHOLDER}; style-src 'self'; style-src-elem 'self' {NONCE_PLACEHOLDER}; style-src-attr 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
};

/** Hash atteso di security-headers.json per la verifica di integrità del template. */
const EXPECTED_TEMPLATE_SHA256 = '20408ada77067048ad5954412bf1d89de2915f45a78f86c3f6436a8201ed843c';

if (serverEnv.security.templateHash !== null && serverEnv.security.templateHash !== EXPECTED_TEMPLATE_SHA256) {
    throw new Error(
        '[security-headers] security-headers.json risulta modificato rispetto al file del template ' +
        `(atteso sha256 ${EXPECTED_TEMPLATE_SHA256}, trovato ${serverEnv.security.templateHash}). ` +
        'Questo file è condiviso tra progetti e si aggiorna SOLO dal merge del template: non va editato ' +
        'a mano. Per estendere la Content-Security-Policy (nuovi domini in script-src/img-src/connect-src/' +
        'frame-src/...) o la Permissions-Policy (es. geolocation per una pagina che usa il GPS) crea o ' +
        'modifica security-headers.override.json nella root del progetto.'
    );
}

const configuredHeaders = Object.keys(serverEnv.security.headers).length > 0
    ? serverEnv.security.headers
    : FALLBACK_SECURITY_HEADERS;

/** CSP completa con placeholder del nonce, estesa con security-headers.override.json (se
 *  presente) e usata dal catch-all SSR per-request. */
export const defaultCsp = extendCsp(
    configuredHeaders['Content-Security-Policy'] ?? FALLBACK_SECURITY_HEADERS['Content-Security-Policy'],
    serverEnv.security.cspOverride
);

/** CSP per le risposte non SSR (statici, /cdn-cgi/*, font, sitemap, index.csr.html chiesto come file):
 *  nessuna porta script inline (l'index.csr.html carica solo script esterni), quindi il placeholder
 *  sparisce dalle direttive degli script, e un SVG servito come asset non esegue script inline. Le
 *  `style-src*` tengono 'unsafe-inline' per gli stili che Angular crea all'avvio da index.csr.html. */
const staticCsp = defaultCsp.split(';')
    .map(part => part.trim().startsWith('style-src')
        ? part.replace('{NONCE_PLACEHOLDER}', "'unsafe-inline'")
        : part.replace(/\s*\{NONCE_PLACEHOLDER\}/, ''))
    .join(';');

/** Permissions-Policy completa, estesa con security-headers.override.json (se presente) e usata
 *  su tutte le risposte non-API. */
const defaultPermissionsPolicy = extendPermissionsPolicy(
    configuredHeaders['Permissions-Policy'] ?? FALLBACK_SECURITY_HEADERS['Permissions-Policy'],
    serverEnv.security.permissionsPolicyOverride
);

/** Hash sha256 dello script event-dispatch di Angular per abilitarlo in CSP con nonce (SSR). */
function computeEventDispatchScriptHash(): string | null {
    try {
        const path = createRequire(import.meta.url).resolve('@angular/core/event-dispatch-contract.min.js');
        const hash = createHash('sha256').update(readFileSync(path)).digest('base64');
        return `'sha256-${hash}'`;
    } catch (err) {
        console.warn('[security-headers] Hash event-dispatch non calcolabile: con CSP nonce in prod '
            + "l'event replay potrebbe restare bloccato. Dettaglio:", err);
        return null;
    }
}

/** Token extra per lo script-src della variante nonce (stringa con spazio iniziale, o '' se non calcolabile). */
export const eventReplayScriptSrc = ((): string => {
    const hash = computeEventDispatchScriptHash();
    return hash ? ` ${hash}` : '';
})();

/** Header di sicurezza standard applicati a tutte le risposte non-API (HSTS escluso: vedi `strictTransportSecurity`). */
export const htmlSecurityHeaders: [string, string][] = [
    ...Object.entries(configuredHeaders)
        .filter(([name]) => !['content-security-policy', 'permissions-policy', 'strict-transport-security'].includes(name.toLowerCase())),
    ['Permissions-Policy', defaultPermissionsPolicy],
    ['Content-Security-Policy', staticCsp],
];

/** Valore di Strict-Transport-Security dal file del template (null se assente): server.ts lo emette solo
 *  su HTTPS e mai per un host locale, come il backend (RFC 6797 §7.2: mai su una risposta HTTP). */
export const strictTransportSecurity: string | null =
    Object.entries(configuredHeaders).find(([name]) => name.toLowerCase() === 'strict-transport-security')?.[1] ?? null;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Se una risposta può portare HSTS: richiesta HTTPS (protocollo già risolto da `trust proxy`) verso un host non locale. */
export function shouldSendHsts(protocol: string, hostname: string): boolean {
    return strictTransportSecurity !== null && protocol === 'https' && !LOOPBACK_HOSTS.has(hostname.toLowerCase());
}
