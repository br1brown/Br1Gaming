// Proxy del dev server Angular: backend su localhost:5000 di default, altrove con BACKEND_ORIGIN, la stessa variabile del
// Node SSR (`npm run start:docker` la imposta a http://backend:8080, il container del backend; una porta diversa serve a
// chi tiene più progetti accesi insieme). Chiave API e prefisso da global-settings(.local).json: proxy.settings.cjs.
const { gatewayError } = require('./src/app/core/engine/server/proxy-shared.cjs');
const { readApiKey, readApiPrefix } = require('./proxy.settings.cjs');
const prefix = readApiPrefix();

// Backend spento o in timeout → 502/504 come il proxy SSR di produzione, non il 500 di Vite: in sviluppo si vede la
// pagina d'errore che vede l'utente.
function gatewayErrors(proxy) {
    proxy.on('error', (err, _req, res) => {
        if (typeof res.writeHead !== 'function' || res.headersSent || res.writableEnded) return; // socket (WS) o risposta già partita
        const { status, body } = gatewayError(err.code);
        res.writeHead(status, { 'Content-Type': 'application/problem+json' });
        res.end(JSON.stringify(body));
    });
}

module.exports = {
    [prefix]: {
        target: process.env.BACKEND_ORIGIN || 'http://localhost:5000',
        secure: false,
        changeOrigin: true,
        pathRewrite: { [`^${prefix}`]: '' },
        headers: { 'x-api-key': readApiKey() },
        configure: gatewayErrors,
    },
};
