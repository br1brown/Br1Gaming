import { InjectionToken, makeStateKey } from '@angular/core';
import { tryParseUrl } from '../utils/url-parse';
import { joinList } from '../utils/list-format';
import { isPlainObject } from '../utils/object';
import type { TransferSafeguard } from '../services/cookie/cookie-type';

/** Dati salvati nei log per ogni richiesta. */
export type CampoLog = 'ip' | 'dataOra' | 'url' | 'metodo' | 'stato' | 'dimensione' | 'referrer' | 'userAgent';
/** Base di un trasferimento fuori dallo Spazio economico europeo: decisione di adeguatezza (art. 45) o clausole standard (art. 46). */
export type GaranziaTrasferimento = TransferSafeguard;
/** `accessi`: ogni richiesta; `errori`: solo quelle con errore o avviso; `applicazione`: i log delle applicazioni del sito. */
export type TipoLog = 'accessi' | 'errori' | 'applicazione';

/** Chi ospita o instrada il traffico: nome del fornitore e paese dei server (ISO 3166-1 alpha-2). */
export interface FornitoreInfrastruttura {
    fornitore: string;
    paese?: string;
    /** Obbligatoria se `paese` è fuori dallo Spazio economico europeo. */
    garanzie?: GaranziaTrasferimento;
}

/** Un file di log del server (reverse proxy compreso): cosa salva e per quanto. */
export interface LogServer {
    tipo: TipoLog;
    campi?: readonly CampoLog[];
    /** Giorni al massimo, se una rotazione a tempo li garantisce; assente = log a dimensione limitata, sovrascritti a rotazione. */
    conservazioneGiorni?: number;
    ipAnonimizzato?: boolean;
}

/** Base giuridica del collegamento a un servizio di terze parti: il consenso di chi visita (art. 6, par. 1, lett. a GDPR), per esempio un
 *  contenuto incorporato che parte solo dopo «Carica» o dopo l'accettazione dei cookie; o il legittimo interesse del titolare (lett. f).
 *  Si ricava dalla categoria delle voci di `CONSENT_MAP` che dichiarano l'host: `Technical` = legittimo interesse, le altre = consenso. */
export type BaseTerzo = 'consenso' | 'legittimo-interesse';

/** Un servizio di terze parti che il sito fa contattare al browser, per host, come lo ricava `consentMapThirdParties` dalle voci di
 *  `CONSENT_MAP` con `csp`: a cosa serve (dalle direttive), chi lo fornisce, dove ha i server e su che base il sito vi si collega. */
export interface ServizioTerzo {
    /** Nome host come lo scrive la CSP, senza schema (`www.youtube-nocookie.com`, `*.google-analytics.com`). */
    host: string;
    usi: UsoTerzi[];
    fornitore: string;
    paese: string;
    garanzie?: GaranziaTrasferimento;
    base: BaseTerzo;
}

/** Fatti di un server: ogni campo è facoltativo, e se manca la frase non compare. */
export interface ServerInfo {
    hosting?: FornitoreInfrastruttura;
    /** `false`: nessuna CDN davanti al server; come l'assenza, nel testo non compare. */
    cdn?: false | FornitoreInfrastruttura;
    /** Le richieste passano da un reverse proxy del server, che scrive i log. */
    reverseProxy?: boolean;
    log?: readonly LogServer[];
}

/** Fatti dell'installazione, dichiarati nel file indicato da `frontend.hostingInfo`: un file per server, condiviso
 *  dai siti che ci girano. I campi in radice descrivono il server del sito; `backend` il server delle API, se è un altro. */
export interface HostingInfo extends ServerInfo {
    backend?: ServerInfo;
    /** Il fornitore di posta (SMTP) dei siti del server: nominato nei Destinatari, col paese dei server, solo dove `Features.Mail` è acceso. */
    posta?: FornitoreInfrastruttura;
    /** Il servizio che riceve le segnalazioni di errore (il webhook): nominato solo dove `Features.ErrorReporting` è acceso, con i giorni
     *  dopo cui il titolare cancella le segnalazioni dal servizio. */
    segnalazioni?: FornitoreInfrastruttura & { conservazioneGiorni?: number };
}

/** A cosa serve un servizio esterno, dalla direttiva CSP che lo ammette. */
export type UsoTerzi = 'script' | 'stili' | 'immagini' | 'caratteri' | 'dati' | 'incorporati' | 'media' | 'moduli';
export type PermessoDispositivo = 'geolocation' | 'camera' | 'microphone';

const PERMESSI: readonly PermessoDispositivo[] = ['geolocation', 'camera', 'microphone'];

/** Le funzioni del dispositivo che il sito ha chiesto di poter usare (`permissionsPolicy` di `security-headers.override.json`). Una feature
 *  sconosciuta si ignora: il testo dice solo ciò che sa. */
