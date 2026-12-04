#!/usr/bin/env bash
# =============================================================================
# deploy-release.sh - Pubblica in produzione una RELEASE già pronta (immagini pre-costruite).
#
# Differenza da deploy.sh: NON compila nulla e NON serve il sorgente. Prende le immagini
# pre-costruite dalla CI (pull da GHCR oppure docker load dei .tar.gz allegati alla Release),
# le prova in isolamento su porte effimere (--wait sugli HEALTHCHECK) e SOLO se sono sane fa
# lo swap in produzione. Il modello è artifact-based: la VPS riceve un artefatto versionato,
# non un checkout git.
#
# Uso:
#   ./deploy-release.sh                     Pubblica frontend + backend (tag da release.env)
#   ./deploy-release.sh --frontend          Pubblica solo il frontend (il backend resta alla versione in esecuzione)
#   ./deploy-release.sh --backend           Pubblica solo il backend (il frontend resta alla versione in esecuzione)
#   ./deploy-release.sh --tag 1.2.3         Forza una versione specifica
#   ./deploy-release.sh --from-files        Carica le immagini dai .tar.gz (docker load), non da GHCR
#   ./deploy-release.sh --from-ghcr         Forza il pull da GHCR anche se ci sono i .tar.gz
#   ./deploy-release.sh --images-dir DIR    Cartella dei .tar.gz delle immagini (default: qui)
#   ./deploy-release.sh --no-backup         Pubblica anche se il backup prima del rilascio non riesce
#   ./deploy-release.sh --help              Mostra questo messaggio
#
# Come arrivano le immagini (due modi, entrambi ok):
#   A) da GHCR      -> docker compose pull (deploy incrementali; login se il registry è privato)
#   B) da file      -> docker load dei .tar.gz allegati alla Release (nessun registry né login)
# Default AUTOMATICO: se accanto allo script (o in --images-dir) ci sono i .tar.gz di RELEASE_TAG per
# ogni servizio li usa (B); altrimenti fa il pull da GHCR (A). Forzabile con --from-files / --from-ghcr.
#
# Versione delle immagini: presa da release.env (scritto dalla CI nel deploy bundle) oppure
# dalla variabile d'ambiente RELEASE_TAG, oppure --tag. Default: latest.
#
# Configurazione e segreti: come deploy.sh, tutto in global-settings.json (+ override
# global-settings.local.json con i segreti REALI di produzione). Le immagini sono generiche;
# la config viene MONTATA a runtime (non è baked, tranne identità/SEO congelati in build).
# =============================================================================

set -euo pipefail

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
    sed -n '2,32p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Risali fino alla root del progetto (dove sta docker-compose.yml): così lo script funziona
# sia da scripts/ nel repo, sia accanto al compose (deploy bundle), sia da un symlink.
while [[ "$ROOT" != "/" && ! -f "$ROOT/docker-compose.yml" ]]; do ROOT="$(dirname "$ROOT")"; done
cd "$ROOT"

# release.env: scritto dalla CI nel bundle (RELEASE_TAG + immagini di QUESTA release). Le
# variabili d'ambiente già presenti hanno la precedenza (non le sovrascriviamo).
if [[ -f release.env ]]; then
    while IFS='=' read -r _k _v; do
        [[ -z "$_k" || "$_k" == \#* ]] && continue
        [[ -z "${!_k:-}" ]] && export "$_k=$_v"
    done < release.env
fi

DEPLOY_FRONTEND=false
DEPLOY_BACKEND=false
SOURCE_MODE=auto            # auto | files | ghcr
IMAGES_DIR="."

while [[ $# -gt 0 ]]; do
    case "$1" in
        --frontend)   DEPLOY_FRONTEND=true; shift ;;
        --backend)    DEPLOY_BACKEND=true; shift ;;
        --tag)        export RELEASE_TAG="${2:?--tag richiede un valore, es. --tag 1.2.3}"; shift 2 ;;
        --from-files) SOURCE_MODE=files; shift ;;
        --from-ghcr)  SOURCE_MODE=ghcr; shift ;;
        --images-dir) IMAGES_DIR="${2:?--images-dir richiede un percorso}"; shift 2 ;;
        --no-backup)  export BR1_BACKUP_OPTIONAL=true; shift ;;
        *) echo "  WARN opzione sconosciuta ignorata: $1" >&2; shift ;;
    esac
