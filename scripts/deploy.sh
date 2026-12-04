#!/usr/bin/env bash
# =============================================================================
# deploy.sh - Pubblicazione SOURCE-BASED: builda le immagini QUI (sulla macchina) e fa lo swap.
#
# Comodo per SVILUPPO e TEST, o per una VPS che builda da sé senza una CI. In PRODUZIONE è
# invece consigliato il modello ARTIFACT-BASED: la CI builda le immagini a ogni tag e le pubblica
# su GHCR, la VPS le SCARICA con ./deploy-release.sh (niente sorgente, niente git pull, niente
# build in loco). Vedi RELEASE.md. Questo script resta valido e supportato per i casi qui sopra.
#
# Uso:
#   ./deploy.sh                      Pubblica frontend + backend
#   ./deploy.sh --frontend           Pubblica solo il frontend
#   ./deploy.sh --backend            Pubblica solo il backend (privato o pubblico secondo config)
#   ./deploy.sh --no-cache           Forza la build Docker ignorando la cache
#   ./deploy.sh --no-backup          Pubblica anche se il backup prima del rilascio non riesce
#   ./deploy.sh --help               Mostra questo messaggio
#
# Modello: leggi la config, controlla i segreti, poi un preflight isolato (build +
# avvio su porte effimere con --wait sugli HEALTHCHECK). Solo se la nuova build è SANA
# si fa lo swap in produzione: se non compila o non parte, il sito attuale resta intatto.
# I conflitti di porta vengono solo segnalati: nessun container viene fermato automaticamente.
#
# Backend privato vs pubblico: si decide con 'backend.public' in global-settings.local.json
# (true -> esposto sull'host tramite docker-compose.backend-exposed.yml).
#
# Sviluppo locale: usa lo script del frontend + Visual Studio per il backend
# (non c'è più un dev-via-Docker).
#
# Configurazione: tutto vive in global-settings.json (+ override global-settings.local.json).
# =============================================================================

set -euo pipefail

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
    sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Risali fino alla root del progetto (dove sta docker-compose.yml): così lo script funziona
# sia da scripts/ nel repo, sia accanto al compose (deploy bundle), sia da un symlink.
while [[ "$ROOT" != "/" && ! -f "$ROOT/docker-compose.yml" ]]; do ROOT="$(dirname "$ROOT")"; done
cd "$ROOT"

# Variabili di stato
NO_CACHE=false
DEPLOY_FRONTEND=false
DEPLOY_BACKEND=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        --frontend) DEPLOY_FRONTEND=true; shift ;;
        --backend)  DEPLOY_BACKEND=true; shift ;;
        --no-cache) NO_CACHE=true; shift ;;
        --no-backup) export BR1_BACKUP_OPTIONAL=true; shift ;;
        *) echo "  WARN opzione sconosciuta ignorata: $1" >&2; shift ;;
    esac
done

# Default: se non specifichi nulla, pubblichi tutto.
if [[ "$DEPLOY_FRONTEND" == false && "$DEPLOY_BACKEND" == false ]]; then
    DEPLOY_FRONTEND=true
    DEPLOY_BACKEND=true
fi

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
# Hostname obbligatorio quando pubblichi il frontend. Senza, l'SSR è fail-closed: accetta solo
# gli host locali, quindi al dominio reale risponde 421 (e sitemap/canonical/og userebbero
# example.com). Insidioso: l'healthcheck del preflight gira su localhost e PASSEREBBE, quindi
# il deploy sembrerebbe riuscito mentre il sito è irraggiungibile dal dominio vero.
if [[ "$DEPLOY_FRONTEND" == true && -z "${FRONTEND_BASE_URL:-}" ]]; then
    fail "frontend.hostname non impostato in global-settings.local.json: il sito risponderebbe 421 al dominio reale e gli URL SEO userebbero example.com. Imposta es. \"frontend\": { \"hostname\": \"miodominio.it\" }."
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
# Avviso (non bloccante): dietro un reverse proxy serve BehindProxy=true, altrimenti il rate
# limiter del backend vede l'IP del proxy per OGNI utente → li conta come uno solo → 500 req/min
# condivise da tutti (429 intermittenti sotto traffico modesto). Se NON usi un proxy, ignora.
if [[ "$DEPLOY_BACKEND" == true && "${BEHIND_PROXY:-no}" != "yes" ]]; then
    warn "Security.BehindProxy non è true: se pubblichi dietro un reverse proxy (es. nginx) il rate limiter conterà tutti gli utenti come un solo IP. Imposta \"Security\": { \"BehindProxy\": true } in global-settings.local.json."
