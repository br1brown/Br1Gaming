import type * as PhaserT from 'phaser';
import { loadPhaser } from '../../core/services/phaser-loader';

/**
 * UMARELL — la scena del cantiere, disegnata con Phaser (WebGL, con ripiego Canvas2D).
 *
 * È solo grafica: la meccanica (note, zona gialla, combo, record) resta nel componente, che qui
 * chiama `hit`/`miss`/`complete`/`reset` quando il turno cambia. La scena non decide niente.
 *
 * Vista laterale in unità "mondo": il suolo è y = 0, in alto è negativo. L'edificio è centrato su
 * x = 0. La camera inquadra sempre il riquadro utile (edificio, gru, umarell) nello spazio fra le
 * fasce dell'HUD; cielo, città, terreno e transenne coprono tutto il resto, qualunque sia la
 * forma dello schermo.
 */

/** Il muro: 5 campate × 6 piani = 30 mattoni, uno per tamponamento. */
export const WALL_COLS = 5;
export const WALL_ROWS = 6;
export const WALL_TOTAL = WALL_COLS * WALL_ROWS;

export interface UmarellSceneOptions {
    /** URL di un asset per id di `mapping.json` (foto dell'umarell). */
    assetUrl(id: string): string;
    /** Mattoni già posati alla creazione. */
    bricks: number;
    reduceMotion: boolean;
}

export interface UmarellScene {
    resize(): void;
    /** Riporta il muro a `bricks` mattoni, senza animazioni (nuovo turno). */
    reset(bricks: number): void;
    /** Colpo riuscito: posa i mattoni da `from` (incluso) a `to` (escluso). */
    hit(from: number, to: number, perfect: boolean): void;
    /** Colpo mancato: il bancale ondeggia e l'umarell borbotta. */
    miss(): void;
    /** Edificio finito: bandiera sul tetto, finestre accese, coriandoli. */
    complete(): void;
    setReduceMotion(v: boolean): void;
    dispose(): void;
}

// ── geometria dell'edificio ────────────────────────────────────────────────
const BAY_W = 60, COL_W = 8, PITCH_X = BAY_W + COL_W, FLOOR_H = 64, SLAB_H = 8, BAY_H = FLOOR_H - SLAB_H;
const BLD_W = WALL_COLS * PITCH_X + COL_W, BLD_L = -BLD_W / 2, BLD_TOP = -WALL_ROWS * FLOOR_H - SLAB_H;
const bayX = (c: number): number => BLD_L + c * PITCH_X + COL_W;
const bayY = (r: number): number => -(r + 1) * FLOOR_H;

// ── gru ────────────────────────────────────────────────────────────────────
const MAST_L = 244, MAST_R = 264, JIB_Y = -560, JIB_L = -250, CJIB_R = 400, APEX_Y = -612;
const HOOK_PARK_X = 40, HOOK_PARK_Y = -470, HOOK_TOP = -520;
/** Il bancale pende 26 unità sotto il bozzello ed è alto 28: aggancio → fondo = 54. */
const PALLET_DROP = 26, PALLET_H = 28;

// ── inquadratura ───────────────────────────────────────────────────────────
/** Riquadro che deve restare sempre visibile (umarell a sinistra, gru a destra, cima della gru). */
const BOX = { l: -300, r: 300, t: -630, b: 160 };
/** Fasce dell'HUD sopra e sotto (px CSS): il riquadro utile sta fra le due. */
const PAD_TOP = 64, PAD_BOT = 112;
const ZOOM_MAX = 1.3;

// ── umarell ────────────────────────────────────────────────────────────────
const UMA_X = -238, UMA_FEET = 150, UMA_H = 190;

// ── colori ─────────────────────────────────────────────────────────────────
const SKY_KEYS: readonly { p: number; top: number; hor: number }[] = [
    { p: 0, top: 0x5aa9dd, hor: 0xcfeaf4 },
    { p: 0.6, top: 0x4b8fcb, hor: 0xf2e2b6 },
    { p: 1, top: 0x3a4884, hor: 0xf3a066 },
];
const BRICK_TONES = [0xb5542f, 0xa84b2a, 0xc2613a, 0x9e4426, 0xb85a33];
const CONFETTI = [0xffc400, 0xe63946, 0x2a9d8f, 0x4cc9f0, 0xf4f1de, 0x7bd389];
const YELLOW = 0xf2b705, YELLOW_DK = 0xc99400, STEEL = 0x8a9099, CONCRETE = 0xb3b7bd;

