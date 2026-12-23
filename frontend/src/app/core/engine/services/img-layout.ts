/** Impaginazione delle immagini generate: testo che va a capo, si restringe per entrare, pill e didascalie, ridotti a operazioni
 *  di disegno (`img-draw.ts`). Pura: niente Angular, DOM o tema, tutto arriva dai parametri. La usano `ImgBuilderService` nel browser
 *  e il generatore delle og:image sul server (`server/preview-builder.ts`). */
import { calcContrastRatio, getReadableTextColor, mixHexColors } from '../utils/color';
import type { DrawOp, MeasureFn } from './img-draw';

/** Dimensioni massime/minime assolute in pixel per evitare immagini aberranti. */
export const DIMENSIONE_MAX_PX = 8000;
export const DIMENSIONE_MIN_PX = 125;
/** Area massima di un'immagine: oltre 4096×4096 Safari su iPhone lascia il canvas vuoto, senza errore. Il margine è per la copia
 *  sfocata, più larga dell'immagine. */
const AREA_MAX_PX = 12_000_000;

/** Di quanto rimpicciolire un'immagine `w`×`h` perché stia nei limiti di lato e di area (1 = ci sta già). */
export function scalaEntroLimiti(w: number, h: number): number {
    return Math.min(1, DIMENSIONE_MAX_PX / w, DIMENSIONE_MAX_PX / h, Math.sqrt(AREA_MAX_PX / (w * h)));
}

/** Modalità di calcolo delle dimensioni rispetto al testo. */
export type ImgRenderMode = 'exactInLine' | 'wrap' | 'fixedRatio' | 'fit';

/** Opzioni risolte con tutti i campi obbligatori per layoutPlain. */
export interface ImgBuildResolved {
    bgColor: string;
    textColor: string;
    fontSize: number;
    /** Stack font completo pronto per `ctx.font`, es. 'Arial, sans-serif, "Apple Color Emoji"'. */
    fontFamily: string;
    ratio: '4:3' | '16:9' | '1:1' | '9:16';
    maxWidth: number;
    lineHeight: number;
    renderMode: ImgRenderMode;
    /** Solo 'fit': scala minima del font prima di troncare. */
    minFontScale: number;
    /** Solo 'fit': righe massime prima del troncamento con ellissi. */
    maxLines: number;
}

/** Un blocco di testo da far entrare (es. titolo, sottotitolo). */
export interface TextBlockSpec {
    /** Testo del blocco (già normalizzato dal chiamante). */
    text: string;
    /** Font-size a scala piena (verrà ridotto in proporzione durante lo shrink). */
    baseFontSize: number;
    /** Moltiplicatore di interlinea del blocco. */
    lineHeight: number;
    /** Numero massimo di righe oltre cui troncare con ellissi (ultima risorsa). */
    maxLines: number;
    /** Il blocco è in grassetto? Incide solo sulla misura della larghezza. Default: false. */
    bold?: boolean;
}

/** Risultato di layout di un singolo blocco dopo il fit. */
export interface FittedBlock {
    /** Font-size finale (dopo l'eventuale shrink). */
    fontSize: number;
    /** Righe wrappate (eventualmente troncate con ellissi). */
    lines: string[];
    /** Passo verticale tra una riga e l'altra (fontSize · lineHeight). */
    lineStep: number;
    /** Altezza del blocco (fontSize + righe extra · lineStep). */
    blockHeight: number;
}

/** Opzioni del fit. La misura è iniettabile: canvas nel browser, tabella font sul server. */
export interface FitOptions {
    /** Scala minima del font sotto cui non scendere (poi si tronca). Default: 0.6. */
    minScale?: number;
    /** Passo di riduzione della scala a ogni tentativo. Default: 0.05. */
    step?: number;
    /** Misura size-aware della larghezza. Default: stima `text.length · fontSize · 0.55`. */
    measureFn?: MeasureFn;
}

/** Esito complessivo del fit di uno o più blocchi entro un'altezza disponibile. */
export interface FitResult {
    /** Scala del font applicata (1 = nessuna riduzione). */
    scale: number;
    /** Blocchi risolti, nello stesso ordine di input. */
    blocks: FittedBlock[];
    /** Altezza totale occupata dal testo (somma blocchi + gap tra blocchi). */
    textHeight: number;
    /** True se è stato necessario troncare con ellissi (non bastava lo shrink). */
    truncated: boolean;
}

