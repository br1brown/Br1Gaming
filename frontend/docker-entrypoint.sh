#!/bin/sh
# Avvia il server Node SSR del frontend Angular.
PORT="${PORT:-3000}"
DIST_PATH="${DIST_PATH:-app}"

echo "[entrypoint] PORT=${PORT}"

# Refresh cache fontconfig: /app/fonts è già una cartella nota a fontconfig (vedi Dockerfile), ma
# è vuota al build — il volume del font custom si monta solo ora, all'avvio del container. Senza
# questo refresh fc-match/Sharp non troverebbero il font anche se il file c'è davvero: le immagini
# OG userebbero un fallback silenzioso, con le METRICHE (calcolate a parte dal parser TTF diretto
# di server-font-metrics.ts) disallineate dal font realmente disegnato. Silenzioso: fontconfig è già
# installato, questo comando non può mancare — se fallisce non è un problema di configurazione mancante.
# Prima, le copie TTF dei font WOFF/WOFF2 del progetto (fonts-to-ttf.mjs): sharp non apre i formati web, e senza
# le copie le og:image userebbero un font di sistema. Non ferma mai l'avvio: un font che non si converte resta com'è.
FONTS_TTF_DIR="${FONTS_TTF_DIR:-/tmp/fonts-ttf}"
node /fonts-to-ttf.mjs "${FONTS_DIR:-/app/fonts}" "$FONTS_TTF_DIR" 2>&1 || true
fc-cache -f /app/fonts "$FONTS_TTF_DIR" 2>&1 || true

exec node "/app/dist/${DIST_PATH}/server/server.mjs"
