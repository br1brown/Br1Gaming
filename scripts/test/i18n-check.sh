#!/usr/bin/env bash
# =============================================================================
# i18n-check.sh  —  Verifica completezza file i18n per tutte le lingue
#
# Legge le lingue da global-settings.json (Localization.SupportedLanguages) e verifica che
# ogni catalogo (basic, addon) abbia le stesse chiavi in tutte le lingue, e che ogni chiave
# scritta nel codice esista in un catalogo. I controlli stanno in i18n-checks.mjs: questo
# script lo lancia e ne riporta l'esito (console e Job Summary).
#
# Utilizzo:
#   ./i18n-check.sh
#
# Exit code:
#   0  Tutti i file presenti e chiavi sincronizzate
#   1  File mancanti, chiavi non allineate, o (con più lingue) una chiave scritta nel codice
#      ('chiave' | translate, translate.translate('chiave')) assente da basic e addon. Con una
#      lingua sola quella è solo un avviso: translate() restituisce il testo così com'è.
#   2  Node.js non disponibile — test saltato
# =============================================================================

set -euo pipefail

# shellcheck source=scripts/lib/log.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/log.sh"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
    sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
fi

if ! command -v node >/dev/null 2>&1; then
    warn "Node.js non trovato — controllo i18n saltato"
    exit 2
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
I18N_DIR="${SCRIPT_DIR}/../../frontend/src/assets/i18n"
APP_DIR="${SCRIPT_DIR}/../../frontend/src/app"
SETTINGS_JSON="${SCRIPT_DIR}/../../global-settings.json"
# shellcheck source=scripts/lib/gh-summary.sh
source "${SCRIPT_DIR}/../lib/gh-summary.sh"

# Duplica tutto l'output (stdout+stderr) anche su file: il Job Summary in fondo ne
# riusa le righe dei problemi.
I18N_LOG="$(mktemp)"
trap 'rm -f "$I18N_LOG"' EXIT
exec > >(tee "$I18N_LOG") 2>&1

# Su Git Bash/Windows Node.js è il binario Win32: vuole C:/Users/..., non /c/Users/... (br1_native_path, log.sh).
I18N_DIR="$(br1_native_path "$I18N_DIR")"
APP_DIR="$(br1_native_path "$APP_DIR")"
SETTINGS_JSON="$(br1_native_path "$SETTINGS_JSON")"
CHECKS="$(br1_native_path "${SCRIPT_DIR}/i18n-checks.mjs")"

if node "$CHECKS" "$SETTINGS_JSON" "$I18N_DIR" "$APP_DIR"; then
    ok "Controllo i18n superato: cataloghi allineati, ogni chiave usata esiste"
    gh_summary_append "### 🌍 Completezza i18n
✅ Cataloghi allineati fra le lingue, ogni chiave usata nel codice esiste"
    exit 0
fi

fail "Controllo i18n fallito (vedi sopra)"
gh_summary_append "### 🌍 Completezza i18n
❌ File mancanti, chiavi non allineate fra le lingue o chiavi usate nel codice ma assenti

<details><summary>Dettaglio</summary>

\`\`\`
$(grep -E 'chiave mancante|File mancante|chiave usata' "$I18N_LOG" || true)
\`\`\`

</details>"
exit 1
