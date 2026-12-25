import { slugify } from './text-fold';

/** Un titolo di un testo Markdown reso in HTML: per un indice della pagina. */
export interface MarkdownHeading {
    /** L'`id` messo sul titolo, da usare in `href="#…"`. */
    id: string;
    /** Il testo del titolo, senza formattazione. */
    text: string;
    /** Il livello, da 1 (`#`) a 6. */
    level: number;
}

const ENTITA: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

/** Il testo di un frammento HTML già ripulito: senza tag, con le entità più comuni rimesse in chiaro. */
function testoDi(html: string): string {
    return html.replace(/<[^>]*>/g, '')
        .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+|#39);/gi, (tutto, nome: string) => {
            if (nome[0] !== '#') return ENTITA[nome.toLowerCase()] ?? tutto;
            const codice = nome[1].toLowerCase() === 'x' ? Number.parseInt(nome.slice(2), 16) : Number.parseInt(nome.slice(1), 10);
            return Number.isFinite(codice) && codice > 0 && codice <= 0x10ffff ? String.fromCodePoint(codice) : tutto;
        })
        .replace(/\s+/g, ' ').trim();
}

/** Dà un `id` a ogni titolo di un HTML GIÀ RIPULITO dal sanitizer (che gli `id` li toglie) e porta i link `href="#ancora"` sul
 *  percorso della pagina: con `<base href="/">` andrebbero alla home. L'`id` è il titolo passato da `slugify`, con `-2`, `-3` ai
 *  doppi: solo lettere minuscole, cifre e trattini, quindi niente del testo entra in un attributo. */
export function addHeadingAnchors(html: string, opts: { path?: string; idPrefix?: string } = {}): { html: string; headings: MarkdownHeading[] } {
    const headings: MarkdownHeading[] = [];
    // `main-content` è già della pagina (il bersaglio di «Vai al contenuto»): un titolo «Main content» diventa `main-content-2`.
    const usati = new Set<string>(['main-content']);
    const prefisso = slugify(opts.idPrefix ?? '', 40);
    let uscita = html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_tutto, livello: string, dentro: string) => {
        const text = testoDi(dentro);
        const base = (prefisso ? `${prefisso}-` : '') + slugify(text, 60, 'sezione');
        // Il suffisso si prova contro gli `id` già dati: «Orari», «Orari», «Orari 2» non danno due volte `orari-2`.
        let id = base;
        for (let n = 2; usati.has(id); n++) id = `${base}-${n}`;
        usati.add(id);
        headings.push({ id, text, level: Number(livello) });
        return `<h${livello} id="${id}">${dentro}</h${livello}>`;
    });
    if (opts.path !== undefined) {
        // Il percorso finisce in un attributo: niente virgolette né parentesi angolari (un indirizzo del Router non ne ha).
        const path = opts.path.replace(/["<>]/g, encodeURIComponent);
        uscita = uscita.replace(/(<a\b[^>]*?\shref=")#/g, (_tutto, prima: string) => `${prima}${path}#`);
    }
    return { html: uscita, headings };
}