done

# Default: se non specifichi nulla, pubblichi tutto.
if [[ "$DEPLOY_FRONTEND" == false && "$DEPLOY_BACKEND" == false ]]; then
    DEPLOY_FRONTEND=true
    DEPLOY_BACKEND=true
fi

# Tag effettivo (esportato: docker-compose.release.yml lo sostituisce in ${RELEASE_TAG}).
export RELEASE_TAG="${RELEASE_TAG:-latest}"

if [[ -t 1 ]]; then
    BOLD='\033[1m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; RESET='\033[0m'
else
    BOLD=''; GREEN=''; YELLOW=''; RED=''; RESET=''
fi

info() { echo -e "  ${BOLD}[info]${RESET} $*"; }
ok()   { echo -e "  ${GREEN}OK${RESET} $*"; }
warn() { echo -e "  ${YELLOW}WARN${RESET} $*"; }
fail() { echo -e "  ${RED}ERR${RESET} $*" >&2; ERRORS=$((ERRORS + 1)); }

ERRORS=0

echo
echo -e "${BOLD}Prerequisiti${RESET}"
command -v docker >/dev/null 2>&1 && ok "Docker trovato" || { echo -e "  ${RED}ERR${RESET} Docker non trovato" >&2; exit 1; }
docker compose version >/dev/null 2>&1 && ok "docker compose trovato" || { echo -e "  ${RED}ERR${RESET} docker compose non trovato" >&2; exit 1; }
[[ -f docker-compose.yml ]] && ok "docker-compose.yml presente" || { echo -e "  ${RED}ERR${RESET} docker-compose.yml mancante" >&2; exit 1; }
[[ -f docker-compose.release.yml ]] && ok "docker-compose.release.yml presente" || { echo -e "  ${RED}ERR${RESET} docker-compose.release.yml mancante (deploy bundle incompleto?)" >&2; exit 1; }
command -v node >/dev/null 2>&1 && ok "Node.js trovato" || { echo -e "  ${RED}ERR${RESET} Node.js non trovato (richiesto per leggere global-settings.json)" >&2; exit 1; }
[[ -f global-settings.json ]] && ok "global-settings.json presente" || { echo -e "  ${RED}ERR${RESET} global-settings.json non trovato!" >&2; exit 1; }

echo
echo -e "${BOLD}Configurazione${RESET}"
# shellcheck source=scripts/lib/br1-config.sh
source "${ROOT}/scripts/lib/br1-config.sh"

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

# Il compose monta security-headers.override.json senza crearlo: se manca, un file vuoto {} (nessuna estensione
# della CSP). Prima della lettura della configurazione, che ne calcola l'impronta.
if [[ ! -e security-headers.override.json ]]; then
    printf '{}\n' > security-headers.override.json && info "security-headers.override.json non c'era: creato vuoto ({}), la CSP resta quella del template"
fi

# La configurazione nuova si scrive in un file candidato, montato dal preflight: quella di produzione si
# sostituisce solo dopo un preflight riuscito (br1_promote_config), così un deploy fallito non la tocca.
BR1_CANDIDATE="./.br1-settings.candidate.json"
trap 'rm -f "$BR1_CANDIDATE"' EXIT
br1_load_config "$BR1_CANDIDATE" || { echo -e "  ${RED}ERR${RESET} Lettura/merge di global-settings(.local).json fallito (JSON non valido?)" >&2; exit 1; }
ok "Configurazione letta (${BR1_SETTINGS_FILE})"

[[ -z "$COMPOSE_PROJECT_NAME" ]] && fail "COMPOSE_PROJECT_NAME non derivabile (project.name in global-settings.json, deploy-istanza nel .local)"
[[ -n "$COMPOSE_PROJECT_NAME" && ! "$COMPOSE_PROJECT_NAME" =~ ^[a-z0-9_-]+$ ]] && fail "COMPOSE_PROJECT_NAME contiene caratteri non validi (ammessi: a-z, 0-9, - e _)"
[[ -z "$FRONTEND_PORT" ]] && fail "FRONTEND_PORT non valido in global-settings.json (frontend.port)"
if [[ "${EXPOSE_BACKEND:-no}" == "yes" && -z "${BACKEND_PORT:-}" ]]; then
    fail "backend.public=true richiede backend.publicPort"
fi
# Hostname obbligatorio quando pubblichi il frontend: senza, l'SSR è fail-closed e risponde 421
# al dominio reale. In modalità release DEVE anche combaciare col FRONTEND_BASE_URL usato dalla
# CI (i canonical/sitemap sono baked nell'immagine): se differiscono, il sito è raggiungibile ma
# con URL SEO sbagliati.
if [[ "$DEPLOY_FRONTEND" == true && -z "${FRONTEND_BASE_URL:-}" ]]; then
    fail "frontend.hostname non impostato in global-settings.local.json: il sito risponderebbe 421 al dominio reale. Imposta es. \"frontend\": { \"hostname\": \"miodominio.it\" } (stesso dominio del repository variable FRONTEND_BASE_URL usato dalla CI)."
fi
# Una DIRECTORY con quel nome resta dai deploy di prima, quando il mount di un file assente la creava: il mount
# fallirebbe (o l'SSR ignorerebbe la CSP del progetto), quindi va tolta a mano.
if [[ -d security-headers.override.json ]]; then
    fail "security-headers.override.json e una directory (creata da un mount Docker su file assente): rimuovila e rimetti il file del progetto, o un file vuoto {} se non estendi la CSP."
fi
if (( ERRORS > 0 )); then
    echo
    echo -e "  ${RED}ERR${RESET} Correggi la configurazione in global-settings.json prima di pubblicare" >&2
    exit 1
fi
ok "COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME}"
ok "FRONTEND_PORT=${FRONTEND_PORT} (su ${FRONTEND_BIND})"
ok "Versione immagini: RELEASE_TAG=${RELEASE_TAG}"
if [[ "$DEPLOY_BACKEND" == true && "${BEHIND_PROXY:-no}" != "yes" ]]; then
    warn "Security.BehindProxy non è true: dietro un reverse proxy il rate limiter conterà tutti gli utenti come un solo IP. Imposta \"Security\": { \"BehindProxy\": true } in global-settings.local.json."
fi
br1_check_loopback_bind

# File compose: base + override di release (immagini) + (se il backend è pubblico) l'esposizione.
compose_files=(-f docker-compose.yml -f docker-compose.release.yml)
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

# Servizi da pubblicare in base ai flag.
services=()
[[ "$DEPLOY_FRONTEND" == true ]] && services+=(frontend)
[[ "$DEPLOY_BACKEND" == true ]] && services+=(backend)
info "Pubblico: ${services[*]} (tag ${RELEASE_TAG})"

# Versione per servizio (docker-compose.release.yml): il lato pubblicato prende RELEASE_TAG. In un deploy parziale
# l'altro resta all'immagine in esecuzione (repository e tag letti dal container): il preflight prova il lato nuovo
# contro quella, e `up --no-deps` non la tocca.
export RELEASE_TAG_FRONTEND="$RELEASE_TAG" RELEASE_TAG_BACKEND="$RELEASE_TAG"
PARTIAL=false
[[ "$DEPLOY_FRONTEND" == false || "$DEPLOY_BACKEND" == false ]] && PARTIAL=true
# Servizi in esecuzione con un'immagine senza tag leggibile: ricrearli li porterebbe a RELEASE_TAG, quindi restano fermi.
NO_ALIGN=()
_pin_running_image() {
    local svc="$1" var cid img repo tag
    var="$(printf '%s' "$svc" | tr '[:lower:]' '[:upper:]')"
    cid="$(docker compose "${compose_files[@]}" ps -q "$svc" 2>/dev/null || true)"
    if [[ -z "$cid" || "$(docker inspect -f '{{.State.Running}}' "$cid" 2>/dev/null)" != "true" ]]; then
        warn "'${svc}' non è in esecuzione e questo deploy non lo avvia: per pubblicarlo lancia lo script senza --frontend/--backend."
        return 0
    fi
    img="$(docker inspect -f '{{.Config.Image}}' "$cid" 2>/dev/null || true)"
    if [[ -z "$img" || "$img" == *@* ]]; then
        warn "Immagine di '${svc}' in esecuzione non leggibile come repository:tag (${img:-vuota}): il preflight lo prova con il tag ${RELEASE_TAG}, la produzione non lo tocca (nemmeno per allinearlo alla configurazione)."
        NO_ALIGN+=("$svc")
        return 0
    fi
    if [[ "${img##*/}" == *:* ]]; then repo="${img%:*}"; tag="${img##*:}"; else repo="$img"; tag=latest; fi
    export "RELEASE_IMAGE_${var}=${repo}" "RELEASE_TAG_${var}=${tag}"
    ok "'${svc}' resta alla versione in esecuzione (${repo}:${tag})"
}
if [[ "$PARTIAL" == true ]]; then
    [[ "$DEPLOY_FRONTEND" == false ]] && _pin_running_image frontend
    [[ "$DEPLOY_BACKEND" == false ]] && _pin_running_image backend
fi

# ── GUARD SEGRETI DI PRODUZIONE (automatico) ─────────────────────────────────
# Come deploy.sh: se hai lasciato i segreti segnaposto/deboli, ci fermiamo qui.
echo
echo -e "${BOLD}Controllo segreti${RESET}"
br1_check_secrets
if (( ERRORS > 0 )); then
    echo
    echo -e "  ${RED}ERR${RESET} Correggi i segreti in global-settings.local.json prima di pubblicare" >&2
    exit 1
fi

# ── CONTENUTI ANCORA SEGNAPOSTO (informativo, non bloccante) ─────────────────
# Come deploy.sh, ma solo project.name: qui non c'è sorgente (niente backend/data/identity.json
# sulla VPS, modello artifact-based). Logica condivisa in scripts/lib/br1-config.sh.
_content_warns="$(br1_content_placeholder_warnings 0)"
if [[ -n "$_content_warns" ]]; then
    while IFS= read -r _w; do [[ -n "$_w" ]] && warn "$_w"; done <<< "$_content_warns"
fi

# ── MAILER (informativo) ─────────────────────────────────────────────────────
br1_mailer_state

# ── CONTROLLO PORTE (solo avviso, nessuna chiusura automatica) ───────────────
echo
echo -e "${BOLD}Controllo porte${RESET}"
[[ "$DEPLOY_FRONTEND" == true ]] && br1_check_port "${FRONTEND_PORT}"
[[ "$DEPLOY_BACKEND" == true && "${EXPOSE_BACKEND:-no}" == "yes" && -n "${BACKEND_PORT:-}" ]] && br1_check_port "${BACKEND_PORT}"

# ── ACQUISIZIONE IMMAGINI (da GHCR o da file .tar.gz) ────────────────────────
# Due modi, stessa destinazione: le immagini finiscono nel docker locale col nome che
# docker-compose.release.yml si aspetta, così preflight e swap non fanno alcun pull.
#   - da file: docker load dei .tar.gz (nessun registry né login). I file sono quelli
#     allegati alla Release ('<svc>-image-<tag>.tar.gz'), scaricati/scp accanto allo script.
#   - da GHCR: docker compose pull (login 'docker login ghcr.io' se il registry è privato).
# In 'auto' usiamo i file se c'è quello del tag esatto per ogni servizio richiesto, altrimenti GHCR.

# Il .tar.gz dell'immagine di un servizio per RELEASE_TAG in IMAGES_DIR: solo quello del tag esatto,
# mai un file di un'altra release (caricherebbe un'immagine diversa da quella che compose si aspetta).
_image_tar_for() {
    local exact="${IMAGES_DIR}/${1}-image-${RELEASE_TAG}.tar.gz"
    [[ -f "$exact" ]] && printf '%s' "$exact"
    return 0
}

# Risolvi 'auto': file solo se ci sono quelli del tag per TUTTI i servizi richiesti, altrimenti GHCR.
if [[ "$SOURCE_MODE" == auto ]]; then
    SOURCE_MODE=files
    for _svc in "${services[@]}"; do
        [[ -n "$(_image_tar_for "$_svc")" ]] || { SOURCE_MODE=ghcr; break; }
    done
fi

echo
echo -e "${BOLD}Acquisizione immagini${RESET}"
if [[ "$SOURCE_MODE" == files ]]; then
    info "Modalità 'da file': docker load dei .tar.gz in ${IMAGES_DIR} (nessun registry)"
    for _svc in "${services[@]}"; do
        _tar="$(_image_tar_for "$_svc")"
        if [[ -z "$_tar" ]]; then
            fail "Immagine per '${_svc}' non trovata in ${IMAGES_DIR} (${_svc}-image-${RELEASE_TAG}.tar.gz). Scaricala dalla Release ${RELEASE_TAG} o usa --from-ghcr."
            exit 1
        fi
        info "docker load '${_svc}' da ${_tar}"
        if gzip -dc "$_tar" | docker load; then
            ok "'${_svc}' caricata"
        else
            fail "docker load di '${_svc}' fallito (${_tar})"
            exit 1
        fi
    done
    # Un archivio rinominato o di un fork carica un'immagine con un altro nome: compose non la troverebbe e
    # la cercherebbe su GHCR durante il preflight. Qui si controlla che ci siano proprio quelle attese.
    _expected="$(docker compose "${compose_files[@]}" config --images "${services[@]}")"         || { fail "Impossibile ricavare le immagini attese da docker compose config"; exit 1; }
    while IFS= read -r _img; do
        [[ -z "$_img" ]] && continue
        if ! docker image inspect "$_img" >/dev/null 2>&1; then
            fail "Dopo il load manca l'immagine ${_img}: gli archivi in ${IMAGES_DIR} non sono quelli della release ${RELEASE_TAG} (o RELEASE_IMAGE_FRONTEND/BACKEND puntano altrove)."
            exit 1
        fi
    done <<< "$_expected"
    ok "Immagini caricate dai file (tag ${RELEASE_TAG})"
else
    info "Modalità 'da GHCR': docker compose pull"
    if docker compose "${compose_files[@]}" pull "${services[@]}"; then
        ok "Immagini scaricate (tag ${RELEASE_TAG})"
    else
        fail "Pull fallito: verifica RELEASE_TAG=${RELEASE_TAG}, la connettività o l'accesso a GHCR (docker login ghcr.io se privato). In alternativa scarica i .tar.gz dalla Release e usa --from-files."
        exit 1
    fi
fi

# ── PREFLIGHT (la produzione non viene toccata finché le immagini non sono sane) ──
# Avviamo le NUOVE immagini in una copia isolata su porte effimere (FRONTEND_PORT=0/
# BACKEND_PORT=0). `--wait` usa gli HEALTHCHECK: se non partono sane, ci fermiamo e il
# sito attuale resta intatto. Nessuna build: le immagini sono già quelle appena scaricate. Con --frontend
# parte anche il backend da cui dipende, con l'immagine in esecuzione fissata sopra.
echo
echo -e "${BOLD}Preflight${RESET}"
preflight() {
    env COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME}-pf" FRONTEND_PORT=0 BACKEND_PORT=0 \
        docker compose "${compose_files[@]}" "$@"
}
preflight down -v >/dev/null 2>&1 || true
info "Avvio isolato delle nuove immagini e attesa che siano sane..."
if preflight up -d --wait --wait-timeout 120 "${services[@]}"; then
    ok "Nuove immagini sane (verificate in isolamento)"
    preflight down -v >/dev/null 2>&1 || true
    # Backup prima di toccare la configurazione o i container: se fallisce, la produzione resta com'è.
    if [[ "$DEPLOY_BACKEND" == true ]]; then br1_backup_before_deploy || exit 1; fi
    br1_promote_config || { echo -e "  ${RED}ERR${RESET} Configurazione verificata ma non sostituibile (${BR1_SETTINGS_FILE}): la produzione NON è stata toccata" >&2; exit 1; }
