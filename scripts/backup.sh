#!/usr/bin/env bash
# =============================================================================
# backup.sh - Backup dei volumi dati persistenti (uploads, db, storico delle policy) con retention.
#
# I dati che sopravvivono ai deploy vivono nei volumi Docker
# <progetto>_uploads-data e <progetto>_db-data (i dati del progetto) e <progetto>_policy-tracking
# (lo storico delle policy, montato dal solo frontend). Questo script crea un archivio .tar.gz datato
# per ciascun volume: lo storico delle policy in un archivio suo (policy-tracking-*.tar.gz), separato da
# quelli dei dati del progetto, con la stessa rotazione. Di ogni volume tiene solo gli ultimi N backup,
# non più vecchi di MaxDays giorni.
#
# Uso (nel repo lo script è ./scripts/backup.sh, nel deploy bundle di una release ./backup.sh):
#   ./backup.sh                    Backup dei tre volumi in ./backups, con Backup.Retention e Backup.MaxDays di global-settings(.local).json
#   ./backup.sh db-data            Solo i volumi nominati (uploads-data, db-data, policy-tracking)
#   BACKUP_DIR=/mnt/dati ./backup.sh
#   ./backup.sh --help             Mostra questo messaggio
#
# Quante copie tenere e per quanti giorni lo dice solo Backup in global-settings.json (o global-settings.local.json su
# un server), lo stesso valore che la Privacy Policy scrive: nessuna variabile d'ambiente lo cambia. Senza Backup lo
# script si ferma e non fa copie: la Privacy Policy non dice nulla sui backup, e una conservazione scelta qui sarebbe
# una conservazione che nessuno ha dichiarato.
#
# Il progetto è quello del deploy (br1_compose_project_name): con "deploy-istanza" nel .local
# si fa il backup dei volumi di QUESTA installazione, non di un'altra dello stesso progetto.
#
# Esce con un codice diverso da zero se Docker non risponde, se un backup fallisce o se manca un volume di cui in
# BACKUP_DIR ci sono già copie (progetto Docker rinominato, volume rimosso). Un volume che non c'è mai stato si salta.
#
# Cron (ogni notte alle 3:00), richiesto con Backup.MaxDays: le copie più vecchie si tolgono solo quando lo script gira,
# e la Privacy Policy promette che nessuna supera MaxDays giorni (il deploy avvisa se manca):
#   0 3 * * * cd /percorso/progetto && ./scripts/backup.sh >> backups/backup.log 2>&1
#
# Ripristino di un volume da un archivio (ESEMPIO, sovrascrive i dati!):
#   docker run --rm -v <progetto>_uploads-data:/data -v "$PWD/backups":/b alpine:3.22 \
#     sh -c 'rm -rf /data/* && tar xzf /b/uploads-data-AAAAmmGG-HHMMSS.tar.gz -C /data'
# Lo stesso per lo storico delle policy, a frontend fermo: <progetto>_policy-tracking e policy-tracking-AAAAmmGG-HHMMSS.tar.gz.
# =============================================================================

set -euo pipefail

usage() { sed -n '3,36p' "$0" | sed 's/^# \{0,1\}//'; }

# I volumi da copiare: tutti, o quelli nominati sulla riga di comando (il deploy copia quelli del lato che pubblica).
ALL_VOLUMES=(uploads-data db-data policy-tracking)
VOLUMES=()
while [[ $# -gt 0 ]]; do
    case "$1" in
        --help|-h) usage; exit 0 ;;
        uploads-data|db-data|policy-tracking) VOLUMES+=("$1"); shift ;;
        *) echo "  ERR argomento sconosciuto: $1 (volumi: ${ALL_VOLUMES[*]})" >&2; echo >&2; usage >&2; exit 2 ;;
    esac
