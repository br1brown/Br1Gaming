import type * as PhaserT from 'phaser';

/**
 * Phaser caricato a parte (fuori dal bundle iniziale e dal server), dalla build ESM: quella UMD che
 * `import('phaser')` risolverebbe arriva in produzione senza export (vedi `types/phaser-esm.d.ts`).
 * Un modulo senza `Game` è un errore esplicito, non un canvas vuoto.
 */
export async function loadPhaser(): Promise<typeof PhaserT> {
    const P = await import('phaser/dist/phaser.esm.js');
    if (typeof P.Game !== 'function') throw new Error('Phaser caricato senza export: build non valida');
    return P;
}
