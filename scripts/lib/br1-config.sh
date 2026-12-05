#!/usr/bin/env bash
# =============================================================================
# br1-config.sh — Lettura della configurazione condivisa (da "sourcare", non eseguire).
#
# Un solo posto legge global-settings.json (+ override global-settings.local.json) e
# ne ricava le variabili che servono a Docker Compose. Lo usano gli script di deploy e di backup,
# scripts/test/public-test.sh e le CI, così la logica di merge e lo slug del progetto non vengono duplicati.
#
# Uso (chiamare con la working directory sulla root del repo):
#   cd "$ROOT"
#   source scripts/lib/br1-config.sh
#   br1_load_config [file]
#
# Dopo la chiamata sono esportate:
#   BR1_SETTINGS_FILE   file effettivo da montare nei container (base + .local merge + ApiKey
#                       effimero se assente), path relativo: .br1-settings.effective.json, o il file
#                       passato (il deploy scrive una candidata e la promuove con br1_promote_config)
#   BR1_SETTINGS_FINGERPRINT  impronta dei file montati da backend e frontend (configurazione, intestazioni)
#   BR1_FRONTEND_FINGERPRINT  impronta dei file montati dal solo frontend (override CSP, font, fatti dell'installazione)
#   COMPOSE_PROJECT_NAME  slug di project.name, più "-<deploy-istanza>" se il .local la dichiara
#                         (br1_compose_project_name, la sola fonte del nome per deploy, backup, test e CI)
#   FRONTEND_PORT         porta host del frontend
#   FRONTEND_BIND         indirizzo host su cui Docker pubblica quella porta (frontend.bind; vedi br1_load_config)
#   EXPOSE_BACKEND        yes|no (da backend.public)
#   BACKEND_PORT          porta host del backend (se esposto)
#   BACKEND_BIND          indirizzo host della porta del backend (backend.bind, stesso default del frontend)
#   FRONTEND_BASE_URL     https://<hostname> (se impostato)
#   NG_ALLOWED_HOSTS      host consentiti dall'SSR: quelli già nell'ambiente più frontend.hostname
#   BEHIND_PROXY          yes|no (da Security.BehindProxy)
#   BR1_PROJECT_JSON      sezioni project/Localization/site/Features/Api di global-settings.json, minificate
#                         (br1_project_json, NO segreti): build arg che congela identità e config nel bundle frontend
#
# Path RELATIVI di proposito: Node li risolve dalla cwd (la root del repo) e
# docker-compose risolve BR1_SETTINGS_FILE rispetto al file compose. Evita anche i
# problemi di traduzione path di Git Bash su Windows. Richiede: node. Ritorna 1 se il merge fallisce.
# =============================================================================

# br1_compose_project_name — stampa il nome del progetto Docker (container, volumi, rete): slug di
# project.name più "-<deploy-istanza>" del .local, se c'è. Unica fonte per deploy, backup, test e CI.
# Ritorna 1, col motivo su stderr, se deploy-istanza è nel file base o non è valida.
br1_compose_project_name() {
    node --input-type=module --eval "
import { readFileSync, existsSync } from 'fs';
const fail = msg => { console.error('[br1-config] ' + msg); process.exit(1); };
const base = JSON.parse(readFileSync('global-settings.json', 'utf-8'));
const local = existsSync('global-settings.local.json') ? JSON.parse(readFileSync('global-settings.local.json', 'utf-8')) : {};
if (Object.keys(base).some(k => k.toLowerCase() === 'deploy-istanza'))
    fail('deploy-istanza sta in global-settings.json: va solo in global-settings.local.json, una per installazione (nel file base rinominerebbe tutte le installazioni del progetto).');
// Grafia esatta: un 'Deploy-Istanza' ignorato darebbe a questa installazione il nome di un'altra, e il deploy la sovrascriverebbe.
const scritta = Object.keys(local ?? {}).find(k => k.toLowerCase() === 'deploy-istanza' && k !== 'deploy-istanza');
if (scritta) fail(scritta + ' nel .local: si scrive deploy-istanza, tutto minuscolo.');
const istanza = local?.['deploy-istanza'];
if (istanza !== undefined && (typeof istanza !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*\$/.test(istanza)))
    fail('deploy-istanza=' + JSON.stringify(istanza) + ' non valida: minuscole, cifre e trattini (es. \"prova\", \"staging-2\").');
const slug = String(base.project?.name || 'app').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+\$/g, '');
process.stdout.write(istanza ? slug + '-' + istanza : slug);
"
}

