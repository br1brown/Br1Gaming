#!/usr/bin/env bash
# =============================================================================
# run-all.sh  —  Orchestratore: esegue tutti gli script di test in sequenza
#
# Chiama ogni script di test uno per uno, raccoglie i fallimenti e riporta
# il risultato complessivo. Per audit completi in locale, a richiesta: né il deploy né
# la CI lo chiamano (la CI lancia i singoli script).
#
# Utilizzo:
#   ./run-all.sh [BASE_URL]
#
# Esempio:
#   ./run-all.sh http://localhost:3000
#
# Exit code:
#   0  Tutti i test superati (o saltati se opzionali)
#   1  Uno o più test falliti (o obbligatori saltati)
#
# Come dichiarare un test obbligatorio:
#   run_test --required "Nome" script.sh
#   → se lo script non può girare (exit 2), il risultato complessivo è un fallimento.
#   Senza --required il test è opzionale: salta senza bloccare.
#
# Limitazione nota — test sull'host, non nei container:
#   Questo script gira sulla macchina host, non dentro Docker. Se mancano node/npm
#   o le dipendenze del frontend (npm ci), i test che li richiedono escono con
#   exit 2 e vengono saltati; l'audit live salta anche se il server non risponde.
# =============================================================================

set -euo pipefail

# shellcheck source=scripts/lib/log.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/log.sh"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE_URL="${1:-http://localhost:3000}"

FAILURES=0

# -----------------------------------------------------------------------------
# run_test [--required] "Nome" script.sh [args...]
#
# Exit code dello script figlio:
#   0  → OK
#   1  → fallito  → sempre un errore
#   2  → saltato  → errore solo se --required
# -----------------------------------------------------------------------------
run_test() {
    local required=false
    if [[ "${1:-}" == "--required" ]]; then
        required=true
        shift
    fi

    local name="$1"; shift

    echo
    echo -e "${BOLD}══ ${name} ══${RESET}"

    local exit_code=0
    bash "$@" || exit_code=$?

    case $exit_code in
        0)
            ;;
        2)
            if $required; then
                fail "Test obbligatorio saltato — strumenti non disponibili"
                FAILURES=$((FAILURES + 1))
            fi
            ;;
        *)
            FAILURES=$((FAILURES + 1))
            ;;
    esac
}

# Ordine: statici prima (veloci, nessun server), live dopo (richiedono BASE_URL).
# i18n e tsc prima di a11y/lighthouse perché fallire su un errore di tipo
# o una chiave mancante è più veloce e informativo di un errore a runtime.
# tsc-check e system-font-check lanciano da sé generate:statics (tema Sass, statici):
# nessun passo di generazione da ordinare qui.
#
# Aggiungi --required ai test che DEVONO girare; senza flag sono opzionali.
run_test "Lint"                 "${SCRIPT_DIR}/lint-check.sh"
run_test "Completezza i18n"     "${SCRIPT_DIR}/i18n-check.sh"
run_test "TypeScript"           "${SCRIPT_DIR}/tsc-check.sh"
run_test "Dipendenze cicliche"  "${SCRIPT_DIR}/circular-deps-check.sh"
run_test "Ruoli backend/frontend" "${SCRIPT_DIR}/ruoli-check.sh"
run_test "Larghezze webopt backend/frontend" "${SCRIPT_DIR}/webopt-sizes-check.sh"
run_test "Invarianti SiteBuilder" "${SCRIPT_DIR}/site-builder-check.sh"
run_test "Motore colore su ogni preset" "${SCRIPT_DIR}/color-check.sh"
run_test "og:image su ogni preset" "${SCRIPT_DIR}/og-check.sh"
run_test "Endpoint system-font (Vitest)" "${SCRIPT_DIR}/system-font-check.sh"
run_test "Audit live (Pa11y + Lighthouse)" "${SCRIPT_DIR}/live-test.sh" "${BASE_URL}"
run_test "Accessibilità live (temi, focus, dialoghi)" "${SCRIPT_DIR}/a11y-check.sh" "${BASE_URL}"
run_test "Prima visita senza consenso (rete)" "${SCRIPT_DIR}/consent-network-check.sh" "${BASE_URL}"

echo

if [[ $FAILURES -gt 0 ]]; then
    echo -e "  ${RED}ERR${RESET} ${FAILURES} test/i fallito/i"
    exit 1
fi

ok "Tutti i test superati"
exit 0