function mulberry(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function mix(a: number, b: number, t: number): number {
    const k = Math.max(0, Math.min(1, t));
    const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k);
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
function skyAt(p: number): { top: number; hor: number } {
    for (let i = 1; i < SKY_KEYS.length; i++) {
        const a = SKY_KEYS[i - 1], b = SKY_KEYS[i];
        if (p <= b.p) {
            const t = (p - a.p) / (b.p - a.p);
            return { top: mix(a.top, b.top, t), hor: mix(a.hor, b.hor, t) };
        }
    }
    const last = SKY_KEYS[SKY_KEYS.length - 1];
    return { top: last.top, hor: last.hor };
}

/** Con un canvas già dato Phaser vuole il renderer esplicito. WebGL solo se accelerato in hardware:
 *  quello emulato in software (SwiftShader, llvmpipe) è molto più lento di Canvas2D (misurato su
 *  Burocrazia: 13 fps contro 60). Si prova su un canvas usa e getta. */
function hardwareWebGL(): boolean {
    const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
}

type Gfx = PhaserT.GameObjects.Graphics;

export function createUmarellScene(canvas: HTMLCanvasElement, stage: HTMLElement, opts: UmarellSceneOptions): UmarellScene {
    let disposed = false;
    let reduceMotion = opts.reduceMotion;
    let game: PhaserT.Game | null = null;
    let sc: PhaserT.Scene | null = null;

    // stato della scena (vale anche prima che Phaser sia pronto: create() lo applica)
    let bricks = Math.max(0, Math.min(WALL_TOTAL, opts.bricks));
    let finished = bricks >= WALL_TOTAL;
    let pShown = bricks / WALL_TOTAL, pDrawn = -1;

    // dimensioni
    let W = 1, H = 1, dpr = 1, zoom = 1, viewT = BOX.t;
    const fontFamily = getComputedStyle(stage).fontFamily || 'sans-serif';

    // oggetti
    let gSky: Gfx, gSun: Gfx, gFar: Gfx, gNear: Gfx, gCrane: Gfx;
    const clouds: { g: Gfx; x: number; y: number; v: number; s: number }[] = [];
    const panels: Gfx[] = [];
    let worker: PhaserT.GameObjects.Container, workerArm: Gfx;
    let boom: PhaserT.GameObjects.Container, stick: PhaserT.GameObjects.Container;
    let flag: PhaserT.GameObjects.Container, flagCloth: Gfx;
    let uma: PhaserT.GameObjects.Image | null = null;
    let bubble: PhaserT.GameObjects.Container, bubbleText: PhaserT.GameObjects.Text;
    let beacon: Gfx;
    let puff: PhaserT.GameObjects.Particles.ParticleEmitter;
    let spark: PhaserT.GameObjects.Particles.ParticleEmitter;
    const confetti: PhaserT.GameObjects.Particles.ParticleEmitter[] = [];
    const texts: PhaserT.GameObjects.Text[] = [];

    // gru: stato animato (le tween lo muovono, il disegno lo legge a ogni frame)
    const crane = { tx: HOOK_PARK_X, hy: HOOK_PARK_Y, load: 1 as 0 | 1, sway: 0 };
    let clock = 0;

    // skyline: generato una volta (seme fisso), ridisegnato al cambio di luce
    type Tower = { x: number; w: number; h: number; win: number[] };
    const far: Tower[] = [], near: Tower[] = [];
    {
        const rnd = mulberry(7);
        for (let x = -2600; x < 2600;) { const w = 50 + rnd() * 80; far.push({ x, w, h: 140 + rnd() * 220, win: [] }); x += w + rnd() * 14; }
        for (let x = -2600; x < 2600;) {
            const w = 60 + rnd() * 70, h = 90 + rnd() * 150, win: number[] = [];
            for (let i = 0; i < 40; i++) win.push(rnd());
            near.push({ x, w, h, win }); x += w + 6 + rnd() * 30;
        }
    }

    // ── canvas e camera ────────────────────────────────────────────────────
    function setupCanvas(): void {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = Math.max(1, Math.round(stage.clientWidth)); H = Math.max(1, Math.round(stage.clientHeight));
        if (game?.isBooted) { game.scale.setZoom(1 / dpr); game.scale.resize(Math.round(W * dpr), Math.round(H * dpr)); }
        layout();
    }
    function layout(): void {
        const availH = Math.max(120, H - PAD_TOP - PAD_BOT);
        zoom = Math.min(ZOOM_MAX, W / (BOX.r - BOX.l), availH / (BOX.b - BOX.t));
        const cx = (BOX.l + BOX.r) / 2, cy = (BOX.t + BOX.b) / 2;
        const left = cx - W / zoom / 2;
        viewT = cy - (PAD_TOP + availH / 2) / zoom;
        if (!sc) return;
        sc.cameras.main.setZoom(zoom * dpr).setScroll(left, viewT);
        for (const t of texts) t.setResolution(zoom * dpr);
        bubbleText?.setResolution(zoom * dpr);
        pDrawn = -1;   // il cielo dipende dal bordo alto della vista
    }

    // ── fondale: cielo, sole, città, nuvole ────────────────────────────────
    function drawBackdrop(p: number): void {
        const { top, hor } = skyAt(p);
        gSky.clear();
        const T = viewT - 40, bands = 72, span = -T;
        for (let i = 0; i < bands; i++) {
            const t = i / (bands - 1);
            gSky.fillStyle(mix(top, hor, Math.pow(t, 1.6)), 1);
            gSky.fillRect(-3000, T + span * i / bands, 6000, span / bands + 1);
        }
        gSky.fillStyle(top, 1).fillRect(-3000, T - 3000, 6000, 3000);

        // sole: sale a sinistra la mattina, scende a destra verso il tramonto
        const sx = -560 + 1150 * p, sy = -540 + 470 * p * p;
        const sunCol = mix(0xfff3c4, 0xffa45c, p);
        gSun.clear();
        gSun.fillStyle(sunCol, 0.12).fillCircle(sx, sy, 78);
        gSun.fillStyle(sunCol, 0.22).fillCircle(sx, sy, 52);
        gSun.fillStyle(sunCol, 1).fillCircle(sx, sy, 34);

        // città lontana: sagome nel colore dell'orizzonte (prospettiva aerea)
        const farCol = mix(hor, 0x5d6f86, 0.42);
        gFar.clear().fillStyle(farCol, 1);
        for (const b of far) gFar.fillRect(b.x, -b.h, b.w, b.h);
        // città vicina: più scura, finestre che si accendono verso sera
        const nearCol = mix(hor, 0x3f4d61, 0.72), winCol = mix(nearCol, 0xffffff, 0.12), litCol = 0xffd27a;
        gNear.clear();
        for (const b of near) {
            gNear.fillStyle(nearCol, 1).fillRect(b.x, -b.h, b.w, b.h);
            let k = 0;
            for (let y = -b.h + 10; y < -16; y += 16) {
                for (let x = b.x + 8; x < b.x + b.w - 12; x += 14) {
                    const r = b.win[k++ % b.win.length];
                    const lit = r < (p - 0.62) * 1.4;
                    gNear.fillStyle(lit ? litCol : winCol, lit ? 0.95 : 0.5).fillRect(x, y, 6, 8);
                }
            }
        }
        const cloudCol = mix(0xffffff, 0xffd2b8, Math.max(0, p - 0.5) * 2);
        for (const c of clouds) drawCloud(c.g, c.s, cloudCol);
    }
    function drawCloud(g: Gfx, s: number, col: number): void {
        g.clear().fillStyle(col, 0.92);
        g.fillCircle(0, 0, 18 * s).fillCircle(22 * s, -10 * s, 24 * s).fillCircle(48 * s, -2 * s, 19 * s).fillCircle(66 * s, 4 * s, 13 * s);
        g.fillRect(-4 * s, 0, 74 * s, 17 * s);
    }

    // ── terreno, transenne, marciapiede ────────────────────────────────────
    function drawGround(g: Gfx): void {
        g.fillStyle(0xa27a4f, 1).fillRect(-3000, 0, 6000, 62);
        g.fillStyle(0x8f6a43, 1).fillRect(-3000, 0, 6000, 6);
        const rnd = mulberry(3);
        for (let i = 0; i < 260; i++) {
            g.fillStyle(rnd() < 0.5 ? 0x8a6540 : 0xb48a5c, 1).fillRect(-2600 + rnd() * 5200, 8 + rnd() * 48, 3 + rnd() * 6, 2);
        }
        // marciapiede: cordolo e lastre
        g.fillStyle(0xd8d4cb, 1).fillRect(-3000, 62, 6000, 7);
        g.fillStyle(0xbab5ab, 1).fillRect(-3000, 69, 6000, 3000);
        g.lineStyle(1.5, 0xa9a399, 1);
        for (let x = -3000; x < 3000; x += 46) g.lineBetween(x, 69, x - 26, 260);
        g.lineBetween(-3000, 120, 3000, 120);
        // bancali di mattoni vicino alla gru (da lì il gancio li prende)
        for (let i = 0; i < 3; i++) drawPallet(g, 300 + i * 50, -2 - (i === 1 ? 28 : 0), false);
        drawPallet(g, 325, -30, false);
    }
    function drawBarriers(g: Gfx): void {
        for (let x = -3000, i = 0; x < 3000; x += 58, i++) {
            const col = i % 2 ? 0xf3f1ec : 0xd8362c;
            g.fillStyle(col, 1).fillPoints([
                { x: x + 6, y: 30 }, { x: x + 50, y: 30 }, { x: x + 56, y: 50 }, { x: x + 56, y: 66 }, { x, y: 66 }, { x, y: 50 },
            ], true);
            g.fillStyle(0x000000, 0.12).fillRect(x, 58, 56, 8);
            g.fillStyle(0xffffff, i % 2 ? 0 : 0.18).fillRect(x + 8, 33, 40, 3);
        }
    }

    // ── edificio ───────────────────────────────────────────────────────────
    function drawFrame(g: Gfx): void {
        // campate vuote: l'interno in ombra, con il solaio di sopra che proietta
        for (let r = 0; r < WALL_ROWS; r++) {
            for (let c = 0; c < WALL_COLS; c++) {
                g.fillStyle(0x4f5866, 1).fillRect(bayX(c), bayY(r), BAY_W, BAY_H);
                g.fillStyle(0x3d4552, 1).fillRect(bayX(c), bayY(r), BAY_W, 10);
                g.fillStyle(0x5e6877, 1).fillRect(bayX(c), bayY(r) + BAY_H - 6, BAY_W, 6);
            }
        }
        for (let i = 0; i <= WALL_COLS; i++) {
            const x = BLD_L + i * PITCH_X;
            g.fillStyle(CONCRETE, 1).fillRect(x, BLD_TOP, COL_W, -BLD_TOP);
            g.fillStyle(0x969ba2, 1).fillRect(x + COL_W - 2, BLD_TOP, 2, -BLD_TOP);
            g.lineStyle(2, 0x6b4a3a, 1).lineBetween(x + 2, BLD_TOP, x + 2, BLD_TOP - 22).lineBetween(x + 6, BLD_TOP, x + 6, BLD_TOP - 16);
        }
        for (let k = 0; k <= WALL_ROWS; k++) {
            const y = -k * FLOOR_H - SLAB_H;
            g.fillStyle(0xc3c7cc, 1).fillRect(BLD_L - 6, y, BLD_W + 12, SLAB_H);
            g.fillStyle(0x9da2a9, 1).fillRect(BLD_L - 6, y + SLAB_H - 2, BLD_W + 12, 2);
        }
    }
    /** Un tamponamento in mattoni, disegnato in coordinate locali (0,0 = angolo in alto a sinistra
     *  della campata). Le campate 1 e 3 dei piani alti hanno una finestra, quella centrale del piano
     *  terra il portone. `lit`: a lavoro finito le finestre si accendono. */
    function drawPanel(g: Gfx, i: number, lit: boolean): void {
        const r = Math.floor(i / WALL_COLS), c = i % WALL_COLS, rnd = mulberry(100 + i);
        g.clear();
        g.fillStyle(0xd9c8ad, 1).fillRect(0, 0, BAY_W, BAY_H);
        for (let row = 0, y = 0; y < BAY_H; row++, y += 7) {
            for (let x = row % 2 ? -7 : 0; x < BAY_W; x += 15) {
                const x0 = Math.max(0, x), x1 = Math.min(BAY_W, x + 14);
                g.fillStyle(BRICK_TONES[Math.floor(rnd() * BRICK_TONES.length)], 1).fillRect(x0, y, x1 - x0, Math.min(6, BAY_H - y));
            }
        }
        g.fillStyle(0x000000, 0.18).fillRect(0, 0, BAY_W, 3);
        if (r === 0 && c === 2) {
            g.fillStyle(0xe9e4da, 1).fillRect(16, 10, 28, BAY_H - 10);
            g.fillStyle(lit ? 0x8a5a2b : 0x5a3b26, 1).fillRect(19, 13, 22, BAY_H - 13);
            g.fillStyle(0xd9b35a, 1).fillRect(36, 34, 2, 4);
        } else if (r > 0 && (c === 1 || c === 3)) {
            g.fillStyle(0xeeeae2, 1).fillRect(15, 11, 30, 32);
            g.fillStyle(lit ? 0xffd27a : 0x86b6d3, 1).fillRect(18, 14, 24, 26);
            if (!lit) g.fillStyle(0xffffff, 0.35).fillTriangle(18, 14, 30, 14, 18, 28);
            g.fillStyle(0xeeeae2, 1).fillRect(29, 14, 2, 26);
            g.fillStyle(0xcfcac0, 1).fillRect(13, 43, 34, 4);
        }
    }
    function drawScaffold(g: Gfx): void {
        const x0 = BLD_L - 34, x1 = BLD_L - 12, top = BLD_TOP - 20;
        g.lineStyle(3, STEEL, 1).lineBetween(x0, 0, x0, top).lineBetween(x1, 0, x1, top);
        g.lineStyle(1.5, 0x737a83, 1);
        for (let k = 0; k < WALL_ROWS; k++) {
            const y = -k * FLOOR_H;
            if (k % 2) g.lineBetween(x0, y, x1, y - FLOOR_H); else g.lineBetween(x1, y, x0, y - FLOOR_H);
        }
        for (let k = 0; k <= WALL_ROWS; k++) {
            const y = -k * FLOOR_H - SLAB_H;
            g.fillStyle(0xc49a5c, 1).fillRect(x0 - 4, y - 4, x1 - x0 + 8, 5);
            g.fillStyle(0x9c7642, 1).fillRect(x0 - 4, y, x1 - x0 + 8, 2);
            g.lineStyle(1.5, STEEL, 1).lineBetween(x0, y - 22, x1, y - 22);
        }
    }
    function makeWorker(scene: PhaserT.Scene): void {
        const body = scene.add.graphics();
        body.fillStyle(0x2f4a7a, 1).fillRect(-6, -16, 5, 16).fillRect(1, -16, 5, 16);   // gambe
        body.fillStyle(0x2a2a2a, 1).fillRect(-7, -2, 7, 3).fillRect(1, -2, 7, 3);       // scarpe
        body.fillStyle(0xff7a1a, 1).fillRect(-8, -32, 16, 17);                          // gilet
        body.fillStyle(0xe8e8e8, 1).fillRect(-8, -24, 16, 2);
        body.fillStyle(0xe8b48a, 1).fillCircle(0, -38, 6);                              // testa
        body.fillStyle(0xffcc00, 1).fillRect(-7, -45, 14, 5).fillRect(-8, -41, 17, 2);  // casco
        workerArm = scene.add.graphics();
        workerArm.fillStyle(0xff7a1a, 1).fillRect(-2, 0, 5, 12);
        workerArm.fillStyle(0xe8b48a, 1).fillRect(-2, 12, 5, 4);
        workerArm.fillStyle(0x555555, 1).fillRect(-3, 15, 8, 3);                        // cazzuola
        workerArm.setPosition(6, -30);
        worker = scene.add.container(BLD_L - 23, 0, [body, workerArm]).setDepth(9);
    }
    function workerRowY(n: number): number {
        const r = Math.min(WALL_ROWS - 1, Math.floor(n / WALL_COLS));
        return -r * FLOOR_H - SLAB_H - 4;
    }

    // ── gru ────────────────────────────────────────────────────────────────
    function lattice(g: Gfx, x0: number, y0: number, x1: number, y1: number, step: number, vertical: boolean): void {
        g.lineStyle(1.5, YELLOW_DK, 1);
        if (vertical) {
            for (let y = y0, i = 0; y > y1; y -= step, i++) g.lineBetween(i % 2 ? x0 : x1, y, i % 2 ? x1 : x0, Math.max(y1, y - step));
        } else {
            for (let x = x0, i = 0; x < x1; x += step, i++) g.lineBetween(x, i % 2 ? y0 : y1, Math.min(x1, x + step), i % 2 ? y1 : y0);
        }
    }
    function drawCraneStatic(g: Gfx): void {
        g.fillStyle(0x8d8f93, 1).fillRect(MAST_L - 18, -12, MAST_R - MAST_L + 36, 14);
        lattice(g, MAST_L, 0, MAST_R, JIB_Y, 20, true);
        g.lineStyle(3, YELLOW, 1).lineBetween(MAST_L, 0, MAST_L, JIB_Y).lineBetween(MAST_R, 0, MAST_R, JIB_Y);
        // braccio e controbraccio
        lattice(g, JIB_L, JIB_Y, MAST_L, JIB_Y + 14, 18, false);
        g.lineStyle(3, YELLOW, 1).lineBetween(JIB_L, JIB_Y, MAST_R, JIB_Y).lineBetween(JIB_L + 6, JIB_Y + 14, MAST_L, JIB_Y + 14);
        g.fillStyle(YELLOW, 1).fillRect(MAST_R, JIB_Y, CJIB_R - MAST_R, 9);
        g.fillStyle(0x9b9ea3, 1).fillRect(CJIB_R - 46, JIB_Y + 9, 20, 28).fillRect(CJIB_R - 24, JIB_Y + 9, 20, 28);
        g.lineStyle(1, 0x7c7f84, 1).strokeRect(CJIB_R - 46, JIB_Y + 9, 20, 28).strokeRect(CJIB_R - 24, JIB_Y + 9, 20, 28);
        // punta e tiranti
        const ax = (MAST_L + MAST_R) / 2;
        g.fillStyle(YELLOW, 1).fillTriangle(MAST_L, JIB_Y, MAST_R, JIB_Y, ax, APEX_Y);
        g.lineStyle(1.5, 0x4a4a4a, 1).lineBetween(ax, APEX_Y, JIB_L + 90, JIB_Y).lineBetween(ax, APEX_Y, CJIB_R - 10, JIB_Y);
        // cabina
        g.fillStyle(YELLOW, 1).fillRect(MAST_R, JIB_Y + 10, 26, 24);
        g.fillStyle(0x8cc2de, 1).fillRect(MAST_R + 4, JIB_Y + 14, 18, 11);
        g.fillStyle(YELLOW_DK, 1).fillRect(MAST_R, JIB_Y + 31, 26, 3);
    }
    /** Bancale di mattoni: `x` è il centro, `y` il fondo. */
    function drawPallet(g: Gfx, x: number, y: number, slung: boolean): void {
        const l = x - 22;
        g.fillStyle(0x9c7642, 1).fillRect(l, y - 5, 44, 5);
        g.fillStyle(0x6e5230, 1).fillRect(l + 2, y - 2, 6, 2).fillRect(l + 19, y - 2, 6, 2).fillRect(l + 36, y - 2, 6, 2);
        for (let row = 0; row < 3; row++) {
            for (let k = 0; k < 3; k++) {
                g.fillStyle(BRICK_TONES[(row * 3 + k) % BRICK_TONES.length], 1).fillRect(l + 2 + k * 13 + (row % 2 ? 0 : 1), y - 13 - row * 8, 12, 7);
            }
        }
        if (slung) g.lineStyle(1, 0x333333, 0.8).lineBetween(l + 2, y - PALLET_H, l + 42, y - PALLET_H);
    }
    function drawCraneDynamic(): void {
        const g = gCrane, { tx, hy, load } = crane;
        const swing = crane.sway * Math.sin(clock * 7) + (reduceMotion ? 0 : Math.sin(clock * 1.3) * 1.2);
        g.clear();
        g.fillStyle(0x333333, 1).fillRect(tx - 11, JIB_Y + 14, 22, 7);
        g.fillStyle(0x222222, 1).fillCircle(tx - 6, JIB_Y + 14, 3).fillCircle(tx + 6, JIB_Y + 14, 3);
        const hx = tx + swing * 0.5;
        g.lineStyle(1.5, 0x2b2b2b, 1).lineBetween(tx - 3, JIB_Y + 21, hx - 3, hy).lineBetween(tx + 3, JIB_Y + 21, hx + 3, hy);
        g.fillStyle(YELLOW, 1).fillRect(hx - 8, hy, 16, 11);
        g.fillStyle(0x333333, 1).fillRect(hx - 8, hy + 8, 16, 3);
        g.lineStyle(2.5, 0x3a3a3a, 1).lineBetween(hx, hy + 11, hx, hy + 18);
        g.beginPath().arc(hx - 3, hy + 18, 3, 0, Math.PI, false).strokePath();
        if (load) {
            const px = hx + swing, bottom = hy + PALLET_DROP + PALLET_H;
            g.lineStyle(1, 0x3a3a3a, 1).lineBetween(hx, hy + 20, px - 20, bottom - PALLET_H).lineBetween(hx, hy + 20, px + 20, bottom - PALLET_H);
            drawPallet(g, px, bottom, true);
        }
    }
    /** Dove aspetta il gancio prima del colpo `n`: col bancale sopra la campata da riempire. */
    function hoverFor(n: number): { tx: number; hy: number } {
        if (n >= WALL_TOTAL) return { tx: HOOK_PARK_X, hy: HOOK_PARK_Y };
        const r = Math.floor(n / WALL_COLS), c = n % WALL_COLS;
        return { tx: bayX(c) + BAY_W / 2, hy: bayY(r) - PALLET_DROP - PALLET_H - 26 };
    }
    function dropFor(n: number): number {
        return bayY(Math.floor(n / WALL_COLS)) + BAY_H - PALLET_DROP - PALLET_H - 2;
    }

    // ── decori: escavatore, bagno chimico ──────────────────────────────────
    function makeExcavator(scene: PhaserT.Scene): void {
        const x = -560;
        const base = scene.add.graphics().setDepth(5);
        base.fillStyle(0x7a5a38, 1).fillPoints([{ x: x - 150, y: 0 }, { x: x - 110, y: -46 }, { x: x - 70, y: -58 }, { x: x - 30, y: -30 }, { x: x - 10, y: 0 }], true);
        base.fillStyle(0x2f2f2f, 1).fillRoundedRect(x - 6, -22, 120, 22, 11);
        base.fillStyle(0x4a4a4a, 1);
        for (let i = 0; i < 6; i++) base.fillCircle(x + 10 + i * 20, -11, 6);
        base.fillStyle(0xf28c00, 1).fillRect(x + 4, -60, 96, 38);
        base.fillStyle(0xc96f00, 1).fillRect(x + 4, -30, 96, 8);
        base.fillStyle(0xf28c00, 1).fillRect(x + 56, -96, 40, 38);
        base.fillStyle(0x8cc2de, 1).fillRect(x + 62, -90, 28, 20);
        base.fillStyle(0x333333, 1).fillRect(x + 10, -72, 6, 14);
        const bucket = scene.add.graphics();
        bucket.fillStyle(0x3b3b3b, 1).fillPoints([{ x: -6, y: 0 }, { x: 22, y: 6 }, { x: 18, y: 30 }, { x: -2, y: 26 }], true);
        bucket.fillStyle(0x222222, 1).fillRect(-2, 26, 4, 4).fillRect(6, 28, 4, 4).fillRect(14, 30, 4, 4);
        const stickG = scene.add.graphics();
        stickG.fillStyle(0xe07f00, 1).fillRect(-6, 0, 12, 78);
        bucket.setPosition(0, 78);
        stick = scene.add.container(-84, -10, [stickG, bucket]);
        const boomG = scene.add.graphics();
        boomG.fillStyle(0xf28c00, 1).fillPoints([{ x: 0, y: -8 }, { x: -50, y: -46 }, { x: -92, y: -18 }, { x: -86, y: -4 }, { x: -50, y: -30 }, { x: 0, y: 8 }], true);
        boom = scene.add.container(x + 20, -56, [boomG, stick]).setDepth(5);
        if (!reduceMotion) animateExcavator(scene);
    }
    function animateExcavator(scene: PhaserT.Scene): void {
        scene.tweens.add({ targets: boom, rotation: { from: 0, to: 0.22 }, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        scene.tweens.add({ targets: stick, rotation: { from: 0.1, to: -0.35 }, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: 400 });
    }
    function drawToilet(g: Gfx): void {
        const x = 470;
        g.fillStyle(0x2c6fb7, 1).fillRect(x, -92, 46, 92);
        g.fillStyle(0x245d9a, 1).fillRect(x + 40, -92, 6, 92);
        g.fillStyle(0x3d86d4, 1).fillRect(x - 2, -100, 50, 10);
        g.fillStyle(0xf2f2f2, 1).fillRect(x + 8, -76, 22, 6);
        g.fillStyle(0x1d4b7d, 1).fillRect(x + 32, -50, 4, 10);
    }

    // ── umarell e fumetto ──────────────────────────────────────────────────
    function makeBubble(scene: PhaserT.Scene): void {
        const g = scene.add.graphics();
        g.fillStyle(0xffffff, 1).fillRoundedRect(-30, -26, 60, 40, 14);
        g.fillTriangle(-14, 12, -2, 12, -22, 28);
        g.lineStyle(2, 0x333333, 1).strokeRoundedRect(-30, -26, 60, 40, 14);
        bubbleText = scene.add.text(0, -7, '!', { fontFamily, fontSize: '26px', fontStyle: 'bold', color: '#222' }).setOrigin(0.5);
        bubbleText.setResolution(zoom * dpr);
        bubble = scene.add.container(UMA_X + 52, UMA_FEET - UMA_H - 6, [g, bubbleText]).setDepth(14).setVisible(false);
    }
    function say(text: string, color: string): void {
        if (!sc) return;
        bubbleText.setText(text).setColor(color);
        sc.tweens.killTweensOf(bubble);
        bubble.setVisible(true).setAlpha(1).setScale(reduceMotion ? 1 : 0.4);
        if (!reduceMotion) sc.tweens.add({ targets: bubble, scale: 1, duration: 220, ease: 'Back.out' });
        sc.tweens.add({ targets: bubble, alpha: 0, delay: 1500, duration: 260, onComplete: () => bubble.setVisible(false) });
        if (uma && !reduceMotion) {
            sc.tweens.killTweensOf(uma);
            uma.setRotation(0);
            sc.tweens.add({ targets: uma, rotation: 0.06, duration: 160, yoyo: true, ease: 'Sine.out' });
        }
    }
    function floatText(x: number, y: number, text: string, color: string): void {
        if (!sc) return;
        const t = sc.add.text(x, y, text, { fontFamily, fontSize: '24px', fontStyle: 'bold', color, stroke: '#2b1a0e', strokeThickness: 5 })
            .setOrigin(0.5).setDepth(16).setResolution(zoom * dpr);
        texts.push(t);
        sc.tweens.add({
            targets: t, y: y - (reduceMotion ? 0 : 40), alpha: 0, duration: 1000, delay: 250, ease: 'Sine.out',
            onComplete: () => { texts.splice(texts.indexOf(t), 1); t.destroy(); },
        });
    }

    // ── muro: stato e animazioni ───────────────────────────────────────────
    function showPanels(n: number): void {
        panels.forEach((p, i) => {
            sc?.tweens.killTweensOf(p);
            p.setVisible(i < n).setAlpha(1).setScale(1).setPosition(bayX(i % WALL_COLS), bayY(Math.floor(i / WALL_COLS)));
        });
    }
    function placePanel(i: number, perfect: boolean): void {
        const p = panels[i];
        if (!p || !sc) return;
        const x = bayX(i % WALL_COLS), y = bayY(Math.floor(i / WALL_COLS));
        p.setVisible(true).setPosition(x, y);
        if (!reduceMotion) {
            p.setAlpha(0).setScale(1, 0.85).setPosition(x, y + BAY_H * 0.15);
            sc.tweens.add({ targets: p, alpha: 1, scaleY: 1, y, duration: 180, ease: 'Quad.out' });
            puff.explode(10, x + BAY_W / 2, y + BAY_H);
            if (perfect) spark.explode(14, x + BAY_W / 2, y + BAY_H / 2);
        }
    }
    function settleWorker(n: number): void {
        if (!sc) return;
        const y = workerRowY(n);
        if (reduceMotion) { worker.setY(y); return; }
        if (Math.abs(worker.y - y) > 1) sc.tweens.add({ targets: worker, y, duration: 700, ease: 'Sine.inOut' });
    }
    function craneTo(n: number, immediate: boolean): void {
        if (!sc) return;
        sc.tweens.killTweensOf(crane);
        const h = hoverFor(n);
        if (immediate || reduceMotion) { crane.tx = h.tx; crane.hy = h.hy; crane.load = n < WALL_TOTAL ? 1 : 0; return; }
        // risale, scorre il carrello, riprende un bancale e scende sopra la campata successiva
        sc.tweens.add({
            targets: crane, hy: HOOK_TOP, duration: 420, ease: 'Sine.inOut',
            onComplete: () => {
                if (!sc) return;
                sc.tweens.add({
                    targets: crane, tx: h.tx, duration: 380, ease: 'Sine.inOut',
                    onComplete: () => {
                        if (!sc) return;
                        crane.load = n < WALL_TOTAL ? 1 : 0;
                        sc.tweens.add({ targets: crane, hy: h.hy, duration: 420, ease: 'Sine.out' });
                    },
                });
            },
        });
    }
    function setDayTarget(n: number, immediate: boolean): void {
        bricks = n;
        if (immediate) pShown = n / WALL_TOTAL;
    }

    function applyState(): void {
        showPanels(bricks);
        panels.forEach((p, i) => drawPanel(p, i, finished));
        worker.setY(workerRowY(bricks));
        crane.sway = 0;
        craneTo(bricks, true);
        flag.setVisible(finished);
        pShown = bricks / WALL_TOTAL; pDrawn = -1;
    }

    // ── ciclo ──────────────────────────────────────────────────────────────
    function frame(dtMs: number): void {
        if (disposed || !sc) return;
        if (stage.clientWidth !== W || stage.clientHeight !== H) setupCanvas();
        const dt = Math.min(0.05, dtMs / 1000);
        clock += dt;
        const target = bricks / WALL_TOTAL;
        pShown += (target - pShown) * Math.min(1, dt * 1.6);
        if (Math.abs(target - pShown) < 0.001) pShown = target;
        if (Math.abs(pShown - pDrawn) > 0.002) { drawBackdrop(pShown); pDrawn = pShown; }
        if (!reduceMotion) {
            const left = sc.cameras.main.worldView.x - 200, right = left + W / zoom + 400;
            for (const c of clouds) {
                c.x += c.v * dt;
                if (c.x > right) c.x = left - 100;
                c.g.setPosition(c.x, c.y);
            }
            workerArm.setRotation(Math.sin(clock * 5) * 0.5 - 0.3);
            if (uma) uma.setY(UMA_FEET + Math.sin(clock * 2.2) * 0.8);
            flagCloth.setScale(1, 1 + Math.sin(clock * 6) * 0.06);
        }
        crane.sway *= Math.pow(0.25, dt);
        beacon.setAlpha(pShown > 0.55 ? (Math.sin(clock * 4) > 0 ? 1 : 0.25) : 0);
        drawCraneDynamic();
    }

    function onCreate(scene: PhaserT.Scene): void {
        sc = scene;
        scene.cameras.main.setOrigin(0, 0).setBackgroundColor(0x5aa9dd);
        gSky = scene.add.graphics().setDepth(0);
        gSun = scene.add.graphics().setDepth(1);
        gFar = scene.add.graphics().setDepth(2);
        const rnd = mulberry(11);
        for (let i = 0; i < 7; i++) {
            const c = { g: scene.add.graphics().setDepth(2.5), x: -1200 + i * 380 + rnd() * 120, y: -600 + rnd() * 200, v: 6 + rnd() * 8, s: 0.6 + rnd() * 0.7 };
            c.g.setPosition(c.x, c.y);
            clouds.push(c);
        }
        gNear = scene.add.graphics().setDepth(3);
        drawGround(scene.add.graphics().setDepth(4));
        drawToilet(scene.add.graphics().setDepth(4.5));
        makeExcavator(scene);
        drawFrame(scene.add.graphics().setDepth(6));
        for (let i = 0; i < WALL_TOTAL; i++) panels.push(scene.add.graphics().setDepth(7));
        drawScaffold(scene.add.graphics().setDepth(8));
        makeWorker(scene);
        drawCraneStatic(scene.add.graphics().setDepth(10));
        beacon = scene.add.graphics().setDepth(10);
        beacon.fillStyle(0xff3b30, 1).fillCircle((MAST_L + MAST_R) / 2, APEX_Y - 3, 3.5);
        gCrane = scene.add.graphics().setDepth(11);
        drawBarriers(scene.add.graphics().setDepth(12));

        // bandiera sul tetto a lavoro finito
        const pole = scene.add.graphics();
        pole.fillStyle(0xdedede, 1).fillRect(-1.5, -70, 3, 70);
        flagCloth = scene.add.graphics();
        flagCloth.fillStyle(0x1f9a4d, 1).fillRect(0, 0, 14, 26).fillStyle(0xf4f4f4, 1).fillRect(14, 0, 14, 26).fillStyle(0xd62f37, 1).fillRect(28, 0, 14, 26);
        flagCloth.setPosition(1.5, -70);
        flag = scene.add.container(0, BLD_TOP, [pole, flagCloth]).setDepth(9).setVisible(false);

        // particelle: texture minuscole generate qui. Il Canvas2D ignora la tinta: un colore per texture.
        const tg = scene.make.graphics({}, false);
        tg.fillStyle(0xe9dcc4, 1).fillCircle(8, 8, 8); tg.generateTexture('uma.puff', 16, 16); tg.clear();
        tg.fillStyle(0xffd34d, 1).fillCircle(4, 4, 4); tg.generateTexture('uma.spark', 8, 8); tg.clear();
        CONFETTI.forEach((col, i) => { tg.fillStyle(col, 1).fillRect(0, 0, 8, 5); tg.generateTexture(`uma.conf${i}`, 8, 5); tg.clear(); });
        tg.destroy();
        puff = scene.add.particles(0, 0, 'uma.puff', {
            emitting: false, lifespan: 700, speed: { min: 14, max: 50 }, angle: { min: 190, max: 350 },
            scale: { start: 0.6, end: 1.7 }, alpha: { start: 0.75, end: 0 },
        }).setDepth(15);
        spark = scene.add.particles(0, 0, 'uma.spark', {
            emitting: false, lifespan: 650, speed: { min: 60, max: 140 }, scale: { start: 1, end: 0 }, gravityY: 120,
        }).setDepth(15);
        CONFETTI.forEach((_, i) => confetti.push(scene.add.particles(0, 0, `uma.conf${i}`, {
            emitting: false, lifespan: 2600, speed: { min: 120, max: 320 }, angle: { min: 200, max: 340 },
            gravityY: 260, rotate: { min: 0, max: 360 }, scale: { start: 1.4, end: 0.8 }, alpha: { start: 1, end: 0 },
        }).setDepth(15)));

        makeBubble(scene);
        const shadow = scene.add.graphics().setDepth(12.5);
        shadow.fillStyle(0x000000, 0.18).fillEllipse(UMA_X + 4, UMA_FEET, 70, 12);
        scene.load.image('uma.person', opts.assetUrl('game.umarell'));
        scene.load.once('complete', () => {
            if (disposed || !scene.textures.exists('uma.person')) return;
            uma = scene.add.image(UMA_X, UMA_FEET, 'uma.person').setOrigin(0.5, 1).setDepth(13);
            uma.setScale(UMA_H / uma.height);
        });
        scene.load.start();

        layout();
        applyState();
    }

    setupCanvas();
    void loadPhaser().then(P => {
        if (disposed) return;
        game = new P.Game({
            type: hardwareWebGL() ? P.WEBGL : P.CANVAS, canvas, width: Math.round(W * dpr), height: Math.round(H * dpr),
            backgroundColor: 0x5aa9dd, banner: false, autoFocus: false, disableContextMenu: false,
            audio: { noAudio: true },
            input: { keyboard: false, mouse: false, touch: false, gamepad: false },
            scale: { mode: P.Scale.NONE, zoom: 1 / dpr },
            render: { antialias: true, powerPreference: 'low-power' },
            scene: {
                key: 'umarell',
                create(this: PhaserT.Scene): void { onCreate(this); },
                update: (_t: number, delta: number): void => frame(game?.loop.rawDelta ?? delta),
            },
        });
    }).catch((e: unknown) => console.error('Umarell: Phaser non avviato, resta lo sfondo del palco', e));

    return {
        resize: () => setupCanvas(),
        reset: (n: number) => {
            setDayTarget(Math.max(0, Math.min(WALL_TOTAL, n)), true);
            finished = bricks >= WALL_TOTAL;
            if (sc) { sc.tweens.killTweensOf(bubble); bubble.setVisible(false); applyState(); }
        },
        hit: (from: number, to: number, perfect: boolean) => {
            to = Math.min(WALL_TOTAL, to);
            setDayTarget(to, false);
            if (!sc) return;
            sc.tweens.killTweensOf(crane);
            for (let i = 0; i < from; i++) panels[i]?.setVisible(true).setAlpha(1).setScale(1).setPosition(bayX(i % WALL_COLS), bayY(Math.floor(i / WALL_COLS)));
            say(perfect ? '!!' : '!', perfect ? '#c0392b' : '#222');
            const mid = bayX(from % WALL_COLS) + BAY_W / 2, top = bayY(Math.floor(from / WALL_COLS));
            const finish = (): void => {
                for (let i = from; i < to; i++) placePanel(i, perfect);
                floatText(mid, top - 10, `+${to - from}`, perfect ? '#ffd34d' : '#ffffff');
                settleWorker(to);
                if (to < WALL_TOTAL) craneTo(to, false);
            };
            if (reduceMotion) { finish(); craneTo(to, true); return; }
            const h = hoverFor(from);
            crane.load = 1; crane.sway = 0;
            sc.tweens.add({ targets: crane, tx: h.tx, duration: Math.min(200, Math.abs(crane.tx - h.tx) * 2), ease: 'Sine.out',
                onComplete: () => {
                    if (!sc) return;
                    sc.tweens.add({ targets: crane, hy: dropFor(from), duration: 200, ease: 'Quad.in',
                        onComplete: () => { crane.load = 0; finish(); },
                    });
                },
            });
        },
        miss: () => {
            if (!sc) return;
            say('…', '#555');
            if (reduceMotion) return;
            crane.sway = 9;
            sc.cameras.main.shake(140, 0.003);
            puff.explode(6, crane.tx, crane.hy + PALLET_DROP + PALLET_H);
        },
        complete: () => {
            finished = true;
            setDayTarget(WALL_TOTAL, false);
            if (!sc) return;
            panels.forEach((p, i) => drawPanel(p, i, true));
            flag.setVisible(true);
            craneTo(WALL_TOTAL, false);
            if (reduceMotion) return;
            flag.setScale(1, 0.1);
            sc.tweens.add({ targets: flag, scaleY: 1, duration: 600, ease: 'Back.out' });
            confetti.forEach(e => e.explode(26, 0, BLD_TOP - 30));
        },
        setReduceMotion: (v: boolean) => {
            reduceMotion = v;
            if (!sc) return;
            if (v) { sc.tweens.killTweensOf(boom); sc.tweens.killTweensOf(stick); craneTo(bricks, true); }
            else if (!sc.tweens.isTweening(boom)) animateExcavator(sc);
        },
        dispose: () => {
            disposed = true;
            sc = null;
            game?.destroy(false);
            game = null;
        },
    };
}