else
    fail "Le nuove immagini non sono sane: la produzione NON è stata toccata"
    preflight logs --tail 20 || true
    preflight down -v >/dev/null 2>&1 || true
    exit 1
fi

# ── PUBBLICAZIONE (swap) ─────────────────────────────────────────────────────
echo
echo -e "${BOLD}Pubblicazione${RESET}"
info "Sostituzione dei container di produzione con le immagini ${RELEASE_TAG}..."
# Il file di configurazione è montato, non nell'immagine: `up` ricrea anche un servizio con immagine invariata
# quando la sua impronta (BR1_SETTINGS_FINGERPRINT, scripts/lib/br1-config.sh) è cambiata.
up_flags=(-d --wait --wait-timeout 120)
# Deploy parziale: senza --no-deps `up` ricreerebbe anche la dipendenza (il backend), senza backup.
[[ "$PARTIAL" == true ]] && up_flags+=(--no-deps)
docker compose "${compose_files[@]}" up "${up_flags[@]}" "${services[@]}"
ok "Container avviati e sani"

echo
echo -e "${BOLD}Pulizia${RESET}"
docker image prune -f --filter "dangling=true" >/dev/null
ok "Immagini orfane rimosse"
# Niente br1_cleanup_preflight_images qui: docker-compose.release.yml fissa `image:` a
# ghcr.io/...:${RELEASE_TAG}, quindi preflight e produzione puntano allo STESSO tag — compose
# non crea mai un'immagine "-pf-*" separata (solo container/rete cambiano nome). Il leak qui è
# un altro: i tag delle release precedenti, ripulito sotto.
_current_images=()
while IFS= read -r _img; do
    [[ -n "$_img" ]] && _current_images+=("$_img")
