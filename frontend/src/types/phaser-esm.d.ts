/**
 * La build ESM di Phaser, con gli stessi tipi del pacchetto.
 *
 * `import('phaser')` nel browser risolve la build UMD (campo `browser` del package.json): in produzione
 * l'ottimizzatore dei chunk la lascia senza export e `P.Game` diventa `undefined` (canvas vuoto, solo in prod).
 * La build ESM ha export veri e non passa dall'interop CommonJS.
 */
declare module 'phaser/dist/phaser.esm.js' {
    const Phaser: typeof import('phaser');
    export = Phaser;
}
