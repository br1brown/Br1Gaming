/** Contrasto e leggibilità dei colori (WCAG 2.1) su hex `#rgb`/`#rrggbb`: funzioni pure, per il motore colore del build
 *  (`color-system.ts`) e per chi disegna fuori dal CSS nel browser (canvas, QR, icone). */

/** `true` se il nero ha contrasto ≥ del bianco sul colore dato — indica un colore chiaro/pastello. */
export function prefersDarkText(hexColor: string): boolean {
    return calcContrastRatio(hexColor, '#000000') >=
        calcContrastRatio(hexColor, '#ffffff');
}

/** `#000000` se il colore è chiaro, `#ffffff` se è scuro — massimo contrasto WCAG. */
export function getReadableTextColor(hexColor: string): '#000000' | '#ffffff' {
    return prefersDarkText(hexColor) ? '#000000' : '#ffffff';
}

/** Testo su un fill come `color-contrast()` di Bootstrap, quindi come i `--tone-*-color` del CSS: il bianco
 *  se regge `$min-contrast-ratio` (4.5:1), altrimenti il nero se regge, altrimenti il più contrastato. */
export function getFillTextColor(hexColor: string): '#000000' | '#ffffff' {
    const white = calcContrastRatio(hexColor, '#ffffff');
    if (white >= 4.5) return '#ffffff';
    const black = calcContrastRatio(hexColor, '#000000');
    if (black >= 4.5) return '#000000';
    return black > white ? '#000000' : '#ffffff';
}

/** Interpola linearmente in spazio RGB tra due hex. `mixWeight=0` → base pura, `1` → mix puro. */
export function mixHexColors(baseHex: string, mixHex: string, mixWeight: number): string {
    const base = hexToRgb(baseHex);
    const mix = hexToRgb(mixHex);
    const weight = Math.min(Math.max(mixWeight, 0), 1);
    const r = Math.round(base.r * (1 - weight) + mix.r * weight);
    const g = Math.round(base.g * (1 - weight) + mix.g * weight);
    const b = Math.round(base.b * (1 - weight) + mix.b * weight);
    return rgbToHex(r, g, b);
}

/** Rapporto di contrasto WCAG 2.1: `(L_chiaro + 0.05) / (L_scuro + 0.05)`. Range [1, 21]. */
export function calcContrastRatio(colorA: string, colorB: string): number {
    const lumA = calcLuminance(colorA);
    const lumB = calcLuminance(colorB);
    const lighter = Math.max(lumA, lumB);
    const darker = Math.min(lumA, lumB);
    return (lighter + 0.05) / (darker + 0.05);
}

/** Luminanza relativa WCAG 2.1: `0.2126R + 0.7152G + 0.0722B` sui canali linearizzati. Range [0, 1]. */
export function calcLuminance(hexColor: string): number {
    const n = normalizeHex(hexColor);
    const r = toLinearChannel(parseInt(n.substring(0, 2), 16) / 255);
    const g = toLinearChannel(parseInt(n.substring(2, 4), 16) / 255);
    const b = toLinearChannel(parseInt(n.substring(4, 6), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}


// Converte hex → {r, g, b} uint8. Delega la normalizzazione a normalizeHex.
export function hexToRgb(hexColor: string): { r: number; g: number; b: number } {
    const n = normalizeHex(hexColor);
    return {
        r: parseInt(n.slice(0, 2), 16),
        g: parseInt(n.slice(2, 4), 16),
        b: parseInt(n.slice(4, 6), 16),
    };
}

const HEX_RGB = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const HEX_RGBA = /^#?(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** `true` se `value` è un colore esadecimale (`#rgb` o `#rrggbb`, il `#` facoltativo); con `alpha` anche `#rgba` e `#rrggbba`. */
export function isHexColor(value: unknown, opts?: { alpha?: boolean }): value is string {
    return typeof value === 'string' && (opts?.alpha ? HEX_RGBA : HEX_RGB).test(value.trim());
}

/** La forma canonica di un hex valido: `#rrggbb` minuscolo (`#ABC` → `#aabbcc`). Su un valore non valido restituisce `null`. */
export function canonicalHex(value: unknown): string | null {
    return isHexColor(value) ? `#${normalizeHex(value).toLowerCase()}` : null;
}

// Rimuove il '#', espande la shorthand #RGB → #RRGGBB e garantisce esattamente 6 caratteri.
export function normalizeHex(hexColor: string): string {
    const s = hexColor.replace('#', '').trim();
    return s.length === 3
        ? s.split('').map(c => c + c).join('')
        : s.padEnd(6, '0').slice(0, 6);
}

// Converte tre canali uint8 in '#rrggbb', clampando ogni canale a [0, 255].
export function rgbToHex(r: number, g: number, b: number): string {
    const ch = (v: number) =>
        Math.min(Math.max(Math.round(v), 0), 255).toString(16).padStart(2, '0');
    return `#${ch(r)}${ch(g)}${ch(b)}`;
}

// Linearizzazione gamma sRGB (IEC 61966-2-1): rimuove la curva gamma prima del calcolo della luminanza.
// Soglia 0.04045: valori sotto usano la rampa lineare, sopra la curva di potenza 2.4.
export function toLinearChannel(channelValue: number): number {
    return channelValue <= 0.04045
        ? channelValue / 12.92
        : Math.pow((channelValue + 0.055) / 1.055, 2.4);
}