done
(( ${#VOLUMES[@]} > 0 )) || VOLUMES=("${ALL_VOLUMES[@]}")

BACKUP_DIR="${BACKUP_DIR:-./backups}"

# Gli archivi contengono dati personali (account, file caricati), e la configurazione letta sotto i segreti: tutto
# quello che lo script scrive è leggibile solo dal proprietario.
umask 077

# Messaggi e lettura della configurazione: le librerie stanno in scripts/lib/ dalla radice del progetto, sia nel repo
# (questo script in scripts/) sia nel deploy bundle (questo script alla radice).
_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
while [[ "$_root" != "/" && ! -f "$_root/docker-compose.yml" ]]; do _root="$(dirname "$_root")"; done
if [[ ! -f "$_root/scripts/lib/log.sh" || ! -f "$_root/scripts/lib/br1-config.sh" ]]; then
    echo "  ERR scripts/lib/log.sh o scripts/lib/br1-config.sh non trovato (servono per il nome del progetto)" >&2
    exit 1
fi
# shellcheck source=scripts/lib/log.sh
source "$_root/scripts/lib/log.sh"
# shellcheck source=scripts/lib/br1-config.sh
source "$_root/scripts/lib/br1-config.sh"

command -v docker >/dev/null 2>&1 || die "Docker non trovato"
command -v node   >/dev/null 2>&1 || die "Node.js non trovato (serve per leggere il nome progetto)"
[[ -f global-settings.json ]] || die "global-settings.json non trovato (esegui dalla root del progetto)"

# Nome del progetto Docker (i volumi sono prefissati con lui): lo stesso del deploy (br1_compose_project_name), che
# conta anche deploy-istanza del .local.
PROJ="$(br1_compose_project_name)" || die "Impossibile derivare il nome del progetto Docker"
[[ -n "$PROJ" ]] || die "Impossibile derivare il nome del progetto Docker"

# Le variabili RETENTION e MAX_DAYS non contano: la conservazione la dice solo Backup di global-settings, come nella Privacy Policy.
# Un cron che le imposta lo sa da qui, invece di credere che valgano.
for _v in RETENTION MAX_DAYS; do
    [[ -z "${!_v+x}" ]] || warn "${_v} dall'ambiente ignorata: copie ed età massima le dice solo Backup in global-settings(.local).json."
done
unset RETENTION MAX_DAYS

# Backup.Retention e Backup.MaxDays letti come li legge il deploy (br1_load_config: global-settings.json con sopra il
# .local, fuso in profondità, e validato: interi da 1 a 3650), in un file temporaneo tolto all'uscita: il file montato in
# produzione non si tocca.
_cfg="$(mktemp)"
trap 'rm -f "$_cfg"' EXIT
br1_load_config "$(br1_native_path "$_cfg")" || die "Lettura di global-settings(.local).json fallita (vedi sopra)"
RETENTION="${BR1_BACKUP_RETENTION:-}"
MAX_DAYS="${BR1_BACKUP_MAX_DAYS:-}"
[[ -n "$RETENTION" ]] || die "Backup non dichiarato in global-settings.json (\"Backup\": { \"Retention\": 14, \"MaxDays\": 30 }): nessuna conservazione dichiarata, quindi nessuna copia. Dichiaralo (la Privacy Policy lo scrive) e rilancia."
# Già validati da br1_load_config (interi da 1 a 3650): un controllo in più, perché qui decidono cosa si cancella.
[[ "$RETENTION" =~ ^[1-9][0-9]*$ ]] || die "Backup.Retention=${RETENTION} non è un numero intero positivo"
[[ -z "$MAX_DAYS" || "$MAX_DAYS" =~ ^[1-9][0-9]*$ ]] || die "Backup.MaxDays=${MAX_DAYS} non è un numero intero positivo di giorni"

# Una cartella che c'è già (magari indicata da chi lancia, condivisa con altro) tiene i suoi permessi: gli
# archivi sono comunque 0600 per l'umask.
if [[ ! -d "$BACKUP_DIR" ]]; then
    mkdir -p "$BACKUP_DIR"
    chmod 700 "$BACKUP_DIR"
fi
# Il tar gira come root nel container: l'archivio passa all'utente che lancia lo script. Con Docker rootless
# il root del container è già quell'utente, e un chown lo sposterebbe su un id della sua sotto-mappa.
HOST_UID="$(id -u)"; HOST_GID="$(id -g)"
if docker info -f '{{.SecurityOptions}}' 2>/dev/null | grep -q rootless; then HOST_UID=""; HOST_GID=""; fi
STAMP="$(date +%Y%m%d-%H%M%S)"

# L'elenco dei volumi, chiesto una volta: se Docker non risponde (demone fermo, utente fuori dal gruppo docker) lo
# script si ferma qui, invece di prendere ogni volume per inesistente e uscire senza copie e senza errore.
_volumes_err="$(mktemp)"
trap 'rm -f "$_cfg" "$_volumes_err"' EXIT
existing_volumes="$(docker volume ls -q 2>"$_volumes_err")" \
    || die "Docker non risponde (demone fermo, o l'utente $(id -un 2>/dev/null || echo corrente) non può usarlo?): nessuna copia fatta. $(head -n 1 "$_volumes_err")"

echo
echo -e "${BOLD}Backup volumi del progetto '${PROJ}' → ${BACKUP_DIR}${RESET}"

backed_up=0
missing=0
# I dati del progetto (uploads-data, db-data) e lo storico delle policy (policy-tracking): un archivio per volume, quindi lo
# storico delle policy resta separato dai dati del progetto, con la stessa rotazione (Retention, MaxDays).
for vol_suffix in "${VOLUMES[@]}"; do
    vol="${PROJ}_${vol_suffix}"

    if ! grep -Fxq -- "$vol" <<< "$existing_volumes"; then
        # Un volume mai esistito (primo deploy, lato mai pubblicato) si salta. Se invece ne esistono già copie, prima
        # c'era: il progetto Docker ha cambiato nome o il volume è stato rimosso, e uscire con 0 nasconderebbe che da
        # oggi non si copia più niente.
        if compgen -G "${BACKUP_DIR}/${vol_suffix}-*.tar.gz" >/dev/null; then
            fail "Volume ${vol} inesistente, ma in ${BACKUP_DIR} ci sono già sue copie: il progetto Docker ha cambiato nome (project.name, deploy-istanza) o il volume è stato rimosso. Nessuna copia fatta."
            missing=$((missing + 1))
        else
            warn "Volume ${vol} inesistente — saltato (nessun dato ancora?)"
        fi
        continue
    fi

    archive="${BACKUP_DIR}/${vol_suffix}-${STAMP}.tar.gz"
    # I file caricati si archiviano così come sono, dal volume montato in sola lettura. Un database SQLite
    # acceso invece no: una copia del file presa durante una scrittura può essere a metà. Lì ogni database
    # passa dall'API di backup di SQLite (`.backup`, connessione in sola lettura, attesa se è occupato) e il
    # resto del volume si copia. SQLite in WAL vuole scrivere accanto al database i suoi file di appoggio:
    # volume montato in scrittura, sqlite3 con l'utente proprietario dei dati (quello del backend), così
    # nessun file nasce di root. sqlite e su-exec si scaricano da alpine solo se nel volume c'è un database SQLite:
    # senza, il backup di `db-data` non ha bisogno della rete.
    mount="${vol}:/data:ro"
    snapshot='set -e; umask 077; tar czf "/backup/$1" -C /data .; [ -z "$HOST_UID" ] || chown "$HOST_UID:$HOST_GID" "/backup/$1"'
    if [[ "$vol_suffix" == "db-data" ]]; then
        mount="${vol}:/data"
        snapshot='set -e
umask 077
owner="$(stat -c %u:%g /data)"
mkdir -p /snap
chown "$owner" /snap
cd /data
find . -type f ! -name "*-journal" ! -name "*-wal" ! -name "*-shm" | while IFS= read -r f; do
    mkdir -p "/snap/$(dirname "$f")"
    chown "$owner" "/snap/$(dirname "$f")"
    if [ "$(head -c 15 "$f")" = "SQLite format 3" ]; then
        command -v sqlite3 >/dev/null || apk add --no-cache -q sqlite su-exec >/dev/null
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
        die "Backup del volume ${vol} fallito"
    fi

    # Retention: tiene i RETENTION archivi più recenti di questo volume, elimina i più vecchi.
    mapfile -t old < <(ls -1t "${BACKUP_DIR}/${vol_suffix}-"*.tar.gz 2>/dev/null | tail -n +$((RETENTION + 1)) || true)
    for f in "${old[@]}"; do
        [[ -n "$f" ]] && rm -f "$f" && echo "    rimosso vecchio backup: $(basename "$f")"
    done
    # Età massima: anche sotto il numero di copie, un archivio più vecchio di MAX_DAYS giorni se ne va. È il tempo entro
    # cui un dato cancellato dal sito (un account, un file) sparisce anche dalle copie: con pochi deploy e senza cron,
    # il solo conteggio lo terrebbe per sempre. Vale a ogni esecuzione, quindi serve un backup periodico (cron): il
    # deploy avvisa se nel crontab manca (br1_backup_schedule_warnings).
    if [[ -n "$MAX_DAYS" ]]; then
        while IFS= read -r f; do
            [[ -n "$f" ]] && rm -f "$f" && echo "    rimosso backup più vecchio di ${MAX_DAYS} giorni: $(basename "$f")"
        done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name "${vol_suffix}-*.tar.gz" -mmin +$((MAX_DAYS * 1440)) 2>/dev/null || true)
    fi
done

echo
if (( backed_up > 0 )); then
    ok "Backup completato (${backed_up} volume/i). Retention: ultimi ${RETENTION}${MAX_DAYS:+, al massimo ${MAX_DAYS} giorni}."
fi
if (( missing > 0 )); then
    die "${missing} volume/i con copie precedenti non trovato/i (vedi sopra): backup incompleto."
fi
if (( backed_up == 0 )); then
    warn "Nessun volume di dati trovato — niente di cui fare backup."
fi
