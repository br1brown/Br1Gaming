import { ConsentCategory, CONSENT_CSP_DIRECTIVES, type ConsentCspDirective, type ConsentEntry } from '../services/cookie/cookie-type';
import { GARANZIE, inSee, paeseIso, type BaseTerzo, type ServizioTerzo, type UsoTerzi } from './hosting-info';
import { isPlainObject } from '../utils/object';
import { tryParseUrl } from '../utils/url-parse';
import { fornitoreEmbedDiHost } from './embed-consent';

/** Gli host di terzi del registro del consenso (`CONSENT_MAP`), in un posto solo: la loro validazione (al build, da `buildSite`), le
 *  aggiunte alla Content-Security-Policy (server SSR), i servizi di terze parti della Privacy e la copertura del frame di un embed.
 *  Funzioni pure, senza Angular. */

type ConsentMapLike = Readonly<Record<string, ConsentEntry>>;

/** `https://host` o `https://*.dominio` (`wss://` per un WebSocket): un nome host con almeno un punto, senza porta, percorso, query né maiuscole. */
const SORGENTE = /^(?:https|wss):\/\/(\*\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
/** I campi che hanno senso solo con un'archiviazione: su una voce `storage: 'none'` sono un errore. */
const SOLO_ARCHIVIAZIONE = ['valueType', 'match', 'rawName', 'durationKey'] as const;

const hostDi = (sorgente: string): string => sorgente.slice(sorgente.indexOf('://') + 3);
const baseDi = (category: ConsentCategory): BaseTerzo => category === ConsentCategory.Technical ? 'legittimo-interesse' : 'consenso';

/** Le direttive e gli host dichiarati da una voce (solo quelli ben formati). */
function cspDi(entry: ConsentEntry): [ConsentCspDirective, string[]][] {
    if (!isPlainObject(entry.csp)) return [];
    return Object.entries(entry.csp)
        .filter(([d, v]) => Object.hasOwn(CONSENT_CSP_DIRECTIVES, d) && Array.isArray(v))
        .map(([d, v]) => [d as ConsentCspDirective, (v as unknown[]).filter((x): x is string => typeof x === 'string' && SORGENTE.test(x))]);
}

/** Gli errori del registro, uno per riga (vuoto = valido): direttive o sorgenti `csp` fuori forma, una voce con host senza fornitore o senza
 *  paese dei server, un paese fuori dallo Spazio economico europeo senza garanzie, una voce `storage: 'none'` senza host o con campi che
 *  valgono solo per l'archiviazione, e lo stesso host dichiarato da due voci con fornitore, paese, garanzie o base diversi. */
export function consentMapErrors(map: ConsentMapLike): string[] {
    const errori: string[] = [];
    const perHost = new Map<string, { key: string; firma: string }>();
    for (const [key, entry] of Object.entries(map)) {
        const where = `CONSENT_MAP["${key}"]`;
        const e = entry as ConsentEntry & Record<string, unknown>;
        const hosts: string[] = [];
        if (e.csp !== undefined) {
            if (!isPlainObject(e.csp)) errori.push(`${where}.csp deve essere un oggetto { "<direttiva>": ["https://host"] }.`);
            else for (const [direttiva, sorgenti] of Object.entries(e.csp)) {
                if (!Object.hasOwn(CONSENT_CSP_DIRECTIVES, direttiva)) {
                    errori.push(`${where}.csp: direttiva "${direttiva}" non ammessa (ammesse: ${Object.keys(CONSENT_CSP_DIRECTIVES).join(', ')}).`);
                    continue;
                }
                if (!Array.isArray(sorgenti) || sorgenti.length === 0) {
                    errori.push(`${where}.csp["${direttiva}"] deve essere un elenco non vuoto di sorgenti "https://host".`);
                    continue;
                }
                for (const s of sorgenti) {
                    if (typeof s === 'string' && s.startsWith('wss://') && direttiva !== 'connect-src') {
                        errori.push(`${where}.csp["${direttiva}"]: "${s}" è un WebSocket, e va in "connect-src".`);
                    } else if (typeof s === 'string' && SORGENTE.test(s)) hosts.push(hostDi(s));
                    else errori.push(`${where}.csp["${direttiva}"]: "${String(s)}" non valida. Solo "https://host" o "https://*.dominio" (in connect-src anche "wss://host"), ` +
                        'in minuscolo, senza porta né percorso: niente parole chiave (\'self\', \'unsafe-inline\'…), schemi nudi (https:) o "*".');
                }
            }
            if (!e.provider?.trim()) errori.push(`${where}: con "csp" serve "provider", la ragione sociale di chi fornisce il servizio.`);
            if (e.providerCountry === undefined) {
                errori.push(`${where}: con "csp" serve "providerCountry", il paese dei server del fornitore (ISO 3166-1, es. "US"): ` +
                    'la Privacy e la Cookie Policy dicono dove vanno i dati.');
            }
        }
        if (e.storage === 'none') {
            if (hosts.length === 0) errori.push(`${where}: storage "none" è solo un collegamento a un servizio di terzi: servono gli host in "csp".`);
            for (const campo of SOLO_ARCHIVIAZIONE) {
                if (e[campo] !== undefined) errori.push(`${where}: "${campo}" vale solo per una voce che scrive sul dispositivo, non con storage "none".`);
            }
        }
        // Un cookie che non scrive il sito (la famiglia di un SDK di terzi, un nome «vero» scritto da altri) dura quanto decide chi lo
        // scrive: senza `durationKey` la Cookie Policy direbbe «1 anno», che vale solo per i cookie scritti da `consent.set`.
        if ((e.storage === undefined || e.storage === 'cookie') && (e.match === 'prefix' || e.rawName === true) && !e.durationKey) {
            errori.push(`${where}: un cookie con ${e.match === 'prefix' ? 'match "prefix"' : 'rawName'} lo scrive qualcun altro (un SDK, il server): ` +
                'serve "durationKey", la chiave i18n della sua durata vera (dall\'informativa di chi lo scrive), o la Cookie Policy ne inventerebbe una.');
        }
        if (e.providerCountry !== undefined) {
            if (!paeseIso(e.providerCountry)) errori.push(`${where}.providerCountry "${String(e.providerCountry)}" non è un codice paese ISO 3166-1 (es. "FR", "US").`);
            else if (!inSee(e.providerCountry) && e.transferSafeguard === undefined) {
                errori.push(`${where}: server fuori dallo Spazio economico europeo (${e.providerCountry}) senza "transferSafeguard" ` +
                    `(${GARANZIE.join(' | ')}): la Privacy deve dire su che base i dati escono dallo SEE.`);
            }
        }
        const conservazione = e.providerRetentionMonths;
        if (conservazione === 'non-indicata') {
            if (tryParseUrl(e.providerUrl)?.protocol !== 'https:') {
                errori.push(`${where}: providerRetentionMonths "non-indicata" rimanda all'informativa del fornitore: serve "providerUrl", un indirizzo https.`);
            }
        } else if (conservazione !== undefined && !(Number.isInteger(conservazione) && conservazione >= 1 && conservazione <= 120)) {
            errori.push(`${where}.providerRetentionMonths deve essere un intero di mesi, da 1 a 120, o "non-indicata".`);
        }
        if (e.provider?.trim() && conservazione === undefined && (e.category === ConsentCategory.Analytics || e.category === ConsentCategory.Profiling)) {
            errori.push(`${where}: una voce di statistica o profilazione di un fornitore terzo vuole "providerRetentionMonths", per quanti mesi il ` +
                'fornitore conserva i dati che raccoglie (es. 14 per Google Analytics, come impostato nella sua proprietà): l\'art. 13 GDPR chiede il periodo. ' +
                'Se il fornitore non lo pubblica, "non-indicata" con "providerUrl" verso la sua informativa.');
        }
        if (e.transferSafeguard !== undefined && !GARANZIE.includes(e.transferSafeguard)) {
            errori.push(`${where}.transferSafeguard "${String(e.transferSafeguard)}" non valida (${GARANZIE.join(' | ')}).`);
        }
        if ((e.providerCountry !== undefined || e.transferSafeguard !== undefined || e.providerUrl !== undefined) && !e.provider?.trim()) {
            errori.push(`${where}: providerCountry, transferSafeguard e providerUrl descrivono un fornitore: serve "provider".`);
        }
        // L'host di un player di serie ha i fatti del suo fornitore, quelli dell'Engine: scritti a mano divergono alla prima modifica.
        for (const host of new Set(hosts)) {
            const preset = fornitoreEmbedDiHost(host);
            if (!preset) continue;
            const [nome, f] = preset;
            if (e.provider !== f.provider || e.providerUrl !== f.providerUrl || e.providerCountry !== f.providerCountry
                || e.transferSafeguard !== f.transferSafeguard || e.providerRetentionMonths !== f.providerRetentionMonths) {
                errori.push(`${where}: ${host} è il player di ${nome}, e fornitore, paese, garanzia, conservazione e informativa li dà l'Engine: ` +
                    `scrivi la voce come embedConsent('${nome}', { … }) (core/engine/legal/embed-consent.ts).`);
            }
        }
        // Lo stesso host in due voci: la Privacy ne scrive una riga sola, quindi fornitore, paese, garanzie e base devono coincidere.
        const firma = [e.provider ?? '', e.providerCountry ?? '', e.transferSafeguard ?? '', baseDi(e.category)].join('|');
        for (const host of new Set(hosts)) {
            const prima = perHost.get(host);
            if (!prima) perHost.set(host, { key, firma });
            else if (prima.firma !== firma) {
                errori.push(`${where}: l'host ${host} è anche in CONSENT_MAP["${prima.key}"] con un altro fornitore, paese, ` +
                    'garanzie o base (Technical in una, a consenso nell\'altra): un host ha un fornitore solo, e si contatta o subito o dopo il consenso.');
            }
        }
    }
    return errori;
}

/** Ferma il build (e l'avvio) se il registro non è valido, con tutti gli errori. */
export function assertConsentMap(map: ConsentMapLike): void {
    const errori = consentMapErrors(map);
    if (errori.length) {
        throw new Error(`[SiteBuilder] CONSENT_MAP (core/services/consent-registry.ts) non valida:\n${errori.map(e => `  - ${e}`).join('\n')}`);
    }
}

/** Le aggiunte alla Content-Security-Policy dalle voci del registro: per direttiva, le sorgenti `https://…` di tutte le voci. Una sorgente
 *  di `style-src` va anche in `style-src-elem`: la CSP del template dichiara `style-src-elem`, e il browser per un `<link>` o uno `<style>`
 *  guarda solo quella. */
export function consentMapCsp(map: ConsentMapLike): Record<string, string[]> {
    const csp: Record<string, string[]> = {};
    const aggiungi = (direttiva: string, sorgenti: readonly string[]): void => {
        const elenco = csp[direttiva] ??= [];
        for (const s of sorgenti) if (!elenco.includes(s)) elenco.push(s);
    };
    for (const entry of Object.values(map)) {
        for (const [direttiva, sorgenti] of cspDi(entry)) {
            aggiungi(direttiva, sorgenti);
            if (direttiva === 'style-src') aggiungi('style-src-elem', sorgenti);
        }
    }
    return csp;
}

/** I servizi di terze parti della Privacy, uno per host nell'ordine del registro: usi dalle direttive di tutte le voci che lo dichiarano,
 *  fornitore, paese e garanzie dalla prima, base dalla categoria (`Technical` = legittimo interesse, le altre = consenso). Il registro è
 *  già validato (`assertConsentMap`): una voce con host ha fornitore e paese. */
export function consentMapThirdParties(map: ConsentMapLike): ServizioTerzo[] {
    const perHost = new Map<string, ServizioTerzo>();
    for (const entry of Object.values(map)) {
        for (const [direttiva, sorgenti] of cspDi(entry)) {
            const uso: UsoTerzi = CONSENT_CSP_DIRECTIVES[direttiva];
            for (const host of sorgenti.map(hostDi)) {
                let servizio = perHost.get(host);
                if (!servizio) {
                    servizio = {
                        host, usi: [], fornitore: entry.provider ?? '', paese: entry.providerCountry ?? '',
                        ...(entry.transferSafeguard ? { garanzie: entry.transferSafeguard } : {}),
                        base: baseDi(entry.category),
                    };
                    perHost.set(host, servizio);
                }
                if (!servizio.usi.includes(uso)) servizio.usi.push(uso);
            }
        }
    }
    return [...perHost.values()];
}

/** Un host della CSP (`www.esempio.it`, `*.esempio.it`) ammette `hostname`: uguale, o un sottodominio per `*.` (non il dominio nudo). */
export function hostAmmesso(host: string, hostname: string): boolean {
    const h = hostname.toLowerCase();
    return host.startsWith('*.') ? h.endsWith(host.slice(1)) : host === h;
}

/** Le voci date dichiarano in `frame-src` l'host di un frame: l'embed è coperto dalla mappatura (fornitore, paese, base). */
export function entriesCoverFrame(entries: readonly ConsentEntry[], hostname: string): boolean {
    return entries.some(e => (e.csp?.['frame-src'] ?? []).some(s => SORGENTE.test(s) && hostAmmesso(hostDi(s), hostname)));
}
