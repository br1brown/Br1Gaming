import { brotliDecompressSync, inflateSync } from 'node:zlib';

/** Lettura delle tabelle di un file di font (TTF/OTF, WOFF, WOFF2), senza dipendenze native: name, OS/2, head e fvar per
 *  dire che font è un file. Serve a tre controlli: i `SystemFont` nel build dell'immagine e nella conversione in WOFF2
 *  (`fontIdentity`), i font del progetto all'avvio del server (`faceMismatch`). Le og:image non ne hanno bisogno, misurano
 *  col motore che le disegna (`server/canvas-fonts.ts`). */

/** Tabelle decompresse: il buffer e l'offset di ciascuna tabella al suo interno. Le tabelle trasformate di WOFF2
 *  (glyf, loca, hmtx) restano nella forma trasformata: qui servono solo name, head, OS/2 e fvar, che non lo sono mai. */
export interface FontTables {
    b: Buffer;
    table: Record<string, number>;
}

/** Tetto ai byte decompressi di un WOFF/WOFF2, per tutto il font: i font più grandi (CJK) stanno sotto i 30 MB, e un file
 *  costruito per esplodere in memoria (una tabella che si gonfia oltre la lunghezza dichiarata) si ferma qui. Uno solo
 *  per la lettura delle tabelle e per la conversione in TTF/OTF (`font-subset.ts`): un font passa entrambe o nessuna. */
const MAX_DECOMPRESSED_BYTES = 64 * 1024 * 1024;

/** Una tabella di un WOFF (1.0), decompressa. */
export interface WoffTable {
    tag: string;
    data: Buffer;
    checksum: number;
}

/** Le tabelle di un WOFF (1.0), ognuna decompressa con zlib. Ogni tabella deve avere la lunghezza che dichiara
 *  (`origLength`) e stare dentro il file, e il totale sotto {@link MAX_DECOMPRESSED_BYTES}. */
export function readWoffTables(b: Buffer): WoffTable[] {
    const numTables = b.readUInt16BE(12);
    const tables: WoffTable[] = [];
    let total = 0;
    for (let i = 0; i < numTables; i++) {
        const entry = 44 + i * 20;
        const tag = b.toString('latin1', entry, entry + 4);
        const offset = b.readUInt32BE(entry + 4), compLength = b.readUInt32BE(entry + 8), origLength = b.readUInt32BE(entry + 12);
        total += origLength;
        if (total > MAX_DECOMPRESSED_BYTES) throw new Error(`WOFF: oltre ${MAX_DECOMPRESSED_BYTES} byte decompresso`);
        if (offset + compLength > b.length) throw new Error(`WOFF: tabella ${tag} fuori dal file`);
        const raw = b.subarray(offset, offset + compLength);
        const data = compLength < origLength ? inflateSync(raw, { maxOutputLength: origLength }) : Buffer.from(raw);
        if (data.length !== origLength) throw new Error(`WOFF: tabella ${tag} di ${data.length} byte invece di ${origLength}`);
        tables.push({ tag, data, checksum: b.readUInt32BE(entry + 16) });
    }
    return tables;
}

/** Tag delle tabelle note di WOFF2, per indice (spec W3C, "Known Table Tags"). */
const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf',
    'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea',
    'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ',
    'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty',
    'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

/** Tabelle di un TTF/OTF, di un WOFF (zlib per tabella) o di un WOFF2 (un unico flusso Brotli). */
export function readTables(b: Buffer): FontTables {
    const signature = b.toString('latin1', 0, 4);
    if (signature === 'wOFF') {
        const table: Record<string, number> = {};
        let offset = 0;
        const tables = readWoffTables(b);
        for (const t of tables) {
            table[t.tag] = offset;
            offset += t.data.length;
        }
        return { b: Buffer.concat(tables.map(t => t.data)), table };
    }
    if (signature === 'wOF2') {
        if (b.toString('latin1', 4, 8) === 'ttcf') throw new Error('WOFF2: collezioni non gestite');
        let pos = 48;
        const uintBase128 = (): number => {
            let value = 0;
            for (let i = 0; i < 5; i++) {
                const byte = b[pos++];
                value = value * 128 + (byte & 0x7f);
                if (!(byte & 0x80)) return value;
            }
            throw new Error('WOFF2: UIntBase128 non valido');
        };
        const entries: { tag: string; length: number; transformed: boolean }[] = [];
        for (let i = 0; i < b.readUInt16BE(12); i++) {
            const flags = b[pos++];
            const tag = (flags & 0x3f) === 63 ? b.toString('latin1', pos, (pos += 4)) : WOFF2_TAGS[flags & 0x3f];
            const version = flags >> 6;
            const origLength = uintBase128();
            // glyf/loca sono trasformati con la versione 0, ogni altra tabella con una versione ≠ 0.
            const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
            entries.push({ tag, length: transformed ? uintBase128() : origLength, transformed });
        }
        const data = brotliDecompressSync(b.subarray(pos, pos + b.readUInt32BE(20)), { maxOutputLength: MAX_DECOMPRESSED_BYTES });
        const table: Record<string, number> = {};
        let offset = 0;
        for (const e of entries) {
            table[e.tag] = offset;
            offset += e.length;
        }
        return { b: data, table };
    }
    // TTF/OTF: record da 16 byte (tag, checksum, offset, length) da +12.
    const table: Record<string, number> = {};
    for (let i = 0; i < b.readUInt16BE(4); i++) {
        const rec = 12 + i * 16;
        table[b.toString('latin1', rec, rec + 4)] = b.readUInt32BE(rec + 8);
    }
    return { b, table };
}