export function permessiDaOverride(permissions: Readonly<Record<string, readonly string[]>> | null): PermessoDispositivo[] {
    return PERMESSI.filter(f => (permissions?.[f] ?? []).some(o => typeof o === 'string' && o.trim() !== '' && o.trim() !== "'none'"));
}

/** Fatti che la Privacy Policy ricava da installazione e configurazione, calcolati dall'SSR e passati al browser
 *  (TransferState di ogni pagina, `/internal/legal-facts`): solo ciò che il testo dell'informativa scrive, niente di più.
 *  Un fatto che il testo non usa (limite spento, finestra dei login a login spento, campi dei log applicativi) non
 *  entra qui: sarebbe ricognizione gratuita per chiunque legga la pagina. Per lo stesso motivo posta e segnalazioni
 *  di errore non portano l'host del servizio: l'informativa ne nomina la categoria (fornitore di posta, servizio di
 *  notifica) o, se il file dei fatti lo dichiara (`posta`, `segnalazioni`), il fornitore e il paese dei suoi server. */
export interface LegalFacts {
    installazione: HostingInfo | null;
    /** Servizi esterni che il sito può contattare (le voci di `CONSENT_MAP` con `csp`, le sole che la CSP del sito ammette oltre al sito
     *  stesso) e funzioni del dispositivo che può chiedere (`permissionsPolicy` di `security-headers.override.json`). Vuoto = nessuno. */
    terzi: { servizi: ServizioTerzo[]; permessi: PermessoDispositivo[] };
    /** Copie di sicurezza (`Backup` di global-settings(.local).json, gli stessi valori che legge `scripts/backup.sh`): quante ne restano (`Retention`) e, se
     *  dichiarato, dopo quanti giorni al massimo una copia viene cancellata (`MaxDays`); `null` se `Backup` non c'è. */
    backup: BackupFatti | null;
    /** Data dell'ultima modifica del testo composto di ogni pagina legale, per lingua: chiave `<PageType>|<lingua>`, valore `YYYY-MM-DD`.
     *  La calcola il server dall'impronta del testo, identità compresa, quando il backend gliela dà (`server/legal-versions.ts`): fino ad
     *  allora è vuota, e una pagina assente non ha data. */
    versioni: Readonly<Record<string, string>>;
    /** URL del sito coperto dall'informativa (`FRONTEND_BASE_URL` o `frontend.hostname`); null se non noto. */
    sito: string | null;
    /** Per quanti secondi l'IP resta in memoria per il limite di richieste (`Security.ApiConfig.RateLimiting`: la finestra
     *  più lunga fra quella generale e, col login acceso, quella dei login); `null` con il limite spento, e la frase non c'è.
     *  Le soglie non entrano nell'informativa, che non deve dire quanto si può chiedere. */
    limiteRichiesteSecondi: number | null;
}

export const LEGAL_FACTS = new InjectionToken<LegalFacts | null>('LEGAL_FACTS', { providedIn: 'root', factory: () => null });
export const LEGAL_FACTS_STATE_KEY = makeStateKey<LegalFacts | null>('br1_legal_facts');

/** Copie di sicurezza: quante ne restano e, se dichiarato, l'età massima di una copia in giorni. */
export interface BackupFatti { copie: number; maxGiorni?: number }

/** Chiave di `LegalFacts.versioni` per una pagina e una lingua. */
export const legalVersionKey = (page: string, lang: string): string => `${page}|${lang}`;

// Gli stessi elenchi stanno nelle `enum` di hosting-info.schema.json: cambiandone uno, va cambiato anche l'altro.
const CAMPI: readonly CampoLog[] = ['ip', 'dataOra', 'url', 'metodo', 'stato', 'dimensione', 'referrer', 'userAgent'];
const TIPI: readonly TipoLog[] = ['accessi', 'errori', 'applicazione'];
export const GARANZIE: readonly GaranziaTrasferimento[] = ['adeguatezza', 'clausole-standard'];
/** Tetto di ogni durata in giorni del file e di `Backup` (dieci anni): oltre, è quasi certo un errore di battitura. */
const GIORNI_MAX = 3650;
const giorniValidi = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= GIORNI_MAX;
const UE = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'HU']);
const SEE_EXTRA_UE = new Set(['IS', 'LI', 'NO']);
const CHIAVI_SERVER = ['hosting', 'cdn', 'reverseProxy', 'log'];
const CHIAVI_RADICE = ['$schema', ...CHIAVI_SERVER, 'backend', 'posta', 'segnalazioni'];

