# Br1WebEngine - Frontend (Angular 22)

> 📚 Parte della documentazione di Br1WebEngine: indice e tabella "dove metto le mani" nel [README principale](../README.md). Le sezioni "Developer Journey" qui sotto sono il come passo-passo del frontend.

Benvenuto nel frontend di Br1WebEngine: un progetto Angular con sopra un livello dichiarativo, pensato per Server-Side Rendering (SSR) e Developer Experience (DX).

La complessità tipica (routing frammentato, meta tag SEO sparsi, lazy loading) è raccolta in un singolo Domain Specific Language (DSL).

---

## 🚀 Funzionalità Principali dell'Engine

### 1. `site.ts` + `pages/*.pages.ts`: Il DSL di Configurazione
Perché è utile: in Angular standard aggiungere una pagina vuol dire configurare il routing, aggiornare i menu e gestire a mano la SEO.
Cosa fa l'Engine: ogni pagina si dichiara come oggetto (path, title, component, meta) in un file di area sotto `src/app/pages/*.pages.ts`, non in `site.ts`, che assembla le aree insieme alla sezione `legal`, alla shell (design system attivo, notifiche) e agli slot login/home (è comunque il primo file da guardare: da lì si risale a tutto il resto). Da quelle dichiarazioni l'Engine genera a runtime le rotte, mostra o nasconde navbar/footer/pannello in base al `layout.role` della pagina e al design system attivo (`shell.designSystem`), e con `requiresAuth: true` spegne l'SSR della pagina e la rende lato client.

### 2. Auto-SEO Dinamica
Basta aggiungere `description` o `otherSEO` alla dichiarazione della pagina. Il resolver porta i dati della pagina; `PageBaseComponent` ne scrive i tag Head, OpenGraph e i dati strutturati, anche nell'HTML dell'SSR.

### 3. Signals Nativo (zoneless)
Gestione dello stato locale e globale con l'API nativa `Signals` di Angular 22. Niente NgRx, niente boilerplate. I componenti sono OnPush (il default di Angular 22): lo stato che il template mostra sta in signal o input. Lo stato di un form reattivo non è un signal: `app-field-error` e `[appFieldError]` lo seguono da `control.events`, così il messaggio si aggiorna anche quando lo stato cambia fuori da un evento del template (validatore asincrono, `setErrors` dopo un `await`).

L'app è zoneless: non c'è `zone.js`, la change detection è guidata dai signal e dagli eventi gestiti da Angular (binding di template e `host`). Conseguenze pratiche:
- Aggiorna lo stato con i signal (`signal()`, `computed()`, `set/update`): la UI si rinfresca da sé.
- `setInterval`/`requestAnimationFrame` non innescano cicli: usa i timer del browser e aggiorna lo stato con i signal.
- Una callback di una libreria esterna che muta un campo non-signal va convertita in signal (o appoggiata a un signal), altrimenti la UI non reagisce.

### 4. Gestione Trasparente Privacy e Accessibilità
L'Engine inietta i meccanismi di base per l'Accessibilità (WCAG) e alcuni helper della shell già montati: un banner cookie integrato e un pulsante "torna su" (back-to-top) che compare dopo lo scroll. Non vanno istanziati né configurati.

### 5. Policy Pages Integrate
Le pagine legali le costruisce l'Engine sotto `/policy/*`, dagli slot della sezione `legal` di `site.ts` (uno per pagina standard, valorizzato con un `PageType` del progetto): Privacy obbligatoria, Cookie Policy obbligatoria se il sito usa cookie, PWA o login pubblico, le altre se il loro slot è valorizzato. Le frasi che dipendono dalle funzioni accese (dati di navigazione, posta, segnalazioni, statistiche, profilazione, Cookie Policy, Impegno o Dichiarazione di accessibilità, diritti e reclamo) sono testi dell'Engine e si aggiornano col merge; al progetto restano pochi Markdown in `src/assets/legal/<pagina>/` (l'introduzione e le finalità di login e modulo). Il `PolicyComponent` li mette in fila e chiude con la sezione dell'identità del sito (`GET /identity`, obbligatoria). Dettaglio in «Pagine legali (`legal`)».

### 6. Catalogo Design System (sempre in home)
Perché è utile: chi valuta l'aspetto di un sito (un designer, un Art Director) di norma dovrebbe leggere il codice o entrare con le credenziali demo per capire che faccia ha il sistema.
Cosa fa l'Engine: `app-style-guide` (`core/engine/components/style-guide/`) è un catalogo visivo dei componenti di base (colori, tipografia, bottoni, badge, alert, form) montato nella home, visibile senza login. Mostra l'estetica corrente, cioè il risultato del design system attivo (§«Design system e tema»), e non è un design system. Vive nell'Engine e non in `components/shared/**` (Dominio, vedi «Mappa del territorio»): sopravvive a un `setup.mjs` → "parti pulito" (eject), quando il resto della demo sparisce, ed è la sezione della home pensata per un pubblico non-dev. Le sue stringhe sono fisse in inglese nel template (nomi di classi, non contenuto multilingua): non passano da `basic` né da `addon`.

---

## 🗺️ Mappa del territorio: cosa è tuo, cosa è dell'Engine

Prima di scrivere una riga, tieni a mente una linea di confine. Ciò che vive sotto `src/app/core/engine/**` è l'Engine: lo consumi, non lo tocchi (così il motore si aggiorna dal template senza rimergiare a mano le tue modifiche). Il resto è del progetto figlio, con queste eccezioni: i preset condivisi di design system (`components/shared/design-systems/engine/`), gli stili `styles/engine/`, i cataloghi i18n `assets/i18n/basic.*.json` e i file di scaffold del template (il guscio `app.component.ts`/`.html`, `main.ts`, `app.config*.ts`: elenco completo nella tabella «Template vivo» di [AGENTS.md](../AGENTS.md)), dove al merge vince il template.

| Area | Di chi è | Cosa ci fai |
| :--- | :--- | :--- |
| `core/engine/**` | **Engine** (intoccabile) | Servizi, direttive, componenti shell, builder, server SSR, script di build, inclusa la libreria di componenti riusabili (`core/engine/components/**`: azione, contatto, social, `app-login-form`, `app-upload-form`, `app-markdown-editor`, footer, `app-icon`…). Lo consumi tramite token, signal e direttive, senza modificarlo. `app-user-nav` non è qui: è Dominio, vedi riga sotto |
| `components/shared/design-systems/engine/` | **Engine** (al merge vince il template) | Gli 8 preset condivisi di design system, pronti all'uso: si estendono con `extendDesignSystem` o si copiano in un file di progetto, senza modificarli (vedi «Preset di Design System: scegliere ed estendere») |
| `site.ts` | Tuo | Il DSL del sito: assembla `PageType` dai file di area (`pages/*.pages.ts`), pagine, shell, design system attivo. È il primo file da guardare |
| `nav.ts` | Tuo | Le voci di menu (navbar/footer), risolte a runtime da `ShellNavService` (Engine) tramite l'injection token `SHELL_NAV_RESOLVER`: lo implementi tu, l'Engine lo consuma |
| `app.component.ts` / `.html` | **Template** (scaffold: la **shell**, al merge vince il template) | Monta navbar, footer, cookie banner, fascia offline, back-to-top, pausa e smoke, e avvia `VersionCheckService.init()`. Non si modifica: un servizio sempre attivo di progetto (es. un handler di `NotificationStreamService`) va in un componente o servizio tuo. `<app-navbar>` resta figlio diretto di `app-root`: è l'host ad agganciarsi in cima con `navbar.fissa` |
| `components/shared/**` (tranne `design-systems/engine/`) | Tuo | I TUOI componenti riusabili, legati al dominio del progetto (una card di prodotto, un widget specifico), o un bottone/canale in più che estende una base dell'Engine. Esempi vivi: `login-form/` estende `BaseLoginFormComponent` (Engine) con uno username visibile, vedi «Personalizzare il Login»; `user-nav/` è il menu utente, collegato da `shell.menuUtente` in `site.ts` (nome e forma liberi), vedi «Componenti Pronti all'Uso»; `design-systems/example.design-system.ts` estende il preset `muro` con `extendDesignSystem` e una palette propria, vedi «Preset di Design System: scegliere ed estendere» |
| `core/services/**` | Tuo | `api.service.ts` (il client API che estendi con i tuoi endpoint), `auth.service.ts` (`AuthService`, la sessione tipizzata sul tuo `SessionInfo`), `consent-registry.ts` (`CONSENT_MAP`) |
| `core/dto/**` | Tuo | `session.dto.ts` allineato a mano al record C#; `auth.dto.ts` riesporta i tipi del login dell'Engine |
| `pages/**` | Tuo | Le schermate, ognuna estende `PageBaseComponent` |
| `styles/**` | Tuo (entry `styles.scss`) | Stili globali: parti da `styles.scss`, i tuoi partial in `styles/app/`. `styles/engine/` è dell'Engine e non si tocca |

`frontend/public/` non compare in tabella: è output di build (gitignored), rigenerato da `generate:statics` e dal build, mai scritto a mano.

Il confine non è arbitrario: `app.component.ts` (scaffold, fuori da `core/engine/**`) importa `FooterComponent` da `./core/engine/components/footer/...`, legge `ContestoSito.config.aspetto.smoke` e chiama `VersionCheckService`, cioè orchestra i pezzi dell'Engine montandoli nella shell, senza farne parte. Gli oggetti sotto `core/engine/**` non si modificano, si consumano (un `inject(...)`, una direttiva, un signal); il resto è codice di progetto da adattare al dominio. Quando un capitolo qui sotto dice "estendi" o "aggiungi un metodo", parla di file fuori da `core/engine/**`; quando dice "consuma" o "leggi il signal", parla dell'Engine.

---

## 📜 Le Regole del Gioco (cosa impone l'Engine)

### 1. Stabilità dei Riferimenti: `PageType`
Per ogni schermata aggiungi un identificatore a `PageType`, l'identità stabile della pagina, e usa sempre quell'ID nei link (mai l'URL), così il link resta valido anche cambiando il path. `PageType` è assemblato in `site.ts` dai file di area sotto `pages/`, uno per gruppo tematico (la demo ha `app.pages.ts`; gli ID delle pagine legali stanno direttamente in `site.ts`): ogni area resta un file breve e indipendente. Ogni area segue lo stesso pattern: un oggetto `as const` di ID stringa (prefissati per area, leggibili anche fuori da TypeScript, in query string o log) più l'array delle relative dichiarazioni pagina:
```typescript
// pages/blog.pages.ts
export const BlogPages = { List: 'blog.list', Post: 'blog.post' } as const;
export const blogPagesDecl: SitePageInput[] = [
    { path: 'blog', pageType: BlogPages.List, title: 'blogNav', component: () => import('./blog/list.component').then(m => m.ListComponent) },
];
```
```typescript
// site.ts
import { BlogPages, blogPagesDecl } from './pages/blog.pages';
export const PageType = { PrivacyPolicy: 'legal.privacy', /* … */ ...AppPages, ...BlogPages } as const;
export type PageType = (typeof PageType)[keyof typeof PageType];
// ...
pages: () => [...appPagesDecl, ...blogPagesDecl],
```
Una nuova area è un file più una riga di spread; una pagina in un'area esistente è un nuovo identificatore nell'oggetto dell'area più la sua dichiarazione.

### 2. Componenti Pagina vs Componenti UI
- **`pages/`**: le schermate. Ereditano da `PageBaseComponent` per avere API, traduttore, asset e notifiche senza iniezioni ridondanti.
- **`components/`**: pezzi di UI isolati. Ricevono dati tramite input.

### 3. Manipola il DOM in modo dichiarativo (compatibile con l'idratazione)
Usa binding dichiarativi (`[class.hidden]="!isVisible()"`) e Template Refs: l'accesso al DOM passa per Angular e resta valido anche in SSR.

Idratazione incrementale per le pagine lunghe: è di serie in Angular 22; nelle pagine lunghe basta avvolgere le sezioni sotto la piega in un blocco `@defer (hydrate on viewport)`:

```html
@defer (hydrate on viewport) {
    <section><!-- sezione pesante sotto la piega --></section>
} @placeholder {
    <!-- scheletro Bootstrap: appare nella navigazione client, mai in SSR -->
    <section class="card placeholder-glow" aria-hidden="true" style="min-height: 320px">
        <div class="card-body"><span class="placeholder col-6"></span></div>
    </section>
}
```

Comportamento:
- **Primo caricamento (SSR):** la sezione è nell'HTML (contenuto e SEO invariati), ma il browser la idrata quando entra nel viewport: meno JavaScript eseguito all'avvio.
- **Cambio pagina lato client (SPA):** il blocco carica `on idle`, mostrando per un attimo il `@placeholder`.
- I click su una sezione non ancora idratata non vanno persi: `withEventReplay()` li riconsegna a idratazione avvenuta.

La pagina demo `che-faccio` lo applica alle sezioni QR, Notifiche e Sistema.

Transizioni di pagina: i cambi pagina usano la View Transitions API del browser (`withViewTransitions()` nel router) come progressive enhancement: dissolvenza incrociata, con le parti uguali fra le due pagine (navbar, sfondo) ferme. Ogni pagina che estende `PageBaseComponent` riceve anche un fade-in d'ingresso del contenuto (`.page-fade`). Entrambe le decide il design system con `movimento` (§«Chrome del sito»): `'fermo'` le spegne tutte e due, e nessun ruolo di pagina riaccende il fade. Sotto `prefers-reduced-motion` non c'è animazione (`engine/base/_a11y.scss`, `_motion.scss`); i browser senza supporto cambiano pagina senza transizione.

### 4. CSS: Bootstrap First, Custom Se Necessario
Il progetto usa Bootstrap 5.3 come sistema di design principale: per layout, tipografia, form e componenti parti dalle classi Bootstrap, e tieni il CSS custom per ciò che Bootstrap non copre.

Cosa va nel template HTML (classi Bootstrap):
- Layout e spacing (`d-flex`, `align-items-center`, `mb-3`, `gap-2`, `p-4`): la scala di Bootstrap è la stessa dei token `--space-*` (sotto), quindi `.p-3` e `var(--space-3)` sono lo stesso gradino
- Tipografia (`fw-bold`, `text-body-secondary`, `small`, `h4`, `lead`): sotto il corpo esistono solo `.small` (`--fs-sm`) e `.text-xs` (`--fs-xs`)
- Form (`form-control`, `form-label`, `is-invalid`, `invalid-feedback`)
- Componenti (`card`, `alert`, `btn`, `spinner-border`, `badge`, `list-group`)
- Responsive (`col-md-6`, `d-none d-lg-block`)

Gli stili sono in SCSS, con un punto di partenza: `src/styles.scss`. Le fondamenta dell'Engine (Bootstrap compilato coi colori del design system, token, layout, accessibilità: `styles/engine/bootstrap.scss` e `styles/engine/base`) sono cablate dalla build (`angular.json → "styles"`) e caricate in ogni caso: non compaiono in `styles.scss` e non si rompono per sbaglio. A te restano `src/styles.scss` (l'entry), `src/styles/app/` (i tuoi partial, importati con `@use 'app/...'`) e lo strato opzionale dell'Engine. La scelta del font è del design system attivo (§«Font: tre ruoli e gli aggiuntivi, come i colori»).

In `styles.scss`:
- `@use 'engine/nav'`: strato opzionale dell'Engine per navbar/footer/dropdown. Per un menu con un tuo stile grafico, commenta questa riga e scrivi il tuo (es. in `styles/app/_nav.scss`): gli stili nav agiscono su classi globali (`.nav-link`, `.navbar .dropdown-menu`…) rese dal componente, e si ridipingono dai tuoi file. L'opt-out è a livello di CSS: il markup della navbar resta del componente Engine.
- I tuoi stili globali, gli override e le utility vanno in `styles.scss` o in partial sotto `styles/app/` importati da lì.

Riusare gli strumenti SCSS dell'Engine: grazie ai loadPaths (`angular.json → stylePreprocessorOptions.includePaths`), da qualsiasi `.scss` (globale o di componente) importi gli helper con un path stabile, senza catene `../../../`:
```scss
@use 'engine/base/lib' as lib;
@media (max-width: #{lib.$bp-md - 0.02px}) { /* mobile */ }  // breakpoint md condiviso
```
`lib` espone strumenti Sass (`$bp-sm`…`$bp-xxl`, la funzione `required()`), nessun CSS: importarlo non duplica nulla. Per i colori nei tuoi stili usi classi e variabili di Bootstrap (§«Usare il tema nel codice»).

Nota: `src/styles/engine/` è riservato all'Engine e si aggiorna dal template, non modificarlo; i CSS di terze parti (FontAwesome, SweetAlert2) stanno in `angular.json → "styles"`, non con `@import`.

Cosa va nel file `.scss` del componente (ciò che Bootstrap non esprime):
- Posizionamento fisso con `safe-area-inset` (cookie banner, back-to-top)
- Animazioni CSS (`@keyframes`, transizioni custom)
- Effetti visivi avanzati (glassmorphism con `backdrop-filter`, gradienti complessi)
- Varianti di colore via `color-mix()` sulle variabili del tema (`--bs-*`, `--color*`)
- Layout a griglia complesso (`grid-template-rows: 0fr → 1fr` per accordion)

**Token di misura: variabili, mai letterali.** Oltre ai colori, `base/_tokens.scss` definisce le misure del sistema. Un componente (dell'Engine o tuo) non sceglie un numero "a occhio": prende il gradino.

| Token | Valori | Per cosa |
| :--- | :--- | :--- |
| `--space-1` … `--space-5` | da `$spacers` (0.25 / 0.5 / 1 / 1.5 / 3rem) | Padding, gap, margini interni negli SCSS. Derivati in `bootstrap.scss` dalla mappa di Bootstrap, non ricopiati: `var(--space-3)` ≡ `.p-3` per costruzione. Nei template si usano le utility Bootstrap (`.p-N`, `.gap-N`, `.mb-5` fra sezioni) |
| `--densitaRespiro`, `--densitaRespiroLargo` | da `impaginazione.densita` (1rem / 1.5rem con `normale`) | Respiro interno del pannello e distacco fra chrome e contenuto, sotto e da md. Generati dal design system, come `--movimento*` |
| `--corpoInizio` | un respiro di `densita` (1rem, 1.5rem da md, con `normale`) | Distacco fra navbar e contenuto, uguale con o senza pannello; c'è solo nelle pagine con la navbar e senza apertura. Una pagina che vuole toccare la barra lo annulla con `margin-top: calc(-1 * var(--corpoInizio, 0px))` |
| `--altezzaUtile` | `100dvh` meno `--navOffset` | Altezza dello schermo sotto la navbar agganciata, per un blocco che la riempie (`min-height: var(--altezzaUtile)`). Se la navbar scorre via con la pagina (`navbar.fissa: false`, o sganciata da zoom e finestre basse) è la finestra intera |
| `--larghezzaShell` | da `impaginazione.larghezza` (80 / 90 / 100rem) | Larghezza massima dello shell: oltre, contenuto, navbar e footer si centrano. Senza pannello (`elevazione.pannello: 'superficie'`, o spento dal ruolo) `<main>` aggiunge ai lati anche il respiro interno del pannello: testo e breadcrumb partono alla stessa distanza dal bordo in entrambi i casi. Sotto la navbar no (`--corpoInizio`). Lo decide l'Engine (`_layout.scss`), non una classe nella shell |
| `.shell-line` | classe | La linea del contenuto per il chrome: il contenitore di navbar e footer. Logo, voci, colonne del footer partono e finiscono dove il contenuto, a ogni larghezza: il testo del foglio o della pagina su mobile, il bordo della card (o il testo senza pannello) da md, più il rientro di `larghezza` da lg, fino a `--larghezzaShell`. Legge il design system del sito (`--superficiPannello`, `--larghezzaColonne`) e la `larghezza` del ruolo della rotta, se la dichiara; non il pannello della pagina: la navbar non si sposta se un ruolo spegne il pannello |
| `--fs-xs`, `--fs-sm` | 0.75rem; da `$font-size-sm` (0.875rem) | Sotto il corpo due soli gradini: `--fs-sm` derivato da Bootstrap (`.small`, `.btn-sm`), `--fs-xs` il minimo (fine-print, contatori), mai sotto. Il corpo è `--bs-body-font-size` |
| `--lh-tight`, `--lh-relaxed` | da `$line-height-sm` (1.25); 1.65 | Interlinee oltre il corpo (`--bs-body-line-height`): stretta per titoli e controlli, larga per i testi lunghi |
| `--ls-wide` | 0.04em | Maiuscoletto di etichette e intestazioni |
| `--velatura`, `--velaturaForte` | 10%, 18% | Quanto colore del testo velare sul fondo, in `color-mix(in srgb, currentColor var(--velatura), transparent)`: `--velatura` al passaggio e al focus di una voce (menu, `<summary>`), `--velaturaForte` per la voce corrente e i fili di separazione. Segue il tono da sé, perché parte dal colore del testo |
| `lib.padding-area-sicura($y, $x, $fondo: true)`, `lib.barra-in-fondo` | mixin Sass (`@use 'engine/base/lib' as lib`) | Padding che non finisce sotto il notch o la barra dei gesti dei telefoni; la barra fissa in fondo di `.barra-fondo` e della fascia offline (posizione, area sicura, ombra), a cui si aggiungono livello z e fondo |
| `--touchTarget` | 2.75rem (44px) | Minimo di ogni controllo cliccabile da solo (WCAG 2.5.5). Eccezione: toolbar dense `.btn-sm` (2.5.8, 24px) |
| `--iconSize-sm/md/lg`, `--iconBadgeSize` | 1 / 1.25 / 1.5rem, = `--touchTarget` | Glifo in `.btn-sm` / in `.btn` / isolato; pastiglia di contatti e social |
| `--radiusSheet` | 1.25rem | Bottom-sheet mobile, convenzione di piattaforma. La pillola è `--bs-border-radius-pill` di Bootstrap; raggio e ombra delle superfici sollevate sono `--bs-border-radius-xl`/`--bs-box-shadow`, che il design system dà a Bootstrap |
| `--bs-box-shadow-sm`, `--shadowBarUp` | da `elevazione` | Ombre delle barre agganciate a un bordo (navbar verso il basso; footer, cookie bar e fascia offline verso l'alto, che Bootstrap non ha): stesso asse delle superfici sollevate, `piatta` le azzera quasi |

Nei template, Bootstrap prima di tutto: layout, griglie, spazi fra sezioni (`.mb-5`), colonne strette per un modulo (`.row.justify-content-center` + `.col-lg-6`), stringhe lunghe (`.text-break`). L'Engine aggiunge solo le poche utility che Bootstrap non ha:

| Classe | Cosa fa |
| :--- | :--- |
| `.btn-touch` | Bottone mai sotto `--touchTarget`, contenuto centrato con gap: bottoni icona, CTA a tutta larghezza dei form, chiusure |
| `.icon-sm` / `.icon-md` / `.icon-lg` | Taglia del glifo Font Awesome dal token |
| `.text-xs`, `.text-label` | Testo al gradino minimo (Bootstrap si ferma a `.small`); spaziatura del maiuscoletto |

z-index e ombre: variabili, mai letterali. `base/_tokens.scss` definisce la scala z-index del template (`--z-fab`, `--z-skip-link`, `--z-cdk-overlay`; `--z-cookie-banner` e gli altri livelli condivisi con Bootstrap sono derivati in `styles/engine/bootstrap.scss`), incastrata nei vuoti della scala Bootstrap così i widget persistenti restano sotto offcanvas e modali (che devono coprirli). Un nuovo elemento fisso usa una di queste variabili o ne aggiunge una alla scala, e resta coerente con l'ordine di sovrapposizione di Bootstrap. Stesso principio per le ombre di elevazione: `--bs-box-shadow` / `--bs-box-shadow-lg` (dal campo `elevazione` del design system, nella scala di Bootstrap), che valgono anche per il pannello contenuti.

Componenti senza CSS: il file `.scss` di un componente nasce quando serve qualcosa fra i casi sopra. Il footer, ad esempio, è fatto di classi Bootstrap nel template e non ne ha uno.

---

## 🧩 Punti di personalizzazione (estendere l'Engine senza toccarlo)

Ciò che un progetto figlio configura per fare suo il sito senza modificare l'Engine (`core/engine/**` resta intatto), raggruppato per area. Ogni paragrafo dice in breve come si attiva un seam e rimanda (vedi «…») alla sezione di dettaglio in questa pagina.

### Pagine & rotte (`pages/*.pages.ts` + `site.ts`)

Le pagine vivono nei file di area `pages/*.pages.ts` (uno per gruppo tematico, es. `app.pages.ts`): ogni area dichiara i propri ID `PageType` (stringhe prefissate, es. `app.home`) e le proprie dichiarazioni di pagina. Ciò che riguarda la singola pagina va lì, non in `site.ts`, che assembla le aree con uno spread e tiene la configurazione a livello di sito:

| Vive nel file di area (`pages/*.pages.ts`), per pagina | Vive in `site.ts`, a livello di sito |
| :--- | :--- |
| `path`, `pageType`, `title`, `component` (lazy) | `slot: { home, login }` (brand link, redirect auth) |
| `requiresAuth` (guard + SSR off), `renderMode` | `legal` (quali pagine legali esistono) |
| `layout` (il `role`: CHE COSA è la pagina) | `shell`: `designSystem` (tono, colori, navbar/footer/pannello e il comportamento per ruolo via `ruoloPagina`), `apertura`, `menuUtente`, `showNotifications`, `prefetch` |
| `description`, `otherSEO` (`ogImage`, `ogType`, `structuredData`, `noindex`) | `isWebApp`, `configSEO` (i default SEO del sito: `jsonld`, `formatBrowserTitle`, `dynamicSitemapCache`; l'aspetto dell'og:image, foto senza scritte comprese, sta nel gruppo `og` del design system) |
| `children` (gruppo di menu annidato, es. le `/policy/*` dell'Engine) o `externalUrl` (link esterno) | `errore` (suggerimenti, pagina), `aggiornamento`, `backend` (`blobUrl`) |
| `enabled: false` (spegne la pagina ovunque in un colpo: rotta, menu, sitemap, padre incluso) | `pages`, la riga che tocca le aree, fatta di spread: `pages: () => [...appPagesDecl]` |

`children` (rotta annidata) non è `addGroup` (voce di menu annidata): sono due nidificazioni diverse, non intercambiabili. `children` in un file di area genera una vera route Angular contenitore: il nodo padre non ha `pageType` né `component` (esiste per il path condiviso), e i figli sono pagine reali sotto quel prefisso; così l'Engine costruisce `/policy/privacy`, `/policy/cookie`, ecc. `addGroup` (vedi «Navigazione Multilivello») invece non tocca il routing: raggruppa voci già esistenti sotto un dropdown/accordion nel menu, e le pagine restano ai loro path. Un esempio di `children`:
```typescript
// pages/blog.pages.ts — /blog è un contenitore, /blog e /blog/:slug sono pagine reali sotto di lui
export const BlogPages = { List: 'blog.list', Post: 'blog.post' } as const;
export const blogPagesDecl: SitePageInput[] = [
  {
    path: 'blog', title: 'blogNav', // nodo contenitore: niente pageType né component qui
    children: [
      { path: '', pageType: BlogPages.List, title: 'blogListNav', component: () => import('./blog/list.component').then(m => m.ListComponent) },
      { path: ':slug', pageType: BlogPages.Post, title: 'blogPostNav', component: () => import('./blog/post.component').then(m => m.PostComponent) },
    ],
  },
];
```

I link interni puntano al `PageType`, mai al path: rinominare un path è una riga nella dichiarazione (menu, footer e link continuano a funzionare), rimuovere un ID fa segnalare a TypeScript ogni punto che lo usa ancora, e gli ID restano leggibili anche fuori dal codice: query string (`?returnPageType=…`), log, messaggi d'errore del builder.

Con più lingue configurate, ogni pagina ha una variante-URL per lingua (lingua default non prefissata, le altre sì: vedi «Internazionalizzazione (i18n)» → «Lingua nell'URL»). Il `path` dichiarato nel file di area è lo stesso segmento sotto ogni prefisso (stringa, il caso di default) oppure un segmento diverso per lingua (`{ it: 'chi-siamo', en: 'about-us' }` → `/chi-siamo` e `/en/about-us`); una lingua del sito senza una propria chiave ricade sul segmento della lingua di default. Link interni, sitemap/hreflang e il selettore lingua in navbar seguono da sé il `PageType`, nessun altro punto da toccare. Vedi «Developer Journey», «Opzioni Avanzate di `site.ts`», «Navigazione Multilivello», «Ruoli di Pagina (`layout.role`)», «Pagine legali (`legal`)». Ricetta rapida: [AGENTS.md](../AGENTS.md#aggiungere-una-pagina).

### Dati a una pagina

Per passare qualcosa a una pagina ci sono quattro canali, tutti letti come input per nome: `data` statico, parametro di rotta `:x`, query `?x=` e il resolver. Per avere il contenuto già al primo render dichiara un `contentLoader` sulla pagina (`pages/*.pages.ts`, stesso posto di `dynamicParams`): il `ContentResolver` dell'Engine resta generico, non lo tocchi. La configurazione libera di progetto si legge con `inject(APP_CUSTOM)` (la sezione `Custom`), la configurazione risolta del sito con `inject(SITE_CONFIG)`. Vedi «Passare Dati a una Pagina», «Configurazione di progetto (`Custom`)», «Usare il tema nel codice» (per `SITE_CONFIG`). Ricetta rapida (tipi generati per `global-settings.json`): [AGENTS.md](../AGENTS.md#leggere-global-settingsjson-tipizzato).

### Aspetto & i18n

Il colore del brand (`colori.brand`, letto nel codice come `ContestoSito.config.aspetto.colori.brand`) e il resto dell'aspetto li decide il design system attivo (`shell.designSystem`), compilato nel CSS in build. Per validare un contrasto c'è `calcContrastRatio()` in `core/engine/utils/color.ts` (modello WCAG 2.1). Le stringhe del progetto e le sovrascritture vanno in `addon.{lang}.json`, che ha la precedenza su `basic` (Engine, mai toccato); la lingua si cambia navigando alla rotta dell'altra lingua, come fa il selettore della navbar. Vedi «Design system e tema», «Usare il tema nel codice», «Internazionalizzazione (i18n)», «Lingua a Runtime».

### Servizi & componenti

Estendi il client API aggiungendo path e metodo pubblico in `api.service.ts` (con `{ silent: true }` per gestire l'errore con una UI tua); accendi le notifiche realtime con il campanellino via `shell: { showNotifications: true }`; registri un cookie o una voce di Web Storage aggiungendo una riga a `CONSENT_MAP`; adatti il DTO di sessione in `core/dto/session.dto.ts` (allineato a mano al record C#); i DTO del login sono dell'Engine. Ricette rapide: [AGENTS.md](../AGENTS.md#aggiungere-un-endpoint-al-client) (endpoint), [AGENTS.md](../AGENTS.md#persistere-dati-lato-client-cookie-web-storage-consenso) (cookie/Web Storage).

Per comporre le UI riusi le direttive dichiarative (`[appPage]` per i link interni, `[appImgRender]`/`[appQrContent]` per immagini e QR generati, `[appContextMenu]` per i menu contestuali), la pipe `markdown` (sanitizzata), l'editor `app-markdown-editor` e i componenti pronti (`app-link-badge` e le famiglie azione/contatto). Per una modale di progetto c'è `notify.modal()` (Modal di Bootstrap: focus trap, Escape, backdrop e `canClose`, stesso `NotificationService` di messaggi e toast; con `title` disegna da sé l'intestazione e la X di chiusura e con `actions` il piè coi pulsanti, descritti come le voci di un menu contestuale: così tutte le modali sono uguali; con intestazione e piè del servizio il corpo scorre e i pulsanti restano in basso (`scrollable: false` per toglierlo); `key` impedisce due istanze, `owner` la chiude con il componente che l'ha aperta, `afterClosed` dice come si è chiusa), per le modifiche non salvate `LeaveGuardService` (consultato dal `canDeactivate` di ogni pagina e da `beforeunload`), per il tempo relativo `formatter.relativeTime`, per le animazioni JS `injectPrefersReducedMotion()`, per le mappe `ContactUrl.maps`, per le card che si sollevano la classe `lift-on-hover`. La PWA si attiva con `isWebApp`. Vedi «Aggiungere un Endpoint», «Errori Silenziosi per UI Custom», «NotificationStreamService», «Aggiungere voci in `CONSENT_MAP`», «DTO di Sessione e Login», «`[appPage]`», «Directive di Rendering Dichiarativo», «Editor Markdown», «Componenti di Azione», «Componenti di Contatto».

### Bundling & build (`angular.json`)

Il peso del bundle si regola con `budgets` (soglie warning/errore, già gate di `ng build`), la whitelist `allowedCommonJsDependencies` per librerie di terze parti senza ESM, e gli array `styles`/`scripts`/`assets` per CSS/JS/file globali. Il code-splitting per pagina è automatico (`component: () => import(...)`); per un SDK pesante applichi lo stesso `import()` dinamico a mano, dentro il componente che lo usa. Vedi «Bundling frontend: budget, code-splitting e i confini del builder».

---

## 🛠️ Developer Journey: Aggiungere una Pagina

Per una nuova schermata, segui questo workflow per mantenere integro e type-safe il routing dell'Engine:

1. **Registrare l'identità:** aggiungi un nuovo `PageType` nel file della sua area (`src/app/pages/*.pages.ts`); una nuova area è un nuovo file dello stesso pattern, assemblato in `src/app/site.ts`.
2. **Dichiarare la rotta:** aggiungi la dichiarazione della pagina nell'array del suo file di area (path, SEO ed eventuali guardie); `site.ts` resta invariato se l'area esiste già.
3. **Scrivere il componente:** il componente in `pages/` estende `PageBaseComponent` per ereditare i servizi dell'Engine (api, traduzioni, asset, notify e meta-tag automatici).
4. **Proteggere la pagina (opzionale):** `requiresAuth: true` nella dichiarazione della pagina (nel suo file di area) demanda all'Engine il controllo auth e il redirect.
5. **Linkare in sicurezza:** la direttiva `[appPage]="PageType.MioNuovoComponente"` nell'HTML delega al framework il calcolo della rotta.
6. **Caricare dati prima del render (opzionale):** per dati SEO-critici pronti al primo render, dichiara un `contentLoader` sulla pagina (stesso posto di `dynamicParams`, in `pages/*.pages.ts`): il `ContentResolver` dell'Engine resta generico, non lo tocchi.

> Gli snippet di codice e i pattern implementativi (le "ricette") sono in `AGENTS.md` alla radice.

#### `PageBaseComponent`: cosa eredita gratis

Estendere `PageBaseComponent<T>` dà l'accesso rapido ai servizi (`api`, `translate`, `asset`, `notify`) e due comportamenti automatici che non vanno riscritti nel componente figlio.

- SEO allineata, senza chiamare `PageMetaService` a mano: un `effect()` interno alla base aggiorna title, description e og:image a ogni cambio del contenuto risolto, incluso il cambio lingua. I meta si dichiarano nella pagina e nel `contentLoader`; l'Engine li riapplica da sé.
- Un solo caricamento per pagina: il contenuto arriva dal resolver del router (`contentByResolve`) in SSR, all'idratazione e a ogni navigazione. Il cambio lingua naviga alla rotta dell'altra lingua e il cambio di un parametro fa rieseguire il resolver: nessun ricaricamento a parte nel componente. Le GET fatte in SSR passano al browser col transfer cache di `HttpClient`, i testi legali letti da disco con `TransferState`: all'idratazione non si riscaricano.

Gli input che la base legge per te (`pageType`, `lang`, `contentByResolve`) sono `protected`: li consumi dentro il componente (es. via `pageContent()`), non li ridichiari.

Per l'URL canonico della pagina corrente (condivisioni, link assoluti, `<link rel="canonical">` custom) chiama `this.getCurrentUrl(): string`. È un wrapper che la base espone al figlio: interroga `PageMetaService`, che resta `private` all'Engine, e il componente ottiene "dove si è" senza dipendere dal servizio meta né poterne alterare lo stato.

---

## 🔐 Sistema di Autenticazione (JWT)

**Scadenza della sessione.** Il JWT ha una durata (`Security.Token.ExpirationSeconds`): il cookie scade con lui e allo scadere `SessionStateService` toglie lo stato della sessione. `SessionExpiryNoticeService` (Engine, attivato da `app.config.ts`) la rende visibile: due minuti prima un avviso con il pulsante **«Resta connesso»** (WCAG 2.2.1: il limite di tempo lo prolunga l'utente), che chiama `POST /session/refresh` (`SessionRefreshService`) e mette nel cookie un token nuovo, stessi dati e nuova scadenza; il toast resta finché non si sceglie. Prolungare è un'azione semplice anche da tastiera: all'apertura dell'avviso il focus va su «Resta connesso» (Invio prolunga, Escape chiude), e alla chiusura torna dov'era; se il rinnovo non riesce il focus resta sul pulsante, per riprovare. Il rinnovo ha un tetto, `ExpirationSeconds + 10 × (ExpirationSeconds − 120 s)` (al massimo 20 ore) dal login (8 ore e 50 con i 50 minuti di serie, almeno dieci proroghe complete, non configurabile: segue la durata del token): oltre, il backend risponde `403` e l'avviso dice di salvare e accedere di nuovo. Alla scadenza un toast e, se la pagina corrente è `requiresAuth`, lo stesso redirect al login del guard, con `returnUrl` (si torna alla pagina, parametri compresi). Una sessione che il server respinge (`401` su una chiamata partita da loggati: sessione revocata da `DELETE /me/data` o da un logout con effetto sul server) vale come una scadenza: `apiErrorInterceptor` la toglie con `SessionStateService.clear('rejected')`, e seguono lo stesso toast e lo stesso ritorno al login. In quel caso la modale d'errore 401 non compare: l'avviso di scadenza basta, anche per le altre chiamate in volo respinte subito dopo. Un logout voluto non produce niente; con una vita residua sotto i due minuti l'avviso è saltato. Testi `sessioneScadeTraAvviso` (con `{0}` = minuti), `sessioneProlunga`, `sessioneProlungata`, `sessioneNonProlungabile`, `sessioneProlungaErrore`, `sessioneScadutaAvviso`.

Il login è opzionale e si accende in `Features` di `global-settings.json` (letto a compilazione e scritto in `environment.features`), con `Security.Token.SecretKey` (`global-settings.local.json`) come requisito:
- `Features.Login`: login riservato agli amministratori. La pagina esiste ma non è linkata in navbar, e la Privacy Policy non ne parla.
- `Features.PublicLogin`: login pubblico, con link in navbar e parte `login` nella Privacy Policy. Vince su `Login`, che non serve accendere.
- Entrambi spenti: lo slot `slot.login` vale come assente e la pagina di login non viene generata, anche con la chiave presente.
- Login acceso senza `slot.login` in `site.ts` = errore al build. `Features` va scritto esattamente come da schema (chiavi note, valori `true`/`false`, mai nel `.local`): altrimenti il build si ferma.

La pagina di login è `noindex` e fuori dalla sitemap di default; `otherSEO: { noindex: false }` sulla sua dichiarazione la riporta nell'indice.

**Ritorno dopo il login.** `authGuard` rimanda al login con `?returnUrl=` (l'indirizzo richiesto, parametri compresi, in base64url: `returnUrlParam`/`decodeReturnUrl`, al più 4000 caratteri) e `returnPageType`; la direttiva `appLoginLink` (`<a appLoginLink class="…">Accedi</a>`) mette lo stesso `returnUrl` da qualunque link (senza `returnPageType`): la usa la voce «Accedi» della navbar (`app-user-nav`), così da ogni pagina dopo l'accesso si torna lì, e un'azione che chi non è loggato non vede («Modifica»). Sul login mette `aria-current="page"`; `#l="appLoginLink"` espone `onLoginPage()` per le classi dello stato attivo. La pagina di login di Dominio chiude con una riga: `await router.navigateByUrl(loginReturnTarget(route.snapshot.queryParamMap, translate.currentLang(), fallback))` (`core/engine/login-return.ts`). Ordine: `returnUrl`, poi `returnPageType` (scartato se il percorso ha un segmento `:param`), poi `fallback` (di serie la home della lingua corrente). `validReturnUrl` accetta solo indirizzi interni (una sola `/` iniziale, niente spazi né `\`, non la pagina di login stessa): un `//altro.it` o un `https://…` codificato vale `null`, nessun open redirect.

**Pagine per ruolo.** `requiresRole: 'admin'` (o `['admin', 'editor']`, basta uno) accanto a `requiresAuth` nella dichiarazione della pagina: implica il login e SSR spento; chi è loggato senza il ruolo va a `/error/403`. Su una pagina contenitore vale per l'intero sottoalbero. I ruoli sono `roles` nel payload di sessione (`SessionInfo.roles`, un array: gli stessi che `AuthController` emette come claim di ruolo; una stringa non vale nessun ruolo). Il guard è chiuso nel dubbio: `requiresRole` malformato → 403. Con padre e figlio che dichiarano ruoli diversi servono entrambi. Il guard evita solo di mostrare una pagina che le sue chiamate rifiuterebbero: la protezione vera è `[Authorize(Roles = "admin")]` nel backend. Nel menu, la voce di una pagina con `requiresRole` compare solo a chi ha il ruolo (§«Ruoli» sotto).

Sul frontend serve:

```typescript
// site.ts → quale pagina è il login (redirect auth); se esiste e se è in navbar lo decide Features
slot: { home: PageType.Home, login: PageType.Login },
```

### Proteggere una Pagina

Nella dichiarazione della pagina (`pages/*.pages.ts`) imposta `requiresAuth: true`. L'Engine aggiunge `renderMode: 'client'` (niente SSR per quella pagina) e attiva l'auth guard. Finché il browser non ha l'app si vede la rotella che `index.html` tiene dentro `<app-root>`, nei colori del tema.

Cosa fa il guard con un utente non loggato (`authGuard` in `core/engine/route-guards.ts`): se in `site.ts` c'è `slot.login`, redirige lì (nella lingua della pagina chiesta) con i query param `returnUrl` (l'indirizzo chiesto, vedi «Ritorno dopo il login»), `returnPageType` (la pagina di partenza, ripiego) e `reason=auth` (la pagina di login mostra un avviso inline invece di una modale). Senza `slot.login`, resta sulla pagina corrente e mostra la modale di errore 401.

```typescript
// pages/app.pages.ts
export const appPagesDecl: SitePageInput[] = [
    {
        path: 'area-riservata',
        pageType: AppPages.AreaRiservata,
        title: 'areaRiservataNav',
        requiresAuth: true,
        component: () => import('./area-riservata/area-riservata.component').then(m => m.AreaRiservataComponent)
    }
];
```

Su una pagina contenitore `requiresAuth: true` vale per tutti i figli. Un figlio dichiarato `requiresAuth: false` sotto un contenitore riservato ferma il build: resterebbe dietro il guard del padre, ma reso dal server, in sitemap e indicizzabile. Lo si sposta fuori dal contenitore, o si toglie `requiresAuth` dal figlio.

> Il menu segue la pagina: un `addPage(PageType.AreaRiservata)` in `nav.ts` (header e footer) compare solo a chi è loggato, e una pagina con `requiresRole` solo a chi ha il ruolo. Per mostrare a tutti una pagina `requiresAuth` (chi clicca finisce al login) si scrive `addPage(…, { authOnly: false })`; una pagina con `requiresRole` resta nascosta a chi non ha il ruolo, perché chi clicca finirebbe su un 403. `addLink` e `addGroup` accettano le stesse opzioni (`authOnly`, `requiresRole`) per una voce che non è una pagina. Il filtro è comodità, non sicurezza: il controllo vero resta il guard e, soprattutto, il backend.

### Ruoli

I ruoli stanno in `roles` del payload di sessione (`SessionInfo.Roles` nel backend), confrontati esatti, maiuscole comprese, come `[Authorize(Roles = …)]`. Per non scriverli due volte con due grafie, il progetto li tiene in costanti allineate a mano: `Ruoli` in `core/dto/session.dto.ts` e in `backend/Models/Ruoli.cs`.

```typescript
{ path: 'admin', pageType: AppPages.Admin, title: 'admin', requiresRole: Ruoli.Admin, component: … }   // guard + menu
protected readonly isAdmin = injectHasRole(Ruoli.Admin);   // Signal<boolean>, in un injection context
@if (isAdmin()) { <button …>Elimina</button> }
```

`injectHasRole` da `core/engine/services/auth.service.ts` resta `false` fino all'idratazione: la sessione sta nel browser, il server non la conosce, e un bottone che compare nel markup del server per poi sparire romperebbe l'idratazione. `EngineAuthService.hasRole(…)` è la stessa domanda, non legata all'idratazione, per il codice che gira già nel browser (un click, un effetto).

### Leggere la Sessione in una Pagina

`AuthService` (Dominio, `core/services/auth.service.ts`) è una riga: estende `EngineAuthService<SessionInfo>`, che fa il lavoro (login, logout, ripristino all'avvio) e lo tipizza sul tuo payload. L'Engine non lo importa: guard, footer e navbar leggono `SessionStateService`, il form di login e `appLogout` chiedono `EngineAuthService` e ricevono questa stessa istanza (la collega `app.config.ts`), quindi un metodo ridefinito qui vale ovunque. Espone segnali reattivi:

```typescript
readonly auth = inject(AuthService);

// Reattivo: true/false a login/logout
this.auth.isLoggedIn

// Payload di sessione tipizzato (null se non loggati)
this.auth.session() // → SessionInfo | null
this.auth.session()?.displayName
this.auth.session()?.roles
```

### DTO di Sessione e Login (di proprietà del progetto)

I contratti di autenticazione vivono fuori da `core/engine/**` (`src/app/core/dto/`) e sono del progetto figlio: li adatti al tuo dominio.

| DTO | File | Cos'è |
| :--- | :--- | :--- |
| `SessionInfo` | `core/dto/session.dto.ts` | Payload del claim `session` del JWT. Il browser non legge il token (sta nel cookie HttpOnly): il payload arriva nel `SessionState` di login, rinnovo e `GET /session`, lo tiene `SessionStateService` e lo leggi da `AuthService.session()`. Corrisponde al record C# `SessionInfo` (`backend/Models/SessionInfo.cs`): i due vanno tenuti in sincronia **a mano** (niente codegen). |
| `LoginRequest` / `SessionState` | `core/engine/dto/auth.dto.ts` (Engine), riesportati da `core/dto/auth.dto.ts` | Body del login (`POST /auth/login`) e risposta di login e rinnovo (payload di sessione e scadenza; il token resta nel cookie): la forma la fissa l'Engine, che invia e legge. |

Aggiungere un campo al profilo di sessione (es. `brandColor`) è un'unica modifica coordinata: il campo nel record C# e lo stesso campo qui in `SessionInfo`.

### Componenti Pronti all'Uso

| Componente | Selector | Ruolo |
| :--- | :--- | :--- |
| `LoginFormComponent` (Engine, `core/engine/components/login-form/`) | `app-login-form` | Form riusabile (username fisso e nascosto, campo password); emette `(loggedIn)` al successo. Non cambia pagina da sé. |
| `UserNavComponent` (**Dominio**, `components/shared/user-nav/`) | `app-user-nav` | Area utente nella navbar, collegata da `shell.menuUtente` in `site.ts` e composta con `AuthService`, `injectHasRole`, `appLoginLink`, `appLogout`. Nella demo «Accedi» da visitatore e, da loggati, un menu a tendina col nome e il ruolo e sotto «Esci». |
| `UploadFormComponent` | `app-upload-form` | Componente "dumb" per drag-and-drop e selezione file (anche multipla via `[multiple]`). Emette `File[]` nativi e lascia la chiamata API al componente genitore. |
| `MarkdownEditorComponent` (Engine, `core/engine/components/markdown-editor/`) | `app-markdown-editor` | Campo di form per contenuti resi da `MarkdownPipe`: barra con scorciatoie, scrittura colorata dallo stesso lexer, anteprima reale. Dettaglio in «Editor Markdown». |
| `FieldErrorDirective` (Engine, `core/engine/directives/field-error.directive.ts`) | `[appFieldError]="id-errore"` | Su un campo di form: `.is-invalid`, `aria-invalid` e `aria-describedby` verso il messaggio, insieme e solo a campo toccato (o form inviato con `markAllAsTouched`). `[appFieldHint]` aggiunge l'id di un testo d'aiuto sempre letto. Il messaggio lo mostra `app-field-error`, con la stessa condizione (`touched && invalid`). |
| `BusyIconComponent` (Engine) | `app-busy-icon` | Glifo di un bottone che diventa spinner nello stesso box (il bottone non cambia misura). Il bottone porta `[disabled]` e `[attr.aria-busy]`: è il pattern di ogni azione asincrona (bottoni azione, login, upload). |
| `EmptyStateComponent` (Engine) | `app-empty-state` | Lista, ricerca o filtro senza risultati: icona, messaggio (`titleKey`), spiegazione (`descriptionKey`) e un'azione proiettata per uscirne. `[compact]` dentro dropdown e card piccole. |
| `MotionPauseComponent` (Engine, `core/engine/components/motion-pause/`) | `app-motion-pause` | Pulsante pausa/riprendi dello smoke (WCAG 2.2.2), sopra quello dei cookie; `sticky-bottom` fra `<main>` e footer, quindi si ferma da solo dove il footer inizia; sotto md e nelle finestre bassissime non flotta, per non coprire il contenuto, e sta solo lì. La shell lo monta solo dove lo smoke si vede; nascosto col banner dei cookie aperto, con `prefers-reduced-motion`, con `movimento: 'fermo'` (lo smoke è un fotogramma immobile) e con le preferenze che tolgono lo smoke (contrasto elevato, colori forzati, meno trasparenze). Nessuna configurazione. |
| `MotionToggleComponent` (Engine, `core/engine/components/motion-toggle/`) | `app-motion-toggle` | Interruttore «Animazione di sfondo» (WCAG 2.2.2): ferma o riprende l'effetto smoke e ricorda la scelta sul dispositivo (`AppearanceService.setSmokePaused`). **Non compare se il design system non accende lo smoke, se nessuna pagina lo mostra, con `movimento: 'fermo'` e con le preferenze che lo tolgono** (contrasto elevato, colori forzati, meno trasparenze): lo si mette dove serve (impostazioni, `addCustom` del footer) senza `@if`, e un sito senza effetto non ha un controllo che non fa niente. `[hint]="false"` toglie il testo d'aiuto. |
| `SiteMapComponent` (Engine, `core/engine/components/site-map/`) | `app-site-map` | Mappa del sito in HTML (WCAG 2.4.5): l'elenco delle pagine pubbliche nella lingua corrente, anche fuori indice (`getSiteMapPages()`; riservate, login, rotte con `:param` e pagine con `inSiteMap: false` no; una pagina nuova compare da sola). **L'Engine la monta già da sé** come pagina e link nella fascia delle policy del footer (`legal.siteMap: false` la spegne): il componente serve solo a chi la vuole dentro una pagina sua. |
| `LoadingComponent` (Engine) | `app-loading` | Blocco di contenuto in attesa (`[loading]`): spinner con `role="status"`, poi il contenuto proiettato. Per un bottone si usa `BusyIconComponent`. |
| `ImgFallbackDirective` (Engine) | `img[appImgFallback]` | Per un `<img>` con `src` diretto: segnaposto neutro se il file non si carica (`[appAsset]` lo fa già da sé). Un'immagine decorativa (`alt=""`) invece sparisce. |
| `OfflineBannerComponent` (Engine) | `app-offline-banner` | Fascia fissa in fondo allo schermo quando la rete del browser cade ("Sei offline…"), che diventa "Connessione ripristinata" per pochi secondi al ritorno; `role="status"`, annunciata senza interrompere. Distinta dall'errore API (backend giù ≠ telefono senza rete). Finché è visibile conta nella somma `--bottomBarOffset` su `<html>` (`BottomBarsService`), che i FAB (torna su, cookie) aggiungono al loro `bottom` per non finire coperti. Una barra tua fissa in fondo (un carrello, un totale) fa lo stesso con `appBarraFondo` (sotto). Montata dalla shell accanto al cookie banner; testi `offlineAvviso`/`offlineRipristinato`, sovrascrivibili in `addon.<lang>.json`. |
| `BarraFondoDirective` (Engine, `core/engine/directives/bottom-bar.directive.ts`) | `[appBarraFondo]` | Una barra fissa in fondo allo schermo: la classe `barra-fondo` (fissa, area sicura dei telefoni, fondo del tema, ombra verso l'alto, nascosta in stampa) e la sua altezza nella somma `--bottomBarOffset`, così i FAB e lo `scroll-padding` del focus le restano sopra. Più barre si sommano. `<div appBarraFondo>…</div>` |
| `NuovaSchedaDirective` (Engine, `core/engine/directives/new-tab.directive.ts`) | `a[appNuovaScheda]` | Un link verso fuori che apre una nuova scheda: `target="_blank"`, `rel="noopener noreferrer"` e in coda il testo nascosto «(si apre in una nuova scheda)» per chi usa uno screen reader. Con un valore (`[appNuovaScheda]="cond"`) decide link per link. La usano `app-nav-link`, `app-link-badge`, l'embed e le pagine legali; `[appPage]` fa lo stesso da sé sulle pagine esterne. `<a [href]="url" appNuovaScheda>Sito del fornitore</a>` |
| `.velo-sfondo` (classe, Engine) | — | Un testo sopra l'effetto smoke o un'immagine: un velo del colore di fondo del tema dietro al solo testo, che resta leggibile senza spegnere l'effetto. Sopra lo smoke copre quanto calcola il build per quello smoke, nel tono corrente: testo, titoli, testo attenuato, link e testi nei colori d'accento restano a 4.5:1 anche dove le nuvole sono più fitte (`--tone-velo`), e durante un cambio di pagina tiene la copertura più alta finché lo smoke vecchio svanisce. Altrove copre il 75%. `--veloSfondo` lo fissa a mano. In `forced-colors` diventa il fondo di sistema. `<h1><span class="velo-sfondo px-2">Titolo</span></h1>` |
| `.testo-righe` (classe, Engine) | — | Testo semplice scritto dalle persone (note, descrizioni, condizioni): gli a capo di chi l'ha scritto restano (`white-space: pre-line`). Per un testo con formattazione, la pipe `markdown`. `<p class="testo-righe">{{ nota }}</p>` |
| `.ultimo-a-filo` (classe, Engine) | — | Contenuto che non si scrive a mano (pipe `markdown`, `ng-content`) dentro un riquadro: l'ultimo blocco non lascia il suo margine sotto, dove su un HTML scritto a mano basterebbe `mb-0`. `<div class="ultimo-a-filo" [innerHTML]="descrizione | markdown"></div>` |
| `.apribile` / `.freccia-apri` (classi, Engine) | — | Un `<details>` con la freccia che gira all'apertura al posto del marcatore del browser, ferma con "meno movimento". Una freccia in giù si capovolge, una verso destra (`fa-chevron-right`) scende. `<details class="apribile"><summary>Altro <i class="freccia-apri fa-solid fa-chevron-down" aria-hidden="true"></i></summary>…</details>` |
| `NavProgressComponent` (Engine) | `app-nav-progress` | Filo di avanzamento di 3px sotto la navbar mentre una navigazione carica la pagina nuova (i contenuti si risolvono prima del cambio pagina: senza, un click su un'API lenta sembra non fare niente). Compare solo oltre 150ms, indeterminato, si completa a fine navigazione; `aria-busy` su `<main>` nel frattempo; fermo con `prefers-reduced-motion`. Montato dalla shell dopo la navbar. |

### Menu utente (`shell.menuUtente`)

Il menu utente è un componente di Dominio, con il markup che il progetto vuole. Lo compone con pezzi dell'Engine, gli stessi in ogni sito, senza ereditare niente: le direttive per le azioni. La navbar lo carica da `site.ts` nel browser, dopo il primo disegno: non c'è una versione del server da idratare, quindi la sessione si legge direttamente da `AuthService` (`isLoggedIn()`, `session()`), e non lo importa per percorso. Con il login acceso è obbligatorio: senza, il build si ferma (chi entra non avrebbe come uscire).

```typescript
// site.ts
shell: {
    menuUtente: () => import('./components/shared/user-nav/user-nav.component').then(m => m.UserNavComponent),
},
```

| Pezzo (Engine) | Cos'è |
| :--- | :--- |
| `appLoginLink` | Il link «Accedi», col ritorno alla pagina in cui si è |
| `appLogout` | «Esci»: conferma, logout (anche sul server), la rotta ricaricata perché i guard la rivalutino |

Il menu a tendina della demo è suo: un `signal` per l'apertura e `injectDismiss` (Escape, click fuori, focus di ritorno) con il markup dei dropdown della navbar (`.dropdown`, `.nav-dropdown-toggle`, `.dropdown-menu`, `.dropdown-item`), così stili e comportamento sul telefono sono quelli degli altri menu. Le direttive chiudono da sé il menu mobile.

### Cambio password

Non è dell'Engine: dipende da come sono fatti gli account (un account solo, nessuna mail per il recupero, un provider esterno). Chi lo vuole scrive endpoint e modale nel progetto, con `notify.modal` per la modale e la sottoclasse `AuthService` che salva lo stato di sessione restituito (`this.sessionState.store`): ricetta «Cambio password» in [AGENTS.md](../AGENTS.md).

### Personalizzare il Login: `BaseLoginFormComponent`

`LoginFormComponent` (Engine) non è un blocco monolitico: la logica (form, validazione, chiamata a `AuthService.login`, mappatura dell'errore, output `loggedIn`) vive in `BaseLoginFormComponent` (`core/engine/components/base/`, un `@Directive()` astratto, stesso pattern di `BaseActionComponent`/`BaseContactComponent`). `LoginFormComponent` la estende e aggiunge il proprio template.

Un figlio che vuole un markup diverso (campi in più, layout diverso, username visibile invece che fisso a `'admin'`) non tocca l'Engine: scrive un proprio componente in `components/shared/` che estende `BaseLoginFormComponent` e dichiara il suo template; submit, validazione ed errori restano centralizzati e continuano ad aggiornarsi dal template. La demo ne contiene un esempio (sostituiscilo): `components/shared/login-form/` mostra lo username digitabile, e `pages/login/login.component.ts` lo consuma al posto della versione Engine, con lo stesso selector `app-login-form`, così il passaggio dall'uno all'altro è un cambio di import:

```typescript
// components/shared/login-form/login-form.component.ts
import { Component } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { BaseLoginFormComponent } from '../../../core/engine/components/base/base-login-form.component';

@Component({
    selector: 'app-login-form',
    imports: [ReactiveFormsModule, TranslatePipe],   // più i componenti che il tuo template usa
    templateUrl: './login-form.component.html', // il tuo markup, i tuoi campi
})
export class LoginFormComponent extends BaseLoginFormComponent {}
```

Per cambiare anche la logica (un altro endpoint, un campo aggiuntivo nel form, una validazione diversa) non estendere: il `@Directive()` non è `sealed`, ma a quel punto conviene un componente di Dominio autonomo che non estende nulla. La base serve a chi vuole un markup diverso a parità di comportamento.

### Ciclo di vita della sessione

Il token sta nel cookie `__Host-session`, scritto dal backend al login e al rinnovo: `HttpOnly` (nessuno script della pagina lo legge, nemmeno uno iniettato), `Secure`, `SameSite=Strict`, e il backend lo accetta solo da una richiesta della stessa origine (`Sec-Fetch-Site`). Il browser lo manda da sé a ogni chiamata `/api`, quindi nel client non c'è un header da scrivere. Al browser il backend restituisce lo stato della sessione (`SessionState`: il payload `SessionInfo` e la scadenza), che `SessionStateService` (Engine) ricorda in `localStorage` (voce `sessione` di `ENGINE_CONSENT_MAP`, scritta da `CookieConsentService` come ogni altra): sopravvive a F5, nuove schede e chiusura del browser, e all'avvio ogni scheda lo rilegge da lì (`AuthService.restoreSession()`) per disegnare subito navbar e guard, e lo fa confermare al server (`GET /session`, solo se ricorda una sessione: un visitatore anonimo non fa richieste in più). Lo stato non autentica niente: senza il cookie vale zero, e la conferma o il primo `401` lo tolgono, con l'avviso di sessione scaduta. Vale finché il JWT non scade (`Security.Token.ExpirationSeconds`, 50 minuti di serie, prolungabile dall'utente con «Resta connesso» fino a `ExpirationSeconds + 10 × (ExpirationSeconds − 120 s)` (al massimo 20 ore) dal login, vedi «Scadenza della sessione») o l'utente esce. `SessionStateService` avvia un timer che toglie lo stato alla scadenza, e gestisce il limite JavaScript di 24 giorni con un rescheduling ricorsivo. Un client che non è il browser del sito (un'app, uno script) può ancora mandare il token in `Authorization: Bearer`: lo ottiene da `AuthService.GenerateToken` in un endpoint del progetto.

> Logout senza rete: la pagina esce subito, ma il cookie lo toglie solo il server. Finché `POST /session/logout` non arriva, `SessionLogoutService` tiene il logout in sospeso (chiave `sessione`) e lo riprova a tempo (da 15 secondi a 5 minuti), al ritorno della rete e alla prossima apertura del sito.

> Più schede: il cookie è uno per tutto il browser, lo stato in memoria uno per scheda. Il logout raggiunge le altre schede alla loro prima chiamata: il cookie non c'è più, il server risponde `401` e la scheda lo tratta come una scadenza. Un login fatto in una scheda non viene cancellato dalla scadenza di uno stato più vecchio tenuto da un'altra. Una sessione oltre il tetto di `ExpirationSeconds + 10 × (ExpirationSeconds − 120 s)` (al massimo 20 ore) va oltre l'Engine.

### Gestione Errori di Login

`EngineAuthService.login()` traduce i codici HTTP in messaggi i18n (`mapError`, in `core/engine/services/auth.service.ts`):

| Codice | Chiave i18n usata | Quando accade |
| :--- | :--- | :--- |
| `400` | il `detail` del ProblemDetails, altrimenti `loginErroreGenerico` | Richiesta rifiutata con un motivo |
| `401` / `403` | `loginErroreGenerico` | Credenziali errate |
| `429` | `errore429Descrizione` | Troppi tentativi: il backend limita l'endpoint di autenticazione (`RateLimiting.Login`) |
| `503` / `404` / `0` | `loginServizioNonDisponibile` | Servizio non raggiungibile |
| qualsiasi altro | `erroreImprevisto` | Errore non classificabile |

Senza la mappatura esplicita del 429, un rate-limit sul login mostrerebbe "errore imprevisto" invece di un messaggio informativo.

---

## 🚧 Pagine di Errore

L'Engine include una pagina d'errore generica (`ErrorPageComponent`, `core/engine/components/error-page/`) per qualsiasi codice HTTP: 404, 403, 500, ecc. Un componente copre ogni codice: lo legge dalla rotta e risolve i testi via i18n. Sotto il messaggio, i link a `errore.suggerimenti` di `site.ts` (`errore: { suggerimenti: [PageType.Contatti] }`, «Prova con:»; le pagine che non esistono si saltano); Tre livelli di personalizzazione, dal più leggero: **i testi** si cambiano ridefinendo le chiavi `errore{codice}Titolo`/`errore{codice}Descrizione` (o `erroreGenerico`, `erroreImprevisto`, `erroreSuggerimenti`) in `addon.<lang>.json`, che vince su `basic`; **l'aspetto** lo decide il ruolo `'error'` del design system; **una pagina tutta tua** è `errore.pagina: () => import(…)` in `site.ts`, un componente qualunque senza `PageType` né voce nella DSL delle pagine, che riceve `errorCode` come input, il parametro di rotta grezzo (stringa, assente sul 404 di `**`); estendendo `ErrorPageComponent` diventa un numero (`offline` → `0`, di serie 404). Per tenere testi, «Riprova» e suggerimenti e cambiare solo il markup, estendi `ErrorPageComponent` con un template tuo. I meta sono quelli di una pagina che non esiste: titolo dell'errore, `noindex`, nessuna og:image, canonico o descrizione (l'SSR li toglie dal guscio, nel browser `PageMetaService.setErrorMeta`); un componente tuo che non estende `ErrorPageComponent` chiama `setErrorMeta(titolo)` da sé. Il suo aspetto (navbar, footer, pannello) lo decide il ruolo `'error'` del design system attivo (§«Ruoli di Pagina (`layout.role`)»).

### Come ci si arriva

Le rotte d'errore sono generate dall'Engine (`core/engine/routing.ts`):

| Rotta | Comportamento |
| :--- | :--- |
| `**` (qualsiasi URL non riconosciuto) | rende `ErrorPageComponent` (404) direttamente, senza redirect, nella lingua del prefisso (`/en/…` in inglese): ogni lingua ha la sua |
| `error/:errorCode` | mostra `ErrorPageComponent` con quel codice |
| `error/offline`, `error/502`, `error/503`, `error/504` | Problemi di **disponibilità** della pagina che stava caricando (`isAvailabilityError` di `base-api.service.ts`, usata da `content.resolver.ts`): il resolver dei contenuti ci arriva da sé, con l'URL da ritentare nel query param `retry` (solo path interni; in query e non nello state perché in SSR il redirect è un 302 HTTP e un reload lo perderebbe), e `ErrorPageComponent` offre un bottone **Riprova** che torna a quell'URL (rilancia il resolver); senza `retry` (pagina aperta da sé) resta solo "Torna alla home". Tre situazioni, distinte da ciò che il browser vede: status 0 senza rete → "Sei offline" (dispositivo); status 0 con la rete → "Server non raggiungibile" (il server del sito non risponde: hosting, DNS); 502/504 dal proxy SSR (backend irraggiungibile o in timeout) e 503 dal backend (manutenzione, saturo) → "Servizio non disponibile" (il sito risponde, il backend no). Un 500 resta fuori: è un bug, segnalato da `ErrorReporting`, non un "riprova". **Lato server**: con `BACKEND_ORIGIN` configurato l'SSR chiama il backend direttamente, e un backend irraggiungibile (status 0 sul server) è un 502 come per il proxy: 302 verso `error/502?retry=…`, servita con status HTTP 502 (`classifyPagePath`, `server/page-status.ts`); `error/offline` chiesta al server risponde 503 con `Retry-After: 60`. Senza `BACKEND_ORIGIN` (`npm run start`, estrazione rotte in CI) le chiamate SSR sono rifiutate con `SsrBackendUnconfiguredError`, che **non** è un problema di disponibilità: contenuto vuoto e il browser ricarica dopo l'idratazione, come prima. Con la PWA attiva `error/offline` è la pagina che si vede aprendo senza rete un URL non in cache: il service worker serve la shell, il resolver fallisce, si finisce qui invece che su una pagina vuota. Chiavi `erroreOffline*`, `erroreIrraggiungibile*`, `erroreServizio*`, `riprovaAzione`. |
| `error` | redirect a `error/500` |
| `error/401` | redirect alla pagina di login (`slot.login`), se configurata |

Il caso `401` è speciale: un utente non autenticato non finisce su una pagina d'errore cieca ma sul login. Senza pagina di login configurata, l'`authGuard` resta sulla pagina corrente e mostra una modale di accesso negato (vedi «Sistema di Autenticazione (JWT)»).

Per mostrare un errore da codice, porta il router sulla rotta:
```typescript
this.router.navigate(['/error/403']);
```

### Personalizzare i messaggi

I testi seguono il pattern di chiavi i18n in `basic.{lang}.json`:
```
errore{codice}Titolo        // es. errore404Titolo → "Pagina non trovata"
errore{codice}Descrizione   // es. errore404Descrizione → testo esteso
```
Un nuovo codice vuole le due chiavi (es. `errore402Titolo` / `errore402Descrizione`, in `addon.{lang}.json`). Se mancano, la pagina ricade su messaggi generici (`erroreGenerico` + codice, `erroreImprevisto`) e non resta mai vuota.

### Errore di pagina vs errore di risorsa

L'Engine tiene separati due tipi di errore, con messaggi diversi di proposito:

| | Errore di **pagina** (routing) | Errore di **risorsa** (API) |
| :--- | :--- | :--- |
| Quando | L'utente va su una rotta inesistente o protetta | Una chiamata API fallisce |
| Chi lo gestisce | `ErrorPageComponent` | `apiErrorInterceptor` → `NotificationService.handleApiError()` |
| Esempio 404 | "Pagina non trovata" | "Risorsa non trovata" |
| Esempio 403 | "Accesso vietato" (`errore403Titolo`) | "Accesso negato" (`risorsa403Titolo`) |

Un 404 di pagina e un 404 di una `GET` falliscono con parole adatte al contesto, non con lo stesso testo generico.

> Lato server: per le rotte `error/{code}` l'SSR restituisce anche lo status HTTP reale (es. `error/404` → `404`), non un `200`. Vedi «Server SSR: Sicurezza e Performance» → «Status Code SEO-Aware».

---

## 🔒 Consenso Cookie e Privacy (GDPR/ePrivacy)

`CookieConsentService` gestisce cookie e Web Storage con strategia "Privacy by Default": nessuna scrittura senza consenso esplicito, un'unica mappa, un'unica API (`set`/`get`/`remove`), un unico elenco in policy.

### Categorie di Consenso
- **Technical**: strettamente necessari (sessione, consenso). Esenti per legge. Mostrati con badge "Necessari", niente switch.
- **TechnicalOptional**: tecnici ma non necessari (es. Service Worker, widget opzionali). Vogliono il consenso.
- **Analytics**: tracciamento e statistiche. Vogliono il consenso.
- **Profiling**: pubblicità e profilazione. Vogliono il consenso.

Nel banner Rifiuta, Accetta e Salva scelte hanno pari evidenza (tutti `btn-primary`, come chiedono le Linee guida cookie del Garante del 10/06/2021). La X di chiusura equivale a Rifiuta tutto, e il testo del banner lo dice. Ogni switch, compreso quello dei tecnici facoltativi, parte spento (CGUE, Planet49). La scelta resta valida 184 giorni: il Garante non consente di riproporre il banner prima di sei mesi, e 184 giorni lo sono anche quando quattro mesi su sei ne hanno 31. `consent_log` è l'ultima scelta salvata sul dispositivo, non un registro con valore probatorio: un sito con voci Analytics o Profiling, che deve poter dimostrare il consenso (art. 7.1 GDPR), tiene un registro lato server (un endpoint di progetto che salva un identificativo pseudonimo, data, versione del sito, versione delle voci e categorie). Il primo livello del banner nomina anche i terzi che scrivono le voci soggette a consenso, presi dal `provider` delle voci di `CONSENT_MAP` (`CookieConsentService.thirdPartyProviders`).

Il testo del banner non è una frase fissa: lo compone l'Engine dalle voci attive, perché le Linee guida del Garante (10/06/2021, §7.1) chiedono che il primo livello dica quali cookie usa il sito e per cosa, e una frase generica («usiamo cookie per migliorare la tua esperienza») non lo fa. Nomina i tecnici necessari se ci sono, poi solo le categorie a consenso con almeno una voce (tecnici facoltativi, statistica, profilazione), al singolare o al plurale secondo quante sono, i terzi, la X e il link alla Cookie Policy, che passa dal router (`[appPage]`). Le frasi sono chiavi `cookieBanner*` in `basic.<lang>.json` (`cookieBannerApertura…`, `cookieBannerFacoltativoUno`/`…Piu`, `cookieBannerStatistica…`, `cookieBannerProfilazione…`, `cookieBannerTerzoUno`/`cookieBannerTerziPiu`, `cookieBannerChiusura`, `cookieBannerLink`): per riscriverne una la si ridefinisce in `addon.<lang>.json`.

La scelta vale per le voci di allora (Linee guida cookie del Garante, 2021: il banner si ripresenta prima dei sei mesi se cambia il trattamento). Ogni scelta porta con sé, nel valore del suo cookie (`1.3f9a0c12`: accettata o no, e la versione), la versione delle voci non tecniche della mappatura attiva (quelle dell'Engine e di `CONSENT_MAP`: chiave, categoria e `provider`), che `consent_log` annota anche lui: scelta e versione vivono e muoiono insieme, e un `localStorage` svuotato o negato non lascia una scelta senza versione. Quando un aggiornamento del sito aggiunge, toglie o rinomina una di quelle voci, ne cambia il fornitore o la categoria, al caricamento successivo tutte le scelte sulle categorie a consenso decadono e il banner si ripresenta. Una voce tecnica cambiata non ripropone niente, e nemmeno `descriptionKey` o `durationKey`. A scelta decaduta `consent_log` toglie le categorie della scelta vecchia, che tornano solo con la nuova, e il Service Worker non si registra più (`provideServiceWorker` lo accende solo con un consenso TechnicalOptional dato per le voci di adesso, `isTechnicalOptionalConsentGiven(ContestoSito.config)`) e viene tolto con le sue cache. Un consenso salvato prima della versione delle voci (un cookie `1`/`0`, senza versione né in lui né in `consent_log`) non vale più a scatola chiusa: se `consent_log` conserva le impronte per categoria del formato precedente, l'Engine le confronta con quelle delle voci di adesso, e se una categoria è cambiata decadono tutte le scelte, come per un cambio di versione (vale anche per il Service Worker, `isTechnicalOptionalConsentGiven`). Con impronte uguali, o senza impronte, la scelta riceve la versione corrente e il banner non si ripresenta.

### Aggiungere voci in `CONSENT_MAP`
Registra le voci in `src/app/core/services/consent-registry.ts`: è il registro unico del consenso, sia di ciò che il sito scrive sul dispositivo (cookie, Web Storage) sia dei servizi di terzi che fa contattare al browser. Una voce basta per l'interruttore nel banner, la tipizzazione di `set`/`get`, la riga nella Cookie Policy, la pulizia alla revoca, l'host nella CSP e il fornitore nella Privacy:

```typescript
import { ConsentCategory, type ConsentEntry } from '../engine/services/cookie/cookie-type';

export const CONSENT_MAP = {
    'mioTracker': {
        category: ConsentCategory.Analytics,
        descriptionKey: 'mioTrackerDescrizioneListaCookie', 
        valueType: 'boolean', // 'string' | 'number' | 'boolean' | 'json'
    },
    '_ga': {
        category: ConsentCategory.Analytics,
        provider: 'Google Ireland Limited',
        providerUrl: 'https://policies.google.com/privacy',
        providerCountry: 'US',                   // ISO 3166: obbligatorio con csp
        transferSafeguard: 'clausole-standard',  // fuori dallo SEE: 'adeguatezza' | 'clausole-standard', senza il build si ferma
        providerRetentionMonths: 14,             // statistica e profilazione di terzi: mesi presso il fornitore, o 'non-indicata'
        csp: { 'script-src': ['https://www.googletagmanager.com'], 'connect-src': ['https://*.google-analytics.com'] },
        durationKey: 'gaDurataListaCookie',
    },
    'mappaTiles': {
        category: ConsentCategory.TechnicalOptional,
        storage: 'none',                         // solo un collegamento: niente cookie né storage
        provider: 'OpenStreetMap Foundation',
        providerCountry: 'GB',
        transferSafeguard: 'adeguatezza',
        csp: { 'img-src': ['https://tile.openstreetmap.org'] },
    },
    'mioSalvataggio': {
        category: ConsentCategory.Technical,
        storage: 'local', // 'local' | 'session' | omesso = cookie
        valueType: 'json',
        descriptionKey: 'mioSalvataggioDescrizioneListaCookie',
    },
    'sdkTerzaParte.telemetria': {
        category: ConsentCategory.Analytics,
        storage: 'local',
        match: 'prefix', // Rimuove tutte le chiavi che iniziano così
        provider: 'Fornitore SDK',
        providerUrl: 'https://esempio.tld/privacy',
        descriptionKey: 'sdkTelemetriaDescrizioneListaCookie',
    },
} as const satisfies Readonly<Record<string, ConsentEntry>>;
```

**Servizi di terzi (`csp`).** Un host che il browser contatta (uno script, le tile di una mappa, un player, un'API) si dichiara solo qui, nella voce del servizio: `csp` per direttiva (`script-src`, `script-src-elem`, `style-src`, `style-src-elem`, `img-src`, `font-src`, `connect-src`, `frame-src`, `media-src`), sorgenti solo nella forma `https://host` o `https://*.dominio`. Con `csp` servono `provider` e `providerCountry` (codice ISO del paese dei server); un paese fuori dallo SEE vuole `transferSafeguard` (`'adeguatezza'`: decisione di adeguatezza della Commissione; `'clausole-standard'`: clausole contrattuali tipo). Lo stesso host in due voci deve avere lo stesso fornitore, paese, garanzia e base. Ogni errore ferma il build (`siteBuilder.ts`, `assertConsentMap`). Il build compone la CSP del sito (`generate:statics` → `environment.securityExtensions`), la Privacy nomina il fornitore con il paese dei server, la garanzia e la base del collegamento, la Cookie Policy dice dove vanno i dati delle voci di quel fornitore, il banner lo nomina fra i terzi.

**Conservazione presso il fornitore (`providerRetentionMonths`).** Una voce `Analytics` o `Profiling` di un fornitore terzo dichiara per quanti mesi il fornitore tiene i dati che raccoglie (non la durata del cookie, che è `durationKey`), da 1 a 120, o il build si ferma: la Cookie Policy lo scrive accanto al suo nome, e fra più voci dello stesso fornitore vale la più lunga. Il numero viene dall'informativa del fornitore o da come hai impostato il suo servizio (la proprietà di Google Analytics, di serie 2 o 14 mesi), mai a stima. Se il fornitore non pubblica un periodo (Meta per gli embed di Instagram, Spreaker per il player), `'non-indicata'` con `providerUrl` verso la sua informativa: la Cookie Policy dice che lo decide lui come titolare autonomo e rimanda a quella pagina. Chi incorpora un servizio di terzi risponde con lui della raccolta e della trasmissione dei dati, non di ciò che il fornitore ne fa dopo (Corte di giustizia UE, C-40/17, Fashion ID).

**La base viene dalla categoria**, che resta obbligatoria: `Technical` = legittimo interesse (niente interruttore), ogni altra = consenso. Una voce che non scrive niente sul dispositivo è `storage: 'none'`: non compare nella Cookie Policy (non c'è niente da elencare), compare nel banner se è a consenso e nella Privacy fra i servizi di terze parti, e `set`/`get` non la accettano (lo vietano i tipi). Il codice che la usa contatta il servizio solo a categoria accettata (`technicalOptionalAccepted()`, `isCategoryAccepted(...)`).

Una voce Analytics o Profiling accende anche la sezione omonima della Privacy Policy e la parte sul tracciamento della Cookie Policy (vedi «Pagine legali (`legal`)»): sono testi dell'Engine, non c'è niente da scrivere.

**Uso nei componenti (tipizzato e reattivo):**
```typescript
private readonly consent = inject(CookieConsentService);

// Scrittura/Lettura/Rimozione
this.consent.set('mioTracker', true, 60 * 60 * 24); // Scrive solo se categoria accettata
const v = this.consent.get('mioTracker');           // Tipizzato (boolean | null)
this.consent.remove('mioTracker');                  // Sempre permesso

// Gating basato su Signal
effect(() => {
    if (this.consent.analyticsAccepted()) {
        this.loadAnalytics();
    }
});

// Stato Consenso e Azioni
this.consent.technicalOptionalAccepted();
this.consent.responded();
this.consent.accept();
this.consent.reject();
```

**Alla revoca** le voci della categoria si cancellano da sole, ma uno script di terzi già caricato continua a girare e le riscrive. `revoked` annuncia ogni revoca (le categorie spente, un oggetto nuovo ogni volta): il servizio che ha caricato l'SDK lo ferma, o ricarica la pagina, che riparte senza.
```typescript
effect(() => {
    const revoca = this.consent.revoked();
    if (revoca?.categories.includes(ConsentCategory.Analytics)) location.reload();   // l'SDK non riparte: il consenso ora è negato
});
```

> ⚠️ **Niente storage diretto:** le regole ESLint `no-restricted-globals`, `no-restricted-properties` e `no-restricted-syntax` bloccano fuori dal servizio `localStorage`/`sessionStorage` (anche come `window.*`), `document.cookie`, `indexedDB`, `caches` e `navigator.serviceWorker`. Ogni scrittura passa dal gate del consenso; per IndexedDB, che il servizio non gestisce, censisci la voce in `CONSENT_MAP` e apri il database solo a categoria accettata (`isCategoryAccepted`), con un `eslint-disable-next-line` motivato.

### Statistiche anonime senza consenso (assimilate ai tecnici)
Le Linee guida cookie del Garante (10/06/2021, §4) ammettono uno strumento di statistica senza consenso, come un cookie tecnico, a tre condizioni, tutte insieme:
1. **IP mascherato** (almeno l'ultimo ottetto) prima di ogni conservazione, e nessun altro identificativo diretto;
2. **dati solo aggregati**, usati dal titolare (o da un responsabile del trattamento vincolato a non usarli per sé) per le statistiche del sito, e per niente altro;
3. **nessun incrocio** con altri dati o altri strumenti, e nessuna profilazione.

Un servizio che le soddisfa (di solito uno strumento self-hosted, o un fornitore che si impegna per contratto alle tre) si censisce con `category: ConsentCategory.Technical`, `provider` se è di terzi, e un `descriptionKey` che dica che le statistiche sono anonime e aggregate: niente switch, niente banner per lui. La Privacy Policy lo dichiara nel testo del progetto (Markdown della privacy), con le tre condizioni. Basta che ne manchi una, o che il fornitore usi i dati per sé (il caso di Google Analytics), e lo strumento torna `Analytics`, a consenso. Nel dubbio, `Analytics`.

### Global Privacy Control (GPC)
- Rilevato da `navigator.globalPrivacyControl`.
- Con il segnale presente, Analytics e Profiling partono rifiutati; i tecnici non sono toccati, e una scelta già salvata dall'utente resta com'è.
- L'avviso nel banner compare per le categorie che il segnale tiene spente e nomina quelle presenti nel sito (chiavi `gpcRilevatoAnalyticsBannerCookie`, `gpcRilevatoProfilazioneBannerCookie`, `gpcRilevatoBannerCookie` per entrambe).

### Dichiarazione Cookie in Policy
La Cookie Policy mostra, dopo la sua `intro` (dopo il testo, con uno slot `markdown`), l'elenco per categorie che unisce le voci dell'Engine che il sito usa davvero (i cookie che ricordano il consenso e `consent_log` quando c'è una categoria da accettare, `ngsw-worker.js` con `isWebApp`, il cookie `__Host-session` e lo stato `sessione` con il login pubblico (con il login riservato agli amministratori no: chi visita il sito non li riceve mai, come nella parte `login` della Privacy), `smokePaused` con lo smoke acceso, `tonoScelto` con `tono.sito: 'scelta'`) e quelle di `CONSENT_MAP`. Le parti di testo legate a una funzione (`login`, `form`, `analytics`…) sono in «Pagine legali (`legal`)».

### Google Consent Mode v2
Con GA4 o Ads, in modalità **base**: `gtag.js` non si carica finché chi legge non accetta, così prima del consenso non parte nessuna richiesta a Google (art. 5.3 ePrivacy; la modalità «avanzata», con lo script sempre caricato e i ping senza cookie prima della scelta, il Garante e l'EDPB la considerano comunque un accesso al dispositivo). I pezzi:
1. **`consent-registry.ts`**: censisci `_ga` e soci in `Analytics` (GA4) o `Profiling` (Ads e remarketing), con `provider`, `providerCountry: 'US'`, `transferSafeguard: 'clausole-standard'` e gli host di Google in `csp` (`script-src`/`connect-src`, come nell'esempio di «Aggiungere voci in `CONSENT_MAP`»): il build li mette nella CSP, e banner e Privacy nominano Google.
2. **Un nuovo build e deploy**: la CSP la compone il build (vedi «Estendere la CSP»; non toccare `security-headers.json`).
3. **Un servizio di progetto** (es. `core/services/analytics.service.ts`) che fa tutto: imposta i default a `denied`, carica `gtag.js` solo al primo consenso, poi aggiorna Consent Mode a ogni scelta. Niente stub inline in `src/index.html`: in produzione la CSP lo blocca, perché il nonce arriva solo agli script che crea l'app (§«CSP Nonce Per-Request»). Se i default devono stare prima di ogni altro script, mettili in un file `.js` dello stesso sito caricato con `src`, come `theme-init.js`.

```typescript
// core/services/analytics.service.ts — Dominio; avviato da un effect o da un provideAppInitializer di progetto
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
    private readonly consent = inject(CookieConsentService);
    private readonly document = inject(DOCUMENT);
    private caricato = false;

    constructor() {
        if (!injectIsBrowser()) return;
        effect(() => {
            const g = (ok: boolean) => ok ? 'granted' : 'denied';
            const analytics = this.consent.analyticsAccepted(), profiling = this.consent.profilingAccepted();
            if (!this.caricato && !analytics && !profiling) return;   // nessun consenso: Google non viene nemmeno contattato
            this.carica();
            gtag('consent', 'update', {
                analytics_storage: g(analytics),
                ad_storage: g(profiling), ad_user_data: g(profiling), ad_personalization: g(profiling),
            });
        });
        // Revoca: le voci sono già cancellate, ma gtag.js resta in pagina; la ricarica riparte senza.
        effect(() => { if (this.consent.revoked()) location.reload(); });
    }

    private carica(): void {
        if (this.caricato) return;
        this.caricato = true;
        window.dataLayer = window.dataLayer ?? [];
        window.gtag = function () { window.dataLayer.push(arguments); };   // la forma che gtag.js si aspetta
        gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
        gtag('js', new Date());
        gtag('config', 'G-XXXXXXX');                                         // l'ID, es. da APP_CUSTOM
        const s = this.document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=G-XXXXXXX';
        this.document.head.appendChild(s);
    }
}
```

Le quattro chiavi di Consent Mode v2 e il signal da cui prendono il valore (`'granted'` se accettato, `'denied'` altrimenti; nei default tutte `'denied'`):

| Chiave Google | Signal di `CookieConsentService` |
| :--- | :--- |
| `analytics_storage` | `analyticsAccepted()` |
| `ad_storage` | `profilingAccepted()` |
| `ad_user_data` | `profilingAccepted()` |
| `ad_personalization` | `profilingAccepted()` |

---

## 🎨 Design system e tema

Perché esiste: in un progetto Angular+Bootstrap i colori, le ombre, la presenza di navbar e footer e il font finiscono sparsi fra variabili Sass, CSS di componente e flag di pagina, e ogni ritocco rischia un contrasto illeggibile o una pagina incoerente con le altre. Qui l'aspetto del sito sta in un punto solo: un **design system** in `site.ts`, una funzione TypeScript che raccoglie ogni decisione estetica, colore del brand compreso. L'Engine ne ricava il CSS in build, con il contrasto WCAG garantito, e nessun colore si scrive a mano nei componenti.

### Modello: un design system, CSS compilato

```typescript
// site.ts — tutto l'aspetto, a partire dal brand
const designSystem = extendDesignSystem(cartaDesignSystem, { colori: { brand: '#1f40ff' } });
buildSite({ shell: { designSystem } });
```

Senza `colori.brand` il brand è `#0d6efd`, il blu di serie di Bootstrap. `npm run generate:statics` calcola la palette dal design system attivo (`computePalette` in `core/engine/color-system.ts`, con gli override di `siteOverrides()`) e la scrive in `src/styles/engine/generated/_theme.scss`, soltanto dati Sass e gitignored. `src/styles/engine/bootstrap.scss` compila Bootstrap 5.3 da sorgente con quei valori, e `angular.json` carica quel file. Bootstrap è fissato a `~5.3.x` perché la compilazione da sorgente dipende dai nomi interni di Bootstrap.

La divisione dei compiti:
- **L'Engine calcola gli input** che Bootstrap si aspetta già validi, per tono chiaro e scuro: primary (fill e testo), secondario, link, testo, titoli, testo secondario, superfici (pagina, card, hover, muted, tertiary), bordo, navbar. Ognuno è tarato WCAG sulle superfici reali del tono.
- **Bootstrap deriva il resto** con le sue funzioni: varianti subtle/emphasis, hover/active dei bottoni (percentuali fisse 12/16/18/22%, un filo più morbide dei default di Bootstrap), testo sopra i fill (`color-contrast`), anelli di focus, stati attivi (checkbox, switch, range, dropdown, pills, paginazione, progress), tabelle, link.

A runtime non si scrive CSS di colore: il tono lo porta l'attributo `data-bs-theme` (§«Tono»). warning, success e danger restano quelli di Bootstrap, con le sue varianti chiare e scure, finché il design system non li sostituisce in `colori.palette` (§«Colori»).

> Il tema si compila all'avvio. Con `ng serve` acceso, cambiare il design system (colori compresi) non aggiorna i colori: riavvia `npm run dev` (o rilancia `npm run generate:statics`). I colori nel browser vengono dal CSS compilato.

### Preset di Design System: scegliere ed estendere

`shell.designSystem` riceve un `DesignSystemFactory` importato, una funzione `() => DesignSystemPreset`: nessun nome di registro, nessuna stringa. Senza design system vale `aria` (tono dall'OS, pannello chiaro, SourceSans). Un design system deve sempre scegliere `font.principale`: è il font del sito e delle og:image, e un design system risolto senza ferma il build.

Ogni design system, condiviso o di progetto, si scrive con `extendDesignSystem(base, patch)`:
- `base` è `emptyDesignSystem` (nessun campo), un preset condiviso o un altro design system;
- `patch` è un oggetto raggruppato per area (`tono`, `colori`, `navbar`…) oppure una funzione `(risolto) => patch` che riceve la base già risolta;
- dentro un gruppo la patch si fonde campo per campo con la base, anche in `colori.palette` e in ogni ruolo di `ruoloPagina`; `undefined` vale "non specificato" e lascia il valore della base; anche `font.aggiuntivi` si fonde chiave per chiave; una voce di palette o di `font.aggiuntivi` ereditata resta, non si toglie.

```typescript
// components/shared/design-systems/clienteX.design-system.ts
import { extendDesignSystem, type DesignSystemFactory } from '../../../core/engine/design-system-presets';
import { muroDesignSystem } from './engine/muro.design-system';

export const clienteX: DesignSystemFactory = extendDesignSystem(muroDesignSystem, {
    colori: { palette: { bordeaux: '#d17a94', oro: '#a97d3f' } },
});
```
```typescript
// site.ts
import { clienteX } from './components/shared/design-systems/clienteX.design-system';
buildSite({ shell: { designSystem: clienteX } });
```
`clienteX` eredita da `muro` tono, tinta, pannello, navbar e font, e cambia la palette.

Contratto:
- **Tipi.** Un nome di campo sbagliato o un valore fuori elenco è un errore di `tsc`, con la patch-oggetto come con la patch-funzione (radice, gruppi, ruoli).
- **Validazione.** `validateDesignSystemPreset` gira a ogni risoluzione (in `buildSite` e in `generate:statics`) e ferma tutto con un messaggio in italiano su: valore fuori elenco (con l'elenco ammesso), booleano che non è booleano, `og.testo` che non è una funzione, lo smoke (un nome fuori scala, un numero fuori limite, un colore che il tema non ha, il vecchio gruppo `{ enable, color… }` con la riscrittura pronta), `font.scala` non numerica o fuori da 0.875–1.5, `breadcrumb.maxVoci` che non è un intero ≥ 3 né `'none'`, un colore fuori da `colori.campioni` quando c'è (§«Campionario»), campo sconosciuto (radice, gruppo, ruolo), `ruoloPagina.naked`, nome di palette non ammesso (§«Colori»), font non valido (§«Font: tre ruoli e gli aggiuntivi, come i colori»), hex non validi. Un design system nuovo non vuole uno spec dedicato: la struttura la garantisce questa validazione, e il contrasto di una palette specifica è contenuto che il progetto cambia a piacere.

**Gli 8 preset condivisi** (`components/shared/design-systems/engine/`, Engine: al merge vince il template) sono pappa pronta: si estendono con `extendDesignSystem`, o si copiano in un file di progetto in `components/shared/design-systems/` per farne un design system tuo. Non si modificano sul posto.

| Preset | Export | `tono.sito` | `tono.pannello` | Altro | Font |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Aria | `ariaDesignSystem` | `'auto'` (default) | `'light'` (default) | solo il font: per il resto i default dell'Engine | `SourceSans`, codice in `SourceCodePro` |
| Carta | `cartaDesignSystem` | `'auto'` | `'light'` | — | `Merriweather` |
| Lavagna | `lavagnaDesignSystem` | `'auto'` | `'dark'` | — | `JetBrainsMono`, anche per il codice |
| Giorno | `giornoDesignSystem` | `'light'` | `'auto'` (default con un tono fisso) | — | `Lato` |
| Notte | `notteDesignSystem` | `'dark'` | `'auto'` (default con un tono fisso) | — | `Lato` |
| Lanterna | `lanternaDesignSystem` | `'dark'` | `'light'` | — | `Montserrat` |
| Ombra | `ombraDesignSystem` | `'light'` | `'dark'` | — | `Montserrat` |
| Muro | `muroDesignSystem` | `'dark'` | `'auto'` (default con un tono fisso) | `colori.tinta: 'piena'` ed `elevazione.pannello: 'superficie'` (il brand è lo sfondo, nessun pannello), `navbar.superficie: 'body'` | `LinuxLibertine` |

Ogni file porta nel nome il preset (`engine/muro.design-system.ts`). La combinazione "segue l'OS + pannello del tono del sito" non ha un preset: è `tono: { pannello: 'auto' }`.

Esempi di progetto, da sostituire: `demo.design-system.ts` (il design system della demo: `carta` col brand `#131e55`, titoli in Montserrat, navbar fissa, breadcrumb, smoke e il ruolo custom `vetrina`) e `example.design-system.ts` (`muro` col brand `#5c1a2b`, una palette `bordeaux`/`oro` e il font aggiuntivo `firma`).

### Mappa delle leve

Ogni campo è facoltativo; il default è quello che vale senza design system. Ogni leva è una scelta nominata, mai un numero grezzo: la traduzione in valori CSS resta dentro l'Engine ([ENGINE.md](../ENGINE.md)).

| Campo | Valori | Default | Effetto |
| :--- | :--- | :--- | :--- |
| `tono.sito` | `'auto'` / `'light'` / `'dark'` / `'scelta'` | `'auto'`: segue l'OS | Il tono del sito: quello dell'OS, uno fisso, o scelto da chi legge (§«Tono») |
| `tono.pannello` | `'light'` / `'dark'` / `'auto'` | `'light'`; `'auto'` con un tono fisso | Tono del pannello contenuti; `'auto'` = quello del sito |
| `colori.tinta` | `'neutra'` / `'tenue'` / `'piena'`, o `{ chiaro, scuro }` | `'neutra'` | Quanto le superfici prendono il colore del brand (§«Colori») |
| `colori.brand` | hex | `'#0d6efd'` (il blu di Bootstrap) | Il colore del brand: da qui nascono superfici, link, testo attenuato e il primary (salvo `colori.palette.primary`); tale e quale è il colore d'identità di QR, icone dell'app e `theme_color` del manifest, e il fondo dell'og:image con `og.fondo: 'brand'` |
| `colori.sfondo` | hex | assente: dal brand | Tinta di sfondi e testo al posto del brand, contrasto garantito |
| `colori.testo` | hex | assente: calcolato | Colore esatto di testo e titoli, senza correzione: il build avvisa sotto 4.5:1 |
| `colori.campioni` | `Record<nome, hex>` (da `campionario()`) | `{}` | I colori del brand, usati per riferimento dagli altri campi; generano solo `--campione<Nome>` (§«Campionario») |
| `colori.palette` | `Record<nome, hex>` | `{}` | `primary`/`secondary`/`info`/`success`/`warning`/`danger` sostituiscono quelli di Bootstrap, ogni altro nome aggiunge un colore. `primary` accetta anche `{ chiaro, scuro }`: un hex per tono |
| `colori.social` | `'marchio'` / `'tema'` | `'marchio'` | Pastiglie di social, WhatsApp e Telegram: colori ufficiali della rete o quelli del tema (§«`app-social-link`») |
| `social.icone` | `{ rete: 'percorso.svg' }` | `{}` | Loghi del progetto al posto delle icone di serie, rete per rete (§«`app-social-link`») |
| `movimento` | `'fermo'` / `'scatto'` / `'svelto'` / `'morbido'` | `'svelto'` | Transizione fra pagine, fade d'ingresso, animazioni di comparsa, alone dei toggle attivi |
| `elevazione.ombra` | `'piatta'` / `'sospesa'` / `'flottante'` | `'sospesa'` | Ombra di pannello, dropdown, menu contestuale, cookie banner, FAB e delle barre (navbar, footer, fasce in fondo). Con `'flottante'` e il pannello (`elevazione.pannello`), da `md` in su, navbar e cookie banner si staccano dai bordi dello schermo: respiro di `impaginazione.densita`, raggio di `elevazione.angoli`, in tono scuro un filo che le separa dal fondo. Vale per la navbar fissa e per quella che scorre via, non per quella sopra l'apertura; senza pannello restano agganciate |
| `elevazione.angoli` | `'vivi'` / `'morbidi'` / `'tondi'` | `'morbidi'` | Raggio d'angolo di pannello, dropdown e menu, e la scala `$border-radius-*` di Bootstrap per bottoni, campi, card e badge; con `'vivi'` anche l'immagine ingrandita è squadrata |
| `elevazione.pannello` | `'foglio'` / `'superficie'` | `'foglio'` | Come il contenuto sta sulla pagina: su un foglio sopra la superficie, o sulla superficie stessa, su tutte le pagine (§«Colori») |
| `impaginazione.larghezza` | `'colonna'` / `'ampio'` / `'pieno'` | `'ampio'` | Larghezza della colonna di pannello e breadcrumb |
| `impaginazione.densita` | `'compatta'` / `'normale'` / `'ariosa'` | `'normale'` | Respiro fra chrome, pannello e contenuto: spazio interno del pannello e distacco da navbar, footer e bordi (sui gradini di `$spacers`: 0.5/1, 1/1.5, 1.5/3rem sotto e da md) |
| `navbar.show` | `boolean` | `true` | `false`: nessuna navbar, su nessuna pagina |
| `navbar.fissa` | `boolean` | `false` | Navbar agganciata in cima allo scroll (sticky); si sgancia da sola oltre un quinto dell'altezza visibile |
| `navbar.superficie` | `'brand'` / `'body'` | `'brand'` | Sfondo di navbar e footer: immersivo di brand o uguale alla pagina |
| `navbar.etichettaMenu` | `boolean` | `false` | Etichetta «Menu» accanto alle tre barre del pulsante mobile (da chiuso). Spenta: solo le tre barre; il nome accessibile («Menu: Apri/chiudi navigazione») resta |
| `navbar.bordoMenu` | `boolean` | `false` | Bordo attorno al pulsante mobile del menu. Spento: solo le tre barre (area di tocco comunque da 44 px) |
| `navbar.marchio.icona` | `boolean` | `true` | Icona di brand in navbar. Combinazioni con `navbar.marchio.nome`: icona+nome (default), solo icona (`nome: false`), solo nome (`icona: false`); con entrambi `false` il marchio sparisce del tutto, link alla home compreso (se la home non ha una voce di menu, nessuna pagina la raggiunge più dalla navbar) |
| `navbar.marchio.nome` | `boolean` | `true` | Nome del sito accanto all'icona. `false`: resta solo l'icona (il nome resta per gli screen reader). Torna visibile da solo se l'icona non c'è davvero (ruolo, nessun asset) o non si carica (404): è un fallback, non una garanzia di layout |
| `navbar.marchio.dimensioneIcona` | `'media' \| 'grande'` | `'media'` | Altezza dell'icona: `'media'` quanto il testo (1.5em), `'grande'` 2.5rem, per il logo da solo |
| `navbar.marchio.font` | chiave di `font.aggiuntivi` | — (il font della navbar) | Il nome del sito in un font aggiuntivo, col suo `font.stile` (una firma, un logotipo); le voci del menu restano nel corpo. Una chiave che non è fra gli aggiuntivi ferma il build |
| `navbar.badgeNotifiche` | `'numero'` / `'puntino'` | `'numero'` | Badge delle notifiche non lette sul campanellino: conteggio o indicatore |
| `footer.show` | `boolean` | `true` | `false`: nessun footer, su nessuna pagina |
| `footer.colonne` | `1`–`6` / `null` | `null` | Colonne del footer: ogni `addGroup` di primo livello di `nav.ts` è un mattoncino che ne occupa una, o quante dice la sua `larghezza`. Dove N colonne non entrano (un telefono) torna la griglia di `null`: tante colonne quante ne entrano (mai sotto i 10rem), tutte larghe 1 |
| `footer.social` | `'fila'` / `'elenco'` | `'fila'` | Profili social di una colonna in una riga di icone, o in elenco con il nome |
| `footer.titoli` | proprietà CSS o `null` | `STILE_TITOLI_FOOTER` | Lo stile dei titoli dentro il footer (`h1`-`h6`, `.h1`-`.h6`, `.display-*`), sopra quello dei titoli del sito, scritto come `font.stile`; di serie piccoli, in grassetto, maiuscoli e spaziati, `null` li lascia come gli altri titoli, un oggetto prende il posto di quello di serie |
| `footer.marchio` | `boolean` / `1`–`6` | `true` | Primo mattoncino con icona e nome del sito (da `navbar.marchio`) e la descrizione; con `footer.colonne` ne occupa 2, o il numero dato |
| `breadcrumb.show` | `boolean` | `false` | Breadcrumb sulle pagine (mai sulla home) |
| `breadcrumb.stile` | `'traccia'` / `'freccia'` / `'punto'` | `'traccia'` | Separatore `/`, `›`, `·` (il `$breadcrumb-divider` di Bootstrap) |
| `breadcrumb.maxVoci` | intero ≥ 3 o `'none'` | `4` | Oltre la soglia il percorso diventa "Home … penultimo ultimo" |
| `fab.tornaSuSoglia` | `'pronta'` / `'standard'` / `'tardiva'` | `'standard'` | Scroll (150/300/600px) oltre cui compare "torna su" |
| `fab.cookie` | `'discreto'` / `'standard'` | `'discreto'` | Dimensione del bottone che riporta il banner cookie |
| `smoke` | `(s, ctx) => s.atmosfera('nebbia')…` o `false` | spento | Atmosfera di particelle di sfondo, con un builder (§«Effetto smoke») |
| `font.principale` | `SystemFont` o `CustomFontDef` | **obbligatorio** | Font del corpo (`--bs-body-font-family`) e delle og:image (§«Font: tre ruoli e gli aggiuntivi, come i colori») |
| `font.mono` | `SystemFont` o `CustomFontDef` | monospace di Bootstrap | `--bs-font-monospace`: codice e `.font-monospace` |
| `font.titoli` | `SystemFont` o `CustomFontDef` | il font del corpo | `--bs-font-headings`: `h1`-`h6` e `.display-*` |
| `font.aggiuntivi` | `{ chiave: FontChoice }` | `{}` | `.font-<chiave>` e `--bs-font-<chiave>` |
| `font.stile` | `{ ruolo o chiave: proprietà CSS }` | `{}` | Come si presenta ogni font (maiuscolo, corsivo, spaziatura…), dove Bootstrap mette il font (§«Lo stile di ogni font») |
| `font.scala` | numero fra 0.875 e 1.5 | `1` | Moltiplica la base del rem: testo, titoli, spazi e controlli crescono insieme |
| `og.tipo` | `'copertina'`, `'editoriale'` o `'scheda'` | `'copertina'` | Lo stile dell'og:image, lo stesso con e senza foto; un ruolo lo cambia per le sue pagine (§«og:image generata») |
| `og.fondo` | `'tema'`, `'brand'` | `'tema'` | Il fondo dell'og:image: il fondo pagina del tema, o il brand pieno senza riquadro né fascia |
| `og.soloFoto` | booleano | `false` | Le og:image con una foto mostrano la foto e basta, senza titolo né favicon; un ruolo e una pagina (`otherSEO.ogImage.soloSfondo`) lo cambiano |
| `og.descrizione` | booleano | `true` | `false`: l'og:image mostra solo il titolo, senza la descrizione della pagina né quella del sito, anche dopo `og.testo`; un ruolo lo cambia (`ruoloPagina.<ruolo>.og.descrizione`) |
| `og.marchio` | `{ icona: boolean, nome: boolean }` | quello di `navbar.marchio` | Icona e nome del sito sull'og:image |
| `og.testo` | `(input) => { title, subtitle, font?, descrizioneSito? }` | assente | Testo e font riservati all'og:image |
| `ruoloPagina` | `Record<ruolo, SpecRuoloPagina>` | `{}` | Comportamento per ruolo di pagina (§«Ruoli di Pagina (`layout.role`)») |

Gli interruttori del sito (navbar, footer, pannello, breadcrumb, smoke, fade) lasciati spenti dal design system risolto (default compresi) restano spenti su ogni pagina: un ruolo di pagina spegne, non riaccende. Fanno eccezione i campi che sono default (icona e nome del marchio, navbar fissa, larghezza): il ruolo li cambia in entrambe le direzioni. La dimensione dell'icona resta solo del design system.

### Tono

`tono.sito` è l'aderenza al tema del browser.
- **`'auto'`** (default): il sito segue `prefers-color-scheme`. `theme-init.js` imposta `data-bs-theme` su `<html>` prima del primo paint, `AppearanceService` lo aggiorna senza reload se la preferenza cambia, e l'SSR scrive un tono iniziale (quello che il brand suggerisce, perché la preferenza OS non arriva al server) più due `<meta name="theme-color">`, chiaro e scuro.
- **`'light'` / `'dark'`**: il sito resta su quel tono in ogni fase (SSR, `theme-init.js`, runtime, nessun listener `matchMedia`) con un unico `<meta name="theme-color">`. Serve a un design a contrasto fisso, studiato per una combinazione precisa, che un OS di tono opposto romperebbe.

- **`'scelta'`**: segue l'OS, e chi legge può cambiarlo: nella navbar, accanto alla lingua, un'icona apre un menu con «Chiaro», «Scuro» e «Come il dispositivo». La scelta si ricorda sul dispositivo (voce `tonoScelto` in `localStorage`, `Technical`: una preferenza chiesta da chi legge, esente da consenso) e `theme-init.js` la legge prima del primo paint, quindi una pagina ricaricata non lampeggia nel tono dell'OS. «Come il dispositivo» cancella la voce e torna a `prefers-color-scheme`. La voce compare nella Cookie Policy solo con `'scelta'`: un sito senza selettore non scrive niente e non ha niente da dichiarare. Un campo solo per i quattro casi: un tono fisso e un selettore non possono stare insieme, ed estendere un preset a tono fisso (`notte`, `lanterna`…) con `sito: 'scelta'` lo sostituisce. Il pannello resta del suo tono (`tono.pannello`), come con la preferenza dell'OS. Per un comando in più (una pagina di impostazioni) `AppearanceService` espone `sceltaTonoDisponibile`, `sceltaTono()` (`'light'`, `'dark'`, `'auto'`) e `setSceltaTono(scelta)`, gli stessi del menu della navbar.

`tono.pannello` decide il tono del pannello contenuti (`.content-panel`), indipendente dal resto della pagina: `'light'` di default (un foglio leggibile a ogni luce), `'auto'` con un tono fisso (sito uniforme senza dichiararlo). `'auto'` significa "il tono del sito". Un valore esplicito vince anche con un tono fisso: un pannello chiaro in un sito scuro (`lanterna`) o viceversa (`ombra`) è una composizione voluta.

Dark mode: il CSS è compilato per `[data-bs-theme="light"]` e `[data-bs-theme="dark"]`, e cambiare tono cambia l'attributo e basta. I token sono emessi dentro quei due selettori, così un sottoalbero col proprio `data-bs-theme` (il pannello chiaro in una pagina scura) riceve i valori del suo tono, compresi l'anello di focus, le immagini di spunta/radio/switch e il cursore del range. La navbar non ha un proprio `data-bs-theme`: segue la pagina.

**Un riquadro sul tono opposto.** I due toni si compilano sempre, anche con `tono.sito: 'light'` o `'dark'`: una pagina può mettere un blocco suo sull'altro tono, per farlo stagliare, con `data-bs-theme` sull'elemento. Dentro, le classi per ruolo prendono i colori di quel tono, senza dichiarare niente nel design system.
```html
<div data-bs-theme="light" class="card p-3">Un avviso che deve stagliare in un sito scuro</div>
```
I controlli del build (contrasto dei colori duri, palette degenere, conteggio dei ripieghi) guardano invece solo i toni che il sito mostra da sé, `aspetto.tono.visibili`: quello del sito e quello del pannello se `tono.pannello` è l'altro (entrambi senza un tono fisso). L'altro tono, che serve solo a un blocco messo a mano col suo `data-bs-theme`, ha gli stessi controlli riassunti in una riga di avviso (quanti colori duri sotto soglia, superfici collassate su un colore solo) che non ferma mai il build; senza niente da segnalare la riga non c'è.

Gli overlay CDK (menu contestuale, dropdown montati in `.cdk-overlay-container`) e le modali di `NotificationService` (lightbox compreso, montate in fondo al `body`) stanno fuori dal pannello e prendono il tono della pagina, non quello del pannello da cui partono.

### Colori

Il gruppo `colori` ha sei campi: `brand`, `tinta`, `sfondo`, `campioni`, `palette` e `testo`.

**`colori.tinta`** decide quanto le superfici (sfondo, card, hover, muted, tertiary) si avvicinano al colore del brand: `'neutra'` (default) quasi bianco o quasi nero appena tinto, `'tenue'` a metà strada, `'piena'` la lucentezza del brand. Se il contenuto stia su un pannello o sulla superficie lo decide invece **`elevazione.pannello`**: è come il contenuto è disegnato sulla pagina, non un colore. Un brand scuro spesso regge la tinta in un tono solo (un bel fondo blu notte nel tono scuro, un grigio-azzurro carico in quello chiaro): lì la tinta si dà per tono, `tinta: { chiaro: 'neutra', scuro: 'tenue' }`, sempre con entrambi i toni, come `palette.primary`. La navbar segue la tinta del suo tono.

| | `elevazione.pannello: 'foglio'` (default) | `elevazione.pannello: 'superficie'` |
| :--- | :--- | :--- |
| `'neutra'` | il contenuto su un foglio sopra una superficie neutra | il contenuto sulla superficie |
| `'tenue'` | il foglio galleggia su una superficie già colorata | il contenuto sulla superficie colorata |
| `'piena'` | ammesso, di solito senza senso: il foglio copre proprio la tinta che si è scelta | il brand come sfondo, navbar e footer compresi: il preset `muro` |

Con `'superficie'` il pannello manca su tutte le pagine, qualunque ruolo. Le due scelte sono libere: la validazione non vieta nessuna coppia, chi scrive il design system ne risponde. Con un brand a luminanza media la tinta `'piena'`, e in qualche caso già `'tenue'`, può comunque fermare il build per palette degenerata, col foglio o senza: conta solo un tono che il sito mostra (con un tono fisso quello, più il tono del foglio se è l'altro; un sito che non mostra mai il tono scuro non lo compila).

Con `'tenue'` e `'piena'` card, hover, muted e tertiary si staccano dalla base per luminosità, verso il lato opposto al testo (con testo chiaro un filo più scure, con testo scuro un filo più chiare), e non sono mai più sature della base.

**`colori.sfondo`** (hex) sostituisce il brand come tinta di sfondi e testo: genera l'intera famiglia di superfici (base, card, hover, muted, tertiary, nei due toni), e il testo la segue. Il contrasto resta garantito.

#### Campionario

`colori.campioni`: i colori del brand si dichiarano una volta, con `campionario()`, e gli altri campi colore li usano per riferimento: cambiare il colore del testo è cambiare un riferimento, senza togliere niente da nessuna parte. `campionario()` restituisce l'oggetto così com'è, ma tipizzato: un nome scritto male è un errore di `tsc` (con il suggerimento del nome giusto) e un valore senza `#` è rifiutato dal tipo. I campioni da soli non generano classi (a differenza di `colori.palette`, che ne genera una famiglia per voce): diventano solo le variabili `--campione<Nome>` (`sabbia` → `--campioneSabbia`) per lo SCSS di progetto. Nomi camelCase, valori hex, controllati da `validateDesignSystemPreset`; estendendo un design system i campioni si fondono con quelli della base.

Dichiarato un campionario, è lui la sola fonte dei colori: ogni colore che il design system scrive (`colori.brand`, `colori.sfondo`, `colori.testo`, le voci di `colori.palette`, l'hex di `smoke` (`colore(…)`, di cui conta il colore e non l'alpha)) deve essere uno dei campioni, o la validazione si ferma col nome del campo e l'hex da aggiungere. Il controllo è sul valore (un riferimento `c.sabbia` è un hex come un altro, quindi passa anche lo stesso hex scritto a mano), e insieme ai nomi controllati da `tsc` copre entrambi i modi di sbagliare: nome inesistente e colore fuori dal campionario. Una variante di lavoro (un colore ufficiale schiarito per il fondo) si registra come campione a sé, col suo nome. Un campionario senza `colori.brand` lascia il brand sul blu di Bootstrap, e `generate:statics` lo segnala (avviso, non errore). Senza campionario nessuno di questi controlli.

```typescript
import { campionario, extendDesignSystem } from '../../../core/engine/design-system-presets';

const c = campionario({ bordeaux: '#8E162B', sabbia: '#DCCCB6', terracotta: '#B66D64', ocra: '#F5A71C' });

export const cliente = extendDesignSystem(muroDesignSystem, {
    colori: {
        campioni: c,
        sfondo: c.bordeaux,
        testo: c.sabbia,          // domani c.ocra: un riferimento, niente da cancellare
        palette: { info: c.ocra }, // solo ciò che serve come classi Bootstrap
    },
});
```

**`colori.testo`** (hex) è il colore di testo e titoli, esatto e uguale nei due toni, al posto di quello calcolato (quasi nero o quasi bianco appena tinto): per un testo nella tinta del brand, come una sabbia su un bordeaux. È un override "duro", come un fill di palette: nessuna ricerca di contrasto. `generate:statics` scrive un avviso per ogni ruolo (testo, titoli) che scende sotto 4.5:1 su una delle cinque superfici di un tono mostrato (con un tono fisso, solo quello); il build non si ferma, la scelta resta del design system. Lo segue anche il testo di navbar e footer con `navbar.superficie: 'body'`, che stanno sulla pagina; con `'brand'` il loro testo resta tarato sul loro sfondo. `--bs-emphasis-color` (`.text-body-emphasis`, la pastiglia delle icone) resta quello calcolato: il testo di massimo contrasto, che col testo di serie coincide coi titoli. Il testo attenuato (`--bs-secondary-color`) prende la tinta di `colori.testo`, un quarto più vicino alla base, e resta tarato su tutte le superfici come quello di serie: lui la garanzia ce l'ha. Un colore leggibile in un tono solo va con un tono fisso (`tono.sito`).

**`colori.palette`** aggiunge colori con nome. `primary`, `secondary`, `info`, `success`, `warning` e `danger` sostituiscono quelli di Bootstrap; ogni altro nome aggiunge un colore. Il `primary` è il colore delle azioni (bottoni, spunte, switch, barre), che non coincide per forza col brand: senza `colori.palette.primary` è il brand (`colori.brand`) corretto per tono (scurito fino a 4.5:1 sulla pagina chiara; nel tono scuro il brand stesso, schiarito solo se non si stacca dal fondo); con `colori.palette.primary` il riempimento è quell'hex, esatto e uguale nei due toni, e se si stacca poco dalle superfici `generate:statics` avvisa, senza correggerlo. Se nei due toni serve un colore diverso (un brand giallo chiaro: scuro sul pannello bianco, pieno sul fondo nero), `primary: { chiaro: '#7b7127', scuro: '#fff6ab' }` dà un hex esatto per tono, ciascuno con il suo avviso; la forma vale solo per `primary`, gli altri colori di palette sono un hex solo. Con un sito a un tono solo (`tono.sito` fisso) basta la stringa. In entrambi i casi come testo (link, outline) il primary usa una variante resa leggibile, e `colori.brand` resta il colore d'identità (og:image, QR, icone e manifest, superficie `'brand'` di navbar e footer). Senza `secondary` il secondario è il muted del brand (calcolato con garanzia WCAG); senza gli altri restano quelli di Bootstrap. Un semantico sostituito vale ovunque Bootstrap lo usa: bottoni, alert, `.text-*`, e i messaggi e i bordi della validazione dei moduli (nel tono scuro Bootstrap fissa i bordi a `$green-300`/`$red-300`: con `success`/`danger` in palette prendono la loro variante leggibile). Un rosso `danger` che sul brand si confonde col brand (un bordeaux) è il caso tipico. Il fill di un colore di palette è l'hex esatto in entrambi i toni; come testo si usa una variante resa leggibile.

```typescript
export const clienteY = extendDesignSystem(cartaDesignSystem, {
    colori: {
        sfondo: '#1b2a3a',
        palette: { secondary: '#6b7a8f', bordeaux: '#5c1a2b', oroChiaro: '#d9b86c' },
    },
});
```

Ogni nome, in kebab-case (`oroChiaro` → `oro-chiaro`), produce la variabile `--bs-oro-chiaro` e le classi `.btn-`, `.btn-outline-`, `.text-bg-`, `.bg-`, `.text-`, `.border-`, `.link-`, `.alert-`, `.list-group-item-`, `.bg-<nome>-subtle`, `.text-<nome>-emphasis`, `.border-<nome>-subtle`:
```html
<button class="btn btn-bordeaux">Prenota</button>
<div class="alert alert-oro-chiaro">Offerta del mese</div>
```

Nomi ammessi: camelCase ASCII, `^[a-z][a-zA-Z0-9]*$` (`oro`, `oroChiaro`, `blu2`), tranne `light` e `dark`, i toni di Bootstrap. Per il resto il nome è libero, come in `$theme-colors` di Bootstrap: un nome che coincide con una classe o una variabile che esiste già (`sm` → `.btn-sm`, `touch` → `.btn-touch`) la colora, e lo sceglie chi lo scrive.

**Garanzie di contrasto (WCAG 2.1).**
- Testo, titoli, link, testo secondario e primary come testo (`--tone-primary-fg`) sono tarati su tutte le superfici del tono (testo e titoli no, se li fissa `colori.testo`: lì solo l'avviso del build): base, card, hover, muted, tertiary, con obiettivo 4.8:1. Il testo secondario punta più in alto, 7:1 (AAA), perché compare in piccolo; se la tinta non ci arriva scende a 4.8:1 come gli altri, prima di arrivare a nero o bianco. Quando la tinta del brand non ci arriva su superfici vicine alla luminanza media, il ripiego è nero o bianco e la garanzia scende a 4.5:1 (AA). Il bordo delle superfici regge ≥3:1 su tutte. Sono le superfici dell'Engine, non i `bg-*-subtle` di Bootstrap: `text-body-secondary` sopra un `bg-primary-subtle` scende sotto AA (nel template 3,8:1), lì il testo va in `text-primary-emphasis`, che Bootstrap deriva proprio per quel fondo. Se le superfici richieste dal design system (`colori.tinta`, con la vividezza che ne deriva, e `colori.sfondo`) collassano su un colore solo, la palette è degenerata (testo, link e fill del primario tutti su nero o bianco) e `generate:statics` si ferma con un errore che nomina brand e superfici; gli altri ripieghi sono riassunti in una riga di avviso del build.
- Se le superfici sono così vivide che nessun colore reggerebbe su tutte, lo scarto fra di loro si riduce da sé fino a farle coincidere: la leggibilità vince sulla separazione.
- La variante emphasis di ogni colore di tema (`.text-*-emphasis`, testo degli alert) regge 4.5:1 sul proprio subtle e sulle cinque superfici; se le funzioni di Bootstrap non bastano si passa a nero o bianco, e se neanche quello basta la build emette un `@warn` con colore e tono.
- Ogni tono ha una polarità reale: con superfici vivide il tono scuro di un brand chiaro ha un fondo chiaro, e si usano le derivazioni per fondo chiaro, compresi il bordo traslucido (cornice del pannello, dropdown, modali) e l'hover dei link.
- Il primary come fill (`$primary`, bottoni, `.bg-primary`) regge 4.5:1 sulla pagina chiara; nel tono scuro è il brand stesso se si stacca dal fondo (3.2:1, con testo leggibile sopra), altrimenti il brand schiarito quanto basta.
- I fondi e i bordi tenui dei colori di tema (`--bs-<colore>-bg-subtle`, `--bs-<colore>-border-subtle`: `.bg-primary-subtle`, `.alert-*`, `.list-group-item-*`) sono il colore mescolato con lo sfondo della pagina del tono, con le proporzioni di Bootstrap (fondo 20% del colore; bordo 40% su fondo chiaro, 60% su fondo scuro), non col bianco o col nero: su una pagina colorata restano della sua famiglia. Il testo `--bs-<colore>-text-emphasis` regge 4.5:1 su quel fondo e sulle superfici del tono. Con `colori.palette.primary` il fill resta l'hex scritto; la variante da testo si ricalcola, e il build avvisa se non regge. Come testo vale `--tone-primary-fg`.
- Testo sopra un fill (bottoni, badge, `--tone-<nome>-color`): nero o bianco, scelto da Bootstrap con `color-contrast` (soglia 4.5:1).
- success/info/warning/danger di serie come testo usano la variante emphasis (il ciano di serie di `.text-info` sul bianco farebbe 1.6:1).
- Stampa: testo, titoli, pannello e card escono neri su bianco qualunque sia il tono a schermo, link compresi; colori d'accento e bordi restano quelli del tono.

Limiti:
- Il fill di una voce di `colori.palette` è l'hex scelto, senza correzione: se non si stacca dal fondo è una scelta visibile di chi l'ha scritta. `generate:statics` lo dice, una riga per colore e superficie sotto 3:1 (WCAG 1.4.11) sui toni che il sito mostra (`auditPaletteContrast` in `color-system.ts`); con superfici vivide un accento simile al brand sparisce.
- `.border-success/-info/-warning/-danger` restano il colore pieno di Bootstrap (un bordo non è testo, nessun contrasto garantito); primary, secondary e i colori di palette sui bordi usano la variante leggibile.
- Il testo della navbar è tarato sullo sfondo della navbar, ≥4.5:1 (con un brand scuro è bianco; il margine 4.8 non è garantito, e in dev un avviso lo segnala). Il bordo della navbar è decorativo, senza contrasto garantito.
- `bg-*-subtle`, `border-*-subtle` e `text-*-emphasis` sono una terna per colore: accoppiarne di colori diversi esce dalla garanzia.

### Chrome del sito: navbar, footer, breadcrumb, movimento

**Navbar e footer.** `navbar.show: false` e `footer.show: false` li tolgono da ogni pagina. `navbar.fissa` aggancia la navbar in cima allo scroll: è `position: sticky` sull'host `app-navbar` e resta nel flusso e nessuna pagina deve riservarle spazio (niente margini da indovinare, vale per ogni ruolo e per `fitViewport`). Quando supererebbe un quinto dell'altezza visibile (zoom del browser, testo ingrandito, telefono in orizzontale, voci che vanno a capo) si sgancia e scorre con la pagina, per non togliere lettura (WCAG 1.4.10). Agganciata, focus da tastiera e ancore si fermano sotto di lei (`scroll-padding-top` da `--navOffset`, WCAG 2.4.11). Lo stesso in fondo: `scroll-padding-bottom` da `--bottomOverlayOffset`, la parte più alta fra la fascia offline (`--bottomBarOffset`), la barra dei cookie (`--cookieBarOffset`, scritta dal banner con la sua altezza reale) e l'angolo del «Torna su» quando c'è. Un overlay fisso in basso di progetto che deve tenere il focus fuori da sotto di sé scrive la propria altezza in una di quelle variabili. Funziona perché `app-navbar` è figlio diretto di `app-root` nella shell: non avvolgerlo in un contenitore. `navbar.superficie` decide lo sfondo di entrambi: `'brand'` è una superficie immersiva ricavata dal brand (`colori.brand`) (il brand pieno se è scuro, un pastello se è chiaro; nel tono scuro un quasi-nero tinto), riconoscibile a colpo d'occhio; `'body'` usa gli stessi valori dello sfondo pagina, senza cesura fra chrome e contenuto (serve ai design system a superficie unica come `muro`). `navbar.marchio.icona: false` toglie l'icona di brand (`navbar.marchio.nome` e `navbar.marchio.dimensioneIcona` ne regolano nome e altezza); QUALE icona mostrare lo decide `brandIcon` in `nav.ts` (vedi «Navigazione Multilivello»).

**Breadcrumb.** Spento di default. Con `breadcrumb.show: true` compare su ogni pagina tranne la home, e un ruolo lo toglie dove non serve. `breadcrumb.stile` sceglie il separatore, `breadcrumb.maxVoci` la soglia oltre cui il percorso si accorcia. Il percorso e il suo override (`breadcrumb` in `nav.ts`) sono in «`app-breadcrumb`».

**Movimento.** Un asse per ogni gesto animato, con tre durate: transizione e fade di pagina (`--movimentoPagina`), comparsa di un pannello — dropdown, lightbox, menu, cookie banner (`--movimentoPannello`), feedback di hover/press su un controllo già visibile — FAB, icone, caret, voci di menu (`--movimentoMicro`); più l'alone dei toggle attivi. Le transizioni dei componenti di Bootstrap (bottoni, campi, collapse, modali, offcanvas…) seguono lo stesso asse: `'svelto'` le lascia di serie, `'scatto'` le dimezza, `'morbido'` le allunga di metà, `'fermo'` le spegne (`$enable-transitions: false`).

| `movimento` | Pagina / comparsa / micro | Alone |
| :--- | :--- | :--- |
| `'fermo'` | spente (0s), fade e transizioni spenti anche nei ruoli | spento |
| `'scatto'` | 0.15s / 0.1s / 0.08s | lieve |
| `'svelto'` (default) | 0.25s / 0.15s / 0.15s | lieve |
| `'morbido'` | 0.45s / 0.28s / 0.2s | marcato |

`prefers-reduced-motion` è rispettato a prescindere dal valore. Una transizione nuova, dell'Engine o tua, usa una di queste tre variabili (mai una durata letterale) e ha la sua guardia `@media (prefers-reduced-motion: reduce) { … none }`: un solo idioma in tutto il codebase. Resta fuori solo l'effetto in loop scelto apposta (`.pulse-live`), anch'esso spento sotto reduced-motion.

**Elevazione, impaginazione, FAB.** `elevazione` è il gruppo di come le superfici si staccano dalla pagina. `elevazione.ombra` dà l'ombra a pannello contenuti, dropdown, menu contestuale, FAB e barre, ed è la scala di Bootstrap (`--bs-box-shadow-sm`/`--bs-box-shadow`/`--bs-box-shadow-lg`, le `.shadow-*`). `elevazione.angoli` dà il raggio d'angolo a tutto il sito, scelto insieme: pannello, dropdown e menu (`--bs-border-radius-xl`, `.rounded-4`; i FAB restano tondi e sotto md il pannello va a filo schermo, senza raggio) e l'intera scala `$border-radius-*` di Bootstrap, quindi bottoni, campi, card, badge e `.rounded-*`. `'vivi'` è tutto a spigolo (per un sito con foto a filo), `'morbidi'` il raggio di sempre col pannello a 0.85rem e Bootstrap di serie, `'tondi'` circa il doppio. La pillola (`.rounded-pill`, `--bs-border-radius-pill`) resta tale; l'immagine ingrandita è arrotondata salvo con `'vivi'`. Ombra e angoli si combinano liberamente (ombra piatta con angoli tondi, o il contrario). `impaginazione` è la geometria del contenuto: `larghezza` la colonna di pannello e breadcrumb (senza pannello il contenuto occupa l'intera riga), `densita` il respiro attorno (sotto la navbar è lo stesso con o senza pannello). `fab.tornaSuSoglia` sposta la comparsa di "torna su"; `fab.cookie` dimensiona il bottone che riporta il banner cookie, a sinistra, dal lato opposto a "torna su". `navbar.badgeNotifiche` sceglie il badge del campanellino.

```typescript
export const istituzionale = extendDesignSystem(cartaDesignSystem, {
    navbar: { fissa: true },
    movimento: 'fermo',
    breadcrumb: { show: true, stile: 'freccia' },
    elevazione: { ombra: 'piatta', angoli: 'vivi' },
});
```

### Bottoni, link e colori del browser

**Bottoni** (gruppo `bottoni`). Bootstrap ha già le variabili per i bottoni, e il design system le riempie prima della compilazione, come per i font: `.btn`, `.btn-sm`, `.btn-lg` e chi li usa (gruppi, bottoni dei componenti dell'Engine) le seguono da soli.
- `forma`: `'angoli'` (default, il raggio di `elevazione.angoli`) o `'pillola'` (`$btn-border-radius*` sul raggio pillola; il bottone del menu mobile resta sul raggio normale, un'icona a pillola non si legge come bottone).
- `font`: quale font dei bottoni, `'principale'` (default), `'titoli'`, `'mono'` o la chiave di un aggiuntivo (`$btn-font-family`). Un nome che non è nessuno dei due ferma la validazione.
- `stile`: come `font.stile`, ma solo le proprietà del testo che hanno senso su un bottone (`textTransform`, `letterSpacing`, `wordSpacing`, `fontWeight`, `fontStyle`, `fontStretch`, `fontVariantCaps`, `fontVariantNumeric`, `fontFeatureSettings`), con gli stessi controlli sui valori. Colori, misure e bordi non ci sono: sono del tema (varianti, `elevazione.angoli`, `forma`). Le funzioni OpenType chieste restano nel taglio dei font.

```typescript
bottoni: { forma: 'pillola', font: 'titoli', stile: { textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 } },
```

**Link** (gruppo `link`). `sottolineatura: 'sempre'` (default) è il link di Bootstrap. `'passaggio'` toglie la sottolineatura e la rimette al passaggio e al focus, ma un link senza sottolineatura si distingue dal testo solo per il colore, e allora WCAG (tecnica G183, errore F73) chiede almeno 3:1 fra link e testo attorno, oltre al 4.5:1 sullo sfondo. Il motore colore cerca, per ogni tono mostrato, il colore del link più vicino a quello di serie che regge entrambe le soglie su tutte le superfici (stessa tinta, schiarita o scurita, poi meno satura); se non c'è, in quel tono il link resta sottolineato e `generate:statics` lo dice in una riga. Succede spesso nel tono scuro: fra un testo chiaro (≥4.5:1 sul fondo) e un fondo scuro non resta posto per un colore a 3:1 da entrambi. Bottoni, voci di menu, `.nav-link` e paginazione non cambiano: Bootstrap non li sottolinea comunque. Un sottoalbero di tono diverso (il pannello chiaro in un sito scuro) segue il suo tono.

**Colori del browser.** Senza un campo da scegliere: selezione del testo (`::selection`, il primary col suo testo leggibile), spunte, radio, range e barra di avanzamento nativi (`accent-color`, il primary) e barra di scorrimento (`scrollbar-color`, bordo e fondo della superficie) prendono i colori del tono, ridichiarati in ogni `[data-bs-theme]` perché un pannello di tono diverso abbia i suoi.

### Ruoli di Pagina (`layout.role`)

Una pagina dichiara CHE COSA è (`layout: { role }`), mai COME appare: navbar, footer, pannello, breadcrumb, smoke, fade, icona di brand e vista a tutto schermo li decide il design system attivo, per ruolo, in `ruoloPagina`. Un ruolo (`SpecRuoloPagina`) si scrive con gli stessi gruppi del design system, così si legge come la cosa che cambia: `navbar` (`show`, `fissa`, `sopra`, `marchio: { icona, nome }`), `footer: { show }`, `breadcrumb: { show }`, `impaginazione: { larghezza }`, i booleani `pannello`, `smoke`, `fade`, `apertura`, `fitViewport`, e `og` (`tipo`, `fondo`, `marchio`: l'og:image delle sue pagine, fusa sopra il gruppo `og` del sito). Nessuno di questi campi esiste sulla singola pagina: per un layout diverso si cambia ruolo o si registra un ruolo nuovo.

**Regola.** Per gli interruttori del sito (tabella sotto) un ruolo spegne, non accende. Conta il design system risolto, default compresi: se il design system non accende una cosa, nessuna pagina la mostra. Un campo che il ruolo non nomina segue il design system.

| Campo del ruolo | Acceso soltanto se il design system risolto ha… |
| :--- | :--- |
| `navbar.show` | `navbar.show` (default `true`) |
| `footer.show` | `footer.show` (default `true`) |
| `breadcrumb.show` | `breadcrumb.show: true` (default `false`) |
| `fade` | `movimento` diverso da `'fermo'` |
| `pannello` | `elevazione.pannello: 'foglio'` (il default) |
| `smoke` | `smoke` scritto (una funzione) |
| `fitViewport` | nessun vincolo: lo decide il ruolo |

**Default, non interruttori.** Questi campi del ruolo non sono nella tabella perché il design system dà il valore di partenza e il ruolo lo cambia liberamente, in entrambe le direzioni (anche accendere ciò che il design system tiene spento). Un ruolo che non li nomina segue il design system.

| Campo del ruolo | Default (design system) | Valori |
| :--- | :--- | :--- |
| `navbar.marchio.icona` | `navbar.marchio.icona` | `boolean` |
| `navbar.marchio.nome` | `navbar.marchio.nome` | `boolean` |
| `navbar.fissa` | `navbar.fissa` | `boolean` |
| `impaginazione.larghezza` | `impaginazione.larghezza` | `'colonna'`, `'ampio'`, `'pieno'` |
| `apertura` | acceso se `shell.apertura` c'è; spento nei ruoli `legal`, `error` e `naked` | `boolean`; mai con `fitViewport` |
| `navbar.sopra` | spento (nessun campo del design system) | `boolean`, con l'apertura accesa nello stesso ruolo |

Un ruolo che estende un altro design system si fonde a ogni livello: `{ navbar: { fissa: true } }` aggiunto a `{ navbar: { show: false } }` li tiene entrambi.

`impaginazione.larghezza` cambia la geometria di tutta la shell sulla rotta: contenuto, navbar e footer si spostano insieme (la navbar non resta sulla larghezza della pagina di prima). `impaginazione.densita` e `navbar.marchio.dimensioneIcona` restano solo del design system, per scelta: variare il respiro da pagina a pagina frammenterebbe l'aspetto senza una ragione di contenuto. Un esempio, una pagina legale stretta con logo da solo: `ruoloPagina: { legal: { impaginazione: { larghezza: 'colonna' }, navbar: { marchio: { nome: false } } } }`.

**Ruoli di serie.**

| Ruolo | Uso | Default dell'Engine |
| :--- | :--- | :--- |
| `'default'` | pagina di contenuto (il ruolo di una pagina senza `layout`) | i default globali del design system |
| `'legal'` | testo lungo: l'Engine lo assegna alle pagine legali generate | niente smoke né apertura, og:image `editoriale` (`LEGAL_CHROME_DEFAULT`), sovrascrivibile in `ruoloPagina.legal` |
| `'error'` | le rotte di errore (`routing.ts`), fuori dalla DSL delle pagine | niente pannello, smoke né apertura (`ERROR_CHROME_DEFAULT`), sovrascrivibile in `ruoloPagina.error` |
| `'naked'` | pagina nuda (landing, embed) | niente navbar, footer, pannello, breadcrumb, smoke né apertura; il fade segue `movimento`. Fisso: `ruoloPagina.naked` è un errore di validazione |

**Ruoli custom.** Un progetto registra un ruolo scrivendone la chiave in `ruoloPagina`, nella patch di `extendDesignSystem`; da lì `layout.role: '<nome>'` è valido in qualunque pagina. `PageRole` accetta qualunque stringa (con l'autocomplete sui quattro di serie): il controllo lo fa `buildSite()` al boot, che si ferma con un errore leggibile su un ruolo né di serie né registrato (conta la chiave propria: `'toString'` non è un ruolo). Un ruolo custom non eredita i default di `'error'` o `'legal'`: i campi che non nomina seguono i default globali. Per partire da uno di quei default, componilo (`ERROR_CHROME_DEFAULT` e `LEGAL_CHROME_DEFAULT` sono esportati da `design-system-presets.ts`).

```typescript
// design system di progetto
export const mioDesign = extendDesignSystem(cartaDesignSystem, {
    breadcrumb: { show: true },
    ruoloPagina: {
        legal: { breadcrumb: { show: false } },   // niente breadcrumb sulle policy
        mappa: { fitViewport: true },          // ruolo custom per una vista a tutto schermo
    },
});
```
```typescript
// pages/*.pages.ts — la pagina dichiara cosa è, non come appare
{ path: 'chi-siamo', pageType: PageType.About, title: 'chiSiamoNav', component: () => import('./about.component').then(m => m.AboutComponent) },               // 'default'
{ path: 'landing', pageType: PageType.Landing, title: 'landingNav', layout: { role: 'naked' }, component: () => import('./landing.component').then(m => m.LandingComponent) },
{ path: 'mappa', pageType: PageType.Mappa, title: 'mappaNav', layout: { role: 'mappa' }, component: () => import('./mappa.component').then(m => m.MappaComponent) },
```

#### Vista a tutto schermo: `fitViewport`

Per viste in cui lo scroll di pagina spezzerebbe l'esperienza (mappe, giochi, dashboard). Un ruolo con `fitViewport: true` rende il `<main>` full-bleed: niente container, padding, pannello, breadcrumb né footer, e niente smoke salvo un `smoke: true` (o una funzione) nel ruolo, e una regola CSS (`.fit-viewport`) fa riempire al contenuto lo spazio sotto la navbar, senza scroll se il contenuto ci sta. La navbar resta, se il ruolo e il design system la tengono. Vale per tutte le pagine di quel ruolo: per una pagina isolata registra un ruolo custom dedicato, come `mappa` sopra.

Lato pagina serve una cosa: l'elemento radice del componente cresce con `flex-grow-1` (o `h-100`). L'Engine dà già `display: block` all'host di ogni pagina e, in full-bleed, costruisce la catena flex fino al viewport adattandosi a navbar, footer e orientamento, anche in SSR.

#### Apertura del sito: `shell.apertura`

La fascia fra la navbar e il contenuto, a tutta larghezza: un'immagine con un titolo, un claim, un invito all'azione. È un componente del progetto, dichiarato una volta nella shell di `site.ts`, che estende `BaseAperturaComponent` (Engine): la shell lo disegna in cima a `<main>`, prima di breadcrumb e pannello, su ogni pagina il cui ruolo lo tiene acceso.

```typescript
// site.ts — in differita come le pagine: fuori dal bundle iniziale, e il server aspetta il caricamento (l'HTML la contiene già)
buildSite({ shell: { apertura: () => import('./components/shared/apertura/apertura.component').then(m => m.AperturaComponent) } });
```
```typescript
// components/shared/apertura/apertura.component.ts
@Component({
    selector: 'app-apertura', imports: [AperturaImmagineComponent],
    template: `
        @if (ruolo() === 'vetrina') {
            <app-apertura-immagine [immagine]="{ src: 'assets/img/vetrina.jpg', alt: '' }" altezza="meta">
                <h1>…</h1> <a class="btn btn-primary" …>…</a>
            </app-apertura-immagine>
        }`,
})
export class AperturaComponent extends BaseAperturaComponent { }
```
- **Cosa sa la base**, aggiornato a ogni navigazione: `pagina()` (il `PageType`, `null` sulle rotte d'errore), `ruolo()`, `lingua()` e `contenuto()` (ciò che il `contentLoader` della pagina ha già caricato, tipizzato con `BaseAperturaComponent<T>`). Il template è libero: un'apertura per tutto il sito, una per ruolo, una per pagina. Se non disegna niente non occupa spazio.
- **Chi la spegne**: un ruolo, con `apertura: false`. Di serie è spenta nei ruoli `legal` (testo da leggere subito), `error` e `naked`; `ruoloPagina.legal.apertura: true` la riaccende. Con `fitViewport` non c'è mai: la vista a tutto schermo è tutta della pagina.
- **Il titolo**: un `<h1>` nell'apertura sta dentro `<main>`, quindi il link «Salta al contenuto» ci arriva; la pagina sotto non ne vuole un secondo.
- **`app-apertura-immagine`** (Engine) è il blocco pronto: immagine a tutta larghezza (`immagine: { src, alt }`, `alt` obbligatorio, `''` se decorativa), testo bianco sopra un velo nero al 60% (≥ 5.7:1 su qualunque foto, anche bianca), link sottolineati e anello del focus bianco. `altezza`: `'schermo'` (100svh), `'meta'` (50svh, il default), `'contenuto'`; è un'altezza minima, il testo ingrandito la allunga invece di essere tagliato. `velo: 'riquadro'` mette il velo solo dietro il testo e lascia l'immagine piena. Senza immagine il fondo è il colore `primary`. L'immagine si carica con priorità alta (è quasi sempre l'LCP). Coi colori forzati il testo ha un fondo pieno di sistema.

#### Navbar sopra l'apertura: `navbar.sopra`

`navbar: { sopra: true }` in un ruolo mette la navbar sopra l'apertura. Finché la pagina è in cima la navbar perde il suo sfondo e diventa un velo nero al 60% con testo bianco: bianco su quel velo supera 5.7:1 sopra qualunque immagine, quindi il contrasto non dipende dalla foto. Scorrendo (oltre 8 px) o aprendo il menu mobile torna la navbar di sempre, con la transizione di `movimento` (nessuna sotto `prefers-reduced-motion`); i dropdown restano coi colori del design system anche sopra il velo. Con i colori forzati (Windows a contrasto elevato) la barra resta piena: il browser terrebbe la trasparenza del velo.

**Sotto la barra ci va solo chi lo chiede.** Di serie il contenuto parte sotto la navbar, come senza `navbar.sopra`: nessun testo né controllo finisce sotto la barra (WCAG 1.4.3, e 2.4.11 per il focus da tastiera), qualunque cosa disegni l'apertura. Ci sale solo un elemento dell'apertura con la classe `sotto-navbar` (`app-apertura-immagine` la porta già): il suo sfondo sale sotto la barra fino al bordo della finestra, e il suo contenuto resta sotto di lei, perché la classe gli dà anche il padding dell'altezza della barra (`--navSopra`, misurata dalla navbar). Margine e padding si annullano, quindi all'idratazione il contenuto non si sposta. **Il velo c'è solo se qualcosa sta davvero sotto la barra**: su una pagina del ruolo dove l'apertura non disegna niente, o non usa `sotto-navbar`, la navbar resta piena (lo decide il CSS con `:has()`, già giusto nell'HTML del server).

```typescript
ruoloPagina: { vetrina: { navbar: { sopra: true }, breadcrumb: { show: false } } },
```
Vuole l'apertura nel ruolo: `navbar.sopra` con `fitViewport` o con `apertura: false` ferma la validazione, e con un ruolo `navbar.sopra` senza `shell.apertura` si ferma `buildSite`. Con `navbar.fissa` la barra resta agganciata e diventa piena allo scorrimento; senza, scorre via con la pagina come sempre.

**La struttura di `<main>`.** `<main id="main-content">` è il landmark a tutta larghezza: dentro, l'apertura (`.apertura`) e poi la colonna del contenuto (`.main-corpo`, con larghezza della shell, respiro e pannello). Senza apertura il disegno è identico a prima. Una regola di progetto su `#main-content` che ne toccava padding o larghezza va spostata su `#main-content > .main-corpo`.

### Font: tre ruoli e gli aggiuntivi, come i colori

I font funzionano come i colori: tre ruoli prendono il posto dei font di Bootstrap, e gli aggiuntivi ne seguono le regole con una chiave tua. Tutto si dichiara nel gruppo `font` del design system e si compila dentro Bootstrap (`styles/engine/bootstrap.scss`): nessuna variabile parallela, nessun file a parte.

| Campo | Prende il posto di | Cosa cambia | Assente |
| :--- | :--- | :--- | :--- |
| `font.principale` | `$font-family-base` → `--bs-body-font-family` | Corpo e tutto ciò che eredita; il font delle og:image | Lo stack di sistema di Bootstrap |
| `font.mono` | `$font-family-monospace` → `--bs-font-monospace` | `code`, `pre`, `kbd`, `samp`, `.font-monospace`, l'editor Markdown | Lo stack monospace di Bootstrap |
| `font.titoli` | `$headings-font-family`, `$display-font-family` → `--bs-font-headings` | `h1`-`h6`, `.h1`-`.h6`, `.display-*` | Il font del corpo |
| `font.aggiuntivi` | — | Un record `{ chiave: font }`: ogni voce dà la classe `.font-<chiave>` e la variabile `--bs-font-<chiave>` | Nessuna voce |

Ogni valore è una voce di `SystemFont` o un `CustomFontDef`. Le chiavi degli aggiuntivi sono camelCase ASCII come i nomi di `colori.palette` (`firmaAutore` → `.font-firma-autore`, `--bs-font-firma-autore`); `sansSerif`, `monospace`, `headings` ed `emoji` sono già di Bootstrap o dell'Engine e vengono rifiutate. `principale`, `titoli` e `mono` sono ammesse con un avviso al build: in `font.stile` e `bottoni.font` quei nomi indicano il ruolo, non l'aggiuntivo. Accanto alle classi di serie di Bootstrap c'è `.font-emoji` (`--bs-font-emoji`): le emoji a colori del sistema davanti al font del corpo.

```typescript
// components/shared/design-systems/editoriale.design-system.ts (import di extendDesignSystem e cartaDesignSystem come in clienteX)
import { SystemFont } from '../../../core/engine/font-system';

export const editoriale = extendDesignSystem(cartaDesignSystem, {
    font: {
        titoli: SystemFont.OpenSans,
        mono: SystemFont.JetBrainsMono,
        aggiuntivi: { firma: { key: 'firma', faces: ['Firma.woff2'] } },   // .font-firma, --bs-font-firma
    },
});
```
```html
<blockquote class="font-firma">…</blockquote>
<div class="font-monospace">…</div>
```
```scss
// styles/app/_brand.scss: una regola che le classi non coprono
.card:hover .titolo { font-family: var(--bs-font-firma); }
```

Si serve solo ciò che il design system dichiara: `@font-face`, l'endpoint `/cdn-cgi/font` e le og:image conoscono i font del gruppo `font`, nessun altro. Estendendo un design system, `aggiuntivi` si fonde chiave per chiave come la palette: una voce ereditata resta, non si toglie.

#### Lo stile di ogni font

Il ruolo dice quale font; `font.stile` dice come si presenta, ogni volta che quel font compare: proprietà CSS libere per ruolo (`principale`, `mono`, `titoli`) o per chiave di un aggiuntivo, scritte come lo `style` di un componente React o Vue, coi tipi di `csstype` (completamento nell'editor, errore di `tsc` su un nome sbagliato). Per un font di soli titoli che ha solo le maiuscole:

```typescript
font: {
    principale: cormorant,
    titoli: rubanok,
    stile: {
        titoli: { textTransform: 'uppercase', letterSpacing: '0.02em' },   // h1-h6, .h1-.h6, .display-*
        mono: { color: 'var(--bs-secondary-color)' },                       // code, kbd, samp, pre, .font-monospace
        firma: { fontStyle: 'italic' },                                     // .font-firma (un aggiuntivo)
    },
},
```

| Chiave | Dove finisce lo stile |
| :--- | :--- |
| `titoli` | il segnaposto `%heading` di Bootstrap (`h1`-`h6`, `.h1`-`.h6`) e i `.display-*` della sua mappa `$display-font-sizes`: se Bootstrap ne aggiunge, lo stile li segue |
| `mono` | `code`, `kbd`, `samp`, `pre` (gli elementi a cui il reboot di Bootstrap dà il font del codice) e `.font-monospace` |
| `principale` | `body`: le proprietà che si ereditano (un maiuscolo, un colore) valgono per tutto il sito |
| chiave di un aggiuntivo | la sua `.font-<chiave>` |

Lo stile si compila dentro Bootstrap, dopo di lui (`styles/engine/bootstrap.scss`), e vale anche senza il font del ruolo (titoli che seguono il corpo). Vince sulle regole di Bootstrap a parità di selettore, come il peso 500 dei titoli; lo SCSS del progetto vince ancora su di lui. Le lunghezze sono stringhe con l'unità (`'0.02em'`), un numero solo dove CSS lo ammette senza (`fontWeight: 600`, `lineHeight: 1.1`); i token si leggono nei valori (`var(--bs-secondary-color)`). Un colore qui è un colore "duro", come `colori.testo`: nessun controllo di contrasto, e su `mono` vale anche per `kbd`, che Bootstrap disegna chiaro su fondo scuro. Estendendo un design system lo stile si fonde per ruolo e proprietà per proprietà: un preset in maiuscolo resta in maiuscolo quando il figlio aggiunge una spaziatura.

La validazione rifiuta una chiave che non è un ruolo né un aggiuntivo, `fontFamily`, `font` e `all` (il font lo sceglie il ruolo), una proprietà non in camelCase (niente `'text-transform'` né variabili CSS), e un valore che uscirebbe dalla dichiarazione o caricherebbe una risorsa (`;`, `{`, `}`, `<`, `>`, `\`, `!`, commenti, `#{`, `url(`, `image-set(`, caratteri di controllo, virgolette non chiuse). È uno stile di base, non un foglio di stile: media query, `:hover`, annidamenti e un livello solo di titolo (solo `h1`) restano allo SCSS del progetto. Le funzioni OpenType che chiede (`fontFeatureSettings: '"ss01" 1'`, `fontVariantLigatures: 'discretionary-ligatures'`) restano nel taglio dei font (`fontFeatures` in `font-system.ts`). Le og:image ne prendono `textTransform` e `letterSpacing` di `titoli`, per il titolo dell'anteprima; il resto no, e per un testo diverso nell'anteprima c'è `og.testo`.

`generate:statics` mette in `index.html` un `<link rel="preload" as="font">` per la sola faccia regolare (400, latin) del font principale (riconoscibile da `data-statics="font-preload"`, tolto e rimesso a ogni build): con `font-display: swap` il testo comparirebbe nel font di ripiego e salterebbe a quello vero appena scaricato; dichiararlo prima del CSS lo fa partire subito. Se il principale non ha una faccia regolare, il tag non c'è.

Mentre il file si scarica, il testo compare nella famiglia generica dello stack (`sans-serif`, `serif`, `monospace`): il font che il visitatore ha scelto nel browser, senza ripieghi calcolati dall'Engine. Alle visite successive il file è in cache.

`SystemFont` è il catalogo dei font che l'Engine sa installare nel container, 27 voci: sans `Roboto`, `Noto`, `Liberation`, `DejaVu`, `OpenSans`, `Lato`, `SourceSans`, `FiraSans`, `Montserrat`, `Raleway`, `Barlow`, `Overpass`; serif `NotoSerif`, `LiberationSerif`, `DejaVuSerif`, `Merriweather`, `Vollkorn`, `LinuxLibertine`; monospazio `LiberationMono`, `DejaVuMono`, `JetBrainsMono`, `SourceCodePro`, `Hack`, `FiraMono`, `Inconsolata`; calligrafici `Pacifico`, `Parisienne` (una faccia sola: per titoli, firme e marchi, non per il corpo). Ogni voce di `SYSTEM_FONTS` porta il suo pacchetto Alpine (`pacchetto`) e le facce statiche che il pacchetto contiene: quelle mancanti (il corsivo di `FiraMono` e `Inconsolata`, tutto tranne la regular nei calligrafici) le sintetizzano browser e og:image, come per un font del progetto. I preset del template usano solo voci del catalogo; un font fuori catalogo è un `CustomFontDef` nella cartella `fonts/` (sotto), anche in `principale`.

Al browser ogni font arriva come lo serve Google Fonts: in WOFF2 e tagliato in due sottoinsiemi di caratteri, `latin` (italiano, inglese, le lingue dell'Europa occidentale, punteggiatura e simboli comuni) e `altro` (latino esteso, greco, cirillico…), ognuno con il suo `@font-face` e il suo `unicode-range` (`FONT_SUBSETS` in `font-system.ts`). Il browser scarica solo i sottoinsiemi dei caratteri che la pagina usa: una pagina in italiano scarica Merriweather regular in 20 KB invece dei 100 del file d'origine. Il taglio lo fa HarfBuzz, il motore di Google Fonts (`harfbuzzjs`), la compressione l'encoder WOFF2 di Google (`wawoff2`), tutti e due in WebAssembly. Per i `SystemFont` lo fa `generate:statics`, in `frontend/fonts-web/`; per i font del progetto il server all'avvio, in sottofondo, con una copia nella cache delle immagini. Ogni file è riletto e confrontato con la faccia dichiarata. Del taglio restano le funzioni tipografiche che il browser usa da sé (legature, crenatura, diacritici), quelle delle proprietà CSS standard (`font-variant-numeric`, `font-variant-caps`, `font-variant-position`) e quelle che chiede `font.stile`; un insieme stilistico (`ss01`, `salt`) chiesto con `font-feature-settings` solo nello SCSS del progetto no. Le og:image disegnano i file interi. Il sottoinsieme `latin` del regular del font principale è precaricato (`<link rel="preload" type="font/woff2">`), e `font-display: swap` mostra il testo subito nella famiglia generica.

In sviluppo, fuori dal container, i file dei `SystemFont` dichiarati non sono installati: `generate:statics` scarica gli stessi pacchetti Alpine, dallo stesso ramo fissato nel `frontend/Dockerfile` (`ARG NODE_IMAGE`), in `node_modules/.cache/br1-fonts/`, ne controlla l'identità e li usa per il WOFF2 e per le og:image del server di sviluppo. Sito e anteprime in sviluppo usano così gli stessi file della produzione. La prima volta scarica qualche MB (il font emoji ne pesa circa 10), poi riusa la cache; senza rete è un avviso, e il browser usa la sua famiglia generica.

Nell'immagine entrano solo i font che il design system attivo dichiara: `scripts/build/font-packages.ts` calcola dal sito i pacchetti Alpine dei suoi `SystemFont` (più `font-noto-emoji`, le emoji delle og:image), e il `frontend/Dockerfile` installa quelli e nessun altro, nello stage di build e in quello runtime, dove dopo `apk add` restano solo i file delle facce dichiarate. Nessuna lista a mano da tenere in pari col design system. Sono self-hosted: il browser riceve i file reali via `@font-face` dall'endpoint `/cdn-cgi/font/:key/:index/:subset` (`server/routes/system-font.ts`), e le og:image disegnano lo stesso file, registrato dal suo percorso (`server/canvas-fonts.ts`). La build Docker lo garantisce: `scripts/checks/system-fonts-installed.ts` legge da ogni file dei `SystemFont` dichiarati, e del font emoji, famiglia, peso e stile, li confronta con la dichiarazione e registra il file nel motore che disegna le og:image; un file diverso da quello dichiarato o che non si apre ferma il build. Il resto del catalogo lo verifica la CI del template, che installa tutti i pacchetti e controlla ogni faccia (job «Catalogo font», `docker build --target catalogo-font`, che lancia lo stesso controllo con `--tutti`).

**`font.scala`** (numero, default `1`) moltiplica la base del rem: `html { font-size }` diventa `scala × 100%` (`--fontScala`, `_base.scss`), quindi in percentuale sopra la dimensione che l'utente ha scelto nel browser, mai in px. Tutto ciò che è in rem cresce insieme, nella stessa proporzione: corpo, titoli, `--fs-sm`/`--fs-xs`, spazi (`--space-*`), `--touchTarget` e pastiglie. È la leva per un font con l'occhio piccolo (un Garamond a 16px si legge come un sans da 13px): alzare solo `--bs-body-font-size` lascerebbe indietro i gradini in rem fissi, con un corpo più grande degli `h6`. Ammesso fra 0.875 (sotto, il corpo scende verso `--fs-xs`) e 1.5; breakpoint e misure in px non cambiano.

**`CustomFontDef`**, in qualunque campo del gruppo `font`:
- `key`: `[a-zA-Z0-9_-]+`, diversa da ogni voce di `SystemFont`. La stessa `key` in due campi è lo stesso font: le due definizioni devono coincidere, o il build si ferma;
- `family`: facoltativa, vale la `key`; se c'è, non vuota, senza `"`, `\`, `;`, `{`, `}`, `<`, `>` né a capo;
- `faces`: almeno una. Un nome di file da solo (`'Firma.woff2'`) è la regular, peso 400 stile normale; per le altre si scrive `{ file, weight, style }`. `file` è il nome di un file (niente cartelle, `/`, `\` o `..`) con estensione `.ttf`, `.otf`, `.woff` o `.woff2`; `weight` 400 o 700; `style` `'normal'` o `'italic'`; un file per peso e stile (due file con lo stesso peso e stile fermano il build: uno sparirebbe senza dirlo; i `latin` e `latin-ext` di Google Fonts vanno uniti in un file). Di solito basta la regular: browser e og:image sintetizzano bold e italic mancanti. Ogni formato vale anche per l'og:image, WOFF2 compreso, senza conversioni (vedi «Font e misura del testo» sotto).

- `generic`: facoltativa, la famiglia generica che chiude lo stack (`'sans-serif'`, `'serif'`, `'monospace'`, `'cursive'`). È ciò che si vede mentre il file si scarica: senza, vale quella del ruolo (`monospace` in `font.mono`, `sans-serif` altrove), e un font con le grazie o calligrafico compare per un attimo in un bastoni. Un font con le grazie scrive `generic: 'serif'`.

**Dove stanno i file custom.** Nella cartella `fonts/` accanto a `global-settings.json`, alla radice del progetto, senza passare dal mapping degli asset.
- In produzione la cartella è un volume Docker (`BR1_FONTS_DIR`, vedi [DOCKER_README.md](../DOCKER_README.md)); il server ne registra i file all'avvio, e nel container una faccia che manca o non si apre ferma l'avvio.
- In sviluppo il server la trova da sé accanto al `global-settings.json` che legge, quindi alla radice del progetto, con `npm start`, `npm run dev` o `ng serve` (`FONTS_DIR` la sostituisce). Il taglio e la conversione in WOFF2 avvengono alla prima richiesta di ogni faccia, qualche secondo la prima volta.
- All'avvio il server legge ogni faccia dal file e controlla che sia quella dichiarata: un grassetto scritto come regular, o un corsivo come dritto, è un errore (nel container ferma l'avvio, in sviluppo un avviso). Un 400 accetta un file sotto peso 550 (un Light o un Medium come regular vanno bene), un 700 da 550 in su; un font variabile vale per ogni peso del suo asse `wght`, e per entrambi gli stili se ha un asse `ital` o `slnt`.
- I font delle og:image si registrano una volta per processo: dopo aver sostituito un file in `fonts/`, riavvia il server.

**Licenza: la cartella non va su git di serie.** `.gitignore` ignora `fonts/*`: un font comprato di solito si può usare sul sito ma non ridistribuire, e un repo pubblico (o un repo che un giorno lo diventa) lo ridistribuirebbe. Il file si copia a mano sul server, nella `fonts/` del checkout (o nella cartella di `BR1_FONTS_DIR`), come il `.local`. Un font libero (OFL, Apache) si può versionare file per file, con un'eccezione nel `.gitignore` del progetto: `!/fonts/Firma.woff2`. Nel dubbio sulla licenza, il file resta fuori.

La `family` di un `CustomFontDef` è un'etichetta, sui due lati: nel browser `@font-face` la lega all'URL del file, nelle og:image il server registra il file sotto un nome interno (`br1-<key>`). Il nome scritto dentro il file non conta mai, e un font installato con lo stesso nome non può prenderne il posto.

I consumer (`theme-scss.ts`, `server.ts`, `ImgBuilderService`, `PreviewBuilder`) leggono `ContestoSito.config.fonts`, il risultato di `resolveFonts()`, mai il design system direttamente.

### Effetto smoke

Un'atmosfera di particelle dietro il contenuto, puramente decorativa, spenta di default. Si scrive come il footer di `nav.ts`: una funzione che riceve un builder già riempito e cambia solo quello che le serve.

```typescript
// nel design system
smoke: (s) => s.atmosfera('nebbia'),                          // un'atmosfera pronta, nel colore del brand
smoke: (s, ctx) => s.atmosfera('bruma').colore(ctx.campioni.sabbia).densita('rada'),   // poi una parte alla volta
smoke: (s) => s.colore('oro'),                               // senza atmosfera: si parte da quello che c'è
smoke: false,                                                // spento (anche sopra un preset che lo accende)
```

**Da dove parte il builder.** In un design system scritto da zero, dall'atmosfera di serie (`pulviscolo` nel colore del brand); con `extendDesignSystem`, da quella del preset esteso (le due funzioni girano una dopo l'altra sullo stesso builder); in un ruolo, da quella del sito. `atmosfera(...)` è facoltativo: riempie tutte le parti tranne il colore, e rimette la velocità a quella di `movimento`.

**Ogni parte, due livelli.** Un nome è la scala (la gestione dell'atmosfera), un numero il valore effettivo (l'impostazione custom). Le scale stanno in `core/engine/smoke.ts`.

| Metodo | Nomi | Numero | Se non lo chiami |
| :--- | :--- | :--- | :--- |
| `atmosfera` | `'pulviscolo'` (granelli di polvere che non si toccano), `'bruma'` (sbuffi sparsi che si sfiorano), `'nebbia'` (un velo continuo di sbuffi grandi che si fondono), `'foschia'` (un velo enorme, lento, tenue) | — | `pulviscolo` |
| `particelle` | `'fini'`, `'medie'`, `'ampie'` | raggio in px, 1–800 (sotto i 900 px di schermo scende in proporzione) | dall'atmosfera |
| `densita` | `'rada'`, `'media'`, `'fitta'`: metà, uguale, doppio di quelle dell'atmosfera | particelle per milione di px, 0.5–200 (uno schermo Full HD ne ha 2) | dall'atmosfera |
| `velocita` | `'quieta'`, `'calma'`, `'viva'` (metà, uguale, doppio della velocità dell'atmosfera) | px al secondo, 0–400 | da `movimento`: `morbido` quieta, `svelto` calma, `scatto` viva |
| `presenza` | `'sussurro'`, `'presente'`, `'protagonista'` | opacità del velo, 0.01–1: dove le particelle si sovrappongono, insieme arrivano lì, quante che siano | dall'atmosfera |
| `colore` | `'brand'`, `primary`, `secondary`, un nome di `colori.palette` (anche `info`, `success`, `warning`, `danger`, se la palette li sostituisce) | un hex `#RGB`, `#RRGGBB`, `#RRGGBBAA` | `'brand'` |

Il colore è la tinta a cui l'atmosfera si ispira, risolta per tono come il resto del tema: lo smoke segue chiaro e scuro, anche col selettore di `tono.sito: 'scelta'`. Con un campionario un hex dev'essere un campione (`colore(c.sabbia)` o `colore(ctx.campioni.sabbia)`).

**Lo smoke si vede sempre.** Lo smoke sta sopra il fondo della pagina, quello che risulta da `colori.sfondo` e `colori.tinta`. Il motore colore, in build, prende il colore scelto in ogni tono (il fill del primary per `'brand'`, il colore di palette, l'hex) e, se sul fondo di quel tono non arriva a 3:1, ne sposta la luminosità quanto basta: tinta e saturazione restano, salvo abbassare la saturazione dove lo schermo non la mostra (un giallo scurito diventa un oliva, non un marrone). Un colore che regge già resta quello. Così un `#b5d9ff` su un `colori.sfondo` chiaro diventa un azzurro più profondo, e sul tono scuro resta il suo. Per uno smoke discreto si abbassa `presenza`, non si cerca un colore che sparisce. I semantici di Bootstrap (`info`, `success`, `warning`, `danger`) valgono solo se il design system li sostituisce in `colori.palette`: quelli di serie il motore non li corregge, e il builder li rifiuta.

La funzione riceve anche il contesto (`ctx`: `movimento`, `campioni`, i nomi di `palette`), e restituisce il builder o niente.

**Dove si vede: lo decide il ruolo.** Acceso nel design system, lo smoke c'è su ogni pagina, tranne dove il ruolo lo spegne: di serie `'legal'`, `'error'`, `'naked'` e le viste `fitViewport`. Il pannello non conta: in un design system senza foglio (`elevazione.pannello: 'superficie'`) il testo sta sopra lo smoke, e per un titolo c'è `.velo-sfondo`. In `ruoloPagina` lo smoke è un interruttore che spegne (`false`), accende anche in una vista `fitViewport` (`true`), o accende e cambia l'atmosfera di quel ruolo partendo da quella del sito:

```typescript
ruoloPagina: {
    vetrina: { smoke: (s) => s.densita('fitta').presenza('protagonista') },   // il ruolo della pagina «Che faccio», più densa
    mappa: { fitViewport: true, smoke: false },
},
```

Come per gli altri interruttori, un ruolo non riaccende uno smoke che il design system tiene spento. Fra due pagine con atmosfere diverse le particelle vecchie svaniscono mentre le nuove compaiono; anche la prima atmosfera compare piano.

**Il movimento.** Le particelle curvano in una corrente lenta invece di andare dritte, alla stessa velocità a 60 o 120 Hz. Con `movimento: 'fermo'` lo smoke è un fotogramma immobile: si vede, non si muove, e non c'è niente da mettere in pausa.

**Preferenze che lo tolgono.** Con colori forzati, `prefers-contrast: more` o `prefers-reduced-transparency: reduce` lo smoke non c'è (`SMOKE_SPENTO_QUERY` in `smoke.ts`): il CSS ne nasconde l'host, il componente non disegna, e né il pulsante di pausa né `app-motion-toggle` compaiono. Un fondo colorato e semitrasparente dietro il testo è proprio quello che queste preferenze chiedono di togliere.

**Pausa (WCAG 2.2.2).** Un movimento che parte da solo e dura più di 5 secondi deve potersi fermare. `prefers-reduced-motion` lo spegne già per chi lo ha chiesto al sistema; per tutti gli altri `AppearanceService` espone `smokeAvailable` (il design system lo accende, almeno un ruolo lo mostra e si muove?), `smokePaused()` e `setSmokePaused(paused)`; il `SmokeEffectComponent` li ascolta (in pausa il loop si ferma e il canvas si svuota, alla ripresa le particelle ripartono da dove erano). La scelta si ricorda sul dispositivo (voce `smokePaused`, `Technical`: preferenza chiesta dall'utente, esente da consenso, elencata nella Cookie Policy solo se lo smoke si muove). La shell monta già il pulsante `app-motion-pause` (sopra quello dei cookie): nessun sito deve fare niente. Finché il banner dei cookie è aperto il pulsante è nascosto, e lo sfondo resta fermo su un fotogramma: riparte quando il visitatore risponde al banner. Per una voce in più (impostazioni, footer) c'è `<app-motion-toggle />`, che non compare da solo se lo smoke è spento, fermo **o se nessuna pagina lo mostra** (il builder lo conta come spento): un sito senza effetto non ha niente da fermare e non ha bisogno di una pagina di impostazioni per questo.

```typescript
// Facoltativo, oltre al pulsante flottante — nav.ts, nel footer (o in una pagina di impostazioni: `<app-motion-toggle />`)
g.addCustom(MotionToggleComponent, { inputs: { hint: false } });
```

Un nome fuori scala, un numero fuori limite, un colore che il tema non ha o fuori campionario fermano il build col nome del design system e del ruolo (`"demo.design-system.ts:12".ruoloPagina.vetrina.smoke: densita("tanta"): …`). In `aspetto.smoke` l'effetto arriva già risolto in valori effettivi (`SmokeSettings`), e quello di un ruolo nella chrome della rotta.

### og:image generata

Perché esiste: un'anteprima social disegnata a mano per ogni pagina non scala, e un'immagine unica per tutto il sito non dice nulla della pagina condivisa. L'Engine genera l'og:image di ogni pagina in SSR, con il titolo della pagina, i colori e il font del sito. La pagina la dichiara con `otherSEO.ogImage` (vedi «`OgImageRef`: asset statico o blob dinamico»); qui c'è come viene disegnata.

**L'aspetto viene dal design system.** Nessun colore, font o raggio è scelto apposta per l'og:image: `derivaOg` (`core/engine/og-derivato.ts`) li ricava da quello che il sito già usa, così l'anteprima è riconoscibile come il sito che apre.

| Cosa | Da dove |
| :--- | :--- |
| Tono | Uno per sito, uguale per ogni pagina, foto comprese, e per chiunque la veda (un crawler non ha un tema): il tono fisso del sito (`tono.sito: 'light'`/`'dark'`); con `'auto'` o `'scelta'`, scuro se il pannello è scuro (`tono.pannello`), se no chiaro |
| Fondo | Il fondo pagina di quel tono; il brand con `og.fondo: 'brand'` |
| Riquadro | La superficie del pannello, col raggio di `elevazione.angoli`; nessuno senza pannello |
| Ombre | Quelle di `elevazione.ombra`: l'ombra del pannello sotto riquadro, badge e chip sulle foto, quella della navbar sotto la fascia |
| Fascia in alto | La navbar, solo con `navbar.superficie: 'brand'`: suo fondo, suo testo, icona e nome dentro |
| Titolo e testo | Il colore dei titoli e il testo attenuato della superficie su cui stanno, mai presi da un'altra (sotto 3:1, nero o bianco) |
| Accento (barretta, filetto) | Il brand se regge 3:1 sulla superficie, altrimenti il primary di quel tono; mai sulla fascia |
| Marchio | `og.marchio` (`{ icona, nome }`), di serie quello della navbar (`navbar.marchio`) |
| Font | Il titolo in `font.titoli` (o `font.principale`) con il suo `font.stile.titoli` (maiuscolo, spaziatura); il resto in `font.principale` |

Regole che reggono ogni combinazione: l'icona del sito sta sopra il fondo, e se meno di metà dei suoi pixel regge 3:1 su ciò che ha sotto va su una chip, del colore su cui ne regge di più (sopra una foto la chip c'è sempre); testo mai sotto 26px, icona mai sotto 48px, nome nella fascia mai sotto 30px; un titolo va a capo per grafemi e preferisce meno righe a parità quasi di grandezza; un trattino spaziato («A — B») resta attaccato alla parola prima; un titolo con emoji parte da una grandezza un po' più bassa; per l'arabo e le altre lingue da destra a sinistra l'impaginazione si specchia. Le scritture non latine usano il ripiego del font (sotto): l'impaginazione regge, il disegno dei glifi è quello del ripiego.

**Tre stili** (`og.tipo`, di serie `'copertina'`; le pagine legali `'editoriale'`), ognuno con e senza foto: lo stile è una scelta del sito e dei ruoli, non dipende dalla foto.
- **`copertina`**: tutto centrato, il marchio in alto (o nella fascia), il titolo grande, una barretta d'accento, il sottotitolo. In home (anche in `editoriale`) il titolo è il nome del sito, salvo un titolo dato dal `contentLoader`, e sotto compare anche la descrizione del sito (`description` di `site.ts`) se è diversa dal sottotitolo. Con una foto: la foto a tutta pagina, un velo della superficie del tema (il pannello, o il fondo) e il testo nei suoi colori, nello stesso tono delle altre og:image. Il velo è il minimo che porta il testo a soglia sulla foto vera: misurato sotto il testo, alla scala del tratto, sul pixel al 99,5° percentile (4.5:1 il testo, 3:1 il titolo, mai meno del 25%), con una vignetta dello stesso colore verso i bordi.
- **`editoriale`**: il testo in alto sul lato d'inizio, sopra la barretta d'accento. Con una foto: testo sulla superficie da un lato (il 58% della larghezza, il 66% con un titolo oltre 40 caratteri), foto dall'altro.
- **`scheda`**: l'icona e il titolo in alto. Con una foto: fondo sfocato, foto intera, chip col marchio e badge col titolo sulla superficie del tema, col filetto d'accento.

**Per ruolo.** L'og:image di una pagina segue il suo ruolo di design: pannello e navbar spenti dal ruolo spariscono anche dall'immagine (niente riquadro, niente fascia), e `ruoloPagina.<ruolo>.og` cambia impaginazione, fondo e marchio per le sue pagine, fuso campo per campo sul gruppo `og` del sito. Il tono e `og.testo` restano del sito. Di serie il ruolo `'legal'` è `editoriale`; come scheda sul brand pieno: `ruoloPagina: { legal: { og: { tipo: 'scheda', fondo: 'brand' } } }`. Una home con uno stile diverso dalle altre pagine è una home con un ruolo suo. Il ruolo viaggia nel payload, e ognuno ha la sua impronta `d`.

Una foto si ritaglia (`copertina`, `editoriale`) solo se è opaca, almeno 1000×600 dopo la rotazione EXIF, fra 1.2:1 e 2.6:1, e se il riquadro che la riceve ne tiene almeno il 40% del lato (la metà stretta dell'`editoriale` scarta i panorami): un logo largo, un panorama, una schermata, un PNG trasparente o un SVG ritagliati perdono proprio ciò che mostrano. Lì lo stile resta quello scelto, e la foto va intera nel suo spazio sopra una copia sfocata di sé che riempie il resto (come la `scheda`). Le trasparenze si appoggiano sul fondo del tema.

**Generazione.** Il Node SSR espone `/cdn-cgi/preview` (`server/routes/og-preview.ts`), che produce un'immagine 1200×630. I testi li compone l'SSR della pagina (`componiTestiOg`): titolo, sottotitolo, descrizione del sito, `og.testo` applicato, troncati per grafemi a 200, 300 e 300 caratteri; `og:image:alt` è il titolo mostrato prima di `og.testo`. Il payload porta i testi finali, l'impaginazione e `d`, l'impronta dell'aspetto (l'uscita di `derivaOg`, i tipi, il nome del sito, le versioni delle impaginazioni, le impronte dell'icona e dei font del progetto, calcolate all'avvio): un cambio al design system, all'icona o a un font cambia l'URL, e i social riscaricano l'anteprima. La foto no: un file sostituito sotto lo stesso `id` rigenera l'immagine sul server, ma i social tengono quella vecchia finché non cambia `version` (un blob nuovo ha già uno slug nuovo). Per vedere subito la nuova anteprima sui social servono i loro strumenti (Sharing Debugger di Facebook, Post Inspector di LinkedIn).

Un ritaglio quadrato (le miniature di WhatsApp e Telegram) tiene la fascia centrale: la `copertina` regge, `editoriale` e `scheda` perdono l'inizio delle righe e il marchio.

Il risultato si cacha su disco come le miniature di `/cdn-cgi/asset`: PNG la card testuale (bordi netti), JPEG quella con immagine. La chiave è fatta dei valori risolti (testi, impaginazione, aspetto ricavato coi suoi colori, font, impronte, versioni), mai dei campi grezzi del payload. Ogni ripiego di una pagina che ha dichiarato un'immagine (un asset che sharp non rasterizza, un SVG che non si converte, un file corrotto) diventa la card testuale in JPEG 1200×630: la pagina ha dichiarato `og:image:type` `image/jpeg`, e il file originale non lo sarebbe. Un `blobGuid` che il backend non ha risponde 404. La risposta porta `Content-Disposition: inline` col titolo in forma di indirizzo (`<titolo>.png|jpg`, `anteprima` se vuoto). I parametri (`title`, `subtitle`, `ds`, `t`, `f`, `r`, `ru`, `l`, `d`, `id`, `blobGuid`, `plain`, `version`) viaggiano nel query param `?p=` come blob AES-GCM di `PreviewCrypto` (`server/preview-crypto.server.ts`): una manomissione fa fallire la decifrazione, 403. La chiave deriva, in ordine, da `PREVIEW_CRYPTO_SECRET`, dalla API key server-side (`Security.ApiConfig.Keys[0]`) e infine da `appName:version`, pubblici entrambi: senza segreto né API key i blob sono forgiabili, e il server lo segnala nel log. L'IV è deterministico (SHA-256 del payload): lo stesso payload dà lo stesso URL, stabile e cacheable.

**Font e misura del testo.** Il testo delle og:image lo disegna un canvas 2D (`@napi-rs/canvas`, Skia), lo stesso modello del browser: l'impaginazione (`PreviewBuilder`) produce operazioni di disegno, e un solo pittore (`services/img-draw.ts`) le disegna, nel browser e sul server. sharp resta per la foto di sfondo, la composizione e la codifica.
- **Font registrati dal file.** All'avvio il server registra ogni faccia dei `SystemFont`, del font emoji e dei font custom del catalogo (`server/canvas-fonts.ts`), in TTF, OTF, WOFF o WOFF2, anche variabili, senza conversioni né fontconfig: ogni faccia col suo peso e stile, come una regola `@font-face`, sotto un nome interno. Il peso lo sceglie il motore come il browser (la faccia più vicina), e un grassetto o un corsivo che il font non ha sono sintetizzati, come nel browser.
- **Garanzia.** Nel container (`OG_FONTS_STRICT=1`, nel Dockerfile) una faccia che non si registra (file assente, rotto, non un font) ferma l'avvio, con l'elenco: l'og:image non disegna mai in silenzio un font diverso da quello dichiarato. I `SystemFont` e il font emoji li verifica già il build dell'immagine. Fuori dal container (sviluppo, CI) i file di Alpine non ci sono: una riga di avviso, e le anteprime usano il ripiego del motore.
- **Misura.** La larghezza la dà `measureText` dello stesso motore, nello stesso font, quindi il testo misurato è quello disegnato: niente tabelle di larghezze. Si va a capo e si tronca per grafemi (`Intl.Segmenter`), mai a metà di una bandiera o di un'emoji composta.
- **Ripiego dichiarato.** Lo stack di ogni og:image è il font scelto, il font principale del sito (per i glifi che il font scelto non ha: un titolo in un font decorativo senza cirillico esce nel font del sito, come nel browser) e, ultimo, Noto Color Emoji (`EMOJI_FONT_FILE`, pacchetto `font-noto-emoji`): emoji a colori, bandiere, toni della pelle e sequenze composte. L'emoji resta ultima, altrimenti le cifre diventerebbero emoji.
- Il testo si misura e si disegna in NFC.

#### `og.testo`: testo e font riservati all'og:image

Una funzione che riceve `{ title, subtitle, font, lang, home, appName, tipo, descrizioneSito }` (il font dei titoli già risolto, l'impaginazione scelta) e restituisce `{ title, subtitle, font?, descrizioneSito? }` riservati all'og:image: `<title>`, SEO e `og:image:alt` (quello che legge uno screen reader) restano sul testo reale, e il resto del sito sul suo font. Un campo assente resta com'era, `''` lo toglie. Serve a un font di titolazione tutto maiuscolo o con un set di glifi ridotto. Gira nell'SSR della pagina, prima che l'URL dell'og:image sia scritto. Assente: i testi così come sono, nel font dei titoli.

Il `font` restituito deve essere uno dei font dichiarati nel gruppo `font` del design system (un ruolo o un aggiuntivo, riconosciuto per `key`): è anche l'elenco dei font che il server conosce. Un valore diverso si ignora (resta il font dei titoli) con un avviso nel log, una volta per processo per ogni valore distinto (fino a 100).

```typescript
// import { type CustomFontDef } from '../../../core/engine/font-system';
const titolazione: CustomFontDef = { key: 'titolazione', family: 'MiaTitolazione', faces: ['MiaTitolazione.woff2'] };

export const editoriale = extendDesignSystem(cartaDesignSystem, {
    font: { aggiuntivi: { titolazione } },
    og: { testo: ({ title, subtitle }) => ({ title: title.toUpperCase(), subtitle, font: titolazione }) },
});
```

### Usare il tema nel codice

**Nomi negli stili**, in quest'ordine:
1. **Classi di Bootstrap**: `.btn-primary`, `.text-secondary`, `.bg-body-tertiary`, `.alert-info`, `.border-primary`, `.link-<nome>`… Portano già i colori del design system nel tono in cui stanno.

   **Mai `light` e `dark` nei nomi** (`.btn-light`, `.bg-dark`, `.text-bg-dark`, `.text-light`, `.navbar-dark`, `.table-dark`): sono colori fissi, non seguono il tono né il design system, e se il tema cambia (un sito che passa da chiaro a scuro, un altro design system) vanno cambiati uno a uno. Le coppie che si adattano da sole sono quelle per ruolo: `bg-body`, `bg-body-secondary`, `bg-body-tertiary`, `text-body`, `text-body-secondary`, `text-body-emphasis`, `border`, `btn-secondary` e i `*-subtle` / `*-emphasis` dei colori di tema. Un blocco che deve restare su un tono (un banner, un riquadro a contrasto) non è una classe `dark` nella pagina: è `data-bs-theme` sul blocco (§«Tono»); il pannello contenuti è `tono.pannello`.
2. **Variabili di Bootstrap `--bs-*`**, per un componente tuo: `--bs-body-bg`, `--bs-body-color`, `--bs-emphasis-color`, `--bs-secondary-color`, `--bs-secondary-bg`, `--bs-tertiary-bg`, `--bs-border-color`, `--bs-border-color-translucent`, `--bs-link-color`, `--bs-primary` / `--bs-primary-rgb`, `--bs-primary-bg-subtle`, `--bs-primary-text-emphasis` e le stesse per ogni colore di tema, `--bs-focus-ring-color`.
3. **Token dell'Engine `--tone-*`**, per i ruoli che Bootstrap non ha, un valore per tono, nella grammatica di Bootstrap (`-bg`, `-color`, `-border-color`):

| Token | Cos'è |
| :--- | :--- |
| `--tone-surface-bg` | Sfondo di card e pannello |
| `--tone-nav-bg` / `--tone-nav-color` / `--tone-nav-border-color` | Navbar e footer |
| `--tone-tema-bg` / `--tone-tema-color` | Il brand esatto e il testo leggibile sopra (`.theme-bg`) |
| `--tone-<colore>-fg` | Un colore di tema come testo (obiettivo 4.8:1, garantito 4.5:1 su ogni superficie); il fill è `--bs-<colore>` |
| `--tone-<colore>-color` | Nero o bianco sopra il fill |
| `--tone-focus-color` | Colore dell'anello di focus (il link del tono, ridefinito dove il fondo è un altro: navbar, immagini) |
| `--tone-link-decoration` | `underline` o `none` (`link.sottolineatura`) |

Un colore di `colori.palette` è un colore di tema come gli altri: `--bs-<nome>` il fill, `--tone-<nome>-color` il testo sopra.
```scss
.cta-speciale {
    background: var(--bs-bordeaux);
    color: var(--tone-bordeaux-color); /* nero o bianco, leggibile */
}
```

- Ogni colore di tema (primary, secondary, ogni voce di `colori.palette`) ha per tono un **fill** (bottoni pieni, badge, `.bg-*`, `.text-bg-*`) e una **variante da testo** leggibile su ogni superficie (`.text-*`, `.border-*`, `.link-*`, testo dei `.btn-outline-*`). Con `info` in palette, `.btn-outline-info` usa la variante da testo come `.text-info`.
- I link hanno il colore link del tono anche dentro il pannello.
- Gli altri `--tone-<colore>-*` (hover, active, focus) e `--tone-form-*` sono meccanismo interno di bottoni e moduli: non usarli.
- `.card` ha sfondo `--tone-surface-bg` e bordo del tema: è il contenitore giusto per overlay e pannelli propri (vedi «Overlay/modali custom» in [AGENTS.md](../AGENTS.md)). SweetAlert2 prende i colori dal tema (`--swal2-*` in `_bootstrap-theme.scss`, ritoccabili negli stili di progetto).
- Il pannello contenuti prende i colori dal suo `data-bs-theme` (da `tono.pannello`): sfondo `--tone-surface-bg`, cornice `--bs-border-color-translucent`. Uno stile tuo che dipende dal tono del pannello si aggancia a `.content-panel[data-bs-theme="dark"]`.
- `engine/base/lib` (Sass) offre `$bp-sm`/`$bp-md`/`$bp-lg`/`$bp-xl`/`$bp-xxl` (gli stessi di Bootstrap, `md` è il confine mobile/desktop di navbar e menu) e la funzione `required()`. Da TS: `isViewportAtLeast('lg')` / `viewportAtLeastQuery('lg')` in `core/engine/utils/breakpoints.ts`, che leggono le stesse soglie da `--bp-*`.

**`AppearanceService`**, per chi disegna fuori dal CSS (canvas, QR, immagini): i colori del tema compilato, letti dal CSS nel tono delle immagini generate (il tono fisso del sito, altrimenti il chiaro). Nel browser non c'è il motore colore: la palette la calcola il build.

```typescript
private readonly theme = inject(AppearanceService);

this.theme.colorTema();          // brand esatto (--tone-tema-bg)
this.theme.colorTemaText();      // '#000000' | '#ffffff' sopra colorTema (= --tone-tema-color)
this.theme.colorPrimary();       // primary, fill (--bs-primary); in SSR il brand
this.theme.colorPrimaryText();   // testo sopra colorPrimary (= --tone-primary-color)
this.theme.colorSecondary();     // secondario, fill (--bs-secondary); in SSR il brand
this.theme.colorSecondaryText(); // testo sopra colorSecondary (= --tone-secondary-color)
this.theme.themeTone();          // 'light' | 'dark', reattivo a prefers-color-scheme
this.theme.panelTone;            // tono.pannello, o null con 'auto'
```

`QrCodeService` legge `colorTema()`/`colorTemaText()` (il brand, come le icone) per colorare i QR quando non riceve colori espliciti; `ImgBuilderService` usa la superficie e i testi del tema, come le og:image, o un colore pieno con `colorRole` (`colorTema()`, `colorPrimary()`, `colorSecondary()`), nel loro stesso tono: quello fisso del sito, altrimenti scuro se il pannello è scuro.

Un riquadro che deve restare sul tono del pannello, a prescindere dalla pagina, lega `panelTone` all'attributo di Bootstrap:
```html
<div [attr.data-bs-theme]="theme.panelTone">
    <!-- contenuto sul tono di tono.pannello -->
</div>
```

Funzioni pure sul contrasto, in `core/engine/utils/color.ts` (anche in Node.js, senza Angular):
```typescript
calcContrastRatio(coloreA, coloreB);   // rapporto WCAG 2.1, [1, 21]
calcLuminance('#1f40ff');              // luminanza relativa, [0, 1]
getReadableTextColor('#1f40ff');       // '#000000' | '#ffffff', contrasto migliore
getFillTextColor('#1f40ff');           // come color-contrast() di Bootstrap
```
`getFillTextColor` segue l'algoritmo di `color-contrast()`: bianco se regge 4.5:1, altrimenti nero se regge 4.5:1, altrimenti il migliore dei due. Il motore colore (`computePalette`, `hexToOklch`, `oklchToHex`, `siteOverrides`) sta in `core/engine/color-system.ts` e gira in build e in SSR (manifest, `theme-color`, og:image), mai nel browser. `siteOverrides(cfg)` è l'unica fonte degli override del design system per SSR, og:image e build.

**`SITE_CONFIG` e `aspetto`.** `inject(SITE_CONFIG)` (provider in `app.config.ts`, valore `ContestoSito.config`) restituisce la `SiteConfig` già risolta. Il design system arriva in `aspetto` (tipo `Aspetto`, prodotto da `risolviAspetto()` in `design-system-presets.ts`): stessi gruppi e nomi del design system, con ogni default applicato. Restano facoltativi cinque campi, la cui assenza è una scelta: `colori.sfondo`, `colori.testo`, `font.mono`, `font.titoli`, `og.testo` (`font.principale` è sempre valorizzato: senza, il build si ferma). `aspetto.smoke` è già in numeri; `ruoloPagina` non c'è (i ruoli arrivano risolti nelle rotte).

```typescript
import { SITE_CONFIG } from './core/engine/siteBuilder';

const site = inject(SITE_CONFIG);
site.aspetto.navbar.fissa;          // boolean
site.aspetto.tono.pannello;         // 'light' | 'dark' | 'auto'
site.aspetto.colori.palette;        // primary/secondary/info/success/warning/danger e i colori in più
site.aspetto.colori.campioni;       // il campionario (vuoto se non dichiarato)
site.aspetto.elevazione.angoli;     // 'vivi' | 'morbidi' | 'tondi'
// valori derivati
site.aspetto.pannello;              // c'è il pannello (da elevazione.pannello)
site.aspetto.tono.sito;             // 'auto' | 'light' | 'dark' | 'scelta'
site.aspetto.tono.visibili;         // i toni che il sito mostra da sé (da tono.sito e dal tono del foglio): quelli che il build controlla
site.aspetto.transizioni;           // tutto tranne movimento 'fermo'
site.aspetto.pulsazione;            // 'assente' | 'lieve' | 'marcata' (da movimento)
site.aspetto.colori.vividezza;      // 0 | 0.5 | 1 (da colori.tinta), o { light, dark } con una tinta per tono
// fuori da aspetto
site.appName; site.version;
site.colorTema;                     // deprecato: alias di site.aspetto.colori.brand, usa quello
site.fonts;                         // font risolti: stack dei ruoli e degli aggiuntivi, @font-face, SystemFont e font custom usati
site.legalPages;                    // le pagine legali che l'Engine genera
site.cookiePolicy;                  // PageType della Cookie Policy, o null
site.homePage; site.loginPage;      // da slot.home/slot.login; loginPage null con il login spento in Features
site.showNotifications; site.showLoginInHeader;
```

### Anti-flash e build

Il tono giusto è in pagina prima che Angular parta, senza lampi al primo caricamento:
- **`theme-init.js`**: script sincrono nel `<head>`, referenziato con path assoluto `/theme-init.js` perché precede `<base href>`. Imposta `data-bs-theme` su `<html>` dalla preferenza OS, o dal tono forzato. Lo scrive `generate:statics` in `public/` (output di build).
- **SSR**: `app.config.server.ts` scrive il tono iniziale su `<html>` e i `<meta name="theme-color">` (dal colore di base della palette, per la barra del browser e la PWA). I colori di entrambi i toni sono già nel CSS compilato.

`npm run generate:statics` è il pre-hook di `start`, `start:docker`, `dev`, `build` e `watch` (il Dockerfile passa da `npm run build`), e genera `_theme.scss` insieme agli altri statici (vedi «Script di Build: `generate-statics.ts`»). `ng serve` lanciato a mano su un checkout pulito non trova `_theme.scss`: l'errore di Sass mostra la riga dell'import, che indica `npm run generate:statics`. Una chiave mancante in `_theme.scss` ferma la compilazione con un errore esplicito (`lib.required`), mai un ripiego silenzioso sul blu di Bootstrap. Gli script di test (`tsc-check.sh`, `system-font-check.sh`) eseguono `generate:statics` da sé; in CI la generazione precede lint, tipi e test.

---

## 🔔 NotificationService: Feedback all'Utente

`NotificationService` (iniettato come `this.notify` in ogni `PageBaseComponent`) gestisce popup e toast via SweetAlert2, coi colori del tema (le `--swal2-*` in `_bootstrap-theme.scss` puntano ai token `--bs-*` e `--tone-*`). Per ritoccarli basta ridichiarare le `--swal2-*` negli stili del progetto.

| Metodo | Quando usarlo |
| :--- | :--- |
| `toast(msg, icon?, opts?)` | Notifica rapida (di serie in alto a destra, 3 s, non bloccante). `icon`: `'success'` \| `'error'` \| `'info'` \| `'warning'`. `opts.position`: `'top'` \| `'top-left'` \| `'top-right'` \| `'center'` \| `'center-left'` \| `'center-right'` \| `'bottom'` \| `'bottom-left'` \| `'bottom-right'`; `opts.durationMs`: millisecondi, `null` = resta finché non lo chiudi; `opts.action`: pulsante d'azione (`{ text, run, keepOpen? }`); `opts.focusAction`: all'apertura il focus va sul pulsante d'azione e alla chiusura torna dov'era, per un avviso su cui agire subito (es. «Resta connesso»). Il timer resta fermo finché il focus è nel toast, anche sul suo pulsante |
| `toastOnce(key, msg, icon?, opts?)` | Come `toast`, al più una volta per sessione per `key`: avvisi che non devono ripetersi |
| `success(msg, onClose?)` | Popup di conferma operazione riuscita |
| `alert(title, text?, opts?)` | Popup informativo con un solo pulsante → `Promise<void>` |
| `error(title, msg)` | Popup di errore con titolo esplicito. Un toast persistente aperto (l'avviso «Resta connesso») non si perde: il dialogo lo sostituisce e alla chiusura torna |
| `confirm(title, text, opts?)` | Modale Sì/No → restituisce `Promise<boolean>` |
| `choose(title, text, opts?)` | Modale a 3 vie Sì/No/Annulla (rifiuto ≠ annullamento) → restituisce `Promise<'confirm' \| 'deny' \| 'cancel'>` |
| `prompt(title, label, { confirmText, cancelText, defaultValue, validator })` | Modale con input testuale → restituisce `Promise<string \| null>` |
| `openLoading(msg?)` / `closeLoading()` | Spinner bloccante (es. durante un upload). `closeLoading()` non chiude un toast persistente che ne ha preso il posto |
| `promise(work, cfg?)` | Esegue un lavoro async con spinner + toast di esito; **rilancia in ogni caso** l'eccezione → `Promise<T>` |
| `validationErrors(title, errors)` | Popup con lista di errori di validazione |
| `modal(componente \| ng-template, opts?)` | Modale di contenuto (Modal di Bootstrap) → `ModalRef` con `afterClosed`; opzioni `title`, `actions`, `canClose`, `key`, `owner`, `scrollable`… (vedi «Servizi & componenti» sopra e «Overlay/modali custom» in [AGENTS.md](../AGENTS.md)) |
| `handleApiError(status, problem, overrideKeys?)` | Legge il `ProblemDetails` del backend e mostra il messaggio corretto; per i codici HTTP standard ricade sulle chiavi i18n `errore{status}Titolo` / `errore{status}Descrizione` di `basic.{lang}.json`, presenti per 400, 401, 403, 404, 405, 406, 408, 409, 410, 422, 429, 500, 501, 502, 503, 504. Un 401 usa `sessioneScaduta*`; per le chiamate API `apiErrorInterceptor` passa come `overrideKeys` `erroreIrraggiungibile*` (0), `erroreServizio*` (502/503/504) e `risorsa{401,403,404}*` |

```typescript
// Toast di successo
this.notify.toast('Salvato con successo');

// Conferma prima di un'azione distruttiva
const ok = await this.notify.confirm('Eliminare?', 'L\'operazione è irreversibile', { icon: 'warning' });
if (!ok) return;

// Spinner durante operazione asincrona
this.notify.openLoading('Caricamento...');
await this.api.getSocial();
this.notify.closeLoading();

// Lavoro async con spinner + toast di esito (rilancia l'errore: gestiscilo tu)
const social = await this.notify.promise(this.api.getSocial(), {
    loading: 'Caricamento...', success: 'Caricato',
});

// Gestione errore API (legge ProblemDetails RFC 9457)
try { ... } catch (err) {
    this.notify.handleApiError(err.status, err.problem);
}
```

---

## 📡 NotificationStreamService: Notifiche Realtime

`NotificationStreamService` (`providedIn: 'root'`) estende per composizione il `NotificationService`: si occupa del trasporto realtime (un `EventSource` verso l'endpoint SSE dell'Engine, `/api/notifications/stream`, con il prefisso di `Api.Prefix`, di serie `/api`) e per mostrare riusa ciò che `NotificationService` espone già (`toast`), senza reimplementare la UI. È il lato browser di `INotificationStream` (vedi [backend/README.md](../backend/README.md)).

Tre vincoli dello stack, rispettati by design:
- **Browser e basta**: in SSR non si connette. Si attiva quando viene iniettato in un contesto browser e **non** è auto-iniettato globalmente, così un sito avvia lo stream se gli serve. In pratica lo inietta il **campanellino**: montarlo (`shell.showNotifications: true`) avvia lo stream; senza campanellino nessuna SSE parte.
- **Zoneless-safe**: ogni evento in arrivo finisce in un `signal`, e la change detection signal-based (l'app è zoneless) se ne accorge.
- **Riconnessione e recovery**: su un blip transitorio `EventSource` resta in `CONNECTING` e si riconnette da sé, rimandando `Last-Event-ID`, e il server rimanda i messaggi persi. Su un errore *terminale* (handshake fallito, content-type errato, CORS) va in `CLOSED` e non ritenta: il servizio azzera lo stato, libera il riferimento e **riprova da sé dopo ~3s**, così lo stream riparte quando il backend torna su invece di restare morto per tutta la vita della scheda. A ogni (ri)connessione `loadHistory()` ricarica lo storico da `GET /api/notifications/history`, recuperando l'eventuale buco anche senza `Last-Event-ID` (es. caduta subito dopo l'handshake, che è senza id). I signal `connected()` e `connectionId()` riflettono lo stato corrente.

| Membro | Tipo | Cosa fa |
| :--- | :--- | :--- |
| `connect()` / `disconnect()` | metodo | Avvia/chiude lo stream (idempotenti, no-op in SSR) |
| `connectionId()` | `Signal<string \| null>` | Id di questa connessione (primo frame SSE), `null` finché non connesso. L'Engine lo allega da sé come header `X-Connection-Id` su ogni chiamata `/api` (vedi sotto) |
| `connected()` | `Signal<boolean>` | `true` da quando lo stream è aperto (`connectionId` arriva con l'handshake) |
| `notifications()` | `Signal<readonly StreamNotification[]>` | Storico reattivo delle notifiche ricevute (per badge / centro notifiche) |
| `unread()` | `Signal<number>` | Notifiche arrivate dal vivo non ancora viste (badge del campanellino) |
| `lastLive()` | `Signal<string>` | Testo dell'ultima notifica dal vivo, usato come regione `aria-live` |
| `on(type, handler)` / `off(type)` | metodo | Registra/rimuove la reazione per un tipo di notifica |
| `markAllRead()` | metodo | Azzera il contatore non lette (lo chiama il campanellino quando mostra il pannello) |
| `resolveText(notification)` | metodo | Risolve il testo mostrabile di una notifica (chiave i18n tradotta → `message` letterale → `type` come fallback); riusato dal campanellino |
| `clear()` | metodo | Svuota lo storico |

Notifiche non soltanto testuali: ogni notifica è `{ id, type, payload, timestamp }` con `payload` libero. Il `type` sceglie la reazione: senza handler registrato si ricade sul toast di default; con `on(type, ...)` la reazione è libera: un modale ricco (`notify.modal`), un'immagine, un link, un tuo componente pilotato da `notifications()`. Per il toast di default il payload segue il contratto i18n: `{ messageKey, messageParams?, icon }` (chiave tradotta lato client nella lingua corrente) oppure `{ message, icon }` per testo letterale. La risoluzione vive in un punto, `resolveText(notification)`, riusato anche dal campanellino.

```typescript
// In un componente o servizio di progetto sempre attivo (non AppComponent: è del template): iniettarlo attiva lo stream.
private stream = inject(NotificationStreamService);

ngOnInit() {
    // Tipo "toast": gestito di default (notify.toast). Nessun codice necessario.

    // Tipo ricco + interattivo: notifica con azione di risposta.
    this.stream.on<{ jobId: string }>('renderReady', async n => {
        const ok = await this.notify.confirm('Render pronto', 'Vuoi salvarlo?');
        if (ok) await this.api.salvaJob(n.payload!.jobId); // metodo di ApiService (POST): la "risposta" alla notifica
    });
}
```

Notifica mirata a chi avvia il job: `X-Connection-Id` automatico. Per notificare questa scheda a fine elaborazione il backend vuole il `connectionId` della SSE, e l'Engine lo allega da sé: `BaseApiService.build_api_Headers()` legge un holder inerte e condiviso (`NotificationConnection`) e, se valorizzato, aggiunge l'header `X-Connection-Id` su ogni chiamata `/api`. La chiamata resta quella normale, niente header a mano:

```typescript
// Il connectionId viaggia da sé: l'header X-Connection-Id è già su questa POST.
await this.api.caricaFile(body); // metodo di ApiService che fa la POST
```

L'holder è inerte di proposito: leggerlo (lato `BaseApiService`) NON inietta il `NotificationStreamService` e non avvia alcuna SSE. Lo popola lo stream quando si connette e lo azzera quando cade. Finché nessuno avvia lo stream (campanellino non montato) resta `null`: nessun header, e il backend riceve un `connectionId` nullo e gestisce il caso (broadcast / nessun target). Lo stream resta pigro: nessuna connessione SSE non voluta, ma l'header c'è appena serve.

Le risposte sono POST, non SSE: il canale è unidirezionale (server → client), e l'utente "risponde" con una normale chiamata API (un metodo di `ApiService` che usa `api_post`), come nell'esempio sopra. Il giro completo è notifica ricca (SSE) → azione utente → POST → eventuale esito (SSE). Un canale bidirezionale (chat, presence) vorrebbe WebSocket/SignalR, fuori scopo qui.

Campanellino in navbar e storico: `shell.showNotifications` è opt-in (default `false`): un campanellino visibile ma mai alimentato è rumore, e si attiva (`shell: { showNotifications: true }`) quando il sito spinge notizie. Acceso, l'Engine mostra in navbar un campanellino (`NotificationBellComponent`) con badge delle non lette (`navbar.badgeNotifiche` del design system: conteggio o puntino) e pannello dello storico, alimentato dal signal `notifications()`. La sua presenza attiva lo stream (il componente inietta il servizio): di default un sito non avvia alcuna connessione SSE.

Robustezza e accessibilità: la lista client è limitata (ultime 50) e deduplicata per id, così il replay SSE alla riconnessione (vedi backend) non genera doppioni e una scheda longeva non cresce all'infinito. Una notifica senza testo (payload di `type` e basta, gestita da un handler custom) non scrive nella regione `aria-live` e non emette un toast vuoto: resta nello storico, senza far leggere stringhe tecniche allo screen reader. Lato a11y: il nome del pulsante include il conteggio non lette (`"Notifiche, 3 non lette"`), una regione `aria-live` annuncia gli arrivi dal vivo, `Esc` chiude il pannello e le voci sono una lista semantica. (Il pannello è una lista in lettura, non un menu di comandi: niente roving da tastiera in stile CDK Menu, la primitiva sbagliata qui.) Lo storico vive nella memoria del backend (ultime 100 per istanza, perse al riavvio): a ogni (ri)connessione dello stream il servizio chiama `GET /api/notifications/history` (`loadHistory()`) e fonde i risultati per id, così il campanellino si popola anche dopo un reload, su una nuova scheda o dopo una riconnessione. Le notifiche mirate a una connessione restano effimere (fuori dallo storico server); broadcast e gruppo persistono, ed è la base per uno storico per utente col login lato server (basta registrare un `INotificationGroupResolver`, vedi backend).

---

## 🖼️ AssetService: Immagini e File

`AssetService` (iniettato come `this.asset` in ogni `PageBaseComponent`) genera URL sicuri per le risorse multimediali.

```typescript
// URL di un asset gestito dal server (con resize on-the-fly)
// width è un tipo (`AssetWidth`) definito in core/engine/asset-config (es. 320 | 640 | 1024)
const url = this.asset.getUrl('id-immagine', 640);
// → /cdn-cgi/asset?id=id-immagine&w=640

// URL temporaneo per un Blob (es. file scaricato via api.getBlob())
const blob = await this.api.getBlob('mio-documento');
const { angularUrl } = this.asset.getUrlFromBlob(blob);
// angularUrl è un SafeUrl già sanitizzato per Angular
```

Un Blob URL è di chi lo crea: lo rilascia con `this.asset.revoke(rawUrl)` quando lo sostituisce e quando il componente viene distrutto: un cambio pagina non lo revoca. Le direttive dell'Engine che ne creano uno (QR, lightbox) lo rilasciano da sé.

### Due pipeline immagini: `asset.getUrl(id)` vs `api.getBlobUrl(slug)`

Due percorsi distinti portano all'URL di un'immagine ottimizzata. Si comportano in modo simile (entrambi ridimensionano e cachano lato server) ma hanno sorgenti diverse: scegli in base a dove vive l'immagine.

| | `asset.getUrl(id, width)` | `api.getBlobUrl(slug, webopt)` |
| :--- | :--- | :--- |
| Endpoint | `/cdn-cgi/asset?id=…&w=…` | `/api/blob/{slug}` |
| Identificatore | **id** dell'asset gestito | **slug** assegnato all'upload |
| Sorgente | Asset registrati in `mapping.json`, mantenuto a mano (id → nome file) | File caricati a runtime via `uploadBlob()`, tenuti dove li mette lo store del progetto (`IBlobStore`) |
| Quando | Immagini che fanno parte del progetto: hero, loghi, illustrazioni statiche | Contenuti caricati dagli utenti / dall'app dopo il deploy |

In breve: un'immagine già nel repo/build è un asset → `asset.getUrl('hero', 640)`. Un'immagine caricata a runtime e identificata da uno slug → `api.getBlobUrl(slug)`. Ognuno legge dalla propria sorgente: lo slug del blob dallo store dei caricamenti del progetto, l'id dell'asset da `mapping.json`.

Registrare un nuovo asset:
1. Copia il file immagine nella cartella indicata da `ASSETS_DIR` (valorizzata a `src/assets/files/` da `npm start` e `start-frontend-dev.sh`; senza, il server cerca in `dist/browser/assets/files`; è la stessa cartella che `AssetService` serve via `/cdn-cgi/asset`, vedi `frontend/src/app/core/engine/server/asset-mapping.ts`).
2. Aggiungi una riga a `src/assets/mapping.json`: `"hero": "hero.jpg"` (chiave = id da usare in `asset.getUrl('hero')`/`appAsset="hero"`, valore = nome del file appena copiato).
3. Nessun comando da lanciare: il server SSR legge `mapping.json` a runtime e lo rilegge quando arriva un id che non conosce: un id nuovo funziona senza riavvio (anche in `ng serve`), il file cambiato di un id già letto vuole un riavvio del server.

Sostituire l'immagine di un id esistente è come aggiungerla: si copia il file nuovo e basta. Il server se ne accorge da solo e il browser, che rivalida a ogni accesso, riceve la nuova (vedi «Ottimizzazione Immagini Server-Side»).

### Ottimizzazione Immagini Server-Side

L'endpoint `/cdn-cgi/asset` ridimensiona lato server e cacha il risultato:

```
GET /cdn-cgi/asset?id=hero&w=640
→ Legge mapping.json (asset ID → percorso fisico)
→ Ridimensiona a 640px (se la larghezza è in whitelist, mai oltre l'originale)
→ Converte in AVIF o WebP a seconda dell'header Accept del browser
→ Caches il risultato (cache key per formato e impronta del file sorgente)
→ Restituisce l'immagine ottimizzata (con Vary: Accept ed ETag)
```

L'impronta del sorgente (i primi 12 caratteri dello SHA-1 del contenuto, `server/asset-fingerprint.ts`) è nel nome della copia su disco: un file sostituito sotto lo stesso id genera una copia nuova invece di ritrovare quella di prima. Entra anche nell'ETag della risposta, che porta `Cache-Control: no-cache`: il browser tiene la copia e prima di usarla chiede se è cambiata, con un 304 finché l'impronta resta quella. L'URL non porta versioni, e così un file sostituito arriva anche a chi aveva già la versione precedente (tabella «Cache Strategy per Tipo di File Statico»). `/cdn-cgi/preview` mette nella propria chiave le impronte della favicon e dell'immagine di sfondo: cambiarle rigenera le anteprime.

Larghezze supportate (whitelist `ALLOWED_WIDTHS` in `core/engine/asset-config.ts`): `125, 320, 480, 512, 640, 768, 1024, 1080, 1366, 1600, 1920`.
La whitelist è anche il tetto anti-4k (max 1920) e il limite alla cardinalità della cache: una `w` arbitraria viene rifiutata, e le varianti non crescono senza limite.

Negoziazione formato: il server sceglie il formato dall'header `Accept`: un browser che dichiara `image/avif` riceve AVIF (compressione migliore a parità di qualità), gli altri WebP. Il formato fa parte della cache key e la risposta porta `Vary: Accept`, così cache/CDN intermedie non servono il formato sbagliato a un client diverso. Trasparente per il client: la directive `appAsset` non cambia.
Formati non-raster (video, PDF, SVG) sono serviti senza modifica.
Una `w` fuori whitelist risponde 400 prima di cercare la sorgente (nessuna chiamata al backend). Ogni risposta porta `Content-Disposition: inline` col nome `<id>.<estensione servita>` (per un blob lo slug, con l'estensione del formato davvero servito): chi apre l'immagine in una scheda e la salva ha un nome sensato. Per un blob chiave della cache ed ETag vengono dall'indirizzo, non dal contenuto: lo slug non cambia mai contenuto. Il backend dà i byte quando la copia non c'è; quando c'è, conferma soltanto che il blob esiste ancora (al più una volta al minuto per blob, con un 304 senza corpo). Un blob cancellato risponde 404 entro un minuto, e le sue copie lasciano il disco. Lo stesso vale per un'anteprima `/cdn-cgi/preview` con `blobGuid`.

### Directive `appAsset` / `appAssetHref`

Invece di costruire gli URL a mano, usa le directive dichiarative:

```html
<!-- Immagine ottimizzata (src reattivo alla width) -->
<img appAsset="hero" [appAssetWidth]="640" alt="Hero" class="img-fluid">

<!-- Link/download con href ottimizzato -->
<a [appAssetHref]="'manuale'" [appAssetWidth]="1024" download="manuale.pdf">
    Scarica manuale
</a>
```

Le directive valgono solo sui tag del loro selettore: altrove non si applicano.

Immagini responsive + hint moderni (per `<img>`): su ogni `<img appAsset>` la directive aggiunge `decoding="async"` e `loading="lazy"`. Per l'immagine LCP above-the-fold passa `[appAssetPriority]="true"` (diventa `loading="eager"` + `fetchpriority="high"`). Per servire la misura giusta per viewport/DPR (meno banda su mobile) valorizza `appAssetSizes`: la directive emette allora un `srcset` con tutte le larghezze della whitelist (`ALLOWED_WIDTHS`) + l'attributo `sizes`. È opt-in: senza `appAssetSizes` resta una sorgente; `appAssetWidth` (misura fissa) ha la precedenza e disattiva lo `srcset`.

```html
<!-- Responsive: il browser sceglie la larghezza in base a layout e densità schermo -->
<img appAsset="hero" appAssetSizes="100vw" [appAssetPriority]="true" alt="Hero" class="img-fluid">
<img appAsset="card" appAssetSizes="(min-width: 768px) 50vw, 100vw" alt="..." class="img-fluid">
```

Non soltanto `<img>` e `<a>`: `appAsset` accetta i tag con `src` (`img`, `video`, `audio`, `source`, `iframe`; anche `embed`, che però la CSP di serie blocca con `object-src 'none'`: per un PDF o un documento si usa `iframe`), mentre `appAssetHref` vale su `a` e `link` (utile per un `<link rel="preload">`). `appAssetWidth` ha senso per le immagini raster: il server lo ignora per video / PDF / SVG (restituisce lo stream originale), e lasciarlo non valorizzato su quei tag è sicuro.

```html
<video appAsset="intro" controls></video>
<iframe appAsset="manuale" title="Manuale"></iframe>
<link rel="preload" as="image" [appAssetHref]="'hero'" [appAssetWidth]="1024">
```

> Sorgente: `appAsset` / `appAssetHref` lavorano con gli asset gestiti da `AssetService` (id in `mapping.json`). Per un file caricato a runtime usa il binding diretto sullo slug: `[src]="api.getBlobUrl(slug)"` / `[href]="api.getBlobUrl(slug)"`.

Lightbox su `<img appAsset>`: `[appAssetLightbox]="true"` mostra l'immagine ingrandita in una modale di `NotificationService` (Modal di Bootstrap: Escape, backdrop, focus intrappolato) invece di portarci sopra la pagina o una nuova tab. Angoli arrotondati o no li decide `elevazione.angoli` del design system: con `'vivi'` l'immagine è squadrata come il resto.

```html
<img appAsset="galleria-1" [appAssetWidth]="640" [appAssetLightbox]="true" alt="...">
```

Più immagini da sfogliare: lo stesso `appLightboxGroup` su ognuna (vale per `appAsset` e per `appLightbox`). Il lightbox aperto da una mostra le frecce, risponde ai tasti ← e →, gira in tondo e dice la posizione («Immagine 2 di 5», annunciata a chi usa uno screen reader); l'ordine è quello della pagina, e alla chiusura il focus torna sull'immagine da cui si è partiti.

```html
@for (f of foto; track f.id) { <img [appAsset]="f.id" [appAssetWidth]="320" [appAssetLightbox]="true" appLightboxGroup="galleria" [alt]="f.descrizione"> }
```

#### Presentazione di foto (`app-slideshow`)

Una serie di foto che si danno il cambio in dissolvenza. Riempie lo spazio dell'host: l'altezza la dà chi la ospita.

```html
<div class="ratio ratio-16x9"><app-slideshow [slides]="foto" [lightbox]="true" /></div>                 <!-- galleria: un click ingrandisce -->
<app-slideshow class="position-absolute top-0 start-0 w-100 h-100" [slides]="foto" [controls]="false" [(paused)]="fermo" [priority]="true" />   <!-- dietro una hero -->
```

`foto` è un elenco di `{ image, alt }` (`SlideshowSlide`): `image` è un id di `mapping.json` o lo slug di un file caricato nel backend.

| Input | Default | Cosa fa |
| :--- | :--- | :--- |
| `slides` | obbligatorio | le foto, nell'ordine, in tondo |
| `intervalMs` / `fadeMs` | 5000 / 600 | tempo fra un cambio e l'altro, durata della dissolvenza |
| `width` | 1600 | larghezza chiesta al server (una di `ALLOWED_WIDTHS`) |
| `priority` | `false` | la prima foto è l'immagine principale sopra la piega: caricata subito, con precedenza |
| `lightbox` | `false` | un click ingrandisce, e dal lightbox si sfoglia tutta la serie |
| `controls` | `true` | il pulsante pausa/riprendi sulla foto |
| `[(paused)]` | `false` | ferma, anche da fuori |

Cosa garantisce: la prima foto è nell'HTML del server e delle altre si carica solo la successiva; con due o più foto c'è il pulsante di pausa (WCAG 2.2.2), e con «riduci movimento» parte ferma; un lettore di schermo sente solo la foto in vista; a lightbox aperto la presentazione è ferma, e alla chiusura riparte dalla foto a cui si è arrivati. Dietro una hero il testo copre le foto e il click non le raggiunge: l'ingrandimento si apre da un pulsante di chi la ospita, con `enlarge(pulsante)` (`<app-slideshow #foto … />`, `<button #apri type="button" aria-haspopup="dialog" (click)="foto.enlarge(apri)">`), senza bisogno di `[lightbox]`; il focus torna su quel pulsante. Con `[controls]="false"` il pulsante di pausa lo offre chi la ospita, legato a `[(paused)]`: senza, una presentazione che gira da sola non rispetta WCAG 2.2.2. Un testo sopra le foto vuole il suo velo (`velo-sfondo`). Chi apre il lightbox da codice (`ImageLightboxService.open(source, alt, trigger, { items, index })`) riceve una promessa con la posizione a cui si è chiuso.


Per un'immagine non gestita da `AssetService` (es. un `Blob` locale, canvas/anteprima) usa `LightboxDirective` (`[appLightbox]`): l'opt-in è la presenza del `Blob`, niente flag booleano separato.

```html
<img [src]="anteprimaUrl()" [appLightbox]="anteprimaBlob()" alt="Anteprima">
```

Risoluzione dell'immagine ingrandita: `ALLOWED_WIDTHS[ALLOWED_WIDTHS.length - 1]` (1920px), qualunque sia la `appAssetWidth` della miniatura che ha attivato il lightbox; un `Blob` locale è già alla sua risoluzione, senza traffico aggiuntivo. Per un asset (non un `Blob`) l'ingrandimento è in ogni caso un secondo scaricamento, mai un riuso della miniatura.

Attivazione da codice: `ImageLightboxService` (il servizio dietro entrambe le direttive) è iniettabile, con `open(source: LightboxSource, alt: string, returnFocusTo: HTMLElement)`, per un trigger diverso dall'`<img>` stesso (es. un bottone sovrapposto a un'immagine decorativa, `alt="" aria-hidden`, che non deve essere l'unica affordance accessibile per l'ingrandimento).

### Stampa/PDF

Ogni pagina è stampabile senza configurazione e senza bottone dedicato: i browser espongono già la stampa (Ctrl+P, menu, condivisione). L'Engine garantisce la resa: un `@media print` condiviso (`styles/engine/base/_print.scss`, globale) ripulisce qualunque pagina, presente e futura:
- **Via del tutto:** navbar, i FAB fissi (`app-back-to-top`, `app-cookie-banner`, `app-motion-pause`: icone e pulsanti di UI, mai contenuto), lo sfondo smoke.
- **Nero su bianco:** testo, titoli, pannello e card, link compresi, qualunque sia il tono a schermo (la stampa non è mai scura); colori d'accento e bordi restano quelli del tono.
- **Pannello contenuti** senza l'identità "da card" (sfondo/bordo/ombra/griglia): resta il contenuto.
- **Footer semplificato, non nascosto:** la riga di copyright/ragione sociale è un'informazione legittima su un documento stampato e resta; via l'identità estesa (indirizzo/social/orari, con l'eventuale accordion) e il menu (link non cliccabili su carta).
- **Niente spezzato a metà:** una `.card` o una voce d'elenco non si divide fra due fogli, e un titolo non resta solo in fondo a uno.
- **I `<details>` chiusi si espandono da sé** (es. i gruppi cookie della Cookie Policy, o un accordion FAQ in un articolo): altrimenti stamperebbero l'intestazione e basta (`AppComponent`, ascolta `matchMedia('print')`).

È anche il "formato alternativo" chiesto dalla Dichiarazione di Accessibilità. Per un bottone di stampa puntuale su una pagina specifica c'è `app-print-action` (vedi «Componenti di Azione»).

### Navigazione SPA: focus e annuncio agli screen reader

Un cambio pagina non ricarica il documento: è il router Angular a sostituire il contenuto sotto `<router-outlet>`, e il browser non sposta il focus né annuncia nulla, come farebbe con un normale link multi-pagina. Senza intervento, chi usa tastiera o screen reader resta "fermo" sul link appena attivato, dentro un contenuto ormai sostituito. L'Engine applica l'approccio duale raccomandato: `AppComponent` ascolta `NavigationEnd` e, quando cambia il percorso, sposta il focus su `#main-content` senza scorrere la pagina (lo scorrimento resta al router). Non lo fa al caricamento iniziale, dove il focus del browser va lasciato dov'è, né per un cambio di sola query o ancora (filtri, schede, `#sezione`), che lascia il focus sul controllo usato. `#main-content` ha `tabindex="-1"`, focalizzabile da codice senza entrare nell'ordine di tabulazione. Intanto una regione `role="status" aria-live="polite"` annuncia il nuovo titolo (`PageMetaService.announcedTitle`, lo stesso testo del `<title>`): il focus da sé non basta, perché alcune combinazioni screen reader/browser (NVDA+Firefox, VoiceOver+Safari) non lo annunciano in modo affidabile. Nessuna configurazione: vale su ogni pagina.

---

## 🌍 Internazionalizzazione (i18n)

Le traduzioni vivono in `src/assets/i18n/` (la copia in `public/` è output di build, gitignored) in due cataloghi per lingua:

| File | Ruolo |
| :--- | :--- |
| `basic.{lang}.json` | Stringhe dell'Engine: pagine di errore HTTP (`errore400Titolo`/`Descrizione` … fino al 504), azioni comuni (`clipboardCopied`, `clipboardError`, `shareError`, ecc.), login, editor Markdown (`mdEditor*`), testi generati delle pagine legali (`nav*`, `acc*`). È Engine: **non si modifica** nel progetto; una chiave nuova qui nasce con una modifica dell'Engine stesso, in *tutti* i file `basic.*.json` (`i18n-check.sh` lo verifica in CI). |
| `addon.{lang}.json` | Stringhe del **progetto**: qui vanno le chiavi personalizzate. A parità di chiave **sovrascrive** `basic` (i cataloghi sono fusi con `addon` per ultimo): il testo di una stringa dell'Engine si cambia ridefinendo la chiave qui, senza toccare `basic.*.json` |

**Aggiungere una lingua:**
1. In `global-settings.json`: `"Localization.SupportedLanguages": ["it", "en", "fr"]` (codici a 2 lettere, **sottotag lingua base**, non varianti regionali come voci distinte, vedi limite sotto). Il nome nativo ("Français") lo deriva il frontend via `Intl.DisplayNames` (`LocalizationService`), e la tendina lo prende da lì.
2. Aggiungi `basic.fr.json` e `addon.fr.json` in `src/assets/i18n/`. Il template porta i `basic` delle sue lingue (`it`, `en`) e non tocca quello di una lingua in più, che scrivi e mantieni tu: quando un merge aggiunge chiavi Engine, `i18n-check.sh` elenca quelle che mancano in `basic.fr.json`. Senza catalogo per la lingua i testi, legali generati compresi, ricadono su quelli della lingua di default; URL e `lang` restano della lingua chiesta.
3. Aggiungi `fr.md` in ogni cartella di testo legale (`src/assets/legal/<pagina>/<parte>/`) e `<markdown>.fr.md` per ogni pagina con `markdown`: il build si ferma se ne manca uno (vedi «Pagine legali (`legal`)»). Nei path legali una lingua senza chiave usa il segmento inglese.
4. `i18n-check.sh` in CI verifica che nessuna chiave manchi, fra le lingue e rispetto al codice: una chiave scritta per esteso in un template o in `translate.translate('…')` che non sta né in `basic` né in `addon` ferma il controllo. Con una lingua sola è solo un avviso: `translate()` restituisce il testo così com'è, quindi si può scrivere il testo per esteso e farne una chiave quando arriva la seconda lingua.
5. Nessun passo di routing: rotte, `hreflang` e sitemap per la nuova lingua si generano al prossimo `generate:statics` (vedi «Lingua nell'URL»).

Togliere una lingua: basta rimuoverla da `SupportedLanguages`. I file `basic.*.json`/`addon.*.json` della lingua tolta restano orfani e nessun controllo li guarda (limite noto): cancellali a mano.

### Lingua nell'URL: instradamento per-lingua

Con più di una lingua configurata, ogni pagina interna ha un URL per lingua: la lingua di default resta non prefissata (`/chi-siamo`), le altre hanno il prefisso del codice lingua (`/en/chi-siamo`). Con una lingua configurata il meccanismo è assente: zero route aggiuntive, zero costo, comportamento identico a un sito mono-lingua.

- **Nessun redirect automatico su Accept-Language.** Un URL non prefissato (`/`) serve in ogni caso la lingua di default, a chiunque, utente o bot. Scelta allineata alla raccomandazione di Google (*Managing Multi-Regional and Multilingual Sites*): un redirect basato sulla lingua percepita rischia di impedire a Googlebot, che di norma non invia un `Accept-Language` significativo, di scoprire e indicizzare le varianti. È anche ciò che rende affidabili le anteprime social (Telegram, WhatsApp, ecc.), che cachano l'anteprima per URL una volta. Il cambio lingua è una scelta esplicita dell'utente, dal selettore in navbar.
- **Link interni** (`[appPage]`, switch da navbar): risolvono il path nella lingua corrente; `ContestoSito.getPath(type, lang)` e `getPageInfo(type, lang)` accettano un secondo parametro lingua opzionale (default: lingua di default del sito). Il `path` dichiarato è anche per-lingua (`{ it: 'chi-siamo', en: 'about-us' }`): lo switch lingua porta sul path TRADOTTO della pagina corrente (vedi «Pagine & rotte»).
- **Cambio pagina tra lingue diverse**: la lingua la imposta il router, prima che la pagina si mostri (`languageResolver`, sul nodo di ogni lingua): è il punto unico "URL → stato lingua", non va replicato altrove. A ogni navigazione conclusa, fallita o annullata la lingua si riallinea alla rotta attiva, anche quando un cambio di lingua viene interrotto da una navigazione verso la pagina già aperta. Un `contentLoader` trova `currentLang()` già giusta; un guard, che gira prima, legge `route.data.lang`. Il 404 è nella lingua del prefisso; `/error/<codice>` è una rotta sola, senza prefisso, che tiene la lingua in cui si stava navigando (la lingua di default su un caricamento diretto).
- **Pagine legali**: `/policy/<segmento>` col prefisso lingua (`/en/policy/...`) e un segmento per lingua (vedi «Pagine legali (`legal`)»).

`hreflang`: con più lingue, ogni pagina emette `<link rel="alternate" hreflang="...">` per ciascuna variante + `x-default` (verso la lingua default), e la sitemap porta gli stessi riferimenti incrociati (`<xhtml:link>`) per URL, pratica raccomandata per siti multilingua URL-based. Con una lingua: nessun tag emesso, basta il `canonical`.

RTL e accessibilità: `TranslateService` imposta `<html dir="rtl|ltr">` insieme a `lang` (lista statica di codici RTL: arabo, ebraico, persiano, urdu, ecc.; `Intl.Locale.getTextInfo()` non è baseline, Firefox non lo supporta). Il language picker in navbar marca ogni voce con `[attr.lang]` sul proprio codice (WCAG 3.1.2 «Language of Parts»): uno screen reader pronuncia il nome di ogni lingua nella lingua corretta.

Limiti noti:
- I codici in `SupportedLanguages` sono sottotag lingua base: `normalizeLangTag` (`core/engine/utils/lang-tag.ts`) riconduce `en-US`/`en-GB` entrambi a `en`, e due tag della stessa lingua come voci **distinte** (`pt-BR` e `pt-PT`, `it` e `it-IT`) fermano `generate:statics`: URL e cataloghi distinguono solo la lingua, e tenerne una a caso non sarebbe una scelta. Una singola lingua con regione (es. `pt-BR` e basta) funziona, come `pt`: cataloghi `basic.pt.json`/`addon.pt.json`, prefisso `/pt`. Il backend fa la stessa riduzione.
- `generate:statics` si ferma su un tag malformato in `DefaultLanguage` o `SupportedLanguages` e su una `DefaultLanguage` che non è fra le `SupportedLanguages` (ferma anche l'avvio del backend): scartarli in silenzio toglierebbe rotte e cataloghi senza dirlo.

**Usare le traduzioni nel codice:**
```typescript
// Nel componente (this.translate è già iniettato da PageBaseComponent)
const testo = this.translate.translate('miaChiave');

// Con segnaposto posizionali
const msg = this.translate.translate('benvenuto', 'Mario'); // "Ciao {0}" → "Ciao Mario"
```

```html
<!-- Nel template con la pipe -->
{{ 'miaChiave' | translate }}
{{ 'benvenuto' | translate:'Mario' }}
```

**Aggiungere una chiave** (esempio in `addon.it.json`):
```json
{
    "titoloSezioneNotizie": "Le ultime notizie",
    "benvenuto": "Benvenuto, {0}!"
}
```

### Lingua a Runtime: Leggere e Cambiare

`TranslateService` (già iniettato come `this.translate` in ogni `PageBaseComponent`) espone l'API per leggere la lingua corrente, le lingue disponibili e cambiarla a runtime:

```typescript
readonly translate = inject(TranslateService);

// Lettura reattiva (signal)
this.translate.currentLang();      // Signal<string> — lingua attiva (es. 'it')
this.translate.availableLangs();   // Signal<readonly string[]> — lingue configurate
this.translate.defaultLang;        // string — lingua di default (proprietà, non signal)

// Cambio lingua a runtime → Promise<void> (attende il caricamento dei cataloghi)
await this.translate.setLanguage('en');
```

`setLanguage(lang)` carica i cataloghi della nuova lingua, aggiorna il signal `currentLang` e scrive `<html lang>`. Aggiornando `currentLang`, ogni contenuto reattivo via `httpResource` (es. `IdentityService.identity()`) si ri-fetcha da sé con il nuovo `Accept-Language`. Il tag passato è normalizzato BCP-47 e ricondotto a una lingua supportata: un tag non riconosciuto ricade su `defaultLang`.

### Normalizzazione BCP-47

L'Engine normalizza internamente i tag lingua:
```typescript
// "it-IT" e "it" sono equivalenti — entrambi caricano basic.it.json
import { normalizeLangTag } from '…/core/engine/utils/lang-tag';
normalizeLangTag('it-IT')  // → 'it'
normalizeLangTag('en-US')  // → 'en'
normalizeLangTag('it_IT')  // → null (malformato)
```

### Campi per-lingua: `pickLocaleText`

Per risolvere un campo a mappa `{ it, en, … }` (es. `config.description` da `global-settings.json → site.description`) sulla lingua corrente c'è l'helper puro `pickLocaleText(map, lang)` (in `siteBuilder.ts`): fallback a cascata lingua voluta → `defaultLang` → primo valore disponibile → stringa vuota, robusto a mappe parziali o assenti.

```typescript
import { pickLocaleText } from './core/engine/siteBuilder';

const testo = pickLocaleText(config.description, this.translate.currentLang());
```

### Pipe `translate` — Impura by Design

La `TranslatePipe` è dichiarata `pure: false` perché le traduzioni cambiano al cambio lingua, e una pipe pura non rileva il cambiamento di stato esterno: Angular la ri-esegue a ogni ciclo di change detection. Per ottimizzare template ad alta frequenza, usa `computed()`:

```typescript
readonly trad = computed(() => this.translate.translate('chiave'));
```

### Pipe `markdown`

Converte Markdown in HTML nel template, con sanitizzazione XSS rigorosa: l'HTML grezzo è bloccato e gli URL non sicuri neutralizzati. Nei link sono ammessi gli schemi `http`/`https`/`mailto`/`tel`, i percorsi relativi e le àncore (bloccati `javascript:`, `data:`, `vbscript:` e i protocol-relative `//`); nelle immagini `http`/`https` e i data URI `data:image/` (gli altri schemi vengono scartati).
```html
<div [innerHTML]="testo | markdown"></div>
```

Supporta GitHub Flavored Markdown (tabelle, checklist, ecc.) e converte gli a-capo in `<br>`. Fuori da un template (in TypeScript) c'è il metodo statico `MarkdownPipe.render(value)`, con le stesse regole di sanitizzazione; `MarkdownPipe.lex(value)` restituisce i token dello stesso lexer (lo usa l'editor per colorare la scrittura):

```typescript
const html = MarkdownPipe.render('**Grassetto** e [link](https://example.com)');
```

La usano `PolicyComponent` per le pagine legali e `app-markdown-editor` per l'anteprima (vedi «Editor Markdown»); vale in qualsiasi componente per contenuto rich text.

Le caselle di una checklist (`- [x] fatto`) escono come ☑ e ☐: un `<input>` non passerebbe il sanitizer di `[innerHTML]`.

### Pipe `localDate`, `localNumber`, `localCurrency`

Date, numeri e prezzi nella lingua della pagina, da `LocalizationService.formatter` (`Intl`): `{{ articolo.data | localDate }}` → «25 dicembre 2026», `{{ 12345.6 | localNumber }}` → «12.345,6» (in italiano il punto delle migliaia parte da cinque cifre: 1234,5), `{{ prezzo | localCurrency: 'EUR' }}` → «12,50 €». Il secondo argomento sono le opzioni di `Intl` (`| localDate: { dateStyle: 'short' }`, `| localNumber: { style: 'percent' }`). Le pipe `date`, `number` e `currency` di Angular conoscono solo l'inglese finché non si registrano i dati di ogni lingua, e non seguono il cambio di lingua del sito: queste sì. `localDate` accetta `Date`, stringa ISO o millisecondi; di serie legge in UTC, giusto per una data senza ora, e per un istante con l'ora si dichiara il fuso (`{ dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Rome' }`). Un valore assente o non valido dà una stringa vuota.

### Pipe `markdown` e `markdownNoId`

`[innerHTML]="testo | markdown"` rende il Markdown e dà un `id` a ogni titolo: da solo il sanitizer di Angular li toglierebbe, e con `<base href="/">` un link `[vai](#orari)` porterebbe alla home.

| Scrivi | Ottieni |
| :--- | :--- |
| `testo \| markdown` | un `id` su ogni titolo, anche nell'HTML del server (il titolo in forma di indirizzo, `-2`, `-3` ai doppi), e i link `#ancora` che puntano alla pagina corrente |
| `testo \| markdown: 'faq'` | lo stesso, con il prefisso (`faq-orari`): per più testi nella stessa pagina |
| `testo \| markdownNoId` | lo stesso HTML senza `id`: frammenti, anteprime accanto a un form |
| `MarkdownPipe.headings(testo)` | i titoli per un indice, `{ id, text, level }`, con gli stessi `id` (secondo argomento: il prefisso) |

`markdownNoId` serve dove un `id` farebbe danno: più frammenti nella stessa pagina avrebbero `id` doppi (l'Engine la usa per le pagine legali, composte da più parti), e un titolo «Email» prenderebbe l'`id` di un campo (l'anteprima dell'editor Markdown). La pulizia è la stessa di `[innerHTML]`, fatta prima di aggiungere gli `id` (solo lettere minuscole, cifre e trattini; `main-content` è riservato alla pagina). Lo scorrimento è quello del browser, sotto la navbar fissa come ogni altro. Non fa: navigazione senza ricarica per i link interni scritti nel testo, evidenziazione del codice, HTML scritto nel Markdown (resta tolto).

Per una stringa con un link e un grassetto e nient'altro (es. un testo i18n in un componente montato a ogni pagina) c'è la pipe `markdownLite` (`MarkdownLitePipe`): riconosce soltanto `[testo](url)` e `**grassetto**`, con gli stessi controlli sui link, e fa l'escape del resto. Non porta `marked` nel bundle iniziale.

---

## 🌐 ApiService: Chiamare il Backend

`ApiService` (iniettato come `this.api` in ogni `PageBaseComponent`) espone questi metodi. Quelli degli endpoint Engine (blob e health) stanno in `BaseApiService` e `ApiService` li eredita: un figlio non li ridichiara nel proprio `api.service.ts` (`merge=ours`, il template non lo aggiorna), e se li ha personalizzati li marca `override`.

| Metodo | Tipo di ritorno | Quando usarlo |
| :--- | :--- | :--- |
| `getSocial(nomi?)` *(demo)* | `Promise<Record<string, string>>` | Galleria social demo; `nomi` opzionale filtra (es. `['facebook','instagram']`) con query a chiavi ripetute (`?nomi=facebook&nomi=instagram`). **Esempio: il `setup.mjs` lo rimuove dal progetto figlio (con l'endpoint `/social`).** |
| `getBlobUrl(slug, webopt?, size?)` | `string` | URL relativo del file (`/api/blob/{slug}`) per `<img src>` / `<a href>`, senza download in memoria. Anche in GET passa dal proxy `/api` protetto da API key |
| `getBlob(slug)` | `Promise<Blob>` | File scaricato in memoria (anteprima locale, download forzato) |
| `uploadBlob(file, details?)` | `Promise<{ slug }>` | Carica un file, con il DTO del progetto (`details`, facoltativo) accanto (vuole il JWT) |
| `uploadBlobs(files, details?)` | `Promise<string[]>` | Carica più file in sequenza, stesso ordine di `files`; un fallimento a metà propaga l'errore senza rollback dei file già caricati. Ogni file porta lo stesso `details`. I quattro metodi blob sono ereditati da `BaseApiService` |
| `getHealth()` | `Promise<void>` | Raggiungibilità del backend (`GET /health`), ereditato da `BaseApiService` |

> L'identità del sito non sta in `ApiService`. Footer, pagine legali e SEO la leggono dalla risorsa condivisa dell'Engine `IdentityService` (`identity()` signal, `GET /identity`, una fetch per lingua). Vedi «IdentityService».

### File Uploads (`/api/blob`)

`getBlobUrl` restituisce un path relativo con prefisso `/api` (es. `/api/blob/{slug}`): il browser raggiunge il file attraverso il proxy SSR del frontend, non l'URL interno del backend. Il prefisso è `Api.Prefix` di `global-settings.json` (`/api` se assente), compilato in `environment.apiPrefix`.

Le immagini caricate passano dal backend, che ne toglie i metadati di posizione (EXIF GPS, XMP, IPTC, dati in coda) e i campi EXIF con l'autore o il numero di serie dell'apparecchio senza ricodificarle, e rifiuta con un 400 un JPEG, PNG o WebP malformato: dettaglio in [backend/README.md](../backend/README.md).

#### Quale metodo usare per mostrare un file

Per mostrare o linkare un file che vive sul server (immagine, PDF, allegato) la risposta è `getBlobUrl(slug)`. Restituisce una stringa da mettere in `<img [src]>` / `<a [href]>`, senza scaricare nulla in memoria. È il percorso da preferire: il file viaggia come una normale GET HTTP, con caching del browser e range.

```html
<img [src]="api.getBlobUrl(slug)" alt="...">          <!-- webopt=true di default → immagine ottimizzata -->
<a  [href]="api.getBlobUrl(slug, false)" download>Scarica originale</a>
```

`getBlob()` + `AssetService.getUrlFromBlob()` serve quando c'è già un `Blob` in memoria e occorre un object URL temporaneo, cioè quando:
- scarichi il file per elaborarlo lato client invece di mostrarlo e basta;
- mostri l'anteprima locale di un file scelto dall'utente *prima* di caricarlo;
- il `Blob` è generato localmente (canvas, QR, immagine da testo…).

```typescript
const blob = await this.api.getBlob(slug);
const { angularUrl, rawUrl } = this.asset.getUrlFromBlob(blob); // SafeUrl; da rilasciare con this.asset.revoke(rawUrl)
// <img [src]="angularUrl">
```

> Regola pratica: un file che sta sul server e va mostrato/linkato → `getBlobUrl`. Un `Blob` già in memoria → `getUrlFromBlob`.

> Default `webopt = true`: chiede al backend la versione ottimizzata per il web del file, qualunque essa sia, un flag non legato alle immagini per definizione. L'ottimizzazione implementata è quella per le immagini (ridimensionamento del lato lungo e conversione in WebP): il terzo argomento `size` sceglie la larghezza fra le `ALLOWED_WIDTHS` di `asset-config.ts` (da 125 a 1920 px); assente o fuori elenco vale la dimensione intermedia, 768 px; i contenuti senza una pipeline (PDF, video…) sono serviti tali e quali, e il flag resta il punto di aggancio per altri tipi. Per il file originale, così com'è stato caricato (es. download a piena risoluzione), passa `getBlobUrl(slug, false)`.

#### Caricare uno o più file (`uploadBlob`/`uploadBlobs`)

`uploadBlob(file, details?)` carica un file e restituisce lo `slug` con cui recuperarlo in seguito (via `getBlobUrl` / `getBlob`). Si abbina a `app-upload-form`, il componente drag-and-drop riusabile, che emette `File[]` (`filesConfirmed`) anche fuori da `[multiple]`:

```typescript
// <app-upload-form (filesConfirmed)="onFilesConfirmed($event)" [isLoading]="isUploading()" />
async onFilesConfirmed([file]: File[]): Promise<void> {
    this.isUploading.set(true);
    try {
        const { slug } = await this.api.uploadBlob(file);
        // `slug` è l'identificativo per recuperare il file in futuro
    } finally {
        this.isUploading.set(false);
    }
}
```

Il secondo argomento è il DTO che il progetto ha dichiarato per i caricamenti (`UploadDetails` nel backend, `BlobController : EngineBlobController<UploadDetails>`): viaggia come parte `details` della stessa richiesta multipart, in JSON, e arriva allo store insieme al file. Assente vale `{}`; un JSON rotto risponde 400, e un validatore registrato per il DTO lo controlla prima del salvataggio. La demo lo usa per una descrizione:

```typescript
const { slug } = await this.api.uploadBlob(file, { description: this.descrizione() || undefined });
```

Con `[multiple]="true"` sul componente, usa `uploadBlobs(files, details?)`: carica in sequenza (l'endpoint accetta un file alla volta, ognuno con lo stesso `details`) e restituisce gli slug nello stesso ordine di `files`.

```typescript
// <app-upload-form [multiple]="true" (filesConfirmed)="onFilesConfirmed($event)" [isLoading]="isUploading()" />
async onFilesConfirmed(files: File[]): Promise<void> {
    this.isUploading.set(true);
    try {
        const slugs = await this.api.uploadBlobs(files);
        // slugs[i] ↔ files[i].name — tieni la corrispondenza esplicita se la mostri, non solo gli slug
    } finally {
        this.isUploading.set(false);
    }
}
```

`labels` (`input<UploadFormLabels>`, opzionale) sovrascrive i testi del form campo per campo (dropzone, bottone, errori); un campo non passato ricade sulla chiave i18n di default: un wording diverso dal generico del sito senza toccare i cataloghi i18n.

> Nota: `uploadBlob`/`uploadBlobs` vogliono un JWT valido (utente loggato). Le GET (`getBlobUrl`, `getBlob`) passano dall'API key, che però identifica il sito e non chi chiama: la inietta il proxy SSR `/api` per ogni visitatore, quindi un file è leggibile da chiunque ne conosca lo slug. Non è un controllo d'accesso: un file riservato va servito da un endpoint di progetto protetto da login.

Pattern one-shot (dati statici, caricati una volta):
```typescript
ngOnInit() {
    this.api.getSocial().then(s => this.social.set(s));
}
```

Pattern reattivo (dati che si aggiornano con la lingua o lo stato): esponi un metodo che ritorna `api_resource<T>()` (vedi «Aggiungere un Endpoint»), poi nel template `res.value()` / `res.isLoading()`. Per l'identità del sito c'è già `IdentityService` (risorsa condivisa dell'Engine).

### Errori Silenziosi per UI Custom

In componenti con UI d'errore propria (es. form di login), passa `{ silent: true }` per impedire la notifica automatica:

```typescript
// Componente con UI d'errore propria: gestisce l'errore internamente.
// getArticolo è un metodo di ApiService che passa { silent: true } a api_get.
await this.api.getArticolo(id)
    .catch(err => {
        this.errorMsg.set(err.problem?.detail ?? this.translate.translate('erroreImprevisto'));
    });
```

Senza `silent: true`, l'`apiErrorInterceptor` chiama `NotificationService.handleApiError()`, salvo offline, errori di disponibilità durante una navigazione (li mostra la pagina d'errore) e sessione respinta (li mostra l'avviso di scadenza). Il client API (`BaseApiService`) resta puro: fa la chiamata e propaga un `ApiError` tipizzato; la notifica è un concern trasversale dell'interceptor.

### Aggiungere un Endpoint

La convenzione vive inline in `api.service.ts`. Tre passi:

1. **Path**: aggiungi la voce alla costante `API` in cima al file (stringa, o funzione per i path parametrici: `(id: string) => ...` con `encodeURIComponent` sul parametro).
2. **Metodo pubblico**: esponi un metodo dedicato che chiama l'helper protetto del `BaseApiService`: `api_get<T>()`, `api_post<T>()`, `api_put<T>()` e `api_delete<T>()` per le chiamate una-tantum (i parametri in query string sono `HttpParams`: secondo argomento di `api_get`/`api_delete`, `{ params }` nelle opzioni di `api_post`/`api_put`, mai una stringa composta a mano), `api_resource<T>()` per i dati reattivi (si ri-fetchano al cambio di signal, es. lingua).
3. **(Opzionale) `contentLoader`**: se l'endpoint alimenta una pagina al primo render, dichiaralo sulla pagina in `pages/*.pages.ts` (vedi «Developer Journey», passo 6).

Esempio (path parametrico + metodo che ne consuma il risultato): [AGENTS.md](../AGENTS.md#aggiungere-un-endpoint-al-client).

> Upload multipart/`FormData`: per gli endpoint che ricevono file usa `this.api_post_form<T>(path, formData)` invece di `api_post`, come fa già `uploadBlob`. Non impostare `Content-Type` a mano: il browser lo aggiunge con il boundary corretto; per il resto passa dalle stesse `build_api_Headers` e dall'`apiErrorInterceptor`.

### `httpResource` per Componenti Sempre-On

Per i dati di un componente sempre attivo (navbar, footer) esponi un metodo che ritorna `api_resource<T>()`: è un `httpResource` reattivo che si ri-fetcha da sé al cambio lingua (tramite il segnale `Accept-Language`) e al login/logout, e il componente mostra la lingua corrente. Una connessione o riconnessione dello stream delle notifiche non la fa ripartire. Per una risorsa pubblica il terzo argomento `{ auth: false }` toglie `Authorization` dalla richiesta, e un login o un logout non la ripete (`IdentityService` la usa così).

```typescript
// in api.service.ts
getArticoli() { return this.api_resource<Articolo[]>(API.articoli); }
getOrari() { return this.api_resource<Orario[]>(API.orari, undefined, { auth: false }); }   // pubblica: non riparte al login
// nel componente: readonly res = this.api.getArticoli();  → res.value() | res.isLoading()
```

> L'identità del sito è già un `httpResource` condiviso: `IdentityService` (Engine) la espone come `identity()` signal, una fetch per lingua riusata da footer, pagine legali e SEO. Non va ricreata a mano, vedi «IdentityService».

---

## 🪪 IdentityService: l'identità del sito

`IdentityService` (Engine, `providedIn: 'root'`) è la sorgente unica dell'identità del sito: dati legali/anagrafici, profili social del brand, natura dell'entità (`personal`). Espone un signal:

```typescript
private readonly identityService = inject(IdentityService);
this.identityService.identity();  // Signal<Identity | null>
this.identityService.loading();   // Signal<boolean>
```

- **Una fetch condivisa.** È un `httpResource` su `GET /identity`, ri-fetchato al cambio lingua. Footer, pagine legali (sezione titolare/gestore) e `PageMetaService` (JSON-LD `sameAs`/`@type`) leggono tutti da qui: niente N chiamate sparse.
- **SSR-aware.** In SSR la risorsa è risolta prima della serializzazione, e i dati strutturati finiscono già nell'HTML server-rendered (la SEO non aspetta il browser).
- **Degrada da sé, salvo le pagine legali.** Backend irraggiungibile → `identity()` è `null`: footer, social e JSON-LD relativi si nascondono senza errori. Le pagine legali invece non si mostrano senza titolare: le loro rotte chiedono l'identità con `fetchOnce()` (una lettura sola, senza risorsa reattiva) e, se `GET /identity` non risponde o risponde 503 perché manca l'email, vanno alla pagina d'errore 503. Il Node SSR in produzione non parte nemmeno senza un'email nell'identità: vedi «Pagine legali (`legal`)».

I dati vivono nel backend (`data/identity.json`, o uno store di progetto, servito dall'Engine): il frontend li consuma e basta. Un'email (`contatti.email` o `contatti.pec`) è obbligatoria. Nel footer si compongono con `addField`/`addSocialLink` di `nav.ts`; fuori dal footer `resolveFooterFields(campi, identity, deps)` (`footer-content.ts`) dà le stesse voci, pronte per un `@for`.

---

## 📤 ShareService: Copia, Condivisione, Download

`ShareService` centralizza le operazioni di condivisione e download. Responsabilità unica: esegue l'operazione e ne restituisce l'esito, senza toast. La notifica è di chi scatena l'azione (il bottone/la pagina), e lo stesso servizio resta usabile in contesti silenziosi. I componenti `app-copy-action` / `app-share-action` lo fanno già per te.

```typescript
// Copia negli appunti → ritorna true/false, niente toast: lo mostra il chiamante
const ok = await this.share.copyText('testo');
this.notify.toast(this.translate.translate(ok ? 'clipboardCopied' : 'clipboardError'), ok ? 'success' : 'error');

// Condivisione nativa (Web Share API) con fallback a copy → ritorna un ShareResult
const result = await this.share.shareText('Titolo', 'Testo da condividere');
// shareResultNotice(result) mappa l'esito a un toast (o null se non serve avvisare)
const notice = shareResultNotice(result);
if (notice) this.notify.toast(this.translate.translate(notice.key), notice.type);

// Download canvas come PNG
await this.share.downloadCanvas(myCanvas, 'screenshot.png');

// Download blob generico
this.share.downloadBlob(blob, 'documento.pdf');

// Legge il testo dagli appunti (Clipboard API) → stringa, "" se non disponibile/negato
const incollato = await this.share.readText();
```

Esito (`ShareResult`): `shared` (foglio nativo) · `copied` (fallback appunti) · `downloaded` (fallback download) · `cancelled` (annullato) · `error`. L'helper puro `shareResultNotice(result)` decide il toast appropriato (o `null`); il componente lo mostra.

Per condividere un file ci sono `shareFile(file, title?)`, `shareBlob(blob, filename, title?)` e `shareCanvas(canvas, filename?, title?)` (PNG), con lo stesso `ShareResult`.

Catena di fallback: Web Share API disponibile → condivisione nativa; non disponibile / errore → copia negli appunti per un testo (`shareText`), download per un file (`shareFile`/`shareBlob`/`shareCanvas`). L'annullamento dal foglio nativo dà `cancelled`, senza fallback.

---

## 🔊 Sintesi Vocale (SpeechService)

`SpeechService` legge ad alta voce, con la voce scelta in base alla lingua corrente.

```typescript
// Nel componente
private speech = inject(SpeechService);

readAloud(text: string) {
    this.speech.speak(text, { rate: 1.0, pitch: 1.0 });
}
```

```html
<button (click)="readAloud(articleText)" [disabled]="speech.isSpeaking()">
    {{ speech.isSpeaking() ? 'Lettura in corso...' : 'Leggi ad alta voce' }}
</button>
```

- Voce scelta in base alla lingua corrente (si aggiorna al cambio lingua)
- `rate`: velocità 0.1–10 (default 1); `pitch`: tono 0–2 (default 1); `lang` (tag BCP-47, es. `es-ES`): legge un testo in una lingua diversa da quella del sito con una voce di quella lingua
- `speech.isSpeaking()`: Signal reattivo
- `speech.stop()`: interrompe la lettura e azzera lo stato (lo chiama anche `speak()` prima di una nuova lettura, per evitare sovrapposizioni)
- `speech.currentVoice()`: `Signal<SpeechSynthesisVoice | null>`, la voce di sistema selezionata per la lingua
- SSR-safe: non disponibile server-side, degrada in silenzio

---

## QR: Codici QR Dinamici (QrCodeService)

`QrCodeService` genera codici QR per i casi d'uso comuni, con colori presi dal tema.

```typescript
// WhatsApp: link precompilato con messaggio
await this.qr.create({ type: 'whatsapp', phone: '+393331234567', text: 'Ciao!' });

// Email: mailto con subject e body
await this.qr.create({ type: 'email', to: 'info@example.com', subject: 'Demo', body: '...' });

// WiFi: WIFI auth string
await this.qr.create({ type: 'wifi', ssid: 'MyNetwork', password: 'pwd123', encryption: 'WPA' });

// SEPA: bonifico bancario
await this.qr.create({ type: 'sepa', iban: 'IT60...', name: 'Azienda', amount: 100.50 });

// Testo libero / URL
await this.qr.create({ type: 'text', content: 'https://example.com' });
```

Ritorna `{ success: true, blob: Blob }` oppure `{ success: false, error: QrError, message: string }`.

Caching: cache LRU (max 32 QR), QR identici con gli stessi colori escono dalla memoria senza ricalcolo.

Varianti utili: `createSvg(config)` restituisce il QR come stringa SVG (vettoriale, scalabile: `{ success: true, svg }` o lo stesso errore tipizzato) invece del Blob PNG, `createSvgWithColors(config, fg, bg)` lo stesso con colori espliciti; `createWithColors(config, fg, bg)` genera il QR con colori espliciti invece di leggerli dal tema (`create` è la scorciatoia che passa `colorTemaText` / `colorTema`, il brand).

---

## 🖼️ ImgBuilderService: Generazione Immagini da Testo

`ImgBuilderService` genera immagini da testo (o da testo sovrapposto a un'immagine) senza SVG intermedio: l'impaginazione produce operazioni di disegno (`img-draw.ts`) che un solo pittore disegna su un canvas 2D, nel browser come sul server. Un punto d'ingresso per formato di output (`buildCanvas`/`buildBlob`/`buildFile`), che riceve uno `spec` con `style` a scegliere l'implementazione.

**`style: 'plain'`**: testo su sfondo pieno, senza immagine di base. Quattro modalità di layout (default `'wrap'`):

```typescript
// exactInLine: nessun wrap, dimensioni guidate dal contenuto
{ renderMode: 'exactInLine' }

// wrap: larghezza fissa, altezza segue il testo
{ renderMode: 'wrap', maxWidth: 1000 }

// fixedRatio: aspetto ratio fisso, dimensioni si adattano
{ renderMode: 'fixedRatio', ratio: '16:9' }

// fit: riquadro fisso (maxWidth × ratio), il font si rimpicciolisce fino a minFontScale, poi ellissi oltre maxLines
{ renderMode: 'fit', ratio: '1:1', minFontScale: 0.5, maxLines: 6 }
```

```typescript
// Canvas per uso diretto (es. disegno, compositing)
const canvas = await this.img.buildCanvas({
    style: 'plain',
    text: 'Titolo Articolo',
    opts: { bgColor: '#1f40ff', textColor: '#ffffff', fontSize: 60, ratio: '16:9', maxWidth: 1920 },
});

// Blob WebP per download o condivisione
const blob = await this.img.buildBlob({ style: 'plain', text: 'Titolo', opts });   // null se il canvas non si genera
if (blob) this.share.downloadBlob(blob, 'social.webp');
```

Senza `bgColor`/`textColor` i colori sono quelli delle og:image: la superficie del tema col colore dei titoli, nel tono del sito, e il brand pieno se il design system ha `og.fondo: 'brand'`. Per una sola immagine su un colore pieno c'è `colorRole: 'brand' | 'primary' | 'secondary'`. Con un `bgColor` tuo il testo è quello che si legge meglio lì sopra. Lo stesso vale per `pill` e `fittedCaption` (`scrimColor`). Default di layout: `ratio` `'4:3'`, `maxWidth` 1000, `fontSize` 40. Oltre alle opzioni di layout ci sono `fontFamily` (una voce di `SystemFont`, risolta nello stack CSS reale; default: il font dei titoli del sito) e `lineHeight` (moltiplicatore d'interlinea, default `1.4`).

**`style: 'card'`**: la card nello stile delle og:image del sito, nel formato che serve (post, storia, miniatura). Tono, superfici, accento, marchio, font dei titoli e `og.testo` vengono dal design system con le stesse regole («og:image generata»): un sito fissato sullo scuro dà immagini scure.

```typescript
const blob = await this.img.buildBlob({
    style: 'card',
    title: articolo.titolo,
    subtitle: articolo.sommario,
    opts: { ratio: '9:16', image: this.asset.getUrl('foto-articolo', 1920) },   // senza `image`: solo testo
});
```

| Opzione | Default |
| :--- | :--- |
| `layout` (`'copertina'`, `'editoriale'`) | `og.tipo` del design system; `'editoriale'` dove è `'scheda'` |
| `role` | nessuno: l'aspetto del sito. Con un ruolo, quello di `ruoloPagina.<ruolo>` |
| `ratio` (`'1.91:1'`, `'16:9'`, `'4:3'`, `'1:1'`, `'4:5'`, `'9:16'`) | `'1.91:1'` |
| `width` | 1200 px |
| `image` | nessuna foto (anche con `null` o una stringa vuota) |
| `imageOnly` | `og.soloFoto`: la foto senza testi |
| `brand` | `og.marchio`: icona e nome del sito, con la loro fascia. `false` li toglie, `true` li mette anche dove il design system li spegne |
| `lang` | la lingua corrente: verso di lettura e maiuscole |
| `home` | `false`; con `true` la card della home, col nome del sito come titolo |

Differenze dal server: la `scheda` resta delle sole og:image; una foto si ritaglia al centro (il server cerca l'area più interessante), e nella `copertina` sempre, perché lì è uno sfondo; dal 4:3 al 9:16 l'`editoriale` mette la foto sopra il testo invece che di fianco (una foto verticale in 4:3 resta di fianco), e senza foto ingrandisce i testi e li centra in altezza.

Negli altri stili il testo principale è nel font dei titoli del sito, col suo maiuscolo e la sua spaziatura; `headingFont: false` (in `opts`, `pillOpts` o `captionOpts`) lo riporta al font del corpo, e un `fontFamily` esplicito vince. Un testo arabo o ebraico è disegnato da destra a sinistra.

**`style: 'pill'`**: un'etichetta in un angolo di una foto che resta intera, nel suo formato (`imageSrc`, URL o `Blob`). È il riquadro della `scheda` delle og:image: superficie, angoli e ombra del tema, filetto d'accento (non con un colore scelto). `pillOpts`: `text`, `subtitle`, `corner`, `margin`, e `brand: true` per l'icona del sito accanto. Un testo lungo si riduce, poi si tronca con ellissi oltre `maxLines` (3 di default). Per un titolo sopra una foto c'è la `card` con `image`.

**`style: 'fittedCaption'`**: una foto col testo sotto, per un testo non noto a priori (es. generato) quando l'ellissi non è accettabile: calcola da sé l'altezza perché `text` entri per intero, mai troncato (la subline sta su una riga). Compone due zone indipendenti, immagine sopra e fascia testo sotto, con una dissolvenza fra le due (mai una riga netta). L'immagine è **nitida e a piena larghezza, mai sfocata**: se la sua altezza naturale supera `captionOpts.maxImageRatio` (frazione della larghezza canvas, default: nessun tetto) viene ritagliata dal basso, mai zoomata sui lati né deformata. `imgOpts` qui accetta `width`/`backdropColor` (niente `background`/`foreground`/`fit`: `fittedCaption` mostra l'immagine in un modo).

```typescript
const canvas = await this.img.buildCanvas({
    style: 'fittedCaption',
    imageSrc: this.asset.getUrl('generator.mio-generatore.og'),
    captionOpts: { text: risultatoGenerato, subtitle: `Dal ${nomeGeneratore} | ${ContestoSito.config.appName}` },
    imgOpts: { width: 1200 },
});
```

Per allegare l'immagine a un `FormData`/upload c'è `buildFile(spec, filename?)`, che restituisce un `File` pronto, o `null` come `buildBlob`. Il formato è WebP, o PNG su Safari, che non scrive WebP: tipo ed estensione del `File` sono quelli veri, e `ShareService` corregge l'estensione anche a un `Blob` che scarica o condivide.

SSR-safe: le funzioni dell'impaginazione in `img-layout.ts` (`layoutPlain()`, `buildCaption()`, `fitTextBlocks()`, `wrapText()`…) non toccano DOM né Angular e girano in Node.js; il server delle og:image usa `wrapText` e `normalizeWhitespace`, e condivide col browser l'impaginazione delle card (`og-card.ts`, `og-foto.ts`).

Due limiti impliciti, nessuno dei due segnalato al chiamante:
- **Limite di dimensione silenzioso**: al massimo 8000 px per lato e 12 milioni di pixel in tutto (oltre 4096×4096 iPhone lascia il canvas vuoto). Un testo lunghissimo o una misura più grande danno un'immagine rimpicciolita per intero, senza errore né warning.
- **URL assoluti http(s)**: caricati con `crossOrigin="anonymous"`; un'immagine remota senza header CORS non si carica, e `buildCanvas`/`buildBlob`/`buildFile` rifiutano con un errore generico. Un asset servito da `AssetService`/blob dell'Engine (stessa origin) non ha questo problema.

---

## 🔗 Meta Tag e Anteprima Sociale (PageMetaService)

`PageMetaService` aggiorna i meta tag (title, og:, twitter:, canonical, JSON-LD) per ogni pagina. I valori di base vengono dalle dichiarazioni delle pagine; il resolver li affina con i dati della pagina.

### Data di ultimo aggiornamento della pagina (`info.updatedOn`)

`og:updated_time` di serie è la data di build (`project.lastModified`; il `dateModified` del JSON-LD c'è solo con una data di pagina): la stessa per tutto il sito, un segnale di refresh per gli scraper social a ogni deploy. Per una pagina il cui contenuto ha una data sua (un articolo, la scheda di un prodotto) la si restituisce dal `contentLoader`, nell'`info` insieme a titolo e descrizione:

```typescript
contentLoader: withApi(async (ctx, api) => {
    const art = await api.getArticolo(ctx.params['slug']);
    return { content: art, info: { title: art.titolo, updatedOn: art.modificatoIl } };   // Date o stringa ISO 8601
}),
```

Una `Date` diventa `YYYY-MM-DD` (in UTC, come le pagine legali); una stringa ISO (`2026-09-22` o con l'ora) passa così com'è. Assente, `null` o non valida: vale la data di build, e il JSON-LD resta senza `dateModified` di pagina. Navigando nel browser da una pagina con data a una senza torna la data di build, non quella della pagina precedente. Un componente che la data la conosce da sé (non dal contenuto risolto) sovrascrive `pageUpdatedOn()`, che ha la precedenza: è il caso delle pagine legali, dalla sezione `legal` di `site.ts`.

### og:image della pagina

Non si chiama `PageMetaService` a mano (è privato all'Engine): i meta si dichiarano sulla pagina (`description`, `otherSEO`) o, per i dati derivati dal contenuto, nel `contentLoader`, e l'Engine li riapplica da sé a ogni cambio pagina e lingua. L'`info` di un `contentLoader` si fonde sopra quella statica della pagina, campo per campo: ciò che il loader dichiara vince, il resto resta della pagina, e `ogType` vale `'website'` solo se né il loader né la pagina lo dichiarano. Un campo assente, `undefined` o `null` (per `ogType` anche vuoto) è «nessun valore» e vale la pagina; per dire «no» ci sono i valori espliciti `ogImage: false` e `noindex: false`. I campi ammessi sono `title`, `path`, `description`, `ogType`, `isExternal`, `noindex`, `structuredData`, `ogImage` e `updatedOn`; un campo col tipo sbagliato (per esempio `noindex: "false"` da un JSON) o sconosciuto è ignorato, vale la pagina e il log lo segnala una volta per pagina e campo (nel server alla prima visita, nella console del browser nelle navigazioni successive). `otherSEO.ogImage` ha tre stati: un `OgImageRef` (sfondo dell'immagine generata), `false` (nessuna og:image), omesso (anteprima generata dal titolo della pagina).

L'og:image esiste in SSR: i crawler non eseguono JavaScript e vedono la versione server-rendered, e una modifica client-side non ha effetto sulle anteprime di Facebook/LinkedIn/WhatsApp. Come viene disegnata (varianti, colori, font, misura del testo, `og.testo`) è in «Design system e tema» → «og:image generata».

### `OgImageRef`: asset statico o blob dinamico

`otherSEO.ogImage` (e l'`ogImage` del `PageInfo` restituito da un `contentLoader`) accetta un `OgImageRef`, `{ id: string }` oppure `{ blobGuid: string }` (con entrambi valorizzati vince `blobGuid`), o `false`:

- **`{ id }`**: asset statico risolto da `mapping.json`, come ogni altro `appAsset`. Disponibile a build time.
- **Per lingua**: `ogImage` della pagina è lo stesso in tutte le lingue. Senza immagine la card si genera dal titolo già tradotto; con un'immagine per lingua l'`id` si sceglie nel `contentLoader` (`ctx.lang`), e `soloSfondo` della pagina resta. Ricetta in `AGENTS.md`.
- **`{ blobGuid }`**: contenuto caricato a runtime (upload via `BlobController`, il controller del progetto su `EngineBlobController`, e lo store `IBlobStore` del progetto; lo slug ha la forma di serie, 32 esadecimali più estensione) che porta la propria immagine di anteprima, senza registrare nulla in `mapping.json`. Il Node SSR risolve l'URL con la convenzione di default `blob/{guid}?webopt=true&size=1920` (la larghezza massima ammessa: senza `size` il backend si ferma a 768); un figlio con un endpoint blob diverso la sovrascrive con `backend: { blobUrl: (guid: string) => string }` in `site.ts`: l'Engine non assume la forma dell'URL.

- **`og.soloFoto`** (design system, default `false`): `true` mostra la foto intatta, senza titolo né favicon, su tutto il sito; `ruoloPagina.<ruolo>.og.soloFoto` lo cambia per le pagine di un ruolo, `soloSfondo` per una pagina.
- **`soloSfondo`** (accanto a `id` o `blobGuid`): `true` = immagine intatta, senza titolo né favicon; `false` = con titolo e favicon; omesso = vale `og.soloFoto` del ruolo della pagina, o del design system. Serve per il contenuto: un'immagine col testo già scritto. La pagina può andare in entrambe le direzioni. Conta solo un booleano: un altro valore (per esempio la stringa `"false"` arrivata da JSON) vale come omesso. Serve un'immagine (`id` o `blobGuid`): la card testuale non ha uno sfondo da mostrare. Con un `contentLoader`, l'`ogImage` del loader si fonde con quello statico della pagina (`mergeOgImage`): un'immagine del loader (`id` o `blobGuid` non vuoto) sostituisce quella statica, senza immagine nel loader (anche `id: undefined` o `''`) resta la statica, o la card generata se la pagina non ne ha, e `soloSfondo` è quello del loader se lo dichiara, altrimenti quello della pagina; un `ogImage` `false` del loader vale `false`, mentre `null` o `undefined` valgono «nessun valore» e resta quello della pagina. Es. `ogImage: { id: 'img4k', soloSfondo: true }`.

Costo di `{ blobGuid }` rispetto a `{ id }`: `{ id }` risolve a un path su disco già nel bundle, senza rete. `{ blobGuid }` vuole un fetch HTTP del Node SSR verso il backend per i byte dell'immagine (a ogni cache-miss), con un secondo fetch di fallback verso la variante non ottimizzata (`webopt` raw) se il primo fallisce e non c'è un `backend.blobUrl` custom, di norma perché l'originale supera il tetto di decodifica di `?webopt=true` (40 megapixel, vedi [backend/README.md](../backend/README.md) §"EngineBlobController"). In quel caso `/cdn-cgi/preview` decodifica con `sharp` l'immagine a piena risoluzione nel processo SSR: per un'immagine grandissima è un costo di CPU/memoria per singola anteprima da tenere presente prima di esporre `{ blobGuid }` su contenuto degli utenti senza un limite di risoluzione a monte.

### JSON-LD Strutturato (grafo Schema.org)

Schema.org viene iniettato per ogni pagina e migliora l'aspetto nei risultati di Google e degli altri motori. L'Engine emette un grafo di entità separate, ognuna nel proprio `<script type="application/ld+json">`: blocchi distinti rendono il grafo più leggibile ai validator e aggiornano ogni entità senza sovrascrivere le altre.

| Entità | `@id` | Quando |
| :--- | :--- | :--- |
| `Organization` *(o `Person`, o il `businessType` di un'attività)* | `{origin}#organization` *(o `#person`)* | In ogni pagina: l'entità brand, con nome (ragione sociale, fallback nome sito), URL e icona del sito (`logo` per Organization, `image` per Person); `sameAs` dai social; `address` (`PostalAddress` dalla sede) e `contactPoint` (`ContactPoint` con telefono/email) se abilitati per campo in `site.ts` (`configSEO.jsonld`, sotto; i dati restano visibili nel footer e nelle pagine legali a prescindere da questi flag); `hoursAvailable`/`availableLanguage` se disponibili; e, per Organization, `legalName` (da ragione sociale, la stessa stringa di `name`) e `vatID`/`taxID` da P.IVA/CF se `configSEO.jsonld.partitaIva`/`.codiceFiscale`; più la via di fuga `identity.extra` (proprietà schema.org arbitrarie fuse nel nodo). Il tipo dipende da `identity.personal` e `identity.businessType` (default Organization); identità assente → Organization minimale. Con `businessType` l'indirizzo è la sede operativa (poi la legale) ed esce con `configSEO.jsonld.indirizzo: true`: Google lo richiede per il risultato `LocalBusiness`, e il deploy avvisa se il flag è spento |
| `WebSite` | `{origin}#website` | In ogni pagina: collega le pagine al sito e all'organizzazione |
| `WebPage` (o tipo scelto) | `{canonical}#webpage` | In ogni pagina: la pagina corrente, con `inLanguage`, `isPartOf`, `publisher` e `dateModified` (solo con `info.updatedOn` o una data di pagina) |
| `Product` / `Event` | `{canonical}#product` / `#event` | Con `kind: 'product'` o `'event'` come entità principale: un nodo a sé con `mainEntityOfPage` verso la pagina, che lo indica in `mainEntity`. La pagina resta una pagina (`ItemPage` per un prodotto, `WebPage` per un evento) |
| `BreadcrumbList` | — | Quando il path non è la root (`/`) e il breadcrumb si vede sulla pagina (design system e ruolo della pagina): dati strutturati senza riscontro visibile non si dichiarano. Gli URL sono codificati come quelli della sitemap e degli `hreflang` |

Ogni script porta l'attributo `data-br1-jsonld` (per aggiornarli/rimuoverli in blocco) e riceve il nonce CSP della risposta in SSR, così rispetta la Content-Security-Policy senza `unsafe-inline`.

**`configSEO.jsonld` (`site.ts`, `{ email, telefono, indirizzo, partitaIva, codiceFiscale }`, default `false`, tranne `partitaIva` default `true`)**: quali dati facoltativi di `identity` finiscono nel nodo brand del JSON-LD, con gli stessi nomi dei campi di `identity.json`/`identity.dto.ts` (`email`/`telefono` nel `ContactPoint`, `indirizzo` nella `PostalAddress` da sede legale/operativa, `partitaIva`/`codiceFiscale` come `vatID`/`taxID`, per Organization/attività). Un flag per campo, non un interruttore unico, perché il profilo di rischio è diverso: `partitaIva` è un identificativo numerico, verificabile in pubblico su VIES/camera di commercio, senza dati personali codificati, e per questo ha default `true` (Google la raccomanda). `codiceFiscale` resta `false`: per una società coincide spesso con la P.IVA, ma per una ditta individuale è il codice fiscale della persona fisica (codifica data e luogo di nascita), e il motore non distingue i due casi (entrambi `personal: false`). `legalName` non è in lista: con `identity.ragioneSociale` valorizzata esce identica in `name`, e un flag non nasconderebbe nulla. `sameAs` (i social) nemmeno: sono URL già pubblicati (compaiono nel footer) e Google li indica come il segnale principale per il Knowledge Panel.

Nessuna di queste proprietà è "Required" per Google (la [guida su Organization](https://developers.google.com/search/docs/appearance/structured-data/organization) le marca tutte "Recommended"): la scelta di quali rendere un flag esplicito segue il profilo di rischio, non lo schema.

Un JSON-LD pubblico è testo strutturato, fatto per essere estratto in automatico, dai motori di ricerca (rich result "chiama ora", scheda indirizzo) come dai bot di scraping e spam, che lo preferiscono proprio perché costa meno da parsare di un dato nel footer. Per questo i default sono spenti: un sito personale (`identity.personal: true`) non ha motivo di esporre un dato personale in quel formato. Footer e pagine legali mostrano i campi di `identity` valorizzati **a prescindere** da questi flag, che riguardano il JSON-LD. Attivali uno per uno per un sito vetrina con dati pubblici dedicati: un'attività fisica vuole l'indirizzo per il local SEO e tiene spenti mail e telefono:
```ts
buildSite({
    // ...
    configSEO: { jsonld: { indirizzo: true, partitaIva: true, telefono: false, email: false, codiceFiscale: false } },
});
```

I dati strutturati della pagina si dichiarano in un campo, `otherSEO.structuredData`, in tre forme (combinabili in una lista):
- una **stringa** → il `@type` della pagina (es. `'AboutPage'`, per i tipi non coperti; default `WebPage`);
- un **oggetto** `{ kind, … }` con campi parlanti (`article` / `faq` / `product` / `event` / `profile`, la pagina di una persona o di un portfolio) → **senza conoscere schema.org**, tradotto dall'Engine in JSON-LD valido;
- un **array** → più entità sulla stessa pagina (es. un Article + una FAQ + un `raw`).

La traduzione vive in un punto (`structured-data.ts`): se schema.org cambia si tocca quello, non la config dei figli. Si impostano statici nella dichiarazione della pagina o dinamici dal `contentLoader` (derivati dal contenuto, es. autore e data di un Article, con la precedenza). Per i tipi non coperti c'è la via di fuga `kind: 'raw'` (JSON-LD grezzo). I campi non impostati ricadono sui dati esistenti (titolo, og:image, ultima modifica, Organization del sito): anche un semplice `{ kind: 'article' }` produce un'entità completa, e senza dichiarare nulla ogni pagina ha il grafo base `Organization`+`WebSite`+`WebPage`. Un evento senza `location: { name, address }` lascia un avviso in console (Google vuole l'indirizzo per il risultato «Evento»); un `'FAQPage'` scritto come stringa nuda avvisa senza rimandare a Search Console, che quel rich result non lo mostra più. Per gli articoli (`kind: 'article'`) l'Engine emette anche i meta Open Graph `article:*` (`published_time`, `modified_time`, `author`, `section`, un `tag` per voce), gemelli dei dati JSON-LD, da abbinare a `ogType: 'article'`. Esempi in [AGENTS.md](../AGENTS.md).

### URL Canonico e `og:locale`

Il canonical è costruito in modo stabile, per evitare contenuti duplicati e canonical divergenti fra HTML iniziale e idratazione:
- l'hash viene rimosso, e così la query string, tranne i parametri che la pagina dichiara suoi (`canonicalQuery`, sotto);
- in SSR l'origin è `FRONTEND_BASE_URL`, qualunque siano gli header del reverse proxy.

**Un elenco a pagine (`info.canonicalQuery`).** Senza, `?pagina=2` dichiarerebbe come canonica la prima pagina, e un motore di ricerca non indicizzerebbe le altre. Il `contentLoader` dice quali parametri fanno parte dell'indirizzo:

| Indirizzo aperto | `canonicalQuery` | Canonical |
| :--- | :--- | :--- |
| `/blog?pagina=2&utm_source=x` | assente | `/blog` |
| `/blog?pagina=2&utm_source=x` | `['pagina']` | `/blog?pagina=2` |
| `/blog?b=2&a=1` | `['a', 'b']` | `/blog?a=1&b=2` |

Il valore è quello scritto nell'indirizzo, non controllato: si dichiara un parametro solo dopo averlo verificato (una pagina che non esiste risponde 404) e non per la prima pagina, che è già `/blog`. Gli `hreflang` e la sitemap restano senza query. Ricetta, insieme a `languages` e `head`: [AGENTS.md](../AGENTS.md).

Lo stesso canonical alimenta `og:url`, il tag `rel="canonical"` e gli `@id`/`url` del grafo JSON-LD, e li tiene coerenti.

`og:locale` (e gli `og:locale:alternate` per le altre lingue) usano il formato regionale OpenGraph `lingua_REGIONE` (es. `it_IT`, `en_US`), derivato via `Intl.Locale().maximize()`. Gli alternate si rigenerano con remove+add a ogni cambio pagina, e funzionano anche con più di due lingue (dove `Meta.updateTag` sovrascriverebbe un tag). Stesso pattern remove+add per i tag `hreflang` (vedi «Lingua nell'URL»).

Il modello i18n è a URL per lingua (vedi «Internazionalizzazione (i18n)» → «Lingua nell'URL»): la lingua di default non è prefissata, le altre sì (`/en/…`). Ne discendono `hreflang`/`x-default` e un canonical self-referenziante per lingua, perché è l'URL a portarla. Nessun header `Vary: Accept-Language` in risposta: il contenuto dipende dal path, non dall'header.

> Anteprime ricche: il `<meta name="robots">` di base include `max-image-preview:large, max-snippet:-1, max-video-preview:-1`, e autorizza Google a mostrare l'anteprima immagine grande (l'OG 1200×630 generata dall'Engine) e snippet/video senza limiti nei risultati. La description di pagina, se omessa, ricade sulla `site.description` di default (localizzata) invece di restare quella della pagina precedente.

### Formattazione del Titolo Pagina (`<title>`)
Il tag `<title>` (e `og:title`) segue di default il formato `Titolo Pagina | Nome App` (il nome app e basta se la pagina non ha titolo). Lo schema si cambia con `configSEO.formatBrowserTitle` in `site.ts` (es. per invertire l'ordine o cambiare il separatore: `` configSEO: { formatBrowserTitle: (pageTitle, appName) => `${pageTitle} — ${appName}` } ``).

---

## 🔄 Controllo Versione e Aggiornamenti (VersionCheckService)

L'app controlla se c'è una nuova versione e lo notifica all'utente.

### Fonti di Versione

La versione è dichiarata in `global-settings.json` (`project.version`) e distribuita in due posti da `generate-statics.ts` al build:
1. Meta tag `app-version` in `index.html` (nel build SSR servito come `index.csr.html`): baseline in memoria **e** sorgente del polling ogni 10 minuti
2. Hash NGSW: usato da SwUpdate nelle PWA installate

> Il polling legge il meta `app-version` da `index.html` (non dal manifest): `index.html` c'è in ogni caso, anche con `isWebApp:false`, quando il manifest non viene generato né servito.

### Meccanica

Tab senza Service Worker (con `isWebApp:false`, in ogni caso): polling a intervalli (default 10 minuti, configurabile con `aggiornamento.intervalloMs` in `site.ts`) che scarica `/index.csr.html` (la shell statica del build SSR; `/index.html` se risponde 404, in sviluppo) e confronta il meta `app-version` → se cambia → notifica → un hard reload attiva la nuova versione.

PWA / tab con SW attivo: la shell offline del Service Worker è `/index.csr.html` (`ngsw-config.json`, `index`), in cache. Decide SwUpdate, che emette `VERSION_READY` quando la nuova versione è scaricata → l'utente conferma → `activateUpdate()` + reload. Il polling resta acceso accanto e scavalca il SW (header `ngsw-bypass`): se vede una versione nuova prima di SwUpdate, alla conferma la fa scaricare e attivare, poi ricarica. Uno stato irrecuperabile del SW (`SwUpdate.unrecoverable`: la versione in cache non ha più i suoi file sul server) propone lo stesso dialogo, che ricarica e basta.

#### Personalizzare la UX di Aggiornamento
Di default la notifica è un dialog di conferma bloccante (`NotificationService.confirm`) seguito da un ricaricamento forzato (`window.location.reload()`), che interromperebbe un utente a metà di un form lungo o di una partita.
In `site.ts` `aggiornamento: { quandoDisponibile: (applica) => … }` devia questo comportamento: l'Engine consegna la callback `applica` (che incapsula attivazione SW e ricaricamento) e **il progetto decide come e quando** invocarla (es. una snackbar non bloccante "Aggiorna ora"). Se l'hook fallisce, interviene il dialog di default, e l'aggiornamento non va perso. Esempi d'uso in `AGENTS.md`.

Consenso TechnicalOptional (PWA): il polling parte in ogni caso, anche prima del consenso, perché legge il meta `app-version` via `fetch` senza scrivere niente nel browser. Il consenso decide il Service Worker: senza, non è registrato e il polling è l'unica fonte; accettato, il SW si registra subito, e SwUpdate lo usa dal caricamento successivo.

---

## 📊 Core Web Vitals (WebVitalsService)

L'app misura le Core Web Vitals reali (LCP, INP, CLS, più FCP/TTFB) di chi visita il sito: l'esperienza effettiva, non un audit sintetico come Lighthouse in CI.

Deliberatamente senza destinazione di default: l'Engine raccoglie, non decide dove mandare i dati (un endpoint proprio, GA4, un altro RUM), che è una scelta di progetto. Zero chiamate di rete aggiunte: `metrics()` è un signal da osservare con un `effect()` (in un componente o servizio di progetto sempre attivo, non in `app.component.ts`, che è del template) e spedire dove preferisci:

```typescript
private readonly vitals = inject(WebVitalsService);

constructor() {
    effect(() => {
        const m = this.vitals.metrics();   // cronologia: l'ultima metrica arrivata è in coda
        if (m.length) this.api.inviaVitals(m.at(-1)!); // metodo di ApiService che fa la POST
    });
}
```

In sviluppo (`isDevMode()`) le metriche finiscono anche in console (`[web-vitals] LCP 1240 good`) per un riscontro immediato senza collegare nulla.

---

## 🚨 Error Tracking (ClientErrorReportingService)

Con `Features.ErrorReporting` acceso, `app.config.ts` registra `ClientErrorReportingService` come `ErrorHandler` globale: ogni eccezione JavaScript non gestita nel browser va al backend (`POST diagnostics/ui-fault`), che la accoda allo stesso `IErrorReportingService` (webhook generico, sezione `ErrorReporting` in `global-settings.local.json`) dei bug lato API: un canale di allerta per l'intera applicazione. Con il flag spento il servizio non è registrato e il browser non invia nulla; con il flag acceso serve `WebhookUrl`, altrimenti il backend non parte. Il flag accende anche la parte `errorReporting` della Privacy Policy.

Copertura: gli errori che Angular già traccia (template, `effect`, `HttpClient`) e, per un'app **zoneless** come questa, dove un `ErrorHandler` non vedrebbe da sé ciò che accade fuori da Angular, anche quelli fuori contesto (un `setTimeout` nudo, un listener DOM aggiunto a mano, uno script di terze parti), coperti con `window.addEventListener('error'/'unhandledrejection', ...)`.

Spento in sviluppo (`isDevMode()`): un errore mentre iteri in locale finisce in console (mai silenziato) ma nessuna chiamata di rete parte.

Ogni segnalazione porta messaggio, tipo dell'eccezione, path della pagina e stack. Gli `Script error.` anonimi (script di terze parti senza CORS, senza stack) non partono: nel webhook non direbbero niente.

Il browser non deduplica: un errore che si ripete (loop, script di terze parti) genera una `POST` per occorrenza. Il backend ne accetta al massimo 10 al minuto per IP e inoltra al webhook la stessa segnalazione una volta al minuto, con il conteggio delle ripetizioni (`occurrences`); dettaglio, comune col lato server, in [backend/README.md](../backend/README.md) §10.

---

## ⚙️ Opzioni Avanzate di `site.ts`

Oltre a `path`, `title` e `description`, ogni dichiarazione di pagina (nei file di area `pages/*.pages.ts`, assemblati nell'array `pages` di `site.ts`) accetta:

```typescript
{
    // Forza il rendering client-side (es. per pagine protette da login)
    renderMode: 'client',  // default: 'server'

    // Che cosa è questa pagina; come appare lo decide il design system per ruolo
    // (vedi «Ruoli di Pagina (`layout.role`)»)
    layout: {
        role: 'legal',        // 'default' | 'legal' | 'error' | 'naked' | un ruolo registrato in ruoloPagina. Default: 'default'
    },

    // Meta tag OpenGraph aggiuntivi
    otherSEO: {
        ogImage: { id: 'og-cover', soloSfondo: true },  // OgImageRef: { id } asset statico o { blobGuid } contenuto dinamico; `soloSfondo` (facoltativo) = senza scritte solo per questa pagina. `false` = nessun og:image; omesso = anteprima generata
        ogType: 'article',
        structuredData: { kind: 'article' },  // JSON-LD: stringa (@type), oggetto {kind,…} o lista. Vedi «JSON-LD Strutturato»
        noindex: false,       // true = pagina pubblica/SSR ma esclusa dall'indice (X-Robots-Tag + fuori sitemap). Default false
    },

    // Tiene l'istanza del componente quando cambiano solo i parametri di percorso (es. un player). Default false
    keepOldInstance: false,
    // Nella Mappa del sito in HTML. Default true per ogni pagina pubblica senza `:param`; false per un «grazie»
    inSiteMap: true,
    // Come la aprono gli audit live (Pa11y/Lighthouse): `{ query: { … } }` per una pagina che senza query risponde 404, `false` per toglierla
    liveAudit: { query: { dati: 'esempio' } },
    // Dati arbitrari in route.data: arrivano al componente come input (vedi «Component Input Binding»)
    data: { sezione: 'catalogo' },
}
```

A livello top di `site.ts` (oltre a `pages`) si dichiarano struttura e comportamento del sito. Ogni campo ha un default: si dichiarano quelli da cambiare. Il menu di header/footer è un dato risolto a runtime in `nav.ts`, vedi «Navigazione Multilivello».
```typescript
// site.ts
slot: {
    home: PageType.Home,           // pagina del brand/logo nella navbar e radice del breadcrumb (se omessa, niente brand in navbar)
    login: PageType.Login,         // dove mandare gli utenti non autenticati (se omessa: resta sulla pagina con la modale 401); esistenza e link in navbar da Features
},

shell: {
    designSystem: demoDesignSystem, // DesignSystemFactory importato: tono, colori, navbar/footer/pannello, ruoli, font, og (vedi «Design system e tema»)
    showNotifications: false,       // campanellino notifiche realtime con storico (default false, opt-in): una funzione del sito, non estetica
    apertura: () => import('./components/shared/apertura/apertura.component').then(m => m.AperturaComponent),   // vedi «Apertura del sito»
    prefetch: false,                // scarica la pagina prima del clic (puntatore fermo, focus, tocco), default false, opt-in → vedi «Precaricamento per intento»
},

isWebApp: false,                   // funzionalità PWA (Service Worker, aggiornamenti, install offline), default false, opt-in

legal: { /* … */ },                // pagine legali → vedi «Pagine legali (`legal`)»
configSEO: {                       // configurazione SEO di sito. Un tipo sbagliato ferma il build
    jsonld: { /* … */ },                     // dati di identity esposti nel JSON-LD → vedi «JSON-LD Strutturato»
    formatBrowserTitle: (pageTitle, appName) => `${pageTitle} | ${appName}`,
    dynamicSitemapCache: true,               // cache in-process di /sitemap.xml per le pagine con `dynamicParams`, default true
},
aggiornamento: {                   // vedi «Controllo Versione e Aggiornamenti»
    intervalloMs: 10 * 60 * 1000,
    quandoDisponibile: (applica) => { /* … */ },
},
backend: {
    blobUrl: (guid) => `blob/${guid}?webopt=true&size=1920`,   // percorso delle immagini blob (og:image, icona, /cdn-cgi/asset) → vedi «`OgImageRef`»
},
```
Il breadcrumb personalizzato non sta qui ma in `nav.ts`, con il resto della navigazione: `breadcrumb: (type, ctx) => …` accanto a `header` e `footer` (vedi «`app-breadcrumb`»).

> `description` (mappa per-lingua `{ it, en, … }`) vive in `global-settings.json → site`. Ogni scelta estetica, brand e smoke compresi, è del design system attivo.

I profili social del brand e la natura dell'entità sono dati d'identità: vivono in `backend/data/identity.json` (campi `social` e `personal`), serviti dall'Engine su `GET /identity` e letti dalla risorsa condivisa `IdentityService`. `social` è una lista di profili (`{ url, name? }`, o l'URL nudo): l'Engine li emette come `sameAs` dell'entità brand nel JSON-LD, il segnale che Google usa per il Knowledge Panel, e l'icona nel footer è dedotta dall'URL (più profili dello stesso social convivono). Lista vuota o identità assente → nessun `sameAs`. Un URL Twitter/X fra i profili alimenta anche il meta `twitter:site`. (Esempio in [AGENTS.md](../AGENTS.md).)

Per un sito personale/portfolio imposta `personal: true` in `identity.json`: l'entità brand diventa `Person` invece di `Organization` (default). Cambia il `@type` e l'icona passa da `logo` a `image`; il nome dell'entità è la `ragioneSociale` (fallback al nome del sito). Il default è `Organization` perché è il meno penalizzante per Google: dichiarare `Person` per un'azienda è peggio del contrario. Identità assente → esce comunque un grafo valido (Organization, senza sameAs).

> `isWebApp: false` rende il sito non installabile: il Service Worker non si registra (e `CookieConsentService` lo de-registra a runtime), `generate-statics.ts` non genera `manifest.webmanifest` e toglie da `index.html` i trigger di installabilità (`<link rel="manifest">`, `mobile-web-app-capable`, i meta `apple-mobile-web-app-*`), e il server SSR risponde `404` al manifest. Così non compare il prompt "Aggiungi a schermata Home" (a Chrome Android per l'installabilità basta il manifest, anche senza Service Worker). Con `isWebApp: true` la PWA è completa. Favicon e `<link rel="apple-touch-icon">` restano presenti in ogni caso: "Aggiungi a Home" su iOS/Safari funziona anche senza manifest/Service Worker, e anche un sito non installabile ha un'icona vera in home invece del placeholder screenshot.

### Precaricamento per intento (`shell.prefetch`)

Con `shell: { prefetch: true }` in `site.ts` il codice di una pagina si scarica **prima del clic**, appena chi naviga mostra l'intento: il puntatore fermo su un link per 100 ms, il focus da tastiera, l'inizio di un tocco. Il clic trova il codice già in cache e la pagina si apre subito. Spento di serie.

- **Vale per ogni link interno** (navbar, footer, breadcrumb, contenuti, Markdown), senza toccare i template: un solo ascolto delegato sul documento, non una direttiva da mettere sui link. Un link esterno, un `target` diverso da `_self`, un `download`, un `mailto:` o una pagina che non c'è non scaricano niente.
- **Quanto costa**: una pagina si scarica una volta sola, al massimo due scaricamenti insieme, mai a scheda nascosta, né con `saveData` o una connessione 2G. Un passaggio in volo del puntatore (verso un altro link) non scarica niente. Un errore di rete non si segnala: il clic ritenta da sé. Non c'è traffico dal server: sono richieste dei chunk al solito hosting statico.
- **Il guadagno è proporzionale al peso della pagina.** Nella demo le pagine pesano da meno di 1 kB a circa 43 kB trasferiti: per quelle da pochi kB non cambia niente che si veda. Ha senso per un sito con pagine pesanti (editor, tabelle, mappe) o per chi naviga da rete lenta; misurala prima con la build di produzione (`ng build` elenca i chunk pigri).
- **Cosa scarica e cosa no (misurato nel browser).** Scarica il codice della **rotta** (`loadComponent` e ciò che importa staticamente), non i blocchi che la pagina carica poi da sé (`@defer`, `import()` dentro il componente). Sulla pagina più pesante della demo, in build di sviluppo e byte non compressi: **669 kB su 763 kB (l'88%) arrivano prima del clic**, 94 kB dopo. Un componente che importa dinamicamente le sue parti pesanti anticipa meno.
- Non è `PreloadAllModules` (che scarica tutte le pagine all'avvio e gonfia il traffico): qui si scarica solo ciò che si sta per aprire.

### Pagina esterna (`externalUrl`) e on/off (`enabled`)

Oltre alle pagine interne (con `component`) e ai gruppi padre (con `children`), in `pages` ci sono due varianti utili a tenere i menu coerenti senza moltiplicare le rotte:

| Variante | Come la dichiari | Cosa fa |
| :--- | :--- | :--- |
| **Pagina esterna** | un oggetto con `externalUrl` (e `pageType`) invece di `component`/`children` | Mappa un `PageType` su un URL esterno: la voce resta referenziabile come ogni altra pagina (`addPage`, `[appPage]`), ma **non genera alcuna rotta Angular**: compare nei menu/footer. Esclusa dalla sitemap. |
| **Interruttore on/off** | `enabled: false` su qualsiasi pagina (interna, padre o esterna) | Disattiva la pagina in un colpo: la esclude da **rotte, menu e sitemap**. Su un gruppo padre spegne anche i figli; un gruppo con tutti i figli disabilitati sparisce dal menu. Default `enabled: true`. |

```typescript
pages: (ctx) => [
    // Pagina esterna: nessuna rotta, una voce di menu verso un URL esterno
    { pageType: PageType.BlogEsterno, title: 'navBlog', externalUrl: 'https://blog.example.com' },

    // Pagina interna temporaneamente spenta: niente rotta, niente menu, niente sitemap
    { path: 'promo', pageType: PageType.Promo, title: 'Promo', enabled: false,
      component: () => import('./promo/promo.component').then(m => m.PromoComponent) },
],
```

### Navigazione Multilivello (Navbar e Footer)

Il menu di header/footer vive in `frontend/src/app/nav.ts`, un `ShellNavResolver` (tipo esportato da `core/engine/shell-nav.ts`) fornito a `SHELL_NAV_RESOLVER` in `app.config.ts`: quali destinazioni mostrare, in che ordine, con che etichetta, è un **dato** risolto a runtime (anche da un'API, anche diverso per utente loggato), mentre `ContestoSito`/`buildSite()` (`site.ts`) sono build-time (Angular vuole `routes` statico al bootstrap). `ShellNavService` (Engine) lo risolve una volta, condiviso da navbar e footer (non un fetch a testa), prima che qualunque componente si costruisca, e lo ri-risolve quando cambiano lingua, login o identità. Una voce che viene da un'API (es. un gruppo «Servizi» letto dal backend) arriva aggiornata a ogni caricamento di pagina; nella scheda di chi l'ha appena cambiata, dopo il salvataggio, `inject(ShellNavService).refresh()` ricompone il menu senza ricaricare.

`header`/`footer` sono **callback** che ricevono un builder, non array: sincrone (`void`) per una dichiarazione statica, o `async` se dipendono da un'API (stesso builder, cambia soltanto se la callback aspetta qualcosa prima di chiamarlo). Il builder espone tre azioni: `addPage(PageType, { label? })` (voce singola, con etichetta custom opzionale al posto del titolo della pagina), `addLink('chiaveLabel', 'https://…')` (URL esterno; per una pagina interna usa `addPage`), `addGroup('chiaveLabel', b => …)` (gruppo/dropdown), e i gruppi sono annidabili. Le options (`NavItemOptions`) sono `label`, `params` e `queryParams` (valori per i `:param` del path e query string, mai concatenati a mano), `authOnly` e `requiresRole` (sotto: la voce compare solo a chi è loggato o ha almeno uno dei ruoli) e `itemClass?: string`: una classe in più sul contenitore di QUELLA voce, che si aggiunge allo stile di default senza sostituirlo (header e footer, stesso campo).

```typescript
// nav.ts
export const navResolver: ShellNavResolver = {
    header: (nav) => {
        nav.addPage(PageType.AboutUs);
        nav.addGroup('navServizi', servizi => {
            servizi.addPage(PageType.Consulting);
            servizi.addGroup('navSviluppo', dev => {            // gruppi annidabili
                dev.addPage(PageType.WebDev);
                dev.addLink('navBlog', 'https://blog.example.com'); // link esterno
            });
        });
    },
};
```

Un resolver che dipende da un'API (es. voci per utente): stesso builder, callback `async`, `addPage` con `params` per l'istanza concreta di una rotta parametrica (stesso meccanismo con cui il resto del sito risolve un `PageType` parametrico, vedi `dynamicParams` in AGENTS.md) e `label` per un'etichetta diversa dal titolo generico della pagina:

```typescript
header: async (nav, ctx) => {
    const preferiti = await inject(ApiService).getPreferiti();
    for (const p of preferiti) {
        nav.addPage(PageType.Prodotto, { params: { slug: p.id }, label: p.nome });
    }
},
```

L'Engine elabora i gruppi da sé:
- **Navbar (Desktop)**: un menu dropdown. Dal secondo livello in giù, **flyout laterali** verso destra (ribaltati a sinistra se sforano il viewport).
- **Navbar (Mobile)**: i gruppi diventano **accordion indentati** che si espandono al click.
- **Footer**: colonne annidate per livelli di indentazione.

Limiti di profondità: oltre i 3 livelli, in sviluppo, un avviso di usabilità in console (`NAV_DEPTH_WARN`); oltre i 5 un errore bloccante (`NAV_DEPTH_MAX`).

Voci di primo livello (Navbar Desktop): le voci che non entrano nella riga finiscono in un dropdown finale "Altro", senza configurazione. L'Engine misura lo spazio disponibile a runtime (`ResizeObserver`, ricalcolo anche dopo il caricamento dei font e al cambio di lingua o login), qualunque sia il numero di voci: un'etichetta lunga a volte non entra anche con poche voci. Oltre le 6 voci dirette in `header` resta un avviso in console, in sviluppo. Su mobile (dove il menu è impilato) nulla cambia.

Tastiera e screen reader, senza configurazione: ogni dropdown e sottomenu dichiara il pannello che apre (`aria-controls`, `aria-expanded`). Il sottomenu è un disclosure: su desktop il flyout si apre col suo bottone (click, Invio, Spazio, che lo alternano) o col passaggio del mouse, non al focus; si chiude quando il focus esce dal gruppo, e fra voce e flyout non c'è spazio in cui il mouse lo perda. Il CSS che lo mostra guarda la classe `.dropdown-submenu.expanded`, non più `:hover`/`:focus-within`. Escape chiude **solo il livello aperto più di recente** e ridà il focus al suo bottone (dropdown dentro il menu mobile: prima il dropdown, poi il menu), il click fuori dalla navbar chiude i dropdown e richiude anche i sottomenu annidati. Il menu mobile è un pannello a tutto schermo: aprendolo il focus entra nella prima voce e il resto della pagina diventa `inert` (fuori da Tab e screen reader) finché non si chiude; allargando la finestra oltre md si chiude da solo. Lo stesso comportamento di chiusura (Escape a pila, click fuori, focus di ritorno) è disponibile per un pannello tuo con `injectDismiss({ open, close, returnFocus })` da `core/engine/utils/dismiss.ts`; il menu contestuale (CDK Overlay) usa già quello di CDK, il lightbox quello della modale di `NotificationService`.

Voci per login e ruolo: la voce di una pagina segue la pagina. `addPage` di una pagina `requiresAuth` compare in navbar e footer solo a chi è loggato, una `requiresRole` solo a chi ha uno dei ruoli; visitatori e bot non vedono link a pagine dove non entrerebbero. Le opzioni lo cambiano: `addPage` (secondo parametro), `addLink` e `addGroup` (terzo) accettano `{ authOnly, requiresRole }`. Su `addGroup` vale per l'intero gruppo coi suoi figli; `authOnly: false` su una pagina riservata la mostra comunque (chi clicca va al login).

```typescript
header: (h) => {
    h.addPage(PageType.AreaRiservata);                     // requiresAuth nella pagina: già solo da loggato
    h.addLink('navStato', 'https://status.esempio.it', { authOnly: true });   // un link non è una pagina: lo si dice
    h.addGroup('navAdmin', g => {                          // l'intero gruppo, non i figli uno per uno
        g.addPage(PageType.Utenti);
        g.addPage(PageType.Impostazioni);
    }, { requiresRole: Ruoli.Admin });
}
```

È un filtro della vista, non una protezione: il guard protegge la rotta, il backend i dati. Il menu si ricalcola a login, logout e cambio di sessione (`SessionStateService`).

#### Footer: mattoncini e contenuti oltre i link (`addField`/`addText`/`addSocialLink`/`addCustom`)

Un footer istituzionale porta spesso anche dati di identità (P.IVA, sede legale, orari...), testo libero, o contenuto arbitrario di progetto, non soltanto link. Nel **footer** (non nell'header, che resta `addPage`/`addLink`/`addGroup`) il builder espone, dentro un `addGroup`, quattro azioni in più. In cima al footer ci sono solo gruppi:

```typescript
// nav.ts
import { FooterField } from './core/engine/footer-content';

export const navResolver: ShellNavResolver = {
    footer: (f, ctx) => {
        f.addGroup('footerAzienda', g => {
            g.addField(FooterField.RagioneSociale);
            g.addField(FooterField.PartitaIva);
            g.addField(FooterField.SedeLegale);
            g.addText('footerNote', 'Iscritta al REA di Milano'); // testo libero, mai tradotto: è un dato
            const linkedin = ctx.identity?.social?.find(s => s.url.includes('linkedin.com'));
            if (linkedin) g.addSocialLink(linkedin.url, linkedin.name ?? 'LinkedIn');
        });
    },
};
```

- **`addField(FooterField.<Campo>, { itemClass? })`**: legge e formatta il campo da `Identity` (`GET /identity`), con la formattazione di `identity-format.ts` (indirizzo, valuta...). Si nasconde da sé se l'identità del sito non valorizza quel campo: nessuna chiave i18n né forma dei dati da conoscere lato Dominio. `FooterField` (`core/engine/footer-content.ts`) copre 20 campi: dati societari (`RagioneSociale`/`PartitaIva`/`CodiceFiscale`/`PartitaIvaCodiceFiscale`/`RegistroImprese`/`NumeroRea`/`Albo`/`CodiceSdi`/`CapitaleSociale`/`CapitaleVersato`/`SocioUnico`/`InLiquidazione`/`RappresentanteLegale`), contatti (`SedeLegale`/`Telefono`/`Email`/`Pec`), ruoli GDPR (`TitolareDelTrattamento`/`ResponsabileProtezioneDati`), orari (`OpeningHours`).
- **`addText(label, value, { itemClass?, kind?, skipEmptyValue? })`**: coppia libera etichetta/valore; `value` non passa MAI da i18n (è un dato, non una stringa di interfaccia). `kind`: `'text'` (di serie, in grassetto), `'code'` (in monospazio, come P.IVA e REA dei campi dell'identità) o `'badge'`. Un valore lungo va a capo dentro la colonna, mai troncato: un IBAN si scrive a gruppi di quattro separati da spazi (il formato a stampa), che vanno a capo nei punti giusti. `skipEmptyValue` (default `true`) nasconde la voce se `value` è vuoto, utile quando il valore viene da un'API.
- **`addSocialLink(url, label?, { itemClass?, authOnly?, requiresRole? })`**: deliberatamente NON un `FooterField`: quali profili social mostrare, e in che ordine, è una scelta di progetto esplicita. Qui e nei contatti di `addField` (telefono, email, PEC) `itemClass` va sul link stesso (`cssClass` dei componenti link, il cui host non ha un box suo): margini, bordi e padding hanno effetto come su ogni altra voce.
- **`addCustom(component, { inputs?, itemClass?, authOnly?, requiresRole?, key? })`**: via di fuga per contenuto arbitrario, reso via `NgComponentOutlet`, stesso ruolo di `kind: 'raw'` in `structured-data.ts`: quando le altre forme non bastano.
- **Mattoncini e colonne**: ogni `addGroup` di primo livello è un mattoncino, una cella della griglia col suo titolo. Di serie (`footer.colonne: null`) la griglia mette tante colonne quante ne entrano. Con `footer.colonne: 3` nel design system le colonne sono tre e un mattoncino ne occupa quante dice `larghezza` (`f.addGroup('contatti', g => …, { larghezza: 2 })`: due terzi; di serie le sue colonne interne), mai più di tre; a riga piena si va a capo nell'ordine di `nav.ts`, e uno spazio che il mattoncino dopo non riempie resta vuoto. Sei gruppi con `colonne: 3` e `marchio: false` fanno due righe da tre. Dove le colonne non entrano nel footer (un telefono) torna la griglia libera: ogni mattoncino vale 1, uno con colonne interne prende la riga.
- **Colonne interne** (`colonne` su un `addGroup`, a ogni livello, default 1): le voci del gruppo si dividono in colonne, dall'alto in basso e poi nella colonna dopo, e un sottogruppo non si spezza. Dove non stanno (mai sotto 10rem l'una) se ne mostrano meno, fino a una sul telefono. `f.addGroup('menuPolicy', g => { … cinque addPage … }, { colonne: 5 })` è una riga di cinque link affiancati: con `footer.colonne` occupa le colonne della sua `larghezza` (di serie 5, ridotte alle colonne del footer), nella griglia libera la riga intera. Mai una regola CSS sul footer né una classe `col-*` di Bootstrap in `itemClass`: la griglia del footer non è un `.row`. Un testo senza spazi (una PEC, un URL) va a capo dentro la sua colonna.
- **Sottogruppi**: fino a quattro gruppi annidati, il mattoncino compreso. Al quarto `addGroup` non c'è più e un quinto non compila; una funzione di progetto che riempie un gruppo a qualunque livello prende `FooterGroupContent` (le voci senza sottogruppi).
- **Fascia in fondo** (`legalStrip` in `nav.ts`, accanto a `footer`): la riga accanto al copyright, di serie la Mappa del sito e le pagine legali (`defaultLegalStripResolver`). Per aggiungerne una voce, `legalStrip: (s, ctx) => { defaultLegalStripResolver(s, ctx); s.addPage(PageType.Contatti); }`; per toglierne una si scrive la propria da `ctx.legalPages` (le pagine di serie, nel loro ordine); `legalStrip: () => {}` la spegne, per chi mette le pagine legali in un gruppo. Il builder ha `addPage` e `addLink`, una riga senza gruppi. Un `legalStrip` che lancia ricade su quella di serie.
- **Titoli e landmark**: il titolo di una colonna è un `h2`, quello di un sottogruppo un `h3`, più in basso un `h4`: tutti con la scala di `.h6`, il font e lo stile dei titoli del design system più `footer.titoli` (di serie piccoli, in grassetto, maiuscoli e spaziati), nel colore del testo del footer. Un titolo che il progetto mette nel footer (`addCustom`) prende lo stesso stile. Una colonna fatta solo di link (`addPage`/`addLink`, anche nei sottogruppi) è un `<nav>` che prende il nome dal suo titolo; le colonne di dati, contatti e social stanno nel `<footer>` con il nome sulla lista. Un gruppo con etichetta vuota non ha titolo e non è un `<nav>`. Si decide sulle voci già filtrate dal login.
- **Social** (`footer.social` del design system): di serie `'fila'`, i profili uno dopo l'altro in una riga di icone, ognuna col nome della rete come nome accessibile (e il nome del profilo quando è un altro: «Instagram: Pagina ufficiale»); `'elenco'`, una riga per profilo con icona e nome.
- **Marchio** (`footer.marchio`, acceso di serie): primo mattoncino con icona e nome del sito (gli stessi di `navbar.marchio`) che portano alla home, e sotto la descrizione del sito, che lascia la riga in fondo (in stampa resta lì). Con `footer.colonne` occupa 2 colonne, o il numero dato (`marchio: 1`). `false` lo toglie e la descrizione torna in fondo.

Senza `footer` in `nav.ts` vale il footer di serie dell'Engine (`defaultFooterResolver` in `shell-nav.ts`), con le colonne in quest'ordine: **Dati societari** (ragione sociale, sede legale, P.IVA/C.F., registro imprese, REA, albo professionale, codice SDI, rappresentante legale: chi è la società), **Dati legali** (capitale, socio unico, liquidazione), **Contatti** (telefono, email, PEC, orari), **Protezione dei dati** (titolare del trattamento e DPO, quando l'identità li dichiara) e, se l'identità li ha, i **Social**. Una colonna senza dati non compare. Un `footer` di progetto lo sostituisce per intero; per aggiungere una colonna e tenere il resto, il `footer` chiama prima `defaultFooterResolver(f, ctx)` e poi aggiunge i suoi gruppi. La riga "small print" in fondo si cambia con `footerCopyright: (ctx) => string` (sincrona o `async`), un campo di `ShellNavResolver` accanto a `header`/`footer`; il testo passa da `markdownLite` (`[testo](url)` e `**grassetto**`). Default: `defaultFooterCopyright` (`© anno **appName** | diritti riservati`).

`ctx` (`ShellNavContext`, lo stesso per header e footer) porta `lang`, `getPath(type, lang)`, `legalPages` (le pagine della fascia di serie) e `identity: Identity | null`, risolta una volta insieme al resto; lo stato di login si legge da `SessionStateService`/`AuthService`. `identity` serve a filtrare `identity.social` come nell'esempio sopra, senza una seconda chiamata API.

Icona di brand nella navbar (`brandIcon`): campo opzionale di `ShellNavResolver`, sincrono o `async` come `header`/`footer`, risolto una volta insieme a loro. Restituisce una stringa: assente → `favIcon`, altrimenti lo stesso valore che passeresti ad `[appAsset]` (chiave di `mapping.json` o slug di un blob), per un'icona diversa dal favicon nell'header. È un dato risolto a runtime e dipende anche da un'API. Questo campo decide QUALE icona; SE comparire lo decide `navbar.marchio.icona` del ruolo, o quello del design system se il ruolo non lo nomina (vedi «Ruoli di Pagina (`layout.role`)»).

```typescript
// nav.ts
export const navResolver: ShellNavResolver = {
    header: (nav) => { /* … */ },
    brandIcon: () => 'a1b2c3d4.png', // slug di un blob caricato, o (ctx) => …, se dipende dal contesto
};
```

### Pagine legali (`legal`)

Perché esiste: ogni sito deve pubblicare almeno una Privacy Policy che descriva i trattamenti reali, e i trattamenti cambiano con le funzioni accese (login, form, mail, analytics…). Scritta a mano, una policy resta indietro rispetto al codice. Qui la policy si compone dalle funzioni accese e dai fatti dell'installazione: una funzione nuova senza il suo testo ferma il build.

L'Engine genera le pagine legali: rotta sotto `/policy/`, `PolicyComponent` (`core/engine/pages/policy/`), Markdown localizzato, voce nella fascia legale del footer, ruolo `'legal'`, `noindex` di default (anche le `extra`).

#### Slot

La sezione `legal` di `site.ts` funziona come `slot: { home, login }`: uno slot per pagina standard, valorizzato con un `PageType` del progetto. Il nome dell'ID è libero (la demo li dichiara nel `PageType` di `site.ts`), il significato lo dà lo slot:
```typescript
legal: {
  privacy: PageType.PrivacyPolicy,        // obbligatoria
  cookie: PageType.CookiePolicy,          // obbligatoria con cookie, PWA o login pubblico; senza, la pagina non viene generata
  termsOfService: { page: PageType.TermsOfService, path: { fr: 'conditions' } },  // path: solo se vuoi un segmento tuo
  legalNotice: { page: PageType.LegalNotice, markdown: 'note-legali' },  // testo tuo: assets/legal/note-legali.<lingua>.md
  accessibility: PageType.AccessibilityStatement,   // «Impegno per l'accessibilità», scritto dall'Engine
  // Pubblica Amministrazione (Legge 4/2004): la Dichiarazione di accessibilità è un testo tuo
  // accessibility: { page: PageType.AccessibilityStatement, markdown: 'dichiarazione-accessibilita' },
  extra: [{ page: PageType.WithdrawalPolicy, path: { it: 'recesso', en: 'withdrawal' }, titleKey: 'recessoPolicyMenu',
            descriptionKey: 'recessoPolicyDescrizione', markdown: 'recesso' }],  // assets/legal/recesso.<lingua>.md
  siteMap: false,                         // facoltativo: spegne la Mappa del sito (accesa di serie)
},
```
- **Slot**: il `PageType` nudo basta; la forma oggetto aggiunge `path` e `markdown`. Slot assente = pagina non generata.
- **Data di ultimo aggiornamento**: non si scrive, né in `site.ts` né nel Markdown. La calcola il server Node: compone ogni pagina legale in ogni lingua come la vede chi legge (Markdown, parti accese da `Features`, fatti di `hostingInfo`, `Backup` di `global-settings`, i testi dell'Engine nella lingua della pagina, l'elenco cookie con le voci di `CONSENT_MAP` e quelle dell'Engine attive, e in coda la sezione identità), ne fa un'impronta (sha256 del testo composto) e la confronta con quella salvata; impronta nuova o diversa = la data diventa oggi (UTC), uguale = resta quella di prima. Vale anche per le pagine con `markdown` e per le voci `extra`, ognuna con la sua impronta: cambiare un testo sposta la data della sola pagina e lingua che lo usano. Cambiare il titolare o un suo recapito sposta la data di ogni pagina con la sezione identità.
  - **Identità dal backend.** La sezione identità viene da `GET /identity`, una richiesta per lingua (con `Accept-Language`, come il browser). L'identità ha sempre il nome del titolare (`ragioneSociale` o `titolareDelTrattamento.nome`) e una sua mail (`contatti.email` o `contatti.pec`): senza uno dei due, `GET /identity` risponde 503 con `type: urn:br1:identity-contact-missing`. All'avvio il server aspetta la prima risposta al più 5 secondi: con un'identità senza nome o mail scrive il motivo nel log ed esce con codice 1 prima di mettersi in ascolto, così l'healthcheck del deploy fallisce da solo e non va in linea un sito con pagine legali che rimandano a recapiti che non ci sono. Se il backend non è ancora pronto il server parte lo stesso e ritenta in sottofondo (da 2 secondi, raddoppiando, fino a uno al minuto); intanto le pagine legali escono senza data, con una riga nel log, e se la prima identità che arriva non li ha il processo esce allora. Quando l'identità arriva calcola le date; poi la rilegge ogni 5 minuti e ricalcola se è cambiata (un `IIdentityStore` dinamico compreso). Una rilettura fallita tiene le date di prima; dopo una prima identità valida il server non esce più, e una mail persa va nel log, una volta. Le pagine con la sezione identità chiedono comunque l'identità nel resolver (`ContentResolver.requireIdentity`): se il backend non la dà (senza nome o mail, giù, malformata) rispondono 503 con la pagina d'errore dell'Engine, il motivo va nel log del server e il resto del sito resta su. Nel dev server (`ng serve`) il calcolo parte alla prima richiesta, mai durante il build, e un'identità senza nome o mail scrive solo l'errore.
  - **Dove sta.** Le impronte stanno in `legal-versions.json` nella cartella dello storico delle policy, `POLICY_TRACKING_DIR`: nel container `/app/policy-tracking`, il volume `policy-tracking`, che resta fra i deploy; in sviluppo `frontend/.policy-tracking/` (fuori da git). Il file è `{ "<PageType>|<lingua>": { "hash", "since" } }`, scritto in modo atomico. Senza il file ogni pagina parte da oggi, e il log lo dice in chiaro: «prima esecuzione, o volume policy-tracking perso: tutte le date delle pagine legali partono da oggi». Un volume perso, un nome Docker cambiato con `setup.mjs` (volumi nuovi) o un container avviato senza il volume si riconoscono da quella riga. Se la cartella non si può scrivere il server parte lo stesso: le pagine cambiate escono senza data e il log lo dice.
  - **Archivio dei testi.** Accanto alle impronte resta il testo di ogni versione, in `legal-archive/<PageType>/<lingua>/<giorno>-<impronta8>.md` (es. `legal-archive/legal.privacy/it/2026-12-14-98808c26.md`): il Markdown della pagina com'era in vigore da quel giorno, date escluse, compresi elenco cookie e sezione identità. È il testo esatto da cui viene l'impronta, quindi `sha256sum` del file dà l'`hash` di `legal-versions.json`. Serve al titolare per dimostrare quale informativa o quali Termini valevano a una certa data (responsabilizzazione, art. 5(2) GDPR). Il file si scrive in modo atomico e una volta sola; un archivio che non si scrive lascia la data, con una riga nel log. Non c'è rotazione: l'archivio cresce di un file per pagina e lingua a ogni modifica, e resta finché non lo togli tu. Il volume `policy-tracking` va nel backup del server come gli altri dati. Lo stesso archivio lo vede chi legge: in fondo alla pagina il link «Versioni precedenti» (`?versioni`) apre l'elenco datato, con la versione in vigore marcata, e ogni voce il testo di allora (`?versione=<giorno>-<impronta8>`). Lo legge solo il server durante il render, con l'id validato e il percorso chiuso nella cartella dell'archivio, e lo passa alla pagina in `TransferState`: per questo quei link ricaricano la pagina. Un id che l'archivio non ha mostra «Questa versione non è nell'archivio». Non è un obbligo di legge: è la prova, per chi legge, di quale testo valeva a una data. Non basta però a informare di un cambio sostanziale (finalità, titolare): quello il titolare lo comunica attivamente (linee guida sulla trasparenza WP260 rev.01, adottate dall'EDPB), perché l'Engine non può sapere quale modifica lo è.
  - **Alla pagina.** La data arriva con gli altri fatti legali (`LegalFacts.versioni`, via `TransferState` o `/internal/legal-facts`) e si mostra sotto il titolo; finisce anche in `og:updated_time` e nel `dateModified` del JSON-LD.
- **`privacy`**: obbligatorio, ogni sito riceve almeno l'IP dei visitatori.
- **`cookie`**: obbligatorio con voci in `CONSENT_MAP`, `isWebApp: true` o il login pubblico (`Features.PublicLogin` con `slot.login`), che dà a chi accede il cookie di sessione (errore al build se manca). Il login riservato agli amministratori non lo rende obbligatorio. Senza cookie la pagina non viene generata anche con lo slot valorizzato. `SiteConfig.cookiePolicy` è il suo `PageType`, oppure `null`.
- **`accessibility`**: riguarda i siti privati nello scope dell'European Accessibility Act (Direttiva UE 2019/882, dal 28 giugno 2025): tipicamente un sito che vende online (e-commerce, il caso più comune per un sito generico) o eroga uno dei servizi elencati dalla direttiva (bancari, trasporti, e-book, comunicazioni elettroniche…) — a meno che l'impresa sia una **microimpresa** (meno di 10 dipendenti e fatturato o bilancio annuo ≤2M€), sempre esente per i servizi (art. 4, par. 5). Il regime esatto per i privati in Italia (D.Lgs. 82/2022) va verificato caso per caso con un consulente legale. La Legge 4/2004 vale per la Pubblica Amministrazione e, dal DL 76/2020 (art. 3, comma 1-bis), anche per i privati con un fatturato medio oltre 500 milioni di euro negli ultimi tre anni che offrono servizi tramite sito o app: questi pubblicano la dichiarazione secondo le linee guida AgID, attraverso il modulo su form.agid.gov.it, e la aggiornano ogni anno. La pagina ha due forme, e il testo lo scrive l'Engine in entrambe (chiavi `acc*` di `basic.*.json`), senza cartella `accessibility/`:
  - **Impegno per l'accessibilità** (di serie, `accessibility: PageType.X`): i requisiti WCAG 2.2 che i controlli della CI verificano davvero (contrasto 1.4.3/1.4.11, focus 2.4.7/2.4.11, dialoghi 2.1.2/2.4.3/4.1.2, riflusso 1.4.10, spaziatura 1.4.12, bersagli 2.5.8, struttura 1.3.1/2.4.2/3.1.1), detti come impegni del sito, e il recapito per segnalare un problema (la mail del titolare, o la PEC). Non dichiara uno stato di conformità: non c'è chi lo abbia verificato a mano. Ha la data calcolata dal server e l'archivio delle versioni come le altre pagine; titolo e voce di menu «Impegno per l'accessibilità» (`accImpegnoMenu`).
  - **Dichiarazione di accessibilità** (Pubblica Amministrazione, Legge 4/2004): non la scrive l'Engine. Il modello è dell'AgID, e la Dichiarazione si compila e si pubblica sul suo sito: nello slot va il `markdown` col testo dell'ente, `{ page: PageType.AccessibilityStatement, markdown: 'dichiarazione-accessibilita' }`. Uno slot con i campi della vecchia Dichiarazione dell'Engine (`obbligato`, `stato`, `nonAccessibili`, `redatta`, `updated`) ferma il build e lo dice.
  - Con i Termini di servizio accesi, l'Engine vi aggiunge una sezione che rimanda alla pagina sull'accessibilità, col suo titolo vero: l'European Accessibility Act chiede che le condizioni generali dicano come il servizio rispetta i requisiti di accessibilità.
- **`markdown`** (forma oggetto di ogni slot): un testo tuo al posto della composizione dell'Engine, per esempio una Privacy Policy redatta dal tuo legale. `markdown: 'nome'` fa della pagina il file `src/assets/legal/<nome>.<lingua>.md`, uno per lingua del sito, aperto dal titolo `# `: niente parti per funzione, dati di navigazione generati, né sezione identità (il testo del legale li contiene già). Rotta, titolo, data e voce nel footer restano dell'Engine; nella Cookie Policy restano anche l'elenco dei cookie, dopo il testo perché lo genera `CONSENT_MAP`, il pannello delle preferenze e la guida ai browser. `nome` è un nome di file `[A-Za-z0-9_-]`, unico fra le pagine legali.
- **Path**: `/policy/<segmento>` col prefisso lingua (`/en/policy/...`), un segmento per lingua come il `path` delle pagine. Di serie: `privacy`, `cookie`, `legal` uguali in ogni lingua; `termini`/`terms`, `accessibilita`/`accessibility`. La forma oggetto dello slot accetta `path` (stringa unica o `{ lingua: segmento }`), che si fonde sopra quello dell'Engine; una lingua che nessuno dei due nomina (es. `fr`) usa il segmento inglese. Il `path` di una voce `extra` ha la stessa forma ma nessun segmento dell'Engine sotto: una lingua senza chiave usa quello della lingua di default, come nelle pagine.
- **Override**: una pagina dichiarata a mano in `pages` con lo stesso `PageType` vince (rotta dedicata, contenuto da API): l'Engine non la genera e non ne carica i testi. Le altre policy restano automatiche.
- **Footer**: le pagine attive compaiono da sé nella fascia legale a chiusura pagina (lo stesso schema dei footer PA/Designers Italia: link istituzionali separati dal menu, in una riga compatta), e una pagina spenta sparisce. Non vanno aggiunte nei resolver `header`/`footer` di `nav.ts`: comparirebbero due volte (per inserirle a mano in un gruppo si spegne la fascia, `legalStrip: () => {}`, e il gruppo parte da `ctx.legalPages`).
- **`siteMap`**: la Mappa del sito in HTML (WCAG 2.4.5) è accesa di serie, con rotta (`/mappa-del-sito`, `/en/site-map`) e link nella stessa fascia del footer; non è una pagina legale, ne condivide solo la fascia. `siteMap: false` spegne pagina, rotta e link.
- `setup.mjs` fa nascere un figlio con `legal: { privacy }` e il footer di serie.

#### Testi e ordine della pagina

**Chi scrive cosa.** Tutto ciò che si deduce dalla configurazione (funzioni accese, `CONSENT_MAP`, fatti dell'installazione, identità) lo scrive l'Engine (`core/engine/legal/legal-texts.ts`), in frasi brevi di `basic.<lang>.json` (prefissi `privacy*`, `tos*`, `cookiePolicy*`, `acc*`, `versioniPolicy*`), con singolare e plurale come chiavi distinte ed elenchi uniti da `joinList`. Al progetto restano in Markdown solo i testi che sono davvero suoi: l'introduzione della Privacy, la finalità del login e del modulo di contatto, i Termini (introduzione, login, modulo) e le Note legali. Il perché: prima i testi di serie arrivavano al figlio come file di Dominio, e un testo scritto male, o superato dal template, restava nel figlio per sempre; una frase dell'Engine arriva col merge. Il testo di serie dei Markdown del progetto è volutamente generico.

Una cartella per pagina composta coi testi del progetto, `src/assets/legal/<cartella>/` (`privacy`, `TOS`, `legal`), con dentro una cartella per parte e un file per lingua: `<cartella>/<parte>/<lingua>.md` (es. `privacy/intro/it.md`, `privacy/login/en.md`, `legal/outro/it.md`). Markdown puro, senza segnaposto, senza sottocartelle. Cookie Policy e pagina sull'accessibilità non hanno cartella: le scrive tutte l'Engine. L'Engine compone la pagina in quest'ordine:
1. `intro/` (obbligatoria nelle pagine con cartella): comincia col titolo `# ` della pagina, sotto il quale compare la data di aggiornamento (calcolata dal server, vedi «Slot») e, in Privacy e Cookie, un riepilogo **"in sintesi"** generato dall'Engine (vedi sotto), prima del corpo del testo. Nelle pagine senza cartella il titolo è quello della pagina e l'introduzione la scrive l'Engine (nella Cookie Policy: cosa elenca la pagina, i tecnici senza consenso, gli altri solo col consenso, le terze parti per nome).
2. Nella Privacy, il riferimento al GDPR, l'ambito e i dati di navigazione generati dall'Engine (vedi «Dati di navigazione e installazione» sotto).
3. Nella Cookie Policy composta, l'elenco dei cookie per categoria (Engine + `CONSENT_MAP`).
4. Le sezioni delle funzioni accese, nell'ordine della tabella sotto. Nella Privacy, per `login`, `form` e `userContent` il testo del progetto (la finalità, col suo titolo) seguito dalla base giuridica, dalla conservazione e dall'obbligatorietà scritte dall'Engine; le altre le scrive per intero l'Engine. Nei Termini, `login`, `form` e `userContent` del progetto. Nella Cookie Policy, il Global Privacy Control, solo con strumenti di tracciamento.
5. I dettagli generati: nella Privacy copie di sicurezza, servizi di terze parti e destinatari; nei Termini il rimando alla pagina sull'accessibilità; nelle Note legali la sezione «Hosting e gestione tecnica» (`renderHostingNote` in `core/engine/legal/hosting-info.ts`); nella Cookie Policy il rimando alla Privacy.
7. `outro/` del progetto (facoltativa, solo nelle Note legali: nella Privacy e nei Termini la chiusura è dell'Engine, e `generate:statics` rifiuta un `outro/`).
8. La chiusura dell'Engine: nella Privacy obbligatorietà, decisioni automatizzate, diritti (la revoca del consenso solo se c'è un trattamento che ne dipende: statistica, profilazione, un servizio di terze parti dichiarato «consenso»), reclamo al Garante e modifiche; nei Termini come cambiano; nella pagina sull'accessibilità le segnalazioni.
9. Nella Cookie Policy: con `markdown`, l'elenco dei cookie; poi il pannello delle preferenze (quando il visitatore ha già risposto al banner) e la guida ai browser.
10. In coda, la sezione dell'identità, generata dal codice, con i campi che servono a quella pagina (un campo non valorizzato non compare). C'è sempre: la pagina esce solo con un'identità che ha nome e mail del titolare (vedi «Slot», «Identità dal backend»), perché i testi rimandano «ai recapiti in fondo alla pagina» e la Privacy deve dire chi è il titolare e come contattarlo (art. 13 GDPR):
   - Privacy e Cookie, "Titolare del trattamento" (art. 13 GDPR): ragione sociale, sede legale, P.IVA/CF, titolare del trattamento e DPO se dichiarati, email, PEC, telefono.
   - Termini, "Gestore del sito": ragione sociale, sede legale, P.IVA/CF, email, PEC, telefono.
   - Note legali, "Gestore del sito" (D.Lgs. 70/2003 art. 7, art. 2250 c.c.): in più registro imprese, REA, albo professionale, capitale sociale e versato, socio unico, stato di liquidazione.
   - Accessibilità, "Contatti": ragione sociale, email, PEC, telefono, per segnalare una barriera.
   I campi sono `FooterField`, gli stessi del footer, risolti con `resolveFooterFields`: la ricetta di ogni pagina ne fissa l'elenco (`LegalRecipe.identity` in `legal-pages.ts`), i contatti sono i componenti cliccabili del footer.
11. Il link discreto «Versioni precedenti», in ogni pagina composta, con le versioni archiviate dal server.

| Funzione | Pagina | Testo del progetto | Presente se |
| :--- | :--- | :--- | :--- |
| `login` | privacy, TOS | `privacy/login/`, `TOS/login/` (la finalità) | `Features.PublicLogin`. Il login riservato (`Features.Login`) è degli amministratori (il titolare, i suoi collaboratori o chi gestisce il sito per suo conto), che non si informano con la privacy policy pubblica |
| `form` | privacy, TOS | `privacy/form/`, `TOS/form/` | `Features.Forms` in `global-settings.json`. Spento, la Privacy ha «Contatti via email» (Engine): chi scrive al titolare ha i suoi dati trattati solo per rispondere |
| `mail`, `errorReporting` | privacy | — | `Features.Mail` / `ErrorReporting` in `global-settings.json` |
| `userContent` | Privacy, TOS | `privacy/userContent/` (cosa è visibile e per quanto resta), `TOS/userContent/` (le regole del sito sui contenuti) | `Features.UserContent`: chi usa il sito vi carica o pubblica contenuti che altri vedono. Il testo è del progetto, perché ogni sito ha le sue regole; quello di serie del template dice cosa non è ammesso, cosa deve contenere una segnalazione, chi decide e che una rimozione si motiva e si può contestare: il minimo del Regolamento UE 2022/2065 (artt. 14, 16 e 17, che valgono per ogni servizio che conserva contenuti di chi lo usa), da tenere riscrivendolo. L'Engine aggiunge nella Privacy base giuridica e segnalazioni, nei Termini il punto di contatto unico con le lingue del sito (artt. 11 e 12) |
| `analytics`, `profiling` | privacy | — | `CONSENT_MAP` ha voci di quella categoria |
| `cookiePolicy` | privacy | — | la Cookie Policy esiste; senza, la Privacy dice che il sito non usa cookie né strumenti di tracciamento |
| `tracking` | cookie | — | `CONSENT_MAP` ha voci Analytics o Profilazione |

Funzione spenta = la sua sezione non compare, e il testo per una funzione spenta, se serve, è dell'Engine: le vecchie sottocartelle `off/` non esistono più. Cosa succede ai file caricati da chi cancella l'account lo decide lo store del progetto (`IPersonalDataStore`, [backend/README.md](../backend/README.md) §9), e la frase sta nella parte `privacy/login` del progetto, scritta come vale per quel codice: quella di serie dice che i file restano finché servono allo scopo e che se ne può chiedere la rimozione al titolare.

**Riepilogo "in sintesi"**: informativa a strati (un riassunto in linguaggio semplice prima del testo esteso) sulla stessa pagina, invece che su una pagina separata — la forma raccomandata dal Garante quando non c'è un'informativa breve a parte. Compare, come citazione Markdown (`> `), sotto il titolo e la data, prima del corpo dell'introduzione, solo sulle pagine dove l'Engine conosce fatti veri da riassumere:
- **Privacy**: da `LegalFacts` (`renderNavigationSummary` in `core/engine/legal/hosting-info.ts`), stessi fatti di «Dati di navigazione e installazione» sotto — quali dati in breve, la conservazione dichiarata (un intervallo, «da 4 a 10 settimane», se i log hanno durate diverse), se l'IP serve anche al rate limiting.
- **Cookie**: da `CONSENT_MAP` (categorie presenti, quante voci, se serve il consenso — sempre tranne che con le sole voci Technical).

Termini di servizio, Note legali e Impegno per l'accessibilità non ne hanno uno: non c'è un riepilogo verificabile da fare. Come `nav*`/`acc*`, le chiavi `cookieSintesi*` di `basic.*.json` si ridefiniscono in `addon.*.json` senza toccare l'Engine.

Un link a un'altra pagina legale si scrive col nome del suo slot, `[Cookie Policy](policy:cookie)` (slot: `privacy`, `cookie`, `termsOfService`, `legalNotice`, `accessibility`): la pagina lo trasforma nel percorso di quello slot nella lingua corrente, e se quella pagina non esiste resta il solo testo. Uno slot scritto male ferma il build. Le voci `extra` non hanno uno slot: a una di loro si rimanda col suo percorso. I link interni del testo (a un'altra pagina legale o a un percorso del sito) passano dal router, senza ricaricare la pagina.

**Cambiare una frase generata** (esempio: il sito spedisce con Gmail e la titolare vuole nominare Google). La frase è una chiave di `basic.*.json` e la si ridefinisce in `addon.*.json`, con gli stessi segnaposto se ne ha: `"destPosta": "Google (Stati Uniti), che consegna le email inviate dal sito"`. Esempi: `instBackup` (sezione «Copie di sicurezza»), `destHosting`, `destCdn`, `destBackendHosting`, `destPosta`, `destSegnalazioni` (elenco dei Destinatari), `terzi*` (servizi di terze parti), `privacyEmail*` («Contatti via email»: lì si nomina il fornitore della propria casella). È volutamente scomodo: una chiave per frase e per forma. Un testo intero diverso da quello dell'Engine (quello del proprio legale) è `markdown` nello slot, o una voce `extra`. Nessuna di queste modifiche tocca il codice dell'Engine, e al merge dal template restano.

#### Controlli di build

`legal-check`, dentro `generate:statics`, controlla le lingue servite dal sito (`SupportedLanguages` normalizzate, o la lingua di default). Il build si ferma su:
- dentro la cartella di una pagina composta, una cartella o un file dal nome non previsto, perché non verrebbe mai caricato: sono ammesse `intro`, `outro` e le cartelle delle parti del progetto (`login`, `form`), e dentro una parte solo `<lingua>.md`. Una parte che ora scrive l'Engine (`privacy/mail/`, `privacy/analytics/`…) o una sottocartella come le vecchie `off/` ferma il build; `outro/` invece è ammessa, e si aggiunge prima della chiusura dell'Engine;
- `intro/` mancante, o un suo file che non comincia con `# `;
- una parte mancante per una funzione accesa;
- una cartella di parte presente (compresa `outro/`) senza il file di ogni lingua del sito;
- una pagina con `markdown` senza il file di ogni lingua del sito, o con un file che non comincia con `# `;
- un link `policy:<slot>` con uno slot che non esiste;
- uno slot con i campi della vecchia Dichiarazione di accessibilità (`obbligato`, `stato`, `nonAccessibili`, `redatta`, `updated`).

Il titolare del trattamento (`backend/data/identity.json` o l'`IIdentityStore` in uso) non è un controllo di build: è dato letto a runtime da `GET /identity`, e nessuno script del frontend può saperlo in anticipo — un progetto con l'identità in un DB non ha nulla da vedere qui. Nome e mail del titolare li controlla il runtime: senza, il server SSR non parte, e se spariscono dopo l'avvio le pagine legali rispondono 503 (vedi «Slot», «Identità dal backend»).

Il resto di `assets/legal/` è del progetto e il build non lo guarda, comprese le cartelle `cookie/` e `accessibility/` rimaste da prima, che nessuno legge più: altri Markdown letti da un tuo componente, allegati da scaricare (es. il PDF del modulo di recesso linkato dal testo di una pagina `extra`), cartelle tue. Nome e unicità dei `markdown` li controlla `buildSite()`. Dentro le cartelle delle pagine, i file che iniziano con un punto, `Thumbs.db`, `desktop.ini`, `*~`, `*.swp`, `*.bak` sono ignorati.

#### Dati di navigazione e installazione

Dopo la premessa di `privacy/intro/` l'Engine scrive (chiavi `nav*`) l'ambito, cioè il sito coperto dall'informativa (`FRONTEND_BASE_URL` o `frontend.hostname`; senza, la frase non c'è), il titolo "Dati trattati e finalità" e la sezione "Dati di navigazione": quali dati registra il server, perché (sicurezza e diagnosi, col legittimo interesse concreto), per quanto e chi li tratta per conto del titolare. Dalla configurazione prende la durata del limite di richieste per IP (`Security.ApiConfig.RateLimiting`): la frase dice che l'IP è usato per non più della finestra più lunga fra quella generale e, col login acceso, quella dei login; con `Enabled: false` non c'è. Le soglie non entrano nel testo: l'informativa dice perché e per quanto si tratta un dato, non quante richieste si possono fare prima del blocco. Log con la stessa conservazione (stessa durata, o entrambi a rotazione) si nominano insieme in una sola frase, invece di ripetere la clausola di durata per ogni tipo di log. Il riepilogo "in sintesi" prima dell'intro è una funzione separata (`renderNavigationSummary`, vedi «Testi e ordine della pagina» sopra), sugli stessi fatti.

I fatti dell'installazione dipendono da dove pubblichi e non dal progetto: un file JSON per server, condiviso dai siti che ci girano, indicato in `global-settings.local.json` da `frontend.hostingInfo` (percorso relativo alla cartella di `global-settings.json`, es. `../hosting.json`, o assoluto). Schema in `core/engine/legal/hosting-info.schema.json`, esempio in `hosting-info.example.json` alla radice. Ogni campo è facoltativo e fa comparire la sua frase:
- `hosting` (`fornitore`, `paese` ISO, `garanzie`): il fornitore del server come responsabile del trattamento e il paese dei server, con "Unione europea" o "Spazio economico europeo" ricavati dal codice;
- `cdn`: un fornitore la elenca come responsabile; `false` (nessuna CDN) vale come l'assenza e nel testo non compare;
- `reverseProxy`: dice che i dati li registra il server che instrada le richieste;
- `log` (`tipo` `accessi`/`errori`/`applicazione`, `campi`, `conservazioneGiorni`, `ipAnonimizzato`): l'elenco esatto dei dati salvati (l'unione dei `campi` dei log accessi ed errori) e la conservazione reale: con `conservazioneGiorni` la durata ("per non più di 5 settimane"), da dichiarare quando una rotazione a tempo la garantisce (es. logrotate di Nginx); senza, che il log ha dimensione limitata e viene sovrascritto a rotazione. `applicazione` sono i log dei container del sito, che Docker ruota per dimensione: di norma si dichiarano senza giorni;
- `backend`: stessi campi, per il server delle API se gira su un altro server; il testo lo descrive in un paragrafo a parte;
- `posta`, `segnalazioni` (`fornitore`, `paese`, `garanzie`): il fornitore SMTP e il servizio che riceve il webhook delle segnalazioni, di solito gli stessi per i siti di un server. La Privacy di un sito con `Features.Mail` o `Features.ErrorReporting` acceso li nomina fra i Destinatari col paese dei server e, fuori dallo SEE, la base del trasferimento; a funzione spenta non compaiono;
- i servizi di terze parti **non** stanno qui: sono voci di `CONSENT_MAP` (fornitore, paese, garanzia, host; «Aggiungere voci in `CONSENT_MAP`»), perché dipendono dal progetto e non dal server. Un file che ha ancora `terzi` ferma l'avvio con un messaggio che dice dove spostarlo.

**Posta, segnalazioni e backup sono anche scelte di ciascun sito**, e l'Engine ne ricava le frasi da ciò che è già configurato:
- **Posta e segnalazioni di errore**: con `Features.Mail` o `Features.ErrorReporting` accese, i Destinatari nominano il fornitore dichiarato in `posta`/`segnalazioni` del file dei fatti o, senza, «il fornitore di posta che consegna le email inviate dal sito» e «il servizio di notifica che riceve le segnalazioni di errore». Mai l'host di `Mail.Host` o del webhook: quell'host viaggerebbe in ogni pagina e su `/internal/legal-facts` (ricognizione gratuita) e non direbbe comunque chi è il fornitore. Le frasi sono `destPosta`/`destSegnalazioni` (e `destPostaFornitore`/`destSegnalazioniFornitore`), ridefinibili in `addon.*.json` (sopra). Un webhook verso un servizio di chat (Slack, Discord, Telegram) di solito porta i dati fuori dallo SEE: dichiaralo con `paese` e `garanzie`, e verifica che il servizio offra un accordo sul trattamento dei dati (art. 28), che il testo di serie dà per esistente;
- **Backup**: `Backup.Retention` in `global-settings.json` (numero di copie; un server lo cambia in `global-settings.local.json`): è il valore che `scripts/backup.sh` usa come numero di copie (nessuna variabile d'ambiente lo cambia; senza `Backup` lo script non fa copie). La sezione «Copie di sicurezza» dice «ne restano al massimo 14»; con `Backup.MaxDays` (l'età massima di una copia, in giorni) aggiunge «nessuna più vecchia di …» e che un dato cancellato dal sito sparisce dalle copie entro quel tempo. Dichiararlo attiva anche il backup nel deploy (`deploy.sh` e `deploy-release.sh` lanciano `backup.sh` prima di pubblicare, sui volumi del lato pubblicato), così la frase della policy corrisponde a ciò che succede davvero; senza il blocco non c'è né backup nel deploy né frase. Un `Backup` non valido ferma l'avvio con un errore che nomina il campo. Con `MaxDays` serve il backup periodico da cron: il deploy avvisa se manca.
- **Si scrive `Backup`, con queste maiuscole**: un `backup` o `BACKUP` in `global-settings(.local).json` ferma l'avvio del server Node (`assertBackupSettings`) e il deploy, perché resterebbe non letto e la Privacy tacerebbe sulle copie. Lo stesso controllo ferma l'avvio se accanto alla configurazione c'è un `data-policy.json` o `data-policy.local.json`, anche col solo `$schema`: nessuno lo legge, e va cancellato (anche sui server) dopo averne spostato il `Backup` in `global-settings`. Cosa resta dei file caricati non è configurazione: lo decide il codice del progetto ([backend/README.md](../backend/README.md) §9).

**Servizi di terze parti e permessi del dispositivo**: l'Engine li legge da ciò che il build ha messo negli header, cioè da ciò che il browser lascerà contattare. Il template ammette solo il sito stesso (CSP) e nega posizione, fotocamera e microfono (Permissions-Policy): quindi il browser impedisce tutto ciò che il progetto non aggiunge. La sezione «Servizi di terze parti» elenca, per ogni host delle voci di `CONSENT_MAP`, l'uso (script, immagini, contenuti incorporati, richieste di dati…), il fornitore, il paese dei server con la garanzia fuori dallo SEE, e la base del collegamento (consenso, o legittimo interesse per una voce `Technical`), poi le feature di `permissionsPolicy` aperte in `frontend/security-headers.override.json` (`geolocation`, `camera`, `microphone`). Senza voci né feature scrive che tutto arriva dal sito stesso e che il sito non chiede posizione, fotocamera o microfono: un'affermazione che il browser fa rispettare. Un progetto che aggiunge, per esempio, la voce del player di YouTube con il suo host ha CSP, banner e policy aggiornati dallo stesso posto.

Un paese fuori dallo Spazio economico europeo vuole `garanzie` (`adeguatezza`, art. 45, o `clausole-standard`, art. 46). Il file lo legge e valida l'SSR del build servito all'avvio e lo passa alla pagina; il deploy lo monta nel container (vedi [DOCKER_README.md](../DOCKER_README.md)). Indicato ma non valido, il frontend non parte; non indicato o assente, la sezione usa il testo generico e l'avvio lo segnala nel log. In `ng serve` il controllo all'avvio non c'è: un file non valido fa fallire il render di ogni pagina.

> I fatti (`LegalFacts`) sono già ridotti a ciò che il testo scrive: il limite di richieste è un solo numero di secondi (la finestra più lunga, quella dei login compresa solo col login acceso) o `null` se spento, e dei log applicativi restano tipo e conservazione. Così né la pagina né l'endpoint dicono più di quanto dice l'informativa (ad esempio che il limite è spento). Passano al browser via `TransferState`, come `APP_CUSTOM` (§«Configurazione di progetto»): ci sono solo se una pagina è stata renderizzata dal server almeno una volta in questa sessione. Se il primo caricamento è una pagina `requiresAuth` (mai renderizzata dal server) e da lì si apre una pagina legale senza passare da nessun'altra pagina, `PolicyComponent` li chiede a `/internal/legal-facts` (stessa fonte, lato server): un solo tentativo, un errore di rete lascia il testo generico e la pagina senza data.

#### Caricamento

Il build scrive in `environment.legalFiles` quali parti esistono per ogni pagina composta, e il resolver chiede quelle, senza tentativi a vuoto; una pagina con `markdown` chiede il suo file. L'SSR del build servito legge i testi da disco (`dist/browser/assets/legal`) e li passa al browser nella pagina (`TransferState`), che all'idratazione non li riscarica; in `ng serve`, dove quella cartella non c'è, li chiede via HTTP come il browser. `/assets/legal/*` è protetto contro il path traversal (vedi «Protezione Path Traversal»). Una parte aggiunta dopo l'ultimo `generate:statics` non compare fino al riavvio di `npm run dev`.

#### Contenuto di serie

La Privacy segue l'art. 13 GDPR e descrive i trattamenti reali: `intro` del progetto con titolo e una frase, poi i dati di navigazione generati dall'Engine nella formulazione dell'informativa del Garante; ogni sezione per funzione con base giuridica, interesse concreto dove la base è il legittimo interesse, e conferimento; la chiusura dell'Engine con obbligatorietà, destinatari (il titolare tratta i dati; hosting e fornitori delle funzioni descritte sono responsabili del trattamento, art. 28; i fornitori dei servizi di terze parti sono titolari autonomi, e per la sola raccolta il titolare ne risponde con loro, art. 26), assenza di decisioni automatizzate, diritti con tempi di risposta e verifica dell'identità (art. 12), il caso dei dati non riferibili a una persona (art. 11), reclamo all'autorità di controllo del Paese dell'utente (art. 77) e ricorso all'autorità giudiziaria (art. 79). La Cookie Policy distingue i tecnici (senza consenso) dagli altri (con consenso). Termini, Note legali e Accessibilità rimandano ai recapiti della sezione identità finale. I link a norme puntano a EUR-Lex nella lingua del file; il reclamo nomina il Garante per la protezione dei dati personali come autorità italiana, senza escludere quella del Paese dell'utente. Tutto questo, salvo l'introduzione e le finalità di login e modulo, sono frasi dell'Engine e si aggiornano col merge. Nel progetto si aggiungono a mano i trattamenti propri (nell'`outro/` della Privacy, o con `markdown`); fornitori di posta e segnalazioni, coi loro paesi, si dichiarano nel file dei fatti, i servizi di terze parti in `CONSENT_MAP`. Le Note legali limitano la responsabilità del gestore «nei limiti consentiti dalla legge, salvo dolo o colpa grave» (art. 1229 c.c.) e fanno salve le norme a tutela del consumatore del suo Paese; i Termini non si dicono accettati col solo uso del sito. Restano testi di partenza: falli rivedere da un legale.

#### Una policy in più

Per esempio il diritto di recesso di un e-commerce: una voce in `extra` con `page` (il suo `PageType`), `path`, `titleKey` e `descriptionKey` (chiavi i18n in `addon.<lang>.json`), `markdown`. Il testo è un file per lingua, `src/assets/legal/<markdown>.<lingua>.md`, aperto dal titolo `# `: niente parti né identità, come uno slot standard con `markdown`. Stesso trattamento delle standard (rotta, footer, data), in coda nella fascia del footer.

### Passare Dati a una Pagina: Component Input Binding

Il router è configurato con `withComponentInputBinding()` (`app.config.ts`): ciò che finisce nella rotta diventa un input della pagina, abbinato per nome, senza iniettare `ActivatedRoute`. Per passare qualcosa a una pagina lo metti nel canale giusto e la pagina lo legge con un signal-input dello stesso nome. I canali sono quattro, da scegliere in base a dove nasce il dato:

| Canale | Da dove arriva | Quando usarlo |
| :--- | :--- | :--- |
| **`data: { … }`** (statico) | dichiarato sulla pagina, nel suo file di area (`pages/*.pages.ts`) | configurazione/variante **fissa** di quella rotta (es. la stessa pagina riusata con un flag diverso) |
| **Parametro di rotta `:x`** | segmento dinamico del `path` | id/slug che vivono nell'URL |
| **Query string `?x=`** | querystring | filtri o stato condivisibile via URL |
| **Resolver (`contentByResolve`)** | risolto **prima** che la pagina si attivi | contenuto async che l'Engine carica per la pagina |

1-3. `data` statico, parametro di rotta, query: li dichiari (o li porta l'URL) e li leggi come `input()` omonimo:

```typescript
// pages/listino.pages.ts — `data` statico (canale 1) + parametro nel path (canale 2)
{ path: 'listino/:fascia', pageType: PageType.Listino,
  component: () => import('./listino/listino.component').then(m => m.ListinoComponent),
  data: { variante: 'premium' } }
```
```typescript
// listino.component.ts — tutti letti come input, senza ActivatedRoute
readonly variante = input<string>('base');  // dal `data` statico
readonly fascia   = input<string>();         // dal parametro di rotta `:fascia`
readonly q        = input<string>();         // dalla query `?q=...`
```

> È lo stesso meccanismo della rotta d'errore dell'Engine: `error/:errorCode` → `ErrorPageComponent` legge `readonly errorCode = input(404, …)`.

4. Il resolver è già cablato: ogni pagina foglia ha `route.resolve = { contentByResolve: … }`, l'Engine risolve il contenuto della pagina (il `contentLoader` dichiarato, eseguito dal `ContentResolver` dell'Engine) e lo consegna nell'input `contentByResolve`, che `PageBaseComponent` legge già (`input<ResolvedPage<T> | null>()`). Estendendo la base hai il contenuto risolto senza scrivere nulla; i tuoi `input()` servono per i canali 1-3. Il `contentLoader` riceve `ctx` con `lang`, `params` (i `:segmenti`) e `query` (i parametri di query, il primo valore per chiave, come al momento della risoluzione: un cambio della sola query sulla stessa pagina non lo rilancia).

> Chiavi riservate in `route.data`: il router fonde il tuo `data` con chiavi dell'Engine (`pageType`, `lang`, `requiresAuth`, `requiresRole`, `pageFade`, `keepOldInstance`, `engineChrome`, più `contentByResolve` dal resolver), e le sue vincono sulle omonime nel tuo `data`. Non riusare quei nomi. `pageType` e `lang` arrivano a `PageBaseComponent` come input. Fra i canali usa nomi distinti: a parità di nome la pagina riceve un valore.

`withInMemoryScrolling()` gestisce la posizione di scroll: il ritorno alla pagina precedente ripristina la posizione; i link con `#section` scorrono fino all'ancora.

---

## 🧩 Configurazione di progetto (`Custom`)

`global-settings.json → Custom` è uno spazio libero per la configurazione di progetto (flag di progetto, ID analytics, soglie; le funzioni dell'Engine si accendono in `Features`, non qui): oggetti annidati arbitrari, senza toccare schema o codice infrastrutturale. È leggibile a ogni livello:

- **Backend (ASP.NET Core):** `IConfiguration["Custom:TuaChiave"]`
- **Node SSR:** `getBr1Settings().Custom`
- **Browser Angular:** `inject(APP_CUSTOM)` in qualsiasi componente o servizio; l'SSR serializza `Custom` in `TransferState` e il client la rilegge in idratazione (fallback `{}` senza SSR).

```typescript
import { APP_CUSTOM } from './core/engine/app-custom';

const custom = inject(APP_CUSTOM);
// AppCustom = Record<string, unknown>: un valore annidato si tipizza prima di leggerlo
const trackingId = (custom['Analytics'] as { TrackingId?: string } | undefined)?.TrackingId;
```

> `Custom` è committabile ed esposto al client: è il posto dei valori pubblici (feature flag, limiti, ID analytics); i segreti vivono in `global-settings.local.json`.

> ⚠️ `Custom` lato browser vuole l'SSR sulla rotta: `inject(APP_CUSTOM)` si popola dal `TransferState`, che esiste se la pagina è renderizzata dal server. Su una rotta `renderMode: 'client'` (incluse le pagine `requiresAuth`) il `TransferState` non viene emesso, e al caricamento diretto/refresh di quella rotta `APP_CUSTOM` è `{}`. Una pagina che legge `Custom` lato client (es. un token mappa) resta `renderMode: 'server'`: l'SSR rende la shell e popola il `TransferState`, e la logica browser sta in `afterNextRender`. Un valore da tenere fuori dal repo va in `Custom` di `global-settings.local.json` (gitignored): il merge in dev e il file effettivo in prod lo fanno arrivare comunque.

La configurazione risolta del sito, invece, è `inject(SITE_CONFIG)`: vedi «Usare il tema nel codice».

---

## 📡 Configurazione SSR e Origine Frontend

### `FRONTEND_BASE_URL` per og:image

L'URL canonico del sito è `FRONTEND_BASE_URL` (env var: in locale la passa `scripts/deploy.sh` da `frontend.hostname`; nelle release la passa la CI dalla repository variable omonima, vedi [RELEASE.md](../RELEASE.md)). Serve a costruire gli URL assoluti di `og:image` in SSR, qualunque siano gli header del reverse proxy (Nginx, Cloudflare):

```bash
FRONTEND_BASE_URL=https://tuodominio.it
```

Senza `FRONTEND_BASE_URL` il server usa `https://<frontend.hostname>` di `global-settings(.local).json`. Nel browser, dove il server non passa la sua origine, si ricade su `document.location.origin`. Conta nei deployment multi-dominio, dove SSR e browser vedono origini diverse.

### Build e avvio senza Docker

Docker e gli script (`deploy.sh`, `deploy-release.sh`) sono un modo di pubblicare, non l'unico: il Dockerfile esegue lo stesso `npm run build` che si lancia a mano. Chi pubblica in un altro modo (un altro hosting, un servizio di Node gestito, un processo di sistema) parte da qui.

**Cosa fa il build** (`npm run build`, dalla cartella `frontend/` di un clone del progetto): legge `global-settings.json` della radice (mai il `.local`), `site.ts`, il design system, i testi legali, `CONSENT_MAP` e `frontend/security-headers.override.json`, e produce `dist/app/` con dentro tutto ciò che decide l'aspetto e la sicurezza del sito: tema, pagine, testi, **e le estensioni della CSP e della Permissions-Policy già composte**. Un errore di configurazione ferma il build, non l'avvio (elenco in «Script di Build»). La CSP del sito è quindi la stessa con ogni modo di pubblicare, senza niente da passare al server.

**Cosa legge il server all'avvio** (`node dist/app/server/server.mjs`), nella cartella di lavoro o in quella sopra, o dal percorso nella variabile:
| File o cartella | Variabile | Se manca |
| :--- | :--- | :--- |
| `global-settings.json` + `global-settings.local.json` (le chiavi del backend, `frontend.hostname`…) | `GLOBAL_SETTINGS_PATH` (solo il base; il `.local` si cerca accanto) | il server non parte (`Security.ApiConfig.Keys[0]` mancante) |
| `security-headers.json` del template (gli header di serie, hash controllato) | `SECURITY_HEADERS_PATH` | il server non parte |
| il file dei fatti dell'installazione | `HOSTING_INFO_PATH`, o `frontend.hostingInfo` | Privacy col testo generico, avviso nel log |
| `fonts/` (font del progetto) | `FONTS_DIR` | nessun font di progetto |
| **lo storico delle policy** (cartella scrivibile) | `POLICY_TRACKING_DIR` | `frontend/.policy-tracking/` |

Lanciato dalla cartella `frontend/` di un clone, il server trova i file della radice da sé: `PORT`, `BACKEND_ORIGIN` e, in produzione, `FRONTEND_BASE_URL` bastano. Con il solo `dist/` copiato altrove, i file della tabella vanno accanto (o indicati con le variabili), insieme a `node_modules` di produzione (`npm ci --omit=dev`).

**Lo storico delle policy deve restare fra un deploy e l'altro.** `POLICY_TRACKING_DIR` è l'unica cartella che il server scrive e che non si può ricostruire: dentro c'è `legal-versions.json` (l'impronta e la data di ogni pagina legale, per lingua) e `legal-archive/` (il testo di ogni versione pubblicata, che il link «Versioni precedenti» mostra a chi legge). Se si perde, al primo avvio ogni pagina legale prende la data di oggi e l'archivio riparte vuoto: chi ha accettato un testo a una certa data non può più vedere quale. Con Docker è il volume `<progetto>_policy-tracking`; senza, va messa **fuori dalla cartella del deploy** (es. `POLICY_TRACKING_DIR=/var/lib/mio-sito/policy-tracking`), scrivibile dall'utente del processo Node, con un solo processo che la usa per sito, e **nelle copie di sicurezza** (`scripts/backup.sh` copre solo il volume Docker). Il valore di serie, `frontend/.policy-tracking/` dentro il clone, va bene solo in sviluppo: un deploy che sostituisce la cartella del progetto la cancellerebbe. Il server la crea se manca; se non può scriverci lo dice nel log e le pagine legali cambiate escono senza data.

---

## 🔗 `[appPage]`: Navigazione Dichiarativa

La directive `PageDirective` traduce un `PageType` nel path corrispondente e lo passa a `RouterLink`, eliminando il boilerplate `[routerLink]="ContestoSito.getPath(PageType.X) ?? '/'"`.

```html
<!-- Tutti i link interni al sito usano [appPage] -->
<a [appPage]="PageType.Home"          class="nav-link">Home</a>
<a [appPage]="PageType.PrivacyPolicy" class="footer-link">Privacy</a>
<a [appPage]="PageType.Contatti"      class="btn btn-primary">Contattaci</a>
```

| Caratteristica | Dettaglio |
| :--- | :--- |
| Comportamento | Identico a `[routerLink]`: cambio pagina SPA, tastiera, clic destro "Apri in nuova scheda" |
| Lingua | Il path è quello della lingua corrente, e segue il cambio lingua |
| `appPageParams` / `appPageQueryParams` | Valori per i segmenti `:param` del path (`[appPageParams]="{ slug: art.slug }"`) e query string, passata a RouterLink, mai concatenata al path |
| Pagina esterna | Con un `PageType` dichiarato con `externalUrl`: `href` all'URL, nuova scheda (salvo un `target` esplicito), `rel="noopener noreferrer"`; il click lo gestisce il browser. In nuova scheda il link porta in coda un testo nascosto «(si apre in una nuova scheda)» (`apreNuovaSchedaNav`), aggiunto nel browser dopo il primo disegno, come in `NavLink` e `app-link-badge` |
| `target` | Come su `[routerLink]`: `target="_blank"` apre in una nuova scheda invece di navigare in-app (è l'input di RouterLink, esposto dalla directive; senza, l'attributo veniva cancellato e il click intercettato) |
| Fallback | Un `PageType` non registrato in `site.ts` porta a `/` con un avviso in console (in dev-mode; nessun errore a runtime né a compile-time: il `PageType` è un identificatore valido, manca la rotta). Un link che porta alla home senza motivo apparente di solito è un `PageType` dichiarato ma mai aggiunto a `pages`. |
| `href` | Bindato esplicitamente: RouterLink come `hostDirective` non aggiorna il proprio `@HostBinding` via effect, e senza questo binding l'elemento avrebbe `href=null` e cursore testo invece di cursore link |
| Tipo | `input.required<PageType>()`: errore TypeScript a compile-time se mancante |

Regola pratica: `[appPage]` per tutti i link interni. Per un cambio pagina da codice dopo operazioni asincrone (es. redirect post-login, post-form) inietta `Router` e chiama `router.navigateByUrl(ContestoSito.getPath(PageType.X, this.translate.currentLang()) ?? '/')`: senza la lingua, `getPath` restituisce il path della lingua di default.

---

## 🖼️ Directive di Rendering Dichiarativo

### `img[appImgRender]`: Rendering Immagine Generata

Applica `ImgBuilderService` su un `<img>`. Il `src` si aggiorna con il data URL WebP a ogni cambio della config. Niente wrapper, niente classi proprie: l'elemento accetta gli attributi `<img>` standard.

```html
<img [appImgRender]="imgConfig"
     (canvasChange)="canvas.set($event)"
     alt="Anteprima social"
     class="img-fluid rounded">
```

```typescript
readonly imgConfig: ImgRenderConfig = {
    text: 'Il titolo del post',
    renderMode: 'fixedRatio',
    ratio: '16:9',
    maxWidth: 1200,
    bgColor: '#1f40ff',
    textColor: '#ffffff',
    fontSize: 48,
};

// Canvas raw per pilotare download/share dall'esterno della directive
readonly canvas = signal<HTMLCanvasElement | null>(null);
```

- **Nello stile delle og:image**: `ImgCardConfig`, cioè `{ style: 'card', title, subtitle?, … }` con le opzioni di `style: 'card'`
- **Output `canvasChange`**: emette il `HTMLCanvasElement` raw per pilotare `share.downloadCanvas()` da altri rami del template
- **SSR-safe**: `src = null` server-side → il browser mostra `alt`
- **Race condition**: un token monotono evita che render asincroni sovrapposti mostrino un'immagine obsoleta
- **Selector vincolato**: `img[appImgRender]` → errore TypeScript a compile-time su elementi diversi da `<img>`

### `img[appQrContent]`: Rendering QR Code

Applica `QrCodeService` su un `<img>`. Il `src` si aggiorna con il blob URL del QR generato.

```html
<img [appQrContent]="qrConfig"
     (blobChange)="qrBlob.set($event)"
     (errorChange)="qrError.set($event)"
     alt="QR Code WhatsApp"
     class="img-fluid">

@if (qrError()) {
    <div class="alert alert-danger">{{ qrError() }}</div>
}
<button [disabled]="!qrBlob()" (click)="downloadQr()">Scarica QR</button>
```

```typescript
readonly qrConfig: QrConfig = { type: 'whatsapp', phone: '+393331234567', text: 'Ciao!' };

readonly qrBlob  = signal<Blob | null>(null);
readonly qrError = signal<string | null>(null);

downloadQr() {
    const b = this.qrBlob();
    if (b) this.share.downloadBlob(b, 'qr-whatsapp.png');
}
```

- **Output `blobChange`**: blob raw per `share.downloadBlob()` / `share.shareBlob()`
- **Output `errorChange`**: messaggio localizzato (o `null` se la generazione è riuscita)
- **SSR-safe**: `src = null` server-side
- **Selector vincolato**: `img[appQrContent]` → errore TypeScript a compile-time su elementi diversi da `<img>`

---

## 🖱️ `[appContextMenu]`: Menu Contestuale

La directive `ContextMenuDirective` aggiunge un menu contestuale a qualsiasi elemento: su desktop un popover sotto il cursore, su mobile/touch un bottom sheet a tutta larghezza. Monta in `.cdk-overlay-container`, e prende il tono della pagina (§«Tono»).

```html
<div [appContextMenu]="menuOptions" class="item-card p-3">
    Contenuto (click destro / tieni premuto su mobile)
</div>
```

```typescript
readonly menuOptions: ContextMenuOption[] = [
    { label: 'Copia link',  icon: 'fa-solid fa-copy',        action: () => this.copyLink() },
    { label: 'Condividi',   icon: 'fa-solid fa-share-nodes',  action: () => this.shareItem() },
    { label: 'sep-1', separator: true },   // divisore: `label` richiesta dal tipo ma non mostrata, non mostrata
    { label: 'Elimina',     icon: 'fa-solid fa-trash',        action: () => this.deleteItem() },
];
```

### Interfaccia `ContextMenuOption`

| Campo | Tipo | Descrizione |
| :--- | :--- | :--- |
| `label` | `string` | Testo della voce |
| `action` | `() => void` | Callback al click (opzionale) |
| `icon` | `string` | Classe FontAwesome (es. `'fa-solid fa-copy'`) |
| `disabled` | `boolean` | Voce disabilitata: `aria-disabled="true"` e classe `.disabled`, non l'attributo `disabled`. Resta nel giro delle frecce (si legge, uno screen reader la annuncia) ma non si attiva. Il CSS di progetto la cerca con `.context-menu-item[aria-disabled="true"]` o `.disabled`, non `:disabled` |
| `separator` | `boolean` | La voce è un divisore visivo al posto di un bottone (`action`, `icon` e testo non usati) |

### Comportamento Adattivo

| Input | Presentazione |
| :--- | :--- |
| Mouse destro (desktop, `pointer: fine`) | Popover contestuale alla posizione del cursore |
| Long-press 450 ms (touch/mobile, `pointer: coarse`) | Bottom sheet a tutta larghezza, comodo per il pollice |
| Tasto `Escape` | Chiude il menu |
| Tasto `Tab` / `Maiusc+Tab` | Chiude il menu e il focus prosegue dal trigger verso l'elemento successivo (o precedente) |
| Click fuori dal menu | Chiude il menu |
| Focus | Ripristinato sull'elemento trigger alla chiusura |

### Il bottone «⋮» a click: `app-action-menu`

Tasto destro e pressione lunga non si scoprono da soli: per le azioni di una scheda o di una riga (modifica, elimina…) il modo consueto è un bottone «⋮» che apre il menu con un click, al posto di una fila di pulsanti. `ActionMenuComponent` è quel bottone, e apre lo stesso menu di `[appContextMenu]`, ma attaccato al bottone: un popover sotto di lui e allineato al suo bordo destro (sopra, se sotto non c'è posto), anche su touch, perché un bottom sheet in fondo allo schermo non si capirebbe da dove arriva. Escape, click fuori e focus di ritorno sono quelli del menu contestuale; il tasto destro e la pressione lunga sul bottone aprono invece il bottom sheet, come altrove.

```html
<app-action-menu [options]="voci" [label]="'Azioni su ' + nome" />
```

Le etichette di `options` sono già tradotte; `label` è il nome accessibile del bottone (senza, il generico `actionMenuLabel`); `[disabled]` lo spegne. Un secondo clic sul bottone mentre il menu è aperto lo chiude. Con **una sola azione** per riga un pulsante dedicato (anche solo con l'icona) resta meglio: il menu aggiunge un clic.

Per aprire il menu da un elemento tuo, senza il componente: `[appContextMenu]` espone `exportAs: 'appContextMenu'` e il metodo `openFromElement(elemento?)`.

```html
<button #t [appContextMenu]="voci" #m="appContextMenu" (click)="m.openFromElement(t)" [attr.aria-expanded]="m.isOpen()">…</button>
```

`isOpen` è un signal, `true` finché il menu è aperto (anche la chiusura per navigazione lo riporta a `false`): serve all'`aria-expanded` del bottone, come fa `app-action-menu`.

La directive usa Pointer Events unificati (mouse, touch, penna). Un timer di sicurezza di 600 ms impedisce che il click sintetico dopo il long-press chiuda subito il menu appena comparso.

---

## 🃏 Componenti Condivisi

### `app-breadcrumb`: Percorso di Navigazione

Non si monta a mano: la shell lo include in `app.component.html`, sopra il pannello contenuti. Se compare lo decide il design system: spento di default, acceso con `breadcrumb.show: true` su ogni pagina tranne la home, e tolto da un ruolo che lo spegne (§«Ruoli di Pagina (`layout.role`)»). Separatore e soglia di troncamento sono `breadcrumb.stile` e `breadcrumb.maxVoci`.

Il percorso (Home → ... → pagina corrente) lo calcola `BreadcrumbService` risalendo l'albero di `ContestoSito.pages` dal `PageType` della rotta corrente: la stessa fonte del `BreadcrumbList` JSON-LD (vedi «JSON-LD Strutturato»), e le due gerarchie non divergono. Un genitore senza una propria pagina "indice" (es. `Policy`, un padre fatto di figlie, senza un `/policy` a sé, vedi `buildPolicySection` in `legal-pages.ts`) non conta come livello: il suo titolo si fonde in quello della figlia (`"Policy - Cookie Policy"` come un'unica etichetta) invece di comparire come gradino cliccabile a vuoto.

```typescript
// design system di progetto
export const mioDesignSystem = extendDesignSystem(cartaDesignSystem, {
    breadcrumb: { show: true },                         // acceso su ogni pagina tranne la home
    ruoloPagina: { legal: { breadcrumb: { show: false } } },  // tranne le policy
});
```

Per un percorso non deducibile dall'albero (es. un'entità di una pagina `dynamicParams` che vuole un livello in più, da dati esterni), sovrascrivi il calcolo in `nav.ts`, accanto a header e footer, invece del componente (vale anche per il JSON-LD):
```typescript
// nav.ts
breadcrumb: (type, ctx) => {
    if (type !== PageType.SocialFeed) return null;    // null → torna al calcolo automatico
    return [
        { label: 'Home', path: '/' },                    // testo già tradotto: l'override non passa dalla traduzione
        { label: ctx.currentTitle ?? '', path: undefined },  // ultimo livello: mai un link
    ];
},
```

### `app-loading`: Spinner Condizionale

Avvolge un blocco di contenuto e mostra uno spinner finché `loading` è `true`, poi proietta il contenuto. Evita la coppia `@if (loading()) { spinner } @else { ... }` scritta a mano in ogni pagina, ed è già accessibile (`role="status"`, `aria-live`, testo i18n per gli screen reader).

```html
<app-loading [loading]="isLoading()">
    <!-- mostrato quando isLoading() è false -->
    <p>{{ risultato() }}</p>
</app-loading>
```

| Input | Tipo | Descrizione |
| :--- | :--- | :--- |
| `loading` | `boolean` (required) | `true` → spinner; `false` → contenuto proiettato |

### `app-icon`: Badge Icona FontAwesome

Glifo FontAwesome in pastiglia con forma e animazione hover configurabili. Valori non riconosciuti per `shape`/`animation` ricadono in silenzio sul default (coerce interno).

```html
<!-- Cerchio di default, nessuna animazione -->
<app-icon glyph="fa-brands fa-facebook" [color]="'#1877F2'" />

<!-- Quadrato con animazione lift al hover -->
<app-icon glyph="fa-solid fa-star" shape="square" animation="lift" />
```

| Input | Tipo | Valori | Default |
| :--- | :--- | :--- | :--- |
| `glyph` | `string` (required) | Qualsiasi classe FontAwesome | — |
| `color` | `string \| null` | Hex / CSS color, `null` = tema | `null` |
| `shape` | `string` | `'circle'` \| `'rounded'` \| `'square'` | `'circle'` |
| `animation` | `string` | `'lift'` \| `'shake'` \| `'none'` | `'none'` |
| `glyphColor` | `string \| null` | Colore del glifo prescritto dal brand; `null` = nero o bianco per contrasto | `null` |
| `mask` | `string \| null` | SVG del progetto disegnato come sagoma nel colore del glifo | `null` |
| `mode` | `string` | `'glyph'` \| `'disc'` (glifo che è già un disco col marchio ritagliato) | `'glyph'` |
| `image` | `string \| null` | Logo a colori (URL/data URI) al posto del glifo | `null` |

### `app-social-link`: Pulsante Social con Branding

Pulsante social con icona e colore del network. Deduce il network dall'URL (regex sui social noti): basta passare il `value`, niente `type`. Per gli sconosciuti usa `fa-solid fa-link` (etichetta = hostname). Il `type` esplicito resta come override (utile alla galleria demo, dove l'URL è generico).

```html
<!-- URL e basta: icona dedotta (linkedin) — una lista contiene anche più profili dello stesso social -->
<app-social-link [value]="'https://linkedin.com/company/acme'" [showLabel]="true" />
<!-- Override esplicito del tipo (opzionale) -->
<app-social-link type="facebook" [value]="fbUrl" />
```

| Input | Tipo | Descrizione |
| :--- | :--- | :--- |
| `value` | `string` (required) | URL (o handle) del profilo |
| `type` | `string` (opzionale) | Override del network; se omesso è dedotto dall'URL |
| `label` | `string` | Etichetta custom (default: nome network dedotto, o hostname) |
| `showLabel` | `boolean` | Mostra testo accanto all'icona (default: `false`) |
| `showValue` | `boolean` | Mostra l'URL/handle invece dell'etichetta; con `showLabel` «Etichetta: valore» (default `false`) |
| `fullWidth`, `truncate`, `variant`, `layout`, `action` | | Come in `app-link-badge` (sotto); ereditati da `BaseLinkComponent`, comuni ai componenti di contatto |

Network con branding integrato (30+): `facebook`, `instagram`, `twitter` (X), `linkedin`, `youtube`, `whatsapp`, `telegram`, `tiktok`, `spotify`, `spreaker`, `discord`, `github`, `reddit`, `threads`, `google`, `snapchat`, `pinterest`, `tumblr`, `twitch`, `soundcloud`, `deezer`, `vimeo`, `dribbble`, `mastodon`, `applemusic`, `btc`, `amazon`, `airbnb`, `apple`, `android`, `playstation`, `yahoo`, `audible`, `quora`, `tipeee`, `chrome`, `chromecast` (Google Cast); `skype`, `foursquare` e `itunes` restano per i link vecchi (servizi chiusi o rinominati).

**Colori: dalle linee guida dei brand, non calcolati.** Ogni voce di `SOCIAL_MAP` (`social-networks.ts`, accanto al componente) dichiara lo sfondo della pastiglia (`color`) e il colore del marchio sopra (`fg`) come li prescrive il brand, con la fonte in commento (brand kit verificati il 2026-09-25): l'aereo di Telegram è bianco sul blu, le onde di Spotify nere sul verde, il robot Android verde su nero perché Google vieta il logo su fondo verde, il sorriso Amazon arancio su Squid Ink perché non va sull'arancio pieno. Tre casi particolari:
- **Glifi "a disco"** (`mode: 'disc'`: Telegram, Spotify, GitHub, Skype): il glifo Font Awesome è già un disco col marchio ritagliato; prende il colore del brand a tutta pastiglia e il ritaglio si riempie di `fg`, come il logo vero (in pastiglia normale uscirebbe in negativo).
- **Loghi solo a colori** (`image`: Google): la "G" monocromatica è vietata, la pastiglia bianca porta la G ufficiale a colori.
- **Glifi scelti per la pastiglia tonda**: `facebook-f`, `linkedin-in`, `pinterest-p`, `vimeo-v`, `reddit-alien`, `x-twitter`, `btc` al posto delle varianti con cerchio o quadrato proprio.

`brandColors(key)` espone gli stessi valori ai componenti contatto (WhatsApp, Telegram) e all'embed: una fonte sola. Le funzioni pure stanno in `social-link/social-networks.ts` (senza componenti; legge `site.ts` per `colori.social`) e si importano da lì nel codice di progetto: `detectSocialKey(url)` (la rete dall'URL, `''` se ignota), `socialIcon(key)` (la classe Font Awesome, `undefined` se ignota), `brandColors(key)` (pastiglia e marchio, con `colori.social` già applicato). Un link con l'icona giusta in un componente tuo è un `<app-link-badge>` con quei valori, senza ricopiare la mappa.

**Colori del tema invece del marchio**: con `colori.social: 'tema'` nel design system, `brandColors` restituisce la pastiglia neutra del tema, la stessa di email e telefono (sfondo `--bs-emphasis-color`, glifo `--bs-body-bg`), per un sito che vuole tutte le icone uguali. I glifi a disco seguono la stessa coppia di colori, il disco in `--bs-emphasis-color` e il ritaglio in `--bs-body-bg`; un logo che il marchio vieta in monocromo (la "G" di Google) resta nei suoi colori. Un colore non censito (`color` senza `fg`, es. in un `app-link-badge` generico) ha il glifo nero o bianco scelto per contrasto.

**Loghi del progetto**: `social: { icone: { instagram: 'assets/social/instagram.svg' } }` nel design system sostituisce l'icona di serie di quella rete in ogni `app-social-link` (e nei contatti che lo usano). L'SVG è una sagoma: si disegna nel colore del glifo (`mask-image`), quindi segue `colori.social` e il contrasto come un glifo Font Awesome, e i suoi colori non contano. Le chiavi sono quelle di `detectSocialKey` (minuscole); il percorso è un `.svg` servito dal sito, controllato al build. Una rete con logo a colori obbligatorio (la «G» di Google) tiene il suo. Un `app-icon` tuo fa lo stesso con l'input `[mask]`.

### `app-link-badge`: Link a Badge con Icona

Componente presentazionale di basso livello: un `<a>` (in nuova scheda se è un link web, non per `mailto:`/`tel:`) con icona-pastiglia (`app-icon`) e testo opzionale. È il template su cui poggiano le famiglie "Contatto" e social (`app-social-link`), che gli passano i dati senza logica propria. Usalo per un link "a badge" generico fuori da quelle famiglie.

```html
<app-link-badge [href]="'https://example.com'" glyph="fa-solid fa-link" [text]="'Sito'" [showText]="true" />
```

| Input | Tipo | Descrizione |
| :--- | :--- | :--- |
| `href` | `string` (required) | URL di destinazione (in nuova scheda) |
| `glyph` | `string` (required) | Classe FontAwesome dell'icona |
| `color` | `string \| null` | Colore della pastiglia (`null` = tema) |
| `glyphColor` | `string \| null` | Colore del marchio prescritto dal brand (`null` = nero o bianco per contrasto) |
| `glyphMask` | `string \| null` | SVG del progetto disegnato come sagoma nel colore del glifo |
| `glyphMode` | `'glyph' \| 'disc'` | `'disc'` per i glifi che sono già un disco col marchio ritagliato |
| `glyphImage` | `string \| null` | Logo a colori (URL/data URI) al posto del glifo, per i marchi che vietano il monocromatico |
| `variant` | `'badge' \| 'button'` | `'badge'`: icona tonda + testo a fianco; `'button'`: pill button unico (default `'badge'`) |
| `text` | `string` | Testo visibile accanto all'icona |
| `showText` | `boolean` | Rende il testo (default `false`) |
| `ariaLabel` | `string` | Etichetta per `title`/`aria-label`, distinta dal testo |
| `fullWidth` | `boolean` | `true` → host `display: flex` a tutta larghezza, contenuto centrato (default `false`, inline-flex) |
| `truncate` | `boolean` | `true` → testo su una riga, tagliato con «…» se non ci sta (intero nel `title`), allineato a sinistra; vale anche per i contatti e `app-social-link` (default `false`, va a capo) |
| `layout` | `'responsive' \| 'row'` | Disposizione icona/testo: `'responsive'` (colonna su mobile, riga su sm+) o `'row'` (riga in ogni caso, default) |
| `action` | `() => void \| Promise<void>` | Override opzionale: se presente, al click sostituisce il link. Un errore (eccezione o promessa rifiutata) mostra il toast «errore imprevisto», come nelle azioni |

### Liste a pagine: `app-paged-list` e `app-pagination`

`app-paged-list` è una lista a pagine in cui il **contenuto è di chi la usa** e tutto il resto è dell'Engine. Tu dici *dove* prendere i dati (`load`: una funzione che riceve `{ page, pageSize }` e risponde `{ items, total }`) e *quanti* per pagina, e scrivi dentro il tag come si disegna una pagina (il tuo `@for`, le tue card, la tua tabella). La funzione la decide chi istanzia il componente: l'Engine non sa cosa carichi.

```html
<app-paged-list [load]="carica" [pageSize]="24" [reloadOn]="testoCercato()" ariaLabel="Strutture archiviate">
  <ng-template [appPagedItems]="carica" let-items let-state="state" let-goTo="goTo">
    <p>{{ state.total }} risultati, pagina {{ state.page }} di {{ state.pages }}</p>
    <ul>@for (s of items; track s.id) { <li>{{ s.nome }}</li> }</ul>
  </ng-template>
  <ng-template appPagedEmpty> <!-- facoltativo: senza, c'è lo stato vuoto di serie -->
    <app-empty-state titleKey="nessunRisultatoStato" />
  </ng-template>
  <ng-template appPagedError let-retry="retry"> <!-- facoltativo: senza, un avviso con «Riprova» -->
    <button (click)="retry()">Riprova</button>
  </ng-template>
</app-paged-list>
```
```typescript
protected readonly carica = async ({ page, pageSize }: PageRequest): Promise<PageResult<Struttura>> => {
  const r = await this.api.cerca(this.testoCercato(), page, pageSize);
  return { items: r.risultati, total: r.totale };
};
```
Il binding `[appPagedItems]="carica"` serve solo a far dedurre al template il tipo di `items` (è la stessa funzione data a `[load]`).

| Input / uscita | Cosa fa |
| :--- | :--- |
| `load` (obbligatorio) | `({ page, pageSize, signal }) => Promise<{ items, total }>`: la decidi tu. `items` = solo gli elementi di quella pagina; `total` = quanti in tutto. `signal` (facoltativo da usare) si interrompe quando la risposta non serve più: passalo a `fetch` per chiudere anche la richiesta. |
| `pageSize` (20) | Elementi per pagina. Un decimale si arrotonda per difetto; un valore che resta sotto 1 (0, negativo, non numerico) ripiega su 20. |
| `reloadOn` | Un valore qualunque (filtri, testo): quando cambia si torna a pagina 1 e si ricarica. Per un testo digitato passa il valore *dopo* il debounce. |
| `[(page)]` (1) | La pagina, per leggerla o scriverla da fuori (es. nell'indirizzo). Un valore non valido riporta a 1. |
| `pagination` (`'bottom'`) | `'top'` \| `'both'` \| `'none'`. Con `none` la disegni tu con `goTo(page)` e `state.pages` del template. |
| `scrollOnPageChange` (true) | Cambiando pagina porta in cima alla lista, a dati arrivati e disegnati. Spegnilo se la lista sta già in cima alla pagina. |
| `ariaLabel` | Se c'è, la lista è una regione con questo nome per i lettori di schermo. |
| `reload()`, `goTo(page)` | (da `viewChild`) ricarica la pagina corrente, dopo una modifica che cambia l'elenco; va a una pagina. |
| Contesto di `appPagedItems` | `let-items` (gli elementi della pagina), `state` (`page`, `pages`, `total`…), `goTo`, `reload`. `appPagedError` riceve `retry`. |

Cosa fa da sé: chiama `load` a ogni cambio di pagina; scarta le risposte arrivate in ritardo; durante il caricamento mostra lo spinner dell'Engine (`app-loading`), come ogni altra attesa del sito; mostra l'errore con «Riprova» (se un caricamento successivo fallisce, i dati di prima restano e compare l'avviso); mostra lo stato vuoto; disegna la paginazione; se la pagina richiesta non esiste più torna all'ultima; sul server attende il caricamento prima di serializzare la pagina. Una risposta senza `items` è un errore, non un elenco vuoto.

**Non copre**: un totale che non si conosce (API a cursore, «carica altri») e una lista con la ricerca nell'indirizzo (come la home di un figlio: lì lo stato è condiviso con l'URL). Per quei casi restano i pezzi:
- `app-pagination`: `[page] [total] [pageSize]` e `(pageChange)`; nasce nascosta con una sola pagina. Testi in `basic.*.json` (`pagination*`).
- `core/engine/utils/scroll.ts`: `nextPaint()` (si risolve dopo che il browser ha disegnato) e `scrollToAfterPaint(el, { focus })`. **Lo scroll verso un elenco che si ricarica va fatto dopo la risposta e dopo il disegno**, non subito dopo aver lanciato la richiesta: la pagina cambia altezza e si resta in fondo.

### Numeri scritti a mano: `core/engine/utils/input-parsers.ts`

`parseLooseInteger`, `parseLooseDecimal` e `parseLooseCoordinate` leggono i numeri come li scrive e li incolla la gente: «40 letti», «circa 40», «1.000», «6 €», «€6», «1.200,50», «.5», «44,5», «44.5°», «44.5 N», «3.2 W» (S e W cambiano il segno). Esiti: il numero, `null` (campo vuoto) o `NaN` (non è un numero e non si indovina: «30-40», «4O», «1.2.000,5»). Servono dentro un validatore del form e di nuovo all'invio; l'intervallo e il messaggio d'errore restano a chi le usa.

| Opzione | Effetto |
| :--- | :--- |
| `locale` (`'it'`) | Scioglie solo l'ambiguità di un separatore unico seguito da tre cifre: in `it` «1.200» = 1200 e «1,5» = 1,5; in `en` «1,200» = 1200 e «1.5» = 1,5. |
| `thousands` (true, solo `parseLooseDecimal`) | `false` per coordinate e misure: «44.512» è un grado e mezzo, non quarantamila. |

### Editor Markdown: `app-markdown-editor`

Perché esiste: un contenuto che poi passa da `| markdown` (descrizioni, pagine gestite da un'area riservata) scritto in una `<textarea>` nuda obbliga chi scrive a conoscere la sintassi e a indovinare il risultato. `MarkdownEditorComponent` (Engine, `core/engine/components/markdown-editor/`) è il campo di form per quei contenuti: barra dei comandi, scrittura colorata e anteprima escono dalla stessa pipeline (`MarkdownPipe`) che renderà il testo.

```html
<label class="form-label" for="descrizione">Descrizione</label>
<app-markdown-editor inputId="descrizione" [rows]="10" [(ngModel)]="descrizione" />
```

| Input | Tipo | Descrizione |
| :--- | :--- | :--- |
| `inputId` | `string` | Id della casella, per un `<label for>` esterno; generato se assente |
| `ariaLabel` | `string \| null` | Nome accessibile senza `<label>` visibile |
| `placeholder` | `string` | Testo segnaposto della casella |
| `rows` | `number` | Altezza minima in righe (default 8) |
| `labels` | `MarkdownEditorLabels` | Override di `boldPlaceholder`, `italicPlaceholder`, `linkPlaceholder` (il testo inserito da grassetto, corsivo e link senza selezione); un campo non passato ricade sulla chiave i18n. Stessa forma di `labels` di `app-upload-form` |

- **Campo di form**: `ControlValueAccessor`, funziona con `[(ngModel)]` e `formControlName`, stato disabled compreso.
- **Scrittura colorata** dal lexer della pipeline (`MarkdownPipe.lex()`), con la stessa regola di sicurezza URL: un link o un'immagine con URL non sicuro non si colora come link (l'immagine appare barrata, come l'HTML grezzo scartato). Nelle citazioni si attenua il `>`.
- **Barra** (`role="toolbar"`, un unico Tab stop; frecce Sinistra/Destra fra i bottoni con ritorno circolare, Home/Fine al primo e all'ultimo, bottoni disabilitati saltati): annulla, ripeti, grassetto, corsivo, titolo (`##`), sottotitolo (`###`), elenco puntato, elenco numerato, link, anteprima. L'anteprima ha un'etichetta fissa e lo stato in `aria-pressed`, mostra l'output reale della `MarkdownPipe` e si calcola quando è visibile. I bottoni con scorciatoia la dichiarano in `aria-keyshortcuts`.
- **Scorciatoie** nella casella: Ctrl/Cmd+Z annulla; Ctrl/Cmd+Y o Ctrl/Cmd+Maiusc+Z ripete; Ctrl/Cmd+B grassetto; Ctrl/Cmd+I corsivo; Ctrl/Cmd+K link.
- **Corsivo** con `*testo*` (funziona anche dentro una parola); per toglierlo valgono `*` e `_`. Gli spazi ai bordi della selezione restano fuori dai marcatori.
- **Invio negli elenchi**: su una voce piena aggiunge una voce con lo stesso marcatore e rientro; su una voce vuota annidata la porta al livello superiore; su una voce vuota di primo livello chiude l'elenco; dopo una linea orizzontale (`---`, `* * *`, `- - -`) va a capo e basta; negli elenchi numerati rinumera le voci successive dello stesso livello fino a fine blocco. Titolo ed elenco su righe rientrate conservano il rientro.
- **Cronologia propria**: si annulla una parola alla volta (lo spazio resta con la parola precedente); incolla, taglia, trascina, correzioni ortografiche e comandi della barra sono un passo a sé; al massimo 200 passi e ~2 milioni di caratteri in tutto (si scartano i più vecchi).
- **Etichette**: chiavi `mdEditor*` in `basic.*.json` (`mdEditorToolbar`, `mdEditorUndo`, `mdEditorRedo`, `mdEditorBold`, `mdEditorItalic`, `mdEditorHeading`, `mdEditorSubheading`, `mdEditorBulletList`, `mdEditorNumberedList`, `mdEditorLink`, `mdEditorPreview`, `mdEditorEmptyPreview`, `mdEditorBoldPlaceholder`, `mdEditorItalicPlaceholder`, `mdEditorLinkPlaceholder`), sovrascrivibili in `addon.*.json`.

### Componenti di Azione

Famiglia di bottoni icon-first per operazioni asincrone su contenuto (testo, Blob, PDF). Tutti includono uno spinner durante l'esecuzione e condividono questi input di base:

- `label`: chiave i18n per il testo del bottone (ogni componente ha la sua di default)
- `showLabel`: `false` icona senza testo (default), `true` icona + testo
- `fullWidth`: `false` (default): l'host resta inline-block; `true`: l'host diventa `display: block` a tutta larghezza, e il bottone interno (`w-100`) riempie il contenitore senza CSS nel padre

Quasi tutti vogliono anche `action` (required), funzione sincrona o asincrona che produce il contenuto; fanno eccezione `app-pdf-action` (usa `config`) e `app-print-action` (nessun input di contenuto: stampa la pagina corrente).

```html
<!-- Icona e basta (default) -->
<app-copy-action [action]="getMyText" />

<!-- A tutta larghezza (es. in una colonna stretta o un modale) -->
<app-copy-action [action]="getMyText" [showLabel]="true" [fullWidth]="true" />

<!-- Icona + etichetta -->
<app-copy-action [action]="getMyText" [showLabel]="true" />

<!-- Etichetta personalizzata -->
<app-copy-action [action]="getMyText" label="copiaRisultato" [showLabel]="true" />
```

#### `app-copy-action`
Copia negli appunti il testo restituito da `action`, tramite `ShareService`. (`action` restituisce `string | Promise<string>`.)

#### `app-share-action`
Condivide il contenuto tramite Web Share API; dove non c'è, un testo si copia negli appunti e un file si scarica. `action` restituisce `string`, `Blob` o `HTMLCanvasElement` (PNG): il componente sceglie da sé il canale e mostra il toast dell'esito.

| Input aggiuntivo | Tipo | Descrizione |
| :--- | :--- | :--- |
| `title` | `string` | Titolo passato alla Web Share API (default `''`) |
| `filename` | `string` | Nome file per la condivisione di `Blob`/Canvas |

#### `app-speech-action`
Legge il testo ad alta voce tramite `SpeechService`. Bottone toggle: in riproduzione mostra lo stato "stop" (lo dice il nome, senza `aria-pressed`) e si interrompe alla distruzione del componente. Con più bottoni nella pagina lo stato è di quello che ha avviato la lettura: un altro che parte la interrompe e la fa sua, e un bottone che sparisce ferma solo la lettura propria.

| Input aggiuntivo | Tipo | Descrizione |
| :--- | :--- | :--- |
| `labelStop` | `string` | Chiave i18n per l'etichetta in riproduzione (default `'speechStop'`) |
| `lang` | `string \| null` | Lingua del testo (BCP-47, es. `es-ES`) quando non è quella del sito; assente = lingua corrente |

#### `app-download-action`
Scarica il `Blob` restituito da `action` col nome file indicato. (`action` restituisce `Blob | Promise<Blob>`.)

| Input aggiuntivo | Tipo | Descrizione |
| :--- | :--- | :--- |
| `filename` | `string` (required) | Nome del file scaricato |

#### `app-pdf-action`
Mostra o scarica un PDF. Usa `config` al posto di `action`: lavora sull'URL senza produrre un Blob in memoria. `openInTab: true` lo mostra in una nuova scheda; `false` lo scarica via `fetch` se è dello stesso sito (URL relativo, o assoluto con l'origine della pagina). Un PDF di un altro sito si apre in una nuova scheda anche con `false`: lì `<a download>` è ignorato, e una scheda aperta dopo un `fetch` fallito per CORS arriverebbe fuori dal clic e il browser la bloccherebbe come popup. L'etichetta di serie segue quello che succede davvero (`apriPdfAzione` o `scaricaPdfAzione`). Un errore del download (rete, risposta non 2xx) mostra l'errore di serie delle azioni. Un URL che non passa `isSafeLinkUrl` (`javascript:`, `data:`, `//altro-host`) non si apre né si scarica: il click non fa niente.

| Input | Tipo | Descrizione |
| :--- | :--- | :--- |
| `config` | `PdfActionConfig` (required) | `{ url: string; openInTab: boolean }`: URL del PDF e modalità |

#### `app-print-action`
Chiama la stampa nativa del browser (`window.print()`). Non vuole `action`. Non è montato nel template di default (vedi «Stampa/PDF», che copre la resa senza un bottone): serve a un progetto che vuole un'affordance di stampa puntuale su una pagina specifica (es. una fattura, un articolo). Si esclude dalla propria stampa (`d-print-none` intrinseco).

#### Interruttori a icona: `app-toggle-icon`, `app-like-action`, `app-favorite-action`
Tre componenti, uno sopra l'altro. `app-toggle-icon` è la base: solo presentazione di un interruttore a due stati (glifo, stato, richiesta di cambiarlo). `app-like-action` (cuore, «mi piace») e `app-favorite-action` (stella, «preferito») la usano e aggiungono il lavoro da fare, il caricamento e i testi. Hanno le stesse opzioni e sono intercambiabili: un «mi piace» a stella o un preferito a cuore sono solo un cambio di `icon`.

**Due modi, scelti da chi li usa con `[toggle]`:**
- **permanente** (di serie): è esattamente il comportamento che `app-like-action` ha sempre avuto, stesso nome e stesso aspetto. Lo stato è solo `[liked]`/`[favorite]`, lo aggiorna chi usa il componente; il click fa il lavoro (il «mi piace» conferma con un toast) e, una volta acceso, non fa più niente. Il valore restituito da `action` è ignorato.
- **interruttore** (`[toggle]="true"`, opt-in): il click accende e spegne, e il componente passa da sé al nuovo stato dopo un'azione riuscita.

```html
<app-like-action [action]="registra" />                                         <!-- «mi piace» permanente: bottone col cuore, toast di conferma -->
<app-like-action [action]="alterna" [toggle]="true" [liked]="piace()" variant="icon" />   <!-- «mi piace» che si toglie, solo cuore -->
<app-favorite-action [action]="alterna" [toggle]="true" [favorite]="salvato()" />       <!-- la stellina dei preferiti -->
<app-favorite-action [action]="alterna" [toggle]="true" [favorite]="salvato()" icon="fa-solid fa-heart" tone="danger" label="Salva" activeLabel="Togli dai salvati" />
<app-toggle-icon icon="fa-solid fa-bookmark" [active]="salvato()" label="Salva" activeLabel="Salvato" (toggle)="salva($event)" />   <!-- la base da sola -->
```
```typescript
protected readonly alterna = (prossimo: boolean): void | boolean | Promise<void | boolean> => { /* prossimo = lo stato che si chiede; false = rifiuto, lo stato non cambia */ };
```
| Input | Dove | Descrizione |
| :--- | :--- | :--- |
| `action` (obbligatorio) | like, favorite | `(prossimo: boolean) => void \| boolean \| Promise<…>`: il lavoro. Riceve lo stato che si chiede (`true` = accendi); chi non guarda l'argomento (`() => …`) funziona come sempre. Solo con `[toggle]`, rispondere `false` rifiuta il cambio. Un'eccezione mostra l'errore di serie e lascia lo stato com'è. |
| `toggle` (false) | like, favorite | `true` = interruttore (opt-in); `false` = come sempre. |
| `liked` / `favorite` (false) | like / favorite | Lo stato. Di serie è lo stato del bottone, lo aggiorna chi usa il componente (come sempre). Con `[toggle]` il componente passa da sé al nuovo stato dopo un'azione riuscita e segue comunque ogni cambio da fuori. |
| `icon` | like (`fa-solid fa-heart`), favorite (`fa-solid fa-star`), toggle-icon | Il glifo: qualunque `fa-solid`. Il contorno da spento è disegnato dal browser, non serve un secondo glifo. |
| `variant` | tutti | `'icon'` (solo glifo, contorno da spento e pieno da acceso: di serie per il preferito) o `'button'` (`btn-outline-secondary`, da acceso `.active`, con `showLabel` la label: di serie per il like). |
| `tone` | tutti | Il colore dell'icona accesa (variante `icon`): `warning` (stella), `danger` (cuore), `primary`, `success`, `info`, `secondary`. |
| `label`, `activeLabel` | tutti | Nome accessibile da spento e da acceso. Like e favorite accettano una chiave i18n, `app-toggle-icon` solo testo già tradotto; `activeLabel` vale solo con `[toggle]`. Con un `activeLabel` diverso da `label` è il nome a dire lo stato e `aria-pressed` non c'è (i due insieme si contraddirebbero: «Togli dai preferiti, premuto»); con un nome solo lo stato va in `aria-pressed`. Per un nome per riga («Aggiungi ai preferiti: Casa X») passa il testo tradotto. Di serie: «Mi piace» / «Togli il mi piace» (permanente: «Ti piace»), «Aggiungi ai preferiti» / «Togli dai preferiti» (permanente: «Nei preferiti»). |
| `showLabel`, `fullWidth`, `disabled` | tutti | Come le altre azioni. Durante `action` asincrona c'è lo spinner e un secondo click non parte. |
| `active`, `loading`, `(toggle)` | toggle-icon | Lo stato, lo spinner (li governa chi lo usa) e l'evento col nuovo stato richiesto. |
| `tabbable` (true) | tutti | `false` negli elenchi: un solo Tab per riga. |

Il «mi piace» conferma con un toast quando si accende; il preferito, di serie, no. L'area di tocco è di almeno 44 px. In contrasto elevato (`forced-colors`) spento e acceso restano distinti: contorno e glifo pieno nei colori di sistema. Nel DOM il `<button>` di `app-like-action` sta dentro `app-toggle-icon`: un selettore `app-like-action > button` va scritto `app-like-action button`.

### Componenti di Contatto

Famiglia di link (`<a>` con l'aspetto di bottoni, su `app-link-badge`) per contattare attraverso canali esterni senza logica in Angular: i link web (WhatsApp, Telegram) si aprono in una nuova scheda, `mailto:` e `tel:` no.

Il dato del canale è un input proprio di ogni componente (sotto). In comune, da `BaseLinkComponent`:
- `label`: chiave i18n (ogni componente ha la sua di default)
- `showLabel`: `false` icona senza testo (default)
- `showValue`: mostra il recapito (l'indirizzo, il numero) invece dell'etichetta; con `showLabel` «Etichetta: valore»
- `fullWidth`, `truncate`, `variant`, `layout`, `action`: come in `app-link-badge`

```html
<app-mail-contact [config]="{ to: 'info@example.com', subject: 'Contatto' }" [showLabel]="true" />
<app-whatsapp-contact [config]="{ phone: '+393331234567', text: 'Ciao!' }" />
<app-phone-contact number="+390211223344" [showValue]="true" />
```

#### `app-mail-contact`
Genera un link `mailto:` precompilato. `config`: `{ to, subject?, body? }`.

#### `app-pec-contact`
Come `app-mail-contact` (stesso `config`), con icona ed etichetta della PEC.

#### `app-phone-contact`
Genera un link `tel:` per chiamate dirette dal dialer. `number`: il numero, con l'eventuale prefisso internazionale.

#### `app-whatsapp-contact`
Genera un link `wa.me` per una chat WhatsApp con testo precompilato. `config`: `{ phone, text? }`.

#### `app-telegram-contact`
Genera un link `t.me` per una chat Telegram. `handle`: lo username, con o senza `@`.

#### `app-opening-hours`
Gli orari di `Identity.openingHours` in una tabella settimanale (lunedì → domenica, nomi dei giorni nella lingua corrente, più fasce = pausa, giorno senza fasce = chiuso, oggi in grassetto, deciso nel browser): è il componente del `FooterField.OpeningHours`. Input: `hours` (gli orari), `label` (intestazione già tradotta; vuota = nessuna), `accordion` (`true`: chiusi in un `<details>` con lo stato di oggi, come nel footer; di serie la tabella piena).

### Aggiungere un componente d'azione (o di contatto)

I componenti d'azione poggiano su una base comune, `BaseActionComponent` (`core/engine/components/base/base-action.component.ts`, Engine), che incarna il principio dei componenti autonomi: chi usa il bottone non inietta mai un servizio, passa al massimo una funzione che produce il dato. La base centralizza la parte "sporca" una volta:

- gli input `label` / `showLabel` / `fullWidth` (con l'host che diventa `display: block` quando `fullWidth`);
- la traduzione dell'etichetta (`displayLabel`), che ricade su `defaultLabelKey` senza una `label`;
- il metodo protetto `run(work)`, che gestisce il flag `loading()`, impedisce la doppia esecuzione (se è già in corso fa no-op), esegue il lavoro asincrono e, in caso di errore, mostra un toast `erroreImprevisto`.

Un tuo bottone d'azione, specifico del progetto e non generico abbastanza da stare nell'Engine, va in `components/shared/**` e dichiara due cose: la chiave i18n di default e la logica dentro `run()`. Il resto lo eredita dalla base dell'Engine.

```typescript
@Component({
    selector: 'app-archive-action',
    templateUrl: './archive-action.component.html',
})
export class ArchiveActionComponent extends BaseActionComponent {
    private readonly api = inject(ApiService);            // il servizio lo inietti TU, non il consumer

    readonly itemId = input.required<string>();

    // unico obbligo della base: la chiave i18n di default per label/aria-label
    protected readonly defaultLabelKey = 'archiviaAzione';

    protected onClick(): void {
        // run() pensa a loading, doppio click e toast d'errore: tu scrivi la logica
        void this.run(() => this.api.archive(this.itemId()));
    }
}
```

Nel template chiami `onClick()` sul bottone, leggi `displayLabel()` per il testo e `loading()` per lo spinner, come fanno `app-copy-action` o `app-pdf-action` (quest'ultimo estende la base e sovrascrive `displayLabel` per cambiare etichetta secondo `openInTab`). I componenti di contatto seguono lo stesso principio su una base diversa, `BaseContactComponent` (`core/engine/components/base/base-contact.component.ts`, Engine): sono link e non azioni, e specializzano `BaseLinkComponent` invece di gestire `run()`; ogni canale concreto dichiara `defaultLabelKey`, `glyph`, `color`, `content` (il recapito leggibile) e l'`href` derivato dal suo input.

---

### Modifiche non salvate: `LeaveGuardService.registerDirty`

Perché esiste: ogni editor con modifiche in sospeso doveva scrivere il proprio dialogo di uscita (testi, tre vie, errore di salvataggio, doppio clic). `registerDirty` prende un oggetto e fa tutto da sé; più editor sporchi nella stessa pagina producono un solo dialogo.

| Campo di `DirtyEntry` | Effetto |
| :--- | :--- |
| `dirty` | Vero se c'è qualcosa da non perdere (un `signal` va bene così com'è). |
| `save` | Se **tutte** le voci sporche lo hanno: «Salva / Non salvare / Annulla»; se manca anche su una sola: «Esci senza salvare / Resta qui». «Salva» esce solo se ogni `save` è riuscito e nessuna voce resta sporca. |
| `label` | La sezione citata nel dialogo («…in "FAQ"»; più voci: «…in più sezioni: FAQ, Orari»). |
| `message` | Il testo al posto di quello di serie, per dire cosa si perde davvero. |

`leaveGuard.confirmDiscard([voci])` serve le uscite che non sono navigazioni: la `canClose` di una modale (solo le proprie modifiche) o un cambio scheda (senza argomenti: tutte le voci registrate). Si copre anche la chiusura della scheda del browser (`beforeunload`). `register({ dirty, confirm })` con un dialogo proprio resta valido.

### Scelta fra poche voci: `app-segmented-control`

Una domanda con 2-6 risposte tutte visibili (sì/no/non indicato, una variante, una modalità): campo di form o `[(value)]`. Ogni segmento è un bottone da 44 px con `aria-pressed`; il selezionato è pieno e porta una spunta (lo stato non è solo colore). Per più di sei voci o una scelta che si apre e si chiude, `<select>` o menu.
```html
<p id="casa-l" class="form-label">C'è una casa?</p>
<app-segmented-control labelledBy="casa-l" [options]="sino" formControlName="haCasa" />          <!-- YES_NO_UNKNOWN_OPTIONS -->
<app-segmented-control variant="pill" label="Tipo di locale" [options]="tipi" [(value)]="tipo" />  <!-- cursore che scorre -->
```
Il nome del gruppo è un elemento con `id` (un `<p>`, uno `<span>`) passato a `labelledBy`, non un `<label>`: quello nomina un campo solo, e `label-has-associated-control` di ESLint lo rifiuta. `options` è `{ value, label, icon? }[]` (`label` chiave i18n o testo, e anche chiave del segmento: diverse fra loro). `YES_NO_OPTIONS` e `YES_NO_UNKNOWN_OPTIONS` (`null` = non indicato) sono pronte. `variant="pill"` si ferma con `prefers-reduced-motion`.

### Errore sotto il campo: `app-field-error`

```html
<input id="tel" class="form-control" formControlName="tel" appFieldError="tel-error" />
<app-field-error id="tel-error" [control]="form.controls.tel" [messages]="{ telefono: 'formTelefono' }" />
```
Compare con il campo toccato e non valido. Testi di serie per `required`, `email`, `minlength`, `maxlength`, `min`, `max`, `pattern` (chiavi `campoObbligatorioErrore`, `fieldError*`; `{0}` = la lunghezza o il limite); un validatore del progetto (`{ telefono: true }`) si spiega con `[messages]` (codice → chiave i18n, vince sul testo di serie); un errore `server` di tipo stringa porta già il messaggio del backend. L'`id` è quello che il campo dichiara in `appFieldError`.

### Validatori pronti: `core/engine/components/field-error/form-validators.ts`

Funzioni pure per i reactive forms, con i codici d'errore che `app-field-error` spiega da sé: niente validatore scritto a mano per un numero, un telefono o una conferma.

| Validatore | Codice d'errore | Cosa controlla |
| :--- | :--- | :--- |
| `requiredTrimmed` | `required` | Obbligatorio senza contare gli spazi (`Validators.required` lascia passare «   »). `0` e `false` sono valori. |
| `integer({ min?, max?, locale? })` | `integer`, `min`, `max` | Un intero **non negativo** letto come lo scrive la gente («40 letti», «circa 40», «1.000»; fino a 9 cifre, come `parseLooseInteger`). |
| `decimal({ min?, max?, locale?, thousands? })` | `decimal`, `min`, `max` | Un numero con decimali («6 €», «1.200,50»), anche negativo. `thousands: false` per misure e coordinate. |
| `coordinate(min, max, codice?)`, `latitude`, `longitude` | `coordinate` / `latitude` / `longitude` | «44,5 N», «3.2 W» dentro l'intervallo. |
| `emailPlausible` | `email` | `a@dominio.it` con estensione di almeno due lettere (più severo di `Validators.email`, che accetta `a@b`). |
| `phone` | `phone` | Un solo numero (`isPhone` di `utils/validation.ts`: cifre e separatori, 6-15 cifre, niente lettere). Il prefisso e la normalizzazione di un Paese restano al progetto. |
| `sameAs('altroCampo', { ignoreCase? })` | `sameAs` | Uguale a un altro campo dello stesso gruppo (conferma di email o password), messaggio sul campo di conferma. |
| `codiceFiscale({ anchePersonaGiuridica? })` | `codiceFiscale` | Codice fiscale italiano scritto bene: 16 caratteri col carattere di controllo, omocodie comprese; con l'opzione anche le 11 cifre di un ente o una società. Non dice che è di chi lo scrive. |
| `partitaIva` | `partitaIva` | Partita IVA italiana: 11 cifre con la cifra di controllo, `IT` davanti facoltativo. Non dice che esiste (quello lo sa il VIES). |
| `iban` | `iban` | IBAN con le cifre di controllo giuste (mod 97), spazi ammessi. |
| `date({ min?, max? })` | `date`, `dateMin`, `dateMax` | Una data `AAAA-MM-GG` che esiste (il valore di un `<input type="date">`), entro i limiti compresi: una data o `'today'` (il giorno di chi compila). Il messaggio scrive il limite nella lingua della pagina. |

Le stesse regole senza un form: `isCodiceFiscale`, `isPartitaIva`, `isIban`, `isIsoDate` in `core/engine/utils/validation.ts`.

**Una regola**: un campo **vuoto è valido** per tutti tranne `requiredTrimmed`. Un campo facoltativo si scrive `[integer()]`, uno obbligatorio `[requiredTrimmed, integer({ min: 1 })]`. `min`/`max` rendono la stessa forma di `Validators.min`/`max` (`{ min: { min, actual } }`): hanno già un testo.

**`sameAs` si ricalcola da sé quando cambia l'altro campo.** Un validatore gira solo quando cambia il suo campo: senza questo, una conferma uguale resterebbe «valida» dopo che la password è cambiata. `sameAs` si collega al `valueChanges` dell'altro campo una volta sola, senza emettere eventi (due `sameAs` che si guardano a vicenda non si richiamano all'infinito). Funziona dentro un `FormGroup`.
```typescript
form = this.fb.group({
    email: ['', [requiredTrimmed, emailPlausible]],
    conferma: ['', [requiredTrimmed, sameAs('email', { ignoreCase: true })]],
    posti: ['', [requiredTrimmed, integer({ min: 1, max: 10000 })]],
    lat: ['', [latitude]],
});
```

### Contenuti di terze parti con consenso: `app-embed`

Un video, un podcast, un player di un altro sito, **senza nessuna richiesta a terzi finché chi legge non lo vuole**. Si descrive con **un oggetto** (`EmbedSource`), non con una dozzina di input: un indirizzo, un provider con il suo id o un indirizzo qualunque (`frame`), più titolo, presentazione e **da quale consenso dipende**.
```html
<app-embed [source]="{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Ultimo video', consent: ['ytPlayer'] }" />
<app-embed [source]="{ provider: 'spreaker', id: 'episode/12345', title: 'Episodio 12', cover: 'copertina', consent: ['spreakerPlayer'] }" />
<app-embed [source]="{ frame: 'https://mappe.esempio.it/embed?id=42', title: 'Dove siamo', consent: ['mappaEsempio'] }" />   <!-- voce storage: 'none' con l'host in frame-src -->
@for (e of contenuti().embeds; track e.title) { <app-embed [source]="e" /> }   <!-- l'array arriva tale e quale dal backend o da un file -->
```
| Campo di `EmbedSource` | Significato |
| :--- | :--- |
| `url`, **oppure** `provider` + `id`, **oppure** `frame` | L'indirizzo (la pagina pubblica o quello dell'embed: il provider si riconosce da sé, come `detectSocialKey` per i social); il provider (chiave o oggetto) con il suo id; un indirizzo `https:` qualunque, senza provider. |
| `title` (obbligatorio) | Il nome del contenuto, già tradotto: titolo della facade e `title` dell'iframe. |
| `consent` (obbligatorio) | Le chiavi di `CONSENT_MAP` del frame (`ConsentKey[]`): ciò che scrive o legge, e almeno una voce con il suo host in `csp['frame-src']`. Vedi sotto. |
| `subtitle`, `cover`, `height`, `link` | Sottotitolo; id di un asset per la copertina; altezza in px (al massimo 1600); dove porta «Apri su…» (solo `https:`; per un `frame` di serie l'indirizzo del frame). |
| `label`, `privacyUrl` | Il nome del servizio nella facade (per un `frame`, di serie l'host); l'informativa linkata nell'avviso (per un `frame` compare solo se la passi). |

| Provider | `id` | Host dell'iframe (in `csp['frame-src']` di una voce citata) |
| :--- | :--- | :--- |
| `youtube` | `dQw4w9WgXcQ` (11 caratteri) | `https://www.youtube-nocookie.com` |
| `vimeo` | `123456` o `123456/hash` (video non in elenco) | `https://player.vimeo.com` |
| `spotify` | `episode/<22 car.>`, `show/…`, `track/…`, `album/…`, `playlist/…`, `artist/…` | `https://open.spotify.com` |
| `spreaker` | `episode/12345` o `show/678` (l'ultimo episodio) | `https://widget.spreaker.com` |
| `instagram` | `p/<codice>`, `reel/<codice>` o un nome utente (il profilo) | `https://www.instagram.com` |

- **Opzioni del player** (inizio, autoplay, colore): `withEmbedParams(provider, { start: '30' })` da `embed.ts` rende un provider uguale con quei parametri aggiunti all'indirizzo del frame, da passare come `provider` nel `source`. I parametri non toccano host né id, che restano validati.
- **`consent` si dichiara per ogni embed**, anche con un provider: l'elenco delle voci di `CONSENT_MAP` (`consent-registry.ts`) che quel frame scrive o legge, tipizzato su `ConsentKey`, quindi un refuso fa fallire il build. La categoria **non si scrive**: si ricava da ogni voce, e se una voce cambia categoria (da `Analytics` a `Profiling`) la cambia per ogni embed che la cita. Con più voci il frame parte da solo quando **tutte** le loro categorie sono accettate, altrimenti c'è la facade fino al clic su «Carica»; voci tutte `Technical` sono un **iframe diretto**, subito, senza facade né clic. Vale solo un elenco non vuoto di voci che esistono; un contenuto da un file o dal backend che ne è privo o con un elenco vuoto ricade sulla categoria tipica del provider (`EmbedProvider.category`), o su `Profiling`, **mai su `Technical`**. Con una voce che `CONSENT_MAP` non ha, il frame aspetta le categorie delle voci note **più** quella di ripiego: una voce `Technical` accanto a una chiave sbagliata non lo fa partire da solo. Per un servizio di cui i cookie non si conoscono, le voci vanno comunque censite: la policy deve elencarle.
- **L'host del frame sta in una voce citata.** Fra le voci di `consent` almeno una dichiara l'host del frame in `csp['frame-src']`, provider di serie compresi (`https://www.youtube-nocookie.com` per YouTube): è da lì che l'host entra nella CSP e il fornitore, col paese dei server e la garanzia, nella Privacy e nella Cookie Policy. Un frame che non scrive niente è una voce `storage: 'none'`. Un embed non coperto non si disegna, e in sviluppo la console dice quale voce scrivere: il build non lo può sapere, perché l'oggetto può arrivare da un template o dal backend.
- **Una voce `Technical` è una dichiarazione, non una verifica**: l'Engine non può controllarla. L'iframe è anche nell'HTML del server e il browser contatta comunque il terzo, dandogli IP e intestazioni (user agent): le linee guida 2/2023 dell'EDPB (par. 42-43, 54-55) dicono che anche questi possono ricadere nell'art. 5(3) ePrivacy, e al titolare restano base giuridica e informativa (la Privacy lo scrive come legittimo interesse). Va dichiarata da chi ha valutato il caso (un servizio dello stesso titolare, uno senza finalità di tracciamento), non per far sparire la facade.
- **Prima del consenso: la facade.** Nessun iframe e nessuna richiesta a terzi: il nome del contenuto, un avviso («caricando il player il tuo browser contatta YouTube…»), il pulsante «Carica il player», il link alla privacy e «Apri su…». Un clic su «Carica» carica il frame **di quel contenuto**, per questa visita, e porta il focus sul frame; se lo stesso componente riceve un altro contenuto, torna la facade. Dopo il caricamento «Apri su…» resta sotto il riquadro: se il frame mostra un errore (profilo privato, `X-Frame-Options`), è la via d'uscita.
- **Con la categoria accettata nel banner** il frame si carica da solo, ma **solo dopo l'idratazione**: il server non conosce il consenso e disegna sempre la facade. Revocando il consenso, un frame non cliccato torna facade; uno caricato con un clic resta (è una scelta di quel contenuto). **Togliere l'iframe non cancella i cookie che il terzo ha già scritto.**
- **Le voci devono esistere in `CONSENT_MAP`**, ed è ciò che fa comparire l'interruttore nel banner e il cookie nella policy. Nel template `CONSENT_MAP` è vuota (solo esempi commentati): `ConsentKey` è allora `never`, e un embed vuole prima la sua voce. In sviluppo la console avvisa di una voce sconosciuta, di un `consent` non valido e di un ripiego che nessuna voce copre (il frame non partirebbe mai da solo, nemmeno dopo «Accetta tutto»).
- **`youtube-nocookie.com`**: il player di YouTube senza cookie finché non si preme play.
- **La voce di un player di serie la scrive l'Engine**: `embedConsent('youtube', { descriptionKey, durationKey })` (`core/engine/legal/embed-consent.ts`, anche `vimeo`, `spotify`, `instagram`) mette categoria `Profiling`, fornitore, paese dei server, garanzia del trasferimento, conservazione presso il fornitore, informativa e l'host del frame in `csp['frame-src']`, presi dall'informativa del fornitore; il progetto aggiunge descrizione, durata del cookie e il resto che sa solo lui. Una voce scritta a mano con l'host di uno di questi player e fatti diversi ferma il build: quando un fornitore cambia informativa si aggiorna l'Engine, e ogni sito lo segue al merge. Spreaker non ha la voce di serie, perché la sua informativa non dice titolare, paese dei server né garanzie: la si scrive a mano, con `providerRetentionMonths: 'non-indicata'` e `providerUrl`.
- **Sicurezza**: con un provider l'indirizzo dell'iframe nasce **solo** da un id validato (mai da una stringa libera) e il suo host sta nella lista del provider; con un `frame` valgono gli stessi controlli senza lista, perché la porta vera è la CSP. In ogni caso: `https:`, senza credenziali né porta, al massimo 2048 caratteri, **mai della stessa origine del sito** (con `allow-scripts` e `allow-same-origin` insieme toglierebbe da sé la sandbox). Un oggetto non valido non disegna niente e in sviluppo lo dice in console. Il template non ha `frame-src`: di serie ogni frame esterno è bloccato finché l'host non è in una voce di `CONSENT_MAP`, ed è la difesa anche per un `frame` che arriva dal backend. L'iframe ha `sandbox`, `allow`, `referrerpolicy="strict-origin-when-cross-origin"` e `loading="lazy"`; il link «Apri su…» è solo `https:`.
- **Permessi del frame**: `sandbox` e `allow` sono input del componente (`[sandbox]`, `[allow]`), non campi dell'oggetto: un contenuto dal backend non li allarga. Di serie un player (provider) ha `allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox` e `allow` per autoplay, schermo intero e simili; un `frame` senza provider ha solo `allow-scripts allow-same-origin` e `allow=""`. Un provider di codice li dichiara nei suoi campi `sandbox` e `allow`. `allow` non supera la Permissions-Policy della pagina: il template manda `geolocation=()`, quindi una mappa con la posizione vuole anche `permissionsPolicy.geolocation` in `frontend/security-headers.override.json`.
- **L'altezza dal frame**: un provider con `sizeMessage: { origin, read(data) }`, o l'input `[sizeMessage]` per un `frame`, dichiara come il contenuto comunica la sua altezza con un `postMessage`. Il componente ascolta solo dall'origine esatta e solo dal proprio iframe, applica un numero finito limitato fra `[minHeight]` e `[maxHeight]` (120 e 1600), ignora variazioni sotto i 2 px, applica un valore per disegno e si ferma dopo 30 modifiche in 10 secondi (un frame che reagisce all'altezza ricevuta crescerebbe fino al tetto). Con un `sandbox` senza `allow-same-origin` l'origine dei messaggi è `"null"` e non funziona. `height` e `ratio` restano l'altezza iniziale, valida anche se il messaggio non arriva mai.
- **Il provider nel banner e nelle policy**: le voci di `CONSENT_MAP` (`consent-registry.ts`) citate in `consent`, con `provider`, `providerUrl`, `providerCountry` e la garanzia, fanno comparire YouTube/Spreaker… nel banner, nella Cookie Policy (le voci che scrivono qualcosa) e fra i servizi di terze parti della Privacy: la voce dichiara, non imposta niente.
- **Un provider tuo** (e ogni regola di validazione dell'embed) vive in `embed.ts`, puro e senza Angular: lo importi da lì, non dal componente. Si scrive con `defineEmbedProvider({ key, label, glyph, category, privacyUrl, hosts, idPattern, embedUrl, openUrl, parseUrl, size })` (rifiuta subito un host con schema o percorso, un `idPattern` con flag `g`, un `sizeMessage.origin` che non è un'origine https esatta; `sandbox`, `allow` e `sizeMessage` sono facoltativi) e si passa come oggetto (`provider: mio`) o, se nei contenuti lo nomina una chiave, con `[providers]="{ ...EMBED_PROVIDERS, mio }"`.
- Le funzioni pure `resolveEmbed` e `detectEmbed` (`core/engine/components/embed/embed.ts`) servono anche fuori dal componente (un elenco di contenuti da validare lato client).

### Riepilogo degli errori: `app-error-summary`, `showFormErrors`, `focusFirstInvalid`

Il messaggio sotto ogni campo (`app-field-error`) dice cosa non va in quel campo; il riepilogo in cima dice **subito quanti e quali** campi non vanno, anche quando il primo è fuori vista (WCAG 3.3.1 chiede che l'errore sia identificato e descritto in testo: il riepilogo si somma al messaggio sul campo, non lo sostituisce). Lo schema è quello dei design system pubblici: titolo, una voce per campo, ogni voce porta il focus sul campo.

```html
<app-error-summary [items]="errori()" [general]="generali()" />
```
```typescript
protected async invia(): Promise<void> {
    // tocca ogni campo, aspetta il disegno, raccoglie i campi da correggere; form valido → []
    this.errori.set(await showFormErrors(this.form, this.host.nativeElement));
    if (this.form.valid) await this.salva();
}
```
- **Letto dal DOM, non dal form**: `collectFieldErrors(root)` raccoglie i campi `aria-invalid="true"` (lo mette `appFieldError` quando il campo è toccato e non valido) o `.is-invalid`. Per ognuno `{ id, label, message }`: il nome da `aria-labelledby`, `label[for]`, la `label` che lo contiene o `aria-label` (asterischi e due punti tolti); il messaggio dal testo sotto il campo, quindi **uguale per costruzione**. Funziona anche con campi in componenti figli, modali e stepper, che un `FormGroup` non sa nominare. La convenzione è una sola: i campi usano `appFieldError` e un nome (etichetta). Un campo senza id ne riceve uno; disabilitati e nascosti sono fuori; di un gruppo di radio entra il primo.
- **Il focus va al riepilogo** a ogni nuovo elenco (anche con gli stessi errori: ogni invio passa un array nuovo), non al primo campo: chi usa un lettore di schermo lo sente (`role="alert"`) e sceglie da dove partire; un clic su una voce porta il focus (e la vista) sul campo. Le voci sono bottoni, non `<a href="#id">`: con `<base href>` un'àncora porterebbe via dalla pagina.
- **Il titolo della pagina** si fa precedere da «Errore: » (`errorSummaryTitlePrefix`) finché il riepilogo è visibile, e lo perde quando sparisce o il componente è distrutto.
- `general` sono i messaggi che non appartengono a un campo (un errore del server, una regola fra campi), voci senza link. `heading` cambia il titolo (chiave `errorSummaryTitolo`).
- **Form a passi (stepper)**: il riepilogo è del passo, non del form. `showFormErrors(form, root)` tocca tutto ciò che sta in `form` e raccoglie tutto ciò che sta in `root`: con il form intero e l'host della pagina, al primo «Avanti» escono gli errori di ogni passo, anche di quelli non ancora visti. A ogni «Avanti» si passano il `FormGroup` e l'elemento di quel passo (`showFormErrors(form.controls.passo2, passo2El)`), con un `<app-error-summary>` in cima al passo; all'invio finale, se un passo già fatto non è più valido, si torna a quel passo e si mostra il suo.
- **`maxItems`** (default `5`): oltre quel numero di campi l'elenco non si mostra: il riquadro resta, compatto, con il titolo e una riga che conta i campi e porta al primo («Campi da correggere: 8. Vai al primo», chiave `errorSummaryCampiNonElencati`). Un riepilogo serve per pochi errori sparsi; con tanti (un «Avanti» premuto su un passo vuoto, un invio a form bianco) su un telefono l'elenco copre il form. `[maxItems]="8"` sposta la soglia, `[maxItems]="null"` elenca sempre (un form lungo a pagina unica dove l'elenco è la mappa di cosa manca). Annuncio, focus e prefisso «Errore: » restano uguali con o senza elenco; un messaggio `general` si mostra sempre.
- `focusFirstInvalid(root)` per chi non usa il componente (un editor in una modale): il focus sul primo campo da correggere. Il riepilogo è una tecnica consigliata, non un obbligo: WCAG 3.3.1 chiede che l'errore sia identificato e descritto a parole, e lo fa già il messaggio sotto il campo (`app-field-error`, collegato con `aria-describedby`).

### Testo senza maiuscole né accenti: `core/engine/utils/text-fold.ts`

`foldText('Forlì')` → `forli`, `containsFolded(testo, ricerca)`, `slugify('Pozzolo di Bore (Città)!')` → `pozzolo-di-bore-citta` (`maxLength` 60, `fallback` se non resta niente). Una sola regola per filtri e ricerche; la gemella C# è `TextFold.Fold`/`Slugify` (`using Backend.Engine`), stesso risultato.

## 🏗️ Script di Build: `generate-statics.ts`

Lo script sincronizza i file statici e inietta nel frontend (via `src/environments/environment.ts`) l'identità minima del progetto: `project.name`/`project.version`, i codici lingua (`Localization`), `site.description`, `Features` e il prefisso delle API (`Api.Prefix`) da `global-settings.json`. I codici lingua sono il seed di build (shell, fallback `pickLocaleText`, routing per lingua); la cultura runtime (nomi nativi, giorni, formattazione) la deriva il frontend via `Intl`. Struttura e comportamento (pagine, `shell`, design system, `isWebApp`, `slot`, `legal`) restano in `site.ts`; il menu vive in `nav.ts`. Va eseguito a ogni modifica di `global-settings.json`, di `site.ts`, del design system o dei testi legali: è il pre-hook di `start`, `start:docker`, `dev`, `build` e `watch`; in Docker la config arriva con l'ARG `BR1_PROJECT_JSON`.

Il build si ferma su:
- `Features` scritto male (chiave sconosciuta, maiuscole diverse, valore non booleano) o presente in `global-settings.local.json`;
- `Api.Prefix` non valido (più segmenti, maiuscole, barra finale), presente in `global-settings.local.json`, o uguale a una lingua, al primo segmento di una pagina della lingua di default o a un percorso del server Node (`assets`, `health`, `internal`, `icons`, `cdn-cgi`, `error`);
- login acceso senza `slot.login` in `site.ts`;
- un design system non valido (`validateDesignSystemPreset`, `colori.brand` compreso) o una palette degenere;
- `Localization` non valida (tag non validi o in collisione, `DefaultLanguage` fuori da `SupportedLanguages`), o `project`/`Localization`/`site` presenti nel `.local`;
- `BR1_PROJECT_JSON` non valido, o un tag atteso mancante in `index.html`;
- testi legali non conformi (vedi «Pagine legali (`legal`)»);
- una voce di `CONSENT_MAP` non valida (direttiva o host non ammessi, `csp` senza `provider` o `providerCountry`, paese fuori dallo SEE senza `transferSafeguard`, `storage: 'none'` senza host), un host di terzi in `frontend/security-headers.override.json`, o una copia dell'override rimasta nella radice del repository (vedi «Estendere la CSP»).

```bash
npm run generate:statics
```

### File Aggiornati

| File | Contenuto sincronizzato |
| :--- | :--- |
| `src/index.html` | `<html lang>` (+ `dir`), `<title>`, i meta OpenGraph/Twitter, `<link rel="icon">`, `<link rel="apple-touch-icon">` |
| `public/manifest.webmanifest` | `name`, `short_name`, `id`, `description`, `lang`, `dir`, `theme_color`, `background_color`, `icons` (`any`/`maskable`), `version`, con `isWebApp:true` |
| `public/robots.txt` | `Allow: /` + URL sitemap. Le pagine protette **non** sono elencate (un robots.txt è pubblico e ne rivelerebbe i path): la loro non-indicizzazione la gestisce il server SSR con `X-Robots-Tag: noindex` |
| `public/theme-init.js` | Script anti-flash del tema (vedi «Anti-flash e build»): sincrono nel `<head>`, imposta `data-bs-theme` prima che si carichino gli stili |
| `src/styles/engine/generated/_theme.scss` | Il design system attivo come dati Sass: colori per tono, colori di palette, movimento, elevazione, alone, font. Lo compilano `styles/engine/bootstrap.scss` e `base.scss` |
| `src/environments/environment.ts` | `appName`, `version`, `defaultLang`, `availableLanguages`, `config` (la descrizione del sito), `features`, `apiPrefix`, `configFingerprint`, `legalFiles`: **file generato, non modificarlo a mano** |

> `sitemap.xml`, `llms.txt` e `security.txt` non sono file di questo script: sono endpoint runtime (`GET /sitemap.xml`, vedi «sitemap.xml: endpoint runtime, non file statico»; `GET /llms.txt`, una voce per pagina nella forma `- [titolo](url): descrizione`, col titolo e la descrizione tradotti nella lingua della voce; `GET /.well-known/security.txt`, con `Expires` a 180 giorni da ogni richiesta, `Canonical` soltanto con un URL del sito in https, e 404 se l'identità non ha un contatto).

> `configFingerprint`: guardia contro un `environment.ts` non rigenerato. Un hash (12 caratteri) delle sezioni identity-critiche di `global-settings.json` (`project`/`Localization`/`site`/`Features`/`Api`). Il Node SSR lo ricalcola al boot dal config letto a runtime e lo confronta con quello del bundle: se non coincidono stampa un warning (capita lanciando `ng serve` senza i pre-hook, o cambiando `global-settings.json` senza rilanciare `npm run generate:statics`). Non blocca l'avvio: è un segnale di dev. `Features` e `Api.Prefix` fanno eccezione: se il file montato differisce da quanto compilato, `server.mjs` avviato come processo principale esce con codice 1 (in `ng serve` il controllo non gira).

> Versionati vs output di build: due output generati sono versionati come seed, `src/index.html` e `src/environments/environment.ts`, perché servono al type-check e alla build prima della prima rigenerazione (`index.html` è il documento di build, `environment.ts` è importato dal TS): lo script li tiene aggiornati e la diff si committa insieme a `global-settings.json`. Ciò che finisce in `public/` (`manifest.webmanifest`, `robots.txt`, `theme-init.js`, `icons/`, la copia degli asset) è output di build, gitignored (`public/` è ignorata per intero), rigenerato dal pre-hook, mai committato. Lo stesso vale per `src/styles/engine/generated/`.

### sitemap.xml: endpoint runtime, non file statico

`sitemap.xml` non è un file generato al build: è un endpoint (`GET /sitemap.xml`, `server/routes/dynamic-sitemap.ts`), montato in `server.ts` prima dello static handler. Usa gli stessi calcoli di `generate-statics` (via `services/sitemap-xml.ts`, condiviso) più l'espansione delle pagine con `dynamicParams` (campo opzionale di `LeafPageInput`, in `siteBuilder.ts`: una funzione che recupera dal backend l'albero `SlugNode[]` degli slug accettati per una rotta con `:segmenti`), non enumerabili a build time perché il catalogo arriva da un'API. Cache in-process con TTL (default 7 giorni, env var `SITEMAP_CACHE_TTL_MS` in millisecondi): l'aggiornamento primario è la notifica on-demand dal backend (`POST /internal/revalidate-sitemap`, `SitemapNotifier`, vedi backend/README.md) dopo una scrittura su un catalogo `dynamicParams`, e il TTL è il fallback per una notifica persa. Il consumer è quasi sempre un crawler e non serve ricalcolare a ogni accesso; gli accessi concorrenti durante un ricalcolo condividono la stessa promise, e se il ricalcolo fallisce con una cache scaduta disponibile si serve quella invece di un errore. `robots.txt` punta allo stesso URL (`Sitemap: <base>/sitemap.xml`).

**Siti grandi: sitemap-index.** Il protocollo ammette al massimo 50.000 URL o 50 MB (non compressi) per file. Oltre, `/sitemap.xml` diventa da sé un `<sitemapindex>` e le pagine escono da `/sitemap-1.xml`, `/sitemap-2.xml`… (`buildSitemapSet`, in `services/sitemap-xml.ts`); entro i limiti è la solita `<urlset>` unica, byte per byte uguale a prima: un sito piccolo non nota niente, e `robots.txt` continua a puntare a `/sitemap.xml`. Le varianti-lingua di una stessa pagina stanno sempre nello stesso file (ogni `<url>` elenca tutte le sue varianti hreflang: separarle farebbe puntare un file a URL di un altro). `<lastmod>` di una voce dell'indice è la data più recente fra le sue pagine, omesso se nessuna ne ha una. `SITEMAP_MAX_URLS` (variabile d'ambiente del Node SSR, tra 1 e 50.000) abbassa il tetto per file: file più piccoli da generare e da leggere. Con 25.000 pagine in due lingue si passa già dai 50.000 URL.

**Un catalogo grosso nella `dynamicParams`.** `ctx.fetchBackendPages<T>(path, { pageSize?, maxPages? })` accanto a `ctx.fetchBackendJson`: chiama `path?page=N&pageSize=M` finché la pagina non è più corta di `pageSize` e rende tutti gli elementi in fila (di serie 5.000 per pagina; la risposta è un array o `{ items: [] }`). Decine di migliaia di slug in una sola risposta possono superare il timeout del proxy; a pagine ogni richiesta resta piccola. Un backend che ignora `page` (ripete la stessa pagina) si ferma a `maxPages` (1000) con un errore chiaro, non gira all'infinito.
```typescript
dynamicParams: async (ctx) => {
    const strutture = await ctx.fetchBackendPages<{ slug: string; lastModified?: string }>('strutture/sitemap', { pageSize: 5000 });
    return strutture.map(s => ({ slug: s.slug, lastModified: s.lastModified }));
},
```

**Un contenuto che non esiste in tutte le lingue.** Di serie ogni voce di `dynamicParams` entra in sitemap in tutte le lingue del sito. Una voce con `languages` (`{ slug, languages: ['it'] }`) entra solo con quelle, e i suoi `<xhtml:link>` nominano solo quelle (nessuno, se la lingua è una; `x-default` è la lingua di default o, se manca, la prima). Lo stesso elenco va in `info.languages` del `contentLoader`, che regola gli `hreflang` nell'`<head>` della pagina: i due posti dicono la stessa cosa a chi li riempie dallo stesso dato. L'indirizzo della lingua che manca resta una rotta valida: a rispondere 404 è il `contentLoader` (il backend non trova il contenuto in quella lingua).

### Icone del sito automatiche (`generate-icons.ts`)

Un secondo script, `generate-icons.ts`, deriva **quattro** file da un asset, `favIcon` dichiarato in `mapping.json` (ridimensiona con `sharp`, dipendenza di produzione: un suo errore ferma il build, senza ripiegare su copie del favicon):

| File | Uso | Trattamento |
| :--- | :--- | :--- |
| `public/icons/icon-192x192.png` | `<link rel="icon">`, manifest (`purpose: any`) | resize semplice, trasparenza originale preservata |
| `public/icons/icon-512x512.png` | `og:image`/`twitter:image` di fallback, badge anteprime social, manifest (`purpose: any`) | sfondo brand pieno, artwork a bordo pieno (mai trasparente) |
| `public/icons/icon-512x512-maskable.png` | manifest (`purpose: maskable`) | sfondo brand pieno, artwork ridotta all'80% del canvas (safe-zone), altrimenti il masking adattivo di Android taglierebbe i bordi |
| `public/icons/apple-touch-icon-180x180.png` | `<link rel="apple-touch-icon">` | stesso trattamento della maskable (iOS non gestisce la trasparenza) |

Le prime due icone e l'Apple Touch Icon si generano in ogni caso, anche con `isWebApp:false`: favicon e "Aggiungi a Home" su iOS non dipendono dall'installabilità PWA. `icon-512x512-maskable.png` serve al manifest (generata comunque, consumata con `isWebApp:true`).

`any` e `maskable` sono due file distinti apposta, mai un'unica icona con `"purpose": "any maskable"`: un'icona pensata per il masking ha già il proprio padding di sicurezza, e usata anche come `any` apparirebbe rimpicciolita fuori da un contesto di masking adattivo (Chrome DevTools e web.dev sconsigliano la combinazione).

Lo script gira negli stessi pre-hook di `generate-statics` e non va lanciato a mano. Se la chiave `favIcon` manca da `mapping.json`, o il file che dichiara non esiste su disco, il build si ferma con un errore esplicito invece di lasciare le icone assenti in silenzio (404 su favicon/manifest/anteprime social a runtime).

### Variabili d'Ambiente

| Variabile | Descrizione | Fallback |
| :--- | :--- | :--- |
| `GLOBAL_SETTINGS_PATH` | Percorso di `global-settings.json` | Radice del repository, poi `frontend/` |
| `FRONTEND_BASE_URL` | URL canonico del sito (es. `https://tuodominio.it`), per gli URL assoluti scritti in `index.html` (`og:url`, `og:image` di base) e il `Sitemap:` di `robots.txt` | `https://example.com`, senza avviso |

Lingua di default e lingue supportate non sono variabili d'ambiente: lo script le ricava dalla sezione `Localization` del progetto (codici a 2 lettere). Su host/CI legge `global-settings.json`; nelle immagini Docker (dove il file non è nel build context) legge gli stessi dati da `BR1_PROJECT_JSON`, il JSON di progetto che `scripts/deploy.sh` (build locale) o la CI di release passa come build-arg. È il seed di build; nomi nativi e primitivi di cultura li deriva il frontend via `Intl` (`LocalizationService`).

### Esclusioni Automatiche da Sitemap e Indicizzazione

| Condizione sulla pagina | Effetto |
| :--- | :--- |
| `enabled: false` | Esclusa dalla sitemap |
| `externalUrl` presente | Esclusa dalla sitemap |
| `requiresAuth: true` | Esclusa dalla sitemap **e** marcata `noindex` dal server SSR (`X-Robots-Tag: noindex, nofollow`), senza comparire in robots.txt. Forza anche il client-render |
| `otherSEO: { noindex: true }` | Esclusa dalla sitemap **e** marcata `noindex` dal server SSR (`X-Robots-Tag: noindex, nofollow`). A differenza di `requiresAuth` la pagina resta **pubblica e SSR**, non indicizzabile (es. landing duplicate, thank-you) |

Le pagine legali (`legal/legal-pages.ts`, `extra` comprese), la Mappa del sito e la pagina di login hanno `otherSEO: { noindex: true }` di default: pagine di servizio, niente crawl budget speso su contenuti che non portano traffico. Per indicizzarle, la pagina si dichiara a mano con `otherSEO.noindex: false` (override standard).

> Deploy non indicizzabile (staging): per un'anteprima/staging dietro lo stesso reverse proxy della produzione, imposta l'env var `SEO_NOINDEX=true` sul container Node SSR: il server emette `X-Robots-Tag: noindex, nofollow` su ogni risposta e serve un `robots.txt` dinamico `Disallow: /`. Default off: in produzione il sito resta indicizzabile. Vedi [DOCKER_README.md](../DOCKER_README.md).

### `sitemap.xml`: `loc` e `xhtml:link`, `<lastmod>` dove è verificabile

La sitemap emette `<loc>` e i blocchi `xhtml:link` (hreflang). Niente `priority`/`changefreq`: Google li ignora, e restano peso morto nel file.

Niente `<lastmod>` generico per le pagine STATICHE: una data identica su ogni URL del sito (aggiornata a mano) non è un segnale che Google verifica, e comunicarla rischia di far scartare il tag come inattendibile. `<lastmod>` compare dove è per entità e verificabile: le pagine generate da `dynamicParams`, se il backend espone una data di modifica sul nodo FOGLIA del ramo (`SlugNode.lastModified`, YYYY-MM-DD; un nodo intermedio, es. una categoria in una rotta multi-segmento, non produce una entry propria). Se il nodo non la porta, `<lastmod>` viene OMESSO per quella URL invece di ricadere su una data generica. Il valore si normalizza: una data sola `YYYY-MM-DD` valida resta così, una data-ora valida diventa ISO 8601 in UTC; un valore che non è una data (o una data inesistente come `2026-02-31`) si omette, con un avviso nel log per tutta la sitemap.

### `og:updated_time`

Vale `project.lastModified` di `global-settings.json` (formato italiano `GG/MM/AAAA`, convertito in `YYYY-MM-DD`), da aggiornare a mano quando i contenuti cambiano. Fallback alla data corrente se il campo è assente, o non valido (in questo caso con un avviso al build). Una pagina legale usa la data calcolata dal server dal suo testo (la Dichiarazione di accessibilità il suo `updated`), una pagina col `contentLoader` quella di `info.updatedOn` (vedi «Data di ultimo aggiornamento della pagina»). Riguarda il tag Open Graph, non il `<lastmod>` della sitemap (vedi sopra).

### `og:locale`

`og:locale` in `index.html` usa il formato regionale OpenGraph `lingua_REGIONE` (es. `it` → `it_IT`), derivato dalla `DEFAULT_LANG` via `Intl.Locale().maximize()`, coerente con il formato emesso a runtime da `PageMetaService`. Lo stesso file imposta anche `<html dir="ltr|rtl">` dalla `DEFAULT_LANG` (la stessa lista statica di codici RTL di `TranslateService`).

---

## 📦 Bundling frontend: budget, code-splitting e i confini del builder

Il builder è `@angular/build:application` (`angular.json → architect.build.builder`): impacchetta con esbuild dietro un'interfaccia dichiarativa, senza un `esbuild.config.*`/`webpack.config.*` da estendere. È un confine di design, non una lacuna: le leve di un progetto figlio stanno in `angular.json`, negli stessi punti di contatto elencati nella tabella «Condivisi con punti di contatto» di [AGENTS.md](../AGENTS.md#template-vivo-nascita-e-aggiornamento-dei-progetti-figli).

| Leva | Dove | Effetto |
| :--- | :--- | :--- |
| `budgets` (`configurations.production`) | `angular.json` | Soglia sul peso del bundle iniziale (`1200kB` warning, `1250kB` errore, uguali in tutti i figli, vedi sotto il perché di questi numeri) e per stile di componente (`8kB`/`10kB`). **`maximumError` è il gate anti-regressione**: fa fallire `ng build` (e la CI); `maximumWarning` stampa un avviso e il build riesce |
| `allowedCommonJsDependencies` | `angular.json` | Whitelist delle dipendenze CommonJS (niente tree-shaking; fuori elenco, un avviso a ogni build). Qui va una libreria di terze parti che non spedisce ESM (`qrcode` c'è già per il template) |
| `styles` / `scripts` | `angular.json` | CSS/JS globali caricati prima del bundle applicativo: Bootstrap compilato dall'Engine (`styles/engine/bootstrap.scss`), FontAwesome e SweetAlert2 da `node_modules` |
| `assets` | `angular.json` | Glob di file copiati così come sono, fuori dal bundle JS |

Budget iniziale (`1200kB`): il bundle iniziale del template (senza una riga di contenuto del progetto figlio) pesa ~1070kB raw / ~275kB trasferiti (gzip), fra `main` e `styles`; la cifra che conta per chi visita il sito è quella trasferita, mentre il budget di Angular CLI misura il peso raw. La scomposizione, dal più pesante:

| Voce | Peso raw sorgente | Nota |
| :--- | ---: | :--- |
| Bootstrap (CSS completo) | ~230kB | Compilato da sorgente coi colori del design system (`styles/engine/bootstrap.scss`), tutti i moduli |
| Angular (core/common/router/forms/platform-browser) | ~90kB gzip | Costo fisso di qualunque app Angular con questi moduli, non ottimizzabile qui |
| Font Awesome (solid + brands, classi icona) | ~72kB | I glifi sono in file `.woff2` (caricati a parte, fuori dal bundle): questo è il CSS che mappa ogni classe `.fa-*` al proprio carattere |
| SweetAlert2 (tema CSS) | ~5kB | Il JS della libreria è dietro `import()` dinamico (`notification.service.ts`), in un chunk lazy |
| Stili propri dell'Engine + CDK overlay | ~5kB | Trascurabile |

Il limite non cresce con le pagine del progetto figlio: sono lazy-loaded una per una (`component: () => import(...)`, vedi sotto) e non contano nel bundle iniziale (misurato costruendo sia un progetto vuoto sia il template con qualche pagina in più: il numero cambia di pochi kB). È il costo fisso di includere Bootstrap e Font Awesome per intero anziché un sottoinsieme: il template non taglia componenti Bootstrap o icone che un progetto figlio userebbe senza che l'Engine lo sappia (un sito che non usa `.carousel` lo userà magari domani). Il budget alto è la conseguenza di quella scelta: se un progetto figlio arriva a `1200kB` col proprio codice (non con il template e basta) è il segnale reale, e a quel punto si sposta quel contenuto dietro un `import()` dinamico o si alza la soglia nell'Engine, per tutti i figli (vedi ENGINE.md). Se un `ng build` pulito del template appena clonato è già vicino alla soglia, il problema è a monte, qui, non nel figlio.

Code-splitting: automatico, segui il pattern esistente. Ogni pagina, nel suo file di area, si dichiara con `component: () => import('./.../x.component').then(m => m.XComponent)`: il router genera un chunk lazy per pagina senza altra configurazione. Per un SDK di terze parti pesante (mappe, player video, chat) lo stesso principio va applicato a mano: `import()` dinamico dentro il componente/servizio che lo usa, non un import statico in cima al file, così il codice entra nel bundle quando serve (e, se l'SDK scrive cookie/Web Storage, dietro il gate del consenso: vedi «Aggiungere voci in `CONSENT_MAP`», [AGENTS.md](../AGENTS.md#persistere-dati-lato-client-cookie-web-storage-consenso)).

Cosa resta fuori per scelta: chunking manuale, plugin esbuild custom o un builder alternativo (webpack, Vite) non sono seam supportati: vorrebbero sostituire `architect.build.builder`, che è scaffold del template (vince il template al merge). Un progetto che arriva a un limite che budget, code-splitting e CommonJS-allowlist non risolvono lo porta a monte (Engine), senza aggirarlo nel figlio.

---

## ⚙️ Server SSR: Sicurezza e Performance

### Health Check JSON

L'endpoint `/health` restituisce JSON strutturato:

```json
{
  "status": "ok",
  "mode": "ssr",
  "auditPaths": ["/", "/policy/privacy", "/policy/cookie"],
  "consentBanner": true,
  "imageCache": { "hits": 120, "misses": 14, "hitRate": 0.8955 }
}
```

`auditPaths` è la lista delle pagine pubbliche SSR statiche per gli audit live (il nome copre Pa11y e Lighthouse, non soltanto l'accessibilità). È separata dalla sitemap di proposito: include le pagine `noindex`, comprese le policy legali, perché restano superficie utente da verificare; contiene la lingua di default (`Localization.DefaultLanguage`) e basta, perché le varianti di lingua di una pagina condividono template e markup (cambia il testo tradotto) e un audit strutturale o di performance darebbe lo stesso esito in ogni lingua. Pagine protette e client-only restano escluse.

Una pagina che senza un query param non ha contenuto, e risponde 404 come deve (un checkout che legge l'ordine da `?dati=…`), dichiara con `liveAudit` come aprirla: `{ query: { dati: '…' } }` la fa controllare con quei valori d'esempio, `false` la toglie dagli audit. Senza, l'audit apre il percorso nudo, prende il 404 e fallisce.

Le pagine `dynamicParams` (rotte parametriche enumerate a runtime dal backend, es. `social-feed/:slug`) NON sono in `auditPaths`: arrivano da un endpoint dedicato, `GET /internal/dynamic-audit-paths`, che le raggruppa per `pageType` (una entry `{ "pageType": ["/path1", "/path2", ...] }` per gruppo, lingua di default). `live-test.sh` (`scripts/test/`) campiona OGNI gruppo per conto suo, non un unico campione su tutte le pagine dinamiche mescolate: un `pageType` con mille entità (es. un blog) non "ruba" campione a uno con cinque (es. la demo `social-feed`), perché sono componenti indipendenti con un proprio profilo di accessibilità e performance. Pa11y campiona fino a 100 istanze per gruppo (`A11Y_DYNAMIC_MAX`), Lighthouse fino a 5 (`LIGHTHOUSE_DYNAMIC_MAX`, seriale e costoso per pagina; le istanze di uno stesso `pageType` condividono template); oltre il tetto ciascun gruppo seleziona un campione distribuito e deterministico sul proprio elenco.

`consentBanner` dice se il sito mostra il banner dei cookie (c'è almeno una voce attiva, dell'Engine o di `CONSENT_MAP`, in una categoria a consenso): dipende solo dalla configurazione compilata, e `a11y-check.sh` lo usa per sapere se il giro a banner aperto è atteso. Un banner atteso che non compare, o uno che compare senza essere atteso, fa fallire il controllo.

`imageCache` sono i contatori hit/miss della cache su disco delle miniature (`/cdn-cgi/asset`, `/cdn-cgi/preview`, vedi «Cache Immagini su Disco»): `hits` sono gli accessi serviti dalla cache, `misses` quelli che hanno lanciato un job sharp (decode/resize), `hitRate` il rapporto (`null` prima del primo accesso). In memoria e per processo, azzerati a ogni riavvio: bastano a valutare se `IMAGE_CACHE_MAX_MB` è dimensionato bene per il traffico reale, senza un sistema di metriche esterno.

### Status Code SEO-Aware

Il server imposta lo status code HTTP reale in base al path, confrontandolo con le pagine note di `site.ts`. Senza questo controllo Angular SSR risponderebbe `200` anche alle rotte che rendono la pagina 404 del sito (un soft 404: i crawler vedono una pagina di errore servita con esito positivo e continuano a indicizzarla).

| Path | Status HTTP restituito |
| :--- | :--- |
| Path corrispondente a una pagina dichiarata | Status originale di Angular (di norma `200`) |
| Path non corrispondente a nessuna pagina | `404 Not Found` |
| `/error/{codice}` (es. `/error/403`) | Il codice indicato (`403`) |
| `/error` | `500` |
| `/error/offline` | `503` (la pagina «sei offline» chiesta al server: la rotta esiste, ma adesso non risponde) |

Il body resta quello reso da Angular (la pagina di errore del sito); cambia lo status code della risposta, e i motori di ricerca de-indicizzano gli URL inesistenti.

### Host Allowlist (HTTP 421)

Gli host non autorizzati ricevono `HTTP 421 Misdirected Request` prima di raggiungere il proxy API o l'SSR. Il controllo usa `request.hostname` dopo `app.set('trust proxy', ...)`.

```bash
NG_ALLOWED_HOSTS=tuodominio.it,www.tuodominio.it
```

Senza `NG_ALLOWED_HOSTS` vale `frontend.hostname`; senza nemmeno quello, `localhost`, `127.0.0.1`, `[::1]`, per lo sviluppo locale senza configurazione aggiuntiva. L'host di `FRONTEND_BASE_URL` entra sempre nella lista. `/health` e `/internal/revalidate-sitemap` sono esenti (probe e notifica dal backend). Un host rifiutato finisce nel log una volta sola, col suggerimento di impostare `frontend.hostname`.

### Redirect 301: host canonico e slash finale

Su `GET`/`HEAD` (non `/health`) il server risponde `301` verso l'URL canonico quando l'host ammesso non è quello di `FRONTEND_BASE_URL` (es. `www.` durante una migrazione DNS) o il path finisce con `/` (`/chi-siamo/` → `/chi-siamo`), query string compresa. Così la variante non viene proprio servita, invece di affidarsi al solo `<link rel="canonical">`.

> Nota: `@angular/ssr` non riconosce `*` come wildcard globale (lo tratta come match letterale, con `400 Bad Request` per qualsiasi host reale). Per più host, elencali separati da virgola in `NG_ALLOWED_HOSTS` (env var che ha la precedenza), oppure valorizza `frontend.hostname` in `global-settings.local.json`.

### CSP Nonce Per-Request (Produzione)

In produzione (`node server.mjs`), ogni risposta SSR ha un nonce casuale a 16 byte (base64url):
- sostituisce `{NONCE_PLACEHOLDER}` nell'header `Content-Security-Policy`, in `script-src` e in `style-src-elem` (lo stesso nonce per le due direttive);
- il nonce arriva solo a ciò che l'app crea in SSR: gli `<style>` di style encapsulation di Angular (via `CSP_NONCE`, `app.config.server.ts`) e gli script che l'Engine scrive (JSON-LD). Un `<script>` inline scritto a mano in `src/index.html` non lo riceve, e in produzione la CSP lo blocca: uno script del progetto va in un file `.js` dello stesso sito, caricato con `src` (come `theme-init.js`);
- `style-src-attr` resta su `'unsafe-inline'`: copre i binding `[style.x]`/`[ngStyle]` (navbar, icone), valori per istanza, e i browser non supportano nonce sugli attributi `style`;
- in development `script-src` e `style-src-elem` ricevono `'unsafe-inline'` al posto del nonce (lo vuole l'HMR).

### Estendere la CSP (domini esterni: mappe, analytics, CDN)

La Content-Security-Policy base vive in [`security-headers.json`](../security-headers.json) alla radice, sorgente condivisa letta dal backend .NET e dal Node SSR (il layer che la invia al browser, `security-headers.ts`). Il default è restrittivo: `default-src 'self'`, nessun dominio esterno.

`security-headers.json` è un file del **template**: identico per ogni progetto, aggiornato dal merge dell'upstream. **Non va modificato a mano**: il Node SSR ne verifica lo sha256 all'avvio (`EXPECTED_TEMPLATE_SHA256` in `security-headers.ts`) e non parte se il contenuto su disco non combacia, così una modifica locale non diverge in silenzio dai futuri aggiornamenti del template.

Un servizio di terze parti (tile di una mappa, analytics, font da CDN, un player embed) resta bloccato dal browser finché il suo host non è autorizzato nella direttiva giusta. **Gli host di terzi si dichiarano in un posto solo: la voce del servizio in `CONSENT_MAP`** (`src/app/core/services/consent-registry.ts`, campo `csp`, con fornitore, paese dei server e garanzia: «Aggiungere voci in `CONSENT_MAP`»), così lo stesso host è nella CSP, nel banner e nella Privacy. Il resto, che non nomina un sito, sta in [`frontend/security-headers.override.json`](security-headers.override.json), file del **progetto figlio**, committabile (non un segreto), che il template non tocca mai: in `csp` parole chiave fra apici (`'wasm-unsafe-eval'`) e schemi locali (`data:`, `blob:`), in `permissionsPolicy` le feature (sotto). I valori vengono **aggiunti** a quelli del template, mai in sostituzione:

| Cosa integri | Direttiva in `csp` della voce |
| :--- | :--- |
| fetch/XHR (API esterne, tile mappa vettoriali) | `connect-src` |
| `<script>` da CDN | `script-src` (o `script-src-elem`) |
| Immagini da host esterni (tile raster) | `img-src` |
| Font da CDN (es. Google Fonts) | `font-src` (+ `style-src` o `style-src-elem` per il `<link>` del CSS del font: un host dichiarato in `style-src` entra anche in `style-src-elem`, la direttiva che il template dichiara e che il browser guarda per `<link>` e `<style>`) |
| `<iframe>` embed (YouTube, Vimeo, Spotify, Spreaker, ...) | `frame-src` (vedi sotto: **obbligatorio** per `app-embed`) |
| Audio/video diretti | `media-src` |

**La composizione la fa il build, non il server né il deploy.** `npm run build` (`generate:statics`, `scripts/config/security-extensions.ts`) legge l'override e gli host di `CONSENT_MAP` e li scrive in `environment.ts` (`securityExtensions`), che entra nel bundle del server: il server Node li aggiunge a `security-headers.json` così come sono, senza leggere altri file. Ne seguono tre cose. Un host di terzi scritto nell'override **ferma il build**, con il nome della voce da scrivere in `CONSENT_MAP`. Dopo aver cambiato l'override o la mappa serve **un nuovo build e deploy**: cambiare un file sul server non basta più. E chi pubblica senza Docker né gli script del template (`npm run build` e `node dist/app/server/server.mjs` su un altro hosting) ha la stessa CSP senza fare niente in più (§«Build e avvio senza Docker»).

**`app-embed` e `frame-src`: senza, l'iframe è bloccato.** La CSP del template ha `default-src 'self'` e **nessun** `frame-src`: un iframe ricade su `default-src` e il browser rifiuta ogni host di terzi, **anche dopo il clic su «Carica il player»** (`Framing 'https://www.youtube-nocookie.com/' violates the following Content Security Policy directive: "default-src 'self'"`, verificato nel browser). Per questo l'embed cita una voce che dichiara l'host del suo frame, e senza non si disegna. Solo gli host che usi, mai un jolly (`*`):

| Provider di `app-embed` | Host in `csp['frame-src']` della voce |
| :--- | :--- |
| `youtube` | `https://www.youtube-nocookie.com` (**non** `www.youtube.com`: l'embed passa dall'host senza cookie) |
| `vimeo` | `https://player.vimeo.com` |
| `spotify` | `https://open.spotify.com` |
| `spreaker` | `https://widget.spreaker.com` |
| `instagram` | `https://www.instagram.com` |

```typescript
// consent-registry.ts — il cookie che il player di YouTube scrive dopo «Carica»; l'embed lo cita: consent: ['VISITOR_INFO1_LIVE']
'VISITOR_INFO1_LIVE': {
    category: ConsentCategory.Profiling, descriptionKey: 'cookieDescYouTube',
    provider: 'Google Ireland Limited', providerUrl: 'https://policies.google.com/privacy',
    providerCountry: 'US', transferSafeguard: 'clausole-standard',
    csp: { 'frame-src': ['https://www.youtube-nocookie.com'] },
},
```
In sviluppo `app-embed` stesso dice cosa manca: un embed non coperto da una voce scrive in console quale voce aggiungere, e se il browser blocca comunque un host la console lo nomina con la voce da correggere. Il resto della CSP non cambia: lo `<iframe>` del player ha il suo `sandbox` e il player carica i propri script nel proprio contesto, che la CSP del sito non governa.

Esempio: abilitare Mapbox (script e richieste, senza cookie: una voce di solo collegamento):
```typescript
mapbox: {
    category: ConsentCategory.TechnicalOptional, storage: 'none',
    provider: 'Mapbox, Inc.', providerUrl: 'https://www.mapbox.com/legal/privacy', providerCountry: 'US', transferSafeguard: 'clausole-standard',
    csp: { 'script-src': ['https://api.mapbox.com'], 'connect-src': ['https://api.mapbox.com', 'https://events.mapbox.com'] },
},
```
e in `frontend/security-headers.override.json` ciò che Mapbox GL vuole senza nominare un sito (`"worker-src": ["blob:"]`, se serve).

Il nonce per risposta (`'nonce-...'`) resta in `script-src` a prescindere: lo aggiunge il server. Le risposte che non sono un render SSR (statici, `/cdn-cgi/*`, sitemap, `index.csr.html` chiesto come file) hanno una CSP senza script inline: il segnaposto del nonce sparisce da `script-src`, e `'unsafe-inline'` resta nelle sole `style-src*`. Il template dichiara `object-src 'none'`: aggiungere sorgenti a una direttiva `'none'` toglie `'none'` (vale da sola). Una direttiva che nessuno estende resta quella del template. Una direttiva che il template non ha (es. `media-src`) non parte vuota: parte dalle sorgenti che il browser le applicava già per ripiego (`default-src` per la maggior parte; `script-src-elem` e `script-src-attr` da `script-src`, `style-src-elem`/`style-src-attr` da `style-src`, `frame-src` da `child-src`, `worker-src` da `child-src` e poi `script-src`), e le estensioni le aggiungono le loro. Così una voce con `media-src: ['https://cdn.tld']` autorizza il CDN senza togliere i file del sito. `base-uri`, `form-action` e le altre direttive non fetch non ereditano niente.

### Estendere la Permissions-Policy (fotocamera, microfono, geolocalizzazione)

Stesso principio della CSP, stesso file: `security-headers.json` fissa anche la `Permissions-Policy` (default restrittivo: `camera=(), microphone=(), geolocation=(), browsing-topics=()`, nessuna feature autorizzata) ed è protetto dallo stesso controllo di integrità: non va modificato a mano nemmeno per questo.

Una pagina che usa `navigator.geolocation`, la fotocamera o il microfono va autorizzata in [`frontend/security-headers.override.json`](security-headers.override.json), sezione `permissionsPolicy`: ogni chiave è una feature, i valori vengono **aggiunti** a quelli del template, mai in sostituzione. Un valore è `self`, `*`, `src` (senza apici) o un'origine `https://host[:porta]`, scritta nuda nel JSON: il server la emette tra virgolette, come vuole l'header. Un `'self'` con gli apici della CSP, un URL con un percorso, una query o credenziali, o un dominio senza schema fermano il build con un messaggio che nomina feature e valore; come per la CSP, una modifica vuole un nuovo build e deploy. Il gate è a livello di sito (l'header vale per l'intero documento, non per rotta): se una pagina usa il GPS, autorizzare `geolocation` qui lo rende disponibile in tutto il sito.

Esempio: autorizzare la geolocalizzazione per il proprio dominio (una pagina con una mappa che usa la posizione dell'utente):
```json
{
  "permissionsPolicy": {
    "geolocation": ["self"]
  }
}
```

Una feature assente da `frontend/security-headers.override.json` (o l'intero file assente) lascia la Permissions-Policy del template invariata (negata). Una feature che il template non nomina parte da `self`, l'allowlist che il browser le dà di serie: l'override le aggiunge origini senza togliere il sito stesso.

### Cambiare la Cross-Origin-Opener-Policy (popup da un altro sito)

Il template manda `Cross-Origin-Opener-Policy: same-origin-allow-popups`: un altro sito che apre il tuo in una finestra non può tenerla agganciata (`window.opener`, cambiarne l'indirizzo di nascosto), mentre i popup che apre il tuo, un pagamento o un login esterno, continuano a funzionare. È la scelta giusta per quasi tutti. L'eccezione è un sito che deve farsi aprire in un popup da un altro e rispondergli: `openerPolicy` in [`frontend/security-headers.override.json`](security-headers.override.json), accanto a `csp` e `permissionsPolicy`.

```json
{ "openerPolicy": "unsafe-none" }
```

| Valore | Effetto |
| :--- | :--- |
| assente, o `same-origin-allow-popups` | quello del template |
| `same-origin` | più severo: perde il legame anche con i popup di altri siti che apri tu |
| `unsafe-none` | spento |

È l'unico header che il progetto sostituisce invece di estendere; vale per tutto il sito, non per rotta, e le risposte di `/api` tengono quello del template. Un altro valore ferma il build, come una chiave che il file non prevede (una nota comincia per `_`). Come il resto del file, vuole un nuovo build e deploy.

### X-Request-Id: Correlazione SSR ↔ Backend

Ogni risposta porta un `X-Request-Id` (riusato dal reverse proxy a monte se presente e ben formato, alfanumerico + `.-_`, max 128 caratteri, altrimenti generato con `randomUUID()`), propagato al backend .NET dal proxy `/api/*` (`api-proxy.ts`). Il backend lo promuove a `TraceIdentifier` (vedi `SecurityExtensions.cs` → "Ordine della pipeline HTTP" in [backend/README.md](../backend/README.md)) e lo aggiunge a ogni `ProblemDetails`. Un log SSR e un log .NET dello stesso scambio condividono lo stesso id, senza incrociare i timestamp.

### Server Fingerprinting Nascosto

`app.disable('x-powered-by')` rimuove l'header `X-Powered-By: Express` dalle risposte, e il fingerprinting del server diventa più difficile.

### Trusted Proxy Headers

Il server dichiara una lista esplicita di header proxy fidati, incluso `x-forwarded-scheme` (non standard, inviato da Nginx Proxy Manager). Senza questa configurazione Angular SSR, davanti a un `X-Forwarded-*` non dichiarato, degrada in silenzio a CSR (`index.csr.html`) invece di rendere lato server.

Di quali proxy fidarsi lo decide `TRUST_PROXY`: `true`/`false`, un numero di hop o una lista di reti, vedi [DOCKER_README.md](../DOCKER_README.md). Senza, decide `Security.BehindProxy`: `true` si fida delle reti locali e private (`loopback, linklocal, uniquelocal`, dove sta il reverse proxy), `false` di nessuno, perché a Node arrivano i visitatori coi loro `X-Forwarded-*`. A una richiesta che non arriva da un proxy fidato il server toglie gli `X-Forwarded-*` prima del render: Angular SSR non ne prende protocollo, host o porta.

### Strict-Transport-Security

Il valore viene da `security-headers.json`, ma il Node lo emette soltanto su una richiesta HTTPS (protocollo già risolto da `trust proxy`) verso un host che non sia `localhost`/`127.0.0.1`/`[::1]`: mai su una risposta HTTP (RFC 6797 §7.2). Il backend fa lo stesso, e in più non lo emette mai nell'ambiente Development.

### Cache Strategy per Tipo di File Statico

| Tipo di file | `Cache-Control` | Motivo |
| :--- | :--- | :--- |
| Asset con hash nel nome (JS/CSS Angular) | `public, max-age=31536000, immutable` | Il contenuto non cambia: l'hash nel nome garantisce unicità |
| `ngsw-worker.js`, `ngsw.json` | `no-store` | Il Service Worker deve scaricare la versione più recente |
| `manifest.webmanifest` | `public, max-age=86400` | Con `isWebApp:true`. Con `isWebApp:false` non viene generato e il server risponde `404` (sito non installabile) |
| Traduzioni, icone, altri statici | `no-cache` | Rivalidati a ogni accesso |
| Pagine SSR | `no-cache` | Contenuto dinamico per risposta |
| `/cdn-cgi/asset` su un asset di `mapping.json`, `/cdn-cgi/preview` | `no-cache` + ETag | Il file può cambiare sotto lo stesso URL: rivalidati a ogni accesso, 304 finché il contenuto resta quello |
| `/cdn-cgi/asset` su un blob | `no-cache` + ETag | Lo slug non cambia contenuto ma può essere cancellato: rivalidato a ogni accesso, 304 finché il blob c'è, 404 entro un minuto dalla cancellazione |

### Protezione Path Traversal (`/assets/legal`)

La lettura lato server dei testi legali (`LEGAL_FILE_READER`, `readLegalFile` in `app.config.server.ts`) risolve il percorso con `path.resolve()` e controlla il prefisso col separatore di directory (`path.sep`), più robusto di un replace di `../`: un percorso che uscirebbe da `assets/legal` non viene letto (`null`), anche nelle sottocartelle. Via HTTP i file passano da `express.static`, che rifiuta da sé i segmenti `..`, in chiaro o codificati.

### `/assets/files`: Accesso Diretto Bloccato

```
GET /assets/files/qualsiasi-file → 404
```
I file degli asset si servono tramite `/cdn-cgi/asset?id=...`, per passare dalla pipeline di ottimizzazione, cache e controllo degli accessi.

### Risposta SSR in stream

La risposta passa a Express come stream (`pipeline`, con i filtri del nonce e della pagina d'errore), ma Angular la produce già completa: l'HTML resta in memoria finché non è reso.

### Graceful Shutdown

Su `SIGTERM` / `SIGINT` (docker stop, redeploy, rollout k8s) il server smette di accettare nuove connessioni e chiude subito quelle ferme e lascia terminare quelle in corso (`server.close()`); dopo 5 s chiude anche le connessioni ancora aperte (gli stream SSE non finiscono da soli), a 10 s l'uscita è forzata. Una risposta che dura più di 5 s si interrompe.

### Compressione gzip con eccezione SSE

Il middleware `compression` comprime di default le risposte testuali (HTML SSR, JS, CSS, JSON, SVG); le immagini già compresse sono saltate per Content-Type. La compressione vive a livello applicativo, non soltanto nel reverse proxy, ed è garantita anche se il proxy davanti non ricomprime l'upstream.

Un'eccezione la gestisce il `filter` di `compression`: gli stream `text/event-stream` (il proxy verso `/api/notifications/stream` del campanellino) non vanno compressi. gzip bufferizza per accumulare dati prima di emettere, e i piccoli frame SSE non arriverebbero al browser in tempo reale; il client manda comunque `Accept-Encoding: gzip`, e senza questa esclusione il campanellino resterebbe muto. Il filtro lascia non compresso l'`event-stream`; il resto usa il filtro di default. A complemento, il backend marca lo stream con `Cache-Control: no-transform` per impedire ricompressioni intermedie.

> Testare l'SSE: in un browser vero o con `curl --compressed` (che dichiara `Accept-Encoding: gzip` come il browser). Un `curl` liscio non chiede gzip e non riprodurrebbe il problema della bufferizzazione: passerebbe anche con la compressione attiva, dando un falso "funziona".

### Cache Immagini su Disco (`IMAGE_CACHE_DIR`, `IMAGE_CACHE_MAX_MB`)

Le miniature generate da `/cdn-cgi/asset` e `/cdn-cgi/preview` finiscono su disco, per non ricalcolarle a ogni accesso. Sono un dato derivato ed effimero: servite dagli handler Node (l'accesso diretto a `/assets/files` è 404), mai come file statico, e non vivono sotto `src/assets` né nel build output.

```bash
IMAGE_CACHE_DIR=/var/cache/app-images   # default: <temp di sistema>/br1-image-cache-<hash>
IMAGE_CACHE_MAX_MB=500                   # default: 500 MB — oltre questa soglia elimina i file meno usati
```

Posizione (`IMAGE_CACHE_DIR`): senza override la cache vive in una cartella dedicata nella temp di sistema, isolata per progetto con un hash del percorso asset (più siti sullo stesso host, il template e i suoi figli, non si mischiano le immagini). Tenerla fuori da `src/assets` evita che `ng serve` ricarichi la pagina a ogni miniatura generata in sviluppo, e che miniature effimere finiscano in `dist` al build. Nel compose di serie `IMAGE_CACHE_DIR` vale `/app/cache`, sul volume `<progetto>_image-cache`: il container gira in sola lettura e la cache resta fra i riavvii. Una nuova versione del server (un deploy) la svuota all'avvio: le chiavi seguono il contenuto dei file, non un cambio del codice che li elabora. Un altro valore deve puntare a una cartella scrivibile dall'UID 10001.

Sweep (`IMAGE_CACHE_MAX_MB`): lo sweep LRU avviene ogni 6 ore e porta la cache al 90% del cap (non al 100%), per non ripartire a ogni miniatura aggiunta. L'`mtime` di ogni file si aggiorna a ogni hit: le miniature in uso sopravvivono e si scartano quelle inutilizzate, fra cui le copie di un'immagine poi sostituita, che nessuno chiede più.

Concorrenza dei job (`IMAGE_JOBS_MAX`), indipendente dal cap di dimensione: ogni decode/resize `sharp` alloca il bitmap intero in memoria, e i job in parallelo sono limitati: default `Math.max(2, availableParallelism())`, configurabile via `IMAGE_JOBS_MAX`. Quelli oltre il tetto entrano in una coda FIFO interna (non limitata, senza timeout): a cache fredda con tante immagini distinte in una pagina (di norma il primo traffico dopo un deploy) le miniature oltre il tetto aspettano il proprio turno invece di fallire, con un ritardo di caricamento silenzioso (nessun log, nessuna metrica dedicata), non un errore.

```bash
IMAGE_JOBS_MAX=4   # default: max(2, CPU disponibili)
```

---

## Quick Start
```bash
npm install
npm run start
```
Il proxy si collega da sé al backend .NET in esecuzione sulla porta di default.

> Il proxy del dev server è configurato da `proxy.conf.cjs`: backend su `localhost:5000`, o sull'origine della variabile `BACKEND_ORIGIN` se impostata (utile con più progetti in parallelo su porte diverse; `npm run start:docker` la imposta sul container del backend). Legge `x-api-key` e prefisso dalla sorgente unica `global-settings(.local).json` tramite `proxy.settings.cjs`, e con il backend spento o in timeout risponde 502/504 come il proxy SSR di produzione (`server/proxy-shared.cjs`, la stessa regola usata da `api-proxy.ts`) invece del 500 di Vite: in sviluppo si vede la stessa pagina "Servizio non disponibile" dell'utente.
