import { ConsentCategory, type ConsentEntry } from "../engine/services/cookie/cookie-type";

/** Registro UNICO del consenso: ciò che il sito scrive sul dispositivo (cookie, Web Storage) e i servizi di terzi che fa contattare
 *  al browser (`csp`). Una voce qui basta per: interruttore nel banner, tipizzazione di set/get/remove, riga nell'elenco della Cookie
 *  Policy, pulizia alla revoca, host nella Content-Security-Policy del sito e servizio di terze parti nella Privacy. Un host di terzi
 *  non si dichiara altrove: scritto in frontend/security-headers.override.json ferma il build. */
export const CONSENT_MAP = {
    'storyPlayerState': { category: ConsentCategory.Technical, valueType: 'json', descriptionKey: 'gamingCookieDescStoryPlayerState' },
    'duceNonDuceRecord': { category: ConsentCategory.Technical, valueType: 'json', descriptionKey: 'gamingCookieDescDuceNonDuceRecord' },
    'burocraziaTutorialDone': { category: ConsentCategory.Technical, valueType: 'boolean', descriptionKey: 'gamingCookieDescBurocraziaTutorial' },
    'burocraziaZoom': { category: ConsentCategory.Technical, valueType: 'number', descriptionKey: 'gamingCookieDescBurocraziaZoom' },
    'burocraziaRun': { category: ConsentCategory.Technical, valueType: 'json', descriptionKey: 'gamingCookieDescBurocraziaRun' },
    'umarellRecord': { category: ConsentCategory.Technical, valueType: 'json', descriptionKey: 'gamingCookieDescUmarellRecord' },
    // Web Storage: timeline storie (parte voluminosa del salvataggio, fuori dai 4KB del cookie).
    'storyPlayerTimeline': { category: ConsentCategory.Technical, storage: 'local', valueType: 'json', descriptionKey: 'gamingStorageDescStoryPlayerTimeline' },
    // Web Storage: finali già visti per storia ({ slug: [sceneId…] }), per «Finali scoperti X di N».
    'storieFinaliVisti': { category: ConsentCategory.Technical, storage: 'local', valueType: 'json', descriptionKey: 'gamingStorageDescStorieFinaliVisti' },
} as const satisfies Readonly<Record<string, ConsentEntry>>;

export type ConsentKey = keyof typeof CONSENT_MAP;
