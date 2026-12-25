// =============================================================================
// br1-config.mjs — La parte JSON della configurazione, per scripts/lib/br1-config.sh (che resta il solo chiamante).
//
// Un comando per riga di lavoro: bash decide quando chiamarli e cosa farne (variabili d'ambiente, permessi dei file,
// Docker), qui si leggono e si scrivono i JSON. Si lancia con la working directory sulla root del progetto: i file
// (global-settings.json, il .local, security-headers.json) si cercano lì.
//
//   node br1-config.mjs project-name                nome del progetto Docker
//   node br1-config.mjs ensure-local                crea global-settings.local.json coi segreti generati
//   node br1-config.mjs merge <file-effettivo>      fonde base e .local, valida, scrive il file effettivo
//   node br1-config.mjs check-settings              chiavi sconosciute e segreti nel file base (lo chiama anche generate:statics)
//   node br1-config.mjs env <file-effettivo>        le variabili per Docker Compose, una riga NOME=valore
//   node br1-config.mjs fingerprints <file-effettivo>   le due impronte dei file montati, separate da uno spazio
//   node br1-config.mjs project-json                sezioni di progetto del file base, minificate
//   node br1-config.mjs content-warnings            promemoria di pre-lancio, una riga ciascuno
//   node br1-config.mjs check-secrets <file-effettivo>  segreti, funzioni accese e fatti dell'installazione: un errore per riga su stderr, esce con 1 se ce ne sono
//   node br1-config.mjs mailer-state <file-effettivo>   "on|off json|nojson"
//
// Gli errori di configurazione escono su stderr con il prefisso [br1-config] e codice 1.
// =============================================================================

