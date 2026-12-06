/** I file dei `SystemFont` dichiarati dal design system, per `generate:statics`. Due passi:
 *
 *  1. **Gli originali anche fuori dal container** (`ensureSystemFontSources`). Nel container i pacchetti Alpine li ha
 *     installati il Dockerfile e non c'è niente da fare. Fuori (sviluppo, CI senza Docker) scarica dal mirror di Alpine
 *     gli stessi pacchetti (`SYSTEM_FONTS[…].pacchetto`, più quello delle emoji) della versione di Alpine fissata nel
 *     Dockerfile (`ARG NODE_IMAGE`), ne estrae `usr/share/fonts/` nella cache di `system-font-paths.ts` e ne verifica
 *     l'identità come il build dell'immagine: in sviluppo sito e og:image usano gli stessi file della produzione.
 *     Senza rete è un avviso, non un errore: il sito parte e il browser usa la sua famiglia generica.
 *  2. **I WOFF2 per il browser** (`buildWebFonts`). Ogni faccia dichiarata, tagliata nei sottoinsiemi di caratteri di
 *     `FONT_SUBSETS` (`server/font-subset.ts`, HarfBuzz) e convertita in WOFF2 (l'encoder di Google, `wawoff2`; tutti e
 *     due in WebAssembly, nessun binario nativo), in `fonts-web/<key>/<indice>-<sottoinsieme>.woff2`, che `/cdn-cgi/font`
 *     serve. Ogni file è riletto e confrontato con la dichiarazione (famiglia, peso, stile): un taglio o una conversione
 *     che cambia font ferma il build. Riconvertita solo se il file d'origine cambia (impronta in `manifest.json`); le facce dei
 *     font non più dichiarati spariscono. Le og:image restano sugli originali: il canvas non ha bisogno del WOFF2. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { EMOJI_FONT_FILE, EMOJI_FONT_PACKAGE, FONT_SUBSETS, SYSTEM_FONTS, type SystemFont } from '../../font-system';
import { subsetSfnt } from '../../server/font-subset';
import { fontIdentity, readTables } from '../../server/sfnt-tables';
import { systemFontCacheDir, systemFontSource, webFontFile, webFontsDir } from '../../server/system-font-paths';

const MIRROR = 'https://dl-cdn.alpinelinux.org/alpine';
const REPOSITORIES = ['main', 'community'];
/** I pacchetti di font non dipendono dall'architettura: x86_64 vale per ogni macchina di sviluppo. */
const ARCH = 'x86_64';
const FONTS_PREFIX = 'usr/share/fonts/';

/** Una faccia attesa: il file del catalogo e ciò che deve essere. */
interface ExpectedFace {
    file: string;
    family: string;
    weight: number;
    italic: boolean;
    pacchetto: string;
}

function expectedFaces(fonts: readonly SystemFont[]): ExpectedFace[] {
    return [
        ...fonts.flatMap(key => SYSTEM_FONTS[key].faces.map(face => ({
            file: face.file, family: SYSTEM_FONTS[key].family, weight: face.weight, italic: face.style === 'italic',
            pacchetto: SYSTEM_FONTS[key].pacchetto,
        }))),
        { file: EMOJI_FONT_FILE, family: 'Noto Color Emoji', weight: 400, italic: false, pacchetto: EMOJI_FONT_PACKAGE },
    ];
}

/** Il ramo di Alpine dell'immagine (`3.25`), da `ARG NODE_IMAGE=node:<versione>-alpine<ramo>` del Dockerfile: una sola
 *  dichiarazione, letta da chi costruisce l'immagine e da chi scarica i pacchetti in sviluppo. */
export function alpineBranch(root: string): string {
    const dockerfile = readFileSync(join(root, 'Dockerfile'), 'utf8');
    const match = /^ARG NODE_IMAGE=node:[\w.-]*?-alpine(\d+\.\d+)\s*$/m.exec(dockerfile);
    if (!match) throw new Error('[fonts] il Dockerfile non dichiara `ARG NODE_IMAGE=node:<versione>-alpine<ramo>` (es. node:24-alpine3.25)');
    return match[1];
}

