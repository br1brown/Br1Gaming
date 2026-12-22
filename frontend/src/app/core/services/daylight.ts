import type * as PhaserT from 'phaser';

/** La sera dei giochi (Umarell e Burocrazia): stessi colori, stesso momento in cui si accendono le finestre. */

/** Luce dal giorno pieno (0) alla sera (1): colore steso sopra la scena e quanto copre. */
const LIGHT: readonly { p: number; rgb: readonly [number, number, number]; a: number }[] = [
    { p: 0, rgb: [255, 236, 200], a: 0 },
    { p: 0.6, rgb: [255, 178, 92], a: 0.14 },
    { p: 1, rgb: [58, 44, 112], a: 0.4 },
];
const LAMPS_ON = 0.65;
const GLOW = 'daylight.glow';

export interface Daylight {
    /** Quanto è sera, da 0 a 1; restituisce quanto sono accese le luci (0-1). */
    set(p: number): number;
    /** Alone di un lampione, spento: chi lo usa gli dà posto, profondità e trasparenza. */
    glow(width: number, height: number): PhaserT.GameObjects.Image;
}

/** `depth`: sopra la scena e sotto ciò che la sera non deve scurire (scritte, segnali). */
export function createDaylight(scene: PhaserT.Scene, depth: number): Daylight {
    const veil = scene.add.rectangle(0, 0, 40000, 40000).setDepth(depth).setVisible(false);
    const texture = scene.textures.createCanvas(GLOW, 64, 64), c = texture?.getContext();
    if (texture && c) {
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,214,140,1)'); g.addColorStop(0.4, 'rgba(255,214,140,.4)'); g.addColorStop(1, 'rgba(255,214,140,0)');
        c.fillStyle = g; c.fillRect(0, 0, 64, 64);
        texture.refresh();
    }
    return {
        set(p) {
            const i = Math.max(1, LIGHT.findIndex(k => p <= k.p)), a = LIGHT[i - 1], b = LIGHT[i], t = (p - a.p) / (b.p - a.p);
            const [red, green, blue] = [0, 1, 2].map(n => Math.round(a.rgb[n] + (b.rgb[n] - a.rgb[n]) * t));
            veil.setFillStyle(red << 16 | green << 8 | blue, a.a + (b.a - a.a) * t).setVisible(p > 0);
            return Math.max(0, (p - LAMPS_ON) / (1 - LAMPS_ON));
        },
        glow: (width, height) => scene.add.image(0, 0, GLOW).setDisplaySize(width, height).setAlpha(0),
    };
}