import { readFileSync, writeFileSync, existsSync, chmodSync, statSync, readdirSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { resolve, join } from 'node:path';

const BASE = 'global-settings.json';
const LOCAL = 'global-settings.local.json';

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fail = msg => { console.error('[br1-config] ' + msg); process.exit(1); };
// Il BOM di un editor Windows si toglie, come fanno il backend e il build del frontend.
const readJson = file => JSON.parse(readFileSync(file, 'utf-8').replace(/^\uFEFF/, ''));
const b64 = n => randomBytes(n).toString('base64');

// Merge profondo: gli oggetti si fondono chiave per chiave, tutto il resto (array compresi) si sostituisce.
const merge = (a, b) => {
    if (!isObj(a) || !isObj(b)) return b === undefined ? a : b;
    const o = { ...a };
    for (const k of Object.keys(b)) o[k] = isObj(o[k]) && isObj(b[k]) ? merge(o[k], b[k]) : b[k];
    return o;
};

// ── project-name ─────────────────────────────────────────────────────────────
// Slug di project.name più "-<deploy-istanza>" del .local, se c'è.
function projectName() {
    const base = readJson(BASE);
    const local = existsSync(LOCAL) ? readJson(LOCAL) : {};
    if (Object.keys(base).some(k => k.toLowerCase() === 'deploy-istanza'))
        fail('deploy-istanza sta in global-settings.json: va solo in global-settings.local.json, una per installazione (nel file base rinominerebbe tutte le installazioni del progetto).');
    // Grafia esatta: un 'Deploy-Istanza' ignorato darebbe a questa installazione il nome di un'altra, e il deploy la sovrascriverebbe.
    const scritta = Object.keys(local ?? {}).find(k => k.toLowerCase() === 'deploy-istanza' && k !== 'deploy-istanza');
    if (scritta) fail(scritta + ' nel .local: si scrive deploy-istanza, tutto minuscolo.');
    const istanza = local?.['deploy-istanza'];
    if (istanza !== undefined && (typeof istanza !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(istanza)))
        fail('deploy-istanza=' + JSON.stringify(istanza) + ' non valida: minuscole, cifre e trattini (es. "prova", "staging-2").');
    // Un nome senza lettere latine né cifre dà uno slug vuoto: 'app', come toSlug di setup.mjs.
    const slug = String(base.project?.name || 'app').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
    process.stdout.write(istanza ? slug + '-' + istanza : slug);
}

// ── ensure-local ─────────────────────────────────────────────────────────────
// Scrive global-settings.local.json: chiavi generate, frontend.hostname vuoto (è una scelta dell'ambiente, e vuoto
// ferma il deploy finché non la si fa), nessuna sezione Mail.
function ensureLocal() {
    const cfg = {
        '$schema': './global-settings.schema.json',
        _nota: 'Creato in automatico alla pubblicazione: le CHIAVI sono già generate. DEVI impostare frontend.hostname (il tuo dominio) — finché è vuoto il deploy si ferma di proposito (niente dominio reale, niente 421). Cambia frontend.port se hai altri progetti sulla stessa VPS. Per l\'invio email aggiungi una sezione Mail e accendi Features.Mail in global-settings.json.',
        frontend: { hostname: '', port: 3000 },
        backend: { public: false, publicPort: null },
        Security: {
            ApiConfig: { Keys: [b64(32)] },
            CorsOrigins: [],
            BehindProxy: true,
            Token: { SecretKey: b64(48) },
        },
    };
    // 0600: contiene i segreti. Il file effettivo montato nei container è 0640, leggibile dal gruppo che
    // docker-compose.yml dà agli utenti dei container.
    writeFileSync(LOCAL, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
}

// ── check-settings ───────────────────────────────────────────────────────────
// Una chiave sbagliata non la legge nessuno: `Featuers` spegne il login senza dirlo. Dentro una sezione dello schema è sbagliata ogni
// chiave che lo schema non ha; alla radice solo il refuso di una sezione nota, perché una sezione con un nome suo può essere del
// progetto (`GetSection("PaymentProvider")` nel backend). Nel file base ferma tutto; nel
// .local, che sta sui server e git non lo vede, è un avviso. Un segreto nel file base finisce nella storia di git: si ferma prima.
// Senza lo schema accanto (una cartella di rilascio che non lo porta) resta il solo controllo dei segreti.
const SCHEMA = 'global-settings.schema.json';
const SECRETS = [['Security', 'Token', 'SecretKey'], ['Security', 'ApiConfig', 'Keys'], ['Mail', 'Password'], ['ErrorReporting', 'WebhookUrl']];

/** Distanza di Levenshtein, senza maiuscole: quante lettere cambiare per passare da `a` a `b`. */
function distance(a, b) {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()];
    let row = Array.from({ length: y.length + 1 }, (_, i) => i);
    for (let i = 1; i <= x.length; i++) {
        const next = [i];
        for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
        row = next;
    }
    return row[y.length];
}

function unknownKeys(value, schema, path = '') {
    if (!isObj(value) || !isObj(schema?.properties)) return [];
    return Object.keys(value).flatMap(key => {
        if (Object.hasOwn(schema.properties, key)) return unknownKeys(value[key], schema.properties[key], path + key + '.');
        if (schema.additionalProperties !== false) return [];
        // Due lettere di differenza, una sola per i nomi corti: `Media` e `Meta` restano due sezioni diverse.
        const similar = Object.keys(schema.properties).find(k => distance(k, key) <= (Math.min(k.length, key.length) > 5 ? 2 : 1));
        if (!path && !similar) return [];
        return [path + key + (similar ? ' (si scrive ' + similar + ')' : ' (chiavi: ' + Object.keys(schema.properties).filter(k => !/^[$_]/.test(k)).join(', ') + ')')];
    });
}

function checkSettings() {
    const base = readJson(BASE);
    const written = SECRETS.filter(path => { const v = path.reduce((o, k) => o?.[k], base); return Array.isArray(v) ? v.length > 0 : Boolean(v); });
    if (written.length) fail(written.map(p => p.join('.')).join(', ') + ' in ' + BASE + ': è un segreto e il file va in git. Spostalo in ' + LOCAL + '; se l\'hai già pubblicato, generane uno nuovo.');
    if (!existsSync(SCHEMA)) return;
    const schema = readJson(SCHEMA);
    const unknown = unknownKeys(base, schema);
    if (unknown.length) fail('chiavi sconosciute in ' + BASE + ', che nessuno leggerebbe: ' + unknown.join('; ') + '. Un valore del progetto va in Custom, o in una sezione con un nome suo.');
    const local = existsSync(LOCAL) ? unknownKeys(readJson(LOCAL), schema) : [];
    if (local.length) console.error('[br1-config] Avviso: chiavi sconosciute in ' + LOCAL + ', che nessuno legge: ' + local.join('; ') + '.');
}

// ── merge ────────────────────────────────────────────────────────────────────

// Backup (quante copie di sicurezza restano e per quanti giorni): le regole di global-settings.schema.json, controllate
// qui perché decidono cosa backup.sh cancella e cosa scrive la Privacy Policy. Il preflight di un deploy parziale avvia
// un lato solo: un valore sbagliato che solo l'altro lato legge lo fermerebbe al riallineamento.
function checkBackup(cfg) {
    // Grafia esatta: script e frontend leggono `Backup`; un `backup` resterebbe non letto, e il deploy smetterebbe in
    // silenzio di fare le copie.
    const scritta = Object.keys(cfg).find(k => k.toLowerCase() === 'backup' && k !== 'Backup');
    if (scritta) fail('chiave ' + JSON.stringify(scritta) + ' in global-settings(.local).json: si scrive Backup, con queste maiuscole.');
    const backup = cfg.Backup;
    if (backup === undefined) return;
    if (!isObj(backup)) fail('Backup in global-settings(.local).json deve essere un oggetto { Retention, MaxDays }.');
    for (const k of Object.keys(backup))
        if (k !== 'Retention' && k !== 'MaxDays')
            fail('chiave Backup.' + k + ' non ammessa in global-settings(.local).json. In Backup solo Retention e MaxDays, con queste maiuscole.');
    const days = (key, required) => {
        const v = backup[key];
        if (v === undefined) { if (required) fail('Backup.' + key + ' manca in global-settings(.local).json (un numero intero da 1 a 3650).'); return; }
        if (!Number.isInteger(v) || v < 1 || v > 3650)
            fail('Backup.' + key + '=' + JSON.stringify(v) + ' in global-settings(.local).json non valido: un numero intero da 1 a 3650, senza virgolette.');
    };
    days('Retention', true);
    days('MaxDays', false);
}

// Config EFFETTIVA = global-settings.json + .local (merge profondo, array sostituiti). Senza .local (CI, primo avvio)
// genera valori usa-e-getta: ApiKey sempre, e la configurazione delle funzioni accese in Features. Così git resta senza
// segreti e lo stack parte comunque.
function mergeConfig(effective) {
    checkSettings();
    // data-policy(.local).json non si legge: un file rimasto avrebbe un Backup che nessuno applica più.
    for (const f of ['data-policy.json', 'data-policy.local.json'])
        if (existsSync(f))
            fail(f + ' non si usa: Backup sta in global-settings.json (o in global-settings.local.json per un server). Sposta lì il blocco Backup, se c\'è, e cancella ' + f + '.');
    let cfg = readJson(BASE);
    if (existsSync(LOCAL)) {
        const local = readJson(LOCAL);
        // Le sezioni che il build del frontend legge dal solo file base: nel .local, frontend compilato e server si dividerebbero.
        for (const section of ['project', 'Localization', 'site', 'Features', 'Api'])
            if (isObj(local) && Object.keys(local).some(k => k.toLowerCase() === section.toLowerCase()))
                fail(section + ' sta in global-settings.local.json: va solo in global-settings.json.');
        cfg = merge(cfg, local);
    }
    checkBackup(cfg);
    // Chiavi che differiscono solo per le maiuscole nello stesso oggetto: .NET legge la configurazione senza
    // distinguerle e si fermerebbe all'avvio con un errore di chiave duplicata.
    const caseDup = (o, path) => {
        if (!isObj(o)) return;
        const seen = new Map();
        for (const k of Object.keys(o)) {
            const lk = k.toLowerCase();
            if (seen.has(lk)) fail('chiavi ' + path + seen.get(lk) + ' e ' + path + k + ' differiscono solo per le maiuscole (base + .local): il backend non le distingue. Tienine una sola, con la grafia di global-settings.json.');
            seen.set(lk, k);
            caseDup(o[k], path + k + '.');
        }
    };
    // ApiKey effimero se assente: backend e SSR devono averne uno coincidente (montano lo stesso file), altrimenti il
    // frontend va in crash all'avvio (assertRequiredEnv su Security.ApiConfig.Keys[0]).
    cfg.Security = isObj(cfg.Security) ? cfg.Security : {};
    cfg.Security.ApiConfig = isObj(cfg.Security.ApiConfig) ? cfg.Security.ApiConfig : {};
    const keys = cfg.Security.ApiConfig.Keys;
    if (!Array.isArray(keys) || keys.length === 0 || !keys[0])
        cfg.Security.ApiConfig.Keys = [b64(32)];
    // Senza .local (CI, primo avvio) le funzioni dichiarate in Features non hanno la loro configurazione e il backend
    // non partirebbe: valori usa-e-getta, come l'ApiKey. Mail e webhook puntano a indirizzi che non consegnano nulla.
    // Al deploy .local esiste sempre (ensure-local) e qui non si tocca.
    if (!existsSync(LOCAL)) {
        const f = isObj(cfg.Features) ? cfg.Features : {};
        if ((f.Login || f.PublicLogin) && !cfg.Security.Token?.SecretKey)
            cfg.Security.Token = { ...(cfg.Security.Token || {}), SecretKey: b64(48) };
        if (f.Mail && !(cfg.Mail?.Host && cfg.Mail?.FromAddress))
            cfg.Mail = { ...(cfg.Mail || {}), Host: '127.0.0.1', FromAddress: 'ci@example.invalid' };
        if (f.ErrorReporting && !cfg.ErrorReporting?.WebhookUrl)
            cfg.ErrorReporting = { ...(cfg.ErrorReporting || {}), WebhookUrl: 'http://127.0.0.1:9/ci' };
    }
    // Dopo le chiavi aggiunte sopra: un 'security' minuscolo nel .local accanto al 'Security' creato qui è un doppione.
    caseDup(cfg, '');
    // frontend.bind / backend.bind finiscono nel mapping delle porte di docker-compose.yml: solo un IPv4.
    const ipv4 = v => typeof v === 'string' && /^\d{1,3}(\.\d{1,3}){3}$/.test(v) && v.split('.').every(n => Number(n) <= 255);
    for (const side of ['frontend', 'backend']) {
        const b = isObj(cfg[side]) ? cfg[side].bind : undefined;
        if (b !== undefined && b !== null && b !== '' && !ipv4(b))
            fail(side + '.bind=' + JSON.stringify(b) + ' non valido: un indirizzo IPv4, es. "127.0.0.1" (solo da questa macchina) o "0.0.0.0" (da ogni interfaccia).');
    }
    // Contiene i segreti: mai leggibile da tutti, nemmeno per un istante (un file già presente si stringe prima di
    // riscriverlo). Gruppo e 0640 per i container li mette br1_protect_config_files.
    if (existsSync(effective)) chmodSync(effective, 0o600);
    writeFileSync(effective, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
}

// ── env ──────────────────────────────────────────────────────────────────────
// Le variabili per Docker Compose, una riga NOME=valore ciascuna, dal file effettivo.
function envVars(effective) {
    const s = readJson(effective);
    const h = (s.frontend?.hostname || '').trim();
    // Un dominio nudo: con lo schema o una barra FRONTEND_BASE_URL diventerebbe «https://https://…» e il deploy
    // riuscirebbe lo stesso, con un sito che rifiuta il suo dominio.
    if (h && !/^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(h)) {
        fail(`frontend.hostname "${h}" non è un dominio: scrivilo senza https://, senza porta e senza barre (es. "miodominio.it").`);
    }
    const hosting = (s.frontend?.hostingInfo || '').trim();
    // NG_ALLOWED_HOSTS già nell'ambiente (es. www e dominio nudo) resta, con l'hostname aggiunto se manca.
    const allowed = (process.env.NG_ALLOWED_HOSTS || '').split(',').map(x => x.trim()).filter(Boolean);
    if (h && !allowed.some(x => x.toLowerCase() === h.toLowerCase())) allowed.push(h);
    // Indirizzo delle porte pubblicate: di default 0.0.0.0, anche dietro un reverse proxy (Security.BehindProxy): il proxy
    // è spesso un container (es. Nginx Proxy Manager) e dal suo network 127.0.0.1 dell'host non si raggiunge, quindi con
    // il loopback il sito va in timeout/504. Per chiudere la porta al solo proxy sulla stessa macchina (nativo o
    // network_mode: host) impostare a mano frontend.bind / backend.bind = "127.0.0.1" nel .local. Docker apre le porte
    // pubblicate anche oltre il firewall dell'host, ufw compreso.
    const bindDefault = '0.0.0.0';
    const vars = [
        'FRONTEND_PORT=' + String(s.frontend?.port || 3000),
        'FRONTEND_BIND=' + (s.frontend?.bind || bindDefault),
        'EXPOSE_BACKEND=' + (s.backend?.public ? 'yes' : 'no'),
        'BACKEND_PORT=' + String(s.backend?.publicPort || ''),
        'BACKEND_BIND=' + (s.backend?.bind || bindDefault),
        'FRONTEND_BASE_URL=' + (h ? 'https://' + h : ''),
        'NG_ALLOWED_HOSTS=' + allowed.join(','),
        'BEHIND_PROXY=' + (s.Security?.BehindProxy ? 'yes' : 'no'),
        // frontend.hostingInfo è relativo alla root del progetto (dove gira il deploy): assoluto per il mount.
        'BR1_HOSTING_INFO=' + (hosting ? resolve(hosting) : ''),
        // Backup.Retention: quante copie tenere. Assente = nessun backup nel deploy (e nessuna frase sui backup nella Privacy Policy).
        'BR1_BACKUP_RETENTION=' + (Number.isInteger(s.Backup?.Retention) ? String(s.Backup.Retention) : ''),
        // Backup.MaxDays: età massima di una copia, in giorni. Assente = solo il conteggio.
        'BR1_BACKUP_MAX_DAYS=' + (Number.isInteger(s.Backup?.MaxDays) ? String(s.Backup.MaxDays) : ''),
    ];
    // Un a capo o un carattere di controllo in un valore aggiungerebbe una riga, cioè una variabile, a chi legge.
    for (const v of vars)
        if (/[\x00-\x1f\x7f]/.test(v)) {
            console.error('[br1-config] ' + v.split('=')[0] + ': il valore contiene un a capo o un carattere di controllo: ' + JSON.stringify(v.slice(v.indexOf('=') + 1)));
            process.exit(1);
        }
    process.stdout.write(vars.join('\n') + '\n');
}

// ── fingerprints ─────────────────────────────────────────────────────────────
// Due impronte sha256: i file montati da backend e frontend (configurazione, intestazioni) e quelli del solo frontend
// (font da BR1_FONTS, fatti dell'installazione da BR1_HOSTING_INFO).
function fingerprints(effective) {
    // Per ogni file il nome (relativo al punto di mount) e il contenuto: un file aggiunto, tolto o rinominato cambia
    // l'impronta, il percorso sull'host no.
    const files = (p, name) => !p || !existsSync(p) ? [] : statSync(p).isDirectory()
        ? readdirSync(p).sort().flatMap(n => files(join(p, n), name + '/' + n))
        : [[p, name]];
    const print = mounts => {
        const h = createHash('sha256');
        for (const [f, name] of mounts.flatMap(([p, name]) => files(p, name)))
            h.update(name + '\0').update(readFileSync(f)).update('\0');
        return h.digest('hex');
    };
    const e = process.env;
    process.stdout.write(print([[effective, 'settings'], ['security-headers.json', 'headers']]) + ' '
        + print([[e.BR1_FONTS, 'fonts'], [e.BR1_HOSTING_INFO, 'hosting']]));
}

// ── project-json ─────────────────────────────────────────────────────────────
// Le sole sezioni del file base che il build del frontend legge (nomi confrontati senza maiuscole). Mai il .local:
// niente segreti, è un build ARG.
function projectJson() {
    const keep = new Set(['project', 'localization', 'site', 'features', 'api']);
    const s = readJson(BASE);
    process.stdout.write(JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k]) => keep.has(k.toLowerCase())))));
}

