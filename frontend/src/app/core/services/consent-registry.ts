import type { ConsentEntry } from "../engine/services/cookie/cookie-type";

/** Registro UNICO del consenso: ciò che il sito scrive sul dispositivo (cookie, Web Storage) e i servizi di terzi che fa contattare
 *  al browser (`csp`). Una voce qui basta per: interruttore nel banner, tipizzazione di set/get/remove, riga nell'elenco della Cookie
 *  Policy, pulizia alla revoca, host nella Content-Security-Policy del sito e servizio di terze parti nella Privacy (fornitore, paese
 *  dei server, base del collegamento ricavata dalla categoria). Un host di terzi non si dichiara altrove: scritto in
 *  frontend/security-headers.override.json ferma il build. Un embed (`app-embed`) cita le voci che coprono l'host del suo frame. */
export const CONSENT_MAP = {
    // Esempi — scommenta e adatta (la chiave è il nome raw della voce):
    // Un cookie di terzi con gli host che lo portano (script e richieste di Google Analytics):
    // '_ga': {
    //     category: ConsentCategory.Analytics, descriptionKey: 'cookieDescGa',
    //     provider: 'Google Ireland Limited', providerUrl: 'https://policies.google.com/privacy',
    //     providerCountry: 'US', transferSafeguard: 'clausole-standard',   // fuori dallo SEE: senza garanzie il build si ferma
    //     providerRetentionMonths: 14,   // mesi presso il fornitore, dalla sua informativa o dalla tua proprietà; 'non-indicata' se non lo pubblica
    //     csp: { 'script-src': ['https://www.googletagmanager.com'], 'connect-src': ['https://*.google-analytics.com'] },
    // },
    // Il player di YouTube (anche 'vimeo', 'spotify', 'instagram'): fornitore, paese, garanzia, conservazione e host li mette l'Engine
    // (embedConsent da core/engine/legal/embed-consent); l'embed lo cita: consent: ['VISITOR_INFO1_LIVE']
    // 'VISITOR_INFO1_LIVE': embedConsent('youtube', { descriptionKey: 'cookieDescYouTube', durationKey: 'durataSeiMesiListaCookie' }),
    // Solo un collegamento, senza archiviazione (riceve l'IP, non scrive nulla): fuori dall'elenco cookie, nel banner e nella Privacy.
    // 'mappaTiles': {
    //     category: ConsentCategory.TechnicalOptional, storage: 'none',
    //     provider: 'OpenStreetMap Foundation', providerUrl: 'https://osmfoundation.org/wiki/Privacy_Policy',
    //     providerCountry: 'GB', transferSafeguard: 'adeguatezza',
    //     csp: { 'img-src': ['https://tile.openstreetmap.org'] },
    // },
    // Una voce del sito, nel localStorage:
    // 'mioSalvataggio': { category: ConsentCategory.Technical, storage: 'local', valueType: 'json', descriptionKey: 'cookieDescSalva' },
} as const satisfies Readonly<Record<string, ConsentEntry>>;

export type ConsentKey = keyof typeof CONSENT_MAP;
