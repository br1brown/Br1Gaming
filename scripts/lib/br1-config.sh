#!/usr/bin/env bash
# =============================================================================
# br1-config.sh — Lettura della configurazione condivisa (da "sourcare", non eseguire).
#
# Un solo posto legge global-settings.json (+ override global-settings.local.json) e ne ricava le variabili che
# servono a Docker Compose. Lo usano gli script di deploy e di backup, scripts/test/public-test.sh e le CI, così la
# logica di merge e lo slug del progetto non vengono duplicati. I JSON li legge e li scrive br1-config.mjs, accanto a
# questo file: qui restano l'ambiente, i permessi dei file e Docker.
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
#   BR1_FRONTEND_FINGERPRINT  impronta dei file montati dal solo frontend (font, fatti dell'installazione)
#   COMPOSE_PROJECT_NAME  slug di project.name, più "-<deploy-istanza>" se il .local la dichiara
#                         (br1_compose_project_name, la sola fonte del nome per deploy, backup, test e CI)
#   FRONTEND_PORT         porta host del frontend
#   FRONTEND_BIND         indirizzo host su cui Docker pubblica quella porta (frontend.bind; vedi br1_load_config)
#   EXPOSE_BACKEND        yes|no (da backend.public)
#   BACKEND_PORT          porta host del backend (se esposto)
#   BACKEND_BIND          indirizzo host della porta del backend (backend.bind, stesso default del frontend)
#   BR1_CONFIG_GID        gruppo con cui i container leggono il file effettivo (0640, non leggibile da altri utenti
#                         dell'host): docker-compose.yml lo aggiunge ai loro utenti (group_add). Vedi br1_protect_config_files
#   FRONTEND_BASE_URL     https://<hostname> (se impostato)
#   NG_ALLOWED_HOSTS      host consentiti dall'SSR: quelli già nell'ambiente più frontend.hostname
#   BEHIND_PROXY          yes|no (da Security.BehindProxy)
#   BR1_BACKUP_RETENTION  Backup.Retention (vuoto senza Backup), BR1_BACKUP_MAX_DAYS Backup.MaxDays (vuoto se assente);
#                         Backup è già validato (chiavi e intervalli di global-settings.schema.json), quindi sono numeri validi
#   BR1_PROJECT_JSON      sezioni project/Localization/site/Features/Api di global-settings.json, minificate
#                         (br1_project_json, NO segreti): build arg che congela identità e config nel bundle frontend
#
# Path RELATIVI di proposito: Node li risolve dalla cwd (la root del repo) e
# docker-compose risolve BR1_SETTINGS_FILE rispetto al file compose. Evita anche i
# problemi di traduzione path di Git Bash su Windows. Richiede: node. Ritorna 1 se il merge fallisce.
# =============================================================================

# br1-config.mjs sta accanto a questo file, nel repo e nel deploy bundle. Da Git Bash su Windows la cartella va in
# forma Windows (`pwd -W`): node è quello di Windows e non apre /c/Users/….
_BR1_CONFIG_MJS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && { pwd -W 2>/dev/null || pwd; })/br1-config.mjs"

# _br1_config <comando> [file] — lancia un comando di br1-config.mjs (elenco in testa a quel file).
_br1_config() {
    node "$_BR1_CONFIG_MJS" "$@"
}

# br1_compose_project_name — stampa il nome del progetto Docker (container, volumi, rete): slug di
# project.name più "-<deploy-istanza>" del .local, se c'è. Unica fonte per deploy, backup, test e CI.
# Ritorna 1, col motivo su stderr, se deploy-istanza è nel file base o non è valida.
br1_compose_project_name() {
    _br1_config project-name
}

# Suffisso del progetto Docker del preflight (deploy.sh, deploy-release.sh): un trattino basso, che né lo slug di
# project.name né deploy-istanza possono contenere. Con "-pf" il preflight di "sito" si chiamava come il progetto
# vero "sito-pf" (o "sito" con deploy-istanza "pf"), e il suo `down -v` ne avrebbe cancellato i volumi.
BR1_PREFLIGHT_SUFFIX="_pf"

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
    _br1_config ensure-local || return 1
    return 0
}