/** Il paese (ISO 3166-1 alpha-2) è nello Spazio economico europeo. */
export const inSee = (paese: string): boolean => UE.has(paese) || SEE_EXTRA_UE.has(paese);
/** Un codice paese ISO 3166-1 alpha-2 che esiste (`FR`, `US`). */
export const paeseIso = (paese: unknown): paese is string =>
    typeof paese === 'string' && /^[A-Z]{2}$/.test(paese) && new Intl.DisplayNames('en', { type: 'region' }).of(paese) !== paese;

/** Un fornitore `{ fornitore, paese?, garanzie? }`: nome, paese ISO e, fuori dallo Spazio economico europeo, la base del trasferimento. */
function validaFornitore(v: unknown, where: string, fail: (msg: string) => never, extra: readonly string[] = []): void {
    const ammessi = ['fornitore', 'paese', 'garanzie', ...extra];
    if (!isPlainObject(v)) return fail(`${where} deve essere un oggetto { ${ammessi.map((k, i) => i ? `${k}?` : k).join(', ')} }.`);
    for (const k of Object.keys(v)) if (!ammessi.includes(k)) fail(`${where}: campo "${k}" sconosciuto (ammessi: ${ammessi.join(', ')}).`);
    if (typeof v['fornitore'] !== 'string' || !v['fornitore'].trim()) fail(`${where}.fornitore deve essere il nome del fornitore.`);
    const paese = v['paese'];
    if (paese !== undefined && !paeseIso(paese)) {
        fail(`${where}.paese "${String(paese)}" non è un codice paese ISO 3166-1 (es. "FR").`);
    }
    const garanzie = v['garanzie'];
    if (garanzie !== undefined && !GARANZIE.includes(garanzie as GaranziaTrasferimento)) {
        fail(`${where}.garanzie "${String(garanzie)}" non valida (${GARANZIE.join(' | ')}).`);
    }
    if (typeof paese === 'string' && !inSee(paese) && garanzie === undefined) {
        fail(`${where}: server fuori dallo Spazio economico europeo (${paese}) senza "garanzie" per il trasferimento (${GARANZIE.join(' | ')}).`);
    }
}

/** `Backup` di global-settings(.local).json: `Retention` = quante copie restano (lo stesso numero di `RETENTION` di `scripts/backup.sh`); `MaxDays`,
 *  facoltativo, = dopo quanti giorni al massimo una copia viene cancellata. Assente = `null`: nessuna frase sui backup. */
export function parseBackupProgetto(raw: unknown): BackupFatti | null {
    if (raw === undefined || raw === null) return null;
    const fail = (msg: string): never => { throw new Error(`[br1-engine] global-settings(.local).json: Backup${msg}`); };
    if (!isPlainObject(raw)) return fail(' deve essere un oggetto { Retention, MaxDays? }.');
    for (const k of Object.keys(raw)) if (k !== 'Retention' && k !== 'MaxDays') fail(`: campo "${k}" sconosciuto (ammessi: Retention, MaxDays).`);
    const r = raw['Retention'];
    if (!giorniValidi(r)) return fail(`.Retention deve essere un intero, da 1 a ${GIORNI_MAX} (quante copie restano).`);
    const max = raw['MaxDays'];
    if (max !== undefined && !giorniValidi(max)) return fail(`.MaxDays deve essere un intero di giorni, da 1 a ${GIORNI_MAX} (l'età massima di una copia).`);
    return { copie: r as number, ...(max !== undefined ? { maxGiorni: max as number } : {}) };
}

