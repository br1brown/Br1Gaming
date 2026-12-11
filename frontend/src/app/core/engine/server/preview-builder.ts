import { createCanvas, loadImage } from '@napi-rs/canvas';
import { ImgBuilderService } from '../services/img-builder.service';
import { paintOps, type DrawContext, type DrawOp, type MeasureFn } from '../services/img-draw';
import { canvasFontFor, canvasMeasureFor, registerCanvasFonts } from './canvas-fonts';
import { systemFontSource } from './system-font-paths';
import { customFontFacePath } from './font-paths';
import { ContestoSito } from '../../../site';
import { type ResolvedFontChoice } from '../font-system';
import type { OgTipo } from '../design-system-presets';
import type { OgStile } from '../og-derivato';

/** Un riquadro in pixel dell'immagine. */
export interface Riquadro {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Un'immagine da disegnare sopra le operazioni (l'icona del sito): byte del file e riquadro. */
export interface PreviewImage extends Riquadro {
    data: Buffer;
}

/** Pixel RGBA non premoltiplicati di un'anteprima disegnata: sharp li compone e li codifica (`raw`). */
export interface RawPreview {
    data: Buffer;
    width: number;
    height: number;
}

/** Cosa impaginare in un'og:image. */
export interface OgCardInput {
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

export class PreviewBuilder {
    static readonly CANVAS_WIDTH = 1200;
    static readonly CANVAS_HEIGHT = 630;
    /** Interlinea dei testi. */
    static readonly LINE_HEIGHT = 1.2;
    /** Margine esterno dei testi senza riquadro. */
    static readonly MARGINE = 72;
    /** Altezza della fascia (la navbar del sito). */
    static readonly FASCIA = 104;
    /** Distanza del riquadro dai bordi, e spazio interno. */
    static readonly RIQUADRO_STACCO = 36;
    static readonly RIQUADRO_PADDING = 56;
    /** Misure minime perché la miniatura nei feed (≈ 500px) si legga: testo, icona, nome nella fascia. */
    static readonly MIN_TESTO = 26;
    static readonly MIN_ICONA = 48;
    static readonly MIN_NOME = 30;

    /** Versione dell'impaginazione: entra nella chiave della cache, così un cambio di layout non resta nascosto dietro le
     *  immagini già generate (5: impaginazioni ricavate dal design system, icona sopra il fondo). */
    static readonly LAYOUT_VERSION = 6;

    /** Il font del sito (`font.principale`, obbligatorio nel design system): anche il ripiego di ogni og:image per i
     *  glifi che il font scelto non ha. */
    static fontPrincipale(): ResolvedFontChoice {
        return ContestoSito.config.aspetto.font.principale;
    }

    /** I font delle og:image, registrati alla prima anteprima se l'avvio non l'ha già fatto (`server.ts` li registra e
     *  ne controlla l'esito prima di ascoltare; in sviluppo con `ng serve` il server non passa di lì). */
    static ensureFonts(): ReturnType<typeof registerCanvasFonts> {
        return registerCanvasFonts(ContestoSito.config.fonts.systemFonts, ContestoSito.config.fonts.customFonts, customFontFacePath,
            file => systemFontSource(file) ?? file);
    }

    /** Disegna `ops` e poi `images` sopra di loro su un canvas trasparente; i testi `titoli` nel font `fontTitolo`. */
    static async rasterize(
        width: number, height: number, ops: readonly DrawOp[], font: ResolvedFontChoice,
        images: readonly PreviewImage[] = [], fontTitolo: ResolvedFontChoice = font,
    ): Promise<RawPreview> {
        PreviewBuilder.ensureFonts();
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext('2d');
        const ripiego = PreviewBuilder.fontPrincipale();
        paintOps(ctx as unknown as DrawContext, ops, canvasFontFor(font, ripiego), canvasFontFor(fontTitolo, ripiego));
        for (const image of images) ctx.drawImage(await loadImage(image.data), image.x, image.y, image.w, image.h);
        return { data: Buffer.from(ctx.getImageData(0, 0, width, height).data.buffer), width, height };
    }

    // =========================================================
    // TESTI
    // =========================================================