// ── content-warnings ─────────────────────────────────────────────────────────
function contentWarnings() {
    const settings = readJson(BASE);
    if (String(settings.project?.name || '').trim() === 'App')
        process.stdout.write('project.name e ancora il default "App": personalizzalo in global-settings.json.');
}

// ── check-secrets ────────────────────────────────────────────────────────────
// Segreti, configurazione delle funzioni accese e fatti dell'installazione, sul file effettivo.
function checkSecrets(effective) {
    const s = readJson(effective);
    // Segnaposto dell'esempio letto dal file stesso (se c'è), così resta allineato a quello.
    let EXAMPLE = 'INCOLLA-QUI-openssl-rand-base64-48';
    try { EXAMPLE = readJson('global-settings.local.example.json').Security?.Token?.SecretKey || EXAMPLE; } catch {}
    // Segnaposto dell'example: INCOLLA-QUI-… è lungo abbastanza da passare i minimi, quindi va rifiutato per nome.
    const placeholder = v => /^INCOLLA-QUI-/i.test(String(v ?? ''));
    // Stessa regola del backend all'avvio, e come lui solo col login acceso: chiave presa così com'è (niente trim), almeno 32 byte UTF-8.
    const sk = String(s.Security?.Token?.SecretKey ?? '');
    const feat = s.Features || {};
    const loginOn = feat.Login === true || feat.PublicLogin === true;
    const keys = Array.isArray(s.Security?.ApiConfig?.Keys) ? s.Security.ApiConfig.Keys : [];
    const errs = [];
    if (sk && loginOn) {
        if (sk !== sk.trim()) errs.push('Security.Token.SecretKey ha spazi o a capo all\'inizio o alla fine: il backend la rifiuta. Toglili.');
        else if (sk === EXAMPLE || placeholder(sk)) errs.push('Security.Token.SecretKey e ancora il segnaposto dell\'esempio. Generane uno: openssl rand -base64 48');
        else if (Buffer.byteLength(sk, 'utf8') < 32) errs.push('Security.Token.SecretKey e troppo corta (<32 byte UTF-8). Generane una robusta: openssl rand -base64 48');
    }
    if (keys.length === 0) errs.push('Security.ApiConfig.Keys e vuoto: il frontend non puo autenticarsi col backend.');
    keys.forEach((k, i) => {
        if (k === 'frontend') errs.push('Security.ApiConfig.Keys contiene la chiave segnaposto "frontend". Sostituiscila: openssl rand -base64 32');
        else if (placeholder(k)) errs.push('Security.ApiConfig.Keys[' + i + '] e ancora il segnaposto dell\'esempio (pubblico nel repo). Sostituiscila: openssl rand -base64 32');
        else if (String(k).length < 32) errs.push('Security.ApiConfig.Keys[' + i + '] e troppo corta (<32 caratteri). Generane una: openssl rand -base64 32');
    });
    if (feat.Mail === true && placeholder(s.Mail?.Password)) errs.push('Mail.Password e ancora il segnaposto dell\'esempio.');
    const host = String(s.frontend?.hostname ?? '').trim().toLowerCase();
    if (host === 'miodominio.it' || host === 'example.com') errs.push('frontend.hostname e ancora il segnaposto dell\'esempio (' + host + '): il sito risponderebbe 421 al dominio vero. Imposta il tuo dominio.');
    // Una funzione accesa in Features (global-settings.json) deve avere la sua configurazione: stesso controllo del backend all'avvio.
    const has = v => String(v ?? '').trim() !== '';
    for (const [name, configured, what, on] of [
        ['Login', has(sk), 'Security.Token.SecretKey', loginOn],
        ['Mail', has(s.Mail?.Host) && has(s.Mail?.FromAddress), 'Mail.Host e Mail.FromAddress', feat.Mail === true],
        ['ErrorReporting', has(s.ErrorReporting?.WebhookUrl), 'ErrorReporting.WebhookUrl', feat.ErrorReporting === true],
    ]) {
        if (on && !configured) errs.push('Features.' + name + ' e acceso ma manca ' + what + ' in global-settings.local.json.');
    }
    errs.push(...hostingInfoErrors(s));
    if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
}

