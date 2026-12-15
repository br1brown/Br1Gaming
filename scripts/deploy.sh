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
# Se poi non parte sana in produzione, tornano configurazione e immagini di prima (non i dati
# già scritti dal backend nuovo: per quelli c'è il backup).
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

usage() { sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'; }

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
        --help|-h)  usage; exit 0 ;;
        # Un'opzione scritta male non si ignora: `--fronted` pubblicherebbe tutto invece del solo frontend.
        *) echo "  ERR opzione sconosciuta: $1" >&2; echo >&2; usage >&2; exit 2 ;;
    esac
done

# Default: se non specifichi nulla, pubblichi tutto.
if [[ "$DEPLOY_FRONTEND" == false && "$DEPLOY_BACKEND" == false ]]; then
    DEPLOY_FRONTEND=true
    DEPLOY_BACKEND=true
fi

# Messaggi (scripts/lib/log.sh) e passi comuni con deploy-release.sh (scripts/lib/br1-config.sh): qui resta solo ciò
# che è di questo script, la build delle immagini sulla macchina.
# shellcheck source=scripts/lib/log.sh
source "${ROOT}/scripts/lib/log.sh"
# shellcheck source=scripts/lib/br1-config.sh
source "${ROOT}/scripts/lib/br1-config.sh"

# shellcheck disable=SC2119  # nessun compose in più: deploy.sh usa il solo docker-compose.yml
br1_check_prereqs
br1_prepare_config
br1_validate_config " e gli URL SEO userebbero example.com. Imposta es. \"frontend\": { \"hostname\": \"miodominio.it\" }."
br1_network_warnings "Security.BehindProxy non è true: se pubblichi dietro un reverse proxy (es. nginx) il rate limiter conterà tutti gli utenti come un solo IP. Imposta \"Security\": { \"BehindProxy\": true } in global-settings.local.json."
br1_compose_files docker-compose.yml
br1_select_services
br1_require_secrets

# ── MAILER (informativo) ─────────────────────────────────────────────────────
br1_mailer_state

# ── CONTENUTI ANCORA SEGNAPOSTO (informativo, non bloccante) ─────────────────
# Checklist di pre-lancio incorporata qui invece che in un documento a parte: un promemoria letto
# solo quando pubblichi davvero è più utile di uno che nessuno riapre. Non blocca perché non sono
# errori. L'identità non la guarda il deploy: senza mail del titolare la ferma GET /identity, e il frontend non parte.
section "Contenuti"
br1_warn_content || ok "Nome del progetto personalizzato (project.name)"

# ── COPIE DI SICUREZZA (informativo, con Backup.MaxDays) ─────────────────────
# La Privacy Policy promette un'età massima delle copie, che vale solo se backup.sh gira anche fra un deploy e l'altro.
br1_backup_schedule_warnings

br1_check_ports

# ── BUILD + PREFLIGHT (la produzione non viene toccata finché la nuova build non è sana) ──
# Costruiamo e avviamo le NUOVE immagini in una copia isolata su porte effimere. `--wait` usa gli
# HEALTHCHECK dei Dockerfile: se la build non compila O non parte sana, ci fermiamo qui e il sito
# attuale resta intatto.
section "Build + preflight"
preflight down -v >/dev/null 2>&1 || true
# --pull: riscarica le immagini base (node, dotnet) invece di usare una copia vecchia in cache, che
# potrebbe non soddisfare più le versioni richieste dalle dipendenze. La build di produzione sotto
# trova poi la base già aggiornata.
if [[ "$NO_CACHE" == true ]]; then
    preflight build --pull --no-cache "${services[@]}"
else
    preflight build --pull "${services[@]}"
fi
br1_preflight_healthy "Nuova build sana (verificata in isolamento)" "La nuova build non è sana: la produzione NON è stata toccata"

# ── PUBBLICAZIONE (swap) ─────────────────────────────────────────────────────
# Il preflight ha buildato sotto il progetto "_pf", quindi le immagini di produzione
# vanno ricostruite esplicitamente: senza questa build, `up` riuserebbe l'immagine
# del deploy precedente. La build attinge alla cache calda del preflight (istantaneo)
# e `--wait` ricontrolla la salute sulle porte reali. Si builda PRIMA di promuovere la
# configurazione: se la build fallisce, in produzione restano container e configurazione di prima.
section "Pubblicazione"
info "Build delle immagini di produzione (dalla cache del preflight)..."
docker compose "${compose_files[@]}" build "${services[@]}" \
    || die "Build delle immagini di produzione fallita: la produzione NON è stata toccata"
br1_prepare_swap
info "Sostituzione dei container di produzione..."
br1_swap_or_rollback

br1_prune_dangling

br1_cleanup_preflight_images
ok "Immagini di preflight e build cache orfana rimosse"

# ── COERENZA FRONTEND↔BACKEND (configurazione cambiata + deploy parziale) ──────
br1_align_unpublished "${services[*]}"

echo
echo -e "  ${GREEN}OK${RESET} Pubblicazione completata (${services[*]})"
echo "  Log:   FRONTEND_PORT=${FRONTEND_PORT} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME} docker compose ${compose_files[*]} logs -f"
echo "  Stato: FRONTEND_PORT=${FRONTEND_PORT} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME} docker compose ${compose_files[*]} ps"
echo
