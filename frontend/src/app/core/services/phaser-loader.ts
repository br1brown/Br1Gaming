import type * as PhaserT from 'phaser';

/**
 * Phaser caricato a parte (fuori dal bundle iniziale e dal server), dalla build ESM: quella UMD che
 * `import('phaser')` risolverebbe arriva in produzione senza export (vedi `types/phaser-esm.d.ts`).
 * Un modulo senza `Game` è un errore esplicito, non un canvas vuoto.
 */
export async function loadPhaser(): Promise<typeof PhaserT> {
    const P = await import('phaser/dist/phaser.esm.js');
    if (typeof P.Game !== 'function') throw new Error('Phaser caricato senza export: build non valida');
    return P;
}

/**
 * Con un canvas già dato Phaser vuole il renderer esplicito. WebGL solo se ACCELERATO in hardware: quello emulato
 * in software (SwiftShader, llvmpipe) fa ~13 fps dove Canvas2D ne fa 60 (misurato su Burocrazia). Si prova su un
 * canvas usa e getta, per non legare un contesto a quello vero.
 */
export function hardwareWebGL(): boolean {
    const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
}

/** Fotogramma di un foglio: x, y, larghezza, altezza, origine x e y (pixel del foglio), pixel per px di gioco. */
export type SheetFrame = readonly [x: number, y: number, w: number, h: number, ax: number, ay: number, res: number];

/** Un foglio di fotogrammi pronto per Phaser, da passare ad `addSheet`. */
export interface Sheet { readonly id: string; readonly bitmap: ImageBitmap }

/**
 * Scarica un foglio di fotogrammi. In memoria i lati salgono alla potenza di due (vuoto a destra e sotto): solo così
 * WebGL ne fa le versioni rimpicciolite (mipmap), e senza quelle i contorni di un'immagine ridotta sono seghettati.
 */
export async function loadSheet(id: string, url: string): Promise<Sheet> {
    // un'immagine e non fetch(): così il browser dichiara i formati che sa leggere e il server risponde in AVIF
    const image = new Image();
    image.src = url;
    await image.decode();
    const pow = (n: number): number => 2 ** Math.ceil(Math.log2(n));
    return { id, bitmap: await createImageBitmap(image, 0, 0, pow(image.naturalWidth), pow(image.naturalHeight)) };
}

/**
 * Consegna a Phaser un foglio e i suoi fotogrammi (li scrive `blender/atlante.py`). L'origine di ognuno diventa il
 * suo perno: `setFrame` e le animazioni tengono fermo il punto d'appoggio anche se i ritagli hanno misure diverse.
 */
export function addSheet(textures: PhaserT.Textures.TextureManager, sheet: Sheet, frames: Readonly<Record<string, SheetFrame>>): void {
    // Phaser passa la sorgente a WebGL e a drawImage così com'è: un ImageBitmap va bene quanto un'immagine
    const texture = textures.addImage(sheet.id, sheet.bitmap as unknown as HTMLImageElement);
    if (!texture) return;
    for (const [name, [x, y, w, h, ax, ay]] of Object.entries(frames)) {
        const f = texture.add(name, 0, x, y, w, h);
        if (!f) continue;
        f.customPivot = true; f.pivotX = ax / w; f.pivotY = ay / h;
    }
}