# br1_ensure_local_secrets — se manca global-settings.local.json, lo crea da zero GENERANDO
# i segreti (SecretKey/ApiConfig.Keys) ma lasciando VUOTI i valori che sono decisioni
# dell'ambiente (frontend.hostname su tutti). Poi lascia proseguire il deploy.
#
# Da chiamare ESPLICITAMENTE dagli script di pubblicazione (scripts/deploy.sh/deploy-release.sh),
# NON da br1_load_config: i test (public-test.sh) devono restare senza .local, con l'ApiKey
# effimera in memoria: qui invece scriviamo un file su disco, cosa che vogliamo solo al deploy.
#
# Perché VUOTI e non i valori dell'example: i segreti (chiavi) sono boilerplate → li generiamo
# per comodità. Il dominio invece è una scelta consapevole: se lo riempissimo con un finto
# 'miodominio.it' il fail-closed sui valori vuoti (hostname mancante ⇒ deploy fermo, niente 421
# al dominio reale) perderebbe senso. Così le chiavi nascono pronte, ma sul dominio il guard del
# chiamante ti blocca finché non lo imposti tu. Niente sezione Mail: il mailer resta spento (anche per Features.Mail) finché
# non la aggiungi (nessun host finto). La porta ha un default sensato (3000): cambiala se hai già
# un altro progetto su quella porta.
#
# Ritorna: 0 se il file c'era già o è stato creato; 1 su errore.
br1_ensure_local_secrets() {
    [[ -f global-settings.local.json ]] && return 0
    node --input-type=module --eval "
import { writeFileSync } from 'fs';
import { randomBytes } from 'crypto';
const b64 = n => randomBytes(n).toString('base64');
const cfg = {
  '\$schema': './global-settings.schema.json',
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
writeFileSync('global-settings.local.json', JSON.stringify(cfg, null, 2) + '\n');
" || return 1
    return 0
}

br1_load_config() {
    local effective="${1:-./.br1-settings.effective.json}"

    # Config EFFETTIVA = global-settings.json + .local (merge profondo, array sostituiti). Senza .local
    # (CI, primo avvio) genera valori usa-e-getta: ApiKey sempre, e la configurazione delle funzioni
    # accese in Features. Così git resta senza segreti e lo stack parte comunque.
    # Rifiuta nel .local le sezioni che il build del frontend legge dal solo file base (project, Localization,
    # site, Features, Api: frontend compilato e server si dividerebbero, stessa regola di generate-statics) e chiavi che differiscono solo per le
    # maiuscole nello stesso oggetto: .NET legge la configurazione senza distinguerle e si fermerebbe
    # all'avvio con un errore di chiave duplicata.
    BR1_EFFECTIVE="$effective" node --input-type=module --eval "
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { randomBytes } from 'crypto';
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { if (!isObj(a) || !isObj(b)) return b === undefined ? a : b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = isObj(o[k]) && isObj(b[k]) ? merge(o[k], b[k]) : b[k]; return o; };
const fail = msg => { console.error('[br1-config] ' + msg); process.exit(1); };
let cfg = JSON.parse(readFileSync('global-settings.json', 'utf-8'));
if (existsSync('global-settings.local.json')) {
    const local = JSON.parse(readFileSync('global-settings.local.json', 'utf-8'));
    for (const section of ['project', 'Localization', 'site', 'Features', 'Api'])
        if (isObj(local) && Object.keys(local).some(k => k.toLowerCase() === section.toLowerCase()))
            fail(section + ' sta in global-settings.local.json: va solo in global-settings.json.');
    cfg = merge(cfg, local);
}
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
// ApiKey effimero se assente: backend e SSR devono averne uno coincidente (montano lo stesso
// file), altrimenti il frontend va in crash all'avvio (assertRequiredEnv su Security.ApiConfig.Keys[0]).
cfg.Security = isObj(cfg.Security) ? cfg.Security : {};
cfg.Security.ApiConfig = isObj(cfg.Security.ApiConfig) ? cfg.Security.ApiConfig : {};
const keys = cfg.Security.ApiConfig.Keys;
if (!Array.isArray(keys) || keys.length === 0 || !keys[0])
    cfg.Security.ApiConfig.Keys = [randomBytes(32).toString('base64')];
// Senza .local (CI, primo avvio) le funzioni dichiarate in Features non hanno la loro configurazione
// e il backend non partirebbe: valori usa-e-getta, come l'ApiKey. Mail e webhook puntano a indirizzi
// che non consegnano nulla. Al deploy .local esiste sempre (br1_ensure_local_secrets) e qui non si tocca.
if (!existsSync('global-settings.local.json')) {
    const f = isObj(cfg.Features) ? cfg.Features : {};
    if ((f.Login || f.PublicLogin) && !cfg.Security.Token?.SecretKey)
        cfg.Security.Token = { ...(cfg.Security.Token || {}), SecretKey: randomBytes(48).toString('base64') };
    if (f.Mail && !(cfg.Mail?.Host && cfg.Mail?.FromAddress))
        cfg.Mail = { ...(cfg.Mail || {}), Host: '127.0.0.1', FromAddress: 'ci@example.invalid' };
    if (f.ErrorReporting && !cfg.ErrorReporting?.WebhookUrl)
        cfg.ErrorReporting = { ...(cfg.ErrorReporting || {}), WebhookUrl: 'http://127.0.0.1:9/ci' };
}
// Dopo le chiavi aggiunte sopra: un 'security' minuscolo nel .local accanto al 'Security' creato qui è un doppione.
caseDup(cfg, '');
// frontend.bind / backend.bind finiscono nel mapping delle porte di docker-compose.yml: solo un IPv4.
const ipv4 = v => typeof v === 'string' && /^\d{1,3}(\.\d{1,3}){3}\$/.test(v) && v.split('.').every(n => Number(n) <= 255);
for (const side of ['frontend', 'backend']) {
    const b = isObj(cfg[side]) ? cfg[side].bind : undefined;
    if (b !== undefined && b !== null && b !== '' && !ipv4(b))
        fail(side + '.bind=' + JSON.stringify(b) + ' non valido: un indirizzo IPv4, es. \"127.0.0.1\" (solo da questa macchina) o \"0.0.0.0\" (da ogni interfaccia).');
}
writeFileSync(process.env.BR1_EFFECTIVE, JSON.stringify(cfg, null, 2) + '\n');
" || return 1

    # Montato nei container al posto del file base (un solo file per backend e SSR).
    export BR1_SETTINGS_FILE="$effective"

    local _line
    while IFS= read -r _line; do
        [[ -z "$_line" ]] && continue
        export "${_line%%=*}=${_line#*=}"
    done < <(BR1_EFFECTIVE="$effective" node --input-type=module --eval "
import { readFileSync } from 'fs';
import { resolve } from 'path';
const s = JSON.parse(readFileSync(process.env.BR1_EFFECTIVE, 'utf-8'));
const h = (s.frontend?.hostname || '').trim();
const hosting = (s.frontend?.hostingInfo || '').trim();
const langs = Array.isArray(s.Localization?.SupportedLanguages) ? s.Localization.SupportedLanguages : [];
// NG_ALLOWED_HOSTS già nell'ambiente (es. www e dominio nudo) resta, con l'hostname aggiunto se manca.
const allowed = (process.env.NG_ALLOWED_HOSTS || '').split(',').map(x => x.trim()).filter(Boolean);
if (h && !allowed.some(x => x.toLowerCase() === h.toLowerCase())) allowed.push(h);
// Indirizzo delle porte pubblicate: di default 0.0.0.0, anche dietro un reverse proxy (Security.BehindProxy): il proxy
// è spesso un container (es. Nginx Proxy Manager) e dal suo network 127.0.0.1 dell'host non si raggiunge, quindi con
// il loopback il sito va in timeout/504. Per chiudere la porta al solo proxy sulla stessa macchina (nativo o
// network_mode: host) impostare a mano frontend.bind / backend.bind = "127.0.0.1" nel .local. Docker apre le porte
// pubblicate anche oltre il firewall dell'host, ufw compreso.
const bindDefault = '0.0.0.0';
process.stdout.write([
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
].join('\n') + '\n');
")

    # Nome del progetto Docker: dalla sua sola fonte (project.name + deploy-istanza), non ricalcolato qui.
    COMPOSE_PROJECT_NAME="$(br1_compose_project_name)" || return 1
    export COMPOSE_PROJECT_NAME

    # Un file dei fatti dell'installazione indicato ma assente si tratta come non indicato (testo generico
    # nella Privacy Policy): lo si toglie, così Docker monta /dev/null e non una cartella vuota al suo posto.
    if [[ -n "${BR1_HOSTING_INFO:-}" && ! -f "$BR1_HOSTING_INFO" ]]; then
        echo "frontend.hostingInfo punta a $BR1_HOSTING_INFO, che non esiste: la Privacy Policy usa il testo generico sui dati di navigazione." >&2
        BR1_HOSTING_INFO=""
    fi

    # Impronte dei file montati, nell'ambiente dei servizi (docker-compose.yml): i container li leggono solo
    # all'avvio, e così `up` li ricrea quando cambiano, anche con l'immagine invariata. Una per i file di
    # entrambi, una per quelli del solo frontend: un font nuovo non riavvia il backend.
    local _prints
    _prints="$(BR1_EFFECTIVE="$effective" BR1_FONTS="${BR1_FONTS_DIR:-./fonts}" node --input-type=module --eval "
import { readFileSync, existsSync, statSync, readdirSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';
// Per ogni file il nome (relativo al punto di mount) e il contenuto: un file aggiunto, tolto o
// rinominato cambia l'impronta, il percorso sull'host no.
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
process.stdout.write(print([[e.BR1_EFFECTIVE, 'settings'], ['security-headers.json', 'headers']]) + ' '
    + print([['security-headers.override.json', 'override'], [e.BR1_FONTS, 'fonts'], [e.BR1_HOSTING_INFO, 'hosting']]));
")" || return 1
    export BR1_SETTINGS_FINGERPRINT="${_prints%% *}"
    export BR1_FRONTEND_FINGERPRINT="${_prints##* }"

    # Config di progetto per il build del frontend (generate-statics la legge da BR1_PROJECT_JSON).
    local _project_json
    _project_json="$(br1_project_json)" || return 1
    export BR1_PROJECT_JSON="$_project_json"
}

# br1_project_json — stampa minificate le sole sezioni di global-settings.json che il build del frontend
# legge (project, Localization, site, Features, Api; nomi confrontati senza maiuscole). Solo il file base,
# mai il .local: niente segreti, è un build ARG. Stessa fonte per deploy.sh, public-test.sh e la CI di release.
br1_project_json() {
    node --input-type=module --eval "
import { readFileSync } from 'fs';
const keep = new Set(['project', 'localization', 'site', 'features', 'api']);
const s = JSON.parse(readFileSync('global-settings.json', 'utf-8'));
process.stdout.write(JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k]) => keep.has(k.toLowerCase())))));
"
}

