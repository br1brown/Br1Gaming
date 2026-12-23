/** Disegno delle immagini generate: l'impaginazione (`ImgBuilderService`) produce un elenco di operazioni, e un solo
 *  pittore le disegna su un canvas 2D. Lo stesso pittore gira nel browser (canvas del DOM, font del sito caricati con
 *  `@font-face`) e sul server (`@napi-rs/canvas`, font registrati da `server/canvas-fonts.ts`): misura e disegno
 *  passano dallo stesso contesto e dallo stesso font, quindi il testo che si è misurato è quello che si vede.
 *  Niente SVG intermedio: un SVG disegnato come immagine non vede i `@font-face` della pagina (il browser lo isola) e,
 *  sul server, il suo motore di testo non compone bandiere ed emoji composte. Nessun import da Angular né dal server:
 *  lo usano entrambi i lati. */

import { hexToRgb, isHexColor } from '../utils/color';

/** Peso del testo: le immagini usano soltanto regular e grassetto, come i font del catalogo. */
export type DrawWeight = 400 | 700;

/** Un'operazione di disegno, in pixel del canvas. */
export type DrawOp =
    /** Rettangolo pieno, con gli angoli arrotondati di `radius`. `filetto`: una striscia di un altro colore lungo un lato, che segue
     *  la curva degli angoli. */
    | { kind: 'rect'; x: number; y: number; w: number; h: number; fill: string; opacity?: number; radius?: number;
        filetto?: { w: number; fill: string; destra: boolean } | null;
        ombra?: { y: number; blur: number; colore: string } | null }
    /** Rettangolo sfumato in verticale: lo stesso colore, dall'opacità `from` (in alto) a `to` (in basso). */
    | { kind: 'fade'; x: number; y: number; w: number; h: number; color: string; from: number; to: number }
    /** Vignetta: lo stesso colore, dall'opacità `from` entro `r0` dal centro a `to` oltre `r1`, su tutto il riquadro. */
    | { kind: 'radial'; x: number; y: number; w: number; h: number; color: string; from: number; to: number; r0: number; r1: number }
    /** Una riga di testo. `y` è la linea di base (`alphabetic`) o il centro della riga (`middle`); `tracking` è la
     *  spaziatura fra le lettere in em (quella di `font.stile`), da misurare con lo stesso valore; `titoli` la disegna nel font
     *  dei titoli, se il pittore ne ha uno. */
    | { kind: 'text'; x: number; y: number; text: string; size: number; weight: DrawWeight; color: string; align: 'left' | 'center' | 'right'; baseline: 'alphabetic' | 'middle'; tracking?: number; titoli?: boolean; rtl?: boolean };

/** Il font di una riga: dimensione e peso → valore di `ctx.font` (es. `700 48px "Roboto", sans-serif`). */
export type DrawFont = (sizePx: number, weight: DrawWeight) => string;

/** Larghezza di un testo nel font dell'immagine: (testo, dimensione, grassetto) → pixel. */
export type MeasureFn = (text: string, fontSizePx: number, bold: boolean) => number;

/** Il sottoinsieme del contesto 2D che serve al pittore: `CanvasRenderingContext2D` del browser e il contesto di
 *  `@napi-rs/canvas` lo soddisfano entrambi. */
export interface DrawContext {
    font: string;
    fillStyle: unknown;
    globalAlpha: number;
    textAlign: string;
    textBaseline: string;
    /** Spaziatura fra le lettere (`'2px'`): il canvas del DOM e quello del server la hanno; assente, il testo non la usa. */
    letterSpacing?: string;
    /** Direzione di base del bidi: una riga araba con un numero o un punto finale li mette dalla parte giusta. */
    direction?: string;
    shadowColor: string;
    shadowBlur: number;
    shadowOffsetY: number;
    save(): void;
    restore(): void;
    beginPath(): void;
    fill(): void;
    clip(): void;
    fillRect(x: number, y: number, w: number, h: number): void;
    roundRect(x: number, y: number, w: number, h: number, radii?: number | number[]): void;
    fillText(text: string, x: number, y: number): void;
    measureText(text: string): { width: number };
    createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(offset: number, color: string): void };
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): { addColorStop(offset: number, color: string): void };
}

/** `DrawFont` da uno stack CSS: il caso del browser, dove i font del sito sono già `@font-face` della pagina. */
export function cssFont(stack: string): DrawFont {
    return (sizePx, weight) => `${weight} ${sizePx}px ${stack}`;
}

/** Misura sul contesto `ctx` nel font `font`: lo stesso contesto e lo stesso font che poi disegnano. */
export function measureWith(ctx: DrawContext, font: DrawFont): MeasureFn {
    return (text, fontSizePx, bold) => {
        ctx.font = font(fontSizePx, bold ? 700 : 400);
        return ctx.measureText(text).width;
    };
}