    /** Misura nel font `font`, col motore che poi disegna, più la spaziatura fra le lettere: il testo misurato è quello che si vede. */
    static misura(font: ResolvedFontChoice, spaziatura = 0): MeasureFn {
        PreviewBuilder.ensureFonts();
        const base = canvasMeasureFor(font, PreviewBuilder.fontPrincipale());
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

    /** Il testo come lo scrive la riga: maiuscolo di `font.stile.titoli` e trattini spaziati legati alla parola prima. */
    private static prepara(text: string, trasforma: OgStile['stileTitoli']['trasforma'] = null, lingua?: string): string {
        const lang = lingua || undefined;   // '' fa lanciare toLocaleUpperCase: senza lingua valgono le regole generiche
        const t = ImgBuilderService.normalizeWhitespace(text);
        const trasformato = trasforma === 'uppercase' ? t.toLocaleUpperCase(lang)
            : trasforma === 'lowercase' ? t.toLocaleLowerCase(lang)
            : trasforma === 'capitalize' ? t.replace(/(^|[\s«“"'(\[¿¡-])(\p{L})/gu, (_, s: string, l: string) => s + l.toLocaleUpperCase(lang))
            : t;
        return trasformato.replace(/ ([-–—]) /g, `${LEGA}$1 `);
    }

    private static righe(text: string, maxW: number, size: number, measure: MeasureFn, bold: boolean, maxLines?: number): string[] {
        return ImgBuilderService.wrapText(text, maxW, size, t => measure(t, size, bold), maxLines).map(r => r.replaceAll(LEGA, ' '));
    }

    /** Il titolo più grande che sta in `maxW`×`maxH` entro `maxLines` righe, con una penalità per riga: a parità quasi di
     *  dimensione vince il titolo su meno righe. Sotto `minSize` si tronca con «…». */
    private static adattaTitolo(
        text: string, maxW: number, maxH: number, maxSize: number, minSize: number, maxLines: number, measure: MeasureFn,
    ): { righe: string[]; size: number } {
        const tetto = EMOJI.test(text) ? Math.max(minSize, Math.round(maxSize * 0.85)) : maxSize;
        let best: { righe: string[]; size: number; punti: number } | null = null;
        for (let size = tetto; size >= minSize; size -= 2) {
            const righe = PreviewBuilder.righe(text, maxW, size, measure, true);
            const altezza = size + (righe.length - 1) * size * PreviewBuilder.LINE_HEIGHT;
            if (righe.length > maxLines || altezza > maxH) continue;
            const punti = size - 8 * (righe.length - 1);
            if (!best || punti > best.punti) best = { righe, size, punti };
            if (righe.length === 1) break;
        }
        if (best) return { righe: best.righe, size: best.size };
        const size = minSize;
        const righeMax = Math.max(1, Math.min(maxLines, Math.floor((maxH - size) / (size * PreviewBuilder.LINE_HEIGHT)) + 1));
        return { righe: PreviewBuilder.righe(text, maxW, size, measure, true, righeMax), size };
    }

    // =========================================================
    // CARD
    // =========================================================

    /** Impagina un'og:image: `copertina` centrata, `editoriale` in alto sul lato d'inizio, `scheda` col marchio in alto. */
    static buildCard(input: OgCardInput): OgCard {
        const W = PreviewBuilder.CANVAS_WIDTH, H = PreviewBuilder.CANVAS_HEIGHT;
        const { stile, rtl } = input;
        const ops: DrawOp[] = [];
        const misuraTitolo = PreviewBuilder.misura(input.fontTitolo, stile.stileTitoli.spaziatura);
        const misuraCorpo = PreviewBuilder.misura(stile.fontCorpo);
        const centro = input.tipo === 'copertina';
        const align: 'left' | 'center' | 'right' = centro ? 'center' : rtl ? 'right' : 'left';

        // Fondo, fascia e riquadro, se il testo non sta sopra una foto.
        const fascia = input.sopraFoto ? null : stile.fascia;
        const zona: Riquadro = input.area ?? { x: 0, y: 0, w: W, h: H };
        let area = zona;
        if (!input.sopraFoto) ops.push({ kind: 'rect', x: area.x, y: area.y, w: area.w, h: area.h, fill: stile.fondo });
        if (fascia) {
            ops.push({ kind: 'rect', x: area.x, y: area.y, w: area.w, h: PreviewBuilder.FASCIA, fill: fascia.fondo, ombra: stile.ombre.barra });
            area = { ...area, y: area.y + PreviewBuilder.FASCIA, h: area.h - PreviewBuilder.FASCIA };
        }
        let contenuto: Riquadro;
        if (stile.riquadro && !input.sopraFoto) {
            const s = PreviewBuilder.RIQUADRO_STACCO, p = PreviewBuilder.RIQUADRO_PADDING;
            const r = { x: area.x + s, y: area.y + s, w: area.w - 2 * s, h: area.h - 2 * s };
            ops.push({ kind: 'rect', ...r, fill: stile.riquadro.colore, radius: stile.riquadro.raggio, ombra: stile.ombre.pannello });
            contenuto = { x: r.x + p, y: r.y + p, w: r.w - 2 * p, h: r.h - 2 * p };
        } else {
            const m = PreviewBuilder.MARGINE;
            contenuto = { x: area.x + m, y: area.y + (fascia ? m * 0.75 : m), w: area.w - 2 * m, h: area.h - (fascia ? m * 1.75 : 2 * m) };
        }

        // Marchio: nella fascia se c'è, altrimenti in cima al contenuto. Il nome non si ripete se è già il titolo.
        const mostraIcona = stile.marchio.icona && input.icona;
        const mostraNome = stile.marchio.nome && input.title.trim() !== ContestoSito.config.appName.trim();
        let icona: Riquadro | null = null;
        let nomeSize: number | null = null;
        let nomeBox: Riquadro | null = null;
        const marchio = (x0: number, w0: number, cy: number, iconSize: number, nomeColore: string, size: number): void => {
            const nome = mostraNome ? ContestoSito.config.appName : '';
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
                const riga = PreviewBuilder.righe(nome, nomeW + 1, size, misuraCorpo, true, 1)[0] ?? nome;
                ops.push({ kind: 'text', x: nomeX, y: cy, text: riga, size, weight: 700, color: nomeColore, align: rtl && !centro ? 'right' : 'left', baseline: 'middle', rtl });
            }
        };
        const haMarchio = mostraIcona || mostraNome;
        if (fascia && haMarchio) {
            const m = PreviewBuilder.MARGINE;
            marchio(zona.x + m, zona.w - 2 * m, zona.y + PreviewBuilder.FASCIA / 2, 56, fascia.testo, 34);
        }

        // Le misure di ogni impaginazione.
        const spec = input.tipo === 'copertina'
            ? { titoloMax: 84, titoloMin: 44, righe: 3, testo: 30, righeTesto: 2, icona: 64, nome: 34, gapMarchio: 40 }
            : input.tipo === 'editoriale'
                ? { titoloMax: 72, titoloMin: 40, righe: 4, testo: 30, righeTesto: 3, icona: 64, nome: 34, gapMarchio: 44 }
                : { titoloMax: 56, titoloMin: 40, righe: 3, testo: 30, righeTesto: 3, icona: 72, nome: 34, gapMarchio: 36 };
        const barra = input.tipo !== 'scheda' && stile.accento ? { h: 6, w: centro ? 72 : 64, gap: 24 } : null;
        const marchioQui = !fascia && haMarchio;
        const altezzaMarchio = marchioQui ? Math.max(mostraIcona ? spec.icona : 0, mostraNome ? spec.nome : 0) + spec.gapMarchio : 0;

        const testo = PreviewBuilder.prepara(input.subtitle);
        const ds = PreviewBuilder.prepara(input.descrizioneSito);
        const passoTesto = spec.testo * PreviewBuilder.LINE_HEIGHT;
        const righeTesto = testo ? PreviewBuilder.righe(testo, contenuto.w, spec.testo, misuraCorpo, false, spec.righeTesto) : [];
        const righeDs = ds ? PreviewBuilder.righe(ds, contenuto.w, spec.testo - 2, misuraCorpo, false, 2) : [];
        const altezzaBlocco = (righe: string[], size: number): number => righe.length ? size + (righe.length - 1) * size * PreviewBuilder.LINE_HEIGHT : 0;
        const altezzaTesti = (righeTesto.length ? 22 + altezzaBlocco(righeTesto, spec.testo) : 0)
            + (righeDs.length ? 14 + altezzaBlocco(righeDs, spec.testo - 2) : 0);
        const altezzaBarra = barra ? barra.h + barra.gap : 0;

        const titoloTesto = PreviewBuilder.prepara(input.title, stile.stileTitoli.trasforma, input.lang);
        const spazioTitolo = contenuto.h - altezzaMarchio - altezzaBarra - altezzaTesti - (centro && barra ? barra.gap : 0) - Math.round(spec.titoloMax * 0.24);
        const titolo = PreviewBuilder.adattaTitolo(titoloTesto, contenuto.w, spazioTitolo, spec.titoloMax, spec.titoloMin, spec.righe, misuraTitolo);
        const passoTitolo = titolo.size * PreviewBuilder.LINE_HEIGHT;
        // Il blocco del titolo conta anche le discendenti dell'ultima riga (g, p, y): barretta e testo non le toccano.
        const altezzaTitolo = altezzaBlocco(titolo.righe, titolo.size) + Math.round(titolo.size * 0.24);

        const totale = altezzaMarchio + altezzaTitolo + altezzaBarra + (centro && barra ? barra.gap : 0) + altezzaTesti;
        let y = centro ? contenuto.y + Math.max(0, (contenuto.h - totale) / 2) : contenuto.y;
        const xTesto = align === 'center' ? contenuto.x + contenuto.w / 2 : align === 'right' ? contenuto.x + contenuto.w : contenuto.x;

        if (marchioQui) {
            const alto = Math.max(mostraIcona ? spec.icona : 0, mostraNome ? spec.nome : 0);
            marchio(contenuto.x, contenuto.w, y + alto / 2, spec.icona, stile.titolo, spec.nome);
            y += alto + spec.gapMarchio;
        }
        const disegnaBarra = (): void => {
            if (!barra || !stile.accento) return;
            const bx = align === 'center' ? xTesto - barra.w / 2 : align === 'right' ? xTesto - barra.w : xTesto;
            ops.push({ kind: 'rect', x: bx, y, w: barra.w, h: barra.h, fill: stile.accento, radius: barra.h / 2 });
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
                    kind: 'text', x: xTesto, y: y + size + i * size * PreviewBuilder.LINE_HEIGHT, text: riga, size, weight: 400,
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

    // =========================================================
    // BADGE SOPRA LA FOTO (`scheda`)
    // =========================================================

    /** Il riquadro del titolo sopra una foto: superficie del tema, titolo e testo coi suoi token, filetto d'accento sul lato
     *  d'inizio. Ancorato a sinistra (a destra in RTL) di `ancora.x`, centrato in verticale su `ancora.cy`. */
    static buildBadge(stile: OgStile, title: string, subtitle: string, fontTitolo: ResolvedFontChoice, rtl: boolean,
        ancora: { x: number; cy: number; maxW: number }, lang?: string): { ops: DrawOp[]; box: Riquadro; titolo: number } {
        const misuraTitolo = PreviewBuilder.misura(fontTitolo, stile.stileTitoli.spaziatura);
        const misuraCorpo = PreviewBuilder.misura(stile.fontCorpo);
        const padH = 28, padV = 22, filetto = stile.accento ? 6 : 0, gap = 10, sub = 26;
        const maxTesto = ancora.maxW - 2 * padH - filetto;
        const titolo = PreviewBuilder.adattaTitolo(PreviewBuilder.prepara(title, stile.stileTitoli.trasforma, lang), maxTesto, 3 * 48 * 1.3, 48, 30, 3, misuraTitolo);
        const righeSub = subtitle ? PreviewBuilder.righe(PreviewBuilder.prepara(subtitle), maxTesto, sub, misuraCorpo, false, 2) : [];
        const passo = titolo.size * PreviewBuilder.LINE_HEIGHT;
        const hTitolo = titolo.size + (titolo.righe.length - 1) * passo;
        const hSub = righeSub.length ? gap + sub + (righeSub.length - 1) * sub * PreviewBuilder.LINE_HEIGHT : 0;
        const wTesto = Math.max(...titolo.righe.map(r => misuraTitolo(r, titolo.size, true)), ...righeSub.map(r => misuraCorpo(r, sub, false)));
        const w = Math.min(ancora.maxW, Math.ceil(wTesto) + 2 * padH + filetto);
        const h = Math.round(hTitolo + hSub + 2 * padV + titolo.size * 0.2);
        const x = rtl ? ancora.x - w : ancora.x;
        const y = Math.round(ancora.cy - h / 2);
        const r = Math.round(stile.raggioPiccolo * 1.5);
        const ops: DrawOp[] = [{ kind: 'rect', x, y, w, h, fill: stile.superficie, radius: r, ombra: stile.ombre.pannello }];
        if (stile.accento) {
            ops.push({ kind: 'rect', x: rtl ? x + w - filetto : x, y, w: filetto, h, fill: stile.accento, radius: rtl ? [0, r, r, 0] : [r, 0, 0, r] });
        }
        const tx = rtl ? x + w - filetto - padH : x + filetto + padH;
        const align = rtl ? 'right' : 'left';
        titolo.righe.forEach((riga, i) => ops.push({
            kind: 'text', x: tx, y: y + padV + titolo.size + i * passo, text: riga, size: titolo.size, weight: 700, color: stile.titolo,
            align, baseline: 'alphabetic', tracking: stile.stileTitoli.spaziatura || undefined, titoli: true, rtl,
        }));
        righeSub.forEach((riga, i) => ops.push({
            kind: 'text', x: tx, y: y + padV + hTitolo + gap + sub + i * sub * PreviewBuilder.LINE_HEIGHT, text: riga, size: sub, weight: 400,
            color: stile.testo, align, baseline: 'alphabetic', rtl,
        }));
        return { ops, box: { x, y, w, h }, titolo: titolo.size };
    }
}
