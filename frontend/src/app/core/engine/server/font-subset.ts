import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';
import { fontSubsetRanges, type FontSubset } from '../font-system';

/** Il taglio di un font in un sottoinsieme di caratteri (`FONT_SUBSETS` in `font-system.ts`), con HarfBuzz (`hb-subset`,
 *  lo stesso motore di Google Fonts) in WebAssembly: nessun binario nativo. Lo usano il build per i `SystemFont`
 *  (`scripts/build/system-font-files.ts`) e il server per i font del progetto (`custom-web-fonts.ts`). Senza import del
 *  sito. Il taglio tiene ogni nome (`name`, licenza compresa) e gli assi di un font variabile, e delle funzioni
 *  tipografiche quelle che il browser usa da sé (le predefinite di HarfBuzz: legature, crenatura, segni diacritici,
 *  forme contestuali…) più quelle che una pagina accende con le proprietà CSS standard (`CSS_FEATURES`). Le altre
 *  (insiemi stilistici `ss01`…, `salt`, raggiungibili solo con `font-feature-settings`) restano fuori: sono la metà del
 *  peso di un font come Montserrat. Il risultato è un TTF/OTF, da comprimere in WOFF2. */

type HarfBuzz = {
    memory: WebAssembly.Memory;
    malloc(size: number): number;
    free(ptr: number): void;
    hb_blob_create(data: number, length: number, mode: number, userData: number, destroy: number): number;
    hb_blob_destroy(blob: number): void;
    hb_blob_get_data(blob: number, length: number): number;
    hb_blob_get_length(blob: number): number;
    hb_face_create(blob: number, index: number): number;
    hb_face_destroy(face: number): void;
    hb_face_reference_blob(face: number): number;
    hb_set_add(set: number, value: number): void;
    hb_set_clear(set: number): void;
    hb_set_invert(set: number): void;
    hb_subset_input_create_or_fail(): number;
    hb_subset_input_destroy(input: number): void;
    hb_subset_input_set(input: number, which: number): number;
    hb_subset_input_unicode_set(input: number): number;
    hb_subset_or_fail(face: number, input: number): number;
};

/** `hb_subset_sets_t`: gli insiemi che un input di subset porta. */
const HB_SUBSET_SETS_NAME_ID = 4;
const HB_SUBSET_SETS_NAME_LANG_ID = 5;
const HB_SUBSET_SETS_LAYOUT_FEATURE_TAG = 6;
/** Le funzioni OpenType che le proprietà CSS standard accendono, oltre alle predefinite di HarfBuzz:
 *  `font-variant-numeric` (cifre tabellari, proporzionali, allineate, minuscole, zero barrato, ordinali),
 *  `font-variant-caps` (maiuscoletto), `font-variant-position` (apici, pedici), e `case` (punteggiatura per il maiuscolo). */
const CSS_FEATURES = ['tnum', 'pnum', 'lnum', 'onum', 'zero', 'ordn', 'smcp', 'c2sc', 'sups', 'subs', 'case'];

const tag = (name: string): number => ((name.charCodeAt(0) << 24) | (name.charCodeAt(1) << 16) | (name.charCodeAt(2) << 8) | name.charCodeAt(3)) >>> 0;

/** `HB_MEMORY_MODE_WRITABLE`: HarfBuzz legge il buffer senza copiarlo. */
const HB_MEMORY_MODE_WRITABLE = 2;

let harfbuzz: HarfBuzz | null = null;

function hb(): HarfBuzz {
    if (!harfbuzz) {
        const wasm = readFileSync(createRequire(import.meta.url).resolve('harfbuzzjs/dist/harfbuzz-subset.wasm'));
        harfbuzz = new WebAssembly.Instance(new WebAssembly.Module(wasm), {}).exports as unknown as HarfBuzz;
    }
    return harfbuzz;
}

