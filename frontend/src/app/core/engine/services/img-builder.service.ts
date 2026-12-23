import { DOCUMENT, Injectable, inject } from '@angular/core';
import { AppearanceService } from './appearance.service';
import { AssetService } from './asset.service';
import { TranslateService } from './translate.service';
import { SystemFont, choiceKey, systemFontWebStack, type ResolvedFontChoice } from '../font-system';
import type { OgTipo } from '../design-system-presets';
import { componiTestiOg, derivaOg, stileTitoliDi } from '../og-derivato';
import { getReadableTextColor } from '../utils/color';
import { ContestoSito } from '../../../site';
import { canvasToBlob, cssFont, measureWith, nomeImmagine, paintOps, type DrawOp, type MeasureFn } from './img-draw';
import { buildOgCard, MISURE_BADGE, misuraConSpaziatura, prepara, scalaOps, trasformaTesto, type OgMotore, type Riquadro, type Tela } from './og-card';
import {
    coloreChip, coloriOpachi, misureRitagliabili, opsEtichetta, opsVelo, RIDUZIONE_VELO, stileEditoriale, testoCopertina, veloMinimo, zoneEditoriale,
    type OgTestiCard,
} from './og-foto';
import {
    CAPTION_PAD_H_RATIO, CAPTION_PAD_V_RATIO, DIMENSIONE_MAX_PX, DIMENSIONE_MIN_PX, CAPTION_SUBTITLE_GAP_RATIO, buildCaption, scalaEntroLimiti, fitTextBlocks, layoutPlain,
    mutedTextColor, normalizeWhitespace, type CaptionOptions, type ImgBuildResolved, type ImgRenderMode,
} from './img-layout';

export type {
    CaptionOptions, FitOptions, FitResult, FittedBlock, ImgBuildResolved, ImgRenderMode, TextBlockSpec,
} from './img-layout';
import { injectIsBrowser } from '../utils/platform';
import { isRtlText } from '../utils/lang-tag';
import { pickLocaleText } from '../siteBuilder';

/** Servizio di generazione immagini a partire da testo: l'impaginazione (`img-layout.ts`, pura, usata anche dal server per le
 *  og:image) produce operazioni di disegno (`img-draw.ts`), che un solo pittore disegna su un canvas 2D. Qui restano il tema,
 *  i font e le immagini di partenza, cioè ciò che vive nel browser. */

// ─── Tipi pubblici ────────────────────────────────────────────────────────────

/** Colori pieni del sito: il brand (`colorTema`), o quello dei bottoni `primary` e `secondary`. */
export type ImgColorRole = 'brand' | 'primary' | 'secondary';

/** Il testo principale come i titoli del sito: `font.titoli` col suo `font.stile` (maiuscolo, spaziatura). */
export interface HeadingFontOption {
    /** Default: `true`, o `false` con un `fontFamily`, che allora vale per tutto il testo. Con `false` senza `fontFamily`: il font
     *  del corpo. Con `true` `fontFamily` vale per il sottotitolo. */
    headingFont?: boolean;
}