/** Valida il contenuto del file (già parsato) e lo restituisce tipizzato; lancia un errore che nomina il campo. */
export function parseHostingInfo(raw: unknown, source: string): HostingInfo {
    const fail = (msg: string): never => { throw new Error(`[br1-engine] ${source}: ${msg}`); };
    const onlyKeys = (o: Record<string, unknown>, keys: readonly string[], where: string) => {
        for (const k of Object.keys(o)) if (!keys.includes(k)) fail(`${where}: campo "${k}" sconosciuto (ammessi: ${keys.join(', ')}).`);
    };
    const fornitore = (v: unknown, where: string): void => { validaFornitore(v, where, fail); };
    const server = (o: Record<string, unknown>, prefix: string): void => {
        if (o['hosting'] !== undefined) fornitore(o['hosting'], `${prefix}hosting`);
        if (o['cdn'] !== undefined && o['cdn'] !== false) fornitore(o['cdn'], `${prefix}cdn`);
        if (o['reverseProxy'] !== undefined && typeof o['reverseProxy'] !== 'boolean') fail(`${prefix}reverseProxy deve essere true o false.`);
        const log = o['log'];
        if (log === undefined) return;
        if (!Array.isArray(log)) return fail(`${prefix}log deve essere un array.`);
        const tipi = new Set<unknown>();
        log.forEach((entry: unknown, i: number) => {
            const where = `${prefix}log[${i}]`;
            if (!isPlainObject(entry)) return fail(`${where} deve essere un oggetto { tipo, campi?, conservazioneGiorni?, ipAnonimizzato? }.`);
            onlyKeys(entry, ['tipo', 'campi', 'conservazioneGiorni', 'ipAnonimizzato'], where);
            if (!TIPI.includes(entry['tipo'] as TipoLog)) fail(`${where}.tipo "${String(entry['tipo'])}" non valido (${TIPI.join(' | ')}).`);
            if (tipi.has(entry['tipo'])) fail(`${where}: tipo "${String(entry['tipo'])}" già dichiarato.`);
            tipi.add(entry['tipo']);
            const giorni = entry['conservazioneGiorni'];
            if (giorni !== undefined && !giorniValidi(giorni)) fail(`${where}.conservazioneGiorni deve essere un intero di giorni, da 1 a ${GIORNI_MAX}.`);
            const campi = entry['campi'];
            if (campi !== undefined && (!Array.isArray(campi) || campi.some(c => !CAMPI.includes(c)) || new Set(campi).size !== campi.length)) {
                fail(`${where}.campi: valori ammessi, senza ripetizioni: ${CAMPI.join(', ')}.`);
            }
            if (entry['ipAnonimizzato'] !== undefined && typeof entry['ipAnonimizzato'] !== 'boolean') fail(`${where}.ipAnonimizzato deve essere true o false.`);
        });
    };

    if (!isPlainObject(raw)) return fail('deve contenere un oggetto JSON.');
    if (raw['terzi'] !== undefined) {
        fail('"terzi" non sta più nei fatti dell\'installazione: ogni servizio di terze parti è una voce di CONSENT_MAP ' +
            '(frontend/src/app/core/services/consent-registry.ts) con gli host in "csp", "provider", "providerCountry" e, fuori dallo SEE, ' +
            '"transferSafeguard" (i valori di "garanzie"). La base del collegamento la dà la categoria della voce. Togli "terzi" da questo file.');
    }
    onlyKeys(raw, CHIAVI_RADICE, 'radice');
    server(raw, '');
    if (raw['posta'] !== undefined) fornitore(raw['posta'], 'posta');
    if (raw['segnalazioni'] !== undefined) {
        validaFornitore(raw['segnalazioni'], 'segnalazioni', fail, ['conservazioneGiorni']);
        const giorni = (raw['segnalazioni'] as Record<string, unknown>)['conservazioneGiorni'];
        if (giorni !== undefined && !giorniValidi(giorni)) fail(`segnalazioni.conservazioneGiorni deve essere un intero di giorni, da 1 a ${GIORNI_MAX}.`);
    }
    if (raw['backend'] !== undefined) {
        if (!isPlainObject(raw['backend'])) return fail('backend deve essere un oggetto con gli stessi campi della radice (hosting, cdn, reverseProxy, log).');
        onlyKeys(raw['backend'], CHIAVI_SERVER, 'backend');
        server(raw['backend'], 'backend.');
    }
    // Solo i fatti che il testo usa: il risultato viaggia nella pagina (TransferState), e `$schema` o `cdn: false`
    // direbbero nel sorgente ciò che l'informativa non scrive.
    // Dei log applicativi il testo usa solo tipo e conservazione: campi e anonimizzazione dell'IP non escono di qui.
    const logEssenziale = (l: LogServer): LogServer => l.tipo === 'applicazione'
        ? { tipo: l.tipo, ...(l.conservazioneGiorni != null ? { conservazioneGiorni: l.conservazioneGiorni } : {}) }
        : l;
    const essenziale = (s: ServerInfo): ServerInfo => ({
        ...(s.hosting ? { hosting: s.hosting } : {}),
        ...(s.cdn ? { cdn: s.cdn } : {}),
        ...(s.reverseProxy ? { reverseProxy: true } : {}),
        ...(s.log?.length ? { log: s.log.map(logEssenziale) } : {}),
    });
    const info = raw as HostingInfo;
    return {
        ...essenziale(info),
        ...(info.backend ? { backend: essenziale(info.backend) } : {}),
        ...(info.posta ? { posta: info.posta } : {}),
        ...(info.segnalazioni ? { segnalazioni: info.segnalazioni } : {}),
    };
}

type Translate = (key: string, ...args: unknown[]) => string;

/** Log non applicativi (accessi/errori) del sito e del backend: quelli che "Dati di navigazione" e il
 *  riepilogo in cima usano per calcolare cosa salva il server e per quanto. */
function logsEssenziali(info: HostingInfo | null): readonly LogServer[] {
    return [...(info?.log ?? []), ...(info?.backend?.log ?? [])].filter(l => l.tipo !== 'applicazione');
}

