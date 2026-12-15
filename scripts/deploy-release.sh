#!/usr/bin/env bash
# =============================================================================
# deploy-release.sh - Pubblica in produzione una RELEASE già pronta (immagini pre-costruite).
#
# Differenza da deploy.sh: NON compila nulla e NON serve il sorgente. Prende le immagini
# pre-costruite dalla CI (pull da GHCR oppure docker load dei .tar.gz allegati alla Release),
# le prova in isolamento su porte effimere (--wait sugli HEALTHCHECK) e SOLO se sono sane fa
# lo swap in produzione; se poi in produzione non partono sane, tornano configurazione e immagini
# di prima. Il modello è artifact-based: la VPS riceve un artefatto versionato, non un checkout git.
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
# Configurazione e segreti: come deploy.sh, in global-settings.json (+ override global-settings.local.json
# coi segreti REALI di produzione). Le immagini sono generiche;
# la config viene MONTATA a runtime (non è baked, tranne identità/SEO congelati in build).
# =============================================================================

set -euo pipefail

usage() { sed -n '2,33p' "$0" | sed 's/^# \{0,1\}//'; }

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
        --help|-h)    usage; exit 0 ;;
        # Un'opzione scritta male non si ignora: `--fronted` pubblicherebbe tutto invece del solo frontend.
        *) echo "  ERR opzione sconosciuta: $1" >&2; echo >&2; usage >&2; exit 2 ;;
    esac
done

# Default: se non specifichi nulla, pubblichi tutto.
if [[ "$DEPLOY_FRONTEND" == false && "$DEPLOY_BACKEND" == false ]]; then
    DEPLOY_FRONTEND=true
    DEPLOY_BACKEND=true
fi

# Tag effettivo (esportato: docker-compose.release.yml lo sostituisce in ${RELEASE_TAG}).
export RELEASE_TAG="${RELEASE_TAG:-latest}"

# Messaggi (scripts/lib/log.sh) e passi comuni con deploy.sh (scripts/lib/br1-config.sh): qui resta solo ciò che è di
# questo script, le immagini prese da una release (pull o load) e il tag fissato per servizio.
# shellcheck source=scripts/lib/log.sh
source "${ROOT}/scripts/lib/log.sh"
# shellcheck source=scripts/lib/br1-config.sh
source "${ROOT}/scripts/lib/br1-config.sh"

br1_check_prereqs docker-compose.release.yml
br1_prepare_config
# In modalità release l'hostname DEVE anche combaciare col FRONTEND_BASE_URL usato dalla CI (i canonical/sitemap sono
# baked nell'immagine): se differiscono, il sito è raggiungibile ma con URL SEO sbagliati.
br1_validate_config ". Imposta es. \"frontend\": { \"hostname\": \"miodominio.it\" } (stesso dominio del repository variable FRONTEND_BASE_URL usato dalla CI)."
ok "Versione immagini: RELEASE_TAG=${RELEASE_TAG}"
br1_network_warnings "Security.BehindProxy non è true: dietro un reverse proxy il rate limiter conterà tutti gli utenti come un solo IP. Imposta \"Security\": { \"BehindProxy\": true } in global-settings.local.json."
# File compose: base + override di release (immagini) + (se il backend è pubblico) l'esposizione.
br1_compose_files docker-compose.yml docker-compose.release.yml
br1_select_services " (tag ${RELEASE_TAG})"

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

br1_require_secrets

# ── CONTENUTI ANCORA SEGNAPOSTO (informativo, non bloccante) ─────────────────
# Come deploy.sh.
br1_warn_content || true

# ── MAILER (informativo) ─────────────────────────────────────────────────────
br1_mailer_state

# ── COPIE DI SICUREZZA (informativo, con Backup.MaxDays) ─────────────────────
# La Privacy Policy promette un'età massima delle copie, che vale solo se backup.sh gira anche fra un deploy e l'altro.
br1_backup_schedule_warnings

br1_check_ports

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