/** Opzioni per i metodi istanza (default letti dal tema). */
export interface ImgBuildOptions extends HeadingFontOption {
    /** Un colore del sito al posto della superficie del tema. Default: assente. */
    colorRole?: ImgColorRole;
    /** Colore di sfondo. Default: la superficie del tema, come nelle og:image, o quello di `colorRole`. */
    bgColor?: string;
    /** Colore del testo esadecimale. Default: quello dei titoli del tema; con `bgColor`, il più leggibile su quello sfondo. */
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

/** Opzioni dello stile `pill`: l'etichetta della `scheda` delle og:image (riquadro del tema, filetto d'accento), in un angolo della
 *  foto. */
export interface PillOverlayOptions extends HeadingFontOption {
    /** Testo principale, in grassetto. */
    text: string;
    /** Sottotitolo, fino a due righe. */
    subtitle?: string;
    /** Icona del sito accanto all'etichetta. Su una foto stretta non c'è. Default: `false`. */
    brand?: boolean;
    /** Angolo della foto. Default: 'bottom-left'. */
    corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    /** Distanza dai bordi in px. Default: 24. */
    margin?: number;
    /** Larghezza massima, icona compresa. Default, e tetto: larghezza canvas - margin * 2. */
    maxWidth?: number;
    /** Colore di sfondo. Default: la superficie del tema, come nelle og:image, o quello di `colorRole`. Con un colore scelto non c'è
     *  il filetto. */
    bgColor?: string;
    /** Un colore del sito al posto della superficie del tema. Default: assente. */
    colorRole?: ImgColorRole;
    /** Colore del testo principale. Default: quello dei titoli del tema; con un colore scelto, il più leggibile lì sopra. */
    textColor?: string;
    /** Colore del sottotitolo. Default: quello del testo del tema, o il testo principale attenuato. */
    subtitleColor?: string;
    /** Dimensione del testo principale: un testo lungo si riduce fino a circa il 60%, poi si tronca. Default: 40. */
    fontSize?: number;
    /** Default: ~55% di `fontSize`. */
    subtitleFontSize?: number;
    /** Interlinea del testo principale. Default: 1.2. */
    lineHeight?: number;
    /** Righe massime del testo principale. Default: 3. */
    maxLines?: number;
    /** Spazio a sinistra e a destra del testo. Default: ~58% di `fontSize`. */
    hPadL?: number;
    hPadR?: number;
    /** Spazio sopra e sotto il testo. Default: ~46% di `fontSize`. */
    vPad?: number;
    /** Opacità del riquadro. Default: 1. */
    fillOpacity?: number;
    /** Stack font. Default: il font del corpo del sito. */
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

/** Opzioni dello stile `fittedCaption`. */
export interface FittedCaptionOptions extends Omit<CaptionOptions, 'canvasW' | 'canvasH' | 'measureFn' | 'fontSize'>, HeadingFontOption {
    /** Default: 4% della larghezza. */
    fontSize?: number;
    /** Un colore del sito al posto della superficie del tema. Default: assente. */
    colorRole?: ImgColorRole;
    /** Stack font della caption. Default: il font del corpo del sito. */
    fontFamily?: string;
    /** Tetto opzionale all'altezza della zona immagine, come frazione della larghezza canvas (0-1). L'immagine resta sempre nitida e per intero in larghezza: se supera il tetto viene ritagliata dal basso, mai zoomata sui lati. Un valore non positivo è trattato come assente. Default: nessun tetto, il canvas cresce in altezza quanto serve. */
    maxImageRatio?: number;
}

/** Impaginazioni dello stile `card`: quelle delle og:image tranne la `scheda`, pensata per le anteprime dei link. */
export type CardLayout = Exclude<OgTipo, 'scheda'>;

/** Formati dello stile `card`. */
export type CardRatio = '1.91:1' | '16:9' | '4:3' | '1:1' | '4:5' | '9:16';

/** Opzioni dello stile `card`: l'aspetto (tono, superfici, accento, marchio, font) viene dal design system, come nelle og:image. */
export interface CardOptions {
    /** Impaginazione. Default: `og.tipo` del design system, o del ruolo; dove è `scheda`, `editoriale`. */
    layout?: CardLayout;
    /** Ruolo di design (`ruoloPagina`) di cui prendere l'aspetto. Default: quello del sito. */
    role?: string;
    /** Default: `'1.91:1'`, il formato delle og:image. */
    ratio?: CardRatio;
    /** Larghezza in pixel. Default: 1200. */
    width?: number;
    /** Foto della card (URL o `Blob`). Assente, `null` o vuota: solo testo. */
    image?: string | Blob | null;
    /** La foto senza testi né marchio. Default: `og.soloFoto` del design system, o del ruolo. */
    imageOnly?: boolean;
    /** Il marchio del sito (icona, nome e la fascia che li contiene). `false` lo toglie, `true` lo mette anche dove il design system
     *  lo spegne. Default: `og.marchio` del design system, o del ruolo. */
    brand?: boolean;
    /** Lingua dei testi: verso di lettura e regole del maiuscolo. Default: quella corrente. */
    lang?: string;
    /** La card della home: il titolo è il nome del sito e la `copertina` aggiunge la sua descrizione. Default: `false`. */
    home?: boolean;
}

/** Specifica per {@link ImgBuilderService.buildCanvas}/`buildBlob`/`buildFile`: `style` sceglie l'immagine da comporre, il resto sono le
 *  sue opzioni. */
export type ImgBuildSpec =
    | { style: 'plain'; text: string; opts?: ImgBuildOptions }
    | { style: 'card'; title: string; subtitle?: string; opts?: CardOptions }
    | { style: 'pill'; imageSrc: string | Blob; pillOpts: PillOverlayOptions; imgOpts?: ImageCanvasOptions }
    | { style: 'fittedCaption'; imageSrc: string | Blob; captionOpts: FittedCaptionOptions; imgOpts?: Pick<ImageCanvasOptions, 'width' | 'backdropColor'> };

/** La tela su cui si impagina ogni formato: le misure dei testi sono pensate per 1200×630, e il disegno si scala alla larghezza chiesta. */
const TELE: Record<CardRatio, Tela> = {
    '1.91:1': { w: 1200, h: 630 }, '16:9': { w: 1200, h: 675 }, '4:3': { w: 1200, h: 900 },
    '1:1': { w: 1000, h: 1000 }, '4:5': { w: 960, h: 1200 }, '9:16': { w: 810, h: 1440 },
};

/** Quanto si aspetta un font prima di disegnare col ripiego. */
const ATTESA_FONT_MS = 5000;

/** Una misura in pixel che può arrivare da un JSON o da un campo: un valore che non vale niente (zero, negativo, `NaN`) è `fallback`. */
function pixels<T extends number | undefined>(value: number | undefined, fallback: T): number | T {
    return value !== undefined && value > 0 ? Math.min(value, DIMENSIONE_MAX_PX) : fallback;
}

/** Un lato rimpicciolito di `k`, arrotondato in giù: il disegno copre anche l'ultimo pixel del bordo. */
function ridotta(lato: number, k: number): number {
    return Math.max(1, Math.floor(lato * k + 1e-6));
}

/** Come si misura e si disegna il testo di un'immagine. */
interface Typography {
    measure: MeasureFn;
    /** Il testo principale come va scritto (il maiuscolo dei titoli). */
    transform(text: string): string;
    paint(ctx: CanvasRenderingContext2D, ops: readonly DrawOp[]): void;
}

// ─── Servizio ──────────────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class ImgBuilderService {
    private readonly theme = inject(AppearanceService);
    private readonly asset = inject(AssetService);
    private readonly translate = inject(TranslateService);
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
            case 'card': return this.buildCardCanvas(spec.title, spec.subtitle, spec.opts);
            case 'pill': return this.buildPillCanvas(spec.imageSrc, spec.pillOpts, spec.imgOpts);
            case 'fittedCaption': return this.buildFittedCaptionCanvas(spec.imageSrc, spec.captionOpts, spec.imgOpts);
        }
    }

    /** Come `buildCanvas`, ma restituisce direttamente un Blob (utile per download o condivisione via Web Share API): WebP, più
     *  leggero del PNG a parità di qualità visiva, o PNG su Safari, che non scrive WebP. Il formato è nel `type` del blob. */
    async buildBlob(spec: ImgBuildSpec): Promise<Blob | null> {
        const canvas = await this.buildCanvas(spec);
        if (!canvas) return null;
        return canvasToBlob(canvas, 'image/webp');
    }

    /** Come `buildBlob`, ma restituisce un File pronto per un FormData o upload, con l'estensione del formato che ha davvero. */
    async buildFile(spec: ImgBuildSpec, filename = 'immagine.webp'): Promise<File | null> {
        const blob = await this.buildBlob(spec);
        return blob ? new File([blob], nomeImmagine(filename, blob.type), { type: blob.type }) : null;
    }

    // ── Implementazioni per stile — private: sempre da buildCanvas/buildBlob/buildFile ─────────

    private async buildPlainCanvas(text: string, opts: ImgBuildOptions = {}): Promise<HTMLCanvasElement> {
        const r = this.resolveOptions(opts);
        const type = await this.typography(r.fontFamily, text, opts.headingFont ?? !opts.fontFamily);
        const { ops, width, height } = layoutPlain(type.transform(text), r, type.measure);

        const k = scalaEntroLimiti(width, height);
        const { canvas, ctx } = this.newCanvas(ridotta(width, k), ridotta(height, k));
        type.paint(ctx, scalaOps(ops, k));
        return canvas;
    }

    /** L'etichetta della `scheda` in un angolo dell'immagine. */
    private async buildPillCanvas(
        imageSrc: string | Blob,
        pillOpts: PillOverlayOptions,
        imgOpts: ImageCanvasOptions = {},
    ): Promise<HTMLCanvasElement> {
        const o = pillOpts, subtitle = o.subtitle ?? '';
        const [type, icon, { baseImg, width, height, scala, canvas, ctx }] = await Promise.all([
            this.typography(o.fontFamily, `${o.text} ${subtitle}`, o.headingFont),
            o.brand ? this.loadIcon() : null,
            this.prepareBaseCanvas(imageSrc, imgOpts),
        ]);
        const { bgColor, textColor, subtitleColor } = this.coloriDi(o.colorRole, o.bgColor);
        ImgBuilderService.drawImageBackground(ctx, baseImg, canvas.width, canvas.height, imgOpts, imgOpts.backdropColor ?? bgColor);

        // L'etichetta si impagina nelle misure delle og:image: `k` le porta alla dimensione chiesta.
        const k = pixels(o.fontSize, 40) / MISURE_BADGE.titolo;
        const px = (value: number | undefined, fallback: number): number => value === undefined || !Number.isFinite(value) ? fallback : value / k;
        const derivato = this.stileSito();
        const titolo = o.textColor ?? textColor;
        const stile = {
            ...derivato, superficie: bgColor, titolo, testo: o.subtitleColor ?? (o.textColor ? undefined : subtitleColor) ?? mutedTextColor(titolo, bgColor),
            accento: o.bgColor || o.colorRole ? null : derivato.accento,
            stileTitoli: { trasforma: null, spaziatura: 0 },   // maiuscolo e spaziatura li mette già `type`
        };
        const corner = o.corner ?? 'bottom-left', margine = px(o.margin, 24 / k);
        const { ops, icona } = opsEtichetta(
            { appName: '', misura: () => type.measure }, { w: width / k, h: height / k }, stile,
            { title: type.transform(o.text), subtitle, rtl: isRtlText(`${o.text} ${subtitle}`) }, icon,
            { alto: corner.startsWith('top'), destra: corner.endsWith('right'), margine, maxW: Math.min(pixels(o.maxWidth, Infinity), Math.max(1, width - margine * k * 2)) / k },
            {
                ...MISURE_BADGE, righe: o.maxLines ?? MISURE_BADGE.righe, interlinea: o.lineHeight ?? MISURE_BADGE.interlinea,
                testo: px(o.subtitleFontSize, MISURE_BADGE.testo), padSinistro: px(o.hPadL, MISURE_BADGE.padSinistro),
                padDestro: px(o.hPadR, MISURE_BADGE.padDestro), padV: px(o.vPad, MISURE_BADGE.padV), coperta: o.fillOpacity ?? 1,
            },
        );
        const s = k * scala;
        type.paint(ctx, scalaOps(ops, s));
        if (icon && icona) ctx.drawImage(icon.img, icona.x * s, icona.y * s, icona.w * s, icona.h * s);
        return canvas;
    }

    /** L'immagine e sotto una fascia di testo, alta quanto serve al contenuto reale (mai troncato). L'immagine resta sempre nitida, a piena larghezza e per intero (salvo `maxImageRatio`, che ritaglia solo il fondo). Passaggio verso il testo: dissolvenza, non riga netta. */
    private async buildFittedCaptionCanvas(
        imageSrc: string | Blob,
        captionOpts: FittedCaptionOptions,
        imgOpts: Pick<ImageCanvasOptions, 'width' | 'backdropColor'> = {},
    ): Promise<HTMLCanvasElement> {
        const width = Math.max(1, Math.round(pixels(imgOpts.width, 1200)));
        const fontSize = pixels(captionOpts.fontSize, Math.round(width * 0.04));
        const type = await this.typography(captionOpts.fontFamily, `${captionOpts.text} ${captionOpts.subtitle ?? ''}`, captionOpts.headingFont);
        const text = type.transform(captionOpts.text);
        const measureFn = type.measure;
        const lineHeight = captionOpts.lineHeight ?? 1.3;
        const paddingH = captionOpts.paddingH ?? Math.round(fontSize * CAPTION_PAD_H_RATIO);
        const paddingV = captionOpts.paddingV ?? Math.round(fontSize * CAPTION_PAD_V_RATIO);

        // Altezza della fascia testo dal solo contenuto — nessun tetto arbitrario: non condivide
        // più il canvas con l'immagine, non le serve lasciarle margine. Stesso percorso che
        // `buildCaption` usa per il blocco titolo (fitTextBlocks, altezza infinita, scala 1: mai
        // troncato), sincronizzati per costruzione, non per copia-incolla della formula.
        const maxTextW = width - paddingH * 2;
        const { blockHeight } = fitTextBlocks(
            [{ text: normalizeWhitespace(text), baseFontSize: fontSize, lineHeight, maxLines: Infinity, bold: true }],
            maxTextW, Number.POSITIVE_INFINITY, 0, { minScale: 1, measureFn },
        ).blocks[0];
        const subtitleFontSize = captionOpts.subtitleFontSize ?? Math.round(fontSize * 0.55);
        const subtitleGap = Math.round(paddingV * CAPTION_SUBTITLE_GAP_RATIO);
        const contentHeight = blockHeight + (captionOpts.subtitle ? subtitleGap + subtitleFontSize : 0);
        const textZoneH = Math.ceil(contentHeight + paddingV * 2);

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
        const k = scalaEntroLimiti(width, canvasH);
        const { canvas, ctx } = this.newCanvas(ridotta(width, k), ridotta(canvasH, k));

        // Stesso drawImageBackground di 'pill' — solo con fit: 'cropTop' invece del
        // 'cover' di default: un unico framework di compositing per tutto il servizio, non due
        // percorsi paralleli. Il riempimento iniziale che fa da sé (backdropColor) resta qui solo
        // di sicurezza: 'cropTop' su una zona alta al più quanto l'immagine (vedi imageZoneH sopra)
        // la riempie sempre per intero, non lascia mai margini da coprire.
        const { bgColor: scrimColor, textColor, subtitleColor } = this.coloriDi(captionOpts.colorRole, captionOpts.scrimColor);
        ImgBuilderService.drawImageBackground(ctx, baseImg, canvas.width, Math.max(1, Math.round(imageZoneH * k)), { fit: 'cropTop' }, imgOpts.backdropColor ?? scrimColor);

        const { ops } = buildCaption({
            textColor, subtitleColor, ...captionOpts, text, canvasW: width, canvasH, scrimColor, measureFn, fontSize,
        });
        type.paint(ctx, scalaOps(ops, k));

        return canvas;
    }

    /** La card nello stile delle og:image del sito, nel formato chiesto: stessa impaginazione del server (`og-card.ts`, `og-foto.ts`),
     *  coi colori letti dal CSS compilato. */
    private async buildCardCanvas(title: string, subtitle = '', opts: CardOptions = {}): Promise<HTMLCanvasElement> {
        const { config } = ContestoSito;
        const tela = TELE[opts.ratio && Object.hasOwn(TELE, opts.ratio) ? opts.ratio : '1.91:1'];
        const chiesta = Math.max(Math.round(pixels(opts.width, 1200)), DIMENSIONE_MIN_PX);
        const width = Math.floor(chiesta * scalaEntroLimiti(chiesta, chiesta * tela.h / tela.w));
        const k = width / tela.w;
        const base = opts.role && Object.hasOwn(config.ogRuoli, opts.role) ? config.ogRuoli[opts.role] : config.ogRuoli['default'] ?? config.aspetto;
        const layout: OgTipo = opts.layout ?? base.og.tipo;
        const aspetto = { ...base, og: { ...base.og, tipo: layout === 'copertina' ? layout : 'editoriale' as const } };
        const lang = opts.lang ?? this.translate.currentLang();
        const { tipo, fontKey, ...composti } = componiTestiOg({
            aspetto, appName: config.appName, pageTitle: title, description: subtitle,
            descrizioneSito: pickLocaleText(config.description, lang), lang, home: opts.home ?? false, titleFromLoader: false,
        });
        const derivato = derivaOg(aspetto, this.theme.paletteOg());
        const { icona, nome } = derivato.marchio;
        const stile = opts.brand === false ? { ...derivato, fascia: null, marchio: { icona: false, nome: false } }
            : opts.brand && !icona && !nome ? { ...derivato, marchio: { icona: true, nome: true } } : derivato;
        const testi: OgTestiCard = { ...composti, lang, fontTitolo: this.fontByKey(fontKey) ?? stile.fontTitoli };

        const [titleStack, bodyStack] = [this.stackOf(testi.fontTitolo), this.stackOf(stile.fontCorpo)];
        const used = [prepara(testi.title, stile.stileTitoli.trasforma, lang), testi.subtitle, testi.descrizioneSito, config.appName].join(' ');
        const [photo, icon] = await Promise.all([
            opts.image ? ImgBuilderService.loadImage(opts.image) : null,
            stile.marchio.icona ? this.loadIcon() : null,
            this.loadFonts(titleStack, used), this.loadFonts(bodyStack, used),
        ]);
        const measureCtx = this.newCanvas(1, 1).ctx;
        const motore: OgMotore = {
            appName: config.appName,
            misura: (font, spaziatura) => misuraConSpaziatura(measureWith(measureCtx, cssFont(this.stackOf(font))), spaziatura),
        };

        const { canvas, ctx } = this.newCanvas(width, Math.round(tela.h * k));
        ctx.fillStyle = stile.fondo;   // l'ultima riga, quando l'altezza si arrotonda in su
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const paint = (ops: readonly DrawOp[], iconBox: Riquadro | null): void => {
            paintOps(ctx, scalaOps(ops, k), cssFont(bodyStack), cssFont(titleStack));
            if (icon && iconBox) ctx.drawImage(icon.img, iconBox.x * k, iconBox.y * k, iconBox.w * k, iconBox.h * k);
        };
        const place = (box: Riquadro, fit: 'whole' | 'crop' | 'auto'): void => {
            // Si arrotondano i bordi, non le misure: fra la foto e il testo, o sul margine, non resta una riga scoperta.
            const x = Math.round(box.x * k), y = Math.round(box.y * k);
            const w = Math.max(1, Math.round((box.x + box.w) * k) - x), h = Math.max(1, Math.round((box.y + box.h) * k) - y);
            ctx.drawImage(this.fitPhoto(photo!, w, h, stile.fondo, fit), x, y);
        };
        const tutta: Riquadro = { x: 0, y: 0, ...tela };

        if (photo && (opts.imageOnly ?? aspetto.og.soloFoto)) {
            place(tutta, 'whole');
        } else if (photo && tipo === 'copertina') {
            place(tutta, 'crop');   // sotto il velo la foto è uno sfondo: le fasce sfocate passerebbero dietro il testo
            const { stile: sopra, card, zone } = testoCopertina(motore, tela, stile, testi, icon);
            const w = Math.round(tela.w / RIDUZIONE_VELO), h = Math.round(tela.h / RIDUZIONE_VELO);
            const small = this.newCanvas(w, h).ctx;
            small.imageSmoothingQuality = 'high';
            small.drawImage(canvas, 0, 0, w, h);
            const alfa = veloMinimo({ data: small.getImageData(0, 0, w, h).data, w, h, ch: 4 }, sopra.fondo, zone);
            paint([...opsVelo(tela, sopra.fondo, alfa), ...card.ops], card.icona);
        } else {
            const zone = photo ? zoneEditoriale(tela, testi.title, testi.rtl, photo.naturalHeight > photo.naturalWidth) : null;
            const lato = zone ? stileEditoriale(stile) : stile;
            const chip = icon ? coloreChip(icon.pixel, lato.fascia?.fondo ?? lato.superficie, lato) : null;
            const card = buildOgCard({ tela, stile: lato, ...testi, tipo, icona: !!icon, chip, area: zone?.testo }, motore);
            if (zone) place(zone.foto, 'auto');
            paint(card.ops, card.icona);
        }
        return canvas;
    }

    /** La foto a `w`×`h`: ritagliata al centro se è opaca (con `auto` solo quando regge il ritaglio), altrimenti (e con `whole`) intera
     *  sulla sua copia sfocata. */
    private fitPhoto(photo: HTMLImageElement, w: number, h: number, backdrop: string, fit: 'whole' | 'crop' | 'auto'): HTMLCanvasElement {
        if (fit === 'crop' || fit === 'auto' && misureRitagliabili(photo.naturalWidth, photo.naturalHeight, w / h)) {
            const { canvas, ctx } = this.newCanvas(w, h);
            ImgBuilderService.drawImageFit(ctx, photo, w, h, 'cover');
            const { data } = ctx.getImageData(0, 0, w, h);
            let opaque = true;
            for (let i = 3; opaque && i < data.length; i += 4) opaque = data[i] === 255;
            if (opaque) return canvas;
        }
        // La sfocatura sbiadisce verso i bordi: la copia si disegna più larga e il bordo resta fuori.
        const pad = Math.ceil(Math.min(w, h) * ImgBuilderService.BLURRED_BG_RATIO * 3);
        const blurred = this.newCanvas(w + 2 * pad, h + 2 * pad);
        ImgBuilderService.drawImageBackground(blurred.ctx, photo, w + 2 * pad, h + 2 * pad, { background: 'blurred', foreground: 'none' }, backdrop);
        const { canvas, ctx } = this.newCanvas(w, h);
        ctx.drawImage(blurred.canvas, -pad, -pad);
        ImgBuilderService.drawImageFit(ctx, photo, w, h, 'contain');
        return canvas;
    }

    /** L'icona del sito coi colori dei suoi pixel (la regola della chip); `null` se non si carica: la card esce senza. */
    private async loadIcon(): Promise<{ img: HTMLImageElement; pixel: string[] | null } | null> {
        try {
            const img = await ImgBuilderService.loadImage(this.asset.getUrl('favIcon', 512));
            const { ctx } = this.newCanvas(48, 48);
            ctx.drawImage(img, 0, 0, 48, 48);
            return { img, pixel: coloriOpachi(ctx.getImageData(0, 0, 48, 48).data) };
        } catch {
            return null;
        }
    }

    /** Un font del design system dalla sua chiave (quella restituita da `og.testo`), o `null`. */
    private fontByKey(key: string | null): ResolvedFontChoice | null {
        const { principale, titoli, mono, aggiuntivi } = ContestoSito.config.aspetto.font;
        return [principale, titoli, mono, ...Object.values(aggiuntivi)].find(f => f !== undefined && choiceKey(f) === key) ?? null;
    }

    /** Lo stack CSS di un font del design system: quello del ruolo in cui è dichiarato. */
    private stackOf(font: ResolvedFontChoice): string {
        const { aspetto: { font: ruoli }, fonts } = ContestoSito.config;
        const key = choiceKey(font);
        const is = (f: ResolvedFontChoice | undefined): boolean => f !== undefined && choiceKey(f) === key;
        if (is(ruoli.principale)) return fonts.principale;
        if (is(ruoli.titoli) && fonts.titoli) return fonts.titoli;
        if (is(ruoli.mono) && fonts.mono) return fonts.mono;
        const extra = Object.entries(ruoli.aggiuntivi).find(([, f]) => is(f));
        return extra ? fonts.aggiuntivi[extra[0]] : fonts.principale;
    }

    /** Il font degli stili di testo e didascalia: `stack` (default: il corpo), e con `headingFont` il testo principale (in grassetto)
     *  nel font dei titoli col suo stile. Il verso di lettura segue il testo, come `dir="auto"`. */
    private async typography(fontStack: string | undefined, text: string, headingFont = !fontStack): Promise<Typography> {
        const { aspetto, fonts } = ContestoSito.config;
        const stack = fontStack ?? fonts.principale;
        const { trasforma, spaziatura } = headingFont ? stileTitoliDi(aspetto) : { trasforma: null, spaziatura: 0 };
        const headingStack = headingFont ? fonts.titoli ?? fonts.principale : stack;
        const lang = this.translate.currentLang();
        const transform = (t: string): string => trasforma ? trasformaTesto(t, trasforma, lang) : t;
        const used = `${text} ${transform(text)}`;
        await Promise.all([...new Set([stack, headingStack])].map(s => this.loadFonts(s, used)));

        const { ctx: measureCtx } = this.newCanvas(1, 1);
        const body = measureWith(measureCtx, cssFont(stack));
        const heading = headingFont ? misuraConSpaziatura(measureWith(measureCtx, cssFont(headingStack)), spaziatura) : body;
        const rtl = isRtlText(text);
        return {
            transform,
            measure: (t, size, bold) => (bold ? heading : body)(t, size, bold),
            paint: (ctx, ops) => paintOps(ctx, ops.map((op): DrawOp => op.kind !== 'text' ? op : {
                ...op, rtl, ...(headingFont && op.weight === 700 ? { titoli: true, tracking: spaziatura || undefined } : {}),
            }), cssFont(stack), cssFont(headingStack)),
        };
    }

    private newCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
        const canvas = this.document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return { canvas, ctx: canvas.getContext('2d')! };
    }

    /** Sfondo e testi degli stili di testo e didascalia. Di serie la superficie del tema coi suoi testi, come nelle og:image (il
     *  brand pieno se il design system ha `og.fondo: 'brand'`); un colore esplicito o di `colorRole` ha il testo che si legge meglio. */
    private coloriDi(role?: ImgColorRole, explicit?: string): { bgColor: string; textColor: string; subtitleColor?: string } {
        if (explicit) return { bgColor: explicit, textColor: getReadableTextColor(explicit) };
        if (role === 'secondary') return { bgColor: this.theme.colorSecondary(), textColor: this.theme.colorSecondaryText() };
        if (role === 'primary') return { bgColor: this.theme.colorPrimary(), textColor: this.theme.colorPrimaryText() };
        if (role === 'brand') return { bgColor: this.theme.colorTema(), textColor: this.theme.colorTemaText() };
        const stile = this.stileSito();
        return { bgColor: stile.superficie, textColor: stile.titolo, subtitleColor: stile.testo };
    }

    /** L'aspetto delle og:image del sito, fuori da ogni ruolo. */
    private stileSito(): ReturnType<typeof derivaOg> {
        const { config } = ContestoSito;
        return derivaOg(config.ogRuoli['default'] ?? config.aspetto, this.theme.paletteOg());
    }

    private async prepareBaseCanvas(imageSrc: string | Blob, imgOpts: ImageCanvasOptions) {
        const baseImg = await ImgBuilderService.loadImage(imageSrc);
        const naturalRatio = baseImg.naturalWidth / baseImg.naturalHeight;
        let width = pixels(imgOpts.width, undefined);
        let height = pixels(imgOpts.height, undefined);
        if (width && !height) height = Math.round(width / naturalRatio);
        else if (height && !width) width = Math.round(height * naturalRatio);
        else if (!width || !height) { width = baseImg.naturalWidth; height = baseImg.naturalHeight; }

        width = Math.max(1, Math.round(width));
        height = Math.max(1, Math.round(height));
        const scala = scalaEntroLimiti(width, height);
        return { baseImg, width, height, scala, ...this.newCanvas(ridotta(width, scala), ridotta(height, scala)) };
    }

    /** Risolve le opzioni con i valori correnti del tema. */
    private resolveOptions(opts: ImgBuildOptions): ImgBuildResolved {
        const { bgColor, textColor } = this.coloriDi(opts.colorRole, opts.bgColor);
        return {
            bgColor,
            textColor: opts.textColor ?? textColor,
            fontSize: pixels(opts.fontSize, 40),
            // opts.fontFamily è una voce di SystemFont: va risolta nello stack CSS reale,
            // altrimenti il canvas riceve la chiave (es. "Roboto") invece del font stack.
            fontFamily: opts.fontFamily ? systemFontWebStack(opts.fontFamily) : ContestoSito.config.fonts.principale,
            ratio: opts.ratio ?? '4:3',
            maxWidth: pixels(opts.maxWidth, 1000),
            lineHeight: opts.lineHeight ?? 1.4,
            renderMode: opts.renderMode ?? 'wrap',
            minFontScale: opts.minFontScale ?? 0.5,
            maxLines: opts.maxLines ?? 6,
        };
    }

    /** Aspetta i font di `stack` (regular e grassetto), coi sottoinsiemi dei caratteri di `text`, prima di misurare e disegnare: il canvas non li aspetta da sé, e
     *  con un `@font-face` non ancora scaricato misurerebbe e disegnerebbe il font di ripiego. Un font che non arriva,
     *  o non arriva entro `ATTESA_FONT_MS`, non blocca l'immagine: si disegna col ripiego dello stack. */
    private async loadFonts(stack: string, text: string): Promise<void> {
        const fonts = this.document.fonts;
        if (!fonts) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const scaduta = new Promise<void>(resolve => { timer = setTimeout(resolve, ATTESA_FONT_MS); });
        const caricati = Promise.all(([400, 700] as const).map(weight => fonts.load(`${weight} 40px ${stack}`, text))).catch(() => undefined);
        await Promise.race([caricati, scaduta]);
        clearTimeout(timer);
    }

    /** Carica un'immagine da URL o Blob in un elemento Image. */
    private static loadImage(src: string | Blob): Promise<HTMLImageElement> {
        return new Promise((resolve, reject) => {
            const objectUrl = typeof src !== 'string' ? URL.createObjectURL(src) : null;
            const finalSrc = objectUrl ?? (src as string);
            const img = new Image();
            if (typeof src === 'string' && /^(https?:)?\/\//i.test(src)) img.crossOrigin = 'anonymous';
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
        if (ctx.filter !== undefined) {
            ctx.save();
            ctx.filter = `blur(${blurPx}px)`;
            ImgBuilderService.drawImageFit(ctx, img, targetW, targetH, 'cover');
            ctx.restore();
        } else {
            // Safari non ha `filter`: rimpicciolire e riingrandire sfoca allo stesso modo.
            const small = ctx.canvas.ownerDocument.createElement('canvas');
            small.width = Math.max(1, Math.round(targetW / blurPx / 2));
            small.height = Math.max(1, Math.round(targetH / blurPx / 2));
            const smallCtx = small.getContext('2d')!;
            smallCtx.imageSmoothingQuality = 'high';
            ImgBuilderService.drawImageFit(smallCtx, img, small.width, small.height, 'cover');
            ctx.save();
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(small, 0, 0, targetW, targetH);
            ctx.restore();
        }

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