// I fatti dell'installazione, obbligatori per pubblicare: senza, la Privacy non sa dire chi ospita il sito né per quanto restano
// i dati di navigazione, e l'art. 13, par. 2, lett. a GDPR vuole il periodo di conservazione al momento della raccolta. La forma
// completa del file la controlla il server frontend all'avvio; qui solo ciò senza cui il testo resta generico.
function hostingInfoErrors(s) {
    const path = String(s.frontend?.hostingInfo ?? '').trim();
    const esempio = ' Parti da hosting-info.example.json.';
    if (!path) return ['frontend.hostingInfo non impostato in global-settings.local.json: la Privacy Policy non saprebbe dire chi ospita il sito né per quanto restano i dati di navigazione.' + esempio];
    if (!existsSync(path)) return ['frontend.hostingInfo punta a ' + path + ', che non esiste.' + esempio];
    let info;
    try { info = readJson(path); } catch (e) { return [path + ' non è un JSON valido: ' + e.message]; }
    const errs = [];
    if (!String(info.hosting?.fornitore ?? '').trim() || !info.hosting?.paese) errs.push(path + ': manca "hosting" con "fornitore" e "paese" (dove stanno i server).');
    if (!Array.isArray(info.log) || info.log.length === 0) errs.push(path + ': manca "log" (i registri del server e per quanto restano).');
    if (s.Features?.ErrorReporting === true && !(String(info.segnalazioni?.fornitore ?? '').trim() && info.segnalazioni?.conservazioneGiorni))
        errs.push(path + ': con Features.ErrorReporting acceso manca "segnalazioni" con "fornitore" e "conservazioneGiorni" (dopo quanti giorni cancelli una segnalazione dal servizio).');
    return errs;
}