# br1_promote_config — la configurazione candidata (br1_load_config <file>) diventa quella montata in produzione,
# dopo un preflight riuscito. Prima di qui la produzione monta ancora il file precedente, che un riavvio del
# server rilegge. Il rename sostituisce il file intero: i container in esecuzione tengono quello vecchio
# finché `up` non li ricrea (le impronte non cambiano, il contenuto è lo stesso già verificato).
br1_promote_config() {
    local effective="./.br1-settings.effective.json"
    [[ "$BR1_SETTINGS_FILE" == "$effective" ]] && return 0
    # Una directory con quel nome la crea Docker montando un file assente: mv ci finirebbe dentro.
    [[ -d "$effective" ]] && { echo "$effective è una directory (creata da un mount Docker): rimuovila." >&2; return 1; }
    mv -f "$BR1_SETTINGS_FILE" "$effective" || return 1
    export BR1_SETTINGS_FILE="$effective"
}

# br1_content_placeholder_warnings — promemoria di pre-lancio (una riga per warning, su stdout):
# project.name ancora il default "App", e (solo se check_identity=1) backend/data/identity.json
# ancora lo scheletro vuoto post-eject. Condivisa fra deploy.sh e deploy-release.sh così il
# controllo vive in un solo posto invece di essere duplicato come il guard sui segreti.
#
# Non bloccante di proposito: sono stati finali legittimi in alcuni casi (es. identity.json vuoto
# fa sparire da solo i dati d'identità da footer e pagine legali) — il chiamante decide come mostrarli (qui niente
# colori/UI, solo testo grezzo) e non li tratta mai come errori.
#
# check_identity=0 in deploy-release.sh: modello artifact-based, niente sorgente sulla VPS,
# backend/data/identity.json non esiste localmente e non è verificabile.
#
# Uso: br1_content_placeholder_warnings [check_identity=1|0]
br1_content_placeholder_warnings() {
    local check_identity="${1:-1}"
    CHECK_IDENTITY="$check_identity" node --input-type=module --eval "
import { readFileSync, existsSync } from 'fs';
const warns = [];
const settings = JSON.parse(readFileSync('global-settings.json', 'utf-8'));
if (String(settings.project?.name || '').trim() === 'App') {
  warns.push('project.name e ancora il default \"App\": personalizzalo in global-settings.json.');
}
if (process.env.CHECK_IDENTITY === '1') {
  const identityPath = 'backend/data/identity.json';
  if (existsSync(identityPath)) {
    try {
      const id = JSON.parse(readFileSync(identityPath, 'utf-8'));
      // Solo un promemoria: nessun build controlla l'identità (è dato runtime, GET /identity).
      const filled = v => typeof v === 'string' ? v.trim() !== '' : !!v && typeof v === 'object' && Object.values(v).some(x => typeof x === 'string' && x.trim() !== '');
      const tit = id.titolareDelTrattamento || {};
      const c = id.contatti || {};
      // L'identità di esempio del template (Esempio S.r.l., @esempio.it) non è un'identità: un figlio che
      // tiene la demo e cambia solo project.name la pubblicherebbe in footer, pagine legali e JSON-LD.
      if (/esempio\.it$/i.test(String(c.email || '')) || /^Esempio S\.r\.l\./i.test(String(id.ragioneSociale || ''))) {
        warns.push('backend/data/identity.json e ancora l identita di esempio del template (Esempio S.r.l., @esempio.it): finirebbe in footer, pagine legali, JSON-LD e security.txt. Sostituiscila con i dati veri.');
      }
      // configSEO sta in site.ts (contratto fisso): basta cercarvi il flag acceso.
      const site = existsSync('frontend/src/app/site.ts') ? readFileSync('frontend/src/app/site.ts', 'utf-8') : '';
      if (typeof id.businessType === 'string' && id.businessType.trim() && !/indirizzo\s*:\s*true/.test(site)) {
        warns.push('identity.json dichiara businessType (' + id.businessType.trim() + ') ma configSEO.jsonld.indirizzo in site.ts non e acceso: il JSON-LD esce senza indirizzo e Google non mostra il risultato LocalBusiness. Se e una scelta di privacy, ignora.');
      }
      if (!(filled(id.ragioneSociale) || filled(tit.nome)) || ![c.email, c.pec, c.telefono, tit.email].some(filled)) {
        warns.push('backend/data/identity.json non ha nome e recapito del titolare del trattamento: la Privacy Policy composta dall Engine resta senza titolare (il build non si ferma, la sezione identità non compare). Se la Privacy e un tuo testo (markdown nello slot) o l identita e composta altrove (ComposeIdentityAsync, IIdentityStore), ignora.');
      }
    } catch {}
  }
}
process.stdout.write(warns.join('\n'));
"
}

