#!/usr/bin/env bash
# Motore colore: le garanzie di contrasto reggono su ogni preset spinto ai bordi (color-check.ts): brand difficili,
# tre tinte, colori.sfondo, toni, link senza sottolineatura, colori duri. E gli avvisi sui colori duri scattano.
# Exit: 0 a posto, 1 problemi, 2 strumenti mancanti (controllo saltato).

set -euo pipefail

# shellcheck source=scripts/lib/log.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/log.sh"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="${SCRIPT_DIR}/../../frontend"
TSX_BIN="${FRONTEND_DIR}/node_modules/.bin/tsx"
# shellcheck source=scripts/lib/gh-summary.sh
source "${SCRIPT_DIR}/../lib/gh-summary.sh"

if ! command -v node >/dev/null 2>&1; then
    warn "Node.js non trovato — controllo del motore colore saltato"
    exit 2
fi

if [[ ! -x "$TSX_BIN" ]]; then
    warn "tsx non installato localmente (npm ci mancante) — controllo del motore colore saltato"
    exit 2
fi

if [[ ! -f "${FRONTEND_DIR}/src/environments/environment.ts" ]]; then
    warn "environment.ts non generato (esegui 'npm run generate:statics' in frontend/) — controllo saltato"
    exit 2
fi

cd "$FRONTEND_DIR"

COLOR_LOG="$(mktemp)"
trap 'rm -f "$COLOR_LOG"' EXIT

if "$TSX_BIN" src/app/core/engine/scripts/checks/color-check.ts 2>&1 | tee "$COLOR_LOG"; then
    ok "motore colore a posto su ogni preset"
    gh_summary_append "### 🎨 Motore colore
✅ $(grep -F '[color-check] OK' "$COLOR_LOG" | sed 's/.*\] OK — //')"
else
    fail "garanzie del motore colore violate"
    gh_summary_append "### 🎨 Motore colore
❌ Una o più garanzie del motore colore violate

<details><summary>Dettaglio</summary>

\`\`\`
$(cat "$COLOR_LOG")
\`\`\`

</details>"
    exit 1
fi
