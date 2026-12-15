import { createHash } from 'node:crypto';
import type { GlobalSettings } from '../../global-settings.types';

/** Impronta delle sezioni di global-settings.json che finiscono in environment.ts (project/Localization/
 *  site/Features/Api): server.ts la ricalcola al boot per accorgersi di statici non rigenerati. Solo queste
 *  sezioni, così un .local che tocca solo segreti non dà falsi positivi. */
/** Le sezioni di global-settings.json che finiscono in environment.ts: stanno solo nel file base, mai nel `.local`
 *  (`readProjectSettings`), e sono le sole che entrano nell'impronta. */
export const ENVIRONMENT_SECTIONS = ['project', 'Localization', 'site', 'Features', 'Api'] as const;

export function fingerprintIdentitySections(settings: Pick<GlobalSettings, 'project' | 'Localization' | 'site' | 'Features' | 'Api'>): string {
    // Le chiavi nell'ordine di ENVIRONMENT_SECTIONS: l'impronta resta quella di sempre.
    const stable = JSON.stringify(Object.fromEntries(ENVIRONMENT_SECTIONS.map(k => [k, settings[k]])));
    return createHash('sha1').update(stable).digest('hex').slice(0, 12);
}
