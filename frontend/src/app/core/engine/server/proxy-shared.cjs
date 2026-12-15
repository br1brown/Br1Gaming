// Regole comuni al proxy del dev server Angular (frontend/proxy.conf.cjs, CommonJS) e al server SSR (routes/api-proxy.ts,
// scripts/config/api-prefix.ts, che le importano: esbuild e tsx leggono il CommonJS). Scritte una volta: in sviluppo si
// vede lo stesso errore e vale lo stesso prefisso della produzione.
'use strict';
const { STATUS_CODES } = require('node:http');

// Api.Prefix valido: un segmento, minuscolo, lettere, cifre e trattini. Stessa regola dello schema e di `ApiPrefix.Pattern`
// nel backend.
const API_PREFIX_PATTERN = /^\/[a-z0-9]+(-[a-z0-9]+)*$/;

// Backend che non risponde, come ProblemDetails: ECONNRESET/ETIMEDOUT sono un timeout reale (504), il resto
// (ECONNREFUSED, ENOTFOUND, EHOSTUNREACH) un backend non raggiungibile (502).
function gatewayError(code) {
    const isTimeout = code === 'ECONNRESET' || code === 'ETIMEDOUT';
    const status = isTimeout ? 504 : 502;
    return {
        status,
        body: {
            status,
            title: STATUS_CODES[status],
            detail: isTimeout ? 'Il backend non ha risposto in tempo.' : 'Il backend non è raggiungibile.',
        },
    };
}

module.exports = { API_PREFIX_PATTERN, gatewayError };