/** Opzioni per buildCaption (fascia di testo in fondo al canvas, sotto un'immagine). */
export interface CaptionOptions {
    /** Larghezza del canvas. */
    canvasW: number;
    /** Altezza del canvas. */
    canvasH: number;
    /** Testo principale della caption. */
    text: string;
    /** Sottotitolo opzionale a riga singola. */
    subtitle?: string;
    /** Colore pieno dello scrim. Default: '#000000'. */
    scrimColor?: string;
    /** Colore del testo principale. Default: quello che si legge meglio sullo scrim. */
    textColor?: string;
    /** Colore della subline. Default: il testo principale attenuato. */
    subtitleColor?: string;
    /** Opacità della zona piena dello scrim. Default: 1. */
    scrimOpacity?: number;
    /** Altezza della sfumatura come frazione di canvasH. Default: 0.12. */
    fadeRatio?: number;
    /** Font-size del testo principale. */
    fontSize: number;
    /** Font-size della subline. Default: ~55% di fontSize. */
    subtitleFontSize?: number;
    /** Moltiplicatore line-height del testo principale. Default: 1.3. */
    lineHeight?: number;
    /** Padding orizzontale dello scrim. Default: fontSize * CAPTION_PAD_H_RATIO (1.25). */
    paddingH?: number;
    /** Padding verticale del blocco testo. Default: fontSize * CAPTION_PAD_V_RATIO (0.75). */
    paddingV?: number;
    /** Funzione di misura del testo, nel font con cui la caption verrà disegnata. */
    measureFn?: MeasureFn;
}

/** Calcola font-size e wrapping per adattare blocchi di testo all'altezza disponibile. */
export function fitTextBlocks(
    blocks: TextBlockSpec[],
    maxWidthPx: number,
    availableHeight: number,
    gap: number,
    opts: FitOptions = {},
): FitResult {
    const minScale = opts.minScale ?? 0.6;
    const step = opts.step ?? 0.05;
    const measure = opts.measureFn ?? ((t: string, fs: number) => t.length * fs * 0.55);

    const compute = (scale: number, truncate: boolean): { blocks: FittedBlock[]; textHeight: number } => {
        const fitted = blocks.map(b => {
            const fontSize = Math.max(1, Math.round(b.baseFontSize * scale));
            const lineStep = fontSize * b.lineHeight;
            const lines = wrapText(
                b.text, maxWidthPx, fontSize,
                (t: string) => measure(t, fontSize, b.bold ?? false),
                truncate ? b.maxLines : undefined,
            );
            const blockHeight = fontSize + (lines.length - 1) * lineStep;
            return { fontSize, lines, lineStep, blockHeight };
        });
        const textHeight = fitted.reduce((sum, f) => sum + f.blockHeight, 0)
            + gap * Math.max(0, fitted.length - 1);
        return { blocks: fitted, textHeight };
    };

    // Shrink-to-fit: riduce la scala finché il testo entra in altezza
    for (let scale = 1; scale >= minScale - 1e-9; scale -= step) {
        const c = compute(scale, false);
        if (c.textHeight <= availableHeight) {
            return { scale, blocks: c.blocks, textHeight: c.textHeight, truncated: false };
        }
    }
    // Fallback: scala piena e troncamento a maxLines
    const c = compute(1, true);
    return { scale: 1, blocks: c.blocks, textHeight: c.textHeight, truncated: true };
}

/** Gap tra testo principale e subline come frazione di paddingV. */
export const CAPTION_SUBTITLE_GAP_RATIO = 0.4;
/** Offset dalla cima del font-box alla baseline tipografica. */
export const CAPTION_BASELINE_OFFSET_RATIO = 0.8;

/** Padding orizzontale della caption (multiplo di fontSize).
 *  1.25x garantisce una safe-zone visibile per non incollare il testo shrink-to-fit ai bordi. */
export const CAPTION_PAD_H_RATIO = 1.25;
/** Padding verticale della caption (multiplo di fontSize). */
export const CAPTION_PAD_V_RATIO = 0.75;

