import { DOCUMENT, Injectable, inject } from '@angular/core';
import { AppearanceService } from './appearance.service';
import { SystemFont, systemFontWebStack } from '../font-system';
import { ContestoSito } from '../../../site';
import { canvasToBlob, cssFont, measureWith, paintOps } from './img-draw';
import {
    CAPTION_PAD_H_RATIO, CAPTION_PAD_V_RATIO, DIMENSIONE_MAX_PX, PILL_SUBTITLE_GAP_RATIO, buildCaption, buildPill, fitTextBlocks, layoutPlain,
    normalizeWhitespace, type CaptionOptions, type ImgBuildResolved, type ImgRenderMode, type PillOptions,
} from './img-layout';

export type {
    CaptionOptions, FitOptions, FitResult, FittedBlock, ImgBuildResolved, ImgRenderMode, PillOptions, PillResult, TextBlockSpec,
} from './img-layout';
import { injectIsBrowser } from '../utils/platform';

/** Servizio di generazione immagini a partire da testo: l'impaginazione (`img-layout.ts`, pura, usata anche dal server per le
 *  og:image) produce operazioni di disegno (`img-draw.ts`), che un solo pittore disegna su un canvas 2D. Qui restano il tema,
 *  i font e le immagini di partenza, cioè ciò che vive nel browser. */

// ─── Tipi pubblici ────────────────────────────────────────────────────────────

/** Opzioni per i metodi istanza (default letti dal tema). */
export interface ImgBuildOptions {
    /** Ruolo colore (bottone/CTA) da usare al posto del brand puro. Default: assente. */
    colorRole?: 'primary' | 'secondary';
    /** Colore di sfondo. Default: brand puro (`colorTema`), o semantico se `colorRole` è presente. */
    bgColor?: string;
    /** Colore del testo esadecimale. Default: calcolato per massimo contrasto WCAG sul bgColor. */
    textColor?: string;
    /** Dimensione del font in pixel. Default: 40. */
    fontSize?: number;
    /** Font di sistema (es. `SystemFont.Roboto`). Default: il font web risolto del sito (corpo). */
    fontFamily?: SystemFont;
    /** Rapporto d'aspetto dell'immagine finale. Default: '4:3'. */
    ratio?: '4:3' | '16:9' | '1:1' | '9:16';
    /** Larghezza massima in pixel. Default: 1000. */
    maxWidth?: number;
    /** Moltiplicatore di interlinea rispetto al fontSize. Default: 1.4. */
    lineHeight?: number;
    /** Modalità di layout. Default: 'wrap'. */
    renderMode?: ImgRenderMode;
    /** Solo per renderMode 'fit': scala minima del font prima di troncare. Default: 0.5. */
    minFontScale?: number;
    /** Solo per renderMode 'fit': righe massime prima del troncamento con ellissi. Default: 6. */
    maxLines?: number;
}

/** Opzioni per overlay pill con posizionamento automatico via corner/margin. */
export interface PillOverlayOptions extends Omit<PillOptions, 'x' | 'y' | 'anchorCenterY' | 'maxWidth' | 'bgColor' | 'measureFn'> {
    /** Colore di sfondo. Default: brand puro (`colorTema`), o semantico se `colorRole` è presente. */
    bgColor?: string;
    /** Ruolo colore (bottone/CTA) da usare al posto del brand puro. Default: assente. */
    colorRole?: 'primary' | 'secondary';
    /** Angolo del canvas su cui ancorare il pill. Default: 'bottom-left'. */
    corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    /** Distanza dai bordi del canvas in px. Default: 24. */
    margin?: number;
    /** Larghezza massima del pill. Default: larghezza canvas - margin * 2. */
    maxWidth?: number;
    /** Stack font del pill. Default: il font del corpo del sito. */
    fontFamily?: string;
}

