// Lettura condivisa della x-api-key per i proxy del dev server Angular
// (proxy.local.conf.cjs e proxy.docker.conf.cjs): un solo posto implementa
// la catena di candidati, identica a quella di server-env.ts.
const { readFileSync, existsSync } = require('node:fs');
const { join, resolve } = require('node:path');

// Security.ApiConfig.Keys[0] del primo file esistente lungo la catena di candidati del file dato.
// Catena: GLOBAL_SETTINGS_PATH (Docker, solo per il file base), cwd e cartella
// del proxy (dev locale: cwd/__dirname = frontend/, il file è in ../).
// Un file presente ma non valido ferma l'avvio, come nel Node SSR: saltarlo cambierebbe la chiave senza dirlo.
function apiKeyFrom(filename, withEnvPath) {
    const candidates = [
        withEnvPath ? process.env.GLOBAL_SETTINGS_PATH : null,
        resolve(process.cwd(), filename),
        join(__dirname, filename),
        join(__dirname, '..', filename),
    ].filter(Boolean);

    for (const p of candidates) {
        if (!existsSync(p)) continue;
        let settings;
        try {
            settings = JSON.parse(readFileSync(p, 'utf-8').replace(/^﻿/, ''));
        } catch (err) {
            throw new Error(`[proxy] ${p}: file non leggibile o JSON non valido (${err.message}).`);
        }
        return settings?.Security?.ApiConfig?.Keys?.[0] || null;
    }
    return null;
}

// .local.json (segreti, dev) ha la precedenza su global-settings.json. In Docker il .local non esiste
// (i segreti sono già fusi nel global-settings.json montato): la catena lo salta da sola.
// Nessuna chiave: il proxy non parte, il backend risponderebbe 401 a ogni chiamata.
function readApiKey() {
    const key = apiKeyFrom('global-settings.local.json', false) ?? apiKeyFrom('global-settings.json', true);
    if (!key) {
        throw new Error('[proxy] Security.ApiConfig.Keys[0] mancante in global-settings.local.json e in global-settings.json: ' +
            'il backend rifiuterebbe ogni chiamata. Lancia `npm run generate:statics` (crea il .local con le chiavi) o `node setup.mjs`.');
    }
    return key;
}

module.exports = { readApiKey };
