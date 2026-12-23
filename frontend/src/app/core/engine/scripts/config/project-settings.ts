import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { GlobalSettings } from '../../global-settings.types';
import { ENVIRONMENT_SECTIONS } from './config-fingerprint';
import { ensureLocalSettings } from './local-settings';
import { deepMergeSettings } from './settings-merge';
import { readSettingsFile } from './settings-file';

/** Chiavi sconosciute e segreti nel file base: il controllo è quello del deploy (`br1-config.mjs check-settings`), lanciato qui perché
 *  chi sviluppa lo veda subito. Nel container gli script non ci sono, e il deploy l'ha già fatto. */
function checkSettings(repoRoot: string): void {
    const script = join(repoRoot, 'scripts/lib/br1-config.mjs');
    if (!existsSync(script) || !existsSync(join(repoRoot, 'global-settings.json'))) return;
    const { status, stderr } = spawnSync(process.execPath, [script, 'check-settings'], { cwd: repoRoot, encoding: 'utf-8' });
    if (status !== 0) throw new Error(stderr.trim() || '[statics] br1-config.mjs check-settings non riuscito.');
    if (stderr.trim()) console.warn(stderr.trim());
}

// Config di progetto a build-time (global-settings.json). Nel build Docker il file non è nel
// build context, quindi deploy.sh lo passa minificato come ARG BR1_PROJECT_JSON. Tipizzato con
// GlobalSettings: un typo di chiave è errore a tsc. Nessun file, o un file (o BR1_PROJECT_JSON) non
// valido, ferma il build: un sito compilato senza la sua configurazione uscirebbe "App".
export function readProjectSettings(root: string): GlobalSettings {
    // BR1_PROJECT_JSON: SOLO il file base, mai fuso con .local.json — confine di sicurezza voluto,
    // i segreti di .local.json non devono finire in un build ARG.
    const inline = process.env['BR1_PROJECT_JSON'];
    if (inline) {
        let parsed: unknown;
        try { parsed = JSON.parse(inline); } catch (err) {
            throw new Error(`[statics] BR1_PROJECT_JSON non è JSON valido (${err instanceof Error ? err.message : String(err)}).`);
        }
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            throw new Error('[statics] BR1_PROJECT_JSON: atteso un oggetto JSON.');
        }
        return parsed as GlobalSettings;
    }

    const base = readSettingsFile([
        process.env['GLOBAL_SETTINGS_PATH'],
        join(root, '../global-settings.json'), // host/CI: root del repo
        join(root, 'global-settings.json'),
    ]);
    if (!base) {
        throw new Error('[statics] global-settings.json non trovato (né GLOBAL_SETTINGS_PATH, né la root del repository, né frontend/).');
    }

    checkSettings(join(root, '..'));

    // Fusa con global-settings.local.json se presente, con la stessa deepMergeSettings di server-env.ts al boot.
    // Le sezioni che finiscono in environment.ts lì sono vietate (sotto): il build Docker legge il solo file
    // base (BR1_PROJECT_JSON), e una di quelle nel .local darebbe in locale un sito diverso da quello in produzione.
    const localCandidates = [
        join(root, '../global-settings.local.json'),
        join(root, 'global-settings.local.json'),
    ];
    // Copia di sviluppo del repository (il file base sta nella root, non nel container) senza `.local`:
    // lo si genera qui, con le chiavi, invece di chiedere di lanciare setup.mjs. Il login demo e il
    // proxy del dev server vogliono quelle chiavi; il backend fa lo stesso al suo avvio.
    if (existsSync(join(root, '../global-settings.json')) && !localCandidates.some(existsSync)) {
        ensureLocalSettings(localCandidates[0]);
        console.log('[statics] global-settings.local.json creato accanto a global-settings.json, con API key e SecretKey generate (gitignored).');
    }
    const local = readSettingsFile(localCandidates);
    if (!local) return base.data as GlobalSettings;
    for (const section of ENVIRONMENT_SECTIONS) {
        if (Object.keys(local.data).some(k => k.toLowerCase() === section.toLowerCase())) {
            throw new Error(`[statics] ${section} sta in global-settings.local.json: va solo in global-settings.json.`);
        }
    }
    return deepMergeSettings(base.data, local.data) as GlobalSettings;
}