/** Impagina una caption: fascia piena in fondo con sfumatura verso l'immagine, titolo centrato e mai troncato, subline opzionale. */
export function buildCaption(opts: CaptionOptions): { ops: DrawOp[] } {
    const { canvasW, canvasH } = opts;
    const scrimColor = opts.scrimColor ?? '#000000';
    const scrimOpacity = opts.scrimOpacity ?? 1;
    const fadeRatio = opts.fadeRatio ?? 0.12;
    const fontSize = opts.fontSize;
    const subtitleFontSize = opts.subtitleFontSize ?? Math.round(fontSize * 0.55);
    const lineHeight = opts.lineHeight ?? 1.3;
    const paddingH = opts.paddingH ?? Math.round(fontSize * CAPTION_PAD_H_RATIO);
    const paddingV = opts.paddingV ?? Math.round(fontSize * CAPTION_PAD_V_RATIO);
    const measure = opts.measureFn ?? ((t: string, fs: number) => t.length * fs * 0.55);

    const textColor = opts.textColor ?? getReadableTextColor(scrimColor);
    const mutedColor = opts.subtitleColor ?? mutedTextColor(textColor, scrimColor);
    const lineStep = fontSize * lineHeight;

    const maxTextW = canvasW - paddingH * 2;
    const { lines, blockHeight } = fitTextBlocks(
        [{ text: opts.text, baseFontSize: fontSize, lineHeight, maxLines: Infinity, bold: true }],
        maxTextW, Number.POSITIVE_INFINITY, 0, { minScale: 1, measureFn: measure },
    ).blocks[0];

    const hasSubtitle = !!opts.subtitle;
    const subtitleLine = hasSubtitle
        ? wrapText(opts.subtitle!, maxTextW, subtitleFontSize, (t: string) => measure(t, subtitleFontSize, false), 1)[0]
        : '';
    const subtitleGap = Math.round(paddingV * CAPTION_SUBTITLE_GAP_RATIO);
    const contentHeight = blockHeight + (hasSubtitle ? subtitleGap + subtitleFontSize : 0);

    const flatH = Math.min(Math.ceil(contentHeight + paddingV * 2), canvasH);
    const fadeH = Math.round(canvasH * fadeRatio);

    const flatY = canvasH - flatH;
    const ops: DrawOp[] = [
        { kind: 'fade', x: 0, y: flatY - fadeH, w: canvasW, h: fadeH, color: scrimColor, from: 0, to: scrimOpacity },
        { kind: 'rect', x: 0, y: flatY, w: canvasW, h: flatH, fill: scrimColor, opacity: scrimOpacity },
    ];

    const centerX = canvasW / 2;
    const contentTop = flatY + (flatH - contentHeight) / 2;
    const firstBaselineY = contentTop + fontSize * CAPTION_BASELINE_OFFSET_RATIO;
    lines.forEach((line, i) => ops.push({
        kind: 'text', x: centerX, y: firstBaselineY + i * lineStep, text: line, size: fontSize, weight: 700,
        color: textColor, align: 'center', baseline: 'alphabetic',
    }));
    if (hasSubtitle) {
        const subtitleBaselineY = contentTop + blockHeight + subtitleGap + subtitleFontSize * CAPTION_BASELINE_OFFSET_RATIO;
        ops.push({
            kind: 'text', x: centerX, y: subtitleBaselineY, text: subtitleLine, size: subtitleFontSize, weight: 400,
            color: mutedColor, align: 'center', baseline: 'alphabetic',
        });
    }

    return { ops };
}

/** Impagina l'immagine di solo testo (stile `plain`) secondo `renderMode`. `measureFn` misura nel font che disegnerà;
 *  assente, una stima. */
