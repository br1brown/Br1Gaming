/** Parsing/serializzazione della CSP come stringa a direttive (`nome valore1 valore2; nome2 ...`).
 *  Usata da security-headers.ts per estendere la CSP del template con le sorgenti dichiarate dal
 *  progetto figlio in frontend/security-headers.override.json e dagli host di CONSENT_MAP, composti al build (mai in sostituzione, solo aggiunta). */

import { Transform } from 'node:stream';

/** Estensioni dichiarative per direttiva CSP: nome direttiva (es. "connect-src") → sorgenti
 *  extra da aggiungere. Letto al build da frontend/security-headers.override.json (scripts/config/security-extensions.ts). */
export type CspOverride = Readonly<Record<string, readonly string[]>>;

function parseCsp(csp: string): Map<string, string[]> {
    const map = new Map<string, string[]>();
    for (const part of csp.split(';')) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const [name, ...values] = trimmed.split(/\s+/);
        map.set(name.toLowerCase(), values);
    }
    return map;
}

function serializeCsp(map: Map<string, string[]>): string {
    return [...map.entries()]
        .map(([name, values]) => (values.length > 0 ? `${name} ${values.join(' ')}` : name))
        .join('; ');
}

/** Direttive fetch con ripiego diverso da `default-src` (CSP livello 3): assenti, il browser usa la prima
 *  presente della catena. Le altre direttive fetch ricadono su `default-src`. */
const CSP_FALLBACK_CHAIN: Readonly<Record<string, readonly string[]>> = {
    'script-src-elem': ['script-src', 'default-src'],
    'script-src-attr': ['script-src', 'default-src'],
    'style-src-elem': ['style-src', 'default-src'],
    'style-src-attr': ['style-src', 'default-src'],
    'worker-src': ['child-src', 'script-src', 'default-src'],
    'frame-src': ['child-src', 'default-src'],
};

/** Direttive fetch che, assenti, ricadono su `default-src`. Quelle non fetch (`base-uri`, `form-action`,
 *  `frame-ancestors`…) non ereditano nulla: assenti, non limitano. */
const DEFAULT_SRC_FETCH_DIRECTIVES = new Set([
    'child-src', 'connect-src', 'font-src', 'img-src', 'manifest-src', 'media-src', 'object-src', 'script-src', 'style-src',
]);

/** Sorgenti che il browser applica oggi a una direttiva assente: quelle della prima direttiva presente
 *  nella sua catena di ripiego, nessuna se la direttiva non ricade su altre. */
function inheritedSources(map: Map<string, string[]>, directive: string): string[] {
    const chain = CSP_FALLBACK_CHAIN[directive] ?? (DEFAULT_SRC_FETCH_DIRECTIVES.has(directive) ? ['default-src'] : []);
    for (const fallback of chain) {
        const sources = map.get(fallback);
        if (sources) return [...sources];
    }
    return [];
}

/**
 * Estende `baseCsp` aggiungendo, per ogni direttiva presente in `override`, le sorgenti che
 * mancano (dedup, ordine di apparizione preservato). Una direttiva assente nella CSP base parte
 * dalle sorgenti che il browser le applicava già per ripiego, già estese dall'override (es.
 * `media-src` da `default-src`): l'override aggiunge e non toglie. `null`/`undefined` → CSP invariata.
 */
export function extendCsp(baseCsp: string, override: CspOverride | null | undefined): string {
    if (!override) return baseCsp;
    const map = parseCsp(baseCsp);
    const entries = Object.entries(override)
        .filter(([, sources]) => sources && sources.length > 0)
        .map(([directive, sources]) => [directive.toLowerCase(), sources] as const);
    const add = (key: string, sources: readonly string[], start: string[]): void => {
        // 'none' vale solo da solo: una sorgente aggiunta lo sostituisce.
        const none = start.indexOf("'none'");
        if (none >= 0) start.splice(none, 1);
        for (const src of sources) {
            if (!start.includes(src)) start.push(src);
        }
        map.set(key, start);
    };
    // Prima le direttive già presenti, poi quelle nuove: chi ricade su `default-src` prima di chi ha una
    // catena propria (`worker-src` può ereditare un `child-src` creato qui).
    const absent = entries.filter(([key]) => !map.has(key));
    for (const [key, sources] of entries) {
        if (map.has(key)) add(key, sources, map.get(key)!);
    }
    for (const [key, sources] of [...absent.filter(([k]) => !CSP_FALLBACK_CHAIN[k]), ...absent.filter(([k]) => CSP_FALLBACK_CHAIN[k])]) {
        add(key, sources, map.get(key) ?? inheritedSources(map, key));
    }
    return serializeCsp(map);
}

/** Le rotte con bootstrap interamente client (`RenderMode.Client`: jolly `/error/**`, pagine
 *  `requiresAuth`) non hanno un REQUEST_CONTEXT da cui Angular prenda il nonce CSP: ricadrebbe sul
 *  fallback di `CSP_NONCE`, l'attributo `ngCspNonce` sul primo elemento di `<body>` — assente, gli
 *  `<style>` di encapsulation creati lì nascono senza nonce e la CSP li scarta silenziosamente.
 *  Questo Transform inietta `ngCspNonce="<nonce>"` sul tag `<app-root` mentre la risposta scorre in
 *  streaming, byte grezzi (mai una decodifica testo intera, per non spezzare una sequenza UTF-8 a
 *  cavallo di due chunk). */
export function injectCspNonceIntoAppRoot(nonce: string): Transform {
    const needle = Buffer.from('<app-root', 'utf-8');
    const attr = Buffer.from(` ngCspNonce="${nonce}"`, 'utf-8');
    let injected = false;
    let carry: Buffer<ArrayBufferLike> = Buffer.alloc(0);

    return new Transform({
        transform(chunk: Buffer, _encoding, callback) {
            if (injected) {
                callback(null, chunk);
                return;
            }
            const buf = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
            const idx = buf.indexOf(needle);
            if (idx !== -1) {
                const splitAt = idx + needle.length;
                injected = true;
                callback(null, Buffer.concat([buf.subarray(0, splitAt), attr, buf.subarray(splitAt)]));
                return;
            }
            // Nessun match ancora: trattiene solo la coda minima necessaria a intercettare il
            // tag se spezzato esattamente sul confine tra due chunk, il resto scorre subito.
            const keep = Math.min(buf.length, needle.length - 1);
            carry = buf.subarray(buf.length - keep);
            callback(null, buf.subarray(0, buf.length - keep));
        },
        flush(callback) {
            // <app-root> è sempre presente in ogni pagina dell'app: se `injected` è ancora
            // false a fine stream, la coda trattenuta non conteneva altro che byte residui
            // innocui da riconsegnare così come sono.
            callback(null, carry.length > 0 ? carry : undefined);
        },
    });
}
