#!/usr/bin/env bash
# =============================================================================
# backup.sh - Backup dei volumi dati persistenti (uploads, db) con retention.
#
# I dati che sopravvivono ai deploy vivono nei volumi Docker
# <progetto>_uploads-data e <progetto>_db-data. Questo script ne crea un
# archivio .tar.gz datato e tiene solo gli ultimi N backup.
#
# Uso:
#   ./backup.sh                    Backup in ./backups, retention da Backup.Retention (global-settings(.local).json), altrimenti 14
#   BACKUP_DIR=/mnt/dati ./backup.sh
#   RETENTION=30 ./backup.sh       La variabile vince su global-settings.json
#
# Il progetto è quello del deploy (br1_compose_project_name): con "deploy-istanza" nel .local
# si fa il backup dei volumi di QUESTA installazione, non di un'altra dello stesso progetto.
#
# Cron (ogni notte alle 3:00):
#   0 3 * * * cd /percorso/progetto && ./backup.sh >> backups/backup.log 2>&1
#
# Ripristino di un volume da un archivio (ESEMPIO, sovrascrive i dati!):
#   docker run --rm -v <progetto>_uploads-data:/data -v "$PWD/backups":/b alpine:3.22 \
#     sh -c 'rm -rf /data/* && tar xzf /b/uploads-data-AAAAmmGG-HHMMSS.tar.gz -C /data'
# =============================================================================

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
# Quante copie tenere: la variabile RETENTION, altrimenti Backup.Retention della configurazione (la stessa fonte
# che la Privacy Policy scrive nella sezione "Copie di sicurezza"), altrimenti 14. Risolta dopo la lettura del progetto.
RETENTION="${RETENTION:-}"

