// FILE GENERATO AUTOMATICAMENTE DA scripts/build/generate-statics.ts
// Non modificare manualmente. Sorgente di verità: global-settings.json (sezioni project / Localization / site / Features)

export interface AppSiteConfig {
    description?: Record<string, string>;
}

/** Funzioni opzionali accese in global-settings.json (§ Features). */
export interface AppFeatures {
    /** Login attivo, riservato o pubblico. */
    login: boolean;
    /** Login pubblico: link in navbar e sezione nella Privacy Policy. */
    publicLogin: boolean;
    mail: boolean;
    errorReporting: boolean;
    forms: boolean;
    /** Chi usa il sito vi carica o pubblica contenuti: i Termini dicono cosa non è ammesso e come segnalarlo. */
    userContent: boolean;
}

export interface AppEnvironment {
    appName: string;
    version: string;
    defaultLang: string;
    availableLanguages: string[];
    config: AppSiteConfig;
    features: AppFeatures;
    /** Primo segmento degli indirizzi delle API (Api.Prefix), es. "/api". */
    apiPrefix: string;
    /** Impronta della config alla generazione: server.ts la confronta al boot per scoprire un global-settings.json non rigenerato. */
    configFingerprint: string;
    /** File presenti per pagina legale (cartella → nomi senza lingua): il resolver carica solo questi. */
    legalFiles: Record<string, string[]>;
    /** Estensioni agli header di sicurezza del template, composte al build da security-headers.override.json e dagli host di CONSENT_MAP:
     *  il server SSR le aggiunge alla CSP e alla Permissions-Policy di security-headers.json; `openerPolicy`, se c'è, ne sostituisce la
     *  Cross-Origin-Opener-Policy. */
    securityExtensions: { csp: Record<string, string[]>; permissionsPolicy: Record<string, string[]>; openerPolicy?: string };
}

export const environment: AppEnvironment = {
    appName: "Br1Gaming",
    version: "2.6.0",
    defaultLang: 'it',
    availableLanguages: ["it"],
    config: {
            "description": {
                    "it": "Generatori demenziali, avventure interattive, universo Br1."
            }
    },
    features: {"login":false,"publicLogin":false,"mail":false,"errorReporting":false,"forms":false,"userContent":false},
    apiPrefix: "/api",
    configFingerprint: "f6a4d72ac04d",
    legalFiles: {"privacy":["form","intro","login","userContent"]},
    securityExtensions: {"csp":{},"permissionsPolicy":{"camera":["self"]}}
};
