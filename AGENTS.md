# AGENTS.md

Le regole trasversali e le ricette pratiche del progetto, per chi ci sviluppa, umano o assistente di coding. Gli esempi di codice qui sotto servono soprattutto a un agente, per evitargli di scandire mezzo repo per ricavare un pattern; a un umano bastano i puntatori, il codice lo legge direttamente. Il cosa offre e dove vive per-feature sta nei README ([frontend](frontend/README.md), [backend](backend/README.md)); l'implementazione interna dell'Engine non citata per nome in quei README sta in [ENGINE.md](ENGINE.md).

> Il file si chiama proprio `AGENTS.md` e non va rinominato. Non è una scelta di stile: è un nome-convenzione cross-tool, non legato a Br1WebEngine né a un singolo strumento. Diversi coding agent (Claude Code, Codex CLI, Cursor e altri) cercano in automatico, alla radice di un repo, un file con esattamente questo nome per caricare contesto di progetto, nessuna configurazione da parte tua. Un umano lo trova comunque se linkato (come nella mappa di [README.md](README.md)); un agente lo trova da sé finché resta `AGENTS.md`, e non oltre. Rinominarlo (es. `DEVGUIDE.md`, `RECIPES.md`) non romperebbe nulla per un lettore umano, ma toglierebbe l'auto-discovery agli agenti, la proprietà per cui questo file è fatto così.

## La regola d'oro: Engine vs Dominio

- **Engine = INTOCCABILE**, si aggiorna dal template via merge: `backend/Engine/`, `frontend/src/app/core/engine/`, `frontend/src/styles/engine/`, `frontend/src/assets/i18n/basic.*.json`, `frontend/src/app/components/shared/design-systems/engine/` (i preset di design system pronti del template: li estendi con `extendDesignSystem` o li copi in un file tuo). Lo **consumi** (token, signal, direttive, classi base, preset), non lo modifichi mai.
- **Dominio = tuo**: tutto il resto. Cambi i comportamenti per **configurazione** (`global-settings(.local).json`, `site.ts`, sezione `Custom`) o per **estensione** (sottoclassi `Engine*`, nuovi servizi), mai editando l'Engine — o il prossimo merge dal template va in conflitto.
- **Risolvere un conflitto di `git merge template/main`:** sui path Engine e Scaffold vince **sempre** il template (`git checkout template/main -- <path>`); sul Dominio vince **sempre** il tuo progetto. Alcuni file di Dominio sono però **a contratto fisso** con l'Engine (path/nome export/forma non negoziabili, es. `site.ts`, `api.service.ts`) — l'elenco completo e il comando esatto sono nella sezione «Template vivo» qui sotto, § *"Dominio a contratto fisso"*: leggila prima di risolvere un conflitto su uno di quei file, non a intuito.

## Template vivo: nascita e aggiornamento dei progetti figli

Il confine tra Engine (intoccabile) e Dominio (del progetto) non è una questione di estetica: è il meccanismo che lascia ai progetti derivati ricevere gli aggiornamenti dell'infrastruttura via git, mettendo le mani sul proprio dominio e nient'altro. Regola pratica: l'Engine non si tocca; i comportamenti si cambiano per configurazione (`global-settings.json` col suo `.local`, `site.ts` col design system, sezione `Custom`) o per estensione (sottoclassi dei controller `Engine*`, nuovi servizi).

Nascita: un figlio è un discendente git del template, ma non nasce da un clone. Vive nel proprio repo, con il template aggiunto come secondo remote e innestato una volta per tutte. Da dentro il repo del progetto, anche appena inizializzato: `git remote add template <url-del-template>`, `git fetch template`, poi `git merge template/main --allow-unrelated-histories` (il flag serve a questo primo innesto e a nient'altro: da lì la storia è collegata). Poi `node setup.mjs "Nome Progetto"` battezza il progetto e imposta nel clone `git config merge.ours.driver true`, senza cui i file marcati `merge=ours` in `.gitattributes` (`api.service.ts`, `addon.*.json`, la home, `BaseController.cs`…) andrebbero in conflitto a ogni merge: la config è del clone, e su un altro clone del figlio basta rilanciare `node setup.mjs` (invio al nome per tenerlo). Rilanciato con un nome nuovo rinomina il progetto (nome, slug npm, `.sln`) senza toccare `Features`; se cambia il nome Docker lo dice e chiede conferma, perché su un server già in produzione il deploy successivo partirebbe con volumi nuovi. Quella parentela git è il cordone ombelicale tra figlio e template, è ciò che gli porta gli aggiornamenti: va preservata, non va mai recisa con uno `--squash` né rigenerata dal bottone "Use this template" di GitHub, che riparte da un singolo Initial commit senza storia e lascia il figlio orfano (ogni futuro merge tornerebbe a pretendere `--allow-unrelated-histories` e a rifondere l'intero albero). Il repo resta pure marcato come template per la vetrina, ma la nascita è questo innesto, non quel bottone.

Aggiornamento: non è il `git pull` del figlio, che parla con `origin`, ma un merge dal template, `git fetch template && git merge template/main`. Regola d'oro sui conflitti: sui path dell'Engine e dello scaffold vince sempre il template (`git checkout template/main -- <path>`), sul dominio vince il figlio. Sui path engine conviene prendere la versione del template anche quando la tua compilerebbe lo stesso, perché è l'unico modo perché git registri l'aggiornamento come assorbito per intero e i merge successivi continuino a portare le novità.

Il confine in pratica, ovvero chi possiede cosa: ecco cosa significano "Engine e scaffold" nei conflitti.

| Proprietà | Path | Al merge |
| :--- | :--- | :--- |
| **Engine** | `backend/Engine/`, `frontend/src/app/core/engine/`, `frontend/src/styles/engine/`, `frontend/src/assets/i18n/basic.*.json`, `frontend/src/app/components/shared/design-systems/engine/` (i preset di design system pronti: si estendono con `extendDesignSystem` o si copiano in un file di progetto, non si modificano) | vince il template |
| **Scaffold** (infrastruttura e documentazione del template fuori dall'Engine) | `scripts/` (inclusi `deploy.sh`, `deploy-release.sh`, `backup.sh`), `docker-compose*.yml`, `global-settings.local.example.json`, `hosting-info.example.json`, `.github/workflows/`, `.nvmrc`, `global.json`, `setup.mjs`, `global-settings.schema.json`, `security-headers.json`, `CHANGELOG.md`, `QUICKSTART.md`, `RELEASE.md`, `DOCKER_README.md`, `AGENTS.md`, `ENGINE.md`, `backend/README.md`, `frontend/README.md`, `backend/backend.csproj`, i due `Dockerfile`, `frontend/.npmrc`, `docker/` (nginx del test pubblico), `.gitleaks.toml`, `frontend/proxy*.cjs`, `frontend/tsconfig.json`, `frontend/eslint.config.mjs`, `.gitattributes`, `.editorconfig`, `start-frontend-dev.sh`, `main.ts`/`main.server.ts`, `app.config.ts`/`app.config.server.ts`, `app.component.ts`/`app.component.html` (il guscio dell'app: navbar, footer, pannello, banner) | vince il template |
| **Condivisi con punti di contatto** (il template li evolve; il figlio tocca soltanto i punti indicati) | `backend/Program.cs` (soltanto il blocco "SERVIZI APPLICATIVI"), `frontend/angular.json` (assets/styles del progetto, budget per stile di componente, `allowedCommonJsDependencies`), `frontend/package.json` (dipendenze del progetto), `backend/Resources/*.resx` (chiavi aggiunte), `.gitignore`, `backend/.dockerignore`, `frontend/.dockerignore` (righe aggiunte) | si fondono riga per riga |
| **Dominio** (la demo riusata + il codice del progetto) | `backend/Controllers|Services|Models|Store|Validation|data`, `backend/Properties/launchSettings.json` (porta dev locale), `site.ts`, `nav.ts`, `pages/`, `components/`, `core/services` e `core/dto`, `assets/` (i18n `addon`, legal, files), `styles.scss` + `styles/app/` (gli stili del progetto, non `styles/engine/`), `global-settings.json`, `frontend/security-headers.override.json`, la `.sln` rinominata | vince il figlio |

`security-headers.json` non ammette eccezioni: il Node SSR ne verifica lo sha256 all'avvio e si rifiuta di partire se è stato modificato a mano. Un host di terzi nella CSP (un servizio di mappe, un player, un'API) si dichiara nella sua voce di `CONSENT_MAP` (campo `csp`, ricetta «Persistere dati lato client»); parole chiave CSP (`'wasm-unsafe-eval'`, `data:`, `blob:`) e Permissions-Policy in `frontend/security-headers.override.json` (Dominio, riga sopra), dove `"openerPolicy": "unsafe-none"` spegne la Cross-Origin-Opener-Policy per un sito che un altro apre in un popup, mai nel file del template. Le compone il build del frontend (`npm run build`, lo stesso dentro Docker), non il server né il deploy: un host nell'override ferma il build, e dopo aver cambiato override o mappa serve un nuovo build e deploy.