/** Conservazione più breve e più lunga fra i log dichiarati con una durata (i log a rotazione non la dichiarano), o `null` senza durate. */
function rangeConservazione(logs: readonly LogServer[]): { min: number; max: number } | null {
    const giorni = logs.flatMap(l => l.conservazioneGiorni != null ? [l.conservazioneGiorni] : []);
    return giorni.length ? { min: Math.min(...giorni), max: Math.max(...giorni) } : null;
}

const unitaFmt = (lang: string, valore: number, unit: 'day' | 'week' | 'second' | 'minute' | 'hour') =>
    new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'long' }).format(valore);
const unitaGiorni = (g: number) => g >= 14 && g % 7 === 0 ? { valore: g / 7, unit: 'week' as const } : { valore: g, unit: 'day' as const };
export const giorniFmt = (lang: string, g: number) => { const { valore, unit } = unitaGiorni(g); return unitaFmt(lang, valore, unit); };
/** Estremo basso di un intervallo di durate: il solo numero se l'unità è la stessa dell'estremo alto ("da 4 a 10 settimane"). */
const giorniMinFmt = (lang: string, min: number, max: number) =>
    unitaGiorni(min).unit === unitaGiorni(max).unit ? new Intl.NumberFormat(lang).format(unitaGiorni(min).valore) : giorniFmt(lang, min);

/** Paese dei server di un fornitore, come frase (UE, SEE, o fuori con la base del trasferimento); vuota senza paese. */
export function luogoFornitore(f: FornitoreInfrastruttura, t: Translate, lang: string): string {
    if (!f.paese) return '';
    const nome = new Intl.DisplayNames(lang, { type: 'region' }).of(f.paese) ?? f.paese;
    if (UE.has(f.paese)) return t('navLuogoUe', nome);
    if (SEE_EXTRA_UE.has(f.paese)) return t('navLuogoSee', nome);
    const frase = t('navLuogoExtra', nome, t(f.garanzie === 'adeguatezza' ? 'navGaranziaAdeguatezza' : 'navGaranziaClausole'));
    return f.garanzie === 'adeguatezza' ? frase : `${frase} ${t('navCopiaClausole')}`;
}

/** «Quanto a <fornitore>: <luogo>»: la frase del luogo prosegue dopo i due punti, con la minuscola. */
export function luogoDelFornitore(t: Translate, lang: string, fornitore: string, luogo: string): string {
    return t('destLuogo', fornitore, luogo.charAt(0).toLocaleLowerCase(lang) + luogo.slice(1));
}

/** Sezione "Copie di sicurezza" della Privacy Policy, in Markdown (un paragrafo), dal fatto che il testo delle parti per funzione non può
 *  sapere: quante copie di backup restano. `null` senza `Backup` in global-settings: nessuna frase. */
export function renderInstallationDetails(facts: LegalFacts | null, t: Translate, lang: string): string | null {
    const backup = facts?.backup;
    if (!backup) return null;
    const frase = backup.maxGiorni != null ? t('instBackupMaxGiorni', backup.copie, giorniFmt(lang, backup.maxGiorni)) : t('instBackup', backup.copie);
    return `### ${t('instTitoloBackup')}\n\n${frase}`;
}

/** Servizi di terze parti con il fornitore fuori dallo Spazio economico europeo: la Privacy ne dichiara il trasferimento. Per un avviso
 *  all'avvio, mai per la pagina. */
export function terziFuoriSee(facts: LegalFacts | null): string[] {
    return (facts?.terzi?.servizi ?? []).filter(s => !inSee(s.paese)).map(s => s.host);
}

/** Fra quelli, i servizi che il sito contatta senza chiedere il consenso (base: legittimo interesse). Per un avviso all'avvio. */
export function terziFuoriSeeSenzaConsenso(facts: LegalFacts | null): string[] {
    return (facts?.terzi?.servizi ?? []).filter(s => !inSee(s.paese) && s.base === 'legittimo-interesse').map(s => s.host);
}

/** Sezione "Servizi di terze parti" della Privacy Policy, in Markdown, da `LegalFacts.terzi`: quali servizi esterni il sito può contattare e a che
 *  scopo (host e uso), o, se non ce n'è nessuno, che tutto arriva dal sito stesso; e se può chiedere posizione, fotocamera o microfono.
 *  `null` senza fatti (pagina non renderizzata dal server): niente affermazioni che non si possono verificare. */
