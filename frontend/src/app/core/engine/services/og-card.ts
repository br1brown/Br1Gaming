import { normalizeWhitespace, wrapText } from './img-layout';
import type { DrawOp, MeasureFn } from './img-draw';
import type { ResolvedFontChoice } from '../font-system';
import type { OgTipo } from '../design-system-presets';
import type { OgStile } from '../og-derivato';
import { normalizeLangTag } from '../utils/lang-tag';

/** Impaginazione delle card ricavate dal design system: le og:image del server (`server/preview-builder.ts`) e lo stile `card` di
 *  `ImgBuilderService` nel browser. Pura: produce operazioni di disegno, e font, misura e nome del sito arrivano dal `OgMotore`. */

/** Un riquadro in pixel dell'immagine. */
export interface Riquadro {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Dimensioni di una tela, in pixel. */
export interface Tela { w: number; h: number }

/** Una tela dal 4:3 in su (quadrata e verticale comprese): c'è altezza da riempire, e una foto di fianco al testo sarebbe una striscia. */
export function telaAlta(tela: Tela): boolean {
    return tela.h * 4 >= tela.w * 3;
}

/** Ciò che l'impaginazione chiede a chi la usa: la misura nel font che disegnerà, spaziatura in em compresa, e il nome del sito. */
export interface OgMotore {
    misura(font: ResolvedFontChoice, spaziatura?: number): MeasureFn;
    appName: string;
}

/** Cosa impaginare in un'og:image. */
export interface OgCardInput {
    tela: Tela;
    stile: OgStile;
    tipo: OgTipo;
    title: string;
    subtitle: string;
    descrizioneSito: string;
    /** C'è un'icona del sito da disegnare (il riquadro torna in `OgCard.icona`). */
    icona: boolean;
    /** Colore della chip dietro l'icona, quando l'icona da sola non si stacca da ciò che ha sotto; `null` = senza chip. */
    chip: string | null;
    rtl: boolean;
    /** Lingua del testo: il maiuscolo di `font.stile.titoli` segue le sue regole (turco «İ», greco senza accenti). */
    lang: string;
    /** Font del titolo: quello dei titoli del design system, o quello di `og.testo`. */
    fontTitolo: ResolvedFontChoice;
    /** Il testo sta sopra una foto: niente fondo, riquadro né fascia, e `area` è la zona del testo. */
    sopraFoto?: boolean;
    /** Zona in cui impaginare (di serie l'immagine intera). */
    area?: Riquadro;
}

/** Le operazioni ingrandite di `k`: si impagina su una tela di misura fissa e si disegna a quella chiesta. */
export function scalaOps(ops: readonly DrawOp[], k: number): DrawOp[] {
    if (k === 1) return [...ops];
    return ops.map((op): DrawOp => {
        if (op.kind === 'text') return { ...op, x: op.x * k, y: op.y * k, size: op.size * k };
        const box = { x: op.x * k, y: op.y * k, w: op.w * k, h: op.h * k };
        if (op.kind === 'fade') return { ...op, ...box };
        if (op.kind === 'radial') return { ...op, ...box, r0: op.r0 * k, r1: op.r1 * k };
        return {
            ...op, ...box,
            radius: op.radius && op.radius * k,
            filetto: op.filetto && { ...op.filetto, w: op.filetto.w * k },
            ombra: op.ombra && { ...op.ombra, y: op.ombra.y * k, blur: op.ombra.blur * k },
        };
    });
}

/** Un'og:image impaginata: le operazioni, dove va l'icona, dove sono i testi (per il velo misurato) e le misure usate. */
export interface OgCard {
    ops: DrawOp[];
    icona: Riquadro | null;
    titolo: Riquadro | null;
    testo: Riquadro | null;
    nome: Riquadro | null;
    misure: { titolo: number; testo: number | null; icona: number | null; nome: number | null };
}

/** Segnaposto che tiene un trattino spaziato attaccato alla parola prima: non è uno spazio per `wrapText`. */
const LEGA = '';
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
// Emoji vere (non ™, ©, frecce): presentazione emoji, o un pittogramma col selettore di variante, o un keycap.
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\u20E3/u;

export const OG_MISURE = {
    /** Interlinea dei testi. */
    LINE_HEIGHT: 1.2,
    /** Margine esterno dei testi senza riquadro. */
    MARGINE: 72,
    /** Altezza della fascia (la navbar del sito). */
    FASCIA: 104,
    /** Distanza del riquadro dai bordi, e spazio interno. */
    RIQUADRO_STACCO: 36,
    RIQUADRO_PADDING: 56,
    /** Misure minime perché la miniatura nei feed (≈ 500px) si legga: testo, icona, nome nella fascia. */
    MIN_TESTO: 26,
    MIN_ICONA: 48,
    MIN_NOME: 30,
} as const;

/** La misura `base` più la spaziatura fra le lettere (em): il testo misurato è quello che si vede. */
export function misuraConSpaziatura(base: MeasureFn, spaziatura = 0): MeasureFn {
    // La larghezza cresce in proporzione alla grandezza: si misura una volta a 100px e si scala. Cercare la grandezza del
    // titolo prova una ventina di grandezze, e ognuna nuova manderebbe a vuoto la cache di misura del motore.
    const memo = new Map<string, number>();
    return (text, size, bold) => {
        const visibile = text.replaceAll(LEGA, ' ');
        const chiave = (bold ? 'b' : 'r') + visibile;
        let a100 = memo.get(chiave);
        if (a100 === undefined) {
            a100 = base(visibile, 100, bold);
            if (memo.size < 20_000) memo.set(chiave, a100);
        }
        // Spazio fra i glifi, non dopo l'ultimo: la riga occupa n-1 spaziature.
        const extra = spaziatura ? spaziatura * size * Math.max(0, Array.from(segmenter.segment(visibile)).length - 1) : 0;
        return a100 * size / 100 + extra;
    };
}

/** Il testo nel `text-transform` dei titoli, con le regole della lingua. */
export function trasformaTesto(t: string, trasforma: OgStile['stileTitoli']['trasforma'], lingua?: string): string {
    const lang = normalizeLangTag(lingua) ?? undefined;   // un tag non valido fa lanciare toLocaleUpperCase: valgono le regole generiche
    return trasforma === 'uppercase' ? t.toLocaleUpperCase(lang)
        : trasforma === 'lowercase' ? t.toLocaleLowerCase(lang)
        : trasforma === 'capitalize' ? t.replace(/(^|[\s«“"'(\[¿¡-])(\p{L})/gu, (_, s: string, l: string) => s + l.toLocaleUpperCase(lang))
        : t;
}

/** Il testo come lo scrive la riga: maiuscolo di `font.stile.titoli` e trattini spaziati legati alla parola prima. */
export function prepara(text: string, trasforma: OgStile['stileTitoli']['trasforma'] = null, lingua?: string): string {
    return trasformaTesto(normalizeWhitespace(text), trasforma, lingua).replace(/ ([-–—]) /g, `${LEGA}$1 `);
}

function aCapo(text: string, maxW: number, size: number, measure: MeasureFn, bold: boolean, maxLines?: number): string[] {
    return wrapText(text, maxW, size, t => measure(t, size, bold), maxLines).map(r => r.replaceAll(LEGA, ' '));
}

/** Il titolo più grande che sta in `maxW`×`maxH` entro `maxLines` righe, con una penalità per riga: a parità quasi di
 *  dimensione vince il titolo su meno righe. Sotto `minSize` si tronca con «…». */
function adattaTitolo(
    text: string, maxW: number, maxH: number, maxSize: number, minSize: number, maxLines: number, measure: MeasureFn,
): { righe: string[]; size: number } {
    const tetto = EMOJI.test(text) ? Math.max(minSize, Math.round(maxSize * 0.85)) : maxSize;
    let best: { righe: string[]; size: number; punti: number } | null = null;
    for (let size = tetto; size >= minSize; size -= 2) {
        const righe = aCapo(text, maxW, size, measure, true);
        const altezza = size + (righe.length - 1) * size * OG_MISURE.LINE_HEIGHT;
        if (righe.length > maxLines || altezza > maxH) continue;
        const punti = size - 8 * (righe.length - 1);
        if (!best || punti > best.punti) best = { righe, size, punti };
        if (righe.length === 1) break;
    }
    if (best) return { righe: best.righe, size: best.size };
    const size = minSize;
    const righeMax = Math.max(1, Math.min(maxLines, Math.floor((maxH - size) / (size * OG_MISURE.LINE_HEIGHT)) + 1));
    return { righe: aCapo(text, maxW, size, measure, true, righeMax), size };
}

/** Impagina un'og:image: `copertina` centrata, `editoriale` in alto sul lato d'inizio, `scheda` col marchio in alto. */
export function buildOgCard(input: OgCardInput, motore: OgMotore): OgCard {
    const { w: W, h: H } = input.tela;
    const { stile, rtl } = input;
    const ops: DrawOp[] = [];
    const misuraTitolo = motore.misura(input.fontTitolo, stile.stileTitoli.spaziatura);
    const misuraCorpo = motore.misura(stile.fontCorpo);
    const centro = input.tipo === 'copertina';
    const align: 'left' | 'center' | 'right' = centro ? 'center' : rtl ? 'right' : 'left';

    // Fondo, fascia e riquadro, se il testo non sta sopra una foto.
    const fascia = input.sopraFoto ? null : stile.fascia;
    const zona: Riquadro = input.area ?? { x: 0, y: 0, w: W, h: H };
    let area = zona;
    if (!input.sopraFoto) ops.push({ kind: 'rect', x: area.x, y: area.y, w: area.w, h: area.h, fill: stile.fondo });
    if (fascia) {
        ops.push({ kind: 'rect', x: area.x, y: area.y, w: area.w, h: OG_MISURE.FASCIA, fill: fascia.fondo, ombra: stile.ombre.barra });
        area = { ...area, y: area.y + OG_MISURE.FASCIA, h: area.h - OG_MISURE.FASCIA };
    }
    let contenuto: Riquadro;
    if (stile.riquadro && !input.sopraFoto) {
        const s = OG_MISURE.RIQUADRO_STACCO, p = OG_MISURE.RIQUADRO_PADDING;
        const r = { x: area.x + s, y: area.y + s, w: area.w - 2 * s, h: area.h - 2 * s };
        ops.push({ kind: 'rect', ...r, fill: stile.riquadro.colore, radius: stile.riquadro.raggio, ombra: stile.ombre.pannello });
        contenuto = { x: r.x + p, y: r.y + p, w: r.w - 2 * p, h: r.h - 2 * p };
    } else {
        const m = OG_MISURE.MARGINE;
        contenuto = { x: area.x + m, y: area.y + (fascia ? m * 0.75 : m), w: area.w - 2 * m, h: area.h - (fascia ? m * 1.75 : 2 * m) };
    }

    // Marchio: nella fascia se c'è, altrimenti in cima al contenuto. Il nome non si ripete se è già il titolo.
    const mostraIcona = stile.marchio.icona && input.icona;
    const mostraNome = stile.marchio.nome && input.title.trim() !== motore.appName.trim();
    let icona: Riquadro | null = null;
    let nomeSize: number | null = null;
    let nomeBox: Riquadro | null = null;
    const marchio = (x0: number, w0: number, cy: number, iconSize: number, nomeColore: string, size: number): void => {
        const nome = mostraNome ? motore.appName : '';
        // Con la chip lo stacco parte dal bordo della chip, non dall'icona.
        const gap = mostraIcona && nome ? Math.round(size * 0.45) + (input.chip ? Math.round(iconSize * 0.16) : 0) : 0;
        const nomeW = nome ? Math.min(misuraCorpo(nome, size, true), w0 - (mostraIcona ? iconSize + gap : 0)) : 0;
        const larghezza = (mostraIcona ? iconSize : 0) + gap + nomeW;
        const inizio = centro ? x0 + (w0 - larghezza) / 2 : rtl ? x0 + w0 - larghezza : x0;
        const iconaX = rtl && !centro ? inizio + larghezza - iconSize : inizio;
        if (mostraIcona) {
            icona = { x: Math.round(iconaX), y: Math.round(cy - iconSize / 2), w: iconSize, h: iconSize };
            if (input.chip) {
                const pad = Math.round(iconSize * 0.16);
                ops.push({ kind: 'rect', x: icona.x - pad, y: icona.y - pad, w: iconSize + 2 * pad, h: iconSize + 2 * pad, fill: input.chip, radius: stile.raggioPiccolo });
            }
        }
        if (nome) {
            nomeSize = size;
            const nomeX = rtl && !centro ? inizio + nomeW : inizio + (mostraIcona ? iconSize + gap : 0);
            nomeBox = { x: rtl && !centro ? nomeX - nomeW : nomeX, y: cy - size * 0.6, w: nomeW, h: size * 1.2 };
            const riga = aCapo(nome, nomeW + 1, size, misuraCorpo, true, 1)[0] ?? nome;
            ops.push({ kind: 'text', x: nomeX, y: cy, text: riga, size, weight: 700, color: nomeColore, align: rtl && !centro ? 'right' : 'left', baseline: 'middle', rtl });
        }
    };
    const haMarchio = mostraIcona || mostraNome;
    if (fascia && haMarchio) {
        const m = OG_MISURE.MARGINE;
        marchio(zona.x + m, zona.w - 2 * m, zona.y + OG_MISURE.FASCIA / 2, 56, fascia.testo, 34);
    }

    // Le misure di ogni impaginazione.
    const spec = input.tipo === 'copertina'
        ? { titoloMax: 84, titoloMin: 44, righe: 3, testo: 30, righeTesto: 2, icona: 64, nome: 34, gapMarchio: 40 }
        : input.tipo === 'editoriale'
            ? { titoloMax: 72, titoloMin: 40, righe: 4, testo: 30, righeTesto: 3, icona: 64, nome: 34, gapMarchio: 44 }
            : { titoloMax: 56, titoloMin: 40, righe: 3, testo: 30, righeTesto: 3, icona: 72, nome: 34, gapMarchio: 36 };
    // Una tela quadrata o verticale ha più altezza e meno larghezza: due righe in più per il titolo e una per il testo.
    const verticale = H >= W;
    if (verticale) { spec.righe += 2; spec.righeTesto += 1; }
    // L'editoriale di solo testo su una tela alta: testi più grandi e blocco a metà altezza, o metà pannello resta vuota.
    const ariosa = input.tipo === 'editoriale' && !input.area && telaAlta(input.tela);
    if (ariosa) { spec.titoloMax = 104; if (contenuto.w >= 700) spec.testo = 36; }
    const barra = input.tipo !== 'scheda' && stile.accento ? { h: 6, w: centro ? 72 : 64, gap: 24 } : null;
    const marchioQui = !fascia && haMarchio;
    const altezzaMarchio = marchioQui ? Math.max(mostraIcona ? spec.icona : 0, mostraNome ? spec.nome : 0) + spec.gapMarchio : 0;

    const testo = prepara(input.subtitle);
    const ds = prepara(input.descrizioneSito);
    const passoTesto = spec.testo * OG_MISURE.LINE_HEIGHT;
    const righeTesto = testo ? aCapo(testo, contenuto.w, spec.testo, misuraCorpo, false, spec.righeTesto) : [];
    const righeDs = ds ? aCapo(ds, contenuto.w, spec.testo - 2, misuraCorpo, false, 2) : [];
    const altezzaBlocco = (righe: string[], size: number): number => righe.length ? size + (righe.length - 1) * size * OG_MISURE.LINE_HEIGHT : 0;
    const altezzaTesti = (righeTesto.length ? 22 + altezzaBlocco(righeTesto, spec.testo) : 0)
        + (righeDs.length ? 14 + altezzaBlocco(righeDs, spec.testo - 2) : 0);
    const altezzaBarra = barra ? barra.h + barra.gap : 0;

    const titoloTesto = prepara(input.title, stile.stileTitoli.trasforma, input.lang);
    const spazioTitolo = contenuto.h - altezzaMarchio - altezzaBarra - altezzaTesti - (centro && barra ? barra.gap : 0) - Math.round(spec.titoloMax * 0.24);
    // Sulla tela stretta una parola lunga si rimpicciolisce prima di spezzarsi.
    const larga = verticale ? Math.max(1, ...titoloTesto.split(/\s+/).map(p => misuraTitolo(p, 100, true))) : 1;
    const titoloMax = verticale ? Math.max(spec.titoloMin, Math.min(spec.titoloMax, Math.floor(contenuto.w / larga * 100))) : spec.titoloMax;
    const titolo = adattaTitolo(titoloTesto, contenuto.w, spazioTitolo, titoloMax, spec.titoloMin, spec.righe, misuraTitolo);
    const passoTitolo = titolo.size * OG_MISURE.LINE_HEIGHT;
    // Il blocco del titolo conta anche le discendenti dell'ultima riga (g, p, y): barretta e testo non le toccano.
    const altezzaTitolo = altezzaBlocco(titolo.righe, titolo.size) + Math.round(titolo.size * 0.24);

    const totale = altezzaMarchio + altezzaTitolo + altezzaBarra + (centro && barra ? barra.gap : 0) + altezzaTesti;
    let y = centro || ariosa ? contenuto.y + Math.max(0, (contenuto.h - totale) / 2) : contenuto.y;
    const xTesto = align === 'center' ? contenuto.x + contenuto.w / 2 : align === 'right' ? contenuto.x + contenuto.w : contenuto.x;

    if (marchioQui) {
        const alto = Math.max(mostraIcona ? spec.icona : 0, mostraNome ? spec.nome : 0);
        marchio(contenuto.x, contenuto.w, y + alto / 2, spec.icona, stile.titolo, spec.nome);
        y += alto + spec.gapMarchio;
    }
    const disegnaBarra = (): void => {
        if (!barra || !stile.accento) return;
        const bx = align === 'center' ? xTesto - barra.w / 2 : align === 'right' ? xTesto - barra.w : xTesto;
        ops.push({ kind: 'rect', x: bx, y, w: barra.w, h: barra.h, fill: stile.accento, radius: Math.min(barra.h / 2, stile.raggioPiccolo) });
        y += barra.h + barra.gap;
    };
    if (!centro) disegnaBarra();

    const inizioTitolo = y;
    titolo.righe.forEach((riga, i) => ops.push({
        kind: 'text', x: xTesto, y: y + titolo.size + i * passoTitolo, text: riga, size: titolo.size, weight: 700,
        color: stile.titolo, align, baseline: 'alphabetic', tracking: stile.stileTitoli.spaziatura || undefined, titoli: true, rtl,
    }));
    y += altezzaTitolo;
    const larghezzaRighe = (righe: string[], size: number, measure: MeasureFn, bold: boolean): number =>
        Math.min(contenuto.w, Math.max(0, ...righe.map(r => measure(r, size, bold))));
    const riquadroDi = (top: number, h: number, w: number): Riquadro => ({
        x: align === 'center' ? xTesto - w / 2 : align === 'right' ? xTesto - w : xTesto, y: top, w, h,
    });
    const titoloBox = riquadroDi(inizioTitolo, altezzaTitolo, larghezzaRighe(titolo.righe, titolo.size, misuraTitolo, true));

    // Nella copertina la barretta sta fra titolo e testo, con lo stesso respiro sopra e sotto.
    if (centro && barra) { y += barra.gap; disegnaBarra(); }

    let testoBox: Riquadro | null = null;
    if (righeTesto.length || righeDs.length) {
        const inizioTesto = y + (righeTesto.length ? 22 : 14);
        if (righeTesto.length) {
            y += 22;
            righeTesto.forEach((riga, i) => ops.push({
                kind: 'text', x: xTesto, y: y + spec.testo + i * passoTesto, text: riga, size: spec.testo, weight: 400,
                color: stile.testo, align, baseline: 'alphabetic', rtl,
            }));
            y += altezzaBlocco(righeTesto, spec.testo);
        }
        if (righeDs.length) {
            y += 14;
            const size = spec.testo - 2;
            righeDs.forEach((riga, i) => ops.push({
                kind: 'text', x: xTesto, y: y + size + i * size * OG_MISURE.LINE_HEIGHT, text: riga, size, weight: 400,
                color: stile.testo, align, baseline: 'alphabetic', rtl,
            }));
            y += altezzaBlocco(righeDs, size);
        }
        const w = Math.max(larghezzaRighe(righeTesto, spec.testo, misuraCorpo, false), larghezzaRighe(righeDs, spec.testo - 2, misuraCorpo, false));
        testoBox = riquadroDi(inizioTesto, y - inizioTesto + spec.testo * 0.25, w);
    }

    return {
        ops, icona, titolo: titoloBox, testo: testoBox, nome: nomeBox,
        misure: { titolo: titolo.size, testo: righeTesto.length || righeDs.length ? spec.testo - (righeTesto.length ? 0 : 2) : null, icona: icona ? spec.icona : null, nome: nomeSize },
    };
}

/** Le misure del riquadro del titolo. `minimo`: sotto si tronca con «…». `coperta`: opacità della superficie. */
export interface MisureBadge {
    titolo: number; minimo: number; righe: number; interlinea: number; testo: number; padSinistro: number; padDestro: number; padV: number; coperta: number;
}
export const MISURE_BADGE: Readonly<MisureBadge> = {
    titolo: 48, minimo: 30, righe: 3, interlinea: OG_MISURE.LINE_HEIGHT, testo: 26, padSinistro: 28, padDestro: 28, padV: 22, coperta: 1,
};

/** Il riquadro del titolo sopra una foto: superficie del tema, titolo e testo coi suoi token, filetto d'accento sul lato
 *  d'inizio. Ancorato a sinistra (a destra in RTL) di `ancora.x`, centrato in verticale su `ancora.cy`. */
export function buildOgBadge(motore: OgMotore, stile: OgStile, title: string, subtitle: string, fontTitolo: ResolvedFontChoice, rtl: boolean,
    ancora: { x: number; cy: number; maxW: number }, lang?: string, m: Readonly<MisureBadge> = MISURE_BADGE): { ops: DrawOp[]; box: Riquadro; titolo: number } {
    const misuraTitolo = motore.misura(fontTitolo, stile.stileTitoli.spaziatura);
    const misuraCorpo = motore.misura(stile.fontCorpo);
    const { padV, testo: sub } = m, padH = m.padSinistro + m.padDestro, filetto = stile.accento ? 6 : 0, gap = 10;
    const maxTesto = Math.max(1, ancora.maxW - padH - filetto);
    const titolo = adattaTitolo(prepara(title, stile.stileTitoli.trasforma, lang), maxTesto, m.righe * m.titolo * 1.3, m.titolo, m.minimo, m.righe, misuraTitolo);
    const righeSub = subtitle ? aCapo(prepara(subtitle), maxTesto, sub, misuraCorpo, false, 2) : [];
    const passo = titolo.size * m.interlinea;
    const hTitolo = titolo.size + (titolo.righe.length - 1) * passo;
    const hSub = righeSub.length ? gap + sub + (righeSub.length - 1) * sub * OG_MISURE.LINE_HEIGHT : 0;
    const wTesto = Math.max(...titolo.righe.map(r => misuraTitolo(r, titolo.size, true)), ...righeSub.map(r => misuraCorpo(r, sub, false)));
    const w = Math.min(ancora.maxW, Math.ceil(wTesto) + padH + filetto);
    const h = Math.round(hTitolo + hSub + 2 * padV + titolo.size * 0.2);
    const x = rtl ? ancora.x - w : ancora.x;
    const y = Math.round(ancora.cy - h / 2);
    const ops: DrawOp[] = [{
        kind: 'rect', x, y, w, h, fill: stile.superficie, radius: Math.round(stile.raggioPiccolo * 1.5), opacity: m.coperta, ombra: stile.ombre.pannello,
        filetto: stile.accento ? { w: filetto, fill: stile.accento, destra: rtl } : null,
    }];
    const tx = rtl ? x + w - filetto - m.padDestro : x + filetto + m.padSinistro;
    const align = rtl ? 'right' : 'left';
    titolo.righe.forEach((riga, i) => ops.push({
        kind: 'text', x: tx, y: y + padV + titolo.size + i * passo, text: riga, size: titolo.size, weight: 700, color: stile.titolo,
        align, baseline: 'alphabetic', tracking: stile.stileTitoli.spaziatura || undefined, titoli: true, rtl,
    }));
    righeSub.forEach((riga, i) => ops.push({
        kind: 'text', x: tx, y: y + padV + hTitolo + gap + sub + i * sub * OG_MISURE.LINE_HEIGHT, text: riga, size: sub, weight: 400,
        color: stile.testo, align, baseline: 'alphabetic', rtl,
    }));
    return { ops, box: { x, y, w, h }, titolo: titolo.size };
}