/** Opzioni di adattamento dell'immagine di base al canvas finale. */
export interface ImageCanvasOptions {
    /** Larghezza finale del canvas. */
    width?: number;
    /** Altezza finale del canvas. */
    height?: number;
    /** Modalità di adattamento proporzioni. 'cover'/'contain' sono le classiche CSS; 'cropTop'
     *  riempie sempre la larghezza intera e, se l'immagine supera targetH, ritaglia dal basso —
     *  mai zoomata sui lati (a differenza di 'cover'), mai deformata. Default: 'cover'. */
    fit?: 'cover' | 'contain' | 'cropTop';
    /** Modalità di disegno dello sfondo ('direct' | 'blurred'). Default: 'direct'. */
    background?: 'direct' | 'blurred';
    /** Disegno dell'immagine nitida sopra lo sfondo sfocato ('contain' | 'inset' | 'none'). */
    foreground?: 'contain' | 'inset' | 'none';
    /** Solo con foreground: 'inset'. Altezza massima del riquadro nitido (frazione di height). Default: 0.5. */
    insetHeightRatio?: number;
    /** Colore di riempimento iniziale del canvas (previene trasparenze indesiderate). */
    backdropColor?: string;
}

/** Opzioni per overlay caption con scrimColor opzionale da tema. */
export interface CaptionOverlayOptions extends Omit<CaptionOptions, 'canvasW' | 'canvasH' | 'measureFn' | 'scrimColor'> {
    /** Colore pieno dello scrim. Default: brand puro (`colorTema`), o semantico se `colorRole` è presente. */
    scrimColor?: string;
    /** Ruolo colore (bottone/CTA) da usare al posto del brand puro. Default: assente. */
    colorRole?: 'primary' | 'secondary';
    /** Stack font della caption. Default: il font del corpo del sito. */
    fontFamily?: string;
}

/** Opzioni per {@link ImgBuilderService.buildCanvasWithFittedCaption}: come
 *  {@link CaptionOverlayOptions}, meno `minFontScale`/`maxLines` — li calcola da sé (`canvasH` è
 *  già dimensionato per la scala piena, passarli non avrebbe alcun effetto: la prima scala
 *  tentata da `fitTextBlocks` è sempre 1 ed entra sempre) — e con `maxImageRatio` in aggiunta. */
export interface FittedCaptionOptions extends Omit<CaptionOverlayOptions, 'minFontScale' | 'maxLines'> {
    /** Tetto opzionale all'altezza della zona immagine, come frazione della larghezza canvas (0-1). L'immagine resta sempre nitida e per intero in larghezza: se supera il tetto viene ritagliata dal basso, mai zoomata sui lati. Un valore non positivo è trattato come assente. Default: nessun tetto, il canvas cresce in altezza quanto serve. */
    maxImageRatio?: number;
}

/** Specifica per {@link ImgBuilderService.buildCanvas}/`buildBlob`/`buildFile`: un solo punto
 *  d'ingresso per tutte le combinazioni stile × formato offerte dal servizio, invece di un metodo
 *  per ciascuna (`buildCanvasWithPill`, `buildBlobWithPill`, `buildFileWithPill`, `...WithCaption`,
 *  `...WithFittedCaption`...). `style` sceglie quale implementazione privata chiamare — vedi
 *  `buildPlainCanvas`/`buildPillCanvas`/`buildCaptionCanvas`/`buildFittedCaptionCanvas`. */
export type ImgBuildSpec =
    | { style: 'plain'; text: string; opts?: ImgBuildOptions }
    | { style: 'pill'; imageSrc: string | Blob; pillOpts: PillOverlayOptions; imgOpts?: ImageCanvasOptions }
    | { style: 'caption'; imageSrc: string | Blob; captionOpts: CaptionOverlayOptions; imgOpts?: ImageCanvasOptions }
    | { style: 'fittedCaption'; imageSrc: string | Blob; captionOpts: FittedCaptionOptions; imgOpts?: Pick<ImageCanvasOptions, 'width' | 'backdropColor'> };