export function layoutPlain(text: string, r: ImgBuildResolved, measureFn?: MeasureFn): { ops: DrawOp[]; width: number; height: number } {
    const { bgColor, textColor, ratio, maxWidth, lineHeight, renderMode } = r;

    // Il testo è disegnato in grassetto: si misura in grassetto.
    const boldMeasure = measureFn ? (t: string, fontSizePx: number) => measureFn(t, fontSizePx, true) : undefined;

    // Il padding è proporzionale al font base: testi grandi hanno margini grandi.
    const paddingPx = r.fontSize * 2;
    const targetRatio = parseRatio(ratio);
    const normalizedText = normalizeWhitespace(text);

    let finalWidth: number;
    let finalHeight: number;
    let lines: string[];
    // Font effettivamente renderizzato: pari al base, tranne in 'fit' dove può ridursi.
    let fontSize = r.fontSize;

    // Misura "baked" al font base, per le modalità che non scalano il testo.
    const bakedMeasure = boldMeasure ? (t: string) => boldMeasure(t, r.fontSize) : undefined;
    const measure = bakedMeasure ?? ((t: string) => approxTextWidth(t, r.fontSize));

    if (renderMode === 'exactInLine') {
        // ── Nessun wrap: il contenuto guida le dimensioni ─────────────────────
        lines = normalizedText.split('\n').map(l => l.trim() || ' ');

        const larghezzaMassimaTestoPx = Math.max(...lines.map(l => measure(l)));
        const contentW = larghezzaMassimaTestoPx + paddingPx * 2;
        const contentH = lines.length * (fontSize * lineHeight) + paddingPx * 2;

        if (contentW / contentH > targetRatio) {
            finalWidth = contentW;
            finalHeight = contentW / targetRatio;
        } else {
            finalHeight = contentH;
            finalWidth = contentH * targetRatio;
        }

    } else if (renderMode === 'wrap') {
        // ── Larghezza fissa a maxWidth, altezza segue il contenuto ────────────
        const larghezzaDisponibilePx = maxWidth - paddingPx * 2;
        lines = wrapText(normalizedText, larghezzaDisponibilePx, fontSize, bakedMeasure);

        const altezzaTotaleTestoPx = lines.length * (fontSize * lineHeight);
        finalWidth = maxWidth;
        finalHeight = Math.max(altezzaTotaleTestoPx + paddingPx * 2, finalWidth / targetRatio);

    } else if (renderMode === 'fixedRatio') {
        // ── fixedRatio: il ratio comanda, margini dinamici, ri-wrapping ───────
        let larghezza = maxWidth;
        let padding = larghezza * 0.05;
        lines = wrapText(normalizedText, larghezza - padding * 2, fontSize, bakedMeasure);

        let altezza = lines.length * (fontSize * lineHeight) + padding * 2;
        if (larghezza / altezza < targetRatio) {
            larghezza = altezza * targetRatio;
            padding = larghezza * 0.05;
            lines = wrapText(normalizedText, larghezza - padding * 2, fontSize, bakedMeasure);
            altezza = lines.length * (fontSize * lineHeight) + padding * 2;
            if (larghezza / altezza > targetRatio) {
                altezza = larghezza / targetRatio;
            }
        } else {
            altezza = larghezza / targetRatio;
        }

        finalWidth = larghezza;
        finalHeight = altezza;

    } else {
        // ── 'fit': box FISSO, il testo viene rimpicciolito (shrink-to-fit) per entrare ──
        finalWidth = maxWidth;
        finalHeight = maxWidth / targetRatio;
        // Un font troppo grande per il riquadro parte da quello che ci sta con i suoi margini, e le righe prima dell'ellissi sono
        // al massimo quelle che entrano: il testo non esce mai dall'immagine.
        const base = Math.min(r.fontSize, finalWidth / 5, finalHeight / 5);
        const altezza = finalHeight - base * 4;
        const righe = Math.max(1, Math.floor((altezza - base) / (base * lineHeight) + 1e-6) + 1);
        const fit = fitTextBlocks(
            [{ text: normalizedText, baseFontSize: base, lineHeight, maxLines: Math.min(r.maxLines, righe), bold: true }],
            finalWidth - base * 4,
            altezza,
            0,
            { minScale: r.minFontScale, measureFn },
        );
        lines = fit.blocks[0].lines;
        fontSize = fit.blocks[0].fontSize;
    }

    // Il massimo non si taglia qui: chi disegna rimpicciolisce l'immagine intera (`scalaEntroLimiti`).
    finalWidth = Math.max(Math.ceil(finalWidth), DIMENSIONE_MIN_PX);
    finalHeight = Math.max(Math.ceil(finalHeight), DIMENSIONE_MIN_PX);

    // Posizionamento verticale del blocco testo al centro del canvas
    const altezzaRigaPx = fontSize * lineHeight;
    const altezzaBloccoTestoPx = lines.length * altezzaRigaPx;
    const centraleX = finalWidth / 2;
    const primaRigaY = (finalHeight - altezzaBloccoTestoPx) / 2 + altezzaRigaPx / 2;

    const ops: DrawOp[] = [
        { kind: 'rect', x: 0, y: 0, w: finalWidth, h: finalHeight, fill: bgColor },
        ...lines.map((riga, i): DrawOp => ({
            kind: 'text', x: centraleX, y: primaRigaY + i * altezzaRigaPx, text: riga, size: fontSize, weight: 700,
            color: textColor, align: 'center', baseline: 'middle',
        })),
    ];
    return { ops, width: finalWidth, height: finalHeight };
}

