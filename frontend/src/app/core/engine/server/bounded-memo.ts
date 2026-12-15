/** Memorie piccole del server, limitate per costruzione: chi le riempie è spesso il traffico (id inventati, host scanditi,
 *  payload forgiati), e una mappa senza tetto crescerebbe quanto vuole lui. */

/** Chiavi ricordate per `ttlMs`, al più `max`: oltre, esce la più vecchia. Una chiave ricordata di nuovo torna in fondo
 *  alla fila e riparte dal suo `ttlMs`. */
export class BoundedTtlSet {
    private readonly expiries = new Map<string, number>();

    constructor(private readonly ttlMs: number, private readonly max: number) { }

    /** La chiave è ricordata e non è scaduta (una scaduta si dimentica qui). */
    has(key: string): boolean {
        const expiresAt = this.expiries.get(key);
        if (expiresAt === undefined) return false;
        if (expiresAt > Date.now()) return true;
        this.expiries.delete(key);
        return false;
    }

    remember(key: string): void {
        this.expiries.delete(key);
        this.expiries.set(key, Date.now() + this.ttlMs);
        if (this.expiries.size > this.max) this.expiries.delete(this.expiries.keys().next().value!);
    }

    forget(key: string): void {
        this.expiries.delete(key);
    }
}

/** Un avviso nel log per chiave e per processo, al più `limit` chiavi: una raffica di richieste uguali (un crawler, uno
 *  scanner) lascia una riga sola, e una di richieste tutte diverse non riempie né la memoria né il log. */
export function createWarnOnce(limit = 100): (key: string, message: string) => void {
    const seen = new Set<string>();
    return (key, message) => {
        if (seen.has(key) || seen.size >= limit) return;
        seen.add(key);
        console.warn(message);
    };
}