br1_load_config() {
    local effective="${1:-./.br1-settings.effective.json}"

    # Config EFFETTIVA = global-settings.json + .local (merge profondo, array sostituiti). Senza .local
    # (CI, primo avvio) genera valori usa-e-getta: ApiKey sempre, e la configurazione delle funzioni
    # accese in Features. Così git resta senza segreti e lo stack parte comunque.
    # Rifiuta nel .local le sezioni che il build del frontend legge dal solo file base (project, Localization,
    # site, Features, Api: frontend compilato e server si dividerebbero, stessa regola di generate-statics), chiavi che
    # differiscono solo per le maiuscole nello stesso oggetto (.NET legge la configurazione senza distinguerle e si
    # fermerebbe all'avvio con un errore di chiave duplicata), un Backup fuori dalle regole di
    # global-settings.schema.json e un data-policy(.local).json rimasto nella cartella (Backup sta in global-settings).
    _br1_config merge "$effective" || return 1

    # Montato nei container al posto del file base (un solo file per backend e SSR).
    export BR1_SETTINGS_FILE="$effective"

    br1_protect_config_files "$effective" || return 1

    # Le variabili per Docker Compose, una riga NOME=valore ciascuna. Valori dalla configurazione (hostname, hostingInfo…):
    # un a capo o un carattere di controllo in un valore ferma la lettura, e si esportano solo i nomi qui sotto, così
    # nessun valore può aggiungere una variabile sua (BASH_ENV, LD_PRELOAD, PATH) all'ambiente del deploy.
    local _line _vars
    _vars="$(_br1_config env "$effective")" || return 1
    while IFS= read -r _line; do
        [[ -z "$_line" ]] && continue
        case "${_line%%=*}" in
            FRONTEND_PORT|FRONTEND_BIND|EXPOSE_BACKEND|BACKEND_PORT|BACKEND_BIND|FRONTEND_BASE_URL|NG_ALLOWED_HOSTS|BEHIND_PROXY|BR1_HOSTING_INFO|BR1_BACKUP_RETENTION|BR1_BACKUP_MAX_DAYS)
                export "${_line%%=*}=${_line#*=}" ;;
            *)
                echo "[br1-config] variabile inattesa dalla configurazione: ${_line%%=*}" >&2
                return 1 ;;
        esac
    done <<< "$_vars"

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
    _prints="$(BR1_FONTS="${BR1_FONTS_DIR:-./fonts}" _br1_config fingerprints "$effective")" || return 1
    export BR1_SETTINGS_FINGERPRINT="${_prints%% *}"
    export BR1_FRONTEND_FINGERPRINT="${_prints##* }"

    # Config di progetto per il build del frontend (generate-statics la legge da BR1_PROJECT_JSON).
    local _project_json
    _project_json="$(br1_project_json)" || return 1
    export BR1_PROJECT_JSON="$_project_json"
}

# br1_protect_config_files <file>... — il file effettivo (anche candidato o di lavoro) è 0640: il proprietario è chi
# lancia il deploy, il gruppo BR1_CONFIG_GID, nessun altro utente dell'host lo legge (la configurazione ha chiave API,
# SecretKey del JWT, password SMTP). I container, montato read-only, lo leggono come quel gruppo: docker-compose.yml lo
# aggiunge ai loro utenti (group_add), perché sono due (app 10001 nel frontend, appuser 1000 nel backend) e un
# chown a uno solo lascerebbe fuori l'altro. Il gruppo, nella numerazione vista dal container:
#   - Docker rootless: 0. I file dell'utente che lancia appaiono nel container di root:root (la sua mappa di id).
#   - root, Docker normale: 10001 (il gruppo app del frontend), assegnato qui con chgrp.
#   - un altro utente (nel gruppo docker): il suo gruppo principale, che resta quello del file.
# Esporta BR1_CONFIG_GID. Ritorna 1 se non riesce a cambiare i permessi.
br1_protect_config_files() {
    local gid f
    if docker info -f '{{.SecurityOptions}}' 2>/dev/null | grep -q rootless; then
        gid=0
    elif [[ "$(id -u)" == 0 ]]; then
        gid=10001
    else
        gid="$(id -g)"
    fi
    for f in "$@"; do
        if [[ "$gid" == 10001 ]]; then
            chgrp 10001 "$f" || { echo "[br1-config] chgrp di $f non riuscito" >&2; return 1; }
        fi
        chmod 0640 "$f" || { echo "[br1-config] chmod di $f non riuscito" >&2; return 1; }
    done
    export BR1_CONFIG_GID="$gid"
}

# br1_project_json — stampa minificate le sole sezioni di global-settings.json che il build del frontend
# legge (project, Localization, site, Features, Api; nomi confrontati senza maiuscole). Solo il file base,
# mai il .local: niente segreti, è un build ARG. Stessa fonte per deploy.sh, public-test.sh e la CI di release.
br1_project_json() {
    _br1_config project-json
}

