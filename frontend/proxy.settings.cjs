// Lettura di global-settings(.local).json per il proxy del dev server Angular (proxy.conf.cjs): chiave API e prefisso
// delle API, dalla stessa sorgente del backend e del Node SSR, così non restano scritti a mano e disallineati.
const { readFileSync, existsSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { API_PREFIX_PATTERN } = require('./src/app/core/engine/server/proxy-shared.cjs');

// Il primo file esistente lungo la catena di candidati, già letto; null se non ce n'è nessuno. Catena: GLOBAL_SETTINGS_PATH
// (Docker, solo per il file base), cwd e cartella del proxy (dev locale: cwd/__dirname = frontend/, il file è in ../).
// Un file presente ma non valido ferma l'avvio, come nel Node SSR: saltarlo cambierebbe la configurazione senza dirlo.
function readSettings(filename, withEnvPath) {
    const candidates = [
        withEnvPath ? process.env.GLOBAL_SETTINGS_PATH : null,
        resolve(process.cwd(), filename),
        join(__dirname, filename),
        join(__dirname, '..', filename),
    ].filter(Boolean);
    for (const p of candidates) {
        if (!existsSync(p)) continue;
        try {
            // Senza BOM: un editor Windows lo aggiunge, e JSON.parse lo rifiuta.
            return { path: p, data: JSON.parse(readFileSync(p, 'utf-8').replace(/^﻿/, '')) };
        } catch (err) {
            throw new Error(`[proxy] ${p}: file non leggibile o JSON non valido (${err.message}).`);
        }
    }
    return null;
}

// Security.ApiConfig.Keys[0]: il .local (segreti, dev) ha la precedenza su global-settings.json. In Docker il .local non
// esiste (i segreti sono già fusi nel global-settings.json montato): la catena lo salta da sola. Nessuna chiave: il proxy
// non parte, il backend risponderebbe 401 a ogni chiamata.
function readApiKey() {
    const keyOf = (settings) => settings?.data?.Security?.ApiConfig?.Keys?.[0] || null;
    const key = keyOf(readSettings('global-settings.local.json', false)) ?? keyOf(readSettings('global-settings.json', true));
    if (!key) {
        throw new Error('[proxy] Security.ApiConfig.Keys[0] mancante in global-settings.local.json e in global-settings.json: ' +
            'il backend rifiuterebbe ogni chiamata. Lancia `npm run generate:statics` (crea il .local con le chiavi) o `node setup.mjs`.');
    }
    return key;
}

// Api.Prefix del solo global-settings.json, come il build (generate-statics) e il backend.
function readApiPrefix() {
    const settings = readSettings('global-settings.json', true);
    const prefix = settings?.data?.Api?.Prefix ?? '/api';
    // Il build si ferma già su un prefisso non valido: qui solo per non avviare un proxy che non combacia.
    if (!API_PREFIX_PATTERN.test(prefix)) throw new Error(`Api.Prefix ${JSON.stringify(prefix)} non valido in ${settings.path}`);
    return prefix;
}

module.exports = { readApiKey, readApiPrefix };
