import { ContestoSito } from '../../../site';
import { environment } from '../../../../environments/environment';
import { fingerprintIdentitySections } from '../scripts/config/config-fingerprint';
import { readFeaturesLikeBackend } from '../scripts/config/features';
import { readApiPrefixLikeBackend } from '../scripts/config/api-prefix';
import {
    serverEnv, assertRequiredEnv, assertSecurityHeadersLoaded, assertBackupSettings, getBr1Settings, getRawBr1Settings, computeLegalFacts,
} from './server-env';
import { ensureCacheDir } from './server-paths';
import { awaitIdentityAtStartup } from './legal-identity';
import { pruneImageCache, CACHE_SWEEP_INTERVAL_MS } from './image-cache';
import { prepareCustomWebFonts } from './custom-web-fonts';
import { customFontFacePath } from './font-paths';
import { PreviewBuilder } from './preview-builder';
import { preparaOgDesign } from './og-design';
import { terziFuoriSee, terziFuoriSeeSenzaConsenso, type LegalFacts } from '../legal/hosting-info';

/** Controlli e preparazione dell'avvio del server Node, fuori da server.ts che resta il cablaggio di middleware e rotte. */

/** Avviso (non blocca) se environment.ts non è allineato a global-settings.json: capita lanciando `ng serve` a mano,
 *  senza `generate:statics`. Vale anche per il dev server, che non passa da `runStartupChecks`. */
export function warnConfigDrift(): void {
    if (environment.configFingerprint !== fingerprintIdentitySections(getBr1Settings())) {
        console.warn(
            '[br1-engine] src/environments/environment.ts sembra disallineato da global-settings.json ' +
            '(project/Localization/site/Features/Api). Esegui `npm run generate:statics` (già incluso in ' +
            '`npm run dev`/`start`/`build`: capita solo lanciando `ng serve` direttamente).'
        );
    }
}

/** Avvisi (non bloccano) sui fatti per la Privacy Policy: i servizi di terze parti con i server fuori dallo SEE (la Privacy dichiara il
 *  trasferimento) e, col login acceso, per quanto restano i log applicativi che registrano gli accessi. Senza file dei fatti c'è già
 *  l'avviso sul testo generico. */
function warnLegalFacts(facts: LegalFacts): void {
    const fuoriSee = terziFuoriSee(facts);
    if (fuoriSee.length) console.warn(`[legal] servizi di terze parti con i server fuori dallo SEE (la Privacy dichiara il trasferimento): ${fuoriSee.join(', ')}`);
    // Un servizio contattato senza consenso (voce `Technical`) fuori dallo SEE: l'IP di chi visita esce dallo SEE per una scelta del
    // progetto, e va saputa motivare (legittimo interesse e garanzia del trasferimento).
    const senzaConsenso = terziFuoriSeeSenzaConsenso(facts);
    if (senzaConsenso.length) console.warn(`[legal] servizi fuori dallo SEE contattati senza consenso (voce Technical di CONSENT_MAP): ${senzaConsenso.join(', ')}. Verifica che il legittimo interesse regga, o dai alla voce una categoria a consenso.`);
    const info = facts.installazione;
    // Posta e segnalazioni mandano dati a un fornitore: senza dichiararlo la Privacy lo nomina solo per categoria e tace sul paese dei server.
    if (environment.features.mail && !info?.posta) console.warn('[legal] Features.Mail acceso, ma hosting-info non dichiara `posta` (fornitore, paese, garanzie): la Privacy non dice dove vanno i dati delle mail.');
    if (environment.features.errorReporting && !info?.segnalazioni) console.warn('[legal] Features.ErrorReporting acceso, ma hosting-info non dichiara `segnalazioni` (fornitore, paese, garanzie): la Privacy non dice dove vanno le segnalazioni d\'errore.');
    if (!info) return;
    // I log dei container tengono ogni accesso (riuscito con l'identificativo dell'account, fallito con un'impronta del nome): una rotazione per dimensione
    // non è un limite di tempo, e su un sito con poco traffico può valere anni.
    const app = [...(info.log ?? []), ...(info.backend?.log ?? [])].filter(l => l.tipo === 'applicazione');
    if (environment.features.login && (app.length === 0 || app.some(l => l.conservazioneGiorni == null))) {
        console.warn('[legal] login acceso, ma in hosting-info il log "applicazione" non ha conservazioneGiorni: la Privacy non può dire ' +
            'per quanto restano gli accessi registrati. Per un limite in giorni vedi DOCKER_README.md, «Conservazione dei log dei container».');
    }
}

/** I controlli che fermano l'avvio: lanciano un `Error` col motivo, il chiamante esce con codice 1. Tutti prima di
 *  qualunque lavoro in sottofondo, così un avvio rifiutato non lascia niente a metà. */