if [[ -t 1 ]]; then
    BOLD='\033[1m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; RESET='\033[0m'
else
    BOLD=''; GREEN=''; YELLOW=''; RED=''; RESET=''
fi
ok()   { echo -e "  ${GREEN}OK${RESET} $*"; }
warn() { echo -e "  ${YELLOW}WARN${RESET} $*"; }

command -v docker >/dev/null 2>&1 || { echo -e "  ${RED}ERR${RESET} Docker non trovato" >&2; exit 1; }
command -v node   >/dev/null 2>&1 || { echo -e "  ${RED}ERR${RESET} Node.js non trovato (serve per leggere il nome progetto)" >&2; exit 1; }
[[ -f global-settings.json ]] || { echo -e "  ${RED}ERR${RESET} global-settings.json non trovato (esegui dalla root del progetto)" >&2; exit 1; }

# Nome del progetto Docker (i volumi sono prefissati con lui): lo stesso del deploy, da br1-config.sh, che
# conta anche deploy-istanza del .local. La libreria sta in scripts/lib/ dalla radice del progetto, sia nel
# repo (questo script in scripts/) sia nel deploy bundle (questo script alla radice).
_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
while [[ "$_root" != "/" && ! -f "$_root/docker-compose.yml" ]]; do _root="$(dirname "$_root")"; done
[[ -f "$_root/scripts/lib/br1-config.sh" ]] || { echo -e "  ${RED}ERR${RESET} scripts/lib/br1-config.sh non trovato (serve per il nome del progetto)" >&2; exit 1; }
# shellcheck source=scripts/lib/br1-config.sh
source "$_root/scripts/lib/br1-config.sh"
PROJ="$(br1_compose_project_name)" || { echo -e "  ${RED}ERR${RESET} Impossibile derivare il nome del progetto Docker" >&2; exit 1; }
[[ -n "$PROJ" ]] || { echo -e "  ${RED}ERR${RESET} Impossibile derivare il nome del progetto Docker" >&2; exit 1; }

# Backup.Retention dalla configurazione effettiva: il file montato dall'ultimo deploy se c'è, altrimenti
# global-settings.json con sopra il .local (stessa precedenza di br1_load_config).
if [[ -z "$RETENTION" ]]; then
    RETENTION="$(node --input-type=module --eval "
import { readFileSync, existsSync } from 'fs';
const read = f => existsSync(f) ? JSON.parse(readFileSync(f, 'utf-8')) : {};
const eff = '.br1-settings.effective.json';
const r = existsSync(eff)
    ? read(eff).Backup?.Retention
    : (read('global-settings.local.json').Backup?.Retention ?? read('global-settings.json').Backup?.Retention);
process.stdout.write(Number.isInteger(r) ? String(r) : '14');
")"
fi

# Minimo 1: con RETENTION=0 `tail -n +1` includerebbe anche l'archivio appena creato in questo stesso
# run fra i "vecchi da eliminare" — lo script cancellerebbe il backup che ha appena fatto, stampando
# comunque "Backup completato" (nessun archivio resterebbe sul disco). Non esiste un modo sensato per
# "nessuna retention" che non sia "nessun backup", quindi il minimo utile è 1.
if (( RETENTION < 1 )); then
    warn "RETENTION=${RETENTION} non valido (cancellerebbe anche il backup appena creato) — forzato a 1."
    RETENTION=1
fi

# Gli archivi contengono dati personali (account, file caricati): cartella e archivi leggibili solo dal proprietario.
umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
# Il tar gira come root nel container: l'archivio passa all'utente che lancia lo script. Con Docker rootless
# il root del container è già quell'utente, e un chown lo sposterebbe su un id della sua sotto-mappa.
HOST_UID="$(id -u)"; HOST_GID="$(id -g)"
if docker info -f '{{.SecurityOptions}}' 2>/dev/null | grep -q rootless; then HOST_UID=""; HOST_GID=""; fi
STAMP="$(date +%Y%m%d-%H%M%S)"

echo
echo -e "${BOLD}Backup volumi del progetto '${PROJ}' → ${BACKUP_DIR}${RESET}"

backed_up=0
for vol_suffix in uploads-data db-data; do
    vol="${PROJ}_${vol_suffix}"

    if ! docker volume inspect "$vol" >/dev/null 2>&1; then
        warn "Volume ${vol} inesistente — saltato (nessun dato ancora?)"
        continue
    fi

    archive="${BACKUP_DIR}/${vol_suffix}-${STAMP}.tar.gz"
    # I file caricati si archiviano così come sono, dal volume montato in sola lettura. Un database SQLite
    # acceso invece no: una copia del file presa durante una scrittura può essere a metà. Lì ogni database
    # passa dall'API di backup di SQLite (`.backup`, connessione in sola lettura, attesa se è occupato) e il
    # resto del volume si copia. SQLite in WAL vuole scrivere accanto al database i suoi file di appoggio:
    # volume montato in scrittura, sqlite3 con l'utente proprietario dei dati (quello del backend), così
    # nessun file nasce di root. Su `db-data` sqlite e su-exec si scaricano da alpine a ogni backup.
    mount="${vol}:/data:ro"
    snapshot='set -e; umask 077; tar czf "/backup/$1" -C /data .; [ -z "$HOST_UID" ] || chown "$HOST_UID:$HOST_GID" "/backup/$1"'
    if [[ "$vol_suffix" == "db-data" ]]; then
        mount="${vol}:/data"
        snapshot='set -e
umask 077
apk add --no-cache -q sqlite su-exec >/dev/null
owner="$(stat -c %u:%g /data)"
mkdir -p /snap
chown "$owner" /snap
cd /data
find . -type f ! -name "*-journal" ! -name "*-wal" ! -name "*-shm" | while IFS= read -r f; do
    mkdir -p "/snap/$(dirname "$f")"
    chown "$owner" "/snap/$(dirname "$f")"
    if [ "$(head -c 15 "$f")" = "SQLite format 3" ]; then
        su-exec "$owner" sqlite3 "file:$f?mode=ro" ".timeout 10000" ".backup /snap/$f"
    else
        cp -p "$f" "/snap/$f"
    fi
done
tar czf "/backup/$1" -C /snap .
[ -z "$HOST_UID" ] || chown "$HOST_UID:$HOST_GID" "/backup/$1"'
    fi
    # Container effimero alpine. Tag pinnato (non ":latest" implicito, quello che risolve "alpine" nudo): uno
    # script di backup gira spesso da cron, senza controllo umano — una breaking change silenziosa
    # nell'immagine "latest" (es. comportamento di tar/busybox) romperebbe i backup notturni
    # senza che nessuno se ne accorga fino al giorno del ripristino, il momento peggiore possibile.
    # Da Git Bash su Windows: cartella in forma Windows (`pwd -W`) e niente conversione MSYS degli argomenti,
    # che riscriverebbe `<host>:/backup` in un elenco di percorsi e il volume non si monterebbe.
    if MSYS_NO_PATHCONV=1 docker run --rm \
        -e HOST_UID="$HOST_UID" -e HOST_GID="$HOST_GID" \
        -v "$mount" \
        -v "$(cd "$BACKUP_DIR" && { pwd -W 2>/dev/null || pwd; }):/backup" \
        alpine:3.22 sh -c "$snapshot" backup "$(basename "$archive")" ; then
        ok "Creato $(basename "$archive") ($(du -h "$archive" 2>/dev/null | cut -f1))"
        backed_up=$((backed_up + 1))
    else
        echo -e "  ${RED}ERR${RESET} Backup del volume ${vol} fallito" >&2
        exit 1
    fi

    # Retention: tiene i RETENTION archivi più recenti di questo volume, elimina i più vecchi.
    mapfile -t old < <(ls -1t "${BACKUP_DIR}/${vol_suffix}-"*.tar.gz 2>/dev/null | tail -n +$((RETENTION + 1)) || true)
    for f in "${old[@]}"; do
        [[ -n "$f" ]] && rm -f "$f" && echo "    rimosso vecchio backup: $(basename "$f")"
    done
done

echo
if (( backed_up == 0 )); then
    warn "Nessun volume di dati trovato — niente di cui fare backup."
else
    ok "Backup completato (${backed_up} volume/i). Retention: ultimi ${RETENTION}."
fi