# Rimuove le immagini del preflight ("-pf-*") e la build cache inutilizzata da più di una settimana.
# Le immagini restano sempre vive altrimenti: sono taggate esplicitamente da compose, mai "dangling",
# quindi il prune standard non le tocca. La cache invece è dell'host, non del progetto: un
# `docker builder prune` senza filtro risparmia solo i layer che stanno in un'immagine taggata, e
# cancella gli stadi di build (immagine SDK, npm ci, dotnet restore, ng build) di OGNI progetto
# sulla VPS, che al deploy successivo ricompilerebbe da zero. Col filtro `until` resta la cache
# usata di recente, di questo progetto e dei vicini, e sparisce quella che nessun build tocca più.
#
# Enumerate per NOME via wildcard (non dai servizi della run corrente): un deploy parziale
# (--frontend da solo) lascerebbe altrimenti un "-pf-backend" orfano di una run precedente.
# Rimozione per nome e non per ID: se pf e prod producono lo stesso digest (contenuto identico),
# `docker image rm <id>` fallisce perché l'ID è taggato in più repository — per nome invece
# stacca solo quel tag, l'immagine di produzione resta intatta.
br1_cleanup_preflight_images() {
    local name
    while IFS= read -r name; do
        [[ -n "$name" ]] && { docker image rm "$name" >/dev/null 2>&1 || true; }
    done < <(docker image ls --filter "reference=${COMPOSE_PROJECT_NAME}-pf-*" --format '{{.Repository}}:{{.Tag}}')
    docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
}

