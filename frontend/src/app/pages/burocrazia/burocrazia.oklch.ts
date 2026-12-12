// Conversione hex ↔ OKLCH per i colori dei prop di scena di Burocrazia (algoritmo di Björn Ottosson).
// Il motore colore dell'Engine gira solo in build e in SSR: nel browser il gioco usa queste due funzioni.

import { hexToRgb, rgbToHex, toLinearChannel } from '../../core/engine/utils/color';

/** Hex sRGB → `[L, C, H]` OKLCH, con L ∈ [0,1], C ∈ [0,~0.4], H ∈ [0,360). */
export function hexToOklch(hex: string): [number, number, number] {
    const { r, g, b } = hexToRgb(hex);
    const lr = toLinearChannel(r / 255);
    const lg = toLinearChannel(g / 255);
    const lb = toLinearChannel(b / 255);

    const l = Math.cbrt(Math.max(0, 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb));
    const m = Math.cbrt(Math.max(0, 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb));
    const s = Math.cbrt(Math.max(0, 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb));

    const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const bk = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;

    return [L, Math.sqrt(a * a + bk * bk), ((Math.atan2(bk, a) * 180 / Math.PI) + 360) % 360];
}

/** `[L, C, H]` OKLCH → hex sRGB, coi canali sRGB limitati a `[0, 255]`. */
export function oklchToHex(L: number, C: number, H: number): string {
    const hRad = H * Math.PI / 180;
    const a = C * Math.cos(hRad);
    const bk = C * Math.sin(hRad);

    const l = (L + 0.3963377774 * a + 0.2158037573 * bk) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * bk) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * bk) ** 3;

    const encode = (c: number): number => {
        const v = Math.max(0, Math.min(1, c));
        return Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255);
    };

    return rgbToHex(
        encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
        encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
        encode(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    );
}