/** Le voci di un archivio tar (anche più archivi concatenati, come in un .apk): nome e contenuto dei file regolari. */
function* tarFiles(buf: Buffer): Generator<{ name: string; data: Buffer }> {
    const field = (from: number, to: number, block: Buffer) => block.subarray(from, to).toString('utf8').replace(/\0[\s\S]*$/, '');
    let longName: string | null = null;
    for (let offset = 0; offset + 512 <= buf.length;) {
        const header = buf.subarray(offset, offset + 512);
        if (header.every(byte => byte === 0)) { offset += 512; continue; }
        const size = parseInt(field(124, 136, header).trim() || '0', 8);
        const type = String.fromCharCode(header[156] || 0x30);
        const data = buf.subarray(offset + 512, offset + 512 + size);
        offset += 512 + Math.ceil(size / 512) * 512;
        if (type === 'L') { longName = data.toString('utf8').replace(/\0[\s\S]*$/, ''); continue; }
        const prefix = field(345, 500, header);
        const name = longName ?? (prefix ? `${prefix}/${field(0, 100, header)}` : field(0, 100, header));
        longName = null;
        if (type === '0' || type === '\0') yield { name, data };
    }
}

async function download(url: string): Promise<Buffer> {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
}

/** `nome → URL del .apk` dagli indici dei repository di `branch`. */
async function packageUrls(branch: string, names: ReadonlySet<string>): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    await Promise.all(REPOSITORIES.map(async repo => {
        const base = `${MIRROR}/v${branch}/${repo}/${ARCH}`;
        for (const { name, data } of tarFiles(gunzipSync(await download(`${base}/APKINDEX.tar.gz`)))) {
            if (name !== 'APKINDEX') continue;
            for (const record of data.toString('utf8').split('\n\n')) {
                const fields = new Map(record.split('\n').filter(line => line[1] === ':').map(line => [line[0], line.slice(2)]));
                const pkg = fields.get('P'), version = fields.get('V');
                if (pkg && version && names.has(pkg)) urls.set(pkg, `${base}/${pkg}-${version}.apk`);
            }
        }
    }));
    return urls;
}

/** Fuori dal container, porta nella cache di sviluppo gli originali delle facce di `fonts` (e del font emoji) che non
 *  sono installati, scaricando i loro pacchetti Alpine. Restituisce gli avvisi: niente rete, un pacchetto sparito, un
 *  file che non è il font dichiarato (tolto dalla cache, così non viene usato). Nel container non fa niente. */
export async function ensureSystemFontSources(fonts: readonly SystemFont[], root: string): Promise<string[]> {
    const faces = expectedFaces(fonts);
    if (faces.every(face => existsSync(face.file))) return [];

    const cache = systemFontCacheDir(root);
    const branch = alpineBranch(root);
    const marker = join(cache, 'alpine-release');
    // Un'altra versione di Alpine può avere altri file: la cache si rifà da capo.
    if (existsSync(cache) && (!existsSync(marker) || readFileSync(marker, 'utf8').trim() !== branch)) rmSync(cache, { recursive: true, force: true });

    const missing = faces.filter(face => systemFontSource(face.file, root) === null);
    if (missing.length === 0) return [];
    const packages = new Set(missing.map(face => face.pacchetto));
    const warnings: string[] = [];
    try {
        const urls = await packageUrls(branch, packages);
        await Promise.all([...packages].map(async pkg => {
            const url = urls.get(pkg);
            if (!url) { warnings.push(`pacchetto ${pkg} assente da Alpine ${branch}`); return; }
            for (const { name, data } of tarFiles(gunzipSync(await download(url)))) {
                // I nomi di un tar hanno sempre `/`: normalizzati così anche su Windows, dove `normalize` li girerebbe in `\`.
                const path = posix.normalize(name);
                if (!path.startsWith(FONTS_PREFIX) || path.includes('..')) continue;
                const target = join(cache, path);
                mkdirSync(dirname(target), { recursive: true });
                writeFileSync(target, data);
            }
        }));
        mkdirSync(cache, { recursive: true });
        writeFileSync(marker, `${branch}\n`);
    } catch (err) {
        return [`font del catalogo non scaricati da Alpine ${branch} (${(err as Error).message}): il browser userà la sua famiglia generica`];
    }

    for (const face of missing) {
        const source = systemFontSource(face.file, root);
        if (!source) { warnings.push(`${face.file} non è nel pacchetto ${face.pacchetto} di Alpine ${branch}`); continue; }
        const id = fontIdentity(readTables(readFileSync(source)));
        if (id.family !== face.family || id.weight !== face.weight || id.italic !== face.italic) {
            rmSync(source);
            warnings.push(`${face.file} è «${id.family}» ${id.weight}${id.italic ? ' italic' : ''}, atteso «${face.family}» ${face.weight}${face.italic ? ' italic' : ''}: scartato`);
        }
    }
    return warnings;
}

