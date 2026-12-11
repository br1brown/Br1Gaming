#!/usr/bin/env bash
# og:image ricavate dal design system: impaginazione, contrasto e misure su ogni preset (og-check.ts).
# OG_CHECK_FONTS=1 prova anche tutti i SystemFont (scarica i pacchetti che mancano); OG_CHECK_OUT=<cartella> salva un campione.
# Exit: 0 a posto, 1 problemi, 2 strumenti mancanti (controllo saltato).

set -euo pipefail

if [[ -t 1 ]]; then
    GREEN='\033[0;32m'; RED='\033[0;31m'; RESET='\033[0m'
else
    GREEN=''; RED=''; RESET=''
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="${SCRIPT_DIR}/../../frontend"
TSX_BIN="${FRONTEND_DIR}/node_modules/.bin/tsx"
# shellcheck source=scripts/lib/gh-summary.sh
source "${SCRIPT_DIR}/../lib/gh-summary.sh"

if ! command -v node >/dev/null 2>&1; then
    echo "  WARN Node.js non trovato — controllo og:image saltato"
    exit 2
fi

if [[ ! -x "$TSX_BIN" ]]; then
    echo "  WARN tsx non installato localmente (npm ci mancante) — controllo og:image saltato"
    exit 2
fi

if [[ ! -f "${FRONTEND_DIR}/src/environments/environment.ts" ]]; then
    echo "  WARN environment.ts non generato (esegui 'npm run generate:statics' in frontend/) — controllo saltato"
    exit 2
fi

cd "$FRONTEND_DIR"

OG_LOG="$(mktemp)"
trap 'rm -f "$OG_LOG"' EXIT

if "$TSX_BIN" src/app/core/engine/scripts/checks/og-check.ts 2>&1 | tee "$OG_LOG"; then
    echo -e "  ${GREEN}OK${RESET} og:image a posto su ogni preset"
    gh_summary_append "### 🖼️ og:image
✅ $(grep -F '[og-check] OK' "$OG_LOG" | sed 's/.*\] OK — //')"
else
    echo -e "  ${RED}ERR${RESET} og:image fuori regola" >&2
    gh_summary_append "### 🖼️ og:image
❌ Una o più og:image fuori regola

<details><summary>Dettaglio</summary>

\`\`\`
$(cat "$OG_LOG")
\`\`\`

</details>"
    exit 1
fi
