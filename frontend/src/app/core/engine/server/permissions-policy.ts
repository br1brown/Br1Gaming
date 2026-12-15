/** Parsing/serializzazione della Permissions-Policy come stringa a direttive (`nome=(valore1
 *  valore2), nome2=(valore3), ...`). Usata da security-headers.ts per estendere la policy del
 *  template con le origini dichiarate dal progetto figlio (mai in sostituzione, solo aggiunta). */

/** Estensioni dichiarative per direttiva Permissions-Policy: nome feature (es. "geolocation") →
 *  origini extra da autorizzare (es. "self"). Letto al build da frontend/security-headers.override.json (scripts/config/security-extensions.ts). */
export type PermissionsPolicyOverride = Readonly<Record<string, readonly string[]>>;

/** Una direttiva della policy: `values` se è nella forma che si sa estendere (`nome=(a b)` o `nome=a`), altrimenti
 *  `null` (parametri come `;report-to=…`, forme che non riconosciamo). Una direttiva che l'override non tocca esce tale e
 *  quale (`raw`); una estesa si riscrive dai `values`, con `raw` vuoto. */
interface PolicyEntry {
    raw: string;
    values: string[] | null;
}

function parsePermissionsPolicy(policy: string): Map<string, PolicyEntry> {
    const map = new Map<string, PolicyEntry>();
    for (const part of policy.split(',')) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const list = /^([\w-]+)=\(([^)]*)\)$/.exec(trimmed);
        const item = list ? null : /^([\w-]+)=([^\s();]+)$/.exec(trimmed);
        const name = (list ?? item)?.[1] ?? /^([\w-]+)/.exec(trimmed)?.[1];
        // Una direttiva che non si legge nemmeno nel nome si tiene com'è, sotto una chiave che non combacia con nessuna feature.
        const key = name ? name.toLowerCase() : `\0${map.size}`;
        const values = list ? list[2].split(/\s+/).filter(Boolean) : item ? [item[2]] : null;
        map.set(key, { raw: trimmed, values });
    }
    return map;
}

function serializePermissionsPolicy(map: Map<string, PolicyEntry>): string {
    return [...map.entries()]
        .map(([name, { raw, values }]) => raw || `${name}=(${(values ?? []).join(' ')})`)
        .join(', ');
}

/** Token della sintassi Structured Fields che restano senza virgolette. */
const PERMISSIONS_POLICY_TOKENS = new Set(['self', '*', 'src']);

/** Un valore dell'override nella forma dell'header: `self`, `*` e `src` come token, un'origine tra
 *  virgolette doppie (`"https://mappe.esempio.it"`). Un valore con apici singoli (abitudine della CSP)
 *  o che non è un'origine (schema e host, senza percorso) ferma l'avvio. */
function normalizePermissionsPolicyValue(feature: string, raw: string): string {
    const value = raw.trim();
    if (PERMISSIONS_POLICY_TOKENS.has(value.toLowerCase())) return value.toLowerCase();
    const fail = (why: string): never => {
        throw new Error(
            `[security-headers] frontend/security-headers.override.json, permissionsPolicy.${feature}: "${raw}" ${why}. ` +
            "Valori ammessi: self, *, src o un'origine come https://mappe.esempio.it."
        );
    };
    if (value.startsWith("'")) fail('ha gli apici della CSP: nella Permissions-Policy si scrive self senza apici');
    const unquoted = value.startsWith('"') && value.endsWith('"') && value.length > 1 ? value.slice(1, -1) : value;
    let url: URL;
    try {
        url = new URL(unquoted);
    } catch {
        return fail("non è un'origine valida");
    }
    // Una barra finale (`https://x.it/`) è ammessa: è ancora solo l'origine.
    const isOriginOnly = url.host !== '' && url.origin !== 'null' && !url.username && !url.password
        && url.pathname === '/' && !url.search && !url.hash;
    if (!isOriginOnly) fail("non è un'origine (schema e host, senza percorso, query o credenziali)");
    return `"${url.origin}"`;
}

/**
 * Estende `basePolicy` aggiungendo, per ogni feature presente in `override`, le origini che
 * mancano (dedup, ordine di apparizione preservato), normalizzate nella forma dell'header. Una
 * feature assente nella policy base parte da `self`, l'allowlist che il browser le applica di serie
 * per le feature standard: l'override aggiunge origini, non toglie il sito stesso.
 * `null`/`undefined` → policy invariata.
 */
export function extendPermissionsPolicy(basePolicy: string, override: PermissionsPolicyOverride | null | undefined): string {
    if (!override) return basePolicy;
    const map = parsePermissionsPolicy(basePolicy);
    for (const [feature, origins] of Object.entries(override)) {
        if (!origins || origins.length === 0) continue;
        const key = feature.toLowerCase();
        const entry = map.get(key);
        if (entry && !entry.values) {
            throw new Error(`[security-headers] Permissions-Policy: la direttiva "${entry.raw}" non è in una forma che ` +
                `security-headers.override.json sa estendere (permissionsPolicy.${feature}).`);
        }
        const existing = entry?.values ?? ['self'];
        for (const origin of origins) {
            const value = normalizePermissionsPolicyValue(key, origin);
            if (!existing.includes(value)) existing.push(value);
        }
        map.set(key, { raw: '', values: existing });
    }
    return serializePermissionsPolicy(map);
}
