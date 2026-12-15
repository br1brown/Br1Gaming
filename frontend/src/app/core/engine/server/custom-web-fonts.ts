import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { FONT_SUBSETS, type CustomFont, type FontSubset } from '../font-system';
import { subsetSfnt, toSfnt } from './font-subset';
import { faceMismatch, fontIdentity, readTables } from './sfnt-tables';
import { contentFingerprint } from './asset-fingerprint';

/** I font del progetto (`fonts/`) al browser in WOFF2, come i `SystemFont`.
 *
 *  I `SystemFont` li converte `generate:statics` nel build. I font del progetto no: arrivano col volume `fonts/` quando
 *  il container parte, e un progetto ci mette quello che ha, spesso un TTF o un OTF, il doppio o il triplo di un WOFF2.
 *  Il server fa all'avvio quello che `generate:statics` fa per i `SystemFont`: taglia ogni faccia nei sottoinsiemi di
 *  `FONT_SUBSETS` (`font-subset.ts`) e li comprime in WOFF2, in un worker (l'encoder WebAssembly tiene occupato il thread
 *  per qualche secondo, e il thread principale deve continuare a rispondere). Il risultato resta in memoria e nella
 *  cache delle immagini (`font-<impronta>-<sottoinsieme>.woff2`, `cache` di `prepareCustomWebFonts`): un riavvio con gli
 *  stessi file non riconverte. Vale per ogni formato, WOFF2 compreso: anche un WOFF2 si taglia.
 *
 *  Ogni file convertito è riletto e confrontato con l'originale (stessa famiglia, peso e stile) e con la faccia dichiarata
 *  (`faceMismatch`): se non torna si serve l'originale e lo si scrive nel log, come se la conversione non ci fosse.
 *  Una richiesta che arriva prima della fine aspetta la sua faccia; se la conversione fallisce, riceve l'originale.
 *  L'`@font-face` dichiara `format("woff2")`: il browser riconosce comunque il formato dai byte, e l'originale servito
 *  in caso d'errore si carica lo stesso. */

/** Esito per un file: un WOFF2 per sottoinsieme, o `null` = si serve il file originale. */
const converted = new Map<string, Promise<Map<FontSubset, Buffer> | null>>();

/** La fila delle conversioni: una faccia dopo l'altra (vedi `prepareCustomWebFonts`). */
let queue: Promise<unknown> = Promise.resolve();
/** Dove tenere le copie convertite fra un riavvio e l'altro: la cache delle immagini (`server-paths.ts`). */
let cacheDir: string | null = null;
/** Le funzioni OpenType in più da tenere nel taglio (`font.stile`, `fontFeatures`). */
let extraFeatures: readonly string[] = [];
let worker: Worker | null = null;
let pending = 0;
let nextId = 0;
const waiting = new Map<number, { resolve: (out: Buffer) => void; reject: (err: unknown) => void }>();

/** Il worker che comprime: uno solo, creato alla prima faccia e chiuso quando non ha più lavoro (l'encoder tiene
 *  memoria, e serve solo all'avvio). Codice inline (`eval`): niente file in più da portare nel bundle del server. */
function compressInWorker(data: Buffer): Promise<Buffer> {
    if (!worker) {
        const encoderPath = createRequire(import.meta.url).resolve('wawoff2');
        worker = new Worker(`
            const { parentPort, workerData } = require('node:worker_threads');
            const encoder = require(workerData.encoderPath);
            let queue = Promise.resolve(); // una compressione alla volta: l'encoder ha una memoria sola
            parentPort.on('message', ({ id, data }) => {
                queue = queue.then(async () => {
                    try { const out = await encoder.compress(data); parentPort.postMessage({ id, out }); }
                    catch (err) { parentPort.postMessage({ id, error: String(err && err.message || err) }); }
                });
            });`, { eval: true, workerData: { encoderPath } });
        worker.on('message', ({ id, out, error }: { id: number; out?: Uint8Array; error?: string }) => {
            const entry = waiting.get(id);
            waiting.delete(id);
            if (error || !out) entry?.reject(new Error(error ?? 'nessun risultato'));
            else entry?.resolve(Buffer.from(out));
            // Chiuso quando resta senza lavoro per qualche secondo: le facce arrivano in fila, una dopo l'altra.
            if (--pending === 0) setTimeout(() => { if (pending === 0 && worker) { void worker.terminate(); worker = null; } }, 5_000).unref();
        });
        worker.on('error', err => {
            for (const entry of waiting.values()) entry.reject(err);
            waiting.clear();
            pending = 0;
            worker = null;
        });
    }
    const id = nextId++;
    pending++;
    return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        worker!.postMessage({ id, data });
    });
}

