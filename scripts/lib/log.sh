#!/usr/bin/env bash
# =============================================================================
# log.sh — Colori e messaggi comuni degli script (da "sourcare", non eseguire).
#
# Un solo posto per l'aspetto dei messaggi di deploy, backup e test, così uno script nuovo non ricopia il
# blocco dei colori e le sue piccole varianti (un `fail` che conta gli errori e uno che no).
#
#   info "testo"     [info] in grassetto
#   ok "testo"       OK in verde
#   warn "testo"     WARN in giallo
#   fail "testo"     ERR in rosso su stderr, e ERRORS+1: lo script decide dopo se fermarsi
#   die "testo"      ERR in rosso su stderr, ed esce con 1
#   section "Titolo" riga vuota e titolo in grassetto
#   br1_native_path <percorso>   il percorso com'è, o in forma Windows (C:/…) se node è quello di Windows
#
# Colori solo su un terminale: nei log di CI o di cron restano i codici nudi, illeggibili.
# =============================================================================

# Le variabili dei colori le usano anche gli script che sourcano questo file (es. un riepilogo in verde).
# shellcheck disable=SC2034
if [[ -t 1 ]]; then
    BOLD='\033[1m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; RESET='\033[0m'
else
    BOLD=''; GREEN=''; YELLOW=''; RED=''; RESET=''
fi

ERRORS=0

info()    { echo -e "  ${BOLD}[info]${RESET} $*"; }
ok()      { echo -e "  ${GREEN}OK${RESET} $*"; }
warn()    { echo -e "  ${YELLOW}WARN${RESET} $*"; }
fail()    { echo -e "  ${RED}ERR${RESET} $*" >&2; ERRORS=$((ERRORS + 1)); }
die()     { echo -e "  ${RED}ERR${RESET} $*" >&2; exit 1; }
section() { echo; echo -e "${BOLD}$*${RESET}"; }

# Git Bash su Windows passa a node percorsi Unix (/c/Users/…), che node per Windows non apre: li converte
# in C:/Users/… con cygpath -m. Altrove, e con un node non Windows, il percorso torna com'è.
br1_native_path() {
    if command -v cygpath >/dev/null 2>&1 && node -e "process.exit(process.platform==='win32'?0:1)" 2>/dev/null; then
        cygpath -m "$1"
    else
        printf '%s' "$1"
    fi
}