# Rimuove dal disco della VPS ogni tag locale di un'immagine di release DIVERSO da quello appena
# swappato in produzione (deploy-release.sh: qui non c'è preflight "-pf-*", vedi sopra, ma ogni
# deploy scarica/carica un nuovo tag versionato e quello vecchio non è mai "dangling" — resta
# taggato per sempre, il prune standard non lo tocca).
#
# Chiamata SOLO dopo lo swap riuscito: a quel punto il pull/load della versione corrente ha già
# funzionato in questa run, quindi non stiamo scommettendo sulla disponibilità futura di GHCR —
# se un domani un rollback la trova irraggiungibile (repo privata, login scaduto), si risolve
# l'autenticazione allora, oppure si usa `--from-files` con i .tar.gz della Release (che non
# passa da GHCR). Il server deve avere solo la versione giusta, non un archivio di tutte quelle
# passate: la CI le conserva già su GHCR e come allegato della Release.
#
# Argomenti: uno o più "repository:tag" (l'output di `docker compose config --images`, che
# risolve il riferimento reale rispettando l'eventuale override RELEASE_IMAGE_FRONTEND/BACKEND
# dei fork) — così non c'è un nome GHCR hardcoded qui che dovrebbe restare sincronizzato con
# quello (diverso) di ogni fork.
br1_cleanup_old_release_images() {
    local current repo tag name
    for current in "$@"; do
        repo="${current%:*}"
        tag="${current##*:}"
        while IFS= read -r name; do
            [[ -z "$name" || "$name" == "${repo}:${tag}" ]] && continue
            docker image rm "$name" >/dev/null 2>&1 || true
        done < <(docker image ls --filter "reference=${repo}" --format '{{.Repository}}:{{.Tag}}')
    done
}

