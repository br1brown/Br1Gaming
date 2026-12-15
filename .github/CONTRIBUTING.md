# Contribuire a Br1WebEngine

Grazie per l'interesse. Prima di scrivere codice, due cose da sapere: dove stanno i confini del progetto (sotto) e come è organizzata la documentazione — la mappa è nel [README](../README.md).

## Filosofia

Codice facile da leggere, facile da buttare via, veloce da eseguire — sopra un'architettura pulita ma non imposta per principio. Niente CQRS o Redux "perché si fa così": solo se la complessità del progetto lo giustifica davvero.

## Linee Guida per lo Sviluppo

Prima di scrivere codice, ti preghiamo di leggere le guide di sviluppo interne:
- [Guida allo Sviluppo Backend](../backend/README.md)
- [Guida allo Sviluppo Frontend](../frontend/README.md)

### Regole d'Oro

1. **L'Engine è Sacro**: `backend/Engine/`, `frontend/src/app/core/engine/`, `frontend/src/styles/engine/`, `frontend/src/app/components/shared/design-systems/engine/` e `frontend/src/assets/i18n/basic.*.json` contengono le astrazioni centrali (sicurezza, parser DSL, routing, tema, testi di serie). Non aggiungere logica di business o funzionalità specifiche del cliente in questi percorsi: si consumano, non si modificano. L'elenco completo, Scaffold compreso, è la tabella «Template vivo» di [AGENTS.md](../AGENTS.md).
2. **Guidato dalla Configurazione (Frontend)**: Non aggiungere rotte manualmente in Angular. Tutte le nuove pagine, i metadati SEO e gli elementi di navigazione devono essere pilotati da `site.ts` usando `PageType`.
3. **Guidato dall'Ereditarietà (Backend)**: Non ereditare dai controller standard di ASP.NET. Usa `EngineApiController` o `EngineProtectedController` per attivare automaticamente le funzionalità di sicurezza e rate-limiting.
4. **Nessuna Manipolazione Diretta del DOM**: Il frontend è costruito rigorosamente con il Server-Side Rendering (SSR) in mente. Modifiche stile `document.getElementById` o manipolazioni jQuery-like romperanno il processo di Idratazione (Hydration) di Angular.

## Processo di Pull Request

1. Fai un fork della repository e crea il tuo branch partendo da `main`.
2. Il template non porta test unitari (sono di ogni progetto): fai girare i controlli in locale con `./scripts/test/run-all.sh`.
3. Verifica che la CI della Pull Request sia verde.
4. Aggiorna i file `README.md` se il tuo cambiamento altera significativamente il "Come si usa" dell'engine.
5. Invia una Pull Request compilando il template fornito.

### Controlli di qualità

I controlli girano in due posti: la **CI** a ogni push/PR (il gate ufficiale) e, **on-demand in locale**, `./scripts/test/run-all.sh` dalla root (l'audit live Pa11y/Lighthouse gira solo se è attivo un server da testare).

**In CI** (`.github/workflows/controlli-automatici.yml`) i push al branch di default e a `fix/**` e le pull request verso il branch di default eseguono questi job, ciascuno solo se la sua parte è toccata (l'elenco dei singoli controlli, con cosa verifica ognuno, è la tabella «Test Suite Automatica» del [README](../README.md)):

- **Backend** — `dotnet build` Release + scan dei pacchetti NuGet vulnerabili (`dotnet list package --vulnerable --include-transitive`, blocca solo su critical)
- **Frontend** — `npm audit` (blocca solo su critical, prod), generazione asset statici, seed allineato a `global-settings.json`, ESLint, type-check, dipendenze circolari, ruoli allineati fra backend e frontend, larghezze webopt allineate fra backend e frontend, endpoint system-font, invarianti SiteBuilder, motore colore e og:image su ogni preset, icone, tipi allineati a `global-settings.schema.json`
- **Catalogo font** — ogni `SystemFont` si installa nel container con la famiglia, il peso e lo stile attesi
- **i18n** — simmetria delle chiavi di traduzione tra tutte le lingue
- **Script** — sintassi di ogni script di `scripts/` e di `setup.mjs` (`bash -n`, `node --check`), senza eseguirli
- **Sicurezza (gitleaks)** — secret scanning del repo (solo in CI)
- **Audit live** — sul branch di default e sulle pull request: alza lo stack dietro reverse proxy (`public-test.sh`), esegue l'audit Pa11y + Lighthouse (`live-test.sh`) , l'accessibilità live in tema chiaro e scuro (`a11y-check.sh`) e la prima visita senza consenso (`consent-network-check.sh`: nessuna richiesta a host dichiarati a consenso); dipende da backend + frontend verdi
- **CodeQL** (workflow separato, `CodeQL.yml`) — analisi statica di sicurezza su frontend e backend, risultati nel tab Security → Code scanning

## Segnalazioni di Problemi e Bug

Usiamo le issue di GitHub per tracciare bug e richieste pubbliche. Per favore assicurati che la tua descrizione sia chiara e abbia istruzioni sufficienti per poter riprodurre il problema. Utilizza i Template delle Issue forniti per bug e richieste di funzionalità.
