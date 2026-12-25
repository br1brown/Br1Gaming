#!/usr/bin/env bash
# =============================================================================
# ruoli-check.sh  —  I ruoli del backend e quelli del frontend coincidono
#
# I nomi dei ruoli sono scritti due volte, una per lato: `Ruoli` in
# backend/Models/Ruoli.cs (le costanti di [Authorize(Roles = …)]) e `Ruoli` in
# frontend/src/app/core/dto/session.dto.ts (requiresRole, injectHasRole). Il confronto
# a runtime è esatto, maiuscole comprese: un nome diverso da un lato nasconde una voce
# di menu o dà 403 senza nessun errore. Qui si confrontano le coppie nome → valore.
#
# Utilizzo:
#   ./ruoli-check.sh
#
# Exit code:
#   0  Stesse coppie dai due lati (o un progetto senza uno dei due file: niente da confrontare)
#   1  Un ruolo manca da un lato, ha un valore diverso, o un requiresRole scritto a mano non è un valore di Ruoli
#   2  Node.js non disponibile — test saltato
# =============================================================================

set -euo pipefail

# shellcheck source=scripts/lib/log.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/log.sh"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/lib/gh-summary.sh
source "${SCRIPT_DIR}/../lib/gh-summary.sh"

if ! command -v node >/dev/null 2>&1; then
    warn "Node.js non trovato — controllo ruoli saltato"
    exit 2
fi

ROOT="${SCRIPT_DIR}/../.."
# Su Git Bash/Windows Node.js è il binario Win32: vuole C:/Users/..., non /c/Users/... (br1_native_path, log.sh).
ROOT="$(br1_native_path "$ROOT")"

RUOLI_LOG="$(mktemp)"
trap 'rm -f "$RUOLI_LOG"' EXIT

set +e
ROOT="$ROOT" node -e "
const fs = require('fs');
const cs = process.env.ROOT + '/backend/Models/Ruoli.cs';
const ts = process.env.ROOT + '/frontend/src/app/core/dto/session.dto.ts';
if (!fs.existsSync(cs) || !fs.existsSync(ts)) { console.log('  nessun confronto: manca ' + (fs.existsSync(cs) ? ts : cs)); process.exit(0); }

// C#: ogni \`public const string Nome = \"valore\";\` della classe.
const backend = new Map([...fs.readFileSync(cs, 'utf8').matchAll(/public\s+const\s+string\s+(\w+)\s*=\s*\"([^\"]*)\"/g)].map(m => [m[1], m[2]]));
// TypeScript: le voci \`Nome: 'valore'\` dell'oggetto \`export const Ruoli = { … } as const\`.
const blocco = /export\s+const\s+Ruoli\s*=\s*\{([\s\S]*?)\}\s*as\s+const/.exec(fs.readFileSync(ts, 'utf8'));
if (!blocco) { console.log('  nessun confronto: session.dto.ts non esporta Ruoli'); process.exit(0); }
const frontend = new Map([...blocco[1].matchAll(/(\w+)\s*:\s*['\"]([^'\"]*)['\"]/g)].map(m => [m[1], m[2]]));

let diversi = 0;
for (const nome of new Set([...backend.keys(), ...frontend.keys()])) {
    const b = backend.get(nome), f = frontend.get(nome);
    if (b === f) continue;
    diversi++;
    console.error('    Ruoli.' + nome + ': backend ' + (b === undefined ? 'assente' : JSON.stringify(b)) + ', frontend ' + (f === undefined ? 'assente' : JSON.stringify(f)));
}

// Un ruolo scritto a mano nel frontend (\`requiresRole: 'Admin'\`, anche in un elenco) che non è un valore di Ruoli: compila,
// e a runtime la pagina o la voce di menu risponde 403 a tutti. Vale per le stringhe scritte lì; \`Ruoli.Admin\` è già giusto.
const valori = new Set(frontend.values());
const app = process.env.ROOT + '/frontend/src/app';
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
for (const file of fs.existsSync(app) ? walk(app).filter(f => f.endsWith('.ts') && !f.includes('/core/engine/')) : []) {
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/\brequiresRole\s*:\s*(\[[^\]]*\]|['\"][^'\"]*['\"])/g)) {
        for (const r of m[1].matchAll(/['\"]([^'\"]*)['\"]/g)) {
            if (valori.has(r[1])) continue;
            diversi++;
            console.error('    requiresRole ' + JSON.stringify(r[1]) + ' in ' + file.slice(app.length + 1) + ': non è un valore di Ruoli (' + [...valori].join(', ') + ')');
        }
    }
}
if (!diversi) console.log('  ' + backend.size + ' ruoli, uguali dai due lati');
process.exit(diversi ? 1 : 0);
" 2>&1 | tee "$RUOLI_LOG"
code=${PIPESTATUS[0]}
set -e

if [[ $code -eq 0 ]]; then
    ok "Ruoli di backend e frontend allineati"
    gh_summary_append "### 🔑 Ruoli backend / frontend
✅ Allineati"
    exit 0
fi

fail "Ruoli non allineati: backend/Models/Ruoli.cs, frontend/src/app/core/dto/session.dto.ts o un requiresRole scritto a mano"
gh_summary_append "### 🔑 Ruoli backend / frontend
❌ Nomi o valori diversi fra i due lati

\`\`\`
$(grep -E 'Ruoli\.' "$RUOLI_LOG" || true)
\`\`\`"
exit 1
