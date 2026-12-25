/** Primo passo di `generate:statics`, importato PRIMA di `site.ts`: porta in `environment.ts` i valori che `buildSite` legge
 *  (lingue, `Features`, prefisso delle API) così come sono ora in `global-settings.json`.
 *
 *  `site.ts` importa `environment.ts`, che è scritto più avanti dallo stesso script: senza questo passo il sito si
 *  costruirebbe con la configurazione del giro precedente. I controlli che dipendono da `Features` scatterebbero un giro
 *  dopo (UserContent senza Termini, login pubblico senza Cookie Policy), e una modifica fatta insieme in `global-settings.json`
 *  e in `site.ts` (spegnere il login e togliere `shell.menuUtente`) fermerebbe lo script a ogni giro, prima della riscrittura.
 *
 *  Tocca solo le righe già presenti: un file che manca o in un'altra forma resta com'è, e lo riscrive per intero il passo
 *  che segue. Se cambia qualcosa, rilancia lo script in un processo nuovo (vedi sotto). Modulo a solo effetto: nessun export. */
import { spawnSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { readProjectSettings } from '../config/project-settings';
import { readFeaturesStrict } from '../config/features';
import { readApiPrefixStrict } from '../config/api-prefix';
import { readLanguages } from '../config/languages';

const ROOT = join(__dirname, '../../../../../../');
const FILE = join(ROOT, 'src', 'environments', 'environment.ts');

if (existsSync(FILE)) {
    const settings = readProjectSettings(ROOT);
    const { defaultLang, availableLangs } = readLanguages(settings.Localization ?? {});
    // Stessa scrittura del file intero in generate-statics.ts: una riga per chiave.
    const righe: Record<string, string> = {
        defaultLang: `'${defaultLang}'`,
        availableLanguages: JSON.stringify(availableLangs),
        features: JSON.stringify(readFeaturesStrict(settings as Record<string, unknown>)),
        apiPrefix: JSON.stringify(readApiPrefixStrict(settings as Record<string, unknown>)),
    };
    const prima = readFileSync(FILE, 'utf8');
    let dopo = prima;
    for (const [chiave, valore] of Object.entries(righe)) {
        // Solo la riga del valore (4 spazi, `chiave: …,`), non quella omonima dell'interfaccia (`chiave: tipo;`).
        dopo = dopo.replace(new RegExp(`^( {4}${chiave}: ).*,$`, 'm'), (_, inizio: string) => `${inizio}${valore},`);
    }
    if (dopo !== prima) {
        writeFileSync(FILE, dopo, 'utf8');
        // Il sorgente di environment.ts è già stato caricato insieme al resto del grafo, prima che questo modulo girasse:
        // riscriverlo non basta, lo script riparte da capo in un processo nuovo (stessi argomenti, stesso loader) e questo
        // esce col suo esito. Al secondo giro il file è già allineato e non si riparte più.
        const esito = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit' });
        process.exit(esito.status ?? 1);
    }
}
