import { createCanvas, loadImage } from '@napi-rs/canvas';
import { paintOps, type DrawContext, type DrawOp, type MeasureFn } from '../services/img-draw';
import { buildOgCard, misuraConSpaziatura, OG_MISURE, type OgCard, type OgCardInput, type OgMotore, type Riquadro } from '../services/og-card';
import { canvasFontFor, canvasMeasureFor, registerCanvasFonts } from './canvas-fonts';
import { systemFontSource } from './system-font-paths';
import { customFontFacePath } from './font-paths';
import { ContestoSito } from '../../../site';
import { type ResolvedFontChoice } from '../font-system';

export type { Riquadro } from '../services/og-card';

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

export class PreviewBuilder {
    static readonly CANVAS_WIDTH = 1200;
    static readonly CANVAS_HEIGHT = 630;
    static readonly MIN_TESTO = OG_MISURE.MIN_TESTO;
    static readonly MIN_ICONA = OG_MISURE.MIN_ICONA;
    static readonly MIN_NOME = OG_MISURE.MIN_NOME;

    /** Versione dell'impaginazione: entra nella chiave della cache, così un cambio di layout non resta nascosto dietro le
     *  immagini già generate (6: impaginazioni ricavate dal design system, icona sopra il fondo). */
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

    /** Misura nel font `font`, col motore che poi disegna, più la spaziatura fra le lettere. */
    static misura(font: ResolvedFontChoice, spaziatura = 0): MeasureFn {
        PreviewBuilder.ensureFonts();
        return misuraConSpaziatura(canvasMeasureFor(font, PreviewBuilder.fontPrincipale()), spaziatura);
    }

    /** Misura e nome del sito per `og-card.ts` e `og-foto.ts`. */
    static readonly motore: OgMotore = { misura: PreviewBuilder.misura, appName: ContestoSito.config.appName };

    /** Un'og:image impaginata a 1200×630 (`buildOgCard`, la stessa del generatore nel browser). */
    static buildCard(input: Omit<OgCardInput, 'tela'>): OgCard {
        return buildOgCard({ ...input, tela: { w: PreviewBuilder.CANVAS_WIDTH, h: PreviewBuilder.CANVAS_HEIGHT } }, PreviewBuilder.motore);
    }
}