function assertStartupConfig(): void {
    assertRequiredEnv();
    assertSecurityHeadersLoaded();

    // Features compilato (environment.ts) contro quello del file montato, letto come lo legge il
    // backend: se divergono (Features nel .local, chiave in minuscolo, "true" come stringa, build
    // vecchio) il backend farebbe cose che navbar e Privacy Policy non dicono. Meglio non partire.
    const runtimeFeatures = readFeaturesLikeBackend(getRawBr1Settings());
    if (JSON.stringify(runtimeFeatures) !== JSON.stringify(environment.features)) {
        throw new Error(
            '[br1-engine] Features del file montato non coincide con quello compilato nel frontend: ' +
            `compilato ${JSON.stringify(environment.features)}, montato ${JSON.stringify(runtimeFeatures)}. ` +
            'Features va solo in global-settings.json (non nel .local), poi va ricompilato il frontend.'
        );
    }
    // Stesso confronto per il prefisso: diverso, le chiamate SSR al backend risponderebbero 404.
    const runtimeApiPrefix = readApiPrefixLikeBackend(getRawBr1Settings());
    if (runtimeApiPrefix !== environment.apiPrefix) {
        throw new Error(
            `[br1-engine] Api.Prefix del file montato (${runtimeApiPrefix}) non coincide con quello compilato nel frontend ` +
            `(${environment.apiPrefix}). Api va solo in global-settings.json (non nel .local), poi va ricompilato il frontend.`
        );
    }

    // Fatti dell'installazione per la Privacy Policy: un file indicato ma non valido ferma l'avvio; assente o vuoto = testo generico.
    if (serverEnv.hostingInfo === null) {
        console.warn('[frontend] frontend.hostingInfo non configurato: la Privacy Policy usa il testo generico sui dati di navigazione.');
    }
    // `Backup` con le maiuscole esatte e nessun data-policy(.local).json rimasto accanto alla configurazione.
    assertBackupSettings();
    // `Backup` di global-settings: un valore non valido ferma l'avvio. Le date delle pagine legali le calcola
    // `awaitIdentityAtStartup` in sottofondo, quando il backend dà l'identità (runStartupChecks).
    warnLegalFacts(computeLegalFacts());

    // Font delle og:image: ogni faccia dei SystemFont, del font emoji e dei font custom del design system registrata dal
    // suo file, e per i font custom il controllo che il file sia la faccia dichiarata. Nel container un problema ferma
    // l'avvio (l'og:image disegnerebbe un altro font); fuori, un avviso: in sviluppo i SystemFont arrivano dalla cache
    // che generate:statics riempie dai pacchetti Alpine, e senza rete possono mancare.
    const fonts = PreviewBuilder.ensureFonts();
    if (fonts.failures.length > 0) {
        const detail = fonts.failures.map(line => `  - ${line}`).join('\n');
        if (serverEnv.site.ogFontsStrict) {
            throw new Error(`[br1-engine] Font delle og:image non utilizzabili (il file manca, è rotto, non è un font o non è la faccia dichiarata):\n${detail}`);
        }
        console.warn(`[frontend] ${fonts.failures.length} facce dei font delle og:image non utilizzabili, le anteprime useranno il ripiego:\n${detail}`);
    }
}

/**
 * Controlli e preparazione prima di `listen`. Un controllo fallito chiude il processo con codice 1: un throw nudo lo
 * intercetterebbe il gestore globale di @angular/ssr, che logga e lascia uscire con 0.
 */
export async function runStartupChecks(): Promise<void> {
    try {
        assertStartupConfig();
        ensureCacheDir();
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exit(1);
    }

    // Identità del backend (date delle pagine legali, e il controllo della mail del titolare): senza mail il processo esce con 1. Si
    // aspetta la prima risposta (sotto, prima di ascoltare) per pochi secondi al più: un backend che parte dopo il frontend non
    // tiene fermo l'avvio.
    const identita = awaitIdentityAtStartup();

    // I font del progetto al browser in WOFF2, come i SystemFont: conversione in sottofondo, il server parte subito.
    const { customFonts, features } = ContestoSito.config.fonts;
    prepareCustomWebFonts(customFonts, customFontFacePath, ensureCacheDir(), features);

    // Pulizia periodica della cache immagini
    void pruneImageCache();
    setInterval(pruneImageCache, CACHE_SWEEP_INTERVAL_MS).unref();

    // Impronte dell'icona e dei font del progetto per l'URL delle og:image (`d`), pochi millisecondi: il server ascolta
    // dopo, così la prima pagina servita ha già il `d` definitivo.
    await preparaOgDesign();
    await identita;
}