export function renderThirdParties(facts: LegalFacts | null, t: Translate, lang: string): string | null {
    const terzi = facts?.terzi;
    if (!terzi) return null;
    const lista = (v: string[]) => joinList(lang, v);
    const servizi = terzi.servizi.map(s => `${s.host} (${lista(s.usi.map(u => t(`terziUso_${u}`)))})`);
    const permessi = terzi.permessi.map(p => t(`terziPermesso_${p}`));
    // Per ogni servizio: chi lo fornisce, dove ha i server (con la base del trasferimento fuori dallo SEE) e su che base il sito vi si collega.
    const dettagli = terzi.servizi.map(s => `- ${[
        t('terziFornitore', s.host, s.fornitore),
        luogoFornitore({ fornitore: s.fornitore, paese: s.paese, garanzie: s.garanzie }, t, lang),
        t(s.base === 'consenso' ? 'terziBaseConsenso' : 'terziBaseInteresse'),
    ].filter(Boolean).join(' ')}`);
    return [
        `### ${t('terziTitolo')}`,
        servizi.length ? t('terziPresenti', lista(servizi)) : t('terziAssenti'),
        ...(dettagli.length ? [dettagli.join('\n')] : []),
        permessi.length ? t('terziPermessi', lista(permessi)) : t('terziPermessiAssenti'),
    ].join('\n\n');
}

/** Sezione «Hosting e gestione tecnica» delle Note legali, in Markdown: chi ospita il sito (e le API, se altrove) con il paese dei server, dai fatti
 *  dell'installazione; senza fatti, una frase generica. Chiude con a chi segnalare problemi e vulnerabilità. */
export function renderHostingNote(facts: LegalFacts | null, t: Translate, lang: string): string {
    const info = facts?.installazione;
    const frasi = [
        info?.hosting ? t('noteHosting', info.hosting.fornitore) : t('noteHostingGenerico'),
        ...(info?.hosting ? [luogoFornitore(info.hosting, t, lang)] : []),
        ...(info?.backend?.hosting ? [t('noteHostingBackend', info.backend.hosting.fornitore), luogoFornitore(info.backend.hosting, t, lang)] : []),
        t('noteSegnalazioni'),
    ].filter(Boolean);
    return `## ${t('noteHostingTitolo')}\n\n${frasi.join(' ')}`;
}

/** Funzioni accese del sito che portano un destinatario in più (`environment.features` + `CONSENT_MAP`), lette dal chiamante:
 *  posta e segnalazioni (per nome se il file dei fatti le dichiara, altrimenti per categoria; mai per host); gli strumenti della Cookie Policy. */
/** `terzi`: servizi di terze parti nella Privacy o fornitori nella Cookie Policy (titolari autonomi, non responsabili); `cookiePolicy`: la pagina esiste. */
export interface DestinatariOpzioni { posta: boolean; segnalazioni: boolean; strumentiCookie: boolean; terzi: boolean; cookiePolicy: boolean }

/** `true` solo se i fatti sostengono che i dati restano nello Spazio economico europeo: hosting (e CDN, server delle API se dichiarato) con paese dichiarato dentro lo
 *  SEE; posta e segnalazioni, se accese, e ogni servizio esterno, solo con un fornitore dichiarato nello SEE; nessuno strumento di statistica o profilazione. */
function soloSee(facts: LegalFacts | null, opzioni: DestinatariOpzioni): boolean {
    const info = facts?.installazione;
    if (!facts?.terzi) return false; // fatti senza l'elenco dei servizi esterni: niente affermazioni
    const dentro = (f?: FornitoreInfrastruttura | false | null): boolean => !!f && !!f.paese && inSee(f.paese);
    const senzaOdentro = (f?: FornitoreInfrastruttura | false): boolean => !f || dentro(f);
    if (!dentro(info?.hosting) || !senzaOdentro(info?.cdn)) return false;
    // Un server delle API dichiarato è un altro server: senza il suo paese non si sa dove stanno i dati.
    if (info?.backend && (!dentro(info.backend.hosting) || !senzaOdentro(info.backend.cdn))) return false;
    // Posta e segnalazioni accese, o un servizio esterno, senza un paese dichiarato: non si sa dove vanno i dati.
    if (opzioni.posta && !dentro(info?.posta)) return false;
    if (opzioni.segnalazioni && !dentro(info?.segnalazioni)) return false;
    if (!facts.terzi.servizi.every(s => inSee(s.paese))) return false;
    return !opzioni.strumentiCookie;
}

/** Sezione "Destinatari" della Privacy Policy, in Markdown, scritta dai fatti: chi tratta i dati per conto del titolare è chi il sito
 *  dichiara (hosting, CDN, server delle API, per nome) più, a funzione accesa, il fornitore di posta e il servizio che riceve le segnalazioni
 *  (per nome e paese dei server se il file li dichiara, altrimenti per categoria); a parte, i fornitori di terze parti, titolari autonomi. Senza fatti d'installazione: "il fornitore che ospita il sito". Mai un fornitore che i fatti non nominano. */
