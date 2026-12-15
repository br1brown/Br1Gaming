#!/usr/bin/env bash
# =============================================================================
# webopt-sizes-check.sh  —  Le larghezze webopt del backend e del frontend coincidono
#
# Le larghezze richiedibili per un'immagine ridimensionata sono scritte due volte, una
# per lato: `ALLOWED_WIDTHS` in frontend/src/app/core/engine/asset-config.ts (la fonte,
# che usa il proxy /cdn-cgi/asset) e `AllowedWebOptSizes` in
# backend/Engine/Controllers/EngineBlobController.cs (GET /blob/{slug}?webopt=true&size=N).
# Una larghezza presente da un lato solo dà al browser una copia della dimensione di
# ripiego senza nessun errore. Qui si confrontano gli elenchi, e che `DefaultWebOptSize`
# del backend sia la mediana dell'elenco, come dice il suo commento.
#
# Utilizzo:
#   ./webopt-sizes-check.sh
#
# Exit code:
#   0  Stesse larghezze dai due lati
#   1  Elenchi diversi, ripiego che non è la mediana, o un elenco non trovato
#   2  Node.js non disponibile — test saltato
# =============================================================================

set -euo pipefail

# shellcheck source=scripts/lib/log.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/log.sh"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/lib/gh-summary.sh
source "${SCRIPT_DIR}/../lib/gh-summary.sh"

if ! command -v node >/dev/null 2>&1; then
    warn "Node.js non trovato — controllo larghezze webopt saltato"
    exit 2
fi

ROOT="${SCRIPT_DIR}/../.."
# Su Git Bash/Windows Node.js è il binario Win32: vuole C:/Users/..., non /c/Users/... (br1_native_path, log.sh).
ROOT="$(br1_native_path "$ROOT")"

SIZES_LOG="$(mktemp)"
trap 'rm -f "$SIZES_LOG"' EXIT

set +e
ROOT="$ROOT" node -e "
const fs = require('fs');
const cs = fs.readFileSync(process.env.ROOT + '/backend/Engine/Controllers/EngineBlobController.cs', 'utf8');
const ts = fs.readFileSync(process.env.ROOT + '/frontend/src/app/core/engine/asset-config.ts', 'utf8');
const numeri = testo => testo.split(',').map(s => Number(s.trim())).filter(n => Number.isInteger(n));

// C#: \`int[] AllowedWebOptSizes = [ … ];\` e \`const int DefaultWebOptSize = N;\`.
const backend = /AllowedWebOptSizes\s*=\s*\[([^\]]*)\]/.exec(cs);
const ripiego = /const\s+int\s+DefaultWebOptSize\s*=\s*(\d+)/.exec(cs);
// TypeScript: \`export const ALLOWED_WIDTHS = [ … ] as const\`.
const frontend = /export\s+const\s+ALLOWED_WIDTHS\s*=\s*\[([^\]]*)\]/.exec(ts);
if (!backend || !frontend || !ripiego) {
    console.error('    elenco non trovato: ' + [!backend && 'AllowedWebOptSizes', !ripiego && 'DefaultWebOptSize', !frontend && 'ALLOWED_WIDTHS'].filter(Boolean).join(', '));
    process.exit(1);
}
const b = numeri(backend[1]), f = numeri(frontend[1]);
let errori = 0;
if (b.join(',') !== f.join(',')) {
    errori++;
    console.error('    larghezze: backend [' + b.join(', ') + '], frontend [' + f.join(', ') + ']');
}
const ordinate = [...b].sort((x, y) => x - y);
if (ordinate.join(',') !== b.join(',')) {
    errori++;
    console.error('    larghezze del backend non in ordine crescente: [' + b.join(', ') + ']');
}
const mediana = ordinate[Math.floor(ordinate.length / 2)];
if (Number(ripiego[1]) !== mediana) {
    errori++;
    console.error('    DefaultWebOptSize ' + ripiego[1] + ' non è la mediana dell\'elenco (' + mediana + ')');
}
if (!errori) console.log('  ' + b.length + ' larghezze, uguali dai due lati; ripiego ' + mediana);
process.exit(errori ? 1 : 0);
" 2>&1 | tee "$SIZES_LOG"
code=${PIPESTATUS[0]}
set -e

if [[ $code -eq 0 ]]; then
    ok "Larghezze webopt di backend e frontend allineate"
    gh_summary_append "### 🖼️ Larghezze webopt backend / frontend
✅ Allineate"
    exit 0
fi

fail "Larghezze webopt diverse fra EngineBlobController.cs e asset-config.ts"
gh_summary_append "### 🖼️ Larghezze webopt backend / frontend
❌ Elenchi o ripiego diversi fra i due lati

\`\`\`
$(sed -n 's/^    //p' "$SIZES_LOG" || true)
\`\`\`"
exit 1
