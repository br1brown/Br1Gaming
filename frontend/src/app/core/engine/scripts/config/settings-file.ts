import { existsSync, readFileSync } from 'node:fs';

/** Un file di configurazione JSON letto: il percorso trovato e il suo contenuto. */
export interface SettingsFile {
    path: string;
    data: Record<string, unknown>;
}

/** Il primo file esistente fra `candidates` (vuoti saltati), letto come oggetto JSON; null se nessuno esiste.
 *  Un file che esiste ma non si legge, o non è un oggetto JSON, lancia: ignorarlo cambierebbe la configurazione senza dirlo. */
export function readSettingsFile(candidates: readonly (string | null | undefined)[]): SettingsFile | null {
    for (const path of candidates) {
        if (!path || !existsSync(path)) continue;
        let data: unknown;
        try {
            // Il BOM di un editor Windows si toglie, come fa il backend .NET leggendo lo stesso file.
            data = JSON.parse(readFileSync(path, 'utf-8').replace(/^﻿/, ''));
        } catch (err) {
            throw new Error(`[settings] ${path}: file non leggibile o JSON non valido (${err instanceof Error ? err.message : String(err)}).`);
        }
        if (typeof data !== 'object' || data === null || Array.isArray(data)) {
            throw new Error(`[settings] ${path}: atteso un oggetto JSON.`);
        }
        return { path, data: data as Record<string, unknown> };
    }
    return null;
}