export function renderRecipients(facts: LegalFacts | null, t: Translate, lang: string, opzioni: DestinatariOpzioni): string {
    const info = facts?.installazione;
    const posta = opzioni.posta ? info?.posta : undefined;
    const segnalazioni = opzioni.segnalazioni ? info?.segnalazioni : undefined;
    const chi = [
        info?.hosting ? t('destHosting', info.hosting.fornitore) : t('destGenerico'),
        ...(info?.cdn ? [t('destCdn', info.cdn.fornitore)] : []),
        ...(info?.backend?.hosting ? [t('destBackendHosting', info.backend.hosting.fornitore)] : []),
        ...(info?.backend?.cdn ? [t('destCdn', info.backend.cdn.fornitore)] : []),
        ...(opzioni.posta ? [posta ? t('destPostaFornitore', posta.fornitore) : t('destPosta')] : []),
        ...(opzioni.segnalazioni ? [segnalazioni ? t('destSegnalazioniFornitore', segnalazioni.fornitore) : t('destSegnalazioni')] : []),
    ];
    // Dove hanno i server posta e segnalazioni dichiarate (hosting e CDN lo dicono già i dati di navigazione): una riga per fornitore.
    const luoghi = [posta, segnalazioni].flatMap(f => {
        const luogo = f ? luogoFornitore(f, t, lang) : '';
        return f && luogo ? [luogoDelFornitore(t, lang, f.fornitore, luogo)] : [];
    });
    // I fornitori di terze parti non lavorano per conto del titolare: ricevono i dati come titolari autonomi (art. 26 GDPR per la sola raccolta).
    const terzi = opzioni.terzi ? [t('destTerziAutonomi', t(opzioni.cookiePolicy ? 'destTerziDoveCookie' : 'destTerziDove'))] : [];
    const testo = [t('destTesto', joinList(lang, chi)), ...luoghi, ...terzi].join(' ');
    return `## ${t('destTitolo')}\n\n${soloSee(facts, opzioni) ? `${testo}\n\n${t('destSee')}` : testo}`;
}

/** Riepilogo "in sintesi" della Privacy Policy, in linguaggio semplice: informativa a strati sulla stessa
 *  pagina, prima dell'intro. Usa solo i fatti che `renderNavigationData` spiega per esteso subito dopo
 *  (quali dati in breve, la conservazione dichiarata (intervallo se i log differiscono), se l'IP serve anche al rate limiting):
 *  mai un'affermazione che il resto della pagina non ripeta. Senza fatti d'installazione resta generico. */
export function renderNavigationSummary(facts: LegalFacts | null, t: Translate, lang: string): string {
    const logs = logsEssenziali(facts?.installazione ?? null);
    const range = rangeConservazione(logs);
    const limite = facts?.limiteRichiesteSecondi ?? null;
    // Un log senza durata (a rotazione, per dimensione) non ha un tetto in giorni: «per non più di N giorni» sarebbe falso,
    // quindi con uno solo di quelli il riepilogo resta per criterio, e il dettaglio subito sotto dice quale log ruota.
    const rotazione = logs.some(l => l.conservazioneGiorni == null);
    // Durate diverse fra i log (es. accessi 4 settimane, errori 10): il riepilogo dà l'intervallo, come il dettaglio.
    const conservazione = range == null || rotazione ? t('navSintesiConservazioneGenerica')
        : range.min !== range.max
            ? t('navSintesiConservazioneIntervallo', giorniMinFmt(lang, range.min, range.max), giorniFmt(lang, range.max))
            : t('navSintesiConservazione', giorniFmt(lang, range.max));
    return [
        t('navSintesi', conservazione),
        limite !== null ? t('navSintesiLimite') : '',
        t('navSintesiDettagli'),
    ].filter(Boolean).join(' ');
}

/** Parte della Privacy Policy generata dall'Engine, in Markdown: ambito (il sito coperto) e sezione "Dati
 *  di navigazione", dai fatti di installazione e configurazione e dalle chiavi `nav*` di `basic.*.json`.
 *  Senza fatti d'installazione: elenco dei dati tipico e conservazione per criterio. */