fi
br1_check_loopback_bind

# File compose: base + (se il backend è pubblico) l'override che lo espone sull'host.
compose_files=(-f docker-compose.yml)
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
info "Pubblico: ${services[*]}"

# ── GUARD SEGRETI DI PRODUZIONE (automatico) ─────────────────────────────────
# Se hai lasciato i segreti segnaposto/deboli di default, ci fermiamo qui: non puoi
# pubblicare per sbaglio col segnaposto dell'esempio.
echo
echo -e "${BOLD}Controllo segreti${RESET}"
br1_check_secrets
if (( ERRORS > 0 )); then
    echo
    echo -e "  ${RED}ERR${RESET} Correggi i segreti in global-settings.local.json prima di pubblicare" >&2
    exit 1
fi

# ── MAILER (informativo) ─────────────────────────────────────────────────────
br1_mailer_state

# ── CONTENUTI ANCORA SEGNAPOSTO (informativo, non bloccante) ─────────────────
# Checklist di pre-lancio incorporata qui invece che in un documento a parte: un promemoria letto
# solo quando pubblichi davvero è più utile di uno che nessuno riapre. Non blocca perché non sono
# errori: identity.json vuoto è uno stato finale legittimo (footer/legal si nascondono da soli).
# Logica condivisa con deploy-release.sh in scripts/lib/br1-config.sh.
echo
echo -e "${BOLD}Contenuti${RESET}"
_content_warns="$(br1_content_placeholder_warnings 1)"
if [[ -n "$_content_warns" ]]; then
    while IFS= read -r _w; do [[ -n "$_w" ]] && warn "$_w"; done <<< "$_content_warns"
else
    ok "Identità di progetto personalizzata (project.name, identity.json)"
fi

# ── CONTROLLO PORTE (solo avviso, nessuna chiusura automatica) ───────────────
echo
echo -e "${BOLD}Controllo porte${RESET}"
[[ "$DEPLOY_FRONTEND" == true ]] && br1_check_port "${FRONTEND_PORT}"
[[ "$DEPLOY_BACKEND" == true && "${EXPOSE_BACKEND:-no}" == "yes" && -n "${BACKEND_PORT:-}" ]] && br1_check_port "${BACKEND_PORT}"

# ── BUILD + PREFLIGHT (la produzione non viene toccata finché la nuova build non è sana) ──
# Costruiamo e avviamo le NUOVE immagini in una copia isolata su porte effimere
# (FRONTEND_PORT=0/BACKEND_PORT=0: Docker assegna porte libere, niente collisioni con
# la produzione). `--wait` usa gli HEALTHCHECK dei Dockerfile: se la build non compila
# O non parte sana, ci fermiamo qui e il sito attuale resta intatto.
echo
echo -e "${BOLD}Build + preflight${RESET}"
preflight() {
    env COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME}-pf" FRONTEND_PORT=0 BACKEND_PORT=0 \
        docker compose "${compose_files[@]}" "$@"
}
preflight down -v >/dev/null 2>&1 || true
# --pull: riscarica le immagini base (node, dotnet) invece di usare una copia vecchia in cache, che
# potrebbe non soddisfare più le versioni richieste dalle dipendenze. La build di produzione sotto
# trova poi la base già aggiornata.
if [[ "$NO_CACHE" == true ]]; then
    preflight build --pull --no-cache "${services[@]}"
