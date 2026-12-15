/** Un valore calcolato e tenuto in memoria per `ttlMs`, con tre garanzie che sitemap, llms.txt e catalogo dinamico
 *  vogliono tutti:
 *  - un calcolo solo per volta, condiviso dalle richieste in corso (anche a cache spenta: `enabled` falso);
 *  - `invalidate()` vale anche per i calcoli già partiti: finiscono a chi li aspettava, ma non entrano in cache, altrimenti
 *    riporterebbero i dati di prima per tutto il TTL;
 *  - con `staleOnError` un calcolo fallito restituisce il valore scaduto, se c'è (un crawler rilegge al giro successivo),
 *    invece dell'errore, che finisce nel log col nome `label`.
 *  In memoria del processo: in un cluster multi-nodo `invalidate` pulisce solo il nodo che la riceve, gli altri tengono
 *  il valore fino al TTL. */
export interface RevalidatingCache<T> {
    get(): Promise<T>;
    invalidate(): void;
}

export function createRevalidatingCache<T>(
    compute: () => Promise<T>,
    options: { ttlMs: number; enabled: () => boolean; staleOnError?: boolean; label: string },
): RevalidatingCache<T> {
    let cached: { value: T; expiresAt: number } | null = null;
    let inFlight: Promise<T> | null = null;
    let generation = 0;

    return {
        async get(): Promise<T> {
            // Letto a ogni richiesta, non alla creazione: tiene il modulo disaccoppiato dall'ordine di inizializzazione.
            const enabled = options.enabled();
            const now = Date.now();
            if (enabled && cached && cached.expiresAt > now) return cached.value;

            const startedAt = generation;
            try {
                if (!inFlight) {
                    // Si azzera solo se è ancora lei: dopo un `invalidate` al suo posto può esserci già il calcolo nuovo.
                    const job: Promise<T> = compute().finally(() => { if (inFlight === job) inFlight = null; });
                    inFlight = job;
                }
                const value = await inFlight;
                if (enabled && startedAt === generation) cached = { value, expiresAt: now + options.ttlMs };
                return value;
            } catch (err) {
                if (!options.staleOnError) throw err;
                console.error(`[${options.label}] generazione fallita:`, err);
                // A cache spenta non c'è mai un valore da cui ripiegare, per costruzione.
                if (cached) return cached.value;
                throw err;
            }
        },
        invalidate(): void {
            generation++;
            cached = null;
            inFlight = null;
        },
    };
}