export function renderNavigationData(facts: LegalFacts | null, t: Translate, lang: string): string {
    const info = facts?.installazione ?? null;
    const list = (items: string[]) => joinList(lang, items);
    const secondi = (s: number) => s % 3600 === 0 ? unitaFmt(lang, s / 3600, 'hour') : s % 60 === 0 ? unitaFmt(lang, s / 60, 'minute') : unitaFmt(lang, s, 'second');
    const giorni = (g: number) => giorniFmt(lang, g);
    const luogo = (f: FornitoreInfrastruttura) => luogoFornitore(f, t, lang);
    const chiaveLog: Record<TipoLog, string> = { accessi: 'navLogAccessi', errori: 'navLogErrori', applicazione: 'navLogApplicazione' };
    // Log con la stessa conservazione (stessa durata, o entrambi a rotazione) si nominano insieme, con la
    // frase di durata una volta sola, invece di ripeterla per ogni tipo: una formulazione unitaria, non un
    // elenco di frasi quasi identiche.
    const raggruppaConservazione = (log: readonly LogServer[]): string[] => {
        const gruppi = new Map<string, TipoLog[]>();
        for (const l of log) {
            const chiave = l.conservazioneGiorni != null ? `g${l.conservazioneGiorni}` : 'rotazione';
            (gruppi.get(chiave) ?? gruppi.set(chiave, []).get(chiave)!).push(l.tipo);
        }
        return [...gruppi.entries()].map(([chiave, tipi]) => {
            const durata = chiave === 'rotazione' ? t('navLogRotazione') : t('navLogDurata', giorni(Number(chiave.slice(1))));
            return `${list(tipi.map(tp => t(chiaveLog[tp])))} ${durata}`;
        });
    };
    /** Conservazione, hosting e CDN di un server, come paragrafi: ogni fornitore con la frase sul paese dei suoi server. */
    const voci = (s: ServerInfo, criterio: boolean, backend = false): string[] => [
        ...(s.log?.length
            ? [t(backend ? 'navConservazioneBackend' : 'navConservazione', list(raggruppaConservazione(s.log)))]
            : criterio ? [t('navConservazioneCriterio')] : []),
        ...[
            s.hosting ? [t(backend ? 'navHostingBackend' : 'navHosting', s.hosting.fornitore), luogo(s.hosting)] : [],
            s.cdn ? [t(backend ? 'navCdnBackend' : 'navCdn', s.cdn.fornitore), luogo(s.cdn)] : [],
        ].map(frasi => frasi.filter(Boolean).join(' ')).filter(Boolean),
    ];

    // Dati salvati: quelli dichiarati dai log del sito, o l'elenco tipico del Garante.
    const logs = logsEssenziali(info);
    const dichiarati = new Set(logs.flatMap(l => l.campi ?? []));
    // "IP reso anonimo" solo se lo è in ogni log che l'IP lo salva (senza `campi` = elenco generico, IP compreso).
    const conIp = logs.filter(l => !l.campi || l.campi.includes('ip'));
    const anonimo = conIp.length > 0 && conIp.every(l => l.ipAnonimizzato);
    // "IP registrato per intero" solo se il file lo dichiara (`ipAnonimizzato: false`) in ogni log che lo salva: l'assenza del campo non è un'affermazione.
    const intero = !anonimo && conIp.length > 0 && conIp.every(l => l.ipAnonimizzato === false);
    const campo = (c: CampoLog) => t(c === 'ip' && anonimo ? 'navCampoIpAnonimo' : c === 'ip' && intero ? 'navCampoIpIntero' : `navCampo${c[0].toUpperCase()}${c.slice(1)}`);
    const dati = dichiarati.size > 0
        ? list(CAMPI.filter(c => dichiarati.has(c)).map(campo))
        : list([...(['ip', 'url', 'dataOra', 'metodo', 'dimensione', 'stato'] as CampoLog[]).map(campo), t('navCampiAltri')]);
    // Un log che salva meno dell'unione (es. gli errori solo IP, orario, URL e referrer) lo dice: altrimenti l'elenco sembra valere per ogni log.
    const soloQuesti = [...new Map(logs
        .filter((l): l is LogServer & { campi: readonly CampoLog[] } => !!l.campi && l.campi.length > 0 && l.campi.length < dichiarati.size && (l.tipo === 'accessi' || l.tipo === 'errori'))
        .map(l => [`${l.tipo}:${l.campi.join()}`, t(l.tipo === 'errori' ? 'navCampiSoloErrori' : 'navCampiSoloAccessi', list(CAMPI.filter(c => l.campi.includes(c)).map(campo)))])).values()];

    const limite = facts?.limiteRichiesteSecondi ?? null;
    // Perché, chi li registra, per quanto l'IP resta in memoria per il limite di richieste.
    const finalita = [
        t('navFinalita'),
        info?.reverseProxy ? t('navReverseProxy') : '',
        limite !== null ? t('navLimite', secondi(limite)) : '',
    ].filter(Boolean).join(' ');

    const backend = info?.backend;
    // Un URL del sito malformato (senza schema) toglie solo la frase sull'ambito, non la pagina.
    const host = tryParseUrl(facts?.sito)?.host ?? null;

    const parti = [
        ...(host ? [t('navAmbito', `[${host}](${facts!.sito})`)] : []),
        `## ${t('navSezione')}`,
        `### ${t('navTitolo')}`,
        [t('navAcquisizione'), t('navCategoria', dati), ...soloQuesti].join(' '),
        finalita,
        t('navBaseGiuridica'),
        ...voci(info ?? {}, true),
        ...(backend ? [
            [t('navBackend'), backend.reverseProxy ? t('navBackendReverseProxy') : ''].filter(Boolean).join(' '),
            ...voci(backend, false, true),
        ] : []),
    ];
    return parti.join('\n\n');
}
