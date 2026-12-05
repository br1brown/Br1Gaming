// Copie TTF dei font WOFF/WOFF2 del progetto, per le og:image. Lanciato da docker-entrypoint.sh a ogni avvio.
//
// sharp disegna le og:image con un FreeType suo, che non apre WOFF né WOFF2: un font del progetto solo in quei formati
// finirebbe disegnato in un font di sistema. Qui se ne scrive una copia TTF in una cartella che fontconfig conosce
// (FONTS_TTF_DIR, nel Dockerfile), così l'immagine usa il font del sito. Il sito continua a servire i file originali.
//
// Uso: node fonts-to-ttf.mjs <cartella dei font> <cartella delle copie>
// WOFF2 con `woff2_decompress` (pacchetto Alpine `woff2`); WOFF qui sotto: tabelle zlib rimesse in un sfnt.
// Un font che non si converte resta com'è, con una riga nel log: l'avvio non si ferma mai per un font.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { inflateSync } from 'node:zlib';

const [srcDir, dstDir] = process.argv.slice(2);
if (!srcDir || !dstDir) {
    console.error('[fonts-to-ttf] uso: node fonts-to-ttf.mjs <cartella dei font> <cartella delle copie>');
    process.exit(0);
}

/** Tetto ai byte di un font decompresso: un font vero sta molto sotto, un file anomalo non riempie la memoria. */
const MAX_FONT_BYTES = 32 * 1024 * 1024;

/** Firma dei primi 4 byte: il contenuto, non l'estensione, dice se è un formato web. */
function signature(path) {
    const head = readFileSync(path).subarray(0, 4);
    return head.length === 4 ? head.toString('latin1') : '';
}

/** Somma di controllo di una tabella sfnt: somma degli uint32 big-endian, ultimo blocco completato con zeri. */
function checksum(buf) {
    let sum = 0;
    const padded = buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4))]) : buf;
    for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
    return sum;
}

/** WOFF 1.0 → sfnt (TTF o OTF): stessa tabella, decompressa se compressa, e l'intestazione sfnt rifatta. */
function woffToSfnt(woff) {
    if (woff.length < 44) throw new Error('intestazione WOFF troncata');
    const flavor = woff.readUInt32BE(4);
    const numTables = woff.readUInt16BE(12);
    if (numTables === 0 || 44 + numTables * 20 > woff.length) throw new Error('directory delle tabelle non valida');
    const tables = [];
    let total = 12 + numTables * 16;
    for (let i = 0; i < numTables; i++) {
        const e = 44 + i * 20;
        const tag = woff.toString('latin1', e, e + 4);
        const offset = woff.readUInt32BE(e + 4);
        const compLength = woff.readUInt32BE(e + 8);
        const origLength = woff.readUInt32BE(e + 12);
        if (offset + compLength > woff.length || origLength > MAX_FONT_BYTES) throw new Error(`tabella ${tag} fuori dal file`);
        const raw = woff.subarray(offset, offset + compLength);
        const data = compLength < origLength ? inflateSync(raw, { maxOutputLength: origLength }) : Buffer.from(raw);
        if (data.length !== origLength) throw new Error(`tabella ${tag}: lunghezza decompressa ${data.length} invece di ${origLength}`);
        tables.push({ tag, data });
        total += (origLength + 3) & ~3;
        if (total > MAX_FONT_BYTES) throw new Error('font oltre il tetto di 32 MB');
    }
    tables.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));

    const out = Buffer.alloc(total);
    const entrySelector = Math.floor(Math.log2(numTables));
    const searchRange = 2 ** entrySelector * 16;
    out.writeUInt32BE(flavor, 0);
    out.writeUInt16BE(numTables, 4);
    out.writeUInt16BE(searchRange, 6);
    out.writeUInt16BE(entrySelector, 8);
    out.writeUInt16BE(numTables * 16 - searchRange, 10);
    let offset = 12 + numTables * 16;
    let headOffset = -1;
    tables.forEach(({ tag, data }, i) => {
        if (tag === 'head' && data.length >= 12) { data.writeUInt32BE(0, 8); headOffset = offset; }   // checkSumAdjustment ricalcolato sotto
        const r = 12 + i * 16;
        out.write(tag, r, 4, 'latin1');
        out.writeUInt32BE(checksum(data), r + 4);
        out.writeUInt32BE(offset, r + 8);
        out.writeUInt32BE(data.length, r + 12);
        data.copy(out, offset);
        offset += (data.length + 3) & ~3;
    });
    if (headOffset >= 0) out.writeUInt32BE((0xb1b0afba - checksum(out)) >>> 0, headOffset + 8);
    return out;
}

let files = [];
try {
    files = readdirSync(srcDir).filter(name => statSync(join(srcDir, name)).isFile());
} catch {
    process.exit(0);   // nessuna cartella dei font: niente da convertire
}
mkdirSync(dstDir, { recursive: true });

const stem = name => basename(name, extname(name));
// Un TTF/OTF con lo stesso nome c'è già (messo dal progetto): la copia sarebbe un doppione.
const drawable = new Set(files.filter(name => {
    const sig = signature(join(srcDir, name));
    return sig !== 'wOFF' && sig !== 'wOF2' && sig.length === 4;
}).map(stem));

for (const name of files) {
    const src = join(srcDir, name);
    const sig = signature(src);
    if (sig !== 'wOFF' && sig !== 'wOF2') continue;
    if (drawable.has(stem(name))) continue;
    const dst = join(dstDir, `${stem(name)}.ttf`);
    try {
        if (sig === 'wOFF') {
            writeFileSync(dst, woffToSfnt(readFileSync(src)));
        } else {
            // woff2_decompress scrive accanto all'ingresso, cambiando l'estensione in .ttf: si lavora su una copia.
            const tmp = join(dstDir, `${stem(name)}.woff2`);
            copyFileSync(src, tmp);
            try {
                execFileSync('woff2_decompress', [tmp], { stdio: ['ignore', 'ignore', 'pipe'] });
            } finally {
                rmSync(tmp, { force: true });
            }
            if (!existsSync(dst)) throw new Error('woff2_decompress non ha scritto il file');
        }
        console.log(`[fonts-to-ttf] ${name} → ${dst}`);
    } catch (err) {
        rmSync(dst, { force: true });
        console.warn(`[fonts-to-ttf] ${name}: non convertito, nelle og:image resta il font di ripiego: ${err.message}`);
    }
}