# Backup dei dati prima della pubblicazione: solo se global-settings dichiara `Backup` (la stessa chiave che la Privacy Policy
# scrive nella sezione «Copie di sicurezza»). Niente `Backup` = niente backup e niente frase: la policy non dichiara ciò che il deploy
# non fa. Nessun container: si lancia scripts/backup.sh (nel bundle di release sta alla radice) con `Retention` come numero di copie.
# Un backup fallito ferma il rilascio (ritorna 1) prima che la produzione cambi, salvo --no-backup (BR1_BACKUP_OPTIONAL);
# al primo deploy i volumi non esistono ancora e lo script li salta.
# Usa info/ok/warn e ROOT dello script chiamante.
br1_backup_before_deploy() {
    [[ -n "${BR1_BACKUP_RETENTION:-}" ]] || return 0
    local script=""
    for _c in "${ROOT}/scripts/backup.sh" "${ROOT}/backup.sh"; do
        [[ -f "$_c" ]] && { script="$_c"; break; }
    done
    if [[ -z "$script" ]]; then
        warn "Backup.Retention è dichiarato ma backup.sh non c'è: nessun backup prima della pubblicazione."
        return 0
    fi
    echo
    info "Backup dei dati prima della pubblicazione (Backup.Retention=${BR1_BACKUP_RETENTION})"
    if ( cd "$ROOT" && RETENTION="$BR1_BACKUP_RETENTION" bash "$script" ); then
        ok "Backup fatto"
    elif [[ "${BR1_BACKUP_OPTIONAL:-}" == true ]]; then
        warn "Backup non riuscito: la pubblicazione prosegue per --no-backup."
    else
        echo -e "  ${RED}ERR${RESET} Backup non riuscito: la produzione NON è stata toccata. Controlla spazio e permessi e rilancia; per pubblicare comunque, --no-backup." >&2
        return 1
    fi
}