else
    preflight build --pull "${services[@]}"
fi
info "Avvio isolato delle nuove immagini e attesa che siano sane..."
if preflight up -d --wait --wait-timeout 120 "${services[@]}"; then
    ok "Nuova build sana (verificata in isolamento)"
    preflight down -v >/dev/null 2>&1 || true
    # Backup prima di toccare la configurazione o i container: se fallisce, la produzione resta com'è.
    if [[ "$DEPLOY_BACKEND" == true ]]; then br1_backup_before_deploy || exit 1; fi
    br1_promote_config || { echo -e "  ${RED}ERR${RESET} Configurazione verificata ma non sostituibile (${BR1_SETTINGS_FILE}): la produzione NON è stata toccata" >&2; exit 1; }
else
    fail "La nuova build non è sana: la produzione NON è stata toccata"
    preflight logs --tail 20 || true
    preflight down -v >/dev/null 2>&1 || true
    exit 1
fi

# ── PUBBLICAZIONE (swap) ─────────────────────────────────────────────────────
# Il preflight ha buildato sotto il progetto "-pf", quindi le immagini di produzione
# vanno ricostruite esplicitamente: senza questa build, `up` riuserebbe l'immagine
# del deploy precedente. La build attinge alla cache calda del preflight (istantaneo)
# e `--wait` ricontrolla la salute sulle porte reali.
echo
echo -e "${BOLD}Pubblicazione${RESET}"
info "Build delle immagini di produzione (dalla cache del preflight)..."
docker compose "${compose_files[@]}" build "${services[@]}"
info "Sostituzione dei container di produzione..."
# Il file di configurazione è montato, non nell'immagine: `up` ricrea anche un servizio con immagine invariata
# quando la sua impronta (BR1_SETTINGS_FINGERPRINT, scripts/lib/br1-config.sh) è cambiata.
up_flags=(-d --wait --wait-timeout 120)
# Deploy parziale: senza --no-deps `up` ricreerebbe anche la dipendenza (il backend), senza backup.
[[ "$DEPLOY_FRONTEND" == false || "$DEPLOY_BACKEND" == false ]] && up_flags+=(--no-deps)
docker compose "${compose_files[@]}" up "${up_flags[@]}" "${services[@]}"
ok "Container avviati e sani"

echo
echo -e "${BOLD}Pulizia${RESET}"
docker image prune -f --filter "dangling=true" >/dev/null
ok "Immagini orfane rimosse"

br1_cleanup_preflight_images
ok "Immagini di preflight e build cache orfana rimosse"

# ── COERENZA FRONTEND↔BACKEND (configurazione cambiata + deploy parziale) ──────
# Frontend SSR e backend leggono il file effective (montato read-only) una sola volta all'avvio. Se è
# cambiato e hai deployato UN SOLO lato, quello non deployato ma in esecuzione ha la configurazione
# vecchia: ApiKey diversa → 401 su ogni /api, Api.Prefix diverso → 404. Il file è montato, non nell'immagine:
# `up` lo ricrea con la stessa immagine, e solo se la sua impronta è cambiata. Se il frontend compilato non
# coincide più (Features, Api.Prefix), il suo controllo d'avvio lo ferma e va ripubblicato.
if [[ "$DEPLOY_FRONTEND" == false || "$DEPLOY_BACKEND" == false ]]; then
    echo
    echo -e "${BOLD}Coerenza frontend↔backend${RESET}"
    [[ "$DEPLOY_FRONTEND" == false ]] && br1_align_if_running frontend
    [[ "$DEPLOY_BACKEND"  == false ]] && br1_align_if_running backend
fi

echo
echo -e "  ${GREEN}OK${RESET} Pubblicazione completata (${services[*]})"
echo "  Log:   FRONTEND_PORT=${FRONTEND_PORT} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME} docker compose ${compose_files[*]} logs -f"
echo "  Stato: FRONTEND_PORT=${FRONTEND_PORT} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME} docker compose ${compose_files[*]} ps"
echo