type Woff2Encoder = { compress(input: Uint8Array): Promise<Uint8Array> };

/** Esito della conversione: facce convertite e riusate, e quelle senza file d'origine (avviso: in sviluppo senza rete). */
export interface WebFontsReport {
    converted: number;
    reused: number;
    unavailable: string[];
}

/** Converte in WOFF2 le facce di `fonts` (vedi la nota di testa). Lancia se un file convertito non è il font dichiarato. */
export async function buildWebFonts(fonts: readonly SystemFont[], root: string, features: readonly string[] = []): Promise<WebFontsReport> {
    const dir = webFontsDir(root);
    const manifestPath = join(dir, 'manifest.json');
    const previous: Record<string, string> = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
    const manifest: Record<string, string> = {};
    const report: WebFontsReport = { converted: 0, reused: 0, unavailable: [] };
    let encoder: Woff2Encoder | null = null;

    for (const key of fonts) {
        const def = SYSTEM_FONTS[key];
        for (const [index, face] of def.faces.entries()) {
            const source = systemFontSource(face.file, root);
            if (!source) { report.unavailable.push(face.file); continue; }
            const original = readFileSync(source);
            // L'impronta comprende le funzioni in più (`font.stile`): cambiarle ritaglia i file.
            const hash = createHash('sha256').update(original).update(features.join(',')).digest('hex');
            const id = `${key}/${index}`;
            const targets = FONT_SUBSETS.map(subset => ({ subset, file: webFontFile(key, index, subset, root) }));
            manifest[id] = hash;
            if (previous[id] === hash && targets.every(t => existsSync(t.file))) { report.reused++; continue; }

            encoder ??= createRequire(__filename)('wawoff2') as Woff2Encoder;
            const italic = face.style === 'italic';
            for (const { subset, file } of targets) {
                const woff2 = Buffer.from(await encoder.compress(subsetSfnt(original, subset, features)));
                const got = fontIdentity(readTables(woff2));
                if (got.family !== def.family || got.weight !== face.weight || got.italic !== italic) {
                    throw new Error(`[fonts] SystemFont.${key} (${face.weight} ${face.style}, ${subset}): il WOFF2 è «${got.family}» ${got.weight}` +
                        `${got.italic ? ' italic' : ''}, atteso «${def.family}» ${face.weight}${italic ? ' italic' : ''}`);
                }
                mkdirSync(dirname(file), { recursive: true });
                writeFileSync(file, woff2);
            }
            report.converted++;
        }
    }

    // Via i file dei font che il design system non dichiara più, o di facce che non esistono più.
    if (existsSync(dir)) {
        for (const key of readdirSync(dir, { withFileTypes: true })) {
            if (!key.isDirectory()) continue;
            for (const file of readdirSync(join(dir, key.name))) {
                const face = /^(\d+)-([a-z]+)\.woff2$/.exec(file);
                const keep = face && `${key.name}/${face[1]}` in manifest && (FONT_SUBSETS as readonly string[]).includes(face[2]);
                if (!keep) rmSync(join(dir, key.name, file));
            }
            if (readdirSync(join(dir, key.name)).length === 0) rmSync(join(dir, key.name), { recursive: true });
        }
    }
    mkdirSync(dir, { recursive: true });
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    return report;
}
