import { Injectable, inject } from '@angular/core';

/** Contatori degli id per prefisso, uno per applicazione: in SSR ogni richiesta ha il suo injector radice e riparte da zero, come il browser. */
@Injectable({ providedIn: 'root' })
class UniqueIds {
    private readonly next = new Map<string, number>();

    take(prefix: string): string {
        const n = this.next.get(prefix) ?? 0;
        this.next.set(prefix, n + 1);
        return `${prefix}-${n}`;
    }
}

/** Id unico nella pagina (`<prefix>-<n>`), per `aria-controls`, `for`, `aria-describedby`: SSR e browser danno lo
 *  stesso id quando i componenti con quel prefisso nascono nello stesso ordine. Da chiamare in un injection context. */
export function injectUniqueId(prefix: string): string {
    return inject(UniqueIds).take(prefix);
}
