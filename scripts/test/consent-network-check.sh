#!/usr/bin/env bash
# =============================================================================
# consent-network-check.sh  —  Prima visita senza consenso su un server in esecuzione: apre le pagine degli audit, in
#                   ogni lingua, con un browser senza cookie e senza cliccare niente, e fallisce se una richiesta (della
#                   pagina, di un iframe o di un worker) va a un host dichiarato a consenso: gli host delle voci a consenso
#                   di CONSENT_MAP (da /internal/legal-facts) e gli host dei provider di embed. Vede solo il caricamento
#                   delle pagine, non le interazioni. Vedi consent-network-check.mjs.
#
# Utilizzo:  ./consent-network-check.sh BASE_URL [PATH ...]
# Exit code: 0 ok · 1 richieste a host a consenso · 2 dipendenze non disponibili (saltato)
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/lib/log.sh
source "${SCRIPT_DIR}/../lib/log.sh"
TSX_BIN="${SCRIPT_DIR}/../../frontend/node_modules/.bin/tsx"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
    sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
fi
if [[ $# -lt 1 ]]; then echo "Uso: $0 BASE_URL [PATH ...]" >&2; exit 1; fi
if ! command -v node >/dev/null 2>&1; then warn "Node.js non trovato — controllo saltato"; exit 2; fi
if [[ ! -x "$TSX_BIN" ]]; then warn "tsx non installato localmente (npm ci mancante) — controllo saltato"; exit 2; fi

if [[ -z "${PUPPETEER_EXECUTABLE_PATH:-}" ]]; then
    for candidate in "$(which google-chrome-stable 2>/dev/null || true)" "$(which google-chrome 2>/dev/null || true)" \
                     "$(which chromium-browser 2>/dev/null || true)" "$(which chromium 2>/dev/null || true)"; do
        if [[ -n "$candidate" && -x "$candidate" ]]; then export PUPPETEER_EXECUTABLE_PATH="$candidate"; break; fi
    done
fi

# tsx: lo script legge i provider di embed dal sorgente TypeScript dell'Engine.
"$TSX_BIN" "${SCRIPT_DIR}/consent-network-check.mjs" "$@"
