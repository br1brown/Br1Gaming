import { IDENTITY_CONTACT_MISSING_TYPE, type Identity } from '../dto/identity.dto';
import { backendFetch } from './backend-fetch';
import { computeLegalFacts, serverEnv } from './server-env';
import { watchLegalVersions } from './legal-versions';

/** Il backend ha risposto, e dice che all'identità manca il nome del titolare o una sua mail (503 col `type`
 *  {@link IDENTITY_CONTACT_MISSING_TYPE}): non è un backend giù, ritentare non serve finché qualcuno non la compila. */
export class IdentityContactMissingError extends Error {
    constructor() {
        super('identità senza il nome del titolare o senza una sua mail');
        this.name = 'IdentityContactMissingError';
    }
}

/** L'identità di una lingua per le date delle pagine legali, come la riceve il browser (`GET /identity` con la lingua in
 *  `Accept-Language`). Identità senza nome o mail del titolare = {@link IdentityContactMissingError}; backend giù, ogni altra risposta
 *  d'errore o fuori tempo = un'altra eccezione (si ritenta). */
async function fetchIdentity(lang: string): Promise<Identity> {
    const response = await backendFetch('/identity', { headers: { 'accept-language': lang }, timeoutMs: 10_000 });
    const body = (await response.text()).trim();
    if (!response.ok) {
        if (response.status === 503 && problemType(body) === IDENTITY_CONTACT_MISSING_TYPE) throw new IdentityContactMissingError();
        throw new Error(`HTTP ${response.status}`);
    }
    return JSON.parse(body) as Identity;
}

/** Il `type` di un ProblemDetails, o null se il corpo non lo è. */
function problemType(body: string): string | null {
    try {
        const parsed: unknown = JSON.parse(body);
        const type = (parsed as { type?: unknown } | null)?.type;
        return typeof type === 'string' ? type : null;
    } catch {
        return null;
    }
}

const MESSAGGIO_SENZA_TITOLARE = '[br1-engine] GET /identity: all\'identità del sito manca il nome del titolare (ragioneSociale o ' +
    'titolareDelTrattamento.nome) o una sua mail (contatti.email o contatti.pec). La Privacy Policy deve dire chi è il titolare e come ' +
    'contattarlo: compila backend/data/identity.json, o l\'identità composta in ComposeIdentityAsync / nello IIdentityStore del progetto.';

/** Stato del controllo: se un'identità valida è già arrivata, se il server si sta avviando (allora un'identità senza nome o mail del
 *  titolare ferma il processo) e la prima risposta del backend, attesa dall'avvio. */
let identitaValida = false;
let fermaSeSenzaTitolare = false;
let segnalataSenzaTitolare = false;
let primaRisposta: () => void = () => undefined;
const primaRispostaArrivata = new Promise<void>(resolve => { primaRisposta = resolve; });

/** Esito di ogni giro di lettura dell'identità (`watchLegalVersions`). Senza nome o mail del titolare prima di un'identità valida,
 *  all'avvio del server: il processo esce con codice 1 (l'healthcheck del deploy fallisce da solo). Dopo, o nel dev server: un errore
 *  nel log, una volta per passaggio, e le pagine legali rispondono 503 da sé (`ContentResolver`). */
function esitoLettura(err: unknown): void {
    primaRisposta();
    if (!(err instanceof IdentityContactMissingError)) {
        if (err === undefined) { identitaValida = true; segnalataSenzaTitolare = false; }
        return;
    }
    if (fermaSeSenzaTitolare && !identitaValida) {
        console.error(`${MESSAGGIO_SENZA_TITOLARE} Il server si ferma (codice 1).`);
        process.exit(1);
    }
    if (!segnalataSenzaTitolare) console.error(`${MESSAGGIO_SENZA_TITOLARE} Le pagine legali rispondono 503 finché non ci sono.`);
    segnalataSenzaTitolare = true;
}

/** Avvia il calcolo delle date delle pagine legali (`watchLegalVersions`), che legge l'identità dal backend e la rilegge ogni pochi
 *  minuti: dall'avvio del server (`awaitIdentityAtStartup`) e, nel dev server che non lo esegue, alla prima richiesta. Idempotente; mai
 *  al build (che non serve richieste), così il build non contatta il backend. */
export function ensureLegalVersionsWatch(): void {
    watchLegalVersions({ facts: computeLegalFacts, stateDir: serverEnv.site.policyTrackingDir, fetchIdentity, onRead: esitoLettura });
}

/** Quanto l'avvio aspetta la prima risposta del backend sull'identità prima di ascoltare. Nel container il frontend parte dopo il backend
 *  sano (`depends_on: service_healthy`), e la risposta arriva in millisecondi; il tetto vale per un backend giù o lento, che non deve
 *  tenere fermo l'avvio. */
const ATTESA_AVVIO_MS = 5_000;

/** Dall'avvio del server: chiede l'identità e aspetta la prima risposta (al più {@link ATTESA_AVVIO_MS}). Senza nome o mail del
 *  titolare il processo esce con codice 1, prima di ascoltare; backend giù o lento, il server parte e la lettura continua in
 *  sottofondo, e se la prima identità che arriva non li ha il processo esce allora. */
export async function awaitIdentityAtStartup(): Promise<void> {
    fermaSeSenzaTitolare = true;
    ensureLegalVersionsWatch();
    let tetto: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([primaRispostaArrivata, new Promise<void>(resolve => { tetto = setTimeout(resolve, ATTESA_AVVIO_MS); })]);
    clearTimeout(tetto);
}
