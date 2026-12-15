import { CONSENT_MAP } from '../../../services/consent-registry';
import { ConsentCategory, type ConsentEntry } from './cookie-type';

/** Controlla staticamente se il sito ha bisogno della Cookie Policy — usato da `siteBuilder` per decidere se crearla: una voce di
 *  `CONSENT_MAP` che scrive sul dispositivo, una voce a consenso (anche un solo collegamento, `storage: 'none'`: il banner che la chiede
 *  rimanda alla Cookie Policy e al suo pannello delle preferenze), la web app (`isWebApp`), il cui Service Worker vuole il consenso, o
 *  il login pubblico (`publicLogin`), che dà a chi accede il cookie di sessione. Il login riservato agli amministratori non conta. */
export function hasCookiesConfigured(isWebApp = false, publicLogin = false): boolean {
    const voci = Object.values(CONSENT_MAP) as ConsentEntry[];
    if (voci.some(c => c.storage !== 'none' || c.category !== ConsentCategory.Technical)) return true;
    return isWebApp || publicLogin;
}