/** Calcola un colore di testo attenuato preservando il contrasto minimo garantito. */
export function mutedTextColor(fgHex: string, bgHex: string, targetOpacity = 0.75, minContrast = 5.5): string {
    for (let opacity = targetOpacity; opacity <= 1; opacity += 0.05) {
        const candidate = mixHexColors(fgHex, bgHex, 1 - opacity);
        if (calcContrastRatio(candidate, bgHex) >= minContrast) return candidate;
    }
    return fgHex;
}


/** Converte la stringa ratio (es. '16:9') in valore decimale (fallback 4/3). */
function parseRatio(ratio: string): number {
    const match = /^(\d+):(\d+)$/.exec(ratio);
    if (!match) return 4 / 3;
    const denominatore = Number(match[2]);
    return denominatore === 0 ? 4 / 3 : Number(match[1]) / denominatore;
}

/** Spezza il testo in righe entro maxWidthPx. */
export function wrapText(text: string, maxWidthPx: number, fontSizePx: number, measureFn?: (t: string) => number, maxLines?: number): string[] {
    const measure = measureFn ?? ((t: string) => t.length * fontSizePx * 0.55);

    const righe = text.split('\n').flatMap(paragrafo => {
        const p = paragrafo.trim();
        // Riga vuota → spazio singolo per preservare la spaziatura verticale
        if (!p) return [' '];

        // Gli spazi non separabili (NBSP, spazio stretto, spazio delle cifre) tengono unite le parole: «10 km», «« Bonjour »».
        const parole: string[] = p.split(/[^\S   ]+/);
        const righe: string[] = [];
        let rigaCorrente = '';

        for (const parola of parole) {
            // Parola più lunga della riga: spezzala grafema per grafema (mai a metà di un'emoji composta o di una bandiera)
            if (measure(parola) > maxWidthPx) {
                if (rigaCorrente) { righe.push(rigaCorrente); rigaCorrente = ''; }
                // Quanti grafemi stanno in una riga si cerca per bisezione: provarli uno a uno misurerebbe prefissi sempre più
                // lunghi, e un testo senza spazi (cinese, giapponese) costerebbe il quadrato della sua lunghezza.
                let resto = graphemes(parola);
                while (resto.length) {
                    let lo = 1, hi = resto.length;
                    while (lo < hi) {
                        const mid = (lo + hi + 1) >> 1;
                        if (measure(resto.slice(0, mid).join('')) <= maxWidthPx) lo = mid; else hi = mid - 1;
                    }
                    const pezzo = resto.slice(0, lo).join('');
                    resto = resto.slice(lo);
                    if (resto.length) righe.push(pezzo); else rigaCorrente = pezzo;
                }
                continue;
            }
            // Prima parola della riga corrente
            if (!rigaCorrente) { rigaCorrente = parola; continue; }
            // La parola ci sta: aggiungila alla riga corrente
            const candidato = rigaCorrente + ' ' + parola;
            if (measure(candidato) <= maxWidthPx) {
                rigaCorrente = candidato;
            } else {
                // Non ci sta: chiudi la riga corrente e inizia una nuova
                righe.push(rigaCorrente);
                rigaCorrente = parola;
            }
        }
        if (rigaCorrente) righe.push(rigaCorrente);
        return righe;
    });

    // Troncamento con ellissi se supera maxLines
    if (maxLines && righe.length > maxLines) {
        const tenute = righe.slice(0, maxLines);
        const grafemi = graphemes(tenute[maxLines - 1].trimEnd());
        let ultima = grafemi.join('');
        while (ultima && measure(ultima + '…') > maxWidthPx) {
            grafemi.pop();
            ultima = grafemi.join('').trimEnd();
        }
        tenute[maxLines - 1] = ultima + '…';
        return tenute;
    }
    return righe;
}

/** I grafemi di `text` (ciò che chi legge vede come un carattere: «🇮🇹», «👩🏽‍🔧», «é»). */
function graphemes(text: string): string[] {
    return Array.from(graphemeSegmenter.segment(text), s => s.segment);
}
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Stima la larghezza in pixel di una stringa senza canvas. */
function approxTextWidth(text: string, fontSize: number): number {
    return text.length * fontSize * 0.55;
}

/** Porta il testo in NFC (`e` + accento combinante → `é`, la forma che si misura e si disegna),
 *  normalizza i ritorni a capo e comprime gli spazi multipli. */
export function normalizeWhitespace(text: string): string {
    return text
        .normalize('NFC')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(riga => riga.replace(/[^\S   ]+/g, ' ').trim())
        .join('\n');
}