# ── Controlli condivisi da deploy.sh e deploy-release.sh ────────────────────
# Scrivono con ok/info/warn/fail dello script chiamante; i comandi compose usano il suo compose_files.

# br1_check_secrets — segreti e configurazione delle funzioni accese, sul file effettivo (BR1_SETTINGS_FILE):
# un fail per ogni problema, ok se non ce ne sono. Il chiamante si ferma se fail ha contato errori.
br1_check_secrets() {
    local errs_file _err
    errs_file="$(mktemp)"
    if BR1_EFFECTIVE="$BR1_SETTINGS_FILE" node --input-type=module --eval "
import { readFileSync } from 'fs';
const s = JSON.parse(readFileSync(process.env.BR1_EFFECTIVE, 'utf-8'));
// Segnaposto dell'esempio letto dal file stesso (se c'è), così resta allineato a quello.
let EXAMPLE = 'INCOLLA-QUI-openssl-rand-base64-48';
try { EXAMPLE = JSON.parse(readFileSync('global-settings.local.example.json','utf-8')).Security?.Token?.SecretKey || EXAMPLE; } catch {}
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
  if (k === 'frontend') errs.push('Security.ApiConfig.Keys contiene la chiave segnaposto \"frontend\". Sostituiscila: openssl rand -base64 32');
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
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
" 2>"$errs_file"; then
        ok "Segreti di produzione validi"
    else
        # Anche un errore di node (JSON illeggibile) arriva qui: almeno un fail, mai un controllo muto.
        local _n=0
        while IFS= read -r _err; do [[ -n "$_err" ]] && { fail "$_err"; _n=$((_n + 1)); }; done < "$errs_file"
        (( _n > 0 )) || fail "Controllo dei segreti non eseguito (${BR1_SETTINGS_FILE} illeggibile?)"
    fi
    rm -f "$errs_file"
}

# br1_mailer_state — informativo: mailer acceso o spento e da dove arriva la password SMTP. Non blocca:
# un relay può non autenticare. La password può stare nel JSON o, meglio, in Mail__Password (mai su disco).
br1_mailer_state() {
    local state on pwd
    state="$(BR1_EFFECTIVE="$BR1_SETTINGS_FILE" node --input-type=module --eval "
import { readFileSync } from 'fs';
const s = JSON.parse(readFileSync(process.env.BR1_EFFECTIVE, 'utf-8'));
const m = s.Mail || {};
const on = s.Features?.Mail === true && Boolean(String(m.Host||'').trim() && String(m.FromAddress||'').trim());
const jsonPwd = Boolean(String(m.Password||'').trim());
process.stdout.write((on?'on':'off') + ' ' + (jsonPwd?'json':'nojson'));
")" || state=""
    read -r on pwd <<< "${state:-off nojson}"
    if [[ "$on" == "on" ]]; then
        if [[ -n "${Mail__Password:-}" ]]; then
            ok "Mailer attivo (password SMTP da variabile d'ambiente: fuori dal file su disco)"
        elif [[ "$pwd" == "json" ]]; then
            ok "Mailer attivo (password SMTP dal JSON montato)"
            info "Per tenerla fuori dal disco: export Mail__Password='...' prima di ./$(basename "$0")"
        else
            warn "Mailer attivo ma senza password SMTP (né JSON né Mail__Password): ok solo se il relay non la richiede"
        fi
    else
        info "Mailer spento (Features.Mail spento, o sezione Mail assente o incompleta): invio email disattivato"
    fi
}