// ── mailer-state ─────────────────────────────────────────────────────────────
// Mailer acceso o spento, e se la password SMTP sta nel JSON.
function mailerState(effective) {
    const s = readJson(effective);
    const m = s.Mail || {};
    const on = s.Features?.Mail === true && Boolean(String(m.Host || '').trim() && String(m.FromAddress || '').trim());
    const jsonPwd = Boolean(String(m.Password || '').trim());
    process.stdout.write((on ? 'on' : 'off') + ' ' + (jsonPwd ? 'json' : 'nojson'));
}

// ── Comandi ──────────────────────────────────────────────────────────────────
const commands = {
    'project-name': projectName,
    'ensure-local': ensureLocal,
    'check-settings': checkSettings,
    'merge': mergeConfig,
    'env': envVars,
    'fingerprints': fingerprints,
    'project-json': projectJson,
    'content-warnings': contentWarnings,
    'check-secrets': checkSecrets,
    'mailer-state': mailerState,
};
const WITH_FILE = ['merge', 'env', 'fingerprints', 'check-secrets', 'mailer-state'];

const [command, file] = process.argv.slice(2);
if (!Object.hasOwn(commands, command)) fail('comando sconosciuto: ' + JSON.stringify(command ?? '') + ' (' + Object.keys(commands).join(', ') + ').');
if (WITH_FILE.includes(command) && !file) fail(command + ': manca il file effettivo.');
commands[command](file);
