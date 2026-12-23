import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { LOCAL_HOSTS, serverEnv } from './server-env';
import { extendCsp } from './csp';
import { extendPermissionsPolicy } from './permissions-policy';

/** Hash atteso di security-headers.json per la verifica di integrità del template. */
const EXPECTED_TEMPLATE_SHA256 = '8f8ab711c9f1eb362b3daf014a64054650aaded970ad12b0c679c0977e4c1e7d';

if (serverEnv.security.templateHash !== null && serverEnv.security.templateHash !== EXPECTED_TEMPLATE_SHA256) {
    throw new Error(
        '[security-headers] security-headers.json risulta modificato rispetto al file del template ' +
        `(atteso sha256 ${EXPECTED_TEMPLATE_SHA256}, trovato ${serverEnv.security.templateHash}). ` +
        'Questo file è condiviso tra progetti e si aggiorna SOLO dal merge del template: non va editato ' +
        'a mano. Un host di terzi nella Content-Security-Policy si dichiara in CONSENT_MAP ' +
        '(frontend/src/app/core/services/consent-registry.ts, campo csp della voce); le altre estensioni alla CSP e la ' +
        'Permissions-Policy (es. geolocation per una pagina che usa il GPS) in frontend/security-headers.override.json, composte dal build. Lì sta anche openerPolicy, per la Cross-Origin-Opener-Policy.'
    );
}

/** Gli header del template, senza badare alle maiuscole del nome (come HTTP). Il file assente lascia l'elenco vuoto:
 *  l'avvio lo ferma `assertSecurityHeadersLoaded` (server-env.ts), non l'import, che avviene anche nel build. */
const configuredHeaders = Object.entries(serverEnv.security.headers);

function header(name: string): string | null {
    const lower = name.toLowerCase();
    return configuredHeaders.find(([key]) => key.toLowerCase() === lower)?.[1] ?? null;
}

const NONCE_PLACEHOLDER = '{NONCE_PLACEHOLDER}';

/** La CSP del template estesa con le aggiunte composte al build (security-headers.override.json e gli host di terzi di CONSENT_MAP,
 *  `environment.securityExtensions`), spezzata una volta in direttive: `cspFor` vi mette
 *  per ogni risposta la sorgente al posto del segnaposto del nonce. Le `style-src*` prendono la variante degli stili,
 *  le altre (script-src e le direttive che l'override crea ereditandone le sorgenti, es. script-src-elem) quella degli
 *  script. */
const cspDirectives = extendCsp(header('Content-Security-Policy') ?? '', serverEnv.security.cspExtensions)
    .split(';')
    .map(part => ({ text: part, styles: part.trim().startsWith('style-src') }));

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
const eventReplayScriptSrc = ((): string => {
    const hash = computeEventDispatchScriptHash();
    return hash ? ` ${hash}` : '';
})();

/** La CSP di una risposta. Con `nonce` (render SSR in produzione) lo stesso nonce copre script e stili: riuso
 *  legittimo, un nonce vale per l'intera risposta, non per singola direttiva. Con `null` gli stili tengono
 *  'unsafe-inline' (quelli che Angular crea all'avvio da index.csr.html, o in sviluppo) e gli script nessuna porta
 *  inline: `scriptsInline` la apre solo per il render in sviluppo, mai per statici e `/cdn-cgi/*` (un SVG servito come
 *  asset non esegue script inline). */
export function cspFor(nonce: string | null, scriptsInline = false): string {
    const styleSrc = nonce ? `'nonce-${nonce}'` : "'unsafe-inline'";
    const scriptSrc = nonce ? `'nonce-${nonce}'${eventReplayScriptSrc}` : scriptsInline ? "'unsafe-inline'" : null;
    return cspDirectives
        .map(({ text, styles }) => {
            const source = styles ? styleSrc : scriptSrc;
            return source ? text.replace(NONCE_PLACEHOLDER, source) : text.replace(/\s*\{NONCE_PLACEHOLDER\}/, '');
        })
        .join(';');
}

/** Permissions-Policy completa, estesa con le aggiunte composte al build da security-headers.override.json, usata
 *  su tutte le risposte non-API. */
const defaultPermissionsPolicy = extendPermissionsPolicy(
    header('Permissions-Policy') ?? '',
    serverEnv.security.permissionsPolicyExtensions
);

/** L'unico header che il progetto può sostituire (`openerPolicy` dell'override, controllato al build): tutti gli altri si estendono o
 *  restano quelli del template. */
const openerPolicy = serverEnv.security.openerPolicy ?? header('Cross-Origin-Opener-Policy');

/** Header di sicurezza standard applicati a tutte le risposte non-API (HSTS escluso: vedi `hstsFor`). La CSP è
 *  quella senza nonce: il render SSR la sostituisce con `cspFor`. */
export const htmlSecurityHeaders: [string, string][] = [
    ...configuredHeaders
        .filter(([name]) => !['content-security-policy', 'permissions-policy', 'strict-transport-security', 'cross-origin-opener-policy'].includes(name.toLowerCase())),
    ...(openerPolicy ? [['Cross-Origin-Opener-Policy', openerPolicy] as [string, string]] : []),
    ...(defaultPermissionsPolicy ? [['Permissions-Policy', defaultPermissionsPolicy] as [string, string]] : []),
    ...(cspDirectives.some(d => d.text.trim()) ? [['Content-Security-Policy', cspFor(null)] as [string, string]] : []),
];

/** Valore di Strict-Transport-Security dal file del template (null se assente): si emette solo su HTTPS e mai per un
 *  host locale, come il backend (RFC 6797 §7.2: mai su una risposta HTTP). */
const strictTransportSecurity: string | null = header('Strict-Transport-Security');

const LOCAL_HOST_SET = new Set(LOCAL_HOSTS);

/** Il valore di Strict-Transport-Security per una risposta, o `null` se non va mandato: manca nel file, la richiesta non
 *  è HTTPS (protocollo già risolto da `trust proxy`) o l'host è locale. */
export function hstsFor(protocol: string, hostname: string): string | null {
    return protocol === 'https' && !LOCAL_HOST_SET.has(hostname.toLowerCase()) ? strictTransportSecurity : null;
}
