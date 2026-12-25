/** Importato PRIMA di `site.ts`, che legge `environment.ts`: ne allinea lingue, `Features` e prefisso delle API a `global-settings.json`.
 *  Senza, il sito si costruirebbe con la configurazione del giro precedente e i controlli scatterebbero un giro dopo.
 *  Tocca solo le righe già presenti: un file che manca o in un'altra forma lo riscrive il passo che segue. */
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