# br1_promote_config — la configurazione candidata (br1_load_config <file>) diventa quella montata in produzione,
# dopo un preflight riuscito. Prima di qui la produzione monta ancora il file precedente, che un riavvio del
# server rilegge. Il rename sostituisce il file intero: i container in esecuzione tengono quello vecchio
# finché `up` non li ricrea (le impronte non cambiano, il contenuto è lo stesso già verificato).
br1_promote_config() {
    local effective="./.br1-settings.effective.json"
    [[ "$BR1_SETTINGS_FILE" != "$effective" ]] || return 0
    # Una directory con quel nome la crea Docker montando un file assente: mv ci finirebbe dentro.
    [[ -d "$effective" ]] && { echo "$effective è una directory (creata da un mount Docker): rimuovila." >&2; return 1; }
    # Copia di quello in uso, per br1_rollback_production se i container nuovi non partono in produzione. In un file
    # temporaneo (0600, la configurazione contiene i segreti) fuori dal progetto: il chiamante lo toglie all'uscita (trap su EXIT).
    BR1_PREVIOUS_SETTINGS=""
    if [[ -f "$effective" ]]; then
        BR1_PREVIOUS_SETTINGS="$(mktemp)" && cat "$effective" > "$BR1_PREVIOUS_SETTINGS" || return 1
    fi
    mv -f "$BR1_SETTINGS_FILE" "$effective" || return 1
    export BR1_SETTINGS_FILE="$effective"
}

# br1_content_placeholder_warnings — promemoria di pre-lancio (una riga per warning, su stdout): project.name ancora il
# default "App". Condivisa fra deploy.sh e deploy-release.sh così il controllo vive in un solo posto.
#
# Non bloccante di proposito: sono promemoria, non errori — il chiamante decide come mostrarli (qui niente colori/UI,
# solo testo grezzo). L'identità del sito non la guarda: il deploy non sa da dove arriva (identity.json,
# ComposeIdentityAsync, un IIdentityStore del progetto). La controlla GET /identity, e il frontend che non riceve
# una mail del titolare non parte (healthcheck del preflight).
br1_content_placeholder_warnings() {
    _br1_config content-warnings
}

# Rimuove le immagini del preflight ("_pf-*") e la build cache inutilizzata da più di una settimana.
# Le immagini restano sempre vive altrimenti: sono taggate esplicitamente da compose, mai "dangling",
# quindi il prune standard non le tocca. La cache invece è dell'host, non del progetto: un
# `docker builder prune` senza filtro risparmia solo i layer che stanno in un'immagine taggata, e
# cancella gli stadi di build (immagine SDK, npm ci, dotnet restore, ng build) di OGNI progetto
# sulla VPS, che al deploy successivo ricompilerebbe da zero. Col filtro `until` resta la cache
# usata di recente, di questo progetto e dei vicini, e sparisce quella che nessun build tocca più.
#
# Enumerate per NOME via wildcard (non dai servizi della run corrente): un deploy parziale
# (--frontend da solo) lascerebbe altrimenti un "_pf-backend" orfano di una run precedente.
# Rimozione per nome e non per ID: se pf e prod producono lo stesso digest (contenuto identico),
# `docker image rm <id>` fallisce perché l'ID è taggato in più repository — per nome invece
# stacca solo quel tag, l'immagine di produzione resta intatta.
br1_cleanup_preflight_images() {
    local name
    while IFS= read -r name; do
        [[ -n "$name" ]] && { docker image rm "$name" >/dev/null 2>&1 || true; }
    done < <(docker image ls --filter "reference=${COMPOSE_PROJECT_NAME}${BR1_PREFLIGHT_SUFFIX}-*" --format '{{.Repository}}:{{.Tag}}')
    docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
}

# Rimuove dal disco della VPS ogni tag locale di un'immagine di release DIVERSO da quello appena
# swappato in produzione (deploy-release.sh: qui non c'è preflight "_pf-*", vedi sopra, ma ogni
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
# non fa. Nessun container: si lancia scripts/backup.sh (nel bundle di release sta alla radice), che legge da global-settings
# `Retention` come numero di copie e `MaxDays` come età massima.
# Si copiano i volumi del lato che si pubblica, quelli che il deploy sta per toccare: uploads-data e db-data col backend,
# policy-tracking (lo storico delle policy, montato dal solo frontend) col frontend.
# Un backup fallito ferma il rilascio (ritorna 1) prima che la produzione cambi, salvo --no-backup (BR1_BACKUP_OPTIONAL);
# al primo deploy i volumi non esistono ancora e lo script li salta.
# Usa info/ok/warn, ROOT e DEPLOY_FRONTEND/DEPLOY_BACKEND dello script chiamante.
br1_backup_before_deploy() {
    [[ -n "${BR1_BACKUP_RETENTION:-}" ]] || return 0
    local script="" volumes=()
    [[ "$DEPLOY_BACKEND" == true ]] && volumes+=(uploads-data db-data)
    [[ "$DEPLOY_FRONTEND" == true ]] && volumes+=(policy-tracking)
    for _c in "${ROOT}/scripts/backup.sh" "${ROOT}/backup.sh"; do
        [[ -f "$_c" ]] && { script="$_c"; break; }
    done
    if [[ -z "$script" ]]; then
        warn "Backup.Retention è dichiarato in global-settings ma backup.sh non c'è: nessun backup prima della pubblicazione."
        return 0
    fi
    echo
    info "Backup di ${volumes[*]} prima della pubblicazione (Backup.Retention=${BR1_BACKUP_RETENTION}${BR1_BACKUP_MAX_DAYS:+, Backup.MaxDays=${BR1_BACKUP_MAX_DAYS}})"
    # backup.sh rilegge Backup da global-settings(.local).json da sé, come qui: nessun valore passato per variabile.
    if ( cd "$ROOT" && bash "$script" "${volumes[@]}" ); then
        ok "Backup fatto"
    elif [[ "${BR1_BACKUP_OPTIONAL:-}" == true ]]; then
        warn "Backup non riuscito: la pubblicazione prosegue per --no-backup."
    else
        fail "Backup non riuscito: la produzione NON è stata toccata. Controlla spazio e permessi e rilancia; per pubblicare comunque, --no-backup."
        return 1
    fi
}

