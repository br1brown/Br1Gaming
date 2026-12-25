#!/usr/bin/env bash
# =============================================================================
# public-test.sh — Alza lo stack dietro un reverse proxy nginx, come lo vedrebbe
#                  un visitatore esterno, e lo lascia acceso per l'audit live
#                  (Pa11y + Lighthouse, live-test.sh). NON fa deploy in produzione.
#
# scripts/deploy.sh resta dedicato alla sola pubblicazione; questo harness di test vive qui.
# Lo usa la CI (job live-tests).
#
# Uso:
#   bash scripts/test/public-test.sh                 # alza lo stack su :8088 e lo lascia su
#   bash scripts/test/public-test.sh --down-after    # lo spegne alla fine
#   bash scripts/test/public-test.sh --public-port 9090
#   bash scripts/test/public-test.sh --no-cache
#
# Poi:
#   bash scripts/test/live-test.sh http://localhost:8088
#
# Teardown:
#   bash scripts/test/public-test.sh --down          # spegne lo stack di test e basta
#
# Lo stack di test è un progetto Compose a sé (nome del progetto + "-pt", con i suoi volumi e il suo file di
# configurazione): lanciato nella cartella di un sito pubblicato non tocca né i container né la config di produzione.
# =============================================================================

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
# shellcheck source=scripts/lib/log.sh
source "${ROOT}/scripts/lib/log.sh"

NO_CACHE=false
DOWN_AFTER=false
DOWN_ONLY=false
PUBLIC_HOST="localhost"
PUBLIC_PORT="8088"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --no-cache) NO_CACHE=true; shift ;;
        --down-after) DOWN_AFTER=true; shift ;;
        --down) DOWN_ONLY=true; shift ;;
        --public-host) PUBLIC_HOST="$2"; shift 2 ;;
        --public-port) PUBLIC_PORT="$2"; shift 2 ;;
        *) die "opzione sconosciuta: $1" ;;
    esac
done

command -v docker >/dev/null 2>&1 || die "Docker non trovato"
command -v node >/dev/null 2>&1 || die "Node.js non trovato"

# shellcheck source=scripts/lib/br1-config.sh
source "${ROOT}/scripts/lib/br1-config.sh"
# File di configurazione e nome di progetto propri: quelli di default sono della produzione (il file montato dai
# container pubblicati, il nome dei loro container e volumi), e uno stack di test non deve né riscriverli né ricrearli.
br1_load_config ./.br1-settings.public-test.json || die "Lettura/merge della config fallito"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME}-pt"

compose_files=(-f docker-compose.yml)
[[ "${EXPOSE_BACKEND:-no}" == "yes" && -f docker-compose.backend-exposed.yml ]] && compose_files+=(-f docker-compose.backend-exposed.yml)
compose_files+=(-f docker-compose.public-test.yml)

compose_test() {
    env \
        PUBLIC_TEST_PORT="${PUBLIC_PORT}" \
        PUBLIC_TEST_BASE_URL="http://${PUBLIC_HOST}:${PUBLIC_PORT}" \
        PUBLIC_TEST_ALLOWED_HOSTS="${PUBLIC_HOST}" \
        BACKEND_PORT="${BACKEND_PORT:-8080}" \
        docker compose "${compose_files[@]}" "$@"
}

# NB: deve uscire con 0 quando non c'è nulla da fare. Un `[[ ]] && {...}` qui
# ritornerebbe 1 con DOWN_AFTER=false e, girando sul trap EXIT come ultimo comando,
# farebbe terminare l'intero script con codice 1 anche a stack avviato correttamente.
cleanup() {
    if [[ "$DOWN_AFTER" == true ]]; then
        info "Arresto dello stack di test..."
        compose_test down
    fi
}

# --down: solo lo spegnimento, con le stesse variabili dell'avvio (Compose le vuole anche per `down`).
if [[ "$DOWN_ONLY" == true ]]; then
    info "Arresto dello stack di test..."
    compose_test down
    exit 0
fi

trap cleanup EXIT

echo
echo -e "${BOLD}Public test${RESET}"
info "URL pubblico: http://${PUBLIC_HOST}:${PUBLIC_PORT}"

# --pull: immagini base (node, dotnet) aggiornate, non una copia vecchia in cache.
if [[ "$NO_CACHE" == true ]]; then
    compose_test build --pull --no-cache
else
    compose_test build --pull
fi

# --wait usa gli HEALTHCHECK di frontend/backend; il proxy parte dopo il frontend.
compose_test up -d --wait --wait-timeout 120

# Verifica che il proxy pubblico risponda (è il punto d'ingresso dei test live).
for i in $(seq 1 30); do
    status="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:${PUBLIC_PORT}/health" || true)"
    [[ "$status" == "200" ]] && break
    sleep 2
done
if [[ "${status:-}" == "200" ]]; then
    ok "Proxy pubblico raggiungibile (HTTP 200)"
else
    fail "Il proxy pubblico non risponde su /health"
    compose_test logs --tail 20
    exit 1
fi

echo
ok "Stack di test pronto su http://${PUBLIC_HOST}:${PUBLIC_PORT}"