/** `#rrggbb` (o `#rgb`) con opacità → `rgba()`, per le tappe di una sfumatura. Un colore in altra forma resta com'è. */
function withAlpha(color: string, alpha: number): string {
    if (!color.trim().startsWith('#') || !isHexColor(color)) return color;
    const { r, g, b } = hexToRgb(color);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Disegna `ops` in ordine su `ctx`, nel font dato da `font` (`fontTitoli` per i testi `titoli`). Lascia il contesto com'era. */
export function paintOps(ctx: DrawContext, ops: readonly DrawOp[], font: DrawFont, fontTitoli: DrawFont = font): void {
    for (const op of ops) {
        ctx.save();
        if (op.kind === 'rect') {
            ctx.globalAlpha = op.opacity ?? 1;
            ctx.fillStyle = op.fill;
            if (op.ombra) {
                ctx.shadowColor = op.ombra.colore;
                ctx.shadowBlur = op.ombra.blur;
                ctx.shadowOffsetY = op.ombra.y;
            }
            if (op.radius) {
                ctx.beginPath();
                ctx.roundRect(op.x, op.y, op.w, op.h, op.radius);
                ctx.fill();
            } else {
                ctx.fillRect(op.x, op.y, op.w, op.h);
            }
            if (op.ombra) {
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                ctx.shadowOffsetY = 0;
            }
            if (op.filetto) {
                ctx.beginPath();
                ctx.roundRect(op.x, op.y, op.w, op.h, op.radius ?? 0);
                ctx.clip();
                ctx.globalAlpha = 1;
                ctx.fillStyle = op.filetto.fill;
                ctx.fillRect(op.filetto.destra ? op.x + op.w - op.filetto.w : op.x, op.y, op.filetto.w, op.h);
            }
        } else if (op.kind === 'fade') {
            const gradient = ctx.createLinearGradient(0, op.y, 0, op.y + op.h);
            gradient.addColorStop(0, withAlpha(op.color, op.from));
            gradient.addColorStop(1, withAlpha(op.color, op.to));
            ctx.fillStyle = gradient;
            ctx.fillRect(op.x, op.y, op.w, op.h);
        } else if (op.kind === 'radial') {
            const cx = op.x + op.w / 2, cy = op.y + op.h / 2;
            const gradient = ctx.createRadialGradient(cx, cy, op.r0, cx, cy, op.r1);
            gradient.addColorStop(0, withAlpha(op.color, op.from));
            gradient.addColorStop(1, withAlpha(op.color, op.to));
            ctx.fillStyle = gradient;
            ctx.fillRect(op.x, op.y, op.w, op.h);
        } else {
            ctx.font = (op.titoli ? fontTitoli : font)(op.size, op.weight);
            // La spaziatura resta sul contesto fra un'operazione e l'altra: si azzera dove non c'è.
            const spazio = op.tracking ? op.tracking * op.size : 0;
            if (spazio || ctx.letterSpacing) ctx.letterSpacing = `${spazio}px`;
            ctx.fillStyle = op.color;
            ctx.direction = op.rtl ? 'rtl' : 'ltr';
            ctx.textAlign = op.align;
            ctx.textBaseline = op.baseline;
            // Il canvas aggiunge la spaziatura anche dopo l'ultimo glifo: centrato o a destra, quel vuoto sposterebbe il testo.
            const coda = op.rtl ? 0 : op.align === 'center' ? spazio / 2 : op.align === 'right' ? spazio : 0;
            ctx.fillText(op.text, op.x + coda, op.y);
        }
        ctx.restore();
    }
}

/** Il contenuto di un canvas del DOM come `Blob` (PNG di serie), o null se il browser non lo produce: `toBlob` in forma di Promise.
 *  Un `type` che il browser non sa scrivere (WebP su Safari) dà un PNG: vale il `type` del blob, non quello chiesto. */
export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob | null> {
    return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

const ESTENSIONI_IMMAGINE: Readonly<Record<string, readonly string[]>> = {
    'image/png': ['png'], 'image/webp': ['webp'], 'image/jpeg': ['jpg', 'jpeg'],
};

/** `filename` con l'estensione del formato vero di un'immagine: «social.webp» con dentro un PNG diventa «social.png». Ogni altro
 *  tipo o estensione resta com'è. */
export function nomeImmagine(filename: string, type: string): string {
    const giuste = Object.hasOwn(ESTENSIONI_IMMAGINE, type) ? ESTENSIONI_IMMAGINE[type] : null;
    return giuste ? filename.replace(/\.(png|webp|jpe?g)$/i, (tutta, ext: string) => giuste.includes(ext.toLowerCase()) ? tutta : `.${giuste[0]}`) : filename;
}