# br1_backup_schedule_warnings — solo avvisi, con Backup.MaxDays dichiarato. La Privacy Policy promette che nessuna copia
# è più vecchia di MaxDays giorni, ma le copie vecchie le toglie backup.sh, che il deploy lancia solo sui volumi
# del lato che pubblica: senza un backup periodico (cron) la promessa vale solo finché si pubblica spesso. Avvisa se in BACKUP_DIR
# (quello di backup.sh, di serie ./backups) c'è già una copia più vecchia, o se nel crontab di chi lancia il deploy
# non c'è backup.sh. Un cron di un altro utente, in /etc/cron.d o un timer systemd non si vedono da qui.
# Usa ok/warn/section dello script chiamante.
br1_backup_schedule_warnings() {
    [[ -n "${BR1_BACKUP_MAX_DAYS:-}" ]] || return 0
    section "Copie di sicurezza"
    local dir="${BACKUP_DIR:-./backups}" days="$BR1_BACKUP_MAX_DAYS" old user script=./backup.sh
    user="$(id -un 2>/dev/null || echo "${USER:-}")"
    [[ -f scripts/backup.sh ]] && script=./scripts/backup.sh
    # Senza la cartella (primo deploy) find esce con errore: con pipefail e set -e il deploy morirebbe qui, senza un messaggio.
    old="$(find "$dir" -maxdepth 1 -type f \( -name 'uploads-data-*.tar.gz' -o -name 'db-data-*.tar.gz' -o -name 'policy-tracking-*.tar.gz' \) \
        -mmin +$((days * 1440)) 2>/dev/null | wc -l | tr -d ' ' || true)"
    if (( ${old:-0} > 0 )); then
        warn "In ${dir} ci sono copie più vecchie di ${days} giorni (Backup.MaxDays), ${old} in tutto: la Privacy Policy dice che nessuna copia supera i ${days} giorni, quindi oggi dice il falso. Le toglie scripts/backup.sh (il deploy lo lancia solo sui volumi del lato che pubblica); perché non si ripeta serve il backup periodico da cron, vedi DOCKER_README.md «Backup dei dati»."
    else
        ok "Nessuna copia più vecchia di ${days} giorni in ${dir}"
    fi
    if ! command -v crontab >/dev/null 2>&1; then
        warn "Backup.MaxDays=${days}: crontab non disponibile, non posso verificare il backup periodico. Senza un backup.sh pianificato almeno ogni giorno le copie restano oltre i ${days} giorni che la Privacy Policy promette."
    elif crontab -l 2>/dev/null | grep -Ev '^[[:space:]]*(#|$)' | grep -q 'backup\.sh'; then
        ok "Backup periodico trovato nel crontab di ${user}"
    else
        warn "Backup.MaxDays=${days}, ma nel crontab di ${user} non c'è backup.sh: le copie vecchie si tolgono solo ai deploy, e fra un deploy e l'altro restano oltre i ${days} giorni che la Privacy Policy promette. Aggiungi il cron di DOCKER_README.md «Backup dei dati» (es. 0 3 * * * cd $(pwd) && ${script} >> ${dir}/backup.log 2>&1). Se il backup è pianificato altrove (un altro utente, /etc/cron.d, systemd), ignora l'avviso."
    fi
}

# ── Controlli condivisi da deploy.sh e deploy-release.sh ────────────────────
# Scrivono con ok/info/warn/fail dello script chiamante; i comandi compose usano il suo compose_files.

