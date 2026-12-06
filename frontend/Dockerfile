# =============================================================================
# Frontend - Angular build + Node SSR runtime
# =============================================================================
# Immagine base, con il ramo di Alpine fissato: decide quali file installano i pacchetti dei font. In sviluppo
# generate:statics legge questa riga e scarica gli stessi pacchetti dallo stesso ramo (scripts/build/system-font-files.ts),
# così sito e og:image usano i file della produzione. Cambiarla è un aggiornamento dei font: il build li riverifica.
ARG NODE_IMAGE=node:24-alpine3.25

# Dipendenze e sorgenti: base comune dello stage di build e del controllo del catalogo font.
FROM ${NODE_IMAGE} AS deps

WORKDIR /app

# puppeteer (dipendenza di sviluppo di pa11y/lighthouse, usati dagli audit della CI fuori da questa immagine)
# non scarica Chrome: qui nessuno lo lancia, e `npm prune --omit=dev` lo toglierebbe comunque.
ENV PUPPETEER_SKIP_DOWNLOAD=1

# .npmrc prima di npm ci: engine-strict fa fallire subito l'installazione su un Node fuori da "engines".
COPY package.json .npmrc ./
COPY package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --include=dev; else npm install; fi

COPY . .

# =============================================================================
# Catalogo font — solo per la CI del template (`docker build --target catalogo-font`): installa i pacchetti di TUTTI
# i SystemFont e ne verifica ogni faccia, così una voce del catalogo che nessun preset usa non si rompe in silenzio
# quando Alpine cambia un pacchetto. Un build normale non passa di qui (BuildKit costruisce solo gli stage che servono).
# =============================================================================
FROM deps AS catalogo-font
RUN npx tsx src/app/core/engine/scripts/build/font-packages.ts --tutti /tmp/font-packages && \
    apk add --no-cache fontconfig $(cat /tmp/font-packages) && \
    npx tsx src/app/core/engine/scripts/checks/system-fonts-installed.ts --tutti

# =============================================================================
# Build
# =============================================================================
FROM deps AS build

# I font del container sono i SystemFont che il design system attivo dichiara, più le emoji delle og:image: l'elenco
# dei pacchetti Alpine lo calcola il sito (scripts/build/font-packages.ts, dai `pacchetto` di SYSTEM_FONTS), nessuna
# lista a mano da tenere in pari. Installati qui per verificarli prima di spendere tempo su lint e build — famiglia,
# peso e stile di ogni file, e la registrazione nel motore delle og:image (scripts/checks/system-fonts-installed.ts) —
# e di nuovo nello stage runtime, che riceve lo stesso elenco. Fallisce l'intero build (quindi entrambi i percorsi di
# pubblicazione: scripts/deploy.sh e l'immagine di deploy-release.sh) se un pacchetto Alpine cambia nome o percorso.
RUN npx tsx src/app/core/engine/scripts/build/font-packages.ts /app/font-packages && \
    apk add --no-cache fontconfig $(cat /app/font-packages) && \
    npx tsx src/app/core/engine/scripts/checks/system-fonts-installed.ts

# Esegui il linter prima della build per bloccare deploy con codice errato
RUN npm run lint

# Dichiarati solo qui, subito prima del build che li legge: cambiano a ogni release e, più in alto,
# invaliderebbero la cache di npm ci e dei passi sopra.
ARG FRONTEND_BASE_URL
ENV FRONTEND_BASE_URL=${FRONTEND_BASE_URL}

# Identità e config di progetto congelate nel bundle a build-time (nome, versione, lingue,
# descrizione, tema, flag, smoke → <html lang>, manifest, environment.ts). Passate da scripts/deploy.sh
# come JSON minificato (project/Localization/site/Features/Api, NO segreti): il file non è nel build context.
ARG BR1_PROJECT_JSON
ENV BR1_PROJECT_JSON=${BR1_PROJECT_JSON}
RUN npm run build
RUN npm prune --omit=dev

# =============================================================================
# Runtime - Node SSR serves Angular and proxies /api to the backend
# =============================================================================
FROM ${NODE_IMAGE}

ENV NODE_ENV=production \
    PORT=3000 \
    DIST_PATH=app

WORKDIR /app

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist/app ./dist/app
COPY --from=build /app/font-packages /app/font-packages.files /tmp/
# I font per il browser, convertiti in WOFF2 da generate:statics (prebuild): l'endpoint /cdn-cgi/font serve questi.
COPY --from=build /app/fonts-web ./fonts-web
COPY docker-entrypoint.sh /docker-entrypoint.sh

# /app/fonts è il mount point del volume opzionale del font custom (docker-compose.yml, BR1_FONTS_DIR): le og:image
# registrano i suoi file all'avvio (server/canvas-fonts.ts), in qualunque formato (TTF, OTF, WOFF, WOFF2), senza
# fontconfig e senza conversioni. OG_FONTS_STRICT: nel container un font che non si registra ferma l'avvio, perché
# l'og:image disegnerebbe un altro font. fontconfig resta per sharp (SVG degli asset e delle icone, coi font di sistema).
# I pacchetti font sono quelli calcolati e verificati nello stage di build (/app/font-packages); dopo l'installazione
# restano solo i file delle facce dichiarate (/app/font-packages.files): un pacchetto porta spesso altre famiglie e altri
# pesi (font-fira: 43 MB per quattro facce di Fira Sans), che il sito non userebbe mai.
ENV OG_FONTS_STRICT=1
RUN apk add --no-cache fontconfig $(cat /tmp/font-packages) wget && \
    find /usr/share/fonts \( -type f -o -type l \) | grep -vxF -f /tmp/font-packages.files | xargs -r rm -f && \
    find /usr/share/fonts -type d -empty -delete && \
    rm /tmp/font-packages /tmp/font-packages.files && \
    mkdir -p /app/fonts && \
    fc-cache -f && \
    chmod +x /docker-entrypoint.sh && \
    addgroup -S -g 10001 app && adduser -S -u 10001 -G app app && \
    mkdir -p /app/cache && chown app:app /app/cache
# Il codice resta di root, in sola lettura: l'utente app scrive soltanto la cache immagini (/app/cache, volume)
# e /tmp; la cache di fontconfig va in /tmp perché in compose il filesystem è in sola lettura.
ENV XDG_CACHE_HOME=/tmp/.cache
USER app

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider "http://localhost:3000/health" || exit 1

# L'entrypoint avvia da sé il server Node (exec node): nessun CMD.
ENTRYPOINT ["/docker-entrypoint.sh"]