/** Ciò che un file di font dice di sé: famiglia, peso e stile. */
export interface FontIdentity {
    family: string;
    weight: number;
    italic: boolean;
}

/** Famiglia (name: la tipografica, nameID 16, o quella di base, nameID 1; voce Windows in UTF-16 o Mac in Latin-1),
 *  peso (OS/2.usWeightClass) e corsivo (OS/2.fsSelection italic o oblique, o head.macStyle italic). */
export function fontIdentity({ b, table }: FontTables): FontIdentity {
    const name = table['name'];
    if (name === undefined) throw new Error('tabella name assente');
    const count = b.readUInt16BE(name + 2);
    const strings = name + b.readUInt16BE(name + 4);
    const found = new Map<number, string>();
    for (let i = 0; i < count; i++) {
        const rec = name + 6 + i * 12;
        const platform = b.readUInt16BE(rec), nameId = b.readUInt16BE(rec + 6);
        if ((nameId !== 1 && nameId !== 16) || (platform !== 3 && platform !== 1)) continue;
        const raw = b.subarray(strings + b.readUInt16BE(rec + 10), strings + b.readUInt16BE(rec + 10) + b.readUInt16BE(rec + 8));
        const text = platform === 3 ? Buffer.from(raw).swap16().toString('utf16le') : raw.toString('latin1');
        if (platform === 3 || !found.has(nameId)) found.set(nameId, text);
    }
    const family = found.get(16) ?? found.get(1);
    if (!family) throw new Error('nome di famiglia assente');
    const os2 = table['OS/2'];
    const head = table['head'];
    const fsSelection = os2 === undefined ? 0 : b.readUInt16BE(os2 + 62);
    const macStyle = head === undefined ? 0 : b.readUInt16BE(head + 44);
    return {
        family,
        weight: os2 === undefined ? 400 : b.readUInt16BE(os2 + 4),
        italic: (fsSelection & 0x0201) !== 0 || (macStyle & 0x2) !== 0,
    };
}

/** Assi di un font variabile (tabella fvar): l'intervallo di `wght` e la presenza di `ital` o `slnt`. Un font statico
 *  non ha fvar: nessun asse. */
export interface FontAxes {
    wght: readonly [min: number, max: number] | null;
    inclinabile: boolean;
}

export function fontAxes({ b, table }: FontTables): FontAxes {
    const fvar = table['fvar'];
    if (fvar === undefined) return { wght: null, inclinabile: false };
    const axesOffset = b.readUInt16BE(fvar + 4), axisCount = b.readUInt16BE(fvar + 8), axisSize = b.readUInt16BE(fvar + 10);
    let wght: [number, number] | null = null;
    let inclinabile = false;
    for (let i = 0; i < axisCount; i++) {
        const rec = fvar + axesOffset + i * axisSize;
        const tag = b.toString('latin1', rec, rec + 4);
        if (tag === 'wght') wght = [b.readInt32BE(rec + 4) / 65536, b.readInt32BE(rec + 12) / 65536];
        if (tag === 'ital' || tag === 'slnt') inclinabile = true;
    }
    return { wght, inclinabile };
}

/** Il file di una faccia dichiarata `{ weight, style }` è quella faccia? `null` se sì, altrimenti il perché. Non confronta
 *  la famiglia (per un font del progetto `family` è il nome CSS scelto da chi lo dichiara) né il peso esatto: un 400
 *  dichiarato accetta un file più leggero di 550 (un Light come regular è una scelta), un 700 un file da 550 in su. Così
 *  si ferma l'errore che conta, un grassetto dichiarato regular o un corsivo dichiarato dritto, che il browser e
 *  l'og:image userebbero al posto sbagliato. Un font variabile vale per ogni peso del suo asse `wght`, e per entrambi gli
 *  stili se ha un asse `ital` o `slnt`. */
export function faceMismatch(declared: { weight: 400 | 700; style: 'normal' | 'italic' }, tables: FontTables): string | null {
    const id = fontIdentity(tables);
    const axes = fontAxes(tables);
    const problems: string[] = [];
    const pesoOk = axes.wght
        ? declared.weight >= axes.wght[0] && declared.weight <= axes.wght[1]
        : (declared.weight === 700) === (id.weight >= 550);
    if (!pesoOk) {
        problems.push(axes.wght
            ? `il suo asse wght va da ${axes.wght[0]} a ${axes.wght[1]}, non comprende ${declared.weight}`
            : `pesa ${id.weight}, dichiarato ${declared.weight}`);
    }
    const italic = declared.style === 'italic';
    if (!axes.inclinabile && id.italic !== italic) problems.push(id.italic ? 'è corsivo, dichiarato normale' : 'è dritto, dichiarato corsivo');
    return problems.length > 0 ? problems.join('; ') : null;
}