# br1_check_secrets — segreti e configurazione delle funzioni accese, sul file effettivo (BR1_SETTINGS_FILE):
# un fail per ogni problema, ok se non ce ne sono. Il chiamante si ferma se fail ha contato errori.
br1_check_secrets() {
    local errs_file _err
    errs_file="$(mktemp)"
    if _br1_config check-secrets "$BR1_SETTINGS_FILE" 2>"$errs_file"; then
        ok "Segreti di produzione e fatti dell'installazione validi"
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
    state="$(_br1_config mailer-state "$BR1_SETTINGS_FILE")" || state=""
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
# è cambiata. Se non gira non c'è nulla da riallineare. Ritorna 1 (con un fail) se dopo la ricreazione non è sano.
br1_align_if_running() {
    local svc="$1" cid
    cid="$(docker compose "${compose_files[@]}" ps -q "$svc" 2>/dev/null || true)"
    if [[ -n "$cid" && "$(docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null)" == "true" ]]; then
        if docker compose "${compose_files[@]}" up -d --no-build --no-deps --wait --wait-timeout 120 "$svc" >/dev/null 2>&1; then
            ok "'$svc' allineato alla configurazione"
        else
            # Il container è già stato ricreato: il lato non pubblicato ora è fermo, non più alla versione di prima.
            fail "'$svc' non riparte con la configurazione nuova ed è FERMO: se è il frontend e sono cambiati Features o Api.Prefix va ripubblicato ('--frontend'), altrimenti guarda 'docker compose ${compose_files[*]} logs $svc'"
            return 1
        fi
    else
        info "'$svc' non in esecuzione: nessun riallineamento necessario"
    fi
}

# br1_snapshot_production <servizio>... — prima dello swap: per ogni servizio in esecuzione il riferimento e l'ID
# dell'immagine, e l'impronta della configurazione con cui gira, per br1_rollback_production.
br1_snapshot_production() {
    local svc cid ref id
    BR1_ROLLBACK=()
    BR1_PREVIOUS_FINGERPRINT=""
    for svc in "$@"; do
        cid="$(docker compose "${compose_files[@]}" ps -q "$svc" 2>/dev/null || true)"
        [[ -n "$cid" ]] || continue
        ref="$(docker inspect -f '{{.Config.Image}}' "$cid" 2>/dev/null || true)"
        id="$(docker inspect -f '{{.Image}}' "$cid" 2>/dev/null || true)"
        [[ -n "$ref" && -n "$id" ]] || continue
        BR1_ROLLBACK+=("${svc}|${ref}|${id}")
        [[ -n "$BR1_PREVIOUS_FINGERPRINT" ]] || BR1_PREVIOUS_FINGERPRINT="$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$cid" 2>/dev/null \
            | sed -n 's/^BR1_SETTINGS_FINGERPRINT=//p' || true)"
    done
}

