import type { RequestHandler } from 'express';
import { tryParseUrl } from '../../utils/url-parse';
import { HEALTH_PATH, InternalPaths } from '../../asset-config';
import { serverEnv } from '../server-env';
import { createWarnOnce } from '../bounded-memo';
import { sendProblem } from '../problem';

/** Controllo dell'host e redirect verso l'host canonico: prima di proxy e SSR, così una richiesta con un Host non
 *  ammesso non arriva a nessuno dei due, e la variante di un URL (alias, slash finale) non viene proprio servita. */

/** Percorsi esenti dal controllo dell'host: `/health` (monitoraggio e preflight del deploy) e la
 *  revalidazione della sitemap, che il backend chiama sulla rete interna (`http://frontend:3000`) ed è
 *  già protetta dalla `x-api-key`. */
const HOST_CHECK_EXEMPT = new Set<string>([HEALTH_PATH, InternalPaths.revalidateSitemap]);

/** Una riga per host, non per richiesta: chi scandisce gli IP manda lo stesso Host di continuo. */
const warnHostOnce = createWarnOnce();

/** Rifiuta (421) le richieste pubbliche con un host non autorizzato. */
export function allowedHostCheck(): RequestHandler {
    const allowed = serverEnv.server.allowedHosts.map(host => host.toLowerCase());
    return (request, response, next) => {
        if (HOST_CHECK_EXEMPT.has(request.path)) {
            next();
            return;
        }
        const requestHost = (request.hostname ?? '').trim().toLowerCase();
        if (allowed.includes(requestHost)) {
            next();
            return;
        }
        warnHostOnce(requestHost, `[frontend] Host "${requestHost}" rifiutato (421): non è fra gli host ammessi [${serverEnv.server.allowedHosts.join(', ')}]. Se è il dominio del sito, impostalo in frontend.hostname.`);
        sendProblem(response, 421, 'Host non autorizzato.');
    };
}

/** Normalizzazione SEO: 301 su host alias→canonico (es. www durante una migrazione DNS) e su slash finale.
 *  `<link rel="canonical">` da solo non impedisce l'indicizzazione della variante: qui non viene proprio servita.
 *  `/health` escluso (probe di infrastruttura si aspettano 200 diretto). L'host canonico viene da FRONTEND_BASE_URL, letto
 *  una volta: senza (dev locale) o malformato, nessun redirect d'host. Lo schema è quello pubblico del sito, anche quando
 *  il TLS termina su un proxy che Express non vede. */
export function canonicalRedirect(): RequestHandler {
    const canonical = tryParseUrl(serverEnv.site.baseUrl);
    /** `hostname` (senza porta) per il confronto con `request.hostname`, `host` (con porta) per costruire l'URL. */
    const canonicalHostname = canonical?.hostname.toLowerCase() || null;
    const canonicalHost = canonical?.host.toLowerCase() || null;
    const canonicalProtocol = canonical?.protocol === 'https:' ? 'https' : canonical?.protocol === 'http:' ? 'http' : null;

    return (request, response, next) => {
        if (request.path === HEALTH_PATH || (request.method !== 'GET' && request.method !== 'HEAD')) {
            next();
            return;
        }

        const requestHost = (request.hostname ?? '').trim().toLowerCase();
        const hostMismatch = canonicalHostname != null && requestHost !== '' && requestHost !== canonicalHostname;
        const hasTrailingSlash = request.path.length > 1 && request.path.endsWith('/');

        if (!hostMismatch && !hasTrailingSlash) {
            next();
            return;
        }

        // Open redirect: con un trust proxy permissivo l'Host grezzo può divergere da request.hostname
        // (validato da allowedHosts). Si riflette l'Host solo se il suo hostname coincide con quello validato.
        const rawHost = (request.get('host') ?? '').toLowerCase();
        const reflectsValidatedHost = (() => {
            if (!rawHost) return false;
            // `request.hostname` in Express si ferma al primo `:`: un Host come
            // `localhost:80@attacker.example` sembrerebbe quindi autorizzato, ma la URL reale
            // punta a `attacker.example`. Riflettiamo solo un'autorità che il parser URL conferma.
            const parsed = tryParseUrl(`${request.protocol}://${rawHost}`);
            return !!parsed
                && parsed.hostname.toLowerCase() === requestHost
                && !parsed.username && !parsed.password
                && parsed.pathname === '/' && !parsed.search && !parsed.hash;
        })();
        const redirectProtocol = canonicalProtocol ?? (request.protocol === 'https' ? 'https' : 'http');
        const targetHost = hostMismatch
            ? canonicalHost
            : (canonicalHost ?? (reflectsValidatedHost ? rawHost : request.hostname));
        const targetPath = hasTrailingSlash ? request.path.replace(/\/+$/, '') || '/' : request.path;
        const queryIndex = request.url.indexOf('?');
        const queryString = queryIndex !== -1 ? request.url.slice(queryIndex) : '';
        response.redirect(301, `${redirectProtocol}://${targetHost}${targetPath}${queryString}`);
    };
}