// ─── Servizio ──────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class ImgBuilderService {
    private readonly theme = inject(AppearanceService);
    private readonly document = inject(DOCUMENT);

    /** Falso in SSR: buildCanvas lancia se chiamato fuori dal browser. */
    private readonly isBrowser = injectIsBrowser();

    // ============================================================
    // ─── Metodi istanza (leggono i Signal del tema come default) ─
    // ============================================================

    /** Genera il canvas secondo lo `style` scelto in `spec` (solo browser, null in SSR). Un solo
     *  punto d'ingresso per tutte le combinazioni offerte dal servizio — vedi {@link ImgBuildSpec}.
     *  Le implementazioni per stile restano private: si passa sempre da qui. */
    async buildCanvas(spec: ImgBuildSpec): Promise<HTMLCanvasElement | null> {
        if (!this.isBrowser) return null;
        switch (spec.style) {
            case 'plain': return this.buildPlainCanvas(spec.text, spec.opts);
            case 'pill': return this.buildPillCanvas(spec.imageSrc, spec.pillOpts, spec.imgOpts);
            case 'caption': return this.buildCaptionCanvas(spec.imageSrc, spec.captionOpts, spec.imgOpts);
            case 'fittedCaption': return this.buildFittedCaptionCanvas(spec.imageSrc, spec.captionOpts, spec.imgOpts);
        }
    }

    /** Come `buildCanvas`, ma restituisce direttamente un Blob WebP (utile per download o
     *  condivisione via Web Share API) — più leggero del PNG a parità di qualità visiva, supportato
     *  da `canvas.toBlob` in tutti i browser rilevanti (incluso Safari/iOS dal 2020). */
    async buildBlob(spec: ImgBuildSpec): Promise<Blob | null> {
        const canvas = await this.buildCanvas(spec);
        if (!canvas) return null;
        return canvasToBlob(canvas, 'image/webp');
    }

    /** Come `buildCanvas`, ma restituisce direttamente un File WebP pronto per un FormData o upload. */
    async buildFile(spec: ImgBuildSpec, filename = 'immagine.webp'): Promise<File | null> {
        const blob = await this.buildBlob(spec);
        return blob ? new File([blob], filename, { type: 'image/webp' }) : null;
    }

    // ── Implementazioni per stile — private: sempre da buildCanvas/buildBlob/buildFile ─────────

    private async buildPlainCanvas(text: string, opts: ImgBuildOptions = {}): Promise<HTMLCanvasElement> {
        const r = this.resolveOptions(opts);
        await this.loadFonts(r.fontFamily);
        const font = cssFont(r.fontFamily);
        const measureCtx = this.document.createElement('canvas').getContext('2d')!;
        const { ops, width, height } = layoutPlain(text, r, measureWith(measureCtx, font));

        const canvas = this.document.createElement('canvas');
        canvas.width = Math.ceil(width);
        canvas.height = Math.ceil(height);
        paintOps(canvas.getContext('2d')!, ops, font);
        return canvas;
    }

    /** Sovrappone un badge/pill di testo a un'immagine esistente. */
    private async buildPillCanvas(
        imageSrc: string | Blob,
        pillOpts: PillOverlayOptions,
        imgOpts: ImageCanvasOptions = {},
    ): Promise<HTMLCanvasElement> {
        const fontFamily = pillOpts.fontFamily ?? ContestoSito.config.fonts.principale;
        await this.loadFonts(fontFamily);
        const { baseImg, width, height, canvas, ctx } = await this.prepareBaseCanvas(imageSrc, imgOpts);

        const bgColor = pillOpts.bgColor ?? this.roleColors(pillOpts.colorRole)[0];
        ImgBuilderService.drawImageBackground(ctx, baseImg, width, height, imgOpts, imgOpts.backdropColor ?? bgColor);

        const font = cssFont(fontFamily);
        const measureFn = measureWith(ctx, font);

        const margin = pillOpts.margin ?? 24;
        const corner = pillOpts.corner ?? 'bottom-left';
        const maxWidth = pillOpts.maxWidth ?? (width - margin * 2);
        const basePill = { ...pillOpts, bgColor, maxWidth, measureFn };

        // Probe per calcolare le dimensioni del pill, poi calcolo coordinate effettive
        const probe = buildPill({ ...basePill, x: 0, y: 0 });
        const x = corner.endsWith('right') ? width - margin - probe.width : margin;
        const y = corner.startsWith('bottom') ? height - margin - probe.height : margin;

        paintOps(ctx, buildPill({ ...basePill, x, y }).ops, font);
        return canvas;
    }

    /** Sovrappone una caption (scrim + testo) a un'immagine esistente. */
    private async buildCaptionCanvas(
        imageSrc: string | Blob,
        captionOpts: CaptionOverlayOptions,
        imgOpts: ImageCanvasOptions = {},
    ): Promise<HTMLCanvasElement> {
        const fontFamily = captionOpts.fontFamily ?? ContestoSito.config.fonts.principale;
        await this.loadFonts(fontFamily);
        const { baseImg, width, height, canvas, ctx } = await this.prepareBaseCanvas(imageSrc, imgOpts);

        const scrimColor = captionOpts.scrimColor ?? this.roleColors(captionOpts.colorRole)[0];
        ImgBuilderService.drawImageBackground(ctx, baseImg, width, height, imgOpts, imgOpts.backdropColor ?? scrimColor);

        const font = cssFont(fontFamily);
        const { ops } = buildCaption({ ...captionOpts, canvasW: width, canvasH: height, scrimColor, measureFn: measureWith(ctx, font) });
        paintOps(ctx, ops, font);
        return canvas;
    }

    /** Come `buildCaptionCanvas`, ma calcola da sé l'altezza della fascia testo (dal contenuto reale, mai troncato) e la compone SOTTO l'immagine invece di sovrapporla. L'immagine resta sempre nitida, a piena larghezza e per intero (salvo `maxImageRatio`, che ritaglia solo il fondo). Passaggio verso il testo: dissolvenza, non riga netta. */
    private async buildFittedCaptionCanvas(
        imageSrc: string | Blob,
        captionOpts: FittedCaptionOptions,
        imgOpts: Pick<ImageCanvasOptions, 'width' | 'backdropColor'> = {},
    ): Promise<HTMLCanvasElement> {
        const width = imgOpts.width ?? 1200;
        const fontSize = captionOpts.fontSize ?? Math.round(width * 0.04);
        const fontFamily = captionOpts.fontFamily ?? ContestoSito.config.fonts.principale;
        await this.loadFonts(fontFamily);
        const font = cssFont(fontFamily);
        const lineHeight = captionOpts.lineHeight ?? 1.3;
        const paddingH = captionOpts.paddingH ?? Math.round(fontSize * CAPTION_PAD_H_RATIO);
        const paddingV = captionOpts.paddingV ?? Math.round(fontSize * CAPTION_PAD_V_RATIO);
        // ctx di sola misura: measureText dipende solo dal font impostato su ctx, non dalle
        // dimensioni del canvas — stessa identica misura che darebbe il ctx (canvas diverso,
        // stesso font) che disegna il risultato più sotto, quindi nessuno scarto da coprire.
        const measureCtx = this.document.createElement('canvas').getContext('2d')!;
        const measureFn = measureWith(measureCtx, font);

        // Altezza della fascia testo dal solo contenuto — nessun tetto arbitrario: non condivide
        // più il canvas con l'immagine, non le serve lasciarle margine. Stesso percorso che
        // `buildCaption` usa per il blocco titolo (fitTextBlocks, altezza infinita, scala 1: mai
        // troncato), sincronizzati per costruzione, non per copia-incolla della formula.
        const maxTextW = width - paddingH * 2;
        const { lines, blockHeight } = fitTextBlocks(
            [{ text: normalizeWhitespace(captionOpts.text), baseFontSize: fontSize, lineHeight, maxLines: Infinity, bold: true }],
            maxTextW, Number.POSITIVE_INFINITY, 0, { minScale: 1, measureFn },
        ).blocks[0];
        const subtitleFontSize = captionOpts.subtitleFontSize ?? Math.round(fontSize * 0.55);
        const subtitleGap = Math.round(paddingV * PILL_SUBTITLE_GAP_RATIO);
        const contentHeight = blockHeight + (captionOpts.subtitle ? subtitleGap + subtitleFontSize : 0);
        const textZoneH = Math.ceil(contentHeight + paddingV * 2);
        const maxLines = lines.length;

        const baseImg = await ImgBuilderService.loadImage(imageSrc);
        const naturalH = Math.round(width / (baseImg.naturalWidth / baseImg.naturalHeight));
        // Nessun tetto di default: l'immagine è mostrata per intero (il canvas si allunga per
        // contenerla) a prescindere da quanto testo segue sotto. `maxImageRatio` resta un limite
        // opt-in per chi vuole esplicitamente contenere l'altezza della zona immagine. Il
        // DIMENSIONE_MAX_PX è solo una rete di sicurezza contro canvas aberranti (es. un'immagine
        // fotografata in verticale strettissima), non un tetto di design come lo era 0.6 di default.
        const imageZoneH = captionOpts.maxImageRatio != null && captionOpts.maxImageRatio > 0
            ? Math.min(naturalH, Math.round(width * captionOpts.maxImageRatio))
            : Math.min(naturalH, DIMENSIONE_MAX_PX);

        const canvasH = imageZoneH + textZoneH;
        const canvas = this.document.createElement('canvas');
        canvas.width = width;
        canvas.height = canvasH;
        const ctx = canvas.getContext('2d')!;

        // Stesso drawImageBackground di 'pill'/'caption' — solo con fit: 'cropTop' invece del
        // 'cover' di default: un unico framework di compositing per tutto il servizio, non due
        // percorsi paralleli. Il riempimento iniziale che fa da sé (backdropColor) resta qui solo
        // di sicurezza: 'cropTop' su una zona alta al più quanto l'immagine (vedi imageZoneH sopra)
        // la riempie sempre per intero, non lascia mai margini da coprire.
        const scrimColor = captionOpts.scrimColor ?? this.roleColors(captionOpts.colorRole)[0];
        ImgBuilderService.drawImageBackground(ctx, baseImg, width, imageZoneH, { fit: 'cropTop' }, imgOpts.backdropColor ?? scrimColor);

        const { ops } = buildCaption({
            ...captionOpts, canvasW: width, canvasH, scrimColor, measureFn, fontSize, maxLines,
        });
        paintOps(ctx, ops, font);

        return canvas;
    }

    /** Risolve il `colorRole` nel colore del tema. Default (nessun `colorRole`) = brand puro
     *  (`colorTema`); `primary` è il colore delle azioni, che può differire dal brand. */
    private roleColors(colorRole?: 'primary' | 'secondary'): [string, string] {
        if (colorRole === 'secondary') return [this.theme.colorSecondary(), this.theme.colorSecondaryText()];
        if (colorRole === 'primary') return [this.theme.colorPrimary(), this.theme.colorPrimaryText()];
        return [this.theme.colorTema(), this.theme.colorTemaText()];
    }

    private async prepareBaseCanvas(imageSrc: string | Blob, imgOpts: ImageCanvasOptions) {
        const baseImg = await ImgBuilderService.loadImage(imageSrc);
        const naturalRatio = baseImg.naturalWidth / baseImg.naturalHeight;
        let width = imgOpts.width;
        let height = imgOpts.height;
        if (width && !height) height = Math.round(width / naturalRatio);
        else if (height && !width) width = Math.round(height * naturalRatio);
        else if (!width || !height) { width = baseImg.naturalWidth; height = baseImg.naturalHeight; }

        const canvas = this.document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d')!;
        return { baseImg, width, height, canvas, ctx };
    }

    /** Risolve le opzioni con i valori correnti del tema. */
    private resolveOptions(opts: ImgBuildOptions): ImgBuildResolved {
        const [roleBg, roleText] = this.roleColors(opts.colorRole);
        return {
            bgColor: opts.bgColor ?? roleBg,
            textColor: opts.textColor ?? roleText,
            fontSize: opts.fontSize ?? 40,
            // opts.fontFamily è una voce di SystemFont: va risolta nello stack CSS reale,
            // altrimenti il canvas riceve la chiave (es. "Roboto") invece del font stack.
            fontFamily: opts.fontFamily ? systemFontWebStack(opts.fontFamily) : ContestoSito.config.fonts.principale,
            ratio: opts.ratio ?? '4:3',
            maxWidth: opts.maxWidth ?? 1000,
            lineHeight: opts.lineHeight ?? 1.4,
            renderMode: opts.renderMode ?? 'wrap',
            minFontScale: opts.minFontScale ?? 0.5,
            maxLines: opts.maxLines ?? 6,
        };
    }

    /** Aspetta i font di `stack` (regular e grassetto) prima di misurare e disegnare: il canvas non li aspetta da sé, e
     *  con un `@font-face` non ancora scaricato misurerebbe e disegnerebbe il font di ripiego. Un font che non arriva
     *  non blocca l'immagine: si disegna col ripiego dello stack. */
    private async loadFonts(stack: string): Promise<void> {
        const fonts = this.document.fonts;
        if (!fonts) return;
        await Promise.all(([400, 700] as const).map(weight => fonts.load(`${weight} 40px ${stack}`))).catch(() => undefined);
    }

    /** Carica un'immagine da URL o Blob in un elemento Image. */
    private static loadImage(src: string | Blob): Promise<HTMLImageElement> {
        return new Promise((resolve, reject) => {
            const objectUrl = typeof src !== 'string' ? URL.createObjectURL(src) : null;
            const finalSrc = objectUrl ?? (src as string);
            const img = new Image();
            if (typeof src === 'string' && /^https?:\/\//.test(src)) img.crossOrigin = 'anonymous';
            img.onload = () => { if (objectUrl) URL.revokeObjectURL(objectUrl); resolve(img); };
            img.onerror = () => { if (objectUrl) URL.revokeObjectURL(objectUrl); reject(new Error('Caricamento immagine fallito')); };
            img.src = finalSrc;
        });
    }

    /** Disegna l'immagine nel riquadro target adattando le proporzioni. 'cropTop' riempie sempre
     *  la larghezza intera e ritaglia dal basso se l'altezza naturale supera `targetH` — MAI
     *  zoomata sui lati (a differenza di 'cover', che dovendo riempire anche l'eccesso di altezza
     *  ritaglierebbe i lati di un'immagine larga) e MAI deformata: quello che il chiamante ha
     *  caricato è quello che si vede, al più più basso. Se l'immagine è già più bassa di
     *  `targetH`, nessun ritaglio — nessun padding aggiunto sotto: chi chiama dimensiona la
     *  propria zona di conseguenza (vedi `buildFittedCaptionCanvas`). */
    private static drawImageFit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, targetW: number, targetH: number, fit: 'cover' | 'contain' | 'cropTop'): void {
        const srcRatio = img.naturalWidth / img.naturalHeight;
        const targetRatio = targetW / targetH;
        if (fit === 'cover') {
            let sw = img.naturalWidth, sh = img.naturalHeight;
            if (srcRatio > targetRatio) { sw = sh * targetRatio; } else { sh = sw / targetRatio; }
            const sx = (img.naturalWidth - sw) / 2;
            const sy = (img.naturalHeight - sh) / 2;
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        } else if (fit === 'contain') {
            let dw = targetW, dh = targetW / srcRatio;
            if (dh > targetH) { dh = targetH; dw = targetH * srcRatio; }
            const dx = (targetW - dw) / 2;
            const dy = (targetH - dh) / 2;
            ctx.drawImage(img, dx, dy, dw, dh);
        } else {
            const scale = targetW / img.naturalWidth;
            const sh = Math.min(img.naturalHeight, targetH / scale);
            ctx.drawImage(img, 0, 0, img.naturalWidth, sh, 0, 0, targetW, sh * scale);
        }
    }

    /** Raggio di blur proporzionale per lo sfondo sfocato. */
    private static readonly BLURRED_BG_RATIO = 0.025;

    /** Disegna lo sfondo dell'immagine secondo le opzioni specificate. */
    private static drawImageBackground(ctx: CanvasRenderingContext2D, img: HTMLImageElement, targetW: number, targetH: number, opts: ImageCanvasOptions, backdropColor: string): void {
        ctx.fillStyle = backdropColor;
        ctx.fillRect(0, 0, targetW, targetH);

        if ((opts.background ?? 'direct') === 'direct') {
            ImgBuilderService.drawImageFit(ctx, img, targetW, targetH, opts.fit ?? 'cover');
            return;
        }

        const blurPx = Math.max(1, Math.round(Math.min(targetW, targetH) * ImgBuilderService.BLURRED_BG_RATIO));
        ctx.save();
        ctx.filter = `blur(${blurPx}px)`;
        ImgBuilderService.drawImageFit(ctx, img, targetW, targetH, 'cover');
        ctx.restore();

        const foreground = opts.foreground ?? 'contain';
        if (foreground === 'none') return;

        if (foreground === 'contain') {
            ImgBuilderService.drawImageFit(ctx, img, targetW, targetH, 'contain');
            return;
        }

        const maxInsetH = Math.round(targetH * (opts.insetHeightRatio ?? 0.5));
        const srcRatio = img.naturalWidth / img.naturalHeight;
        let insetW = maxInsetH * srcRatio;
        let insetH = maxInsetH;
        if (insetW > targetW) { insetW = targetW; insetH = insetW / srcRatio; }
        const dx = Math.round((targetW - insetW) / 2);
        ctx.drawImage(img, dx, 0, insetW, insetH);
    }
}