/** Taglia una faccia nei sottoinsiemi di `FONT_SUBSETS` e li converte in WOFF2, o li riprende dalla cache su disco.
 *  `null` se il file è illeggibile o se un sottoinsieme non è lo stesso font (con una riga nel log). Il taglio (HarfBuzz)
 *  è questione di millisecondi e resta sul thread principale; la compressione va nel worker. */
async function convert(path: string, face: CustomFont['faces'][number], label: string): Promise<Map<FontSubset, Buffer> | null> {
    let original: Buffer;
    try { original = readFileSync(path); } catch { return null; }

    // L'impronta comprende le funzioni in più: cambiarle nel design system ritaglia, invece di servire la copia vecchia.
    const hash = contentFingerprint(Buffer.concat([original, Buffer.from(extraFeatures.join(','))]), 32);
    const cachedFile = (subset: FontSubset) => cacheDir ? join(cacheDir, `font-${hash}-${subset}.woff2`) : null;
    const out = new Map<FontSubset, Buffer>();
    try {
        for (const subset of FONT_SUBSETS) {
            const file = cachedFile(subset);
            if (file && existsSync(file)) out.set(subset, readFileSync(file));
        }
        if (out.size === FONT_SUBSETS.length) return out;
    } catch { /* si riconverte */ }

    try {
        const sfnt = await toSfnt(original);
        const before = fontIdentity(readTables(sfnt));
        for (const subset of FONT_SUBSETS) {
            const woff2 = await compressInWorker(subsetSfnt(sfnt, subset, extraFeatures));
            const tables = readTables(woff2);
            const after = fontIdentity(tables);
            const mismatch = faceMismatch(face, tables);
            if (before.family !== after.family || before.weight !== after.weight || before.italic !== after.italic || mismatch) {
                console.warn(`[fonts] ${label}: il WOFF2 (${subset}) non è lo stesso font (${mismatch ?? `«${after.family}» ${after.weight}`}), si serve l'originale`);
                return null;
            }
            out.set(subset, woff2);
            const file = cachedFile(subset);
            if (file) try {
                const tmp = `${file}.tmp-${process.pid}`;
                writeFileSync(tmp, woff2);
                renameSync(tmp, file);
            } catch { /* la cache è facoltativa: resta in memoria */ }
        }
        return out;
    } catch (err) {
        console.warn(`[fonts] ${label}: conversione in WOFF2 non riuscita (${(err as Error).message}), si serve l'originale`);
        return null;
    }
}

/** Avvia, in sottofondo, la conversione delle facce dei font del progetto che hanno un file. Da chiamare all'avvio,
 *  dopo il controllo delle facce. Le facce sono in fila: una dopo l'altra, nello stesso worker. */
export function prepareCustomWebFonts(fonts: readonly CustomFont[], facePath: (file: string) => string, cache: string, features: readonly string[] = []): void {
    cacheDir = cache;
    extraFeatures = features;
    const started = Date.now();
    const jobs: Promise<unknown>[] = [];
    // In fila davvero, una faccia dopo l'altra: i moduli WebAssembly (decompressione WOFF2, taglio) hanno una memoria
    // sola, e due conversioni intrecciate si sovrascriverebbero i risultati.
    for (const font of fonts) {
        for (const face of font.faces) {
            const path = facePath(face.file);
            if (converted.has(path) || !existsSync(path)) continue;
            const job = queue.then(() => convert(path, face, `${font.key} (${face.file})`));
            queue = job;
            converted.set(path, job);
            jobs.push(job);
        }
    }
    if (jobs.length === 0) return;
    void Promise.all(jobs).then(results => {
        const done = results.filter(Boolean).length;
        if (done > 0) console.log(`[fonts] font del progetto per il browser: ${done} file tagliati e in WOFF2 in ${Date.now() - started} ms`);
    });
}

/** Il WOFF2 di un sottoinsieme di una faccia del progetto, quando c'è (aspetta la conversione in corso); `null` =
 *  servire il file originale, intero: il browser ne usa comunque solo i caratteri del suo `unicode-range`. */
export async function customWebFont(path: string, subset: FontSubset, face: CustomFont['faces'][number], label: string, features: readonly string[] = []): Promise<Buffer | null> {
    // Senza `prepareCustomWebFonts` (il dev server non passa dall'avvio di server.ts) la faccia si prepara alla prima
    // richiesta, nella stessa fila.
    if (!converted.has(path)) {
        extraFeatures = features;
        const job = queue.then(() => convert(path, face, label));
        queue = job;
        converted.set(path, job);
    }
    return (await converted.get(path))?.get(subset) ?? null;
}