/** Un WOFF (1.0) riportato a TTF/OTF: ogni tabella decompressa con zlib, la directory riscritta. */
function woffToSfnt(b: Buffer): Buffer {
    const numTables = b.readUInt16BE(12);
    const tables: { tag: string; data: Buffer; checksum: number }[] = [];
    for (let i = 0; i < numTables; i++) {
        const entry = 44 + i * 20;
        const offset = b.readUInt32BE(entry + 4), compLength = b.readUInt32BE(entry + 8), origLength = b.readUInt32BE(entry + 12);
        const raw = b.subarray(offset, offset + compLength);
        tables.push({ tag: b.toString('latin1', entry, entry + 4), checksum: b.readUInt32BE(entry + 16),
            data: compLength < origLength ? inflateSync(raw) : Buffer.from(raw) });
    }
    const headerSize = 12 + numTables * 16;
    const size = tables.reduce((sum, t) => sum + Math.ceil(t.data.length / 4) * 4, headerSize);
    const out = Buffer.alloc(size);
    b.copy(out, 0, 4, 8); // flavor: 0x00010000 (TrueType) o 'OTTO' (CFF)
    const pow = 2 ** Math.floor(Math.log2(numTables));
    out.writeUInt16BE(numTables, 4);
    out.writeUInt16BE(pow * 16, 6);
    out.writeUInt16BE(Math.log2(pow), 8);
    out.writeUInt16BE(numTables * 16 - pow * 16, 10);
    let offset = headerSize;
    tables.forEach((t, i) => {
        const entry = 12 + i * 16;
        out.write(t.tag, entry, 'latin1');
        out.writeUInt32BE(t.checksum, entry + 4);
        out.writeUInt32BE(offset, entry + 8);
        out.writeUInt32BE(t.data.length, entry + 12);
        t.data.copy(out, offset);
        offset += Math.ceil(t.data.length / 4) * 4;
    });
    return out;
}

/** Le decompressioni WOFF2 in corso, in fila: `wawoff2` ha una memoria WebAssembly sola, e due chiamate intrecciate si
 *  sovrascrivono il risultato (verificato: un font esce troncato). */
let decompressing: Promise<unknown> = Promise.resolve();

/** Il file di un font come TTF/OTF, qualunque sia il formato: WOFF2 decompresso, WOFF riscritto, il resto com'è. */
export async function toSfnt(b: Buffer): Promise<Buffer> {
    const signature = b.toString('latin1', 0, 4);
    if (signature === 'wOF2') {
        const encoder = createRequire(import.meta.url)('wawoff2') as { decompress(input: Uint8Array): Promise<Uint8Array> };
        const job = decompressing.then(async () => Buffer.from(await encoder.decompress(b)));
        decompressing = job.catch(() => undefined);
        return job;
    }
    if (signature === 'wOFF') return woffToSfnt(b);
    return b;
}

/** Il sottoinsieme `subset` di un TTF/OTF, con le funzioni di `CSS_FEATURES` più `features` (quelle che chiede
 *  `font.stile`, `fontFeatures` in `font-system.ts`). Lancia se HarfBuzz non riesce (un file che non è un font). */
export function subsetSfnt(sfnt: Buffer, subset: FontSubset, features: readonly string[] = []): Buffer {
    const h = hb();
    const ptr = h.malloc(sfnt.length);
    new Uint8Array(h.memory.buffer).set(sfnt, ptr);
    const blob = h.hb_blob_create(ptr, sfnt.length, HB_MEMORY_MODE_WRITABLE, 0, 0);
    const face = h.hb_face_create(blob, 0);
    h.hb_blob_destroy(blob);
    const input = h.hb_subset_input_create_or_fail();
    try {
        if (!input) throw new Error('hb-subset: input non creato');
        const unicodes = h.hb_subset_input_unicode_set(input);
        for (const [from, to] of fontSubsetRanges(subset)) for (let c = from; c <= to; c++) h.hb_set_add(unicodes, c);
        // Tutti i nomi, in tutte le lingue: un insieme vuoto invertito è "tutti".
        for (const which of [HB_SUBSET_SETS_NAME_ID, HB_SUBSET_SETS_NAME_LANG_ID]) {
            const set = h.hb_subset_input_set(input, which);
            h.hb_set_clear(set);
            h.hb_set_invert(set);
        }
        const featureSet = h.hb_subset_input_set(input, HB_SUBSET_SETS_LAYOUT_FEATURE_TAG);
        const extra = features.filter(f => /^[\x20-\x7e]{4}$/.test(f));
        for (const feature of [...CSS_FEATURES, ...extra]) h.hb_set_add(featureSet, tag(feature));
        const result = h.hb_subset_or_fail(face, input);
        if (!result) throw new Error('hb-subset: il file non si taglia');
        const out = h.hb_face_reference_blob(result);
        const data = h.hb_blob_get_data(out, 0);
        const bytes = Buffer.from(new Uint8Array(h.memory.buffer, data, h.hb_blob_get_length(out)));
        h.hb_blob_destroy(out);
        h.hb_face_destroy(result);
        return bytes;
    } finally {
        if (input) h.hb_subset_input_destroy(input);
        h.hb_face_destroy(face);
        h.free(ptr);
    }
}
