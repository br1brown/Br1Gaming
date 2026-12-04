// Prefisso delle API per i proxy del dev server Angular (proxy.local.conf.cjs e proxy.docker.conf.cjs):
// `Api.Prefix` del solo global-settings.json, come il build (generate-statics) e il backend.
const { readFileSync, existsSync } = require('node:fs');
const { join, resolve } = require('node:path');

// Stessa regola di scripts/config/api-prefix.ts e dello schema.
const PATTERN = /^\/[a-z0-9]+(-[a-z0-9]+)*$/;

function readApiPrefix() {
    const candidates = [
        process.env.GLOBAL_SETTINGS_PATH,
        resolve(process.cwd(), 'global-settings.json'),
        join(__dirname, 'global-settings.json'),
        join(__dirname, '..', 'global-settings.json'),
    ].filter(Boolean);
    for (const p of candidates) {
        if (!existsSync(p)) continue;
        const prefix = JSON.parse(readFileSync(p, 'utf-8'))?.Api?.Prefix ?? '/api';
        // Il build si ferma già su un prefisso non valido: qui solo per non avviare un proxy che non combacia.
        if (!PATTERN.test(prefix)) throw new Error(`Api.Prefix ${JSON.stringify(prefix)} non valido in ${p}`);
        return prefix;
    }
    return '/api';
}

module.exports = { readApiPrefix };
