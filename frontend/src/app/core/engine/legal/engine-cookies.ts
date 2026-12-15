import { ConsentCategory, CONSENT_COOKIE_MAP, CONSENT_KEYS, ENGINE_CONSENT_MAP, NGSW_WORKER, type ConsentEntry } from '../services/cookie/cookie-type';

/** Ciò della configurazione del sito che decide quali voci dell'Engine compaiono (un sottoinsieme di `SiteConfig`). */
export interface EngineCookieSwitches {
    isWebApp: boolean;
    loginPage?: unknown;
    showLoginInHeader: boolean;
    aspetto: { smoke: { enable: boolean; animato: boolean }; tono: { sito: string } };
}

/** Le voci dell'Engine che una configurazione usa davvero, accanto a quelle del progetto (`projectMap`, di solito `CONSENT_MAP`): il
 *  Service Worker con la web app, la memoria di ogni scelta del consenso che il sito chiede (e `consent_log` se ne chiede almeno una),
 *  sessione col login, `smokePaused` con lo smoke animato, `tonoScelto` col selettore del tono. Pura, senza Angular. */
export function activeEngineCookies(config: EngineCookieSwitches, projectMap: Readonly<Record<string, ConsentEntry>>): Record<string, ConsentEntry> {
    const usa = (category: ConsentCategory) => Object.values(projectMap).some(c => c.category === category);
    const chieste = {
        technicalOptional: config.isWebApp || usa(ConsentCategory.TechnicalOptional),
        analytics: usa(ConsentCategory.Analytics),
        profiling: usa(ConsentCategory.Profiling),
    } satisfies Record<keyof typeof CONSENT_KEYS, boolean>;
    const engine: Record<string, ConsentEntry> = {};
    if (config.isWebApp) engine[NGSW_WORKER] = ENGINE_CONSENT_MAP[NGSW_WORKER];
    for (const scelta of Object.keys(chieste) as (keyof typeof CONSENT_KEYS)[]) {
        if (chieste[scelta]) engine[CONSENT_KEYS[scelta]] = CONSENT_COOKIE_MAP[CONSENT_KEYS[scelta]];
    }
    if (Object.values(chieste).some(Boolean)) engine['consent_log'] = ENGINE_CONSENT_MAP['consent_log'];
    if (config.loginPage != null) {
        engine['__Host-session'] = ENGINE_CONSENT_MAP['__Host-session'];
        engine['sessione'] = ENGINE_CONSENT_MAP['sessione'];
    }
    if (config.aspetto.smoke.enable && config.aspetto.smoke.animato) engine['smokePaused'] = ENGINE_CONSENT_MAP['smokePaused'];
    if (config.aspetto.tono.sito === 'scelta') engine['tonoScelto'] = ENGINE_CONSENT_MAP['tonoScelto'];
    return engine;
}

/** Le voci dell'Engine che la Cookie Policy elenca: quelle attive, senza la sessione quando il login è riservato agli amministratori
 *  (`Features.Login` senza `PublicLogin`), perché chi visita il sito non la riceve mai. La stessa regola per l'elenco nel browser e per
 *  il testo da cui il server calcola la data della pagina (`server/legal-versions.ts`). */
export function listedEngineCookies(config: EngineCookieSwitches, projectMap: Readonly<Record<string, ConsentEntry>>): Record<string, ConsentEntry> {
    const engine = activeEngineCookies(config, projectMap);
    if (!config.showLoginInHeader) {
        delete engine['__Host-session'];
        delete engine['sessione'];
    }
    return engine;
}
