import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readSettingsFile } from './settings-file';
import { consentMapCsp } from '../../legal/consent-hosts';
import type { ConsentEntry } from '../../services/cookie/cookie-type';
import { extendPermissionsPolicy } from '../../server/permissions-policy';

// Estensioni agli header di sicurezza del template, composte al build e scritte in environment.ts (`securityExtensions`): il server
// SSR le applica alla CSP e alla Permissions-Policy di security-headers.json così come sono, senza leggere altri file a runtime.
// Due fonti: frontend/security-headers.override.json del progetto (in `csp` solo sorgenti che non nominano un sito, più
// `permissionsPolicy`) e gli host di terzi delle voci di CONSENT_MAP. Il file sta dentro frontend/ apposta: è nel build di ogni
// deploy (`npm run build`, build Docker con contesto frontend/) senza che uno script lo passi. Un host di terzi nel file ferma il build.

/** Le estensioni composte: per direttiva CSP e per feature della Permissions-Policy, le sorgenti da aggiungere a quelle del template. */
export interface SecurityExtensions {
    csp: Record<string, string[]>;
    permissionsPolicy: Record<string, string[]>;
}

/** Una sorgente CSP che non esce dal sito: una parola chiave fra apici, o uno schema locale. Tutto il resto nomina un sito. */
const SORGENTE_LOCALE = /^(?:'[^']+'|data:|blob:|mediastream:|filesystem:)$/i;

/** Il file del progetto, frontend/security-headers.override.json. Assente = nessuna estensione; presente ma non JSON valido = build
 *  fermo. Una copia nella radice del repository ferma il build: il server non la legge, e ignorarla toglierebbe in silenzio le
 *  estensioni del progetto. */
function readOverride(root: string): { data: Record<string, unknown>; source: string } | null {
    if (existsSync(join(root, '../security-headers.override.json'))) {
        throw new Error('[statics] security-headers.override.json nella radice del repository: il file ora sta in frontend/ ' +
            '(git mv security-headers.override.json frontend/), e i suoi host di terzi in CONSENT_MAP.');
    }
    const file = readSettingsFile([join(root, 'security-headers.override.json')]);
    return file ? { data: file.data, source: 'frontend/security-headers.override.json' } : null;
}

/** Le liste di stringhe di una sezione (`csp` o `permissionsPolicy`); un valore che non è un elenco di stringhe ferma il build. */
function sezione(data: Record<string, unknown>, nome: string, source: string): Record<string, string[]> {
    const raw = data[nome];
    if (raw === undefined) return {};
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(`[statics] ${source}: "${nome}" deve essere un oggetto { "<nome>": ["…"] }.`);
    const out: Record<string, string[]> = {};
    for (const [chiave, valori] of Object.entries(raw)) {
        if (!Array.isArray(valori) || valori.some(v => typeof v !== 'string')) throw new Error(`[statics] ${source}: ${nome}["${chiave}"] deve essere un elenco di stringhe.`);
        out[chiave.toLowerCase()] = valori.map(v => v.trim()).filter(Boolean);
    }
    return out;
}

/** Compone le estensioni: le sorgenti locali dell'override, poi gli host della mappa, senza doppioni. Un host nell'override ferma il build. */
export function composeSecurityExtensions(root: string, consentMap: Readonly<Record<string, ConsentEntry>>): SecurityExtensions {
    const override = readOverride(root);
    const csp = override ? sezione(override.data, 'csp', override.source) : {};
    const permissionsPolicy = override ? sezione(override.data, 'permissionsPolicy', override.source) : {};
    const errori = Object.entries(csp).flatMap(([direttiva, sorgenti]) => sorgenti.filter(s => !SORGENTE_LOCALE.test(s)).map(s =>
        `csp["${direttiva}"]: "${s}" nomina un sito. Gli host di terzi si dichiarano solo in CONSENT_MAP (frontend/src/app/core/services/` +
        `consent-registry.ts), nella voce del servizio: csp: { '${direttiva}': ['https://host'] }, con provider, providerCountry e, fuori ` +
        'dallo SEE, transferSafeguard. Nel file restano solo parole chiave fra apici e schemi locali (data:, blob:).'));
    if (errori.length) throw new Error(`[statics] ${override!.source}: host di terzi nel file sbagliato:\n${errori.map(e => `  - ${e}`).join('\n')}`);
    // I valori della Permissions-Policy si controllano qui (self senza apici, origini senza percorso): un errore ferma il build, non l'avvio.
    extendPermissionsPolicy('', permissionsPolicy);
    for (const [direttiva, sorgenti] of Object.entries(consentMapCsp(consentMap))) {
        const elenco = csp[direttiva] ??= [];
        for (const s of sorgenti) if (!elenco.includes(s)) elenco.push(s);
    }
    return {
        csp: Object.fromEntries(Object.entries(csp).filter(([, v]) => v.length > 0)),
        permissionsPolicy: Object.fromEntries(Object.entries(permissionsPolicy).filter(([, v]) => v.length > 0)),
    };
}
