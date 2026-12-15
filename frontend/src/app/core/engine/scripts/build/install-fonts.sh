#!/bin/sh
# Installa nell'immagine i pacchetti Alpine dei SystemFont, con fontconfig: un passo solo per i tre stage del Dockerfile
# (catalogo-font, build, runtime), così un cambio ai flag o ai pacchetti di base si scrive una volta.
#
#   install-fonts.sh <file-elenco> [--tutti]   calcola l'elenco dal sito (font-packages.ts; --tutti = l'intero catalogo),
#                                             installa e verifica ogni faccia (system-fonts-installed.ts). Stage con i sorgenti.
#   install-fonts.sh <file-elenco> --installa  installa soltanto, dall'elenco già calcolato e verificato nello stage di
#                                             build: lo stage runtime non ha né sorgenti né tsx.
set -eu

ELENCO="$1"
MODO="${2:-}"
SCRIPTS="src/app/core/engine/scripts"

if [ "$MODO" != "--installa" ]; then
    # shellcheck disable=SC2086 # $MODO vuoto non deve diventare un argomento
    npx tsx "$SCRIPTS/build/font-packages.ts" $MODO "$ELENCO"
fi

# shellcheck disable=SC2046 # un pacchetto per parola
apk add --no-cache fontconfig $(cat "$ELENCO")

if [ "$MODO" != "--installa" ]; then
    # shellcheck disable=SC2086
    npx tsx "$SCRIPTS/checks/system-fonts-installed.ts" $MODO
fi
