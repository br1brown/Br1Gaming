import { readdir, rename, stat, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { availableParallelism } from 'node:os';
import { randomUUID } from 'node:crypto';
import { cacheDir } from './server-paths';
import { fileExists } from './fs-utils';
import { recordCacheHit, recordCacheMiss } from './image-cache-metrics';

/** Cap massimo della cache immagini su disco (MB → byte). Oltre questa soglia lo sweep
 *  LRU elimina i file meno recenti. Configurabile via IMAGE_CACHE_MAX_MB (default 500). */
const _cacheMaxMb = Number(process.env['IMAGE_CACHE_MAX_MB']);
export const CACHE_MAX_BYTES = (Number.isFinite(_cacheMaxMb) && _cacheMaxMb > 0 ? _cacheMaxMb : 500) * 1024 * 1024;

/** Intervallo dello sweep periodico della cache (6 ore). */
export const CACHE_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Job di generazione miniature attualmente in volo: richieste concorrenti per la stessa chiave
 *  riusano la stessa Promise invece di rilanciare sharp. Condiviso tra le rotte cdn-asset e og-preview. */
const inProgress = new Map<string, Promise<void>>();

/** Tetto di job sharp eseguiti contemporaneamente. La dedup (inProgress) evita il lavoro
 *  duplicato sulla STESSA chiave; questo semaforo limita invece il numero di chiavi DIVERSE
 *  elaborate insieme, così una raffica di richieste con id/width differenti non fa esplodere
 *  CPU e RAM (ogni decode/resize alloca il bitmap in memoria). Configurabile via IMAGE_JOBS_MAX. */
const _maxJobs = Number(process.env['IMAGE_JOBS_MAX']);
const IMAGE_JOBS_MAX = Number.isFinite(_maxJobs) && _maxJobs > 0
    ? Math.floor(_maxJobs)
    : Math.max(2, availableParallelism());

let _activeJobs = 0;
const _jobQueue: Array<() => void> = [];

/** Acquisisce uno slot: se ce n'è uno libero parte subito, altrimenti aspetta in coda. */
function acquireJobSlot(): Promise<void> {
    if (_activeJobs < IMAGE_JOBS_MAX) {
        _activeJobs++;
        return Promise.resolve();
    }
    return new Promise<void>((resolve) => _jobQueue.push(resolve));
}

/** Rilascia lo slot. Se c'è un'attesa in coda gli passa lo slot direttamente (handoff,
 *  _activeJobs invariato) invece di decrementare e farlo ri-controllare: così si evita
 *  la finestra in cui un nuovo arrivo si infila e supera il limite. */
function releaseJobSlot(): void {
    const next = _jobQueue.shift();
    if (next) next();
    else _activeJobs--;
}

/**
 * Esegue un job di image processing rispettando il tetto di concorrenza IMAGE_JOBS_MAX.
 * Le richieste in eccesso aspettano in coda invece di lanciare tutte insieme operazioni
 * sharp che saturerebbero CPU e memoria. Lo slot viene sempre rilasciato (anche su errore).
 */
async function runImageJob<T>(task: () => Promise<T>): Promise<T> {
    await acquireJobSlot();
    try {
        return await task();
    } finally {
        releaseJobSlot();
    }
}

/**
 * Garantisce che `cacheFile` (nella cache, chiave `cacheKey`) sia completo su disco, e conta hit e miss.
 * Prima i job in corso (un file che un job sta ancora scrivendo non si serve), poi il disco, altrimenti un
 * job nuovo sotto il tetto IMAGE_JOBS_MAX: `write` scrive su un file temporaneo con la stessa estensione,
 * rinominato sul nome finale solo a scrittura riuscita (rename atomico) e cancellato se il job fallisce.
 * Lancia se il job fallisce.
 */
export async function ensureCachedImage(cacheFile: string, cacheKey: string, write: (tmpFile: string) => Promise<unknown>): Promise<void> {
    let job = inProgress.get(cacheKey);
    if (!job) {
        if (await fileExists(cacheFile)) { recordCacheHit(); return; }
        // Durante l'attesa del disco un'altra richiesta può aver avviato lo stesso job.
        job = inProgress.get(cacheKey);
    }
    recordCacheMiss();
    if (!job) {
        const tmpFile = join(dirname(cacheFile), `.tmp-${randomUUID()}-${basename(cacheFile)}`);
        job = runImageJob(async () => {
            try {
                await write(tmpFile);
                await rename(tmpFile, cacheFile);
            } catch (err) {
                await unlink(tmpFile).catch(() => { /* mai creato, o già tolto */ });
                throw err;
            }
        }).finally(() => inProgress.delete(cacheKey));
        inProgress.set(cacheKey, job);
    }
    await job;
}

/** Sweep LRU della cache immagini: se supera CACHE_MAX_BYTES, elimina i file meno recenti (per
 *  mtime) finché scende sotto il 90% del cap (margine che evita di ri-sweepare a ogni file
 *  aggiunto). mtime è rinfrescato ad ogni hit (`AssetHandler.serveImage`), quindi sopravvivono i
 *  file davvero usati; le copie di un sorgente poi cambiato (impronta vecchia nel nome) non le
 *  chiede più nessuno e sono le prime a uscire. Interamente asincrono (fs/promises): non blocca l'event loop. */
export async function pruneImageCache(): Promise<void> {
    try {
        // Il segno di versione `.build` resta; i temporanei `.tmp-*` rimasti da un crash contano e si eliminano come gli altri.
        const names = (await readdir(cacheDir)).filter(name => name !== '.build');
        const stats = await Promise.all(names.map(async (name) => {
            const full = join(cacheDir, name);
            try {
                const st = await stat(full);
                return st.isFile() ? { full, size: st.size, mtime: st.mtimeMs } : null;
            } catch { return null; }
        }));
        const entries = stats.filter((e): e is { full: string; size: number; mtime: number } => e !== null);

        let total = entries.reduce((sum, e) => sum + e.size, 0);
        if (total <= CACHE_MAX_BYTES) return;

        const target = CACHE_MAX_BYTES * 0.9;
        entries.sort((a, b) => a.mtime - b.mtime); // meno recenti per primi

        for (const e of entries) {
            if (total <= target) break;
            try { await unlink(e.full); total -= e.size; } catch { /* già rimosso da un'altra istanza */ }
        }
    } catch (err) {
        console.error('[cache-prune]', err);
    }
}

/** Toglie dalla cache le copie i cui nomi iniziano con `prefix` (le miniature di un blob cancellato):
 *  un contenuto tolto dal backend non resta sul disco del Node fino allo sweep. */
export async function dropCachedImages(prefix: string): Promise<void> {
    try {
        const names = (await readdir(cacheDir)).filter(name => name.startsWith(prefix));
        await Promise.all(names.map(name => unlink(join(cacheDir, name)).catch(() => { /* già tolto */ })));
    } catch (err) {
        console.error('[cache-drop]', err);
    }
}