# br1_rollback_production — se lo swap fallisce: rimette la configurazione di prima (copia di br1_promote_config) e,
# per i servizi fotografati da br1_snapshot_production, l'immagine con cui giravano, e li riavvia con --wait.
# Il riferimento torna a puntare all'immagine vecchia (deploy.sh ha appena ribuildato lo stesso nome); in release
# il tag vecchio è ancora sul disco, perché i tag precedenti si ripuliscono solo dopo uno swap riuscito.
# Non torna indietro ciò che il backend nuovo ha già scritto (migrazioni del database): per quello c'è il backup.
# Ritorna 1 se non c'è nulla da ripristinare o se il riavvio non è sano.
br1_rollback_production() {
    local entry svc ref id var repo tag
    local restored=()
    local config_restored=false
    if [[ -n "${BR1_PREVIOUS_SETTINGS:-}" && -f "$BR1_PREVIOUS_SETTINGS" ]]; then
        cat "$BR1_PREVIOUS_SETTINGS" > ./.br1-settings.effective.json || return 1
        export BR1_SETTINGS_FILE=./.br1-settings.effective.json
        config_restored=true
    fi
    if [[ "$config_restored" == true ]]; then
        # L'impronta di prima: `up` ricrea il servizio anche se l'immagine è la stessa (deploy di sola configurazione).
        export BR1_SETTINGS_FINGERPRINT="${BR1_PREVIOUS_FINGERPRINT:-}"
        info "Configurazione precedente ripristinata"
    fi
    for entry in ${BR1_ROLLBACK[@]+"${BR1_ROLLBACK[@]}"}; do
        IFS='|' read -r svc ref id <<< "$entry"
        if [[ "$ref" == *@* ]] || ! docker tag "$id" "$ref" >/dev/null 2>&1; then
            warn "'${svc}': immagine precedente non ripristinabile (${ref})"
            continue
        fi
        # docker-compose.release.yml compone l'immagine da RELEASE_IMAGE_*/RELEASE_TAG_*; deploy.sh usa già quel nome.
        var="$(printf '%s' "$svc" | tr '[:lower:]' '[:upper:]')"
        if [[ "${ref##*/}" == *:* ]]; then repo="${ref%:*}"; tag="${ref##*:}"; else repo="$ref"; tag=latest; fi
        export "RELEASE_IMAGE_${var}=${repo}" "RELEASE_TAG_${var}=${tag}"
        restored+=("$svc")
    done
    (( ${#restored[@]} > 0 )) || return 1
    info "Riavvio di ${restored[*]} con le immagini precedenti..."
    docker compose "${compose_files[@]}" up -d --no-build --no-deps --wait --wait-timeout 120 "${restored[@]}"
}

# ── Passi condivisi da deploy.sh e deploy-release.sh ────────────────────────
# Le due pubblicazioni fanno gli stessi passi, nello stesso ordine; cambia solo come arrivano le immagini (build qui
# o pull/load di una release) e quale tag si fissa. Ogni passo comune vive qui, così una correzione vale per entrambe.
# Leggono DEPLOY_FRONTEND/DEPLOY_BACKEND e scrivono compose_files/services dello script chiamante; i messaggi sono
# quelli di scripts/lib/log.sh (die esce, fail conta ERRORS).

# br1_check_prereqs [file-compose-in-più]... — Docker, compose, Node e i file che servono. Un file in più (il compose di
# release) mancante vuol dire un deploy bundle incompleto.
br1_check_prereqs() {
    local f
    section "Prerequisiti"
    _br1_need "Docker trovato" "Docker non trovato" command -v docker
    _br1_need "docker compose trovato" "docker compose non trovato" docker compose version
    _br1_need "docker-compose.yml presente" "docker-compose.yml mancante" test -f docker-compose.yml
    for f in "$@"; do
        _br1_need "$f presente" "$f mancante (deploy bundle incompleto?)" test -f "$f"
    done
    _br1_need "Node.js trovato" "Node.js non trovato (richiesto per leggere global-settings.json)" command -v node
    _br1_need "global-settings.json presente" "global-settings.json non trovato!" test -f global-settings.json
}

# _br1_need <ok> <errore> <comando>... — ok se il comando riesce (output scartato), altrimenti die.
_br1_need() {
    local msg_ok="$1" msg_err="$2"
    shift 2
    if "$@" >/dev/null 2>&1; then ok "$msg_ok"; else die "$msg_err"; fi
}

# br1_prepare_config — crea ciò che manca (.local con i segreti generati) e legge la configurazione in
# un file candidato. Imposta BR1_CANDIDATE e la trap che all'uscita toglie candidata e copia di ripristino.
br1_prepare_config() {
    section "Configurazione"
    # Comodità: se non esiste global-settings.local.json lo creiamo con segreti VERI generati, ma
    # con frontend.hostname VUOTO di proposito. Le chiavi sono boilerplate; il dominio è una scelta:
    # lasciandolo vuoto il guard sotto ferma il deploy finché non lo imposti (niente 421 al dominio reale).
    if [[ ! -f global-settings.local.json ]]; then
        if br1_ensure_local_secrets; then
            warn "global-settings.local.json non c'era: creato con SecretKey/ApiConfig.Keys generati e frontend.hostname VUOTO. Imposta il tuo dominio (e la porta se hai altri progetti sulla stessa VPS): il deploy si ferma finché il dominio è vuoto — di proposito."
        else
            fail "Creazione automatica di global-settings.local.json fallita"
        fi
    fi

    # La configurazione nuova si scrive in un file candidato, montato dal preflight: quella di produzione si
    # sostituisce solo dopo un preflight riuscito (br1_promote_config), così un deploy fallito non la tocca.
    BR1_CANDIDATE="./.br1-settings.candidate.json"
    # BR1_PREVIOUS_SETTINGS: la copia del file in uso, fatta da br1_promote_config per un eventuale ripristino.
    trap 'rm -f "$BR1_CANDIDATE" "${BR1_PREVIOUS_SETTINGS:-}"' EXIT
    br1_load_config "$BR1_CANDIDATE" || die "Lettura/merge di global-settings(.local).json fallito (vedi sopra; JSON non valido?)"
    ok "Configurazione letta (${BR1_SETTINGS_FILE})"
}

# br1_validate_config <seguito del messaggio sull'hostname> — i valori senza cui il deploy non parte: un fail per
# ciascuno, poi stop se ce ne sono. Il seguito del messaggio sull'hostname cambia fra i due script (in release il
# dominio deve anche combaciare con quello della CI).
br1_validate_config() {
    local hostname_hint="$1"
    [[ -z "$COMPOSE_PROJECT_NAME" ]] && fail "COMPOSE_PROJECT_NAME non derivabile (project.name in global-settings.json, deploy-istanza nel .local)"
    [[ -n "$COMPOSE_PROJECT_NAME" && ! "$COMPOSE_PROJECT_NAME" =~ ^[a-z0-9_-]+$ ]] && fail "COMPOSE_PROJECT_NAME contiene caratteri non validi (ammessi: a-z, 0-9, - e _)"
    _br1_is_port "$FRONTEND_PORT" || fail "frontend.port=${FRONTEND_PORT} non valido: un numero di porta da 1 a 65535, senza virgolette"
    if [[ "${EXPOSE_BACKEND:-no}" == "yes" ]]; then
        if [[ -z "${BACKEND_PORT:-}" ]]; then
            fail "backend.public=true richiede backend.publicPort"
        else
            _br1_is_port "$BACKEND_PORT" || fail "backend.publicPort=${BACKEND_PORT} non valido: un numero di porta da 1 a 65535, senza virgolette"
        fi
    fi
    # Hostname obbligatorio quando pubblichi il frontend. Senza, l'SSR è fail-closed: accetta solo
    # gli host locali, quindi al dominio reale risponde 421 (e sitemap/canonical/og userebbero
    # example.com). Insidioso: l'healthcheck del preflight gira su localhost e PASSEREBBE, quindi
    # il deploy sembrerebbe riuscito mentre il sito è irraggiungibile dal dominio vero.
    if [[ "$DEPLOY_FRONTEND" == true && -z "${FRONTEND_BASE_URL:-}" ]]; then
        fail "frontend.hostname non impostato in global-settings.local.json: il sito risponderebbe 421 al dominio reale${hostname_hint}"
    fi
    if (( ERRORS > 0 )); then
        echo
        die "Correggi la configurazione in global-settings.json prima di pubblicare"
    fi
    ok "COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME}"
    ok "FRONTEND_PORT=${FRONTEND_PORT} (su ${FRONTEND_BIND})"
}

# _br1_is_port <valore> — vero se è un numero di porta, da 1 a 65535.
_br1_is_port() {
    [[ "$1" =~ ^[1-9][0-9]{0,4}$ ]] && (( $1 <= 65535 ))
}

# br1_network_warnings <messaggio su BehindProxy> — avvisi non bloccanti sulla rete. Dietro un reverse proxy serve
# BehindProxy=true, altrimenti il rate limiter del backend vede l'IP del proxy per OGNI utente → li conta come uno solo
# (429 intermittenti sotto traffico modesto). Se NON usi un proxy, l'avviso si ignora.
br1_network_warnings() {
    if [[ "$DEPLOY_BACKEND" == true && "${BEHIND_PROXY:-no}" != "yes" ]]; then
        warn "$1"
    fi
    br1_check_loopback_bind
}

# br1_compose_files <file-compose>... — imposta compose_files: quelli dati più, se il backend è pubblico, l'override che
# lo espone sull'host.
br1_compose_files() {
    local f
    compose_files=()
    for f in "$@"; do compose_files+=(-f "$f"); done
    if [[ "${EXPOSE_BACKEND:-no}" == "yes" ]]; then
        if [[ -f docker-compose.backend-exposed.yml ]]; then
            compose_files+=(-f docker-compose.backend-exposed.yml)
            ok "Backend pubblico sulla porta host ${BACKEND_PORT} (su ${BACKEND_BIND})"
        else
            warn "backend.public=true ma docker-compose.backend-exposed.yml non trovato, continuo senza"
        fi
    else
        ok "Backend privato (solo rete Docker interna)"
    fi
}

# br1_select_services [seguito del messaggio] — imposta services dai flag --frontend/--backend.
br1_select_services() {
    services=()
    [[ "$DEPLOY_FRONTEND" == true ]] && services+=(frontend)
    [[ "$DEPLOY_BACKEND" == true ]] && services+=(backend)
    info "Pubblico: ${services[*]}${1:-}"
}

# br1_require_secrets — GUARD SEGRETI DI PRODUZIONE: con i segreti segnaposto/deboli dell'esempio ci si ferma qui,
# così non si pubblica per sbaglio col segnaposto.
br1_require_secrets() {
    section "Controllo segreti"
    br1_check_secrets
    if (( ERRORS > 0 )); then
        echo
        die "Correggi global-settings.local.json (e il file dei fatti dell'installazione) prima di pubblicare"
    fi
}

# br1_warn_content — CONTENUTI ANCORA SEGNAPOSTO (informativo, non bloccante): un warn per
# promemoria (br1_content_placeholder_warnings). Ritorna 1 se non ce n'è nessuno, per un ok del chiamante.
br1_warn_content() {
    local warns w
    warns="$(br1_content_placeholder_warnings)"
    [[ -n "$warns" ]] || return 1
    while IFS= read -r w; do [[ -n "$w" ]] && warn "$w"; done <<< "$warns"
    return 0
}

# br1_check_ports — CONTROLLO PORTE (solo avviso, nessuna chiusura automatica) delle porte che questo deploy pubblica.
br1_check_ports() {
    section "Controllo porte"
    [[ "$DEPLOY_FRONTEND" == true ]] && br1_check_port "${FRONTEND_PORT}"
    [[ "$DEPLOY_BACKEND" == true && "${EXPOSE_BACKEND:-no}" == "yes" && -n "${BACKEND_PORT:-}" ]] && br1_check_port "${BACKEND_PORT}"
    return 0
}

# preflight <argomenti di docker compose>... — la copia isolata del progetto (suffisso BR1_PREFLIGHT_SUFFIX) su porte
# effimere: FRONTEND_PORT=0/BACKEND_PORT=0, Docker assegna porte libere, niente collisioni con la produzione.
preflight() {
    env COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME}${BR1_PREFLIGHT_SUFFIX}" FRONTEND_PORT=0 BACKEND_PORT=0 \
        docker compose "${compose_files[@]}" "$@"
}

# br1_preflight_healthy <ok se sane> <errore se no> — avvia le nuove immagini nella copia isolata e aspetta gli
# HEALTHCHECK (`--wait`). Sane: fa il backup dei volumi del lato pubblicato, e se il backup fallisce esce. Non sane: log,
# pulizia ed esce. In ogni uscita il sito attuale è intatto: configurazione e container di produzione non si toccano qui.
br1_preflight_healthy() {
    info "Avvio isolato delle nuove immagini e attesa che siano sane..."
    if preflight up -d --wait --wait-timeout 120 "${services[@]}"; then
        ok "$1"
        preflight down -v >/dev/null 2>&1 || true
        br1_backup_before_deploy || exit 1
    else
        fail "$2"
        preflight logs --tail 20 || true
        preflight down -v >/dev/null 2>&1 || true
        exit 1
    fi
}

# br1_prepare_swap — l'ultimo passo prima dello swap, quando non resta altro che possa fallire: fotografa immagini e
# impronta dei container in produzione (per ripristinarli se lo swap fallisce) e promuove la configurazione candidata.
# Dopo di qui il solo passo ammesso è br1_swap_or_rollback, che in caso di errore rimette configurazione e immagini.
br1_prepare_swap() {
    br1_snapshot_production "${services[@]}"
    br1_promote_config || die "Configurazione verificata ma non sostituibile (${BR1_SETTINGS_FILE}): la produzione NON è stata toccata"
}

# br1_swap_or_rollback — sostituisce i container di produzione e aspetta che siano sani. Il file di configurazione è
# montato, non nell'immagine: `up` ricrea anche un servizio con immagine invariata quando la sua impronta
# (BR1_SETTINGS_FINGERPRINT) è cambiata. Se in produzione non partono sani (porta, volume, dati veri), si torna a
# configurazione e immagini di prima, invece di lasciare il sito fermo con la configurazione vecchia ormai sovrascritta.
br1_swap_or_rollback() {
    local up_flags=(-d --wait --wait-timeout 120)
    # Deploy parziale: senza --no-deps `up` ricreerebbe anche la dipendenza (il backend), senza backup.
    [[ "$DEPLOY_FRONTEND" == false || "$DEPLOY_BACKEND" == false ]] && up_flags+=(--no-deps)
    if ! docker compose "${compose_files[@]}" up "${up_flags[@]}" "${services[@]}"; then
        fail "I nuovi container non partono sani in produzione: ripristino la versione precedente"
        docker compose "${compose_files[@]}" logs --tail 20 "${services[@]}" || true
        if br1_rollback_production; then
            warn "Ripristinate configurazione e immagini precedenti: il sito gira com'era prima del deploy."
        else
            fail "Ripristino non riuscito: controlla 'docker compose ${compose_files[*]} ps' e i log."
        fi
        exit 1
    fi
    ok "Container avviati e sani"
}

# br1_prune_dangling — inizio della pulizia dopo uno swap riuscito: le immagini rimaste senza nome.
br1_prune_dangling() {
    section "Pulizia"
    docker image prune -f --filter "dangling=true" >/dev/null
    ok "Immagini orfane rimosse"
}

# br1_align_unpublished <cosa è stato pubblicato> — COERENZA FRONTEND↔BACKEND dopo un deploy parziale. Frontend SSR e
# backend leggono il file effective (montato read-only) una sola volta all'avvio: se è cambiato e hai pubblicato UN
# SOLO lato, quello in esecuzione ha la configurazione vecchia (ApiKey diversa → 401 su ogni /api, Api.Prefix diverso
# → 404). `up` lo ricrea con la stessa immagine, e solo se la sua impronta è cambiata; se il frontend compilato non
# coincide più (Features, Api.Prefix), il suo controllo d'avvio lo ferma e va ripubblicato. Un servizio in NO_ALIGN
# (deploy-release.sh: immagine senza tag leggibile) non si ricrea, perché cambierebbe versione. Esce se un lato non riparte.
br1_align_unpublished() {
    local svc
    if [[ "$DEPLOY_FRONTEND" == false || "$DEPLOY_BACKEND" == false ]]; then
        section "Coerenza frontend↔backend"
        for svc in frontend backend; do
            [[ " ${services[*]} " == *" ${svc} "* ]] && continue
            if [[ " ${NO_ALIGN[*]-} " == *" ${svc} "* ]]; then
                warn "'${svc}' non riallineato: la sua immagine non ha un tag leggibile e ricrearlo la cambierebbe. Se la configurazione è cambiata, pubblica tutto senza --frontend/--backend."
            else
                br1_align_if_running "$svc" || true
            fi
        done
    fi
    if (( ERRORS > 0 )); then
        echo
        die "Pubblicati $1, ma il lato non pubblicato non riparte (vedi sopra)"
    fi
}