done < <(docker compose "${compose_files[@]}" config --images "${services[@]}" 2>/dev/null)
if (( ${#_current_images[@]} > 0 )); then
    br1_cleanup_old_release_images "${_current_images[@]}"
    ok "Tag locali delle release precedenti rimossi (restano su GHCR e nella Release per il rollback)"
fi

# ── COERENZA FRONTEND↔BACKEND (configurazione cambiata + deploy parziale) ──────
# Come deploy.sh: se il file effective è cambiato e hai deployato UN SOLO lato, l'altro (in
# esecuzione) ha la configurazione vecchia (ApiKey → 401, Api.Prefix → 404). `up` lo ricrea se la sua impronta è cambiata.
if [[ "$DEPLOY_FRONTEND" == false || "$DEPLOY_BACKEND" == false ]]; then
    echo
    echo -e "${BOLD}Coerenza frontend↔backend${RESET}"
    for _svc in frontend backend; do
        [[ " ${services[*]} " == *" ${_svc} "* ]] && continue
        if [[ " ${NO_ALIGN[*]-} " == *" ${_svc} "* ]]; then
            warn "'${_svc}' non riallineato: la sua immagine non ha un tag leggibile e ricrearlo la cambierebbe. Se la configurazione è cambiata, pubblica tutto senza --frontend/--backend."
        else
            br1_align_if_running "$_svc"
        fi
    done
fi

echo
echo -e "  ${GREEN}OK${RESET} Pubblicazione completata (${services[*]} @ ${RELEASE_TAG})"
echo "  Log:   FRONTEND_PORT=${FRONTEND_PORT} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME} docker compose ${compose_files[*]} logs -f"