section "Acquisizione immagini"
if [[ "$SOURCE_MODE" == files ]]; then
    info "Modalità 'da file': docker load dei .tar.gz in ${IMAGES_DIR} (nessun registry)"
    for _svc in "${services[@]}"; do
        _tar="$(_image_tar_for "$_svc")"
        if [[ -z "$_tar" ]]; then
            die "Immagine per '${_svc}' non trovata in ${IMAGES_DIR} (${_svc}-image-${RELEASE_TAG}.tar.gz). Scaricala dalla Release ${RELEASE_TAG} o usa --from-ghcr."
        fi
        info "docker load '${_svc}' da ${_tar}"
        if gzip -dc "$_tar" | docker load; then
            ok "'${_svc}' caricata"
        else
            die "docker load di '${_svc}' fallito (${_tar})"
        fi
    done
    # Un archivio rinominato o di un fork carica un'immagine con un altro nome: compose non la troverebbe e
    # la cercherebbe su GHCR durante il preflight. Qui si controlla che ci siano proprio quelle attese.
    _expected="$(docker compose "${compose_files[@]}" config --images "${services[@]}")" \
        || die "Impossibile ricavare le immagini attese da docker compose config"
    while IFS= read -r _img; do
        [[ -z "$_img" ]] && continue
        if ! docker image inspect "$_img" >/dev/null 2>&1; then
            die "Dopo il load manca l'immagine ${_img}: gli archivi in ${IMAGES_DIR} non sono quelli della release ${RELEASE_TAG} (o RELEASE_IMAGE_FRONTEND/BACKEND puntano altrove)."
        fi
    done <<< "$_expected"
    ok "Immagini caricate dai file (tag ${RELEASE_TAG})"
else
    info "Modalità 'da GHCR': docker compose pull"
    if docker compose "${compose_files[@]}" pull "${services[@]}"; then
        ok "Immagini scaricate (tag ${RELEASE_TAG})"
    else
        die "Pull fallito: verifica RELEASE_TAG=${RELEASE_TAG}, la connettività o l'accesso a GHCR (docker login ghcr.io se privato). In alternativa scarica i .tar.gz dalla Release e usa --from-files."
    fi
fi

# ── PREFLIGHT (la produzione non viene toccata finché le immagini non sono sane) ──
# Avviamo le NUOVE immagini in una copia isolata su porte effimere (FRONTEND_PORT=0/
# BACKEND_PORT=0). `--wait` usa gli HEALTHCHECK: se non partono sane, ci fermiamo e il
# sito attuale resta intatto. Nessuna build: le immagini sono già quelle appena scaricate. Con --frontend
# parte anche il backend da cui dipende, con l'immagine in esecuzione fissata sopra.
section "Preflight"
preflight down -v >/dev/null 2>&1 || true
br1_preflight_healthy "Nuove immagini sane (verificate in isolamento)" "Le nuove immagini non sono sane: la produzione NON è stata toccata"

# ── PUBBLICAZIONE (swap) ─────────────────────────────────────────────────────
section "Pubblicazione"
br1_prepare_swap
info "Sostituzione dei container di produzione con le immagini ${RELEASE_TAG}..."
br1_swap_or_rollback

br1_prune_dangling
# Niente br1_cleanup_preflight_images qui: docker-compose.release.yml fissa `image:` a
# ghcr.io/...:${RELEASE_TAG}, quindi preflight e produzione puntano allo STESSO tag — compose
# non crea mai un'immagine "_pf-*" separata (solo container/rete cambiano nome). Il leak qui è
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
# L'altro lato resta all'immagine in esecuzione (fissata sopra): se gira, si riallinea alla configurazione.
br1_align_unpublished "${services[*]} @ ${RELEASE_TAG}"

echo
echo -e "  ${GREEN}OK${RESET} Pubblicazione completata (${services[*]} @ ${RELEASE_TAG})"
echo "  Log:   FRONTEND_PORT=${FRONTEND_PORT} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME} docker compose ${compose_files[*]} logs -f"
