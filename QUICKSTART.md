# ⚡ Quickstart

Zero teoria: i comandi per avere un progetto in piedi. Per il *perché* delle cose, la mappa completa è in [README.md](README.md).

## 0. Cosa serve

- Node `^24.18.0` o `>=26.3.0` con npm `>=11.16.0` (`engines` di `frontend/package.json`, con `engine-strict`: una versione fuori intervallo ferma `npm install`; Node 22 non basta più).
- .NET 9 SDK per il backend (`global.json`).
- Per pubblicare: Docker con compose; consigliato Engine 28 o successivo (sotto, una porta pubblicata su `127.0.0.1` resta raggiungibile dalla rete locale, e il deploy lo avvisa).

## 1. Nasci dal template

Il tuo progetto vive in un repo tuo: il template entra come secondo remote e resta la sorgente da cui, con un `merge`, tirerai gli aggiornamenti dell'Engine. Non cloni il template come punto di partenza, lo innesti nel tuo repo, una volta per tutte.

```bash
# dentro il tuo repo (anche appena inizializzato)
git remote add template https://github.com/br1brown/Br1WebEngine.git
git fetch template
git merge template/main --allow-unrelated-histories   # alla nascita, mai più dopo
git config merge.ours.driver true   # i file marcati merge=ours in .gitattributes restano tuoi ai merge (lo fa anche setup.mjs; in un altro clone del figlio basta rilanciare `node setup.mjs`)
```

Per aggiornare l'Engine in futuro, niente `--allow-unrelated-histories`: dopo l'innesto la storia è collegata.

```bash
git fetch template
git merge template/main
```

Regole d'oro sui conflitti (dettaglio in [AGENTS.md](AGENTS.md#template-vivo-nascita-e-aggiornamento-dei-progetti-figli), che resta anche nel figlio): sui path Engine e scaffold vince il template, sul dominio vince il tuo progetto.

## 2. Battezza il progetto

```bash
node setup.mjs "Nome Progetto"
```

Risponde `[s/N]`: `N` tiene la demo (comoda per esplorare), `s` parte puliti (eject). Se non sai cosa scegliere, `N`.

## 3. Modifica questi 4 file

| File | Cosa ci metti |
| :--- | :--- |
| `global-settings.json` | Nome, lingue, interruttori `Features` (login, mail, segnalazione errori, form) |
| `global-settings.local.json` | Dominio, porte e segreti (già generato da `setup.mjs`, `Security.Token.SecretKey` compresa). `frontend.hostname` nasce vuoto e il deploy si ferma finché non ci scrivi il tuo dominio (`localhost` per una prova in locale). Il login si accende in `Features` di `global-settings.json` (`PublicLogin` o `Login`). `Security.BehindProxy` nasce `true` (il Node si fida degli `X-Forwarded-*` del reverse proxy); senza proxy davanti, `false`. La porta esce su `0.0.0.0`, che va bene anche per un proxy in un container; con un proxy nativo sulla stessa macchina `frontend.bind: "127.0.0.1"` la chiude a chi lo scavalca |
| `frontend/src/app/pages/*.pages.ts` + `site.ts` | Le tue pagine (path, titolo, componente) nei file di area; slot globali e design system (tono, colore del brand, font) in `site.ts`, menu in `nav.ts` |
| `backend/data/identity.json` | Dati legali e social del sito (servito su `GET /identity`). Il nome del titolare (`ragioneSociale`) e la sua email (`contatti.email` o `contatti.pec`) sono obbligatori: senza uno dei due, `GET /identity` risponde 503 e il frontend in produzione non parte. `setup.mjs` la chiede |

## 4. Su

```bash
./scripts/deploy.sh
```

Valida la configurazione, fonde `global-settings.json` col `.local` in un file effettivo, builda e prova le immagini su porte effimere, poi lo monta nei container e fa `docker compose up` con gli health check. Un `docker compose up` lanciato a mano non ha nulla di tutto ciò (porta, nome del progetto, file effettivo con le chiavi, configurazione per il build): si ferma, o parte col solo file base, senza chiavi. Il deploy è lo script, non il compose.

> In produzione, invece di buildare sulla VPS, il modello consigliato è la release artifact-based: la CI builda le immagini e la VPS le scarica. Vedi [RELEASE.md](RELEASE.md). `./scripts/deploy.sh` qui sopra resta perfetto per provare in locale.

> Senza Docker né questi script: `cd frontend && npm ci && npm run build`, poi `node dist/app/server/server.mjs` (con `PORT`, `BACKEND_ORIGIN`, `FRONTEND_BASE_URL`) accanto al backend. CSP e Permissions-Policy le compone il build da `CONSENT_MAP` e `frontend/security-headers.override.json`: sono le stesse senza niente in più. Al server restano i file di configurazione della radice e una cartella scrivibile e **persistente** per lo storico delle pagine legali (`POLICY_TRACKING_DIR`, fuori dalla cartella del deploy e nelle copie di sicurezza: perderla azzera le date e l'archivio delle versioni). Dettagli in [frontend/README.md](frontend/README.md) «Build e avvio senza Docker».

## Fatto

Frontend sulla porta 3000 (o su `frontend.port`), al dominio di `frontend.hostname`: con `localhost` è `http://localhost:3000`. Un host diverso da quello dichiarato riceve `421`.

Da qui in poi, il primo task guidato passo-passo (non il README intero):
- Frontend → [frontend/README.md](frontend/README.md), sezione «Developer Journey: Aggiungere una Pagina»
- Backend → [backend/README.md](backend/README.md), sezione «Developer Journey: Aggiungere un Endpoint»

Riferimento completo quando serve: [frontend/README.md](frontend/README.md), [backend/README.md](backend/README.md), [DOCKER_README.md](DOCKER_README.md) per deploy e configurazione approfondita.