# br1_check_port <porta> — solo avviso, nessun container fermato: dice se la porta host è libera, di questo
# progetto (verrà aggiornato) o di un altro container.
br1_check_port() {
    local port="$1" conflicting project_label normalized
    conflicting=$(docker ps --format '{{.Names}}\t{{.Ports}}\t{{.Label "com.docker.compose.project"}}' \
        | grep -E ":${port}->" | head -n1 || true)
    if [[ -z "$conflicting" ]]; then
        ok "Porta ${port} libera"
        return
    fi
    project_label=$(printf '%s' "$conflicting" | awk -F'\t' '{print $3}')
    normalized=$(printf '%s' "$COMPOSE_PROJECT_NAME" | tr '[:upper:]' '[:lower:]')
    if [[ -n "$project_label" && "$project_label" == "$normalized" ]]; then
        ok "Porta ${port} in uso da questo stesso progetto (verrà aggiornato)"
    else
        warn "Porta ${port} occupata da '${project_label:-container esterno}'. Procedo comunque: se il bind fallisce, Docker lo segnala. Per liberarla: docker stop <container>."
    fi
}

# br1_check_loopback_bind — solo avviso: prima di Docker Engine 28 una porta pubblicata su 127.0.0.1 resta
# raggiungibile dagli host dello stesso segmento di rete (L2), quindi il bind su loopback non isola davvero.
br1_check_loopback_bind() {
    local loopback=false version major
    [[ "${FRONTEND_BIND:-}" == 127.0.0.1 ]] && loopback=true
    [[ "${EXPOSE_BACKEND:-no}" == yes && "${BACKEND_BIND:-}" == 127.0.0.1 ]] && loopback=true
    [[ "$loopback" == true ]] || return 0
    version="$(docker version -f '{{.Server.Version}}' 2>/dev/null || true)"
    major="${version%%.*}"
    if [[ ! "$major" =~ ^[0-9]+$ ]]; then
        warn "Versione di Docker Engine non leggibile (${version:-vuota}): sotto la 28.0.0 il bind su 127.0.0.1 non isola la porta dalla rete locale."
    elif (( major < 28 )); then
        warn "Docker Engine ${version}: sotto la 28.0.0 una porta pubblicata su 127.0.0.1 resta raggiungibile da chi sta sulla stessa rete locale (L2). Aggiorna Docker alla 28.0.0 o successiva."
    fi
}

# br1_align_if_running <servizio> — dopo un deploy parziale allinea alla configurazione nuova il lato non
# pubblicato, se è in esecuzione: stessa immagine, ricreato solo se la sua impronta (BR1_SETTINGS_FINGERPRINT)
# è cambiata. Se non gira non c'è nulla da riallineare.
br1_align_if_running() {
    local svc="$1" cid
    cid="$(docker compose "${compose_files[@]}" ps -q "$svc" 2>/dev/null || true)"
    if [[ -n "$cid" && "$(docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null)" == "true" ]]; then
        if docker compose "${compose_files[@]}" up -d --no-build --no-deps --wait --wait-timeout 120 "$svc" >/dev/null 2>&1; then
            ok "'$svc' allineato alla configurazione"
        else
            warn "'$svc' non riparte con la configurazione nuova: se è il frontend e sono cambiati Features o Api.Prefix va ripubblicato ('--frontend'), altrimenti guarda 'docker compose ${compose_files[*]} logs $svc'"
        fi
    else
        info "'$svc' non in esecuzione: nessun riallineamento necessario"
    fi
}
