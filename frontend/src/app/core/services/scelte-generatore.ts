import type { GeneratorInfo } from '../dto/generator.dto';

/**
 * Opzioni che non scelgono niente («Nessuno» per l'ascendente, «Qualsiasi» per la piattaforma): non
 * dicono nulla del testo, quindi non diventano un'etichetta.
 */
const OPZIONI_NEUTRE = new Set(['nessuno', 'qualsiasi']);

/**
 * Le scelte con cui è nato un testo, da mostrare accanto a lui: «Tono: Informale» per le varianti
 * (nell'ordine del generatore), il testo scritto fra caporali per i campi. Chiavi o opzioni che il
 * generatore non conosce più (un'opzione tolta dopo il salvataggio) si saltano.
 */
export function etichetteScelte(generatore: GeneratorInfo | undefined, scelte: Record<string, string> | null | undefined): string[] {
    if (!generatore || !scelte) return [];
    const etichette: string[] = [];
    for (const v of generatore.variants ?? []) {
        const chiave = scelte[v.key];
        if (!chiave || OPZIONI_NEUTRE.has(chiave)) continue;
        const opzione = v.options.find(o => o.key === chiave);
        if (opzione) etichette.push(`${v.label}: ${opzione.label}`);
    }
    for (const campo of generatore.textFields ?? []) {
        const scritto = scelte[campo.key];
        if (scritto) etichette.push(`«${scritto}»`);
    }
    return etichette;
}

/** Che cosa si può scegliere, dalle etichette di varianti e campi (iniziale minuscola, punto di domanda
 *  tolto): «tono», «rapporto», «che cosa salti». Vuoto per un generatore senza scelte. */
export function vociScelte(generatore: GeneratorInfo | undefined): string[] {
    return [...(generatore?.variants ?? []).map(v => v.label), ...(generatore?.textFields ?? []).map(f => f.label)]
        .map(l => l.replace(/\?\s*$/, '').trim())
        .filter(l => l.length > 0)
        .map(l => l.charAt(0).toLocaleLowerCase() + l.slice(1));
}

/**
 * Le scelte che valgono ancora per il generatore, come query param della sua pagina: solo varianti e
 * opzioni che esistono e campi che ha. Serve a «Rifallo con queste scelte».
 */
export function scelteValide(generatore: GeneratorInfo | undefined, scelte: Record<string, string> | null | undefined): Record<string, string> {
    const valide: Record<string, string> = {};
    if (!generatore || !scelte) return valide;
    for (const v of generatore.variants ?? [])
        if (scelte[v.key] && v.options.some(o => o.key === scelte[v.key])) valide[v.key] = scelte[v.key];
    for (const campo of generatore.textFields ?? [])
        if (scelte[campo.key]) valide[campo.key] = scelte[campo.key];
    return valide;
}
