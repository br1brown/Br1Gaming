#!/usr/bin/env bash
# =============================================================================
# lint-check.sh  —  ESLint sul frontend (include regole accessibilità)
#
# Esegue npm run lint nella cartella frontend. Le violazioni bloccano
# il job CI frontend.
#
# Utilizzo:
#   ./lint-check.sh
#
# Exit code:
#   0  Nessun errore ESLint
#   1  Una o più violazioni
#   2  npm o ESLint locale non disponibili — test saltato
# =============================================================================

set -euo pipefail

# shellcheck source=scripts/lib/log.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/log.sh"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="${SCRIPT_DIR}/../../frontend"
ESLINT_BIN="${FRONTEND_DIR}/node_modules/.bin/eslint"
# shellcheck source=scripts/lib/gh-summary.sh
source "${SCRIPT_DIR}/../lib/gh-summary.sh"

if ! command -v npm >/dev/null 2>&1; then
    warn "npm non trovato — controllo ESLint saltato"
    exit 2
fi

if [[ ! -f "$ESLINT_BIN" ]]; then
    warn "ESLint non installato localmente (npm ci --include=dev mancante) — controllo saltato"
    exit 2
fi

cd "$FRONTEND_DIR"

LINT_LOG="$(mktemp)"
trap 'rm -f "$LINT_LOG"' EXIT

if npm run lint --silent 2>&1 | tee "$LINT_LOG"; then
    ok "ESLint superato"
    gh_summary_append "### 🧹 Lint (ESLint)
✅ Nessun errore"
else
    fail "ESLint ha trovato errori"
    gh_summary_append "### 🧹 Lint (ESLint)
❌ Errori trovati

<details><summary>Dettaglio</summary>

\`\`\`
$(tail -n 60 "$LINT_LOG")
\`\`\`

</details>"
    exit 1
fi