> Dominio a contratto fisso: alcuni file di Dominio sono importati dall'Engine per path e nome. Il figlio ne cambia liberamente il corpo, ma deve preservarne path, nome dell'export e forma, altrimenti l'Engine non compila. Non sono "campo libero", sono punti di contatto a contratto fisso:
> - `site.ts` → `ContestoSito` (da `buildSite`), `PageType` (un oggetto `as const`, tipicamente assemblato da file di area sotto `pages/*.pages.ts`, all'Engine basta che `site.ts` lo esporti con questo nome — la forma interna è libera), tipi `SmokeSettings`/`SitePageInput`. È il DSL: l'Engine lo legge ovunque (routing, builder, meta, tema…).
> - `core/services/api.service.ts` → la classe `ApiService` iniettabile (`PageBaseComponent` espone `this.api`). La estendi con metodi, non la elimini.
> - `core/services/auth.service.ts` → la classe `AuthService`, che estende `EngineAuthService`: `app.config.ts` la registra come unica istanza dell'autenticazione. Ci aggiungi o ridefinisci metodi, non la sganci dalla base.
> - `core/services/consent-registry.ts` → l'export `CONSENT_MAP` (un oggetto `as const satisfies Readonly<Record<string, ConsentEntry>>`) e il tipo `ConsentKey`, importati da più file Engine (`cookie-consent.service.ts`, `cookie-utils.ts`, `embed.ts`, `policy.component.ts`, `siteBuilder.ts`, il build della CSP…): le voci cambiano liberamente, path e nome dell'export no.
> - `backend/Models/DataErasureRequest.cs` → il tipo `Backend.Models.DataErasureRequest`, con un costruttore senza argomenti: è il corpo di `POST /me/data/erase` e il parametro di `IPersonalDataStore<DataErasureRequest>.EraseAsync`, e lo nomina `EngineDataPrivacyController`. Il contenuto (le scelte di chi cancella l'account) è tuo; path, namespace e nome no.
> - `frontend/src/environments/environment.ts` → l'export `environment`, importato per path da molti file Engine (`route-guards.ts`, `legal-pages.ts`, `content.resolver.ts`, `policy.component.ts`…) ed è il seme di bootstrap da cui `generate:statics` parte: resta tracciato, i valori cambiano, path e nome dell'export no.

> Compatibilità: niente semver, un contratto esplicito invece. Il template non pubblica versioni numerate né segue semver, si distribuisce per `git merge`, non come pacchetto. La garanzia reale è duplice. La prima è l'elenco "Dominio a contratto fisso" qui sopra, cioè ciò che l'Engine promette di non rompere silenziosamente: un cambio lì, come rinominare un export o cambiare una firma, è per definizione una modifica che rompe i figli, e va sempre in `CHANGELOG.md`. La seconda è che `CHANGELOG.md` è la superficie da leggere prima di un merge grosso, non dopo un conflitto: registra ogni cambiamento con la sua motivazione, incluse le voci marcate "breaking" con l'azione che tocca al figlio. Se un merge va in conflitto fuori dai path Engine/Scaffold della tabella sopra, è quasi sempre perché il figlio ha toccato un file a contratto fisso: la soluzione è lì, non nella cronologia dei tag.

Documenti: nel figlio sparisce un file e uno soltanto, questo README, perché è la vetrina del template, non del prodotto. Tutto il resto della documentazione resta e si aggiorna dal template: al merge vince il template, esattamente come per l'Engine. Il `CHANGELOG.md` racconta al figlio cosa è cambiato nel template tra una versione e l'altra; `backend/README.md`, `frontend/README.md` e `DOCKER_README.md` sono le direttive di sviluppo e dicono cosa si modifica e con quali strumenti; `AGENTS.md` e `ENGINE.md` sono rispettivamente le ricette pratiche e la mappa dell'implementazione interna dell'Engine. Non si adattano nel figlio: la documentazione del prodotto, se serve, vive in un file a parte.

## Build, run, test

- **Frontend:** `cd frontend && npm install && npm run start` — **Backend:** `cd backend && dotnet run` (`/health` anonimo; senza `Security.ApiConfig.Keys` nel `.local`, ogni chiamata risponde `401`). Il template ha `Features.PublicLogin` acceso per la demo, che vuole la `SecretKey` nel `.local`: se il file manca, lo crea con chiavi generate il primo che parte fra `generate:statics` e il backend (solo Development), come `node setup.mjs`.
- **Tema e file generati:** `start`, `dev`, `build` e `watch` eseguono prima `npm run generate:statics` (e `generate:icons`, le icone dell'app), che compila il tema (`src/styles/engine/generated/_theme.scss`) e l'elenco dei testi legali. `ng serve` lanciato a mano vuole prima `npm run generate:statics`. Il tema si compila all'avvio: dopo aver cambiato design system (colori compresi) o i file in `src/assets/legal/` con il dev server acceso, riavvialo.
- **Nuovo progetto figlio:** `node setup.mjs "Nome Progetto"`.
- **Qualità (gate = CI, GitHub Actions):** lint, i18n, tsc, dipendenze circolari, ruoli e larghezze di `?webopt` allineati fra backend e frontend (`ruoli-check.sh`, `webopt-sizes-check.sh`), sintassi degli script (`bash -n`, `node --check`), endpoint system-font (`system-font-check.sh`), invarianti SiteBuilder (e ogni pagina aperta al suo indirizzo dal Router), motore colore su ogni preset (`color-check.sh`: gli 8 preset con brand difficili, le tre tinte, `colori.sfondo` e toni, oltre 4000 palette: contrasto di testo, link, bordi, navbar e del primary, che è anche lo smoke di serie; e che gli avvisi sui colori duri scattino), og:image su ogni preset (`og-check.sh`: brand difficili, due toni, testi e foto di prova; `OG_CHECK_FONTS=1` prova anche i 27 `SystemFont`), audit live Pa11y+Lighthouse, **accessibilità live** (`a11y-check.sh`: `axe` in tema chiaro e scuro, contrasto del focus da tastiera ≥ 3:1, dialoghi con nome, X e Escape, e a 320×256 niente scorrimento orizzontale, focus mai coperto, bersagli non sovrapposti e nessun testo tagliato con la spaziatura di WCAG 1.4.12), **prima visita senza consenso** (`consent-network-check.sh`: un browser senza cookie apre le pagine degli audit in ogni lingua, senza cliccare niente, e nessuna richiesta, nemmeno da un iframe o da un worker, va a un host dichiarato a consenso: gli host delle voci di `CONSENT_MAP` con una categoria diversa da `Technical` (letti da `/internal/legal-facts`) e quelli dei provider di embed; vede solo il caricamento, non le interazioni), `npm audit`, vulnerabilità NuGet, gitleaks, CodeQL. In locale on-demand: `./scripts/test/run-all.sh`. Niente hook pre-push: non re-introdurlo. I test unitari sono privati di ogni progetto: il template porta solo quello dell'endpoint system-font (`system-font-check.sh`).

## Commit

Commit narrativi a tema, stile branch + squash: una questione chiusa per commit, non micro-commit.

## Nomi: italiano e inglese

L'API pubblica dell'Engine (`SignIn`, `extendDesignSystem`, `PageBaseComponent`…) resta com'è: rinominarla rompe ogni figlio, ed è una voce breaking del CHANGELOG. Per i nomi nuovi, una lingua per file: in un file con nomi inglesi si continua in inglese, e viceversa. Il DSL che scrivono i figli (design system, `site.ts`, `nav.ts`) resta in italiano. I nomi privati di un file (funzioni non esportate, costanti interne) si allineano solo quando si tocca il file per un altro motivo.

## Ricette — frontend

#### Aggiungere una pagina
`PageType` è assemblato in `site.ts` da file di area sotto `pages/*.pages.ts` (uno per gruppo tematico, es. `app.pages.ts`). A un'area esistente basta un nuovo ID più una nuova dichiarazione nello stesso file:
```typescript
// pages/app.pages.ts (o il file dell'area giusta)
export const AppPages = { Home: 'app.home', NuovaPagina: 'app.nuovaPagina' /* … */ } as const;
export const appPagesDecl: SitePageInput[] = [
  { path: 'nuova', pageType: AppPages.NuovaPagina, title: 'Nuova',
    requiresAuth: false,                       // true → protetta (guard + redirect), SSR off
    component: () => import('./nuova/nuova.component').then(m => m.NuovaComponent) },
];
```
```typescript
// site.ts — invariato se l'area esiste già; una riga di spread per una nuova area
export const PageType = { PrivacyPolicy: 'legal.privacy', /* … */ ...AppPages } as const;
export type PageType = (typeof PageType)[keyof typeof PageType];
pages: (ctx) => [...appPagesDecl],
```
```typescript
// pages/nuova/nuova.component.ts — estende la base: this.api / translate / asset / notify già pronti
// <T> è SEMPRE obbligatorio (nessun default): <void> se la pagina non ha contenuto risolto dal
// resolver, altrimenti il tipo di quel contenuto (es. <Articolo> per una pagina che carica un articolo).
export class NuovaComponent extends PageBaseComponent<void> { }
```
```html
<a [appPage]="PageType.NuovaPagina">Vai</a>   <!-- mai URL grezzi -->
<a [appPage]="PageType.Articolo" [appPageParams]="{ slug: a.slug }" [appPageQueryParams]="{ g: '1' }">…</a>   <!-- rotta con :param e query -->
```
Su una pagina esterna (`externalUrl`) `[appPage]` apre l'URL in una nuova scheda (`target` per cambiarlo), e aggiunge da sé al link il testo nascosto «(si apre in una nuova scheda)»: non scriverlo a mano. Un link esterno che non è una pagina del sito (un URL dal backend, il sito di un fornitore) è `<a [href]="url" appNuovaScheda>`, con gli stessi `target`, `rel` e avviso; `[appNuovaScheda]="cond"` per deciderlo caso per caso. Mai `target="_blank"` scritto a mano.
`path` accetta anche un segmento diverso per lingua invece della stringa (`path: { it: 'nuova', en: 'new' }`, con più lingue configurate): lo switch lingua e la sitemap/hreflang seguono in automatico, nessun altro punto da toccare. Una lingua senza una propria chiave ricade sul segmento della lingua di default.

#### ContentLoader con ApiService (withApi)
`contentLoader` viene eseguito in un Injection Context valido: puoi usare `inject()` al suo interno. Per non ripetere `const api = inject(ApiService);` a ogni rotta c'è l'helper dell'Engine `withApi` (`core/engine/pages/with-api.ts`), da importare nel file di area, mai da riscrivere (una copia locale di prima continua a funzionare):
```typescript
import { withApi } from '../core/engine/pages/with-api';
contentLoader: withApi(async (ctx, api) => ({ content: await api.getMioDato() })),
```

#### Pagine legali (sezione `legal` di `site.ts`)
Come `slot: { home, login }`: uno slot per pagina standard, valorizzato con un `PageType` del progetto (il nome è libero). È lo slot a dare il significato: rotta `/policy/*`, titolo e cartella Markdown li sa l'Engine. Il `PageType` nudo basta; la forma oggetto aggiunge `path` (segmento tuo, stringa o `{ lingua: segmento }`) e `markdown`. La data di ultimo aggiornamento non si scrive: la calcola il server all'avvio dall'impronta del testo composto (Markdown, parti accese, fatti, `Backup` di `global-settings`, `CONSENT_MAP`) e la ricorda in `legal-versions.json` nella cartella `POLICY_TRACKING_DIR` (volume `policy-tracking`; in sviluppo `frontend/.policy-tracking/`). Ogni versione resta nell'archivio (`legal-archive/` nella stessa cartella): in fondo alla pagina il link «Versioni precedenti» ne apre l'elenco datato, così chi legge sa quale testo valeva a una data. Slot assente = nessuna pagina.
```typescript
// site.ts
legal: {
  privacy: PageType.PrivacyPolicy,   // obbligatoria
  cookie: PageType.CookiePolicy,          // obbligatoria con voci in CONSENT_MAP, isWebApp o login pubblico; senza cookie la pagina non esiste
  termsOfService: { page: PageType.TermsOfService, path: { fr: 'conditions' } },
  legalNotice: { page: PageType.LegalNotice, markdown: 'note-legali' },  // testo tuo: assets/legal/note-legali.<lingua>.md
  accessibility: PageType.AccessibilityStatement,   // «Impegno per l'accessibilità», scritto dall'Engine
  // una Pubblica Amministrazione (Legge 4/2004) scrive la sua Dichiarazione: { page: PageType.AccessibilityStatement, markdown: 'dichiarazione-accessibilita' }
  siteMap: false,   // facoltativo: la Mappa del sito (HTML, WCAG 2.4.5) si aggiunge da sola nella fascia delle policy del footer, `false` la spegne
  extra: [{ page: PageType.WithdrawalPolicy, path: { it: 'recesso', en: 'withdrawal' }, titleKey: 'recessoPolicyMenu',
            descriptionKey: 'recessoPolicyDescrizione', markdown: 'recesso' }],  // assets/legal/recesso.<lingua>.md
},
```
```text
src/assets/legal/privacy/intro/it.md      # obbligatoria, inizia con "# Titolo"
src/assets/legal/privacy/login/en.md      # parte legata a una funzione: la finalità, compare se è accesa
src/assets/legal/TOS/form/it.md           # i Termini restano testo tuo: intro, login, form, userContent
```
Da sapere scrivendo codice o testi:
- Al progetto restano in Markdown solo i testi davvero suoi: l'introduzione della Privacy e la finalità di `login`, `form` e `userContent`; i Termini (`intro`, `login`, `form`, `userContent`: le regole sui contenuti caricati da chi usa il sito, ogni sito ha le sue); le Note legali (`intro`, `outro`). Testi in Markdown puro, senza segnaposto: una cartella per pagina, una sottocartella per parte, un file per lingua, niente sottocartelle (le vecchie `off/` non esistono più). Tutto ciò che si deduce dalla configurazione lo scrive l'Engine, in frasi brevi di `basic.<lang>.json` (`privacy*`, `tos*`, `cookiePolicy*`, `acc*`): base giuridica, conservazione e diritti della Privacy, posta, segnalazioni, statistica, profilazione, i contatti via email a moduli spenti, l'intera Cookie Policy (da `CONSENT_MAP`, senza cartella `cookie/`) e la pagina sull'accessibilità (senza cartella `accessibility/`). Un testo dell'Engine che cambia arriva col merge: non resta indietro nel figlio.
- Ogni parte si scrive come se ci fosse sempre: è l'Engine a decidere se compare, e chi la legge la trova solo quando la funzione è accesa. Niente «se attivo», «se pubblicata», «quando il login è acceso» nel testo: una parte che parla della propria esistenza fa sembrare la pagina un modulo da compilare. Restano i condizionali sull'azione di chi legge («se accedi all'area riservata»).
- Il resto lo genera l'Engine: nella Privacy i dati di navigazione, dai fatti dell'installazione (`frontend.hostingInfo` nel `.local`, un file JSON per server, schema `core/engine/legal/hosting-info.schema.json`); nei Termini, se il sito ha una pagina sull'accessibilità, una sezione che la richiama (l'European Accessibility Act la chiede nelle condizioni generali); in coda a ogni pagina composta la sezione identità, da `GET /identity`, che c'è sempre (vuole nome e mail del titolare: ricetta «Comporre l'identità da una fonte diversa dal file»). Cosa succede ai file caricati lo decide il codice del progetto (`IPersonalDataStore`, ricetta «Esportare e cancellare i dati personali»), e la frase sta nella tua parte `privacy/login`, scritta come vale per il tuo store. Non riscrivere nel Markdown ciò che scrive l'Engine.
- La pagina sull'accessibilità è l'«Impegno per l'accessibilità»: i requisiti WCAG 2.2 che la CI verifica davvero (contrasto, focus, dialoghi, riflusso, spaziatura, bersagli, struttura), come impegni del sito, e la mail del titolare per segnalare un problema; datato e archiviato come le altre pagine. È pensata per un privato, a cui l'European Accessibility Act chiede di dire come il servizio rispetta i requisiti, non per la Pubblica Amministrazione: chi è tenuto alla Dichiarazione di accessibilità (Legge 4/2004, modello e pubblicazione sul sito dell'AgID) la scrive col `markdown` dello slot. Uno slot con i vecchi campi della Dichiarazione (`obbligato`, `stato`, `nonAccessibili`, `redatta`, `updated`) ferma il build e lo dice.
- Il file dei fatti dell'installazione serve per pubblicare: il deploy si ferma se `frontend.hostingInfo` manca, punta a un file che non c'è o se il file non dichiara `hosting` (fornitore e paese) e `log` (i registri e per quanto restano), perché senza la Privacy non direbbe chi ospita il sito né per quanto restano i dati di navigazione (art. 13, par. 2, lett. a GDPR). In sviluppo resta facoltativo, col testo generico. Si dichiarano anche `posta` e `segnalazioni` (il fornitore SMTP e quello del webhook, `{ fornitore, paese, garanzie }`): la Privacy li nomina col paese dei server e la base del trasferimento fuori dallo SEE; senza, restano per categoria. `segnalazioni` porta anche `conservazioneGiorni`, dopo quanti giorni il titolare cancella una segnalazione dal servizio, e con `Features.ErrorReporting` acceso il deploy la vuole. I servizi di terze parti non stanno qui ma in `CONSENT_MAP`, una voce per servizio con gli host (`csp`), il fornitore, il paese dei server e, fuori dallo SEE, la garanzia: la Privacy li nomina da lì, con la base del collegamento data dalla categoria (`Technical` = legittimo interesse, le altre = consenso). Un file dei fatti che ha ancora `terzi` ferma l'avvio e dice dove spostarlo. Molti webhook di chat (Slack, Discord, Telegram) sono fuori dallo SEE: verifica che offrano un accordo sul trattamento (art. 28) prima di usarli.
- `markdown` nello slot di una pagina standard la sostituisce con un testo tuo (es. quello del tuo legale): la pagina è quel file, senza niente di generato, salvo elenco cookie e pannello delle preferenze nella Cookie Policy. Una voce `extra` è sempre un file così, con chiavi i18n in `addon.<lang>.json` (mai `basic.<lang>.json`, quello è Engine).
- Link fra pagine legali col nome dello slot: `[Cookie Policy](policy:cookie)`. La pagina lo risolve nel percorso della lingua corrente; uno slot scritto male ferma il build.
- `generate:statics` ferma il build su nomi non previsti dentro le cartelle delle pagine (una parte che ora scrive l'Engine, come `privacy/mail/`, o una sottocartella), parti o lingue mancanti, `intro` o file `markdown` che non aprono con `# `. Il resto di `assets/legal/` (altri Markdown, PDF, cartelle) è tuo, comprese eventuali cartelle `cookie/` e `accessibility/` rimaste da prima, che nessuno legge più. L'elenco dei file entra nel build: dopo averne aggiunto o tolto uno, riavvia il dev server. L'identità non è un controllo di build: può arrivare da un `IIdentityStore` dinamico che il frontend non vede a build-time (vedi "Sostituire un servizio dell'Engine" sotto).
- I fatti che alimentano i dati di navigazione (`LegalFacts`) sono **pubblici**: viaggiano nel `TransferState` di ogni pagina renderizzata dal server e su `/internal/legal-facts`, senza autenticazione. Per questo l'SSR li riduce a ciò che il testo scrive, prima di passarli: il limite di richieste è un solo numero di secondi o `null` se spento (mai "attivo: false"), la finestra dei login entra solo col login acceso, dei log applicativi restano tipo e conservazione. Se aggiungi un fatto a `computeLegalFacts`, chiediti se lo scriveresti nell'informativa: se no, non va lì.

**Adempimenti fuori dal sito.** I testi di serie dicono che hosting, CDN, posta e segnalazioni sono responsabili del trattamento (art. 28 GDPR): perché sia vero, il titolare ha con ciascuno un accordo sul trattamento dei dati (DPA, di solito nelle condizioni del fornitore). Restano a lui anche il registro dei trattamenti (art. 30, dovuto dalla gran parte delle imprese con trattamenti non occasionali), una procedura per le violazioni dei dati (notifica al Garante entro 72 ore, artt. 33-34) e, per trattamenti ad alto rischio, la valutazione d'impatto (art. 35). Il template non li può fare: verificali con un consulente. Quando cambiano in modo sostanziale le finalità del trattamento o il titolare, il titolare lo comunica attivamente a chi usa il sito (linee guida sulla trasparenza WP260 rev.01, adottate dall'EDPB): la data e le «Versioni precedenti» in fondo alla pagina non bastano, e l'Engine non può sapere se una modifica è sostanziale, perché ogni cambiamento del testo fa una versione nuova.

Ordine della pagina, slot per slot, controlli e fatti dell'installazione: [frontend/README.md](frontend/README.md) «Pagine legali (`legal`)».

#### Pagine per ruolo e ritorno dopo il login
```typescript
// pages/*.pages.ts — un ruolo, o un elenco (basta uno): implica requiresAuth; senza il ruolo → /error/403
{ path: 'admin', pageType: AppPages.Admin, title: 'admin', requiresRole: 'admin', component: () => import('./admin/admin.component').then(m => m.AdminComponent) },
```
Il backend resta il vero controllo (`[Authorize(Roles = Ruoli.Admin)]`); `requiresRole` evita solo la pagina che le sue chiamate rifiuterebbero. Nel menu (`nav.ts`, header e footer) la voce di una pagina `requiresAuth`/`requiresRole` compare solo a chi entrerebbe: niente `authOnly` da ripetere, `authOnly: false` per mostrare comunque una pagina `requiresAuth` (una `requiresRole` resta nascosta a chi non ha il ruolo); `addLink`/`addGroup` prendono `{ authOnly, requiresRole }`. I nomi dei ruoli sono costanti di progetto, una per lato e allineate a mano (`Ruoli` in `core/dto/session.dto.ts` e `backend/Models/Ruoli.cs`; la CI ferma un nome o un valore diverso fra i due, e un `requiresRole` scritto a mano che non è uno di quei valori): il confronto è esatto, `Admin` ≠ `admin`. Nei componenti:
```typescript
protected readonly isAdmin = injectHasRole(Ruoli.Admin);   // core/engine/services/auth.service.ts: false fino all'idratazione, poi segue la sessione
// in un click o un effetto (già nel browser): this.auth.hasRole(Ruoli.Admin)
```
La pagina di login di Dominio chiude con una riga, e `<a appLoginLink>` (anche la voce «Accedi» della navbar) porta al login chi non è loggato e ci torna:
```typescript
protected async onLoggedIn(): Promise<void> {
    await this.router.navigateByUrl(loginReturnTarget(this.route.snapshot.queryParamMap, this.translate.currentLang(), '/home'));
}   // returnUrl (messo da authGuard e da appLoginLink), poi returnPageType, poi il ripiego
```
```html
@if (!auth.isLoggedIn()) { <a appLoginLink class="btn btn-link">{{ 'accediPerModificare' | translate }}<!-- chiave di progetto, in addon.<lang>.json --></a> }   <!-- solo dopo l'idratazione: la sessione sta nel browser -->
```

#### Modifiche non salvate (editor, modali, cambio scheda)
Mai un dialogo di uscita scritto a mano: `LeaveGuardService.registerDirty` con un oggetto. Il dialogo, i testi (it/en) e il comportamento sicuro («Salva» esce solo se il salvataggio è riuscito e non resta niente di sporco) sono dell'Engine; più editor sporchi fanno un dialogo solo.
```typescript
private readonly leaveGuard = inject(LeaveGuardService);
protected readonly dirty = signal(false);

constructor() {
    // save presente su tutte le voci sporche → Salva / Non salvare / Annulla; assente → Esci senza salvare / Resta qui
    this.leaveGuard.registerDirty({ dirty: this.dirty, save: () => this.save(), label: 'FAQ' }, inject(DestroyRef));
}
// il testo di serie non dice cosa si perde davvero? `message: 'Quello che hai scritto dopo l'ultimo «Salva bozza» andrà perso.'`

// modale: solo le proprie modifiche, non quelle del resto della pagina
const ref: ModalRef<MioEditor> = this.notify.modal(MioEditor, { canClose: () => this.leaveGuard.confirmDiscard([{ dirty: () => ref.instance?.haModifiche() ?? false }]) });   // il tipo va scritto: `ref` si usa dentro la sua stessa dichiarazione
// cambio scheda (non è una navigazione): if (!(await this.leaveGuard.confirmDiscard())) return;
```

#### Helper già pronti: non riscriverli
Prima di scrivere a mano un `isPlatformBrowser(inject(PLATFORM_ID))`, un `try { new URL(x) } catch`, un controllo su `javascript:`, un escape HTML/XML, un `Intl.ListFormat`, un `matchMedia('(prefers-reduced-motion…)')` o un `Intl.Locale(tag).language`, guarda in `core/engine/utils/`: è la cassetta degli attrezzi dell'Engine, per lui e per i figli. La tabella e le regole della cartella sono in [ENGINE.md](ENGINE.md) «Helper condivisi».
```typescript
private readonly isBrowser = injectIsBrowser();                 // utils/platform.ts, in un injection context
const u = tryParseUrl(valore);                                  // utils/url-parse.ts: URL | null, mai un'eccezione
if (isSafeLinkUrl(link)) { /* href */ }                         // utils/url-safety.ts: mai un controllo su 'javascript:' a mano
const html = `<p>${escapeHtml(testoUtente)}</p>`;               // utils/html-escape.ts (escapeXml per sitemap e SVG)
const elenco = joinList(lang, ['a', 'b', 'c']);                 // utils/list-format.ts: «a, b e c»
behavior: prefersReducedMotion() ? 'auto' : 'smooth'            // utils/breakpoints.ts
const lingua = normalizeLangTag('en-GB');                       // utils/lang-tag.ts: 'en', o null se il tag non è valido
private readonly isActive = injectIsPathActive();               // utils/route-active.ts: isActive('/contatti') = pagina corrente
onCleanup(observeHeight(el, h => …));                           // utils/element-height.ts: altezza subito e a ogni cambio, mai un ResizeObserver a mano
readonly panelId = injectUniqueId('filtri');                    // services/unique-id.service.ts: 'filtri-0', 'filtri-1'… per aria-controls/for, uguale in SSR e browser
```
In `utils/` vanno solo funzioni trasversali: niente stato, servizi o componenti, nessun import da `site.ts` o dal Dominio, un file per tema, funzioni esportate (mai una classe `Utils` di metodi statici né un file indice). Ciò che vive per una funzione sola resta accanto a lei. Un helper che scrivi nel progetto e che servirebbe anche a un altro figlio è un candidato per l'Engine: proponilo al template, non copiarlo.

#### Un link con l'icona giusta (social, contatti, rete riconosciuta dall'URL)
Mai una copia della mappa delle reti nel progetto: `app-social-link` per un profilo (deduce la rete dall'URL), `app-phone-contact`/`app-mail-contact`/… per i contatti, `app-link-badge` per un link qualunque. Se ti servono solo i dati (l'icona o i colori di una rete in un tuo componente), le funzioni pure stanno in `core/engine/components/social-link/social-networks.ts`, senza componenti (legge `site.ts` per `colori.social`: in uno script Node va caricato prima `@angular/compiler`, come negli script di build); gli URL dei contatti in `ContactUrl`:
```typescript
import { detectSocialKey, socialIcon, brandColors } from '…/components/social-link/social-networks';
const rete = detectSocialKey(url);                  // 'github', o '' se non la conosce
const icona = socialIcon(rete) ?? 'fa-solid fa-link';
const { color, fg, mode } = brandColors(rete);     // già coi colori del tema se `colori.social: 'tema'`
```
```html
<app-link-badge [href]="url" [glyph]="icona" [color]="color" [glyphColor]="fg" [glyphMode]="mode" [text]="nome" [showText]="true" />
```
Lo stesso schema vale per l'embed: le regole (indirizzi, consenso) stanno in `embed.ts`, senza Angular; il componente le usa.

#### Un video, un podcast, un player di terzi (con consenso)
Mai un `<iframe>` scritto a mano né un'`autoload` legata a un booleano: `app-embed`, che non fa **nessuna** richiesta a terzi finché chi legge non preme «Carica» o non ha accettato la categoria del provider. L'oggetto descrive tutto, e può arrivare tale e quale dal backend:
```html
<app-embed [source]="{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Ultimo video', consent: ['ytPlayer'] }" />
<app-embed [source]="{ provider: 'spreaker', id: 'episode/12345', title: 'Episodio 12', consent: ['spreakerPlayer'] }" />
<app-embed [source]="{ frame: 'https://mappe.esempio.it/embed?id=42', title: 'Dove siamo', consent: ['mapTiles', 'mapSession'] }" />   <!-- qualunque host https, senza provider -->
```
`consent` è obbligatorio ed è l'elenco delle chiavi di `CONSENT_MAP` che il frame scrive o legge (tipizzate su `ConsentKey`), mai una categoria: la categoria la dà ogni voce, e se una voce la cambia la seguono tutti gli embed che la citano; il frame parte da solo quando sono accettate le categorie di tutte le sue voci. Per YouTube, Vimeo, Spotify e Instagram la voce la scrive l'Engine, con i fatti presi dall'informativa del fornitore: `ytPlayer: embedConsent('youtube', { descriptionKey: 'cookieDescYouTube' })` (`core/engine/legal/embed-consent.ts`); una voce a mano con l'host di quei player e fatti diversi ferma il build. Fra le voci citate ce n'è almeno una che dichiara l'host del frame in `csp['frame-src']` (anche per i provider di serie: `https://www.youtube-nocookie.com`, `https://widget.spreaker.com`…), con fornitore, paese dei server e, fuori dallo SEE, la garanzia: è da lì che l'host entra nella CSP e il fornitore nella Privacy. Un embed senza una voce che copre il suo host non si mostra, e in sviluppo la console dice quale voce scrivere (al build non si può sapere: l'oggetto può arrivare dal backend). Un frame che non scrive niente sul dispositivo è una voce `storage: 'none'`; se la sua categoria è `Technical` parte subito, senza facade, e lo decide chi ha valutato il caso: il browser dà comunque al terzo IP e intestazioni. Un valore assente o un elenco vuoto non diventano mai `Technical`: ricadono sulla categoria tipica del provider, o su `Profiling`. Con una chiave che `CONSENT_MAP` non ha, il frame aspetta le categorie delle voci note più quella di ripiego. Resta al progetto il titolo (già tradotto). Provider di serie: `youtube`, `vimeo`, `spotify`, `spreaker`, `instagram`; un altro con `defineEmbedProvider`, gli stessi con un parametro in più (inizio, autoplay) con `withEmbedParams(provider, { start: '30' })`. Dettagli in [frontend/README.md](frontend/README.md) «Contenuti di terze parti con consenso».

#### Scelta fra poche voci, validatori e messaggi d'errore
Una domanda con 2-6 risposte visibili non è un `<select>` né tre bottoni scritti a mano: `app-segmented-control`, campo di form o `[(value)]`. Il messaggio sotto un campo non è un `@if` per validatore: `app-field-error`.
```html
<p id="casa-l" class="form-label">C'è una casa?</p>   <!-- nome del gruppo: un <p> o uno <span class="form-label d-block">, mai un <label> (va su un campo solo, e ESLint lo rifiuta) -->
<app-segmented-control labelledBy="casa-l" [options]="sino" formControlName="haCasa" />   <!-- sino = YES_NO_UNKNOWN_OPTIONS -->
<input id="tel" class="form-control" formControlName="tel" appFieldError="tel-error" />
<app-field-error id="tel-error" [control]="form.controls.tel" [messages]="{ telefono: 'formTelefono' }" />   <!-- required/email/min/max… di serie -->
```
Un validatore non si scrive a mano per un numero, una coordinata, un telefono o una conferma: `core/engine/components/field-error/form-validators.ts` (`requiredTrimmed`, `integer`, `decimal`, `latitude`/`longitude`, `emailPlausible`, `phone`, `sameAs`, `codiceFiscale()`, `partitaIva`, `iban`, `date({ min, max })` per un `<input type="date">`, con `'today'` come limite), con i codici che `app-field-error` già spiega. Regola: un campo vuoto è valido per tutti tranne `requiredTrimmed`. All'invio di un form non valido, in cima, `app-error-summary`:
```typescript
form = this.fb.group({ email: ['', [requiredTrimmed, emailPlausible]], conferma: ['', [requiredTrimmed, sameAs('email')]], posti: ['', [integer({ min: 1 })]] });
protected async invia() { this.errori.set(await showFormErrors(this.form, this.host.nativeElement)); if (this.form.valid) … }   // <app-error-summary [items]="errori()" />
```
In un form a passi (stepper) il riepilogo è del passo, mai del form intero, o chi è al passo 1 vede gli errori dei campi che non ha ancora incontrato: a ogni «Avanti» si passano il gruppo e l'elemento di quel passo, con un `app-error-summary` in cima al passo. All'invio finale, se un passo già fatto non è più valido, si torna a quel passo e si mostra il suo. Un dato già chiesto in un passo precedente non si richiede di nuovo: lo si riprende o lo si offre da scegliere (WCAG 3.3.7).
```typescript
protected async avanti() { this.errori.set(await showFormErrors(this.form.controls.passo2, this.passo2().nativeElement)); if (this.form.controls.passo2.valid) this.passo.set(3); }
```
Il riepilogo elenca fino a 5 campi: con di più (un «Avanti» premuto per sbaglio su un passo vuoto) su un telefono sarebbe un muro di voci sopra il form, quindi il riquadro resta compatto (titolo e una riga «N campi da correggere, vai al primo»); il messaggio sotto ogni campo (`app-field-error`) basta a WCAG 3.3.1. La soglia è `[maxItems]` (`[maxItems]="8"`, o `null` per elencare sempre, in un form lungo a pagina unica). Senza il componente: `focusFirstInvalid(elemento)`.
Dettagli (varianti, tabelle dei testi e dei validatori) in [frontend/README.md](frontend/README.md) «Scelta fra poche voci», «Errore sotto il campo», «Validatori pronti» e «Riepilogo degli errori».

#### Cercare senza badare a maiuscole e accenti; indirizzi leggibili
Mai un `normalize('NFD').replace(...)` a mano (se ne trovano cinque versioni diverse nei figli): `foldText`/`containsFolded`/`slugify` da `core/engine/utils/text-fold.ts`; nel backend `TextFold.Fold`/`Slugify` (`using Backend.Engine`), con lo stesso risultato.
```typescript
const trovati = voci.filter(v => containsFolded(v.nome, ricerca));   // «forli» trova «Forlì»
const slug = slugify(nome, 60, 'struttura');                          // pozzolo-di-bore-citta
```

#### Accendere il login (pubblico o riservato)
```json
// global-settings.json — unico posto (né .local né variabili d'ambiente)
"Features": { "PublicLogin": true }   // link in navbar + parte login nella Privacy Policy; vince su Login
// "Login": true                       // riservato agli amministratori: niente link, fuori dalla Privacy Policy
```
```typescript
// site.ts
slot: { home: PageType.Home, login: PageType.Login },
```
Requisito: `Security.Token.SecretKey` nel `.local` (già generata da `setup.mjs`), almeno 32 byte UTF-8, senza spazi o a capo ai bordi (rifiutata, non ripulita) e diversa dal segnaposto dell'esempio. Login acceso con una chiave assente o non valida = il backend non parte e il deploy si ferma; login acceso senza `slot.login` = errore al build; login pubblico senza `legal.cookie` = errore al build (la Cookie Policy elenca le voci di sessione; con il login riservato non le elenca e non diventa obbligatoria per questo); login spento = nessuna pagina di login. La pagina di login sta fuori indice e fuori sitemap di serie, con login riservato o pubblico. Poi sostituisci la verifica demo in `Services/AccountService.cs` (le credenziali demo funzionano nell'ambiente Development e in nessun altro). Stesso schema per `Mail` ed `ErrorReporting`: il flag in `Features`, la configurazione nel `.local`, e configurazione senza flag = funzione spenta. `Forms` è un flag e nient'altro (accende la parte `form` della Privacy Policy); così `UserContent`, da accendere quando chi usa il sito vi carica o pubblica contenuti che altri vedono (file, commenti, schede): accende nei Termini la parte `TOS/userContent`, Markdown del progetto: quali contenuti non sono ammessi, cosa deve contenere una segnalazione di un contenuto illegale, chi decide (una persona o un sistema automatico) e che una rimozione si motiva e si può contestare (Digital Services Act, artt. 14, 16 e 17, il minimo da tenere riscrivendola); nella Privacy la parte `privacy/userContent` (cosa è visibile e per quanto resta), a cui l'Engine aggiunge la base giuridica e il trattamento delle segnalazioni. Con `UserContent` acceso serve la pagina dei Termini (`legal.termsOfService`): senza, il build si ferma. Il template porta le due parti di serie da adattare. L'Engine aggiunge da sé ai Termini il punto di contatto unico per autorità e utenti, cioè i recapiti in fondo alla pagina, con le lingue del sito (artt. 11 e 12). Lo decide il progetto, perché l'Engine non sa chi vede ciò che il sito conserva.

#### Menu utente e pagina d'errore
Il menu utente della navbar è **tuo**: `components/shared/user-nav/` (Dominio) col markup e le scelte che vuoi. Lo componi con i pezzi dell'Engine, che restano uguali in ogni sito: le direttive per le azioni. La navbar lo carica nel browser dopo il primo disegno, quindi la sessione si legge direttamente da `AuthService`. `site.ts` lo collega e la navbar lo carica da lì (mai per percorso); con il login acceso è obbligatorio, senza il build si ferma.
```typescript
// site.ts
shell: { menuUtente: () => import('./components/shared/user-nav/user-nav.component').then(m => m.UserNavComponent) },
errore: { suggerimenti: [PageType.Home, PageType.Contatti] /* , pagina: () => import(…) — un componente qualunque, nessun PageType: riceve l'input errorCode */ },
// user-nav.component.ts
protected readonly auth = inject(AuthService);                       // auth.isLoggedIn(), auth.session()?.displayName
protected readonly isAdmin = injectHasRole(Ruoli.Admin);
```
```html
<button type="button" class="dropdown-item" appLogout>Esci</button>                                          <!-- conferma, logout, guard rivalutati -->
<a appLoginLink class="nav-link">Accedi</a>                                                                    <!-- con il ritorno alla pagina -->
```
Le direttive vanno anche fuori dalla navbar (una pagina «Account»). Le altre voci del menu (un cambio password, un profilo) sono tue come il resto: ricetta «Cambio password» nelle ricette backend. La pagina d'errore di serie basta quasi sempre: aspetto dal ruolo `'error'` del design system, testi riscritti in `addon.<lang>.json` ridefinendo `errore404Titolo`/`errore404Descrizione` e simili (vince su `basic`); `errore.pagina` solo per un markup tuo (estendi `ErrorPageComponent` per tenere testi e «Riprova»). `AuthService` (Dominio) è una riga, `extends EngineAuthService<SessionInfo>`: login, logout, `session()`, `hasRole()` sono dell'Engine. L'istanza è una sola: `app.config.ts` dà la classe di Dominio a chi chiede `EngineAuthService`, quindi un metodo ridefinito lì (un `logout()` che svuota anche il carrello) vale anche per `appLogout` e per il form di login.

#### Aggiungere un endpoint al client
```typescript
// core/services/api.service.ts
getArticolo(id: string): Promise<Articolo> {
  return this.api_get<Articolo>(`articolo/${encodeURIComponent(id)}`);   // terzo argomento { silent: true } per una UI d'errore tua
}
```
Per le scritture: `api_post`, `api_put`, `api_delete` (e `api_post_form` per un `FormData`), stessa pipeline di URL, header ed errori.

#### Chiamare un'API pubblica gratuita, senza chiave
Come "Chiamare un'API esterna" (ricette backend): quella riguarda un'integrazione con un segreto o un contratto col provider, questa un'API pubblica che non ne ha. In quel caso il criterio che decide dove scrivere il codice è uno solo, CORS — verificalo PRIMA di scrivere codice, non è deducibile dal fatto che l'API sia gratuita o senza chiave, e alcune la omettono pur essendo comode da terminale:
```bash
curl -s -o /dev/null -D - -H "Origin: https://tuosito.tld" "https://api.esempio.tld/..." | grep -i access-control-allow-origin
```

**L'API risponde con `Access-Control-Allow-Origin`** → Angular la chiama da sé, un hop nel backend sarebbe latenza senza guadagno di sicurezza su qualcosa che non nasconde nulla:
```typescript
// core/services/external-apis/weather/weather.service.ts (Dominio, di progetto)
@Injectable({ providedIn: 'root' })
export class WeatherService {
  private readonly http = inject(HttpClient);
  getCurrent(lat: number, lon: number): Promise<WeatherForecast> {
    const params = new HttpParams().set('latitude', lat).set('longitude', lon).set('current_weather', true);
    return firstValueFrom(this.http.get<WeatherForecast>('https://api.open-meteo.com/v1/forecast', { params }));
  }
}
```
```typescript
// core/services/consent-registry.ts — un host per servizio, mai un jolly (*) su connect-src; il browser dà al servizio l'IP di chi legge
openMeteo: { category: ConsentCategory.TechnicalOptional, storage: 'none', provider: 'Open-Meteo', providerCountry: 'CH',
             transferSafeguard: 'adeguatezza', csp: { 'connect-src': ['https://api.open-meteo.com'] } },
```
Una voce `storage: 'none'` non entra nella Cookie Policy (non scrive niente) ma nel banner e nella Privacy sì: la chiamata parte solo dopo il consenso alla sua categoria (`consent.technicalOptionalAccepted()`, o `isCategoryAccepted(...)`), o la voce è `Technical` se il servizio è necessario al sito (legittimo interesse).
Nel `contentLoader` di una rotta la prima visita gira lato Node (SSR, dove il CORS e la CSP non si applicano: non è un browser), ma la stessa pagina raggiunta con una navigazione interna successiva rigira nel browser dell'utente: verifica comunque il CORS, perché prima o poi la chiamata parte da lì.

**L'API non manda CORS** (o va in errore su ogni richiesta con header `Origin`, cioè su ogni vera richiesta da browser: capita, non è solo teoria) **→ dietro il tuo backend**, come qualunque altra integrazione esterna (`Services/`, thin controller, `HttpClient` tipizzato — vedi "Chiamare un'API esterna"). Il browser chiama sempre e solo il tuo dominio: **nessuna voce da aggiungere alla CSP**, mai, per questo gruppo. Un upstream lento o in errore diventa `BadGatewayException`/`GatewayTimeoutException` (502/504), mai un `EnsureSuccessStatusCode()` lasciato esplodere in un 500 opaco.

**Punto di partenza per cercarne una**: [public-apis/public-apis](https://github.com/public-apis/public-apis), filtrata su `Auth: No` (nessuna chiave, nessun account) — ma verificata comunque con `curl` come sopra: la sua colonna CORS è compilata a mano dalla community e non è affidabile in nessuna delle due direzioni (un'API può risultarci `No` e funzionare, o viceversa). Un provider gratuito può anche cambiare comportamento senza preavviso da un giorno all'altro (deprecare una versione, iniziare a bloccare per rate limit, smettere di rispondere CORS): per questo l'Engine non ne tiene un catalogo con l'implementazione già pronta — è una ricetta da applicare quando serve, non un inventario da mantenere contro servizi fuori dal tuo controllo. Fuori discussione a prescindere dal CORS: API che stimano età/genere/nazionalità da un nome proprio (tema delicato, non un default sensato) e qualunque URL solo `http://` (mixed content bloccato su un sito HTTPS: va comunque dietro il backend).

#### Modulo che raccoglie dati personali (contatto, richiesta, candidatura…)
Non c'è un componente Engine per un form generico (troppo variabile da progetto a progetto: campi, validazione, endpoint): resta un componente di progetto che chiama `ApiService`, come un endpoint qualsiasi. Ciò che l'Engine offre è la parte `form` della Privacy Policy (`Features.Forms`, vedi sopra); ciò che resta al progetto, e che il Garante privacy chiede esplicitamente (informativa "in corrispondenza" della raccolta, non solo raggiungibile da un'altra pagina), è nel modulo stesso:
```html
<!-- Link diretto alla Privacy, non un URL grezzo, vicino al pulsante di invio -->
<p class="form-text">
  {{ 'formPrivacyNota' | translate }}
  <a [appPage]="PageType.PrivacyPolicy">{{ 'privacyPolicyMenu' | translate }}</a>
</p>
<label class="form-label" for="email">Email <span aria-hidden="true">*</span></label>
<!-- required = obbligatorio (indicalo anche visivamente); appFieldError collega l'errore al campo; autocomplete sui dati della persona (WCAG 1.3.5) -->
<input id="email" class="form-control" formControlName="email" required autocomplete="email" appFieldError="email-error" />
<app-field-error id="email-error" [control]="form.controls.email" />
```
Due cose, non di più: un link diretto alla Privacy Policy vicino al modulo (chiave `formPrivacyNota` in `addon.<lang>.json`, es. "Inviando il modulo accetti il trattamento dei dati descritto nella"), e i campi obbligatori marcati (asterisco o etichetta esplicita) — coerenti con `privacy/form/it.md`, che dichiara già che fornire i dati è necessario per ricevere una risposta e che senza la richiesta non si gestisce. Se il modulo raccoglie dati oltre quelli strettamente necessari a rispondere (es. una preferenza di marketing), quello è un consenso a parte, non la base giuridica "esecuzione della richiesta" del testo di serie: serve una checkbox propria, non pre-spuntata (stesso principio della newsletter, sotto).

#### Colori nelle pagine: per ruolo, mai `light`/`dark`
Una classe che nomina il tono (`.btn-light`, `.btn-dark`, `.bg-light`, `.bg-dark`, `.text-bg-dark`, `.text-light`, `.text-dark`, `.navbar-dark`, `.table-dark`) è un colore fisso: non segue il tono del sito né il design system, e cambiando tema va riscritta ovunque. Si scrive per ruolo, che Bootstrap e l'Engine già adattano al tono:
```html
<div class="bg-body-secondary text-body p-3">…</div>        <!-- non bg-light text-dark -->
<button class="btn btn-secondary">…</button>              <!-- non btn-light / btn-dark -->
<span class="badge text-bg-secondary">…</span>             <!-- non text-bg-dark -->
```
Per un colore di marca: `primary` o un nome di `colori.palette`. Il pannello contenuti su un tono suo è `tono.pannello`. Un riquadro di pagina che deve stagliare sul tono opposto (un avviso chiaro in un sito scuro, o viceversa) è `data-bs-theme` sul blocco, mai una classe `dark`/`light`: dentro, le classi per ruolo prendono i colori di quel tono. I due toni sono sempre nel CSS, anche con `tono.sito` fisso: niente da dichiarare.
```html
<div data-bs-theme="light" class="card p-3">…</div>   <!-- chiaro anche in un sito `tono.sito: 'dark'` -->
```
I controlli di contrasto del build guardano i toni di sito e pannello; per l'altro tono c'è una riga sola di avviso («Palette, tono chiaro (il sito non lo mostra da sé): …»), che non ferma il build e conta solo se su quel tono metti un blocco: lì un colore duro (`colori.palette`, `colori.testo`) segnalato va guardato a occhio. Eccezione: la pagina dei campioni (`style-guide`) mostra `light`/`dark` perché sono proprio il suo oggetto.

#### Misure, spazi e stati: token e primitive, mai numeri a occhio
Un componente (Engine o di progetto) non sceglie padding, taglie di testo, altezze o durate "che stanno bene lì": prende il gradino dai token dell'Engine (`--space-*` e `--fs-sm` derivati da Bootstrap in `styles/engine/bootstrap.scss`, `--fs-xs` e gli altri in `styles/engine/base/_tokens.scss`, elevazione e movimento dal design system) e, per gli stati, le primitive dell'Engine. Tabella completa in [frontend/README.md](frontend/README.md) §«CSS: Bootstrap First».
```scss
.mio-pannello {
  padding: var(--space-3);                 // --space-1..5 = gradini di .p-1...p-5
  gap: var(--space-2);
  font-size: var(--fs-sm);                 // sotto il corpo solo --fs-sm e --fs-xs
  border-radius: var(--bs-border-radius-xl);  // raggio e ombra dal design system (elevazione), nella scala di Bootstrap
  box-shadow: var(--bs-box-shadow);           // -sm per una barra, -lg al passaggio
  transition: background-color var(--movimentoMicro); // pagina / pannello / micro, da `movimento`
}
.mia-voce:hover { background-color: color-mix(in srgb, currentColor var(--velatura), transparent); }   // --velaturaForte per voce corrente e fili
.mia-barra { @include lib.barra-in-fondo; z-index: var(--z-fab); }   // @use 'engine/base/lib' as lib; padding vicino al notch: lib.padding-area-sicura
@media (prefers-reduced-motion: reduce) { .mio-pannello { transition: none; } }
```
```html
<!-- Bottone da solo (icona, CTA, chiusura): mai sotto 44px -->
<button class="btn btn-outline-secondary btn-touch" [disabled]="busy()" [attr.aria-busy]="busy() || null" aria-label="Scarica">
  <app-busy-icon glyph="fa-solid fa-download" [busy]="busy()" />
</button>
<!-- Lista vuota: mai un'area bianca -->
@if (items().length === 0) { <app-empty-state titleKey="nessunRisultatoStato" /> }
<!-- Layout di pagina: classi Bootstrap (la demo le usa apposta), niente utility parallele -->
<section class="mb-5"> <div class="row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3"> … </div> </section>
```
Modifiche non salvate in un editor: `LeaveGuardService.registerDirty` (ricetta «Modifiche non salvate» sopra). Tempo relativo ("2 ore fa"): `localization.formatter.relativeTime(iso)`. Una data, un numero o un prezzo in un template: `{{ d | localDate }}`, `{{ n | localNumber }}`, `{{ p | localCurrency: 'EUR' }}` (`pipes/locale-format.pipe.ts`), mai le pipe `date`/`number`/`currency` di Angular (ricetta «Date, numeri e prezzi in un template» sotto). Più immagini ingrandibili da sfogliare: lo stesso `appLightboxGroup="galleria"` su ognuna (frecce, tasti ← →, contatore), mai una galleria con una modale a mano. Una serie di foto che si danno il cambio in dissolvenza (una galleria, le foto dietro una hero): `<app-slideshow [slides]="foto" [lightbox]="true" />` con `foto = [{ image, alt }]` (id di `mapping.json` o slug di un file caricato), dentro un contenitore che le dà l'altezza (`<div class="ratio ratio-16x9">`); pausa, «riduci movimento», caricamento della sola foto successiva e ingrandimento sulla serie sono suoi (dietro una hero, dove il testo copre le foto, l'ingrandimento si apre da un pulsante proprio con `foto.enlarge(pulsante)`), mai un `setInterval` e due `<img>` sovrapposti a mano. Animazioni JS (canvas, timer): `injectPrefersReducedMotion()` da `core/engine/utils/breakpoints.ts`. Link a una mappa: `ContactUrl.maps(indirizzo)`. Card/tile che si sollevano al passaggio: classe `lift-on-hover`, mai un `:hover { transform }` a mano. Un testo scritto dalle persone che deve tenere i suoi a capo: `testo-righe`; un markdown o un `ng-content` in un riquadro che lascia spazio sotto l'ultimo blocco: `ultimo-a-filo` sul contenitore, mai un `> :last-child { margin-bottom: 0 }` a mano. Un `<details>` con la freccia che gira: `apribile` sul `<details>` e `freccia-apri` sul glifo, mai un `summary::-webkit-details-marker` e una rotazione a mano. Una barra fissa in fondo (carrello, totale, azioni): `<div appBarraFondo>`, mai un `position: fixed; bottom: 0` a mano (la direttiva somma la sua altezza a `--bottomBarOffset`, e FAB e focus le restano sopra). Un testo sopra lo smoke o un'immagine: `<span class="velo-sfondo">`, un velo del fondo del tema dietro al solo testo, mai un `background: rgba(…)` scritto a mano. Sopra lo smoke la copertura la calcola il build. Una media query da seguire in JS (non solo nel CSS): `injectMediaQuery(query)` da `utils/breakpoints.ts`.
Per un pannello a comparsa tuo (dropdown, popover non-CDK): `injectDismiss({ open, close, returnFocus })` da `core/engine/utils/dismiss.ts` dà Escape "a pila" (chiude solo il più interno) e click fuori, con focus di ritorno al trigger. Aprire un pannello chiude gli altri aperti che non lo contengono (un dropdown della navbar chiude il campanellino, non il menu mobile che lo ospita): il contenitore è l'host del componente, e se lo stesso host ospita due pannelli indipendenti lo stringi con `region: () => this.pannello()?.nativeElement` (l'elemento che tiene pannello e trigger).

#### Date, numeri e prezzi in un template
Tre pipe dell'Engine, nella lingua della pagina e aggiornate al cambio di lingua. Mai `date`, `number` e `currency` di Angular: conoscono solo l'inglese finché non si registrano i dati di ogni lingua. Si importano nel componente da `core/engine/pipes/locale-format.pipe.ts` (`LocalDatePipe`, `LocalNumberPipe`, `LocalCurrencyPipe`).
```html
{{ articolo.data | localDate }}                                  <!-- 25 dicembre 2026 / December 25, 2026 -->
{{ articolo.data | localDate: { dateStyle: 'short' } }}          <!-- 25/12/26 -->
{{ evento.inizio | localDate: { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Rome' } }}   <!-- un istante con l'ora: il fuso va detto -->
{{ 12345.6 | localNumber }}                                      <!-- 12.345,6 / 12,345.6 -->
{{ 0.25 | localNumber: { style: 'percent' } }}                   <!-- 25% -->
{{ prezzo | localCurrency: 'EUR' }}                              <!-- 12,50 € / €12.50 -->
```
- Il secondo argomento sono le opzioni di `Intl.DateTimeFormat` e `Intl.NumberFormat` (in `localCurrency` viene dopo il codice ISO 4217 della valuta).
- `localDate` accetta `Date`, stringa ISO o millisecondi e legge in **UTC**: giusto per una data senza ora (`2026-12-25` resta il 25 ovunque), un'ora o due indietro per un istante italiano senza `timeZone`.
- Un valore assente o non valido, o una valuta inesistente, dà una stringa vuota: se il campo può mancare, l'etichetta accanto va in un `@if`.
- In TypeScript: `localization.formatter.date()`, `.number()`, `.currency()`, `.relativeTime()`.

#### Caricare file da un form (upload)
Due pezzi separati, Engine + Dominio — vedi la regola d'oro in cima al file. `UploadFormComponent` (Engine, `core/engine/components/upload-form/`) è un componente UI puro: gestisce click/drag-and-drop, validazione (`accept`, `maxSize`, `multiple`) ed emette `File[]`, mai un upload. L'upload vero — verso `POST /blob/up` del controller dei caricamenti del progetto, che richiede login — sta al chiamante, tramite `this.api.uploadBlob`/`.uploadBlobs`: metodi Engine di `BaseApiService`, ereditati da `ApiService`, da non ridichiarare in `api.service.ts`. Il secondo argomento, facoltativo, è il DTO del controller (`UploadDetails` nel template), che viaggia in JSON nella parte `details` del form:
```html
<!-- gate sullo stesso pattern di login già in uso nella pagina (@if (auth.isLoggedIn())), non un avviso custom -->
@if (auth.isLoggedIn()) {
  <app-upload-form
    [multiple]="true"
    [accept]="['image/*']"
    [isLoading]="uploadLoading()"
    [externalError]="uploadError()"
    (filesConfirmed)="onFilesConfirmed($event)" />
}
```
```typescript
protected async onFilesConfirmed(files: File[]): Promise<void> {
  this.uploadLoading.set(true);
  try {
    const slugs = await this.api.uploadBlobs(files, { description: this.descrizione() || undefined });   // sequenziale, stesso ordine di `files`
    // slugs[i] ↔ files[i].name — tieni la corrispondenza esplicita se la mostri, non gli slug nudi
  } finally {
    this.uploadLoading.set(false);
  }
}
```
`labels` (input opzionale, `UploadFormLabels`) sovrascrive i testi campo per campo — non passato, ciascuno ricade sulla chiave i18n di default. Per servire/recuperare il file caricato, vedi la ricetta backend "Caricare/servire un file" più sotto (`getBlobUrl(slug)`/`getBlob(slug)` sul client).

#### Lista a pagine con contenuto e caricamento tuoi (`app-paged-list`)
Una lista che si pagina non si scrive a mano: pagina corrente, risposte arrivate in ritardo, errore, stato vuoto e ritorno in cima a dati arrivati e disegnati sono dell'Engine. A te restano due cose: **dove prendere i dati** (una funzione) e **come si disegna una pagina** (il tuo `@for`, dentro il tag).
```html
<app-paged-list [load]="carica" [pageSize]="24" [reloadOn]="testoCercato()">
  <ng-template [appPagedItems]="carica" let-items let-state="state">
    <p>{{ state.total }} risultati</p>
    <ul>@for (s of items; track s.id) { <li>{{ s.nome }}</li> }</ul>
  </ng-template>
  <ng-template appPagedEmpty><app-empty-state titleKey="nessunRisultatoStato" /></ng-template>   <!-- facoltativo; appPagedError (let-retry="retry") per l'errore -->
</app-paged-list>
```
```typescript
// la funzione la decidi tu, qui: riceve { page, pageSize, signal } e risponde { items, total }
// signal (AbortSignal) si interrompe quando la risposta non serve più: passalo a fetch/HttpClient per chiudere la richiesta
protected readonly carica = async ({ page, pageSize }: PageRequest): Promise<PageResult<Struttura>> => {
  const r = await this.api.cerca(this.testoCercato(), page, pageSize);
  return { items: r.risultati, total: r.totale };
};
```
- **`[reloadOn]`**: un valore qualunque (filtri, testo cercato). Quando cambia, si torna a pagina 1 e si ricarica; per un testo digitato passa quello *dopo* il debounce. Dopo una modifica che cambia l'elenco (un ripristino, una cancellazione) `viewChild(PagedListComponent)?.reload()`.
- **La paginazione**: di serie in fondo; `pagination="top"|"both"|"none"`. Con `none` la disegni tu: nel template arrivano `goTo(page)` e `state.pages`.
- **Non fa**: totale ignoto (API a cursore, «carica altri») e lista con stato nell'indirizzo (la pagina si legge e si scrive da fuori con `[(page)]`, l'indirizzo resta tuo). Per quelle restano i pezzi: `app-pagination` e, da `core/engine/utils/scroll.ts`, `scrollToAfterPaint(el)`. **Regola per ogni elenco che si ricarica**: lo scroll verso l'inizio si fa DOPO la risposta e DOPO il disegno (`nextPaint()`), mai subito dopo aver lanciato la richiesta: la pagina cambia altezza e si resta in fondo.
Dettagli e opzioni in [frontend/README.md](frontend/README.md) «Liste a pagine»; come è fatto dentro in [ENGINE.md](ENGINE.md).

#### Numeri scritti a mano in un campo di testo (prezzi, posti, coordinate)
Non scrivere un `parseFloat` e un `replace(',', '.')`: la gente scrive «1.200,50», «6 €», «circa 40», «44,5», «44.5 N», e un `parseFloat('1.200')` dà 1,2. `core/engine/utils/input-parsers.ts` legge tutto questo e dice `null` (vuoto) o `NaN` (non è un numero): dentro un validatore del form, e di nuovo al momento di inviare.
```typescript
import { parseLooseDecimal, parseLooseInteger, parseLooseCoordinate } from '../../core/engine/utils/input-parsers';
const euro = parseLooseDecimal('1.200,50');                    // 1200.5      («6 €» → 6, «€ 6,5» → 6.5)
const posti = parseLooseInteger('circa 40');                    // 40          («1.000» → 1000, «30-40» → NaN)
const lat = parseLooseCoordinate('44,5 N');                     // 44.5        («3.2 W» → -3.2)
parseLooseDecimal('1,200', { locale: 'en' });                   // 1200: solo l'ambiguità «1.200» / «1,200» dipende dalla lingua
```
L'intervallo («da 1 a 10000») e il messaggio d'errore restano tuoi, nel validatore.

#### «Mi piace», preferiti, segui: interruttori a icona
Un bottone che accende e spegne (un cuore, una stella, un segnalibro) non si scrive a mano: `app-like-action` (cuore) e `app-favorite-action` (stella) dell'Engine hanno stato, caricamento, nomi accessibili, area di tocco da 44 px e doppio click gestiti. Stesse opzioni, intercambiabili: cambiare la stella in cuore è un `icon`. **Di serie `app-like-action` si comporta come ha sempre fatto** (permanente: lo stato è `[liked]`, una volta acceso il click non fa più niente); il resto è opt-in, e lo scegli tu con `[toggle]="true"` (interruttore che si accende e si spegne da sé).
```html
<app-favorite-action [toggle]="true" [favorite]="salvato()" [action]="alterna" [label]="'Aggiungi: ' + nome" [activeLabel]="'Togli: ' + nome" />
<app-like-action [action]="registra" />                       <!-- «mi piace» permanente, con toast -->
<app-favorite-action [toggle]="true" [favorite]="salvato()" [action]="alterna" icon="fa-solid fa-heart" tone="danger" />   <!-- stesso preferito, col cuore -->
```
```typescript
protected readonly alterna = (prossimo: boolean) => this.servizio.imposta(this.id, prossimo);   // false = rifiuta e lo stato non cambia
```
Per un'azione a due stati diversa (segui, segnalibro) usa `app-toggle-icon` da solo (glifo, stato, evento `toggle`) o estendi `BaseToggleActionComponent`. Opzioni, tabella e come è fatto: [frontend/README.md](frontend/README.md) «Interruttori a icona», [ENGINE.md](ENGINE.md).

#### Campo di testo Markdown
Per un contenuto che poi passa da `| markdown` (descrizioni, pagine gestite da un'area riservata), `MarkdownEditorComponent` (Engine) è il campo di form: barra, colori e anteprima vengono dalla stessa pipeline che renderà il testo.
```html
<label class="form-label" for="descrizione">Descrizione</label>
<app-markdown-editor inputId="descrizione" [rows]="10" [(ngModel)]="descrizione" />
```
Funziona anche con `formControlName` e rispetta lo stato disabled. Senza `<label for>` esterna passa `ariaLabel`; `placeholder` e `rows` (default 8) sono facoltativi. `labels` (input opzionale, `MarkdownEditorLabels`: `boldPlaceholder`, `italicPlaceholder`, `linkPlaceholder`) sovrascrive i testi segnaposto campo per campo, come `labels` di `UploadFormComponent`; le etichette della barra sono chiavi `mdEditor*`, da sovrascrivere in `addon.<lang>.json`. Scorciatoie nella casella: Ctrl/Cmd+Z annulla, Ctrl/Cmd+Y o Ctrl/Cmd+Maiusc+Z ripete, Ctrl/Cmd+B grassetto, Ctrl/Cmd+I corsivo, Ctrl/Cmd+K link.

#### Persistere dati lato client (cookie, Web Storage, consenso)
Un registro (`CONSENT_MAP` in `core/services/consent-registry.ts`), un'API, gated dal consenso: registrare una voce basta per toggle nel banner, riga in policy (mezzo/provider/durata) e pulizia alla revoca. Lo stesso registro tiene i servizi di terzi che il browser contatta: una voce con `csp` (host per direttiva, solo `https://host` o `https://*.dominio`; in `connect-src` anche `wss://host` per un WebSocket, cioè una chat o un servizio realtime; `form-action` per un modulo che si invia a un altro sito, come il pagamento sulla pagina del gateway, una donazione o un accesso con SPID) porta l'host nella CSP del sito (al build; un host di `style-src` entra anche in `style-src-elem`), il fornitore nel banner e nella Privacy; `provider` e `providerCountry` (ISO, es. `'US'`) sono obbligatori con `csp`, e un paese fuori dallo SEE senza `transferSafeguard` (`'adeguatezza'` | `'clausole-standard'`) ferma il build. Una voce `Analytics` o `Profiling` di un fornitore terzo vuole anche `providerRetentionMonths`, per quanti mesi il fornitore conserva i dati che raccoglie (la Cookie Policy lo scrive accanto al suo nome), o il build si ferma: un numero preso dall'informativa del fornitore, mai una stima, o `'non-indicata'` con `providerUrl` verso la sua informativa quando il fornitore non pubblica un periodo. Una voce che non scrive niente sul dispositivo (un servizio contattato e basta) è `storage: 'none'`: fuori dalla Cookie Policy, fuori da `set`/`get` (lo vietano i tipi). La categoria resta obbligatoria e decide la base: `Technical` = legittimo interesse, le altre = consenso. Ricetta completa (shape della voce, campi opzionali, la variante `match: 'prefix'` per famiglie di chiavi di SDK di terza parte) in [frontend/README.md](frontend/README.md#aggiungere-voci-in-consent_map). Qui la forma di chiamata, quella che serve scrivendo codice:
```typescript
// nel componente/service — instrada sul mezzo (cookie o Web Storage) in base a come la voce è
// registrata, tipizzato su valueType
this.consent.set('mioSalvataggio', { x: 1 });   // gated dal consenso; in SSR è no-op (Web Storage browser-only)
const v = this.consent.get('mioSalvataggio');    // → tipo da valueType | null
```
Mai `localStorage`/`sessionStorage` diretti, né `document.cookie`, `indexedDB`, `caches` o `navigator.serviceWorker` (lo vietano le regole ESLint, eccetto `CookieConsentService` e i suoi moduli in `services/cookie/`): tutto passa dal gate, l'inventario in policy resta completo. Su una voce `match: 'prefix'` (famiglia di chiavi di un SDK terzo) il gating sta a te: carica l'SDK dopo il consenso della sua categoria, mai prima, altrimenti scrive le sue chiavi prima che tu riesca a pulirle. **Alla revoca** le voci si cancellano da sole, ma l'SDK già in pagina continua a girare e le riscrive: segui `consent.revoked()` (le categorie appena spente) e fermalo, o ricarica la pagina.
```typescript
effect(() => { if (this.consent.revoked()?.categories.includes(ConsentCategory.Analytics)) location.reload(); });
```
Uno strumento di statistica **senza consenso** (Linee guida cookie del Garante, §4) è `Technical` solo con tutte e tre le condizioni: IP mascherato, dati solo aggregati e usati dal titolare (o da un responsabile che non li usa per sé), nessun incrocio con altri dati. Ne manca una, o è Google Analytics: `Analytics`. Ricetta in [frontend/README.md](frontend/README.md) «Statistiche anonime senza consenso». Con voci Analytics o Profiling, `consent_log` (solo sul dispositivo) non basta a dimostrare il consenso: tieni un registro lato server.

#### Google Consent Mode v2 (obbligatorio se usi GA4/Google Ads su utenti UE/UK — non un extra opzionale)
È un requisito di Google per il traffico UE/UK: senza, un account perde remarketing e conversion modeling su quel traffico. Si usa in modalità **base**: `gtag.js` si carica solo dopo il consenso, mai prima (la modalità «avanzata», con lo script sempre caricato e i ping senza cookie, contatta Google prima della scelta). Ricetta completa (snippet interi) in [frontend/README.md](frontend/README.md) §"Google Consent Mode v2". Qui la mappa di proprietà, perché è quella che conta per non romperla al prossimo merge:

1. `consent-registry.ts` (**Dominio**) — censisci `_ga`/`_gid` ecc.: categoria `Analytics` (GA4) o `Profiling` (Ads/remarketing), sono due consensi distinti anche per Google. Le voci portano gli host di Google (`csp: { 'script-src': ['https://www.googletagmanager.com'], 'connect-src': ['https://*.google-analytics.com'] }`), `provider`, `providerCountry: 'US'` e `transferSafeguard: 'clausole-standard'`: il build li mette nella CSP, il banner e la Privacy nominano Google col paese e la garanzia. **Non toccare `security-headers.json`** (è Engine, hash controllato all'avvio), e niente host in `frontend/security-headers.override.json`: lì ferma il build.
2. Dopo aver cambiato le voci, un nuovo build e deploy: la CSP la compone il build. Dettaglio in [frontend/README.md](frontend/README.md) §"Estendere la CSP".
3. Un servizio di progetto (**Dominio**, es. `core/services/analytics.service.ts`) che fa tutto il resto: al primo consenso imposta `gtag('consent','default',{…:'denied'})`, crea lo `<script src="…/gtag/js">` e poi, in un `effect()` sui signal `analyticsAccepted()`/`profilingAccepted()` di `CookieConsentService`, chiama `gtag('consent','update', {...})`; su `revoked()` ricarica la pagina. **Niente stub inline in `src/index.html`**: in produzione la CSP ha un nonce per risposta, e il nonce arriva solo agli script che crea l'app, non a quelli scritti a mano nell'HTML, quindi lo stub sarebbe bloccato. Se i default devono precedere ogni altro script, vanno in un `.js` dello stesso sito caricato con `src`, come `theme-init.js`. Le chiavi sono quattro, mai una dimenticata:
```typescript
effect(() => {
  const analytics = this.consent.analyticsAccepted(), profiling = this.consent.profilingAccepted();
  if (!this.caricato && !analytics && !profiling) return;   // nessun consenso: Google non viene nemmeno contattato
  this.carica();                                            // default 'denied' + <script src> di gtag.js, una volta sola
  const g = (ok: boolean) => ok ? 'granted' : 'denied';
  gtag('consent', 'update', {
    analytics_storage: g(analytics),                                                    // ← Analytics
    ad_storage: g(profiling), ad_user_data: g(profiling), ad_personalization: g(profiling),   // ← Profiling
  });
});
```

#### AI Act, newsletter e vendita online — promemoria, non feature dell'Engine
Il template non porta nessuno dei tre (niente chatbot, niente generazione IA, niente newsletter, nessun carrello): diventano rilevanti solo se il progetto figlio li aggiunge, e in quel caso portano obblighi che l'Engine non può indovinare da sé.
- **Chatbot/contenuti IA** (AI Act, art. 50; obblighi dal 2 agosto 2026, date da ricontrollare perché il pacchetto «Digital Omnibus» in discussione potrebbe spostarle): chi interagisce con un sistema di IA va avvisato che lo sta facendo ("Stai parlando con un sistema di IA"); immagini, audio o video generati o manipolati che sembrano veri (deepfake) vanno sempre dichiarati; un testo generato si etichetta quando è pubblicato per informare il pubblico su questioni di interesse pubblico, salvo che passi da una revisione editoriale umana con un responsabile. Se il sistema lo costruisce il progetto (non solo lo usa), c'è anche la marcatura dei contenuti generati in un formato leggibile da macchina (art. 50, par. 2).
- **Newsletter/marketing**: l'iscrizione NON passa da `ConsentCategory`/`CookieConsentService` (quello gestisce storage/tracciamento lato browser) — serve una checkbox propria, non pre-spuntata, separata da un eventuale consenso alla profilazione degli iscritti. Il Garante raccomanda la conferma dell'iscrizione con un link nell'email (double opt-in), che documenta il consenso. Ai clienti si può scrivere senza consenso per prodotti o servizi analoghi a quelli acquistati, con l'email data nella vendita e la possibilità di opporsi a ogni messaggio (art. 130, comma 4, Codice privacy): verifica il caso con un legale.
- **Vendita di beni/servizi online** (Codice del Consumo, artt. 49 e seguenti — contratti a distanza): informazioni precontrattuali obbligatorie prima dell'ordine, e **diritto di recesso** di 14 giorni — va fornito anche il **modulo tipo di recesso** (Allegato I, Parte B), non solo descritto il diritto (art. 49, comma 1, lett. h): pattern già pronto nella ricetta "Pagine legali" sopra, voce `extra` con `PageType.WithdrawalPolicy` e `markdown` col testo del modulo. Dal 19 giugno 2026, per i contratti conclusi tramite il sito, serve anche una **funzione di recesso** (art. 11-bis della Direttiva 2011/83, introdotto dalla Direttiva 2023/2673): un pulsante ben visibile, con una dicitura come «recedi dal contratto qui», che porta a un modulo breve (chi recede e da quale contratto) e a una conferma, seguita da una ricevuta su supporto durevole (un'email). Verificane il dettaglio con un legale, compreso lo stato del recepimento italiano. Il link alla piattaforma ODR (Reg. UE 524/2013) **non è più richiesto** (abrogato dal Reg. UE 2024/3228, piattaforma dismessa dal 20/7/2025): se il tuo TOS ce l'ha da prima, va tolto.

#### Leggere `global-settings.json` tipizzato
Il tipo `GlobalSettings` è generato dallo schema (sorgente unica), non scritto a mano. Dopo aver toccato `global-settings.schema.json`, rigeneralo; un typo di chiave diventa errore a `tsc`.
```bash
npm run generate:types   # → src/app/core/engine/global-settings.types.ts (committato, DO NOT MODIFY)
```
```typescript
import type { GlobalSettings } from '...engine/global-settings.types';
const s = JSON.parse(raw) as GlobalSettings;
s.Localization?.SupportedLanguages   // tipizzato; `s.Localizaton` non compila
```

#### Personalizzare il font
Come i colori: tre ruoli prendono il posto dei font di Bootstrap, gli aggiuntivi ne seguono le regole con una chiave tua. Catalogo e logica in `core/engine/font-system.ts` (Engine, non si tocca), scelta nel gruppo `font` del design system attivo (Dominio), mai in un file a parte né in una regola scritta a mano su `body` o su tutti i titoli (né `font-family`, né il maiuscolo o la spaziatura che vanno col font: quelli sono `font.stile`):
```typescript
// components/shared/design-systems/mio.design-system.ts
import { extendDesignSystem } from '../../../core/engine/design-system-presets';
import { SystemFont } from '../../../core/engine/font-system';
import { muroDesignSystem } from './engine/muro.design-system';

export const mioDesignSystem = extendDesignSystem(muroDesignSystem, {
    font: {
        principale: SystemFont.Roboto,          // --bs-body-font-family: il corpo, e le og:image
        titoli: SystemFont.Merriweather,        // --bs-font-headings: h1-h6, .h1-.h6, .display-*
        mono: SystemFont.JetBrainsMono,         // --bs-font-monospace: code, pre, .font-monospace
        aggiuntivi: { firma: { key: 'firma', faces: ['Firma.woff2'] } },   // .font-firma e --bs-font-firma
        stile: {                                // come si presenta ogni font, dove Bootstrap lo mette: CSS libero, tipi di csstype
            titoli: { textTransform: 'uppercase', letterSpacing: '0.02em' },   // %heading di Bootstrap + .display-*
            firma: { fontStyle: 'italic' },     // .font-firma
        },
    },
});
```
```html
<p class="font-firma">…</p>   <span class="font-emoji">🎉</span>   <!-- .font-emoji c'è sempre: emoji a colori davanti al corpo -->
```
```scss
.riquadro:hover { font-family: var(--bs-font-firma); }   // nello SCSS di progetto, dove una classe non basta
```
- **`SystemFont` o font del progetto**: un `SystemFont` è un font che l'Engine sa installare (27 voci fra sans, serif, monospazio e calligrafici, elenco in [frontend/README.md](frontend/README.md)) e che entra nel container solo se il design system lo dichiara: il Dockerfile ricava i pacchetti dal sito, niente da aggiungere a mano. I preset del template usano solo quelli; un figlio può mettere in qualunque ruolo, `principale` compreso, un font suo nella cartella `fonts/` (punto sotto).
- **`principale` è obbligatorio**: un design system risolto senza ferma il build, nessun font di default nel codice. Mentre il file si scarica, il browser mostra la famiglia generica dello stack, cioè il font scelto da chi legge. **`mono` o `titoli` assente** = il font di Bootstrap (titoli assenti = il font del corpo). **Chiavi** degli aggiuntivi in camelCase come la palette (`firmaAutore` → `.font-firma-autore`); `sansSerif`, `monospace`, `headings`, `emoji` sono riservate; `principale`, `titoli`, `mono` ammesse con un avviso (in `font.stile` e `bottoni.font` quei nomi restano il ruolo). Estendendo un preset, gli aggiuntivi si fondono chiave per chiave.
- **Un font del progetto** è un `CustomFontDef` scritto lì dove si usa, mai una `string` che rimanda altrove (una stringa è una voce vera di `SystemFont`). `faces: ['MioFont.woff2']` è la regular; per altre facce `{ file, weight: 400 | 700, style: 'normal' | 'italic' }`, un file per peso e stile. `family` è facoltativa (vale la `key`). `generic` (`'serif'`, `'cursive'`, `'monospace'`, `'sans-serif'`) è la famiglia che si vede mentre il file si scarica: senza, quella del ruolo (`sans-serif`, `monospace` in `mono`), quindi un font con le grazie la dichiara. La stessa `key` in due campi è lo stesso font: definizioni diverse fermano il build. Il file va in `fonts/` accanto a `global-settings.json`; `faces[].file` è un nome nudo `.ttf`/`.otf`/`.woff`/`.woff2`.
- **`font.stile` invece di una regola sui titoli**: chiavi `principale` (`body`), `mono` (`code`, `kbd`, `samp`, `pre`, `.font-monospace`), `titoli` (il `%heading` di Bootstrap e i `.display-*`: un elemento che Bootstrap aggiunge lo segue da solo) o la chiave di un aggiuntivo (`.font-<chiave>`). Proprietà come lo `style` di un componente (`textTransform`, lunghezze con l'unità, numeri solo dove CSS li ammette), niente `fontFamily`/`font`/`all`, niente `;`, `!`, `url(`. È lo stile di base: media query, `:hover` e un livello solo (solo `h1`) restano nello SCSS di progetto. All'og:image arrivano `textTransform` e `letterSpacing` di `titoli`, sul titolo dell'anteprima (un sito coi titoli in maiuscolo li ha in maiuscolo anche lì, senza `og.testo`); il resto no. Un colore qui non ha controllo di contrasto.
- **Licenza**: `fonts/*` è in `.gitignore`. Un font comprato di norma si usa ma non si ridistribuisce, e un repo lo ridistribuisce: resta fuori da git e si copia sul server come il `.local`. Un font libero (OFL, Apache) si versiona file per file con un'eccezione nel `.gitignore` del progetto, `!/fonts/MioFont.woff2`. Nel dubbio, fuori.
- **Si serve solo ciò che il gruppo `font` dichiara**: `@font-face`, `/cdn-cgi/font` e og:image non conoscono altri font. Anche il `font` restituito da `og.testo` (un font dell'immagine OG diverso da quello dei titoli del sito) dev'essere uno di quelli: se serve solo lì, lo dichiari fra gli aggiuntivi.
- **Enum o `fonts/`, stesso trattamento**: al browser ogni faccia arriva in WOFF2, tagliata in due sottoinsiemi con il loro `unicode-range` (`latin`, e `altro` che il browser scarica solo se la pagina ne usa un carattere), come Google Fonts; l'og:image disegna il file intero. Cambia solo quando: un `SystemFont` lo prepara il build dell'immagine, un font del progetto il server all'avvio (in sottofondo, con una copia nella cache). Del taglio restano le funzioni tipografiche che il browser usa da sé, quelle delle proprietà CSS standard (`font-variant-numeric`, `-caps`, `-position`) e quelle chieste da `font.stile` (`fontFeatureSettings: '"ss01" 1'`); un insieme stilistico (`ss01`, `salt`) con `font-feature-settings` scritto solo nello SCSS del progetto no.
- Ogni formato del progetto (`.ttf`/`.otf`/`.woff`/`.woff2`) vale per sito e og:image; nel container una faccia assente o rotta ferma l'avvio, e un file sostituito in `fonts/` vuole un riavvio. Un file che non è la faccia dichiarata (un grassetto scritto come regular, un corsivo come dritto) è lo stesso errore: lo legge il server dal file. In sviluppo i `SystemFont` arrivano da soli (`generate:statics` scarica gli stessi pacchetti Alpine del container).

Dettagli in [frontend/README.md](frontend/README.md), capitolo «Design system e tema» (Font, og:image), e in [DOCKER_README.md](DOCKER_README.md) §"Font custom".

#### Scegliere o personalizzare un design system (tema, colori, chrome)
Per scrivere un design system basta sapere QUALI valori impostare, non COME lavora il motore colore (OKLCH, contrasto WCAG). Tutto l'aspetto (il colore del brand, `colori.brand`, che senza vale il blu di Bootstrap; tono chiaro/scuro, contenuto incorniciato in un pannello o a filo sfondo, sfondo di navbar e footer, quali pagine mostrano navbar/footer/breadcrumb, colori aggiuntivi) lo decide un **design system**, che scegli o scrivi in codice, mai nel JSON. Senza design system vale `aria`: tono dall'OS, pannello chiaro, SourceSans. Un design system sceglie sempre `font.principale` (anche per le og:image): senza, il build si ferma.

**Il modo più rapido**: un preset pronto del template, importato da `components/shared/design-systems/engine/` (cartella Engine: la estendi o la copi, non la modifichi). Otto preset: `aria` (i default), `carta` (i default di `aria` col Merriweather, codice nel monospazio di Bootstrap), `giorno`, `notte`, `lanterna`, `ombra`, `lavagna`, `muro` (sito a superficie unica, tinta del brand); la tabella completa è in [frontend/README.md](frontend/README.md), capitolo «Design system e tema».
```typescript
// site.ts
import { muroDesignSystem } from './components/shared/design-systems/engine/muro.design-system';
buildSite({ shell: { designSystem: muroDesignSystem } });
```

**Per personalizzarne uno** (es. la palette di un cliente): `extendDesignSystem` su un preset, con una patch raggruppata per area (`tono`, `colori`, `navbar`, `font`…) che tocca i campi che ti servono: dentro un gruppo si fonde campo per campo, il resto resta quello del preset scelto, e un campo `undefined` vale "non specificato". Nessuna classe o `override` da scrivere, nessun registro per nome: è la stessa forma con cui sono scritti i preset pronti. La patch accetta anche una funzione `(risolto) => patch`; in entrambe le forme un nome di campo sbagliato o un valore fuori elenco è un errore di `tsc`.
```typescript
// components/shared/design-systems/clienteX.design-system.ts
import { extendDesignSystem, type DesignSystemFactory } from '../../../core/engine/design-system-presets';
import { muroDesignSystem } from './engine/muro.design-system';

export const clienteX: DesignSystemFactory = extendDesignSystem(muroDesignSystem, {
    colori: { palette: { bordeaux: '#5c1a2b' } },
});
```
```typescript
// site.ts
import { clienteX } from './components/shared/design-systems/clienteX.design-system';
buildSite({ shell: { designSystem: clienteX } });
```
Esempio reale, stesso pattern: `components/shared/design-systems/example.design-system.ts`.

Due regole da tenere a mente:
- **Nomi in `colori.palette`**: camelCase ASCII (`^[a-z][a-zA-Z0-9]*$`, es. `oroChiaro`); le classi escono in kebab-case (`.btn-oro-chiaro`). Rifiutati `light` e `dark`; un nome uguale a una classe che esiste già (`sm` → `.btn-sm`, `touch` → `.btn-touch`) la colora, senza avviso; `primary`, `secondary`, `info`, `success`, `warning` e `danger` sostituiscono quelli di serie (anche nei colori della validazione dei moduli). `primary` è un hex solo, uguale nei due toni, o `{ chiaro: '#…', scuro: '#…' }` quando il brand vuole un colore diverso per tono (un giallo chiaro: scuro sul pannello bianco, pieno sul fondo nero).
- **Ruoli di pagina**: sugli interruttori del sito (navbar, footer, pannello, breadcrumb, smoke, fade) un ruolo (`ruoloPagina.<ruolo>`) spegne e basta. Ciò che il design system risolto non accende (breadcrumb assente, smoke spento, `movimento: 'fermo'`, `elevazione.pannello: 'superficie'`) nessuna pagina lo riaccende; `fitViewport` lo decide il ruolo. Icona e nome del marchio, navbar fissa e larghezza invece sono default: il ruolo li cambia nei due versi. Un ruolo si scrive con gli stessi gruppi del design system: `{ navbar: { show: false, marchio: { nome: false } }, breadcrumb: { show: false }, impaginazione: { larghezza: 'colonna' }, pannello: false, smoke: false, fade: false, apertura: false, og: { tipo: 'scheda' } }` (`og` è l'og:image delle sue pagine; `smoke` è anche una funzione che accende e cambia l'atmosfera del ruolo, `(s) => s.densita('fitta')`).

Nessuno spec da scrivere: `validateDesignSystemPreset` gira a ogni resolve del design system attivo (in `buildSite` e in `generate:statics`) e rifiuta, con un messaggio in italiano, valori fuori elenco, campi sconosciuti, nomi di palette e font non validi. Il contrasto WCAG di una palette specifica non si testa qui: è contenuto che cambi a piacere, incluso quello degli 8 preset pronti. Il tema si compila in build: dopo un cambio al design system, riavvia il dev server.

Il motore colore garantisce la leggibilità (≥4.5:1 su ogni superficie) spostando la luminosità dei primi piani; quando la tinta del brand non basta ripiega su nero o bianco, e `generate:statics` lo riassume in una riga di avviso ("N ripieghi di contrasto"). Un colore "duro" (`colori.palette`, `colori.testo`) non si corregge: sotto soglia il build lo nomina, una riga per avviso, e non è un ripiego. C'è un caso in cui rinuncia del tutto: `colori.tinta: 'piena'` (superfici che prendono tutta la lucentezza del brand, o di `colori.sfondo`), e in qualche caso già `'tenue'`, con un brand a luminanza media, dove le cinque superfici di un tono che il sito mostra collassano su un colore solo e testo, link e bottone primario finirebbero tutti bianchi o tutti neri. Lì il build si ferma con un errore che nomina brand e superfici (`paletteDegenerata` in `core/engine/scripts/build/theme-scss.ts`): non è un difetto del preset, è una combinazione senza soluzione. Si risolve con un brand più chiaro o più scuro, un altro `colori.sfondo`, o `colori.tinta: 'neutra'`, anche per un tono solo: `tinta: { chiaro: 'neutra', scuro: 'tenue' }` tiene la tinta dove il brand la regge. Un tono che il sito non mostra (l'opposto di un `tono.sito` fisso, salvo un foglio di quel tono) non conta.

Un'atmosfera di particelle dietro il contenuto è `smoke` nel design system, una funzione sul builder come il footer di `nav.ts`: `smoke: (s, ctx) => s.atmosfera('nebbia').colore(ctx.campioni.sabbia)`, ogni parte un nome della scala o un numero (`particelle`, `densita`, `velocita`, `presenza`, `colore`), il colore di serie è il brand risolto per tono, la velocità di serie la dà `movimento`; mai un `<canvas>` di sfondo scritto a mano. Dove si vede lo decide il ruolo (`ruoloPagina.<ruolo>.smoke: false`, o una funzione che cambia l'atmosfera di quel ruolo), non il pannello.

Bottoni a pillola, in maiuscolo o nel font dei titoli: gruppo `bottoni` (`forma`, `font`, `stile`), mai un `.btn { border-radius; text-transform }` negli stili di progetto. Link senza sottolineatura: `link.sottolineatura: 'passaggio'`, mai un `a { text-decoration: none }` a mano (il motore cerca un colore a 3:1 dal testo, e dove non c'è lascia la sottolineatura). Il selettore chiaro/scuro per chi legge è `tono.sito: 'scelta'` (`tono.sito` è uno: `'auto'`, `'light'`, `'dark'` o `'scelta'`): la voce `tonoScelto` entra nella Cookie Policy da sola, solo se il selettore c'è. Un'apertura (immagine e titolo fra navbar e contenuto) è `shell.apertura` in `site.ts`: un componente di progetto che estende `BaseAperturaComponent` (sa `pagina()`, `ruolo()`, `contenuto()`), di solito con `app-apertura-immagine` dentro; un ruolo la spegne con `apertura: false` (spenta di serie su legali, errori e `naked`, mai con `fitViewport`), mai un hero ripetuto in ogni pagina. Navbar trasparente sopra l'apertura: `ruoloPagina.<ruolo>.navbar.sopra: true`, e la classe `sotto-navbar` sull'elemento che sale sotto la barra (già in `app-apertura-immagine`; il suo contenuto e il resto della pagina restano sotto di lei, mai un `margin-top` negativo a mano).

Un testo in una tinta precisa (es. sabbia su bordeaux, non il quasi bianco calcolato) è `colori.testo`, non un override dei token di testo negli stili di progetto: è un colore "duro" come quelli di palette, e `generate:statics` avvisa se scende sotto 4.5:1 su una superficie. Caratteri più grandi in tutto il sito (un font con l'occhio piccolo) sono `font.scala`, non un `font-size` su `html` scritto a mano. Icone social nei colori del tema invece che in quelli delle reti: `colori.social: 'tema'`; un logo del progetto per una rete (un Instagram disegnato dal grafico): `social: { icone: { instagram: 'assets/social/instagram.svg' } }`, una sagoma che si colora come il glifo. Il nome del sito in navbar in un font a parte (un logotipo): `navbar: { marchio: { font: 'firma' } }`, la chiave di un font di `font.aggiuntivi`. Bottoni, campi e pannelli a spigolo vivo (o più tondi): `elevazione.angoli`, non un `border-radius` negli stili di progetto. I colori del brand si dichiarano una volta in `colori.campioni` con `campionario()` e si usano per riferimento (`testo: c.sabbia`), controllati da `tsc`; con un campionario la validazione rifiuta ogni colore del design system che non ne faccia parte, quindi una variante (un ocra scurito) è un campione a sé, non un hex in palette; `colori.palette` solo per i colori che servono come classi Bootstrap, perché ognuno ne genera una famiglia.

Dettagli, ogni campo disponibile, e la distinzione fra la tinta di sfondo e testo con contrasto sempre garantito (`colori.sfondo`) e i colori "duri" di `colori.palette` e `colori.testo` (l'hex scelto anche se non si stacca dal fondo; come testo i colori di palette usano una variante leggibile) in [frontend/README.md](frontend/README.md), capitolo «Design system e tema».

#### Aggiungere contenuto al footer oltre i link (P.IVA, sede legale, testo libero, social)
In cima al **footer** (`nav.ts`) ci sono solo gruppi: ogni `addGroup` è un mattoncino della griglia col suo titolo. Dentro, oltre ad `addPage`/`addLink`/`addGroup` (condivisi con l'header), hai anche `addField`/`addText`/`addSocialLink`/`addCustom` — pensati per contenuto che non è un link a una pagina.
```typescript
// nav.ts
import { FooterField } from './core/engine/footer-content';

footer: (f, ctx) => {
    f.addGroup('footerAzienda', g => {
        g.addField(FooterField.PartitaIva);      // da Identity, auto-nascosto se non valorizzato
        g.addText('footerNote', 'Iscritta al REA di Milano'); // testo libero, mai tradotto
        g.addSocialLink(ctx.identity?.social?.[0]?.url ?? '', 'LinkedIn'); // esplicito, mai dedotto in blocco
    });
},
```
Un `footer` in `nav.ts` sostituisce quello di serie: per tenerlo e aggiungere una colonna, `footer: (f, ctx) => { defaultFooterResolver(f, ctx); f.addGroup(…); }` (`defaultFooterResolver` da `core/engine/shell-nav`). Il footer di serie mostra la partita IVA, che chi ce l'ha deve indicare nella home page del sito (art. 35 DPR 633/1972): un footer tuo che non parte da quello di serie la rimette con `addField(FooterField.PartitaIva)` (o `PartitaIvaCodiceFiscale`). Quante colonne lo decide la griglia dell'Engine (tante quante ne entrano); per tre colonne, `extendDesignSystem(preset, { footer: { colonne: 3 } })`, e un gruppo largo due `{ larghezza: 2 }` sul suo `addGroup` (il marchio ne vale 2 di serie, `footer.marchio: false` lo toglie); sul telefono torna la griglia libera. Le voci di un gruppo in colonne interne: `{ colonne: 5 }` (cinque link affiancati, di serie largo 5). Mai CSS sulla griglia né `col-*` in `itemClass`. Una colonna intera (titolo compreso) prende una classe con `itemClass` sul suo `addGroup`, es. `f.addGroup('footerContatti', g => …, { itemClass: 'text-end' })` per allinearla a destra: niente CSS sulla struttura del footer. La fascia in fondo (Mappa del sito e pagine legali) è un resolver a parte accanto a `footer`: `legalStrip: (s, ctx) => { defaultLegalStripResolver(s, ctx); s.addPage(…); }` per aggiungere, `legalStrip: () => {}` per spegnerla (chi le mette in un gruppo parte da `ctx.legalPages`). Fino a quattro gruppi annidati, il mattoncino compreso: un quinto non compila. Titoli (`h2`/`h3`) e landmark (`<nav>` solo per le colonne di soli link) sono dell'Engine: niente CSS né selettori sulla struttura. Icone social in fila o in elenco, la colonna del marchio con la descrizione e lo stile dei titoli delle colonne (di serie un'etichetta maiuscola, `null` = come gli altri titoli) sono `footer.social`, `footer.marchio` e `footer.titoli` nel design system. Ogni voce (header e footer) accetta anche `{ itemClass: 'mia-classe' }` per uno stile puntuale. Su social e contatti la classe va sul link, non sul contenitore. Dettaglio completo in [frontend/README.md](frontend/README.md) §"Navigazione Multilivello" → "Footer: mattoncini e contenuti oltre i link".

#### Feature flag / varianti di progetto via `Custom`
La sezione `Custom` di `global-settings.json` (committabile, `additionalProperties: true`, nessuno schema fisso: ci metti quello che vuoi) è il punto giusto per un flag o una variante letta da entrambi i lati senza inventare un meccanismo nuovo — utile per accendere/spegnere una sezione, testare due varianti (CRO/A-B) o passare un ID (analytics, SDK esterno). **Non è remote-config**: cambiare un valore è una modifica al file + un nuovo deploy, non un toggle a runtime. Le funzioni dell'Engine (login, mail, segnalazione errori, form) non passano da `Custom`: si accendono in `Features`.
```json
// global-settings.json — committabile, niente segreti (finisce nel bundle client)
"Custom": { "heroVariant": "B", "showPromoBanner": true, "Analytics": { "TrackingId": "G-XXXXXXX" } }
```
```typescript
// Frontend — inject(APP_CUSTOM) (root README «Configurazione e segreti», frontend/README.md)
readonly custom = inject(APP_CUSTOM);
readonly heroVariant = this.custom['heroVariant'] ?? 'A';
readonly trackingId = (this.custom['Analytics'] as { TrackingId?: string } | undefined)?.TrackingId;   // un valore annidato è unknown: serve il cast
```
> ⚠️ `APP_CUSTOM` si popola su una rotta renderizzata dal server (TransferState dall'SSR), e su nessun'altra: su `renderMode: 'client'` (incluse le pagine `requiresAuth`) torna `{}` al caricamento diretto/refresh. Se la pagina che legge il flag deve restare client-side, passa il valore da un endpoint invece che da `APP_CUSTOM` (vedi sotto).
```csharp
// Backend — IConfiguration iniettata nel costruttore (controller/service), mai nell'Engine
public MioService(IConfiguration config) => _config = config;
if (_config.GetValue<bool>("Custom:showPromoBanner")) { /* ... */ }
```
Per un flag/variante che un CRO/SEM specialist deve poter cambiare senza toccare codice TypeScript/C#, il file è comunque lo stesso `global-settings.json`: la ricetta rimane "modifica il JSON, fai il deploy", nessuna dashboard — coerente con l'assenza di un sistema di A/B testing nel template.

#### SEO: escludere una pagina dall'indice
```typescript
// pages/*.pages.ts — pagina pubblica e SSR ma fuori da sitemap e indice (X-Robots-Tag: noindex).
// A differenza di requiresAuth NON forza il client-render. Default: noindex false.
{ path: 'grazie', pageType: PageType.Grazie, title: 'grazie',
  component: () => import('./grazie/grazie.component').then(m => m.GrazieComponent),
  otherSEO: { noindex: true },
  inSiteMap: false }   // facoltativo: una pagina fuori indice resta comunque nella Mappa del sito (è un posto dove andare); `false` per un «grazie» e simili
```
Una pagina che legge il contenuto da un query param e senza risponde 404 (un checkout con l'ordine nell'URL) fa fallire gli audit live, che la aprono nuda: le si dà un esempio con cui aprirla, `liveAudit: { query: { vdc: encodeCheckout(ordineEsempio) } }`, o `liveAudit: false` per toglierla.

#### Gestire la UX di aggiornamento versione (PWA / Polling)
Di default, quando il `VersionCheckService` (che unisce SwUpdate e il polling periodico) rileva un aggiornamento, mostra un dialog di conferma bloccante (lo stesso `NotificationService.confirm()` tematizzato di ogni altro dialog, non un `window.confirm` del browser): "Aggiorna" ricarica, "Annulla" rimanda.
Se un progetto figlio ha form lunghi o stato che non deve andare perso all'improvviso, puoi intercettare questo evento e mostrare un avviso non invasivo, rinviando l'aggiornamento a un momento più opportuno.
```typescript
// core/services/aggiornamento.ts (Dominio): un signal che un tuo componente legge per mostrare «Aggiorna ora»
export const aggiornamentoPronto = signal<(() => void) | null>(null);

// site.ts — la callback non gira in un injection context: niente inject() qui, si salva `applica` e basta
export const ContestoSito = buildSite({
    aggiornamento: { quandoDisponibile: (applica) => aggiornamentoPronto.set(applica) },   // applica() attiva il nuovo SW e ricarica
});
```
Una callback che lancia (anche in modo asincrono) ricade sul dialog di serie.

#### Comporre l'identità da una fonte diversa dal file
Il caso base si riempie in `data/identity.json` (campi nello schema engine `Engine/Models/Identity/identity.schema.json`). Nome e recapiti del titolare stanno di norma nel file, e le pagine legali composte dall'Engine li mostrano. Non sono un controllo di build: sono dato letto a runtime da `GET /identity`, quindi si possono anche togliere dal file e comporre qui sotto. Due cose però l'identità composta le deve avere: il nome del titolare (`ragioneSociale`, o `titolareDelTrattamento.nome` quando è un altro) e una sua mail, `contatti.email` o `contatti.pec` (un indirizzo nudo, `nome@dominio.tld`, senza nome visualizzato). Le pagine legali rimandano «ai recapiti in fondo alla pagina» e la Privacy deve dire chi è il titolare e come contattarlo (art. 13 GDPR): senza una delle due, `GET /identity` risponde 503 (`type: urn:br1:identity-contact-missing`); il server SSR all'avvio aspetta la prima risposta (al più 5 secondi) e non parte (il dev server scrive solo l'errore), e se spariscono dopo l'avvio le pagine legali rispondono 503. Il controllo sta lì, dopo `ComposeIdentityAsync`, e non nel deploy, che non sa da dove arriva l'identità. Per prendere un pezzo da un DB/API si fa l'override del metodo dedicato, nient'altro: stesso tipo in ingresso e in uscita, arricchisci e ritorna. Dichiari col framework (`DayOfWeek`, `TimeOnly`, codici ISO), non stringhe magiche né nozioni di schema.org: l'Engine deriva resa e JSON-LD.

`OpeningHours` (a differenza degli altri campi di `SiteIdentity`) **non è nello schema di `identity.json`**: cambia per motivi operativi (stagione, festività) più spesso di quanto sia ragionevole legarlo a un deploy, e va sempre valorizzato qui via codice, mai a mano nel file.
```csharp
// backend/Store/AppIdentityStore.cs (di proprietà del progetto)
protected override async Task<SiteIdentity?> ComposeIdentityAsync(
    SiteIdentity? identity, string language, CancellationToken ct)
{
    identity ??= new SiteIdentity();                    // null se non c'è il file
    identity.OpeningHours =                             // lista di intervalli tipizzati
    [
        new() { Day = DayOfWeek.Tuesday,   Opens = new(9, 0), Closes = new(18, 0) },
        new() { Day = DayOfWeek.Wednesday, Opens = new(9, 0), Closes = new(13, 0) },  // pausa pranzo
        new() { Day = DayOfWeek.Wednesday, Opens = new(15, 0), Closes = new(18, 0) },
    ];
    return identity;                                     // stesso oggetto, arricchito
}
```
Stessa filosofia per gli altri "codici": `Currency` ISO 4217, `SedeLegale.Nazione` ISO 3166, lingue in `Localization`. Dichiari il codice, il framework (`CultureInfo`/`Intl`) dà nome e formato. Per una proprietà schema.org che il modello non tipizza, valorizza `identity.Extra`: fuso per ultimo nel nodo entità brand, sovrascrive i default (anche il `@type`, es. → `LocalBusiness` con `geo`/`openingHoursSpecification`); l'Engine tiene per sé `@context` e `@id`.

#### Sito di un'attività fisica (LocalBusiness)
Dichiara `businessType` (sottotipo schema.org) in `data/identity.json`: l'entità brand diventa quel `@type` con indirizzo e `openingHoursSpecification` portati sul nodo. Gli orari restano quelli di `ComposeIdentityAsync` (ricetta sopra), mai nel file: lo schema di `identity.json` non li ammette; l'indirizzo è la `sedeOperativa` (fallback `sedeLegale`) ed esce con `configSEO.jsonld.indirizzo: true` in `site.ts` (Google lo richiede per il risultato `LocalBusiness`, e resta spento per chi non vuole pubblicarlo); la geo (opzionale per Google, basta l'indirizzo) va in `extra`. `businessType` è una stringa libera (qualsiasi sottotipo `LocalBusiness` valido), non un enum: la metti diretta, non serve `extra`, che resta per le proprietà in più (geo, priceRange…). Non è un enum perché i sottotipi sono 150+ ed evolvono, e comunque `extra` cambia anche `@type`: validità schema.org a carico tuo.
```json
{
  "businessType": "Restaurant",
  "sedeOperativa": { "via": "Via Roma", "civico": "1", "cap": "00100", "citta": "Roma", "nazione": "IT" },
  "extra": { "servesCuisine": "Italian", "priceRange": "€€" }
}
```

#### SEO: l'anteprima social (og:image) di una pagina, con o senza scritte
L'aspetto dell'og:image lo ricava l'Engine dal design system (fondo, pannello, navbar, titoli, accento, font): non si scrive un colore apposta. Si sceglie solo l'impaginazione e poco altro, nel gruppo `og`:
```typescript
og: { tipo: 'copertina',                  // il default: lo stile, uguale con e senza foto ('editoriale', 'scheda')
      fondo: 'tema',                       // 'brand' = il brand pieno, senza riquadro né fascia
      marchio: { icona: true, nome: false } }   // di serie quello della navbar
```
Un ruolo di design cambia l'og:image delle sue pagine: pannello e navbar spenti dal ruolo spariscono anche lì, e `ruoloPagina.<ruolo>.og` (stessi campi, senza `testo`) si fonde sopra il gruppo del sito:
```typescript
ruoloPagina: { legal: { og: { tipo: 'scheda', fondo: 'brand' } } }   // le pagine legali (di serie `editoriale`): scheda sul brand pieno
```
Il look di prima (brand pieno, tutto `scheda`) è `og: { tipo: 'scheda', fondo: 'brand' }`. Una home con uno stile diverso dalle altre pagine è una home con un ruolo suo. Tabella delle regole in [frontend/README.md](frontend/README.md) «og:image generata».

Solo il titolo, senza descrizione: `og.descrizione: false`, nel design system o in `ruoloPagina.<ruolo>.og`. Foto con o senza titolo e favicon è `og.soloFoto` del design system (default `false`), che un ruolo cambia con `ruoloPagina.<ruolo>.og.soloFoto`; una pagina ne fa un'eccezione dentro `ogImage`, insieme a `id`/`blobGuid`, in entrambe le direzioni (un'immagine col testo già scritto):
```typescript
otherSEO: { ogImage: { id: 'img4k', soloSfondo: true } }   // false = scritte anche se il sito o il ruolo è soloFoto; omesso = vale `og.soloFoto`
```
Tutto il resto di `ogImage` (`id`, `blobGuid`, `false`) è in [frontend/README.md](frontend/README.md) «`OgImageRef`».

**Un'immagine diversa per lingua.** `otherSEO.ogImage` è uno solo per tutte le lingue della pagina. Senza immagine l'Engine genera la card dal titolo già tradotto, e non c'è niente da fare per lingua. Con un'immagine che porta il testo scritto, l'immagine si sceglie nel `contentLoader`, che riceve `ctx.lang`; `soloSfondo: true` toglie titolo e favicon dell'Engine:
```typescript
// pages/*.pages.ts — gli id sono righe di assets/mapping.json ("og-it": "og-it.jpg", "og-en": "og-en.jpg")
{ pageType: AppPages.Guida, path: 'guida', title: 'guida', component: () => import('./guida/guida.component').then(m => m.GuidaComponent),
  contentLoader: async ({ lang }) => {
    let id: string;
    switch (lang) {
      case 'en': id = 'og-en'; break;
      case 'fr': id = 'og-fr'; break;
      default:   id = 'og-it';
    }
    return { content: null, info: { ogImage: { id, soloSfondo: true } } };
  } }
```

**Un'immagine dal backend.** Un'immagine caricata nel backend si indica con `blobGuid` al posto di `id`: il server la recupera da `blob/{guid}` con la chiave API del sito. Quale guid vale per la lingua lo dice il backend:
```typescript
contentLoader: withApi(async ({ lang }, api) => {
  const guida = await api.getGuida(lang);
  return { content: guida, info: { ogImage: guida.immagineOg ? { blobGuid: guida.immagineOg, soloSfondo: true } : undefined } };
})
```
Senza `immagineOg` (`undefined`) vale l'og:image della pagina, o la card dal titolo se la pagina non ne ha; `ogImage: false` non dichiara nessuna og:image. Un `blobGuid` che il backend non ha dà un'og:image che risponde 404: va restituito solo se esiste. Costo e limiti di risoluzione in [frontend/README.md](frontend/README.md) «`OgImageRef`».

#### SEO: `ogType` su più pagine
`otherSEO.ogType` si dichiara sulla pagina (default `'website'`). Una rotta con parametro (`articoli/:slug`) è una sola dichiarazione e vale per ogni articolo. Per più pagine statiche con lo stesso tipo, un oggetto condiviso nel file di area; per un tipo che dipende dal contenuto, `info.ogType` del `contentLoader`:
```typescript
// pages/*.pages.ts
const articolo = { ogType: 'article' } as const;
{ path: 'guida-a', pageType: AppPages.GuidaA, title: 'guidaA', otherSEO: articolo, component: () => import('./guida-a/guida-a.component').then(m => m.GuidaAComponent) },
{ path: 'guida-b', pageType: AppPages.GuidaB, title: 'guidaB', otherSEO: { ...articolo, noindex: true }, component: () => import('./guida-b/guida-b.component').then(m => m.GuidaBComponent) },
```

#### SEO: dati strutturati (JSON-LD) con campi parlanti
Dichiari `kind` + campi, l'Engine traduce in schema.org (`structured-data.ts`). `kind`: `article` | `faq` | `product` | `event` | `profile` | `raw`.
```typescript
// site.ts — STATICI (es. FAQ con domande fisse)
otherSEO: { structuredData: { kind: 'faq', questions: [{ question: 'Come?', answer: 'Così.' }] } }
```
```typescript
// app.pages.ts — DINAMICI dal contenuto (hanno la precedenza sullo statico). Va nel
// `contentLoader` della pagina (stesso posto di `dynamicParams`), non nel resolver generico
// dell'Engine. `info` si fonde sopra il PageInfo statico di site.ts: usalo anche per il
// titolo/descrizione e basta, senza structuredData, se ti serve quello (es. il titolo nel tab del browser).
{
  pageType: PageType.Articolo, /* path: 'articoli/:slug', title, component… */
  contentLoader: async (ctx) => {
    const art = await inject(ApiService).getArticolo(ctx.params['slug']);
    return {
      content: art,
      info: art ? { title: art.titolo, description: art.sommario, updatedOn: art.modificatoIl } : undefined,   // updatedOn: og:updated_time + dateModified (Date o ISO); assente = data di build
      structuredData: art && { kind: 'article', headline: art.titolo, author: art.autore, publishedOn: art.data },
    };
  },
}
// casi non coperti: { kind: 'raw', jsonLd: { '@type': 'Recipe', name: '…' } }
// I campi di `info` hanno un tipo (`noindex` booleano, `ogType` stringa…): un valore sbagliato, es. `noindex: 'false'` da un JSON, è ignorato e segnalato nel log.
// Assente, `undefined` o `null` = «nessun valore»: vale quello della pagina. Per dire «no»: `ogImage: false`, `noindex: false`.
// Query param dell'URL corrente (es. ?g=...): ctx.query['g'] (il primo valore per chiave, come al momento
// della risoluzione; un cambio della sola query sulla stessa pagina non rilancia il loader).
```

#### SEO: canonical con la pagina, lingue di un contenuto, tag in più nell'`<head>`
Tre campi di `info` nel `contentLoader`, accanto a titolo e descrizione. Di serie il canonical toglie ogni parametro di query, gli `hreflang` nominano tutte le lingue del sito e l'`<head>` ha solo i tag dell'Engine.
```typescript
contentLoader: withApi(async ({ lang, query }, api) => {
  const pagina = Number(query['pagina'] ?? 1);
  const elenco = await api.getArticoli(lang, pagina);   // una pagina che non esiste: 404 dal backend, mai un elenco vuoto con 200
  return { content: elenco, info: {
    canonicalQuery: pagina > 1 ? ['pagina'] : [],   // `?pagina=2` resta nel canonical e in og:url; `?pagina=1` è la pagina base
    languages: elenco.lingueDisponibili, // ['it'] per un contenuto non tradotto: nessun hreflang verso una traduzione che non c'è
    head: [
      { link: { rel: 'alternate', type: 'application/rss+xml', href: '/api/feed.xml', title: 'Feed' } },
      { meta: { property: 'og:audio', content: elenco.audio } },
    ],
  } };
})
```
`canonicalQuery` va solo ai parametri che cambiano il contenuto **e** che il loader ha controllato: il valore è copiato dall'indirizzo così com'è, quindi un parametro non verificato dà un canonical diverso per ogni valore inventato. Tracciamenti (`utm_*`), ordinamenti e filtri ne restano fuori. L'ordine è quello dell'elenco, un parametro assente o vuoto non compare.

`head` accetta `link` con `rel` fra `alternate`, `prev`, `next`, `author`, `license`, `me`, `search`, `help` (e `href` `http(s)` o un percorso del sito) e `meta` con `name` o `property`: il resto (uno `stylesheet`, un `http-equiv`) è scartato con un avviso, perché i valori possono arrivare dal backend. Scartati anche i meta che scrive già l'Engine o che cambiano come il sito si indicizza: `robots` (e quelli dei singoli bot), `description`, `referrer`, `viewport`, `og:title`, `og:url`, `og:image`, `twitter:card`… Per quelli ci sono i campi loro: `title`, `description`, `noindex`, `ogType`, `ogImage`. I tag spariscono al cambio pagina e una pagina d'errore non li eredita.

`languages` vale per la pagina; perché anche la sitemap elenchi il contenuto solo nelle sue lingue, lo stesso elenco sta sulla voce di `dynamicParams`: `{ slug: a.slug, lastModified: a.modificatoIl, languages: a.lingue }`. Senza, la voce entra in sitemap in tutte le lingue del sito. All'indirizzo di una lingua in cui il contenuto non c'è il `contentLoader` risponde 404 (il backend non trova l'articolo in quella lingua, o `throw new ApiError(404, null)`): l'Engine non lo deduce da `languages`.

#### Markdown come contenuto di una pagina (articolo, guida, scheda)
`[innerHTML]="testo | markdown"` rende il testo e rende raggiungibili i suoi titoli: mai un `id` aggiunto a mano, perché il sanitizer di Angular li toglie, e con `<base href="/">` un `[vai](#orari)` porterebbe alla home.
```html
<article [innerHTML]="articolo.testo | markdown" class="ultimo-a-filo"></article>
<nav aria-label="Indice"><ul>@for (t of indice; track t.id) { <li><a [routerLink]="[]" [fragment]="t.id">{{ t.text }}</a></li> }</ul></nav>
<p [innerHTML]="scheda.nota | markdownNoId"></p>   <!-- un frammento, un'anteprima accanto a un form: lo stesso HTML, senza id -->
```
```typescript
protected readonly indice = MarkdownPipe.headings(articolo.testo);   // { id, text, level }, gli stessi id che la pipe mette nell'HTML
```
Ogni titolo ha un `id` (il titolo in forma di indirizzo, `orari-di-apertura`, con `-2` ai doppi), già nell'HTML del server: `[testo](#orari)` e un indirizzo condiviso con `#orari` arrivano al titolo. Più testi nella stessa pagina con titoli uguali: `| markdown: 'faq'` mette il prefisso (`faq-orari`), e lo stesso a `MarkdownPipe.headings(testo, 'faq')`; dove gli `id` non servono (più frammenti nella pagina, un titolo «Email» accanto a un campo `id="email"`) c'è `markdownNoId` (`MarkdownNoIdPipe`). Una lista `- [x] fatto` mostra ☑ e ☐. Un link a una pagina del sito scritto nel Markdown (`[contatti](/contatti)`) è un link normale: la pagina si ricarica. L'HTML scritto nel Markdown resta tolto.

#### Overlay/modali custom (mai `position: fixed` a mano)
Un pannello fixed con z-index alto dentro un componente finisce comunque dentro lo stacking context di `main#main-content` (z-index: 1 apposta per stare sopra sfondo/effetti) e rischia di finire sotto la navbar o i suoi dropdown. Passa sempre da CDK Overlay (Escape, backdrop e focus trap di CDK; per un pannello che fa da dialog `cdkTrapFocus` + `role="dialog" aria-modal="true"`, anche se un dialog è quasi sempre una `notify.modal`, sotto, come il lightbox) (già importato, monta in `.cdk-overlay-container`, `z-index: var(--z-cdk-overlay)` in `_a11y.scss`) — vedi `ContextMenuDirective` come riferimento. Per una modale che ospita un componente: `notify.modal(componente | ng-template, { returnFocusTo, inputs, canClose, escape, dialogClass, bare, title, actions, key, owner })` (con `title` l'intestazione e la X di chiusura, con `actions` i pulsanti del piè — `{ label, icon?, action?, closes?, variant?, disabled? }` come una voce di menu contestuale — le disegna il servizio: tutte le modali sono uguali, il contenuto è il solo corpo e non scrive né `.modal-header` né `.modal-footer`; `key` = una sola istanza, `owner` = si chiude col componente che l'ha aperta, `afterClosed` dice come si è chiusa) (`NotificationService`, sotto c'è la Modal di Bootstrap: focus trap, Escape, backdrop, scroll). Tutto ciò che è dialogico passa da `NotificationService`, il chiamante non sa la libreria: messaggi e domande (`confirm`/`choose`/`prompt`, SweetAlert, un popup alla volta) e modali di contenuto (`modal`, che può a sua volta chiamare `confirm` o `toast`). Come contenitore del pannello usa una `.card`: sfondo `--tone-surface-bg` e bordo dal tema, niente colori da scrivere. Il `.cdk-overlay-container` sta fuori dal pannello contenuti: l'overlay prende il tono della pagina, anche se parte da un pannello di tono diverso.

#### Accessibilità (WCAG 2.2 A/AA): cosa arriva dall'Engine e cosa resta al progetto
Verificato nel browser reale (Chromium, `axe-core`, matrice dei temi); un figlio che non tocca l'Engine li eredita. Cosa non basta aspettarsi e cosa va acceso:
- **Già dell'Engine**: la **mappa del sito** (2.4.5: pagina e link nella fascia delle policy del footer, accese da sole; `legal.siteMap: false` per spegnerle), contrasto del testo e degli indicatori di focus su ogni tema (1.4.3, 1.4.11, 2.4.7), focus mai nascosto sotto la navbar fissa, la barra dei cookie, la fascia offline o il «Torna su» (2.4.11, `scroll-padding` da `--navOffset` e `--bottomOverlayOffset`), nome accessibile dei controlli (2.5.3), skip link e landmark (2.4.1), titolo di pagina e focus alla navigazione (2.4.2, 2.4.3), errori di form collegati ai campi con riepilogo (3.3.1, 3.3.3, `app-field-error`, `app-error-summary`), riflusso e zoom, `prefers-reduced-motion`, lingua della pagina, annunci `role="alert"`/`status` (4.1.3), avviso e **prolungamento della sessione** (2.2.1, «Resta connesso» → `POST /session/refresh`, tetto `ExpirationSeconds + 10 × (ExpirationSeconds − 120 s), con il focus su «Resta connesso» all'avviso e di ritorno dove era alla chiusura` dal login, al massimo 20 ore: almeno dieci proroghe complete dall'avviso).
- **Già acceso**: pausa dell'effetto di sfondo (2.2.2), pulsante `app-motion-pause` montato dalla shell (flottante da md in su, sul telefono fermo sopra il footer); `<app-motion-toggle />` se serve una voce in più.
- **Da accendere**: la pagina sull'accessibilità (`legal.accessibility`), l'«Impegno per l'accessibilità» scritto dall'Engine dai requisiti che la CI verifica. Una Pubblica Amministrazione, tenuta alla Dichiarazione di accessibilità (Legge 4/2004), la scrive col `markdown` dello slot (ricetta «Pagine legali»).
- **Del contenuto, non garantibili**: testi alternativi (1.1.1), sottotitoli e trascrizioni (1.2.x), ordine e senso dei contenuti (1.3.x), `autocomplete` sui campi coi dati della persona (1.3.5), il colore come unico segnale (1.4.1), immagini di testo (1.4.5), testo dei link e dei titoli nei contenuti (2.4.4, 2.4.6), un aiuto (chat, pagina contatti) sempre nello stesso posto (3.2.6), riepilogo, conferma o annullamento prima di un ordine o un pagamento (3.3.4), nessun dato chiesto due volte nello stesso percorso (3.3.7), e, per un accesso o un CAPTCHA propri, nessuna prova cognitiva senza alternativa (3.3.8). Un `<img>` senza `alt` o un video senza sottotitoli lo porta il progetto.
- Su **touch** lo `:hover` non resta appiccicato (`base/_touch.scss`): un effetto al passaggio nuovo va in `@media (hover: hover)`, come fanno `lift-on-hover` e gli altri.

## Ricette — backend

#### Aggiungere un endpoint
DTO in `Models/`, logica in `Services/`, thin controller:
```csharp
[Route("api/v1/orders")]
public class OrdersController : EngineProtectedController   // o EngineApiController (API key e basta)
{
    private readonly OrderService _orders;
    public OrdersController(OrderService orders, ILogger<OrdersController> logger)
        : base(logger) => _orders = orders;

    [HttpGet("{id}")]
    public async Task<IActionResult> Get(string id, CancellationToken ct)
        => Ok(await _orders.GetAsync(id, ct));
}
```

#### Errori
Lancia, non `return BadRequest`:
```csharp
if (user is null) throw new NotFoundException("utente");   // → 404 ProblemDetails localizzato
```
Un tipo nuovo = una sottoclasse di `ApiException` (in una classe del tuo dominio) + la chiave nei `Resources/*.resx`:
```csharp
public class PaymentRequiredException : ApiException {
    public PaymentRequiredException() : base("error_payment_required", 402) { }
}
```

#### Hash di una password
Mai un hash scritto a mano né una copia nel progetto: `PasswordHasher` (`Backend.Security`), PBKDF2 con sale e iterazioni dentro la stringa.
```csharp
var hash = PasswordHasher.Hash(password);                    // salva questo, mai la password
if (!PasswordHasher.Verify(pwd ?? "", account?.PasswordHash)) return null;   // account null: stesso costo, sempre false
if (PasswordHasher.NeedsRehash(account.PasswordHash)) account.PasswordHash = PasswordHasher.Hash(pwd);   // al login riuscito
```

#### Leggere la sessione
```csharp
var session = CurrentSession<SessionInfo>();   // null se token assente/malformato (in un controller EngineProtectedController)
if (session is null) throw new UnauthorizedException();
```
Fuori da un controller (es. un servizio) resta `user.GetSession<SessionInfo>()` sul `ClaimsPrincipal` ricevuto: `CurrentSession<T>()` è zucchero sintattico per chi eredita già la base.

Su un endpoint pubblico (`EngineApiController`, solo chiave API) che risponde di più a chi è loggato (una scheda che mostra anche le note interne a un admin), mai un `[Authorize]` né un JWT letto a mano:
```csharp
var session = await OptionalSessionAsync<SessionInfo>();   // null per un visitatore, un token scaduto o revocato, o il login spento
var admin = session?.Roles.Contains(Ruoli.Admin) == true;
```

#### Ruoli di dominio e `[Authorize]`
`AuthController.Login` emette già un `ClaimTypes.Role` per ogni voce di `session.Roles`, e così `[Authorize(Roles = Ruoli.Admin)]` funziona nativamente in un `EngineProtectedController` (su un'azione di un `EngineApiController`, che legge solo la chiave API, il ruolo non si vede e risponde 403 a tutti: lì si scrive `[Authorize(Policy = SecurityDefaults.RequireLoginPolicy, Roles = Ruoli.Admin)]`) (`Ruoli` in `Models/Ruoli.cs`, gemello di quello del frontend: mai la stringa scritta a mano, il confronto è esatto): i ruoli li governi da `SessionInfo.Roles` (in `AccountService`), non toccando il controller. `session.Roles` resta anche leggibile via `User.GetSession<SessionInfo>()` per un enforce puntuale (`session.Roles.Contains("admin")` → `ForbiddenException`). Le due nozioni di "ruolo" sono spiegate in [backend/README.md](backend/README.md) §"Sistema di Login e Sessioni JWT".

#### Revocare una sessione (logout con effetto sul server)
Il JWT è stateless, ma l'Engine sa respingere i token emessi prima di un istante. Il logout vale già sul server: `AuthService.logout()` chiama `SessionLogoutService` (`POST /session/logout`), che chiude il login di questo dispositivo e lascia gli altri. `DELETE /me/data` (e `POST /me/data/erase`) chiude tutte le sessioni dell'utente da sé. Un cambio password del progetto fa lo stesso (ricetta «Cambio password» sotto). Per un «esci dagli altri dispositivi» si chiudono tutte e chi l'ha chiesto riceve un token nuovo nel cookie:
```csharp
[Route("account")]
public class AccountController : EngineProtectedController
{
    private readonly AuthService _auth;
    public AccountController(AuthService auth, ILogger<AccountController> logger)
        : base(logger) => _auth = auth;

    [HttpPost("logout-others")]
    public async Task<IActionResult> LogoutOthers(CancellationToken ct)
    {
        var stato = await _auth.RevokeOtherSessionsAsync(User, Response, ct);   // gli altri token rispondono 401; null = tetto di durata, nuovo login
        return Ok(stato);                                                       // il client lo salva con this.sessionState.store
    }
}
```
Da sapere prima di contarci:
- **La chiave è l'utente**, se il payload di sessione implementa `ISessionSubject` (`string ISessionSubject.SessionSubject => UserId;`, com'è il `SessionInfo` del template): nome e ruoli nel payload possono cambiare, e la revoca copre ogni token dello stesso utente. Per chiudere le sessioni di un altro utente (un ban, un cambio di ruolo, un account disattivato): `await revocation.RevokeAsync(SessionRevocation.ForSubject(id), ct)`, con `ISessionRevocation` iniettata. I ruoli stanno nel token: un ruolo cambiato vale dal login successivo, quindi dopo averlo cambiato si revoca. Senza `ISessionSubject` la chiave è il payload intero (claim `session`), che deve allora restare uguale a ogni login dello stesso utente: un campo che cambia, un timestamp o un nonce fanno di ogni token una sessione a sé, e la revoca coprirebbe solo il token che l'ha chiesta.
- **`loginTime` lo scrive `AuthService`**: un token emesso in altro modo, senza quel claim, viene respinto se la sua sessione è revocata.
- **Nel browser non c'è niente da scrivere**: il token sta nel cookie HttpOnly, e il primo `401` su una chiamata partita da loggati toglie lo stato della sessione (`SessionStateService.clear('rejected')` nell'interceptor dell'Engine) e vale come una scadenza, con l'avviso e, da una pagina riservata, il ritorno al login.
- **Il default è in memoria, per processo** (`MemorySessionRevocation`): regge un backend solo, anche con frontend su un altro server e dietro reverse proxy, perché la revoca vive dove si validano i token. Non regge due istanze del backend dietro un bilanciatore, e un riavvio la perde (i token emessi prima tornano validi fino a `exp`, al massimo `Security.Token.ExpirationSeconds`). Oltre l'istanza singola registri la tua, come per `IIdentityStore`. Con gli account in un database del progetto estendi `CachedSessionRevocation`: tre metodi (`AccountKey`, `LoadStateAsync`, `SaveValidFromAsync`), e cache per account, confronto con l'istante di emissione e account disabilitato o inesistente = token respinto sono già fatti. Per Redis o altro implementi `ISessionRevocation` riusando `SessionRevocation.SessionKey`/`LoginTimeMs`:
```csharp
// Store/AccountSessionRevocation.cs — il codice completo è in backend/README.md «Logout e revoca della sessione»
public sealed class AccountSessionRevocation : CachedSessionRevocation { /* AccountKey, LoadStateAsync, SaveValidFromAsync */ }
// Program.cs, blocco "── SERVIZI APPLICATIVI ──"
builder.Services.AddSingleton<AccountSessionRevocation>();
builder.Services.AddSingleton<ISessionRevocation>(sp => sp.GetRequiredService<AccountSessionRevocation>());   // vince sul default (TryAddSingleton)
// dopo aver cambiato un account dall'app: await revoca.RevokeAccountAsync(id, ct) (scrive e dimentica) oppure revoca.Forget(id) (solo la cache)
```
Dettagli (garanzie e limiti) in [backend/README.md](backend/README.md) §"Logout e revoca della sessione".

#### Cambio password (se il sito lo prevede)
Non è dell'Engine: dipende da come sono fatti gli account (un account solo, nessuna mail per il recupero, l'accesso con un provider esterno), e ogni sito lo fa a modo suo. I pezzi che servono invece ci sono: `PasswordHasher` per verificare e salvare, `AuthService.RevokeOtherSessionsAsync` per far uscire gli altri dispositivi, `notify.modal` per una modale uguale alle altre del sito.
```csharp
// Controllers/AccountController.cs — in un EngineProtectedController, col limite di richieste del login
[HttpPost("password"), EnableRateLimiting(SecurityDefaults.LoginRateLimitPolicy)]
public async Task<IActionResult> CambiaPassword([FromBody] CambioPassword req, CancellationToken ct)
{
    var session = CurrentSession<SessionInfo>() ?? throw new UnauthorizedException();
    var account = await _accounts.GetAsync(session.UserId, ct);
    if (!PasswordHasher.Verify(req.Attuale ?? "", account?.PasswordHash))
        throw new ForbiddenException();                                  // 403, mai 401: un 401 fa uscire l'utente
    // le tue regole sulla nuova (lunghezza, riuso) → un'ApiException 400 col motivo
    account!.PasswordHash = PasswordHasher.Hash(req.Nuova!);
    await _accounts.SaveAsync(account, ct);
    return Ok(await _auth.RevokeOtherSessionsAsync(User, Response, ct));   // token nuovo nel cookie; null = tetto di durata, serve un nuovo login
}
```
```typescript
// core/services/auth.service.ts (Dominio) — la sottoclasse salva lo stato della sessione nuova (il token è già nel cookie)
async cambiaPassword(attuale: string, nuova: string): Promise<void> {
    const stato = await this.api_post<SessionState | null>('account/password', { attuale, nuova }, { silent: true });
    if (!this.sessionState.store(stato)) this.sessionState.clear();   // null = tetto di durata: si rientra dal login
}
// la modale: const ref: ModalRef<CambioPasswordComponent> = this.notify.modal(CambioPasswordComponent, { title, actions: [{ label: 'Salva', variant: 'primary', closes: true, action: () => ref.instance?.invia() }] })
// un'azione che restituisce false tiene aperta la modale (password attuale sbagliata, errore sotto il campo)
```

#### Personalizzare il rate limiting
Soglie in `Security.ApiConfig.RateLimiting` (nel `.local`, come il resto di `Security`): `Global.PermitLimit`/`WindowSeconds` per il limite generale per IP, `Login.PermitLimit`/`WindowSeconds` per `POST /auth/login`, `StreamConnections` per gli stream di notifiche aperti insieme da un IP (20 di serie, oltre 429), `Enabled: false` per disattivarlo del tutto (le policy restano registrate, senza effetto — utile dietro un WAF/reverse proxy che applica già le proprie soglie). Per andare oltre i numeri (partizionare per utente invece che per IP, un algoritmo diverso, policy proprie per un endpoint di dominio), una policy tua si aggiunge nel blocco del progetto, senza toccare la chiamata dell'Engine:
```csharp
// Program.cs, blocco "── SERVIZI APPLICATIVI ──"
builder.Services.Configure<RateLimiterOptions>(options =>
{
    options.AddPolicy("mio-endpoint", ctx => RateLimitPartition.GetSlidingWindowLimiter(
        ctx.User.Identity?.Name ?? "anon", _ => new SlidingWindowRateLimiterOptions { /* ... */ }));
});
```
Dettagli in [backend/README.md](backend/README.md) §1.

#### Pubblicare una notifica realtime
Proprietà ambient, niente inject:
```csharp
Notifications.Publish(NotificationTarget.Connection(ConnectionId!),
    new NotificationMessage { Type = "toast",
        Payload = new { messageKey = "fatto", icon = "success" } });
```

Per notificare un utente, un ruolo o una sede serve un resolver del progetto, che dice in quali gruppi sta una connessione; l'utente arriva dal token già validato, mai da un cookie letto a mano:
```csharp
// Store/AppNotificationGroups.cs — una connessione sta in più gruppi: riceve ciò che è pubblicato a uno qualunque
public sealed class AppNotificationGroups : INotificationGroupResolver
{
    public string? Resolve(HttpContext context) => null;   // qui il token non è validato: nessun gruppo che dipenda da chi è loggato
    public ValueTask<IReadOnlyList<string>> ResolveGroupsAsync(HttpContext context, ClaimsPrincipal? user)
    {
        var session = user?.GetSession<SessionInfo>();
        if (session is null) return ValueTask.FromResult<IReadOnlyList<string>>([]);
        return ValueTask.FromResult<IReadOnlyList<string>>([$"utente:{session.UserId}", .. session.Roles.Select(r => $"ruolo:{r}")]);
    }
}
// Program.cs, blocco "── SERVIZI APPLICATIVI ──"
builder.Services.AddSingleton<INotificationGroupResolver, AppNotificationGroups>();
// poi: Notifications.Publish(NotificationTarget.Group($"ruolo:{Ruoli.Admin}"), messaggio);
```
Chi ha un gruppo solo per connessione continua a ridefinire `ResolveAsync`. Un messaggio per più gruppi è un `Publish` per gruppo, con lo **stesso** `NotificationMessage`: chi sta in due di quei gruppi lo vede una volta sola, perché il client toglie i doppi per `Id`.

#### Task lungo con notifica a fine lavoro (email o realtime)
```csharp
var accodato = BackgroundQueue.TryEnqueue(async (services, ct) => {
    var store = services.GetRequiredService<IContentStore>();   // scope DI proprio
    await ImportAsync(store, ct);
    await services.GetRequiredService<IDeliveryService>().DeliverAsync(
        new DeliveryMessage { Target = target, Email = email, Body = "Import completato" },
        DeliveryChannel.Auto, ct);                              // Auto = realtime, fallback email se offline
});
if (!accodato) throw new ServiceUnavailableException();       // coda satura → 503
return Accepted();                                             // 202
```

#### Sostituire un servizio dell'Engine
Vince l'ultima registrazione:
```csharp
// Program.cs, blocco "── SERVIZI APPLICATIVI ──" — es. l'identità da un DB invece che da identity.json
builder.Services.AddSingleton<IIdentityStore, DbIdentityStore>();
```
Sostituendo `IIdentityStore`: nessun controllo di build dipende più da `backend/data/identity.json` — l'identità è sempre e solo runtime, da `GET /identity`, qualunque sia lo store. Il file resta il default (`FileIdentityStore`), non un requisito del build. Lo store sostitutivo deve però restituire un'identità con nome e mail del titolare: `GET /identity` la controlla su ciò che lo store dà (ricetta «Comporre l'identità da una fonte diversa dal file»).

#### Un sito con molti dati (database, ricerca, test)
Un sito dove il dato è il prodotto (un archivio, un catalogo, un elenco con filtri) ha un suo database e segue poche scelte che reggono la scala. Il template non ne porta, ma ha già quello che serve per SQLite con EF Core senza toccare file del template: i pacchetti `Microsoft.EntityFrameworkCore.Sqlite` e `.Design` in `backend.csproj`, la cartella `db/` (volume `db-data`, `/app/db` nel container) e il suo backup coerente in `backup.sh`. Il contesto, le migrazioni e la registrazione sono del progetto. Misurato su un figlio con circa mille schede indicizzabili e una ricerca a decine di filtri, il template non ha chiesto altro che il dominio.
```csharp
// Store/AppDbContext.cs (di progetto); la migrazione: cd backend && dotnet ef migrations add Iniziale (tool: dotnet tool install --global dotnet-ef)
public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options) { public DbSet<Scheda> Schede => Set<Scheda>(); }

// Program.cs, blocco "── SERVIZI APPLICATIVI ──": la factory, mai un DbContext iniettato in un singleton (captive dependency, vedi backend/README.md)
var dbDirectory = Path.Combine(builder.Environment.ContentRootPath, "db");
Directory.CreateDirectory(dbDirectory);   // SQLite apre il file ma non crea la cartella
builder.Services.AddDbContextFactory<AppDbContext>(o => o.UseSqlite($"Data Source={Path.Combine(dbDirectory, "app.db")}"));
builder.Services.AddSingleton<ArchivioService>();   // riceve IDbContextFactory<AppDbContext>

// Program.cs, subito dopo app.Services.ValidateEngineOptions(): migrazioni all'avvio, prima della prima richiesta
// (una riga del progetto fuori dal blocco SERVIZI APPLICATIVI: un merge che tocca quella zona può chiederti di rimetterla)
using (var db = app.Services.GetRequiredService<IDbContextFactory<AppDbContext>>().CreateDbContext())
    db.Database.Migrate();

// La ricerca: una fotografia IMMUTABILE delle righe già risolte, caricata una volta e scartata a ogni scrittura
private volatile Fotografia? _cache;
private Fotografia Corrente() => _cache ??= Fotografia.Carica(_db);   // dopo ogni modifica: _cache = null
// La lista bianca: la richiesta nomina solo queste chiavi, nessun nome di colonna e nessun SQL viene dalla richiesta (sconosciuta → 400)
internal static readonly IReadOnlyDictionary<string, Func<Riga, object?>> Filtri =
    new Dictionary<string, Func<Riga, object?>>(StringComparer.Ordinal) { ["prezzo"] = r => r.Prezzo, ["regione"] = r => r.Regione /* … */ };
```
- **Quanto regge la fotografia in memoria.** Misurato (Debug, `dotnet test`): 910 righe → 3,6 MB e circa 6 ms a ricerca (testo + regione). Estrapolato in modo lineare, **non misurato a quella scala**: circa 10.000 righe → 36 MB e 60 ms (va bene); circa 100.000 → 360 MB e 0,6 s (no: il filtro va spinto dentro SQL). La lista bianca e il test differenziale qui sotto rendono quello spostamento sicuro: gli stessi test confrontano i due modi.
- **Lo storico non si sovrascrive.** Ogni modifica è una riga nuova datata e firmata (chi, quando); lo stato che si legge è **derivato** dall'ultima. Uno stato derivato si può ricalcolare: un test dice che «ricalcolare tutto non cambia niente» (idempotenza), e un servizio in background (`BackgroundService`) lo rifà quando cambia ciò da cui dipende (un anno, una soglia), scrivendo il segno del lavoro fatto **solo a ricalcolo riuscito**, così un arresto a metà si ripete.
- **L'indirizzo leggibile è nome + codice breve**: `TextFold.Slugify(nome)` e i primi 8 caratteri del GUID (`pozzolo-di-bore-234cab22`). Conta solo il codice: un nome cambiato porta comunque alla scheda giusta. La sitemap porta la data vera dell'ultima modifica (`dynamicParams` → `lastModified`) e un catalogo grosso si scarica con `ctx.fetchBackendPages`; dopo una scrittura, `await SitemapNotifier.NotifyChangedAsync(ct)` nel controller (proprietà della base `EngineApiController`) la fa rigenerare subito.
- **Il confronto di testi è `TextFold`/`foldText`**, mai `LIKE` ricostruito a mano: SQLite ignora le maiuscole solo per le lettere ASCII (`è` ≠ `È`) e `%`/`_` sono jolly anche se li scrive l'utente. Un test differenziale (sotto) l'ha scoperto prima degli utenti.
- **Il backup di un `.db` acceso si fa con l'API di SQLite** (`sqlite3 app.db ".backup copia.db"`), mai con `cp`: perde le scritture ancora nel file `-wal`.

**I test sono del progetto** (il template non ne porta, salvo quello dell'endpoint system-font), ma il metodo è questo:
1. **Un seme anonimo nel repo**: una copia della produzione con i dati veri e senza persone (contatti, nomi nei testi, account). Ogni classe di test parte da un db nuovo costruito dalle migrazioni più il seme. Regola scritta nel README del seme: **mai un dato vero nel repo**, nemmeno per un momento; uno script (`anonimizza`) lo produce, e prima del commit si cerca un cognome noto (deve dare 0).
2. **Un orologio fisso**: `TimeProvider` (l'Engine lo registra e lo usa per emissione e scadenza dei token; un test lo sostituisce), così lo stato derivato, le scadenze e i ricalcoli sono deterministici. Una data dei test dopo l'ultimo dato del seme, così uno snapshot scritto dai test è sempre il più recente.
```csharp
sealed class OrologioFisso(DateTimeOffset adesso) : TimeProvider { public override DateTimeOffset GetUtcNow() => adesso; }
services.AddSingleton<TimeProvider>(new OrologioFisso(new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero)));
```
3. **Un test differenziale** per ogni filtro: la stessa condizione valutata in memoria e in SQL sulla stessa base dati, confronto riga per riga. Trova la differenza fra i due, non solo un errore.
4. **Test avversari per area** (valori vuoti, enormi, con maiuscole e accenti, concorrenza, ordine di arrivo), scritti **prima** del commit, e un confronto profondo del JSON di risposta contro un atteso con tolleranza numerica.
5. **Dopo un ricalcolo che cambia dati**, i numeri attesi dei test che cambiano con i dati (conteggi, totali) si aggiornano: sono dati nuovi, non errori.

#### Esportare e cancellare i dati personali
`GET /me/data` (export), `DELETE /me/data` e `POST /me/data/erase` (cancellazione) esistono già, protetti da login, in `EngineDataPrivacyController` (Engine). Il punto da riempire è `Store/AppPersonalDataStore.cs`, l'unica `IPersonalDataStore<DataErasureRequest>` del sito (registrata in `Program.cs` quando il login è acceso, non un export per controller di dominio). Aggreghi lì i tuoi store:
```csharp
// Store/AppPersonalDataStore.cs — aggiungi i tuoi store di dominio ai due metodi
public async Task<object?> ExportAsync(ClaimsPrincipal user, CancellationToken ct)
{
    var session = user.GetSession<SessionInfo>();   // la forma di SessionInfo è tua, non dell'Engine
    if (session is null) return null;
    return new { account = await _accounts.ExportAccountAsync(session, ct), profilo = await _profili.GetAsync(session.UserId, ct) /* , acquisti = ... */ };   // mai null per chi è loggato: l'account è già un dato personale
}

public async Task EraseAsync(ClaimsPrincipal user, DataErasureRequest request, CancellationToken ct)
{
    var session = user.GetSession<SessionInfo>();
    if (session is null) return;
    // prima i dati di dominio, l'account per ultimo: se un passo fallisce l'utente esiste ancora e una nuova richiesta lo ripete
    await _profili.DeleteAsync(session.UserId, ct);
    await _accounts.DeleteAccountAsync(session, ct);
}
```
`EraseAsync` è il diritto all'oblio completo: cancella anche l'account (credenziali e identificativi sono dati personali), salvo i dati con obbligo legale di conservazione, da anonimizzare. La parte account è già delegata a `Services/AccountService.cs`, l'unico posto che conosce gli account, lo stesso che verifica le credenziali per `AuthController`: con account reali riempi `DeleteAccountAsync` ed `ExportAccountAsync` (i dati dell'account nell'export, mai l'hash della password) lì. Cosa succede ai file caricati lo decide questo metodo, non una configurazione: il template li cancella tutti con l'account (`AppBlobStore.DeleteAllOwnedBy`) e li mette nell'export con il loro indirizzo; un progetto che li lascia come contenuto del sito, resi anonimi, o ne conserva alcuni per legge, lo scrive qui, e scrive la stessa cosa nella sua parte `privacy/login`.

Le scelte di chi cancella l'account (lasciare i contenuti pubblicati in forma anonima, tenere una copia delle fatture…) sono un DTO del progetto, `Models/DataErasureRequest.cs` (a contratto fisso: path e nome li nomina l'Engine, il contenuto è tuo; nel template è vuoto). Arriva in JSON con `POST /me/data/erase` (corpo vuoto = richiesta di serie, oltre 64 KB 413, JSON rotto 400) e, se registri un `IValidator<DataErasureRequest>`, è validato prima di toccare la sessione: un DTO sbagliato non fa uscire l'utente. `DELETE /me/data` resta, senza corpo, ed equivale a una `DataErasureRequest` vuota: il corpo sta in una `POST` perché un `DELETE` con corpo non ha una semantica definita (RFC 9110) e proxy e client possono scartarlo.

Il frontend del template non chiama `/me/data`: chi lo espone nel progetto gestisce l'uscita. Alla cancellazione (risposta `204`) l'Engine revoca la sessione, prima di cancellare (`ISessionRevocation`, default in memoria, sostituibile in `Program.cs`): il vecchio token risponde `401` al prossimo uso. Alla `204` il client scarta comunque il token e fa logout. Gli store tollerano un `UserId` orfano come "nessun dato". Dettagli (semantica, token) in [backend/README.md](backend/README.md) §9.

#### Chiamare un'API esterna
Outbound: URL/chiave in config, client tipizzato, errori verso l'upstream:
```csharp
// Program.cs, blocco "── SERVIZI APPLICATIVI ──"
builder.Services.Configure<PaymentProviderOptions>(builder.Configuration.GetSection("PaymentProvider"));
builder.Services.AddHttpClient<PaymentProviderService>();   // BaseUrl/ApiKey da IOptions, mai hardcoded
```
```csharp
// Services/PaymentProviderService.cs — errore upstream, non un 500 generico
if (!response.IsSuccessStatusCode) throw new BadGatewayException();   // 502; vedi anche 503/504
```
Dettagli (config `Custom`/sezione dedicata, segreto in `.local.json` o env var, timeout/gate) in [backend/README.md](backend/README.md) §8.

#### Ricevere un webhook
Inbound: firma sul body grezzo, non sul DTO. L'Engine non porta un helper di firma: ogni provider ha il suo schema (header, algoritmo, codifica), e il controllo lo scrivi nel progetto. Per un HMAC-SHA256 in esadecimale:
```csharp
[HttpPost, AllowAnonymous]   // pubblico per forza: il chiamante è il servizio terzo, non il tuo frontend
public async Task<IActionResult> Receive(CancellationToken ct) {
    // Un provider che manda application/x-www-form-urlencoded (Twilio, PayPal IPN, Mailgun, Slack): MVC legge il form prima
    // dell'azione e qui il corpo arriverebbe vuoto, con la firma sempre sbagliata. Per quelli: [Consumes] non serve, si firma
    // ciò che il provider documenta (di solito i campi del form in un ordine dato, da Request.Form), non il corpo grezzo.
    var rawBody = await new StreamReader(Request.Body).ReadToEndAsync(ct);
    var hash = HMACSHA256.HashData(Encoding.UTF8.GetBytes(_secret), Encoding.UTF8.GetBytes(rawBody));
    var expected = Encoding.ASCII.GetBytes(Convert.ToHexString(hash).ToLowerInvariant());
    var received = Encoding.ASCII.GetBytes(Request.Headers["X-Signature"].ToString());   // header e formato: quelli del provider
    if (!CryptographicOperations.FixedTimeEquals(expected, received))                  // confronto a tempo costante
        throw new UnauthorizedException();                 // valida PRIMA di deserializzare
    BackgroundQueue.TryEnqueue(async (services, ct) => /* elabora fuori dal ciclo HTTP */ );
    return Ok();                                            // 200 rapido: i provider ritentano se non rispondi in fretta
}
```
Dettagli in [backend/README.md](backend/README.md) §8.

#### Mandare un'email
Diretta (blocca finché non è spedita) o accodata (torna subito, retry in background):
```csharp
// diretta — IEngineMailer iniettato nel costruttore (es. _mailer)
await _mailer.SendAsync(to: new[] { "destinatario@dominio.it" }, subject: "Oggetto",
    body: "Corpo del messaggio", isHtml: false, from: null, cc: null, bcc: null,
    attachments: null, replyTo: null);
```
```csharp
// accodata — IEmailQueue iniettato nel costruttore, non blocca la chiamata HTTP
_emailQueue.TryEnqueue(new EmailMessage { To = ["destinatario@dominio.it"], Subject = "...", Body = "...", IsHtml = false });   // record con proprietà required; false = mail spenta o coda piena
```
Serve `Features.Mail: true` in `global-settings.json` più `Mail.Host`/`FromAddress` nel `.local`; senza il flag `IsEnabled` è `false` e l'invio diretto lancia `MailNotConfiguredException` (503); flag acceso senza config = il backend non parte. Gate prima con `_mailer.IsEnabled`. Dettagli (SMTP, anti-spam, allegati) in [backend/README.md](backend/README.md) §5.

#### Farsi avvisare quando qualcosa si rompe
`ErrorReporting.WebhookUrl` in `global-settings.local.json` (vuoto = spento) più `Features.ErrorReporting: true` in `global-settings.json`: fatto questo, `ApiExceptionHandler` manda già un POST JSON al webhook per ogni bug vero o errore ≥500, tranne il 501 (una funzione non implementata non è un guasto: va nel log una volta, come avviso) — nessuna chiamata da scrivere, nessun pacchetto NuGet. Niente SDK di vendor: se ti serve un vero APM (Sentry e simili, con source map/release tracking), installi il loro SDK nel tuo progetto, questo resta il minimo "avvisami e basta".
```json
// global-settings.local.json
"ErrorReporting": { "WebhookUrl": "https://tuoendpoint.tld/webhook/errori" }
```
Il payload porta anche `project` (da `project.name`): più progetti sulla stessa VPS puntano allo **stesso** webhook e restano distinguibili. Lo stesso errore ripetuto entro un minuto arriva una volta, più un riepilogo con `occurrences` (e «×N» nel messaggio) a fine minuto: chi legge il webhook in un sistema suo usa quel campo, non conta i messaggi. Dettagli in [backend/README.md](backend/README.md) §10.

#### Caricare/servire un file
Due pezzi, come per il resto: l'**involucro di sicurezza** è dell'Engine, i **file** sono del Dominio. `EngineBlobController<TDetails>` (Engine, astratto) dà le quattro azioni sotto la rotta del controller concreto: `POST up` (richiede login) restituisce uno slug, `GET {slug}` lo riserve (con resize on-demand per immagini via `?webopt=true`), `PUT {slug}` (richiede login) salva il nuovo contenuto e restituisce un NUOVO slug (il contenuto di uno slug non cambia mai; uno slug che non c'è risponde 404 prima di ricevere il corpo), `DELETE {slug}` lo cancella (richiede login). L'Engine garantisce, uguale per ogni sito: login per scrivere, limite di dimensione applicato prima di leggere il corpo (413, anche con corpo chunked), estensioni ammesse, firma delle immagini e posizione tolta da JPEG/PNG/WebP, sessione ricontrollata a corpo arrivato (una revoca scritta durante l'upload dà 401), DTO letto e validato, e in lettura content-type sicuri, `Content-Security-Policy: default-src 'none'; sandbox`, ETag, Range. Dove finiscono i file, chi ne è il proprietario e chi può modificarli o cancellarli lo decide un `IBlobStore<TDetails>` del progetto. Riceve uno stream già controllato e ripulito (`upload.Content`, con `upload.Length`), da copiare nel suo archivio; in lettura restituisce uno stream aperto e non letto, che l'Engine legge solo quando serve il corpo (non per un 304 né per una variante `webopt` già in cache) e poi chiude. `Range` e `Content-Length` valgono con uno stream che si riposiziona. Lo slug che arriva allo store è testo scritto da chi chiama: l'Engine scarta con un 404 solo ciò che nessuno slug può essere (vuoto, oltre 255 caratteri, con `/`, `\`, `..` o caratteri di controllo), il resto lo store lo confronta con gli slug che ha coniato prima di farne un percorso.

Nel template il controller è `Controllers/BlobController.cs` (`[Route("blob")]`, DTO `Models/UploadDetails.cs` con la sola descrizione facoltativa, validato da `Validation/UploadDetailsValidator.cs`), e lo store `Store/AppBlobStore.cs` è una **demo**, come le credenziali di `AccountService`: in Development tiene i file in memoria (persi al riavvio), in ogni altro ambiente risponde 501 con una nota su cosa implementare, che l'Engine scrive nel log una volta. Un progetto che accetta file riscrive lo store; un altro tipo di file con altre regole (gli avatar, i documenti di una pratica) è un altro controller con il suo DTO, la sua rotta e il suo store. Lo store arriva al controller per tipo del DTO (`IBlobStore<TDetails>`): due controller con lo stesso DTO ricevono lo stesso store, e un file caricato dall'uno si legge dall'altro, con i limiti del primo. Un secondo controller ha un DTO suo, oppure chiede nel costruttore la classe del suo store (`AvatarStore store`) e la passa alla base.
```csharp
// Controllers/BlobController.cs — limite ed estensioni si cambiano qui, sul controller
[Route("blob")]
public sealed class BlobController : EngineBlobController<UploadDetails>
{
    public BlobController(IBlobStore<UploadDetails> store, ILogger<BlobController> logger) : base(store, logger) { }

    protected override long MaxUploadSizeBytes => 50 * 1024 * 1024;   // 50 MB invece dei 10 di serie — o calcolato da User (ruolo, piano…)
    // default: immagini raster, documenti, zip/7z/rar, audio/video; mai html, svg, xml, js. Fuori elenco: 400 error_file_type_not_allowed
    protected override IReadOnlySet<string> AllowedExtensions { get; } =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "jpg", "jpeg", "png", "webp", "pdf" };
}
```
```csharp
// Store/AppBlobStore.cs — i quattro metodi del contratto; il permesso (ForbiddenException = 403) prima di toccare il file
public class AppBlobStore : IBlobStore<UploadDetails>
{
    public Task<string> SaveAsync(BlobUpload<UploadDetails> upload, CancellationToken ct) { /* upload.Content (stream) e .Length, .Extension, .Details, .User → slug */ }
    public Task<StoredBlob?> OpenAsync(string slug, CancellationToken ct) { /* new StoredBlob(stream aperto e non letto, length, extension, lastModified); null = 404 */ }
    public Task<string?> ReplaceAsync(string slug, BlobUpload<UploadDetails> upload, CancellationToken ct) { /* salva il nuovo, toglie il vecchio */ }
    public Task<bool> DeleteAsync(string slug, ClaimsPrincipal user, CancellationToken ct) { /* false = 404 */ }
}
// Program.cs, blocco "── SERVIZI APPLICATIVI ──"
builder.Services.AddSingleton<AppBlobStore>();
builder.Services.AddSingleton<IBlobStore<UploadDetails>>(sp => sp.GetRequiredService<AppBlobStore>());
```
Lo slug lo conia lo store: per l'og:image da `blobGuid` deve avere la forma di serie (32 cifre esadecimali e l'estensione, `$"{Guid.NewGuid():N}.{upload.Extension}"`), o serve `backend.blobUrl` in `site.ts`. Su disco, il volume `uploads-data` (`/app/uploads`) c'è già e `backup.sh` lo copia: uno store che scrive lì, con un registro dei proprietari su SQLite, è nel [CHANGELOG](CHANGELOG.md), pronto da incollare. Cosa succede ai file quando un account si cancella lo decide `AppPersonalDataStore` (ricetta «Esportare e cancellare i dati personali»).

Un file con estensione `jpg`/`jpeg`/`png`/`gif`/`webp`/`avif`/`bmp` deve averne la firma (i primi byte), o l'upload risponde 400 `error_invalid_image`: un `.html` rinominato `.png` non entra. Ammettere un formato che il browser interpreta (svg, html) resta possibile, ma il `GET` lo serve comunque come download (`attachment`), e ogni risposta porta `Content-Security-Policy: default-src 'none'; sandbox`. Dettagli (cache/ETag, difesa XSS sui content-type) in [backend/README.md](backend/README.md) §"EngineBlobController".

## Documentazione

Documenta cosa garantisce e perché, non il come riga-per-riga: il come vive nei commenti del codice, l'unica fonte che non mente ai refactor. Le ricette qui sopra sono pattern d'uso (cosa fare), non spiegazioni del motore.
