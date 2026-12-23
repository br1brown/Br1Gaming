import { createDaylight, type Daylight } from '../../core/services/daylight';
import type * as PhaserT from 'phaser';
import { addSheet, hardwareWebGL, loadPhaser, loadSheet, type Sheet } from '../../core/services/phaser-loader';
import { FOGLI } from './umarell.sprites';
import type { VoiceGesture } from './umarell.voices';

/**
 * UMARELL — la scena del cantiere: un palazzo che cresce, visto dal marciapiede accanto all'umarell.
 *
 * È solo grafica: la meccanica (note, zona gialla, combo, record) resta nel componente, che qui
 * chiama `hit`/`miss`/`complete`/`reset` quando il turno cambia. La scena non decide niente.
 *
 * Le immagini nascono in Blender (`frontend/blender/`) e arrivano come fogli di fotogrammi, tutte prese
 * dalla stessa camera: l'origine è l'orizzonte in mezzo, quindi si posano a (0, 0) e combaciano. Di
 * disegnato qui restano il cielo, il braccio della gru, che gira davvero, e la bandiera.
 * `project(x, y, h)` porta un punto del cantiere sullo schermo: +x va verso chi guarda a destra, +y verso
 * chi guarda a sinistra, h in alto. Il palazzo sta sull'origine.
 */

/** Il palazzo: 5 piani, ognuno con 3 campate sulla facciata sinistra e 3 sulla destra. */
const FLOORS = 5, BAYS = 3, PER_FLOOR = BAYS * 2;
export const WALL_TOTAL = FLOORS * PER_FLOOR;

export interface Insets { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }

export interface UmarellSceneOptions {
    /** URL di un asset per id di `mapping.json`. */
    assetUrl(id: string): string;
    /** Mattoni già posati alla creazione. */
    bricks: number;
    /** Il turno è in corso: solo allora la giornata va avanti. */
    playing(): boolean;
    reduceMotion: boolean;
    /** Il cantiere è in piedi: da qui in poi il canvas mostra qualcosa. */
    onReady(): void;
    /** Phaser o le immagini non sono arrivati: resta solo lo sfondo della pagina. */
    onFail(): void;
}

export interface UmarellScene {
    resize(): void;
    /** Riporta il palazzo a `bricks` mattoni, senza animazioni (nuovo turno). */
    reset(bricks: number): void;
    /** Colpo riuscito: posa i mattoni da `from` (incluso) a `to` (escluso). */
    hit(from: number, to: number, perfect: boolean): void;
    /** Colpo mancato: il bancale ondeggia e l'umarell scuote la testa. */
    miss(): void;
    /** Gesto che accompagna la battuta, finché non ne arriva un altro; `null` = torna a guardare. */
    act(gesture: VoiceGesture | null): void;
    /** Palazzo finito: tetto, bandiera, finestre accese, coriandoli. */
    complete(): void;
    /** Px CSS coperti dai pannelli su ogni lato: il cantiere si inquadra nello spazio che resta. */
    setInsets(v: Insets): void;
    /** Avvicina o allontana dall'umarell; la vista non si sposta altrove. */
    zoomBy(factor: number): void;
    setReduceMotion(v: boolean): void;
    dispose(): void;
}

// ── cantiere e camera (stesse misure di blender/umarell_cantiere.py e blender/terra.py) ──
const STEP = 50, FACE = 75, FLOOR_H = 46, BASE_H = 1.6;
const EYE = 46, DISTANCE = 440, FOCAL = 640, R2 = Math.SQRT2;
interface Point { readonly x: number; readonly y: number }
/** Quanti px misura lì un'unità del cantiere: più è vicino a chi guarda, più è grande. */
const near = (x: number, y: number): number => FOCAL / (DISTANCE - (x + y) / R2);
const project = (x: number, y: number, h: number): Point => { const k = near(x, y); return { x: (x - y) / R2 * k, y: (EYE - h) * k }; };
const floorH = (f: number): number => f * FLOOR_H + BASE_H;

/** Quanto dura la giornata di cantiere: un turno senza errori ne usa meno di metà. */
const DAY_SECONDS = 150;

interface Bay { readonly floor: number; readonly side: 's' | 'd'; readonly x: number; readonly y: number; readonly frame: string; readonly lit: string }
/** Le 30 campate, piano per piano, da sinistra a destra come si vedono. */
const BAY_LIST: readonly Bay[] = Array.from({ length: WALL_TOTAL }, (_, i) => {
    const floor = Math.floor(i / PER_FLOOR), k = i % PER_FLOOR, side = k < BAYS ? 's' : 'd', j = k % BAYS;
    const frame = `cantiere.muro.${i}`;
    return {
        floor, side, frame, lit: j === 1 && floor === 0 && side === 'd' ? frame : `${frame}.luce`,
        x: side === 's' ? (j - 1) * STEP : FACE, y: side === 's' ? FACE : (1 - j) * STEP,
    };
});

// ── gru ────────────────────────────────────────────────────────────────────
const MAST = { x: 116, y: -116 }, JIB_H = 326, JIB_LEN = 285, CJIB_LEN = 84;
const HOOK_HIGH = 292;
/** Dal gancio al fondo del bancale. */
const LOAD_DROP = 40;
const STOCK = { x: 98, y: 92 };        // la catasta davanti allo spigolo: da lì il gancio prende i mattoni

// ── inquadratura ───────────────────────────────────────────────────────────
/** Si sta accanto all'umarell: i lati e il fondo sono fissi, la cima sale col piano in costruzione. */
const BOX = { l: -205, r: 242, b: 322 };
const floorsFor = (n: number): number => Math.min(FLOORS, Math.floor(n / PER_FLOOR) + 1);
const boxTop = (n: number): number => project(FACE, FACE, floorsFor(n) * FLOOR_H + 68).y;
const ZOOM_FIT_MAX = 2.4, USER_ZOOM_MAX = 3;

/** L'umarell sta sul marciapiede, a due passi da chi guarda. */
const UMA = { x: -128, y: 306 }, UMA_TALL = 262;
const LAMP = { x: 182, y: -90, h: 67 };
/** Cielo di giorno e di sera, dall'alto all'orizzonte; `GROUND` continua il marciapiede sotto l'immagine. */
const SKY_DAY = ['#4d9fdc', '#8ecbef', '#d9eff8'], SKY_EVENING = ['#3a2f73', '#c65b7c', '#ffb45e'], SKY_H = 720, GROUND = 0xd9d6cc;
const SHEETS = ['uma.foglio.omino', 'uma.foglio.gesti', 'uma.foglio.cantiere', 'uma.foglio.muri', 'uma.citta', 'uma.luci', 'uma.sito'];
const CONFETTI = [0xffc400, 0xe63946, 0x2a9d8f, 0x4cc9f0, 0xf4f1de, 0x7bd389];
const YELLOW = 0xf6bd16, YELLOW_DK = 0xc88f00, YELLOW_LT = 0xffd95a;

type Gfx = PhaserT.GameObjects.Graphics;
type Img = PhaserT.GameObjects.Image;
type Spr = PhaserT.GameObjects.Sprite;

export function createUmarellScene(canvas: HTMLCanvasElement, stage: HTMLElement, opts: UmarellSceneOptions): UmarellScene {
    let disposed = false;
    let reduceMotion = opts.reduceMotion;
    let game: PhaserT.Game | null = null;
    let sc: PhaserT.Scene | null = null;

    // stato della scena (vale anche prima che Phaser sia pronto: create() lo applica)
    let bricks = Math.max(0, Math.min(WALL_TOTAL, opts.bricks));
    let finished = bricks >= WALL_TOTAL;
    let day = 0, pDrawn = -1;   // ora della giornata: 0 = pieno giorno, 1 = sera

    // vista: `fit` riempie lo spazio libero dai pannelli, `user` è ciò che ha fatto chi gioca
    let W = 1, H = 1, dpr = 1, zoom = 1, scrollX = 0, scrollY = 0;
    const inset = { top: 0, right: 0, bottom: 0, left: 0 };
    let insetTarget: Insets = { ...inset };
    let userZoom = 1, top = boxTop(opts.bricks);
    const fontFamily = getComputedStyle(stage).fontFamily || 'sans-serif';

    // oggetti
    const floors: Img[] = [], bays: Img[] = [], bars: Img[] = [];
    let roof: Img, uma: Spr, worker: Spr, digger: Spr, glow: Img, lampPool: Img;
    let cityLights: Img, evening: Img, daylight: Daylight | null = null;
    const clouds: Img[] = [];
    let load: Img, block: Img, gTarget: Gfx, gBoom: Gfx;
    let flag: PhaserT.GameObjects.Container, flagCloth: Gfx;
    let puff: PhaserT.GameObjects.Particles.ParticleEmitter, spark: PhaserT.GameObjects.Particles.ParticleEmitter;
    const confetti: PhaserT.GameObjects.Particles.ParticleEmitter[] = [];

    /** Gru: angolo del braccio, carrello lungo il braccio, altezza del gancio (le tween li muovono). */
    const crane = { a: 0.35, r: 150, h: HOOK_HIGH, sway: 0, loaded: true };
    let clock = 0;

    // ── canvas e camera ────────────────────────────────────────────────────
    function setupCanvas(): void {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = Math.max(1, Math.round(stage.clientWidth)); H = Math.max(1, Math.round(stage.clientHeight));
        if (game?.isBooted) { game.scale.setZoom(1 / dpr); game.scale.resize(Math.round(W * dpr), Math.round(H * dpr)); }
        layout();
    }
    /** Centro dello spazio libero dai pannelli, in px CSS, e zoom che ci fa stare tutto il cantiere. */
    function freeArea(): { cx: number; cy: number; fit: number } {
        const w = Math.max(120, W - inset.left - inset.right), h = Math.max(120, H - inset.top - inset.bottom);
        return { cx: inset.left + w / 2, cy: inset.top + h / 2, fit: Math.min(ZOOM_FIT_MAX, w / (BOX.r - BOX.l), h / (BOX.b - top)) };
    }
    function layout(): void {
        const { cx, cy, fit } = freeArea();
        zoom = fit * userZoom;
        // ingrandendo ci si avvicina a lui: non c'è altro da andare a vedere in giro per la città
        const close = 1 - 1 / userZoom, x = (BOX.l + BOX.r) / 2, y = (top + BOX.b) / 2;
        scrollX = x + (UMA.x - x) * close - cx / zoom;
        scrollY = y + (UMA.y - UMA_TALL * 0.6 - y) * close - cy / zoom;
        if (!sc) return;
        sc.cameras.main.setZoom(zoom * dpr).setScroll(scrollX, scrollY);
    }

    // ── luce del giorno ────────────────────────────────────────────────────
    function drawLight(p: number): void {
        if (!daylight) return;
        const night = daylight.set(p);
        glow.setAlpha(night); lampPool.setAlpha(night * 0.7); cityLights.setAlpha(night);
        evening.setAlpha(Math.max(0, Math.min(1, (p - 0.3) / 0.6)));
    }

    // ── costruzione degli oggetti ──────────────────────────────────────────
    const sheetOf = (frame: string): string => {
        if (frame === 'citta' || frame === 'luci') return `uma.${frame}`;
        if (frame === 'sito' || frame === 'fronte') return 'uma.sito';
        if (frame.startsWith('cantiere.muro')) return 'uma.foglio.muri';
        if (!frame.startsWith('uma.')) return 'uma.foglio.cantiere';
        return /^uma\.(fermo|critica|perfetta|sbaglio)/.test(frame) ? 'uma.foglio.omino' : 'uma.foglio.gesti';
    };
    const scaleOf = (frame: string): number => 1 / FOGLI[sheetOf(frame)][frame][6];
    function img(frame: string, x: number, y: number, depth: number): Img {
        return sc!.add.image(x, y, sheetOf(frame), frame).setScale(scaleOf(frame)).setDepth(depth);
    }
    function sprite(frame: string, x: number, y: number, depth: number): Spr {
        return sc!.add.sprite(x, y, sheetOf(frame), frame).setScale(scaleOf(frame)).setDepth(depth);
    }
    function makeAnims(scene: PhaserT.Scene): void {
        const add = (key: string, n: number, frameRate: number, repeat: number): void => {
            scene.anims.create({ key, frameRate, repeat, frames: Array.from({ length: n }, (_, i) => ({ key: sheetOf(key), frame: `${key}.${i}` })) });
        };
        add('uma.fermo', 10, 5, -1); add('uma.critica', 10, 11, 0); add('uma.perfetta', 10, 11, 0);
        add('uma.sbaglio', 10, 9, 0); add('uma.applauso', 6, 10, -1);
        // gesti delle battute: girano finché la voce non finisce
        for (const key of ['uma.ricordo', 'uma.polvere', 'uma.rumore', 'uma.furia']) add(key, 6, 8, -1);
        scene.anims.create({ key: 'uma.indica', frameRate: 7, repeat: -1, frames: [2, 3, 4, 5].map(i => ({ key: sheetOf('uma.critica'), frame: `uma.critica.${i}` })) });
        add('operaio.s', 8, 10, -1); add('operaio.d', 8, 10, -1); add('cantiere.escavatore', 10, 5, -1);
    }
    /** Profondità di un piano: quelli bassi stanno davanti. */
    const floorDepth = (f: number): number => 10 + (FLOORS - f) * 2;

    /** Cielo a sfumatura, la sua sera (spenta di giorno), qualche nuvola e la terra oltre il bordo dell'immagine. */
    function makeSky(scene: PhaserT.Scene): void {
        const paint = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): void => {
            const t = scene.textures.createCanvas(key, w, h);
            if (!t) return;
            draw(t.getContext()); t.refresh();
        };
        const sky = (key: string, colors: readonly string[], depth: number): Img => {
            paint(key, 4, 256, c => {
                const g = c.createLinearGradient(0, 0, 0, 256);
                colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
                c.fillStyle = g; c.fillRect(0, 0, 4, 256);
            });
            scene.add.rectangle(0, -SKY_H + 2, 40000, 20000, parseInt(colors[0].slice(1), 16)).setOrigin(0.5, 1).setDepth(depth - 0.05).setVisible(key === 'uma.giorno');
            return scene.add.image(0, 2, key).setOrigin(0.5, 1).setDisplaySize(40000, SKY_H).setDepth(depth);
        };
        sky('uma.giorno', SKY_DAY, -3);
        evening = sky('uma.sera', SKY_EVENING, -1).setAlpha(0);
        scene.add.rectangle(0, 0, 40000, 20000, GROUND).setOrigin(0.5, 0).setDepth(-0.5);
        paint('uma.nuvola', 256, 96, c => {
            for (const [x, y, r] of [[70, 62, 30], [112, 46, 40], [160, 54, 34], [198, 66, 24]]) {
                const g = c.createRadialGradient(x, y, r * 0.3, x, y, r);
                g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
                c.fillStyle = g; c.fillRect(0, 0, 256, 96);
            }
        });
        for (const [x, y, k] of [[-900, -330, 1.1], [-330, -400, 0.9], [-120, -250, 0.6], [420, -340, 1.2], [900, -270, 0.8]]) {
            clouds.push(scene.add.image(x, y, 'uma.nuvola').setScale(k * 1.3, k).setAlpha(0.85).setDepth(-2));
        }
    }
    /** L'umarell fa un gesto e torna a guardare (o ad applaudire, a palazzo finito). */
    function gesture(key: string): void {
        if (!sc) return;
        if (reduceMotion) { uma.stop(); uma.setFrame(key === 'uma.sbaglio' ? 'uma.sbaglio.4' : key === 'uma.fermo' ? 'uma.fermo.0' : key === 'uma.indica' ? 'uma.critica.3' : `${key}.3`); return; }
        uma.play(key);
    }

    // ── gru: il braccio è disegnato qui perché gira davvero ────────────────
    /** Dal braccio al cantiere: `u` lungo il braccio, `v` di lato. */
    function craneGround(u: number, v: number): Point {
        const c = Math.cos(crane.a), s = Math.sin(crane.a);
        return { x: MAST.x + u * c - v * s, y: MAST.y + u * s + v * c };
    }
    /** Punto della gru sullo schermo, a quota `h`. */
    function cranePoint(u: number, v: number, h: number): Point {
        const p = craneGround(u, v);
        return project(p.x, p.y, h);
    }
    /** Scatola orientata come il braccio, sopra la testa di chi guarda: le facce rivolte a lui e il fondo. */
    function craneBox(g: Gfx, u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, light: number, side: number, under: number): void {
        const c = Math.cos(crane.a), s = Math.sin(crane.a), eye = DISTANCE / R2;
        const faces: [number, number, number, number, number, number][] = [
            [u1, v0, u1, v1, c, s], [u0, v1, u0, v0, -c, -s], [u1, v1, u0, v1, -s, c], [u0, v0, u1, v0, s, -c],
        ];
        g.fillStyle(under, 1).fillPoints([cranePoint(u0, v0, h0), cranePoint(u1, v0, h0), cranePoint(u1, v1, h0), cranePoint(u0, v1, h0)], true);
        for (const [ua, va, ub, vb, nx, ny] of faces) {
            const p = craneGround(ua, va);
            if ((eye - p.x) * nx + (eye - p.y) * ny <= 0) continue;
            g.fillStyle(nx > ny ? side : light, 1).fillPoints([cranePoint(ua, va, h0), cranePoint(ub, vb, h0), cranePoint(ub, vb, h1), cranePoint(ua, va, h1)], true);
        }
    }
    /** Sotto il pixel e mezzo una linea si spezza: a scena piccola lo spessore non scende oltre. */
    const hair = (w: number): number => Math.max(w, 1.5 / (zoom * dpr));
    function craneLine(g: Gfx, w: number, color: number, u0: number, v0: number, h0: number, u1: number, v1: number, h1: number): void {
        const a = cranePoint(u0, v0, h0), b = cranePoint(u1, v1, h1);
        const m = craneGround((u0 + u1) / 2, 0);
        g.lineStyle(hair(w * near(m.x, m.y)), color, 1).lineBetween(a.x, a.y, b.x, b.y);
    }
    function drawBoom(): void {
        const g = gBoom, B = JIB_H, T = JIB_H + 15, V = 7;
        g.clear();
        const counterweight = (): void => craneBox(g, -CJIB_LEN, -CJIB_LEN + 26, -11, 11, B - 22, B + 4, 0xb9bec6, 0x8f959e, 0xa4aab3);
        const behind = Math.cos(crane.a) + Math.sin(crane.a) > 0;      // il controbraccio va via da chi guarda
        const counter = (): void => {
            craneBox(g, -CJIB_LEN, 0, -6, 6, B, B + 4, YELLOW_LT, YELLOW, YELLOW_DK);
            counterweight();
        };
        const jib = (): void => {
            const n = 18, du = JIB_LEN / n;
            craneLine(g, 2.4, YELLOW_DK, 6, -V, B, JIB_LEN, -V, B);
            for (let i = 0; i < n; i++) {
                const u = i * du;
                craneLine(g, 1.1, YELLOW_DK, u, -V, B, u + du / 2, 0, T); craneLine(g, 1.1, YELLOW_DK, u + du / 2, 0, T, u + du, -V, B);
                craneLine(g, 1.1, YELLOW_DK, u, -V, B, u, V, B);
            }
            for (let i = 0; i < n; i++) {
                const u = i * du;
                craneLine(g, 1.3, YELLOW, u, V, B, u + du / 2, 0, T); craneLine(g, 1.3, YELLOW, u + du / 2, 0, T, u + du, V, B);
            }
            craneLine(g, 2.6, YELLOW, 6, V, B, JIB_LEN, V, B);
            craneLine(g, 2.6, YELLOW_LT, 6, 0, T, JIB_LEN - du / 2, 0, T);
        };
        const head = (): void => {
            for (const [u, v] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) craneLine(g, 2, YELLOW, u, v, B, 0, 0, B + 50);
            craneLine(g, 1.2, 0x4a4f57, 0, 0, B + 50, JIB_LEN * 0.62, 0, T); craneLine(g, 1.2, 0x4a4f57, 0, 0, B + 50, -CJIB_LEN + 14, 0, B + 4);
            craneBox(g, 4, 22, 8, 22, B - 20, B, 0xffffff, 0x6fb4d8, 0x8fcbe8);      // cabina
        };
        if (behind) { counter(); head(); jib(); } else { jib(); head(); counter(); }
        if (day > 0.55 && Math.sin(clock * 4) > 0) {
            const t = cranePoint(0, 0, B + 52);
            g.fillStyle(0xff3b30, 1).fillCircle(t.x, t.y, 4).fillStyle(0xff3b30, 0.25).fillCircle(t.x, t.y, 9);
        }
        // carrello, funi, gancio, carico
        craneBox(g, crane.r - 9, crane.r + 9, -8, 8, B - 7, B - 1, 0x59606a, 0x3b4048, 0x474d56);
        const swing = crane.sway * Math.sin(clock * 7) + (reduceMotion ? 0 : Math.sin(clock * 1.3));
        const at = craneGround(crane.r, 0), k = near(at.x, at.y);
        const up = cranePoint(crane.r, 0, B - 7), hook = cranePoint(crane.r, 0, crane.h), x = hook.x + swing * 0.6 * k;
        g.lineStyle(hair(1.1 * k), 0x2f343b, 1).lineBetween(up.x - 2.5 * k, up.y, x - 2.5 * k, hook.y).lineBetween(up.x + 2.5 * k, up.y, x + 2.5 * k, hook.y);
        block.setPosition(x, hook.y).setScale(scaleOf('cantiere.bozzello') * k);
        load.setVisible(crane.loaded).setPosition(x + swing * 0.6 * k, hook.y + LOAD_DROP * k).setScale(scaleOf('cantiere.bancale') * k);
    }
    function craneAt(x: number, y: number): { a: number; r: number } {
        const dx = x - MAST.x, dy = y - MAST.y;
        return { a: Math.atan2(dy, dx), r: Math.hypot(dx, dy) };
    }
    /** Sopra la campata `n`, un po' fuori dalla facciata. */
    function overBay(n: number): { a: number; r: number } {
        const b = BAY_LIST[Math.min(n, WALL_TOTAL - 1)];
        return craneAt(b.x + (b.side === 'd' ? 20 : 0), b.y + (b.side === 's' ? 20 : 0));
    }
    const hoverH = (n: number): number => Math.min(HOOK_HIGH, floorH(BAY_LIST[Math.min(n, WALL_TOTAL - 1)].floor) + 62 + LOAD_DROP);
    /** A lavoro finito il braccio si gira dall'altra parte, via dal tetto e dalla bandiera. */
    const park = (): { a: number; r: number } => ({ a: -Math.PI / 4, r: 120 });

    function craneTo(n: number, immediate: boolean): void {
        if (!sc) return;
        sc.tweens.killTweensOf(crane);
        const done = n >= WALL_TOTAL, to = done ? park() : overBay(n), h = done ? HOOK_HIGH : hoverH(n);
        if (immediate || reduceMotion) { Object.assign(crane, to, { h, loaded: !done }); return; }
        const step = (props: object, duration: number, ease: string, next?: () => void): void => {
            sc?.tweens.add({ targets: crane, ...props, duration, ease, onComplete: () => { if (sc) next?.(); } });
        };
        step({ h: HOOK_HIGH }, 380, 'Sine.inOut', () => {
            if (done) { step({ ...to }, 1600, 'Sine.inOut'); return; }
            // alla catasta davanti, prende un bancale e torna sopra la campata successiva
            step({ ...craneAt(STOCK.x, STOCK.y) }, 420, 'Sine.inOut', () => step({ h: LOAD_DROP + 14 }, 420, 'Sine.inOut', () => {
                crane.loaded = true;
                step({ h: HOOK_HIGH }, 420, 'Sine.inOut', () => step({ ...to }, 420, 'Sine.inOut', () => step({ h }, 300, 'Sine.out')));
            }));
        });
    }

    // ── palazzo ────────────────────────────────────────────────────────────
    function settleWorker(n: number): void {
        const b = BAY_LIST[Math.min(n, WALL_TOTAL - 1)], x = b.x - (b.side === 'd' ? 20 : 0), y = b.y - (b.side === 's' ? 20 : 0), p = project(x, y, floorH(b.floor));
        // dentro al suo piano, dietro al solaio di quello sotto
        worker.setVisible(!finished).setPosition(p.x, p.y).setDepth(floorDepth(b.floor) + 0.5).setScale(scaleOf('operaio.s.0') * 0.92 * near(x, y));
        if (reduceMotion) worker.setFrame(`operaio.${b.side}.0`); else worker.play(`operaio.${b.side}`, true);
    }
    /** Mostra lo stato fermo per `n` mattoni posati, senza animazioni. */
    function showWall(n: number): void {
        bays.forEach((b, i) => {
            sc?.tweens.killTweensOf(b);
            b.setVisible(i < n).setAlpha(1).setY(0).setFrame(finished ? BAY_LIST[i].lit : BAY_LIST[i].frame);
        });
        floors.forEach((f, i) => {
            sc?.tweens.killTweensOf(f);
            f.setVisible(i < floorsFor(n)).setAlpha(1).setY(0);
        });
        showBars(n);
    }
    /** I ferri di ripresa, sull'ultimo solaio. */
    function showBars(n: number): void { bars.forEach((b, i) => b.setVisible(!finished && i === floorsFor(n) - 1)); }
    function dropIn(o: Img, height: number, duration: number, ease: string): void {
        o.setVisible(true);
        if (reduceMotion || !sc) return;
        o.setAlpha(0).setY(-height);
        sc.tweens.add({ targets: o, y: 0, duration, ease });
        sc.tweens.add({ targets: o, alpha: 1, duration: duration * 0.4 });
    }
    function placeBay(i: number, perfect: boolean): void {
        const o = bays[i], b = BAY_LIST[i];
        if (!o) return;
        dropIn(o, 18, 200, 'Quad.in');
        if (reduceMotion) return;
        const p = project(b.x, b.y, floorH(b.floor));
        puff.explode(9, p.x, p.y);
        if (perfect) spark.explode(16, p.x, p.y - 36);
    }
    /** La prossima campata da riempire, segnata in giallo. */
    function drawTarget(): void {
        gTarget.clear();
        if (finished || bricks >= WALL_TOTAL) return;
        const b = BAY_LIST[bricks], m = 20, h0 = floorH(b.floor) + 1, h1 = h0 + 39;
        const q = b.side === 's'
            ? [project(b.x - m, b.y, h0), project(b.x + m, b.y, h0), project(b.x + m, b.y, h1), project(b.x - m, b.y, h1)]
            : [project(b.x, b.y + m, h0), project(b.x, b.y - m, h0), project(b.x, b.y - m, h1), project(b.x, b.y + m, h1)];
        const pulse = reduceMotion ? 0.7 : 0.55 + 0.35 * Math.sin(clock * 4);
        gTarget.fillStyle(0xffd34d, pulse * 0.28).fillPoints(q, true).lineStyle(2.2, 0xffd34d, pulse).strokePoints(q, true, true);
    }

    // ── scritte ────────────────────────────────────────────────────────────
    function floatText(x: number, y: number, text: string, color: string): void {
        if (!sc) return;
        const t = sc.add.text(x, y, text, { fontFamily, fontSize: '26px', fontStyle: 'bold', color, stroke: '#2b1a0e', strokeThickness: 5 })
            .setOrigin(0.5).setDepth(97).setResolution(Math.min(4, zoom * dpr));
        sc.tweens.add({
            targets: t, y: y - (reduceMotion ? 0 : 44), alpha: 0, duration: 1000, delay: 250, ease: 'Sine.out',
            onComplete: () => t.destroy(),
        });
    }

    /** Rimette ogni cosa dov'è a `bricks` mattoni posati. */
    function settle(): void {
        showWall(bricks);
        settleWorker(bricks);
        crane.sway = 0;
        craneTo(bricks, true);
        sc?.tweens.killTweensOf([roof, flag]);
        roof.setVisible(finished).setAlpha(1).setY(0);
        flag.setVisible(finished).setScale(1);
    }
    function applyState(): void {
        settle();
        gesture(finished ? 'uma.applauso' : 'uma.fermo');
        pDrawn = -1;
    }

    // ── ciclo ──────────────────────────────────────────────────────────────
    function frame(dtMs: number): void {
        if (disposed || !sc) return;
        if (stage.clientWidth !== W || stage.clientHeight !== H) setupCanvas();
        const dt = Math.min(0.05, dtMs / 1000);
        clock += dt;
        // lo spazio libero cambia quando si apre o si chiude un pannello: la vista ci arriva scorrendo
        const k = reduceMotion ? 1 : Math.min(1, dt * 6);
        let slide = false;
        for (const side of ['top', 'right', 'bottom', 'left'] as const) {
            const d = insetTarget[side] - inset[side];
            if (d === 0) continue;
            inset[side] = Math.abs(d) < 0.5 ? insetTarget[side] : inset[side] + d * k;
            slide = true;
        }
        // il palazzo cresce e la vista si allarga con lui, piano piano
        const goal = boxTop(bricks), d = goal - top;
        if (d !== 0) { top = Math.abs(d) < 0.5 ? goal : top + d * (reduceMotion ? 1 : Math.min(1, dt * 1.8)); slide = true; }
        if (slide) layout();
        // la sera la porta il tempo, non il palazzo: chi tiene la combo finisce che è ancora giorno
        if (!finished && opts.playing()) day = Math.min(1, day + dt / DAY_SECONDS);
        if (pDrawn < 0 || Math.abs(day - pDrawn) > 0.002) { drawLight(day); pDrawn = day; }
        if (!reduceMotion) {
            flagCloth.setScale(1, 1 + Math.sin(clock * 6) * 0.07);
            for (const c of clouds) if ((c.x += dt * 5) > 1300) c.x = -1300;
        }
        crane.sway *= Math.pow(0.25, dt);
        drawTarget();
        drawBoom();
    }

    function onCreate(scene: PhaserT.Scene, sheets: readonly Sheet[]): void {
        sc = scene;
        for (const s of sheets) addSheet(scene.textures, s, FOGLI[s.id]);
        makeAnims(scene);
        scene.cameras.main.setOrigin(0, 0);

        makeSky(scene);
        img('citta', 0, 0, 1); cityLights = img('luci', 0, 0, 1.1); img('sito', 0, 0, 1.5);
        digger = sprite('cantiere.escavatore.0', 0, 0, 2);
        img('cantiere.gruTorre', 0, 0, 4);

        // da sotto, ogni piano copre un pezzo di quello sopra
        roof = img('cantiere.tetto', 0, 0, 8);
        for (let f = 0; f < FLOORS; f++) {
            bars.push(img(`cantiere.ferri.${f}`, 0, 0, 9));
            floors.push(img(`cantiere.piano.${f}`, 0, 0, floorDepth(f)));
        }
        BAY_LIST.forEach(b => bays.push(img(b.frame, 0, 0, 30)));
        worker = sprite('operaio.s.0', 0, 0, 12);
        gTarget = scene.add.graphics().setDepth(39);
        img('fronte', 0, 0, 40);

        // bandiera sul tetto a lavoro finito
        const pole = scene.add.graphics();
        pole.fillStyle(0xe6e6e6, 1).fillRect(-1.5, -64, 3, 64);
        flagCloth = scene.add.graphics();
        flagCloth.fillStyle(0x1f9a4d, 1).fillRect(0, 0, 14, 26).fillStyle(0xf4f4f4, 1).fillRect(14, 0, 14, 26).fillStyle(0xd62f37, 1).fillRect(28, 0, 14, 26);
        flagCloth.setPosition(1.5, -64);
        const corner = project(FACE - 4, FACE - 4, floorH(FLOORS) + 7);
        flag = scene.add.container(corner.x, corner.y, [pole, flagCloth]).setDepth(8.5).setVisible(false);

        // lampione: alone e pozza di luce, accesi verso sera
        daylight = createDaylight(scene, 93);
        const pool = project(LAMP.x, LAMP.y, 0), lamp = project(LAMP.x, LAMP.y, LAMP.h);
        lampPool = daylight.glow(260, 40).setPosition(pool.x, pool.y).setDepth(93.1);
        glow = daylight.glow(90, 90).setPosition(lamp.x, lamp.y).setDepth(93.2);

        const shadow = scene.add.graphics().setDepth(80);
        shadow.fillStyle(0x1d2733, 0.2).fillEllipse(UMA.x + 6, UMA.y - 2, 110, 28);
        uma = sprite('uma.fermo.0', UMA.x, UMA.y, 81);
        uma.setScale(UMA_TALL / FOGLI['uma.foglio.omino']['uma.fermo.0'][5]);
        uma.on('animationcomplete', () => gesture(finished ? 'uma.applauso' : 'uma.fermo'));

        gBoom = scene.add.graphics().setDepth(90);
        load = img('cantiere.bancale', 0, 0, 91);
        block = img('cantiere.bozzello', 0, 0, 92);

        // particelle: texture minuscole generate qui. Il Canvas2D ignora la tinta: un colore per texture.
        const tg = scene.make.graphics({}, false);
        tg.fillStyle(0xe9dcc4, 1).fillCircle(8, 8, 8); tg.generateTexture('uma.puff', 16, 16); tg.clear();
        tg.fillStyle(0xffd34d, 1).fillCircle(4, 4, 4); tg.generateTexture('uma.spark', 8, 8); tg.clear();
        CONFETTI.forEach((col, i) => { tg.fillStyle(col, 1).fillRect(0, 0, 8, 5); tg.generateTexture(`uma.conf${i}`, 8, 5); tg.clear(); });
        tg.destroy();
        puff = scene.add.particles(0, 0, 'uma.puff', {
            emitting: false, lifespan: 700, speed: { min: 14, max: 50 }, angle: { min: 190, max: 350 },
            scale: { start: 0.5, end: 1.4 }, alpha: { start: 0.75, end: 0 },
        }).setDepth(94);
        spark = scene.add.particles(0, 0, 'uma.spark', {
            emitting: false, lifespan: 650, speed: { min: 60, max: 140 }, scale: { start: 1, end: 0 }, gravityY: 120,
        }).setDepth(94);
        CONFETTI.forEach((_, i) => confetti.push(scene.add.particles(0, 0, `uma.conf${i}`, {
            emitting: false, lifespan: 2600, speed: { min: 120, max: 320 }, angle: { min: 200, max: 340 },
            gravityY: 260, rotate: { min: 0, max: 360 }, scale: { start: 1.4, end: 0.8 }, alpha: { start: 1, end: 0 },
        }).setDepth(95)));

        layout();
        applyState();
        if (!reduceMotion) digger.play('cantiere.escavatore');
    }

    setupCanvas();
    void Promise.all([loadPhaser(), Promise.all(SHEETS.map(id => loadSheet(id, opts.assetUrl(id))))]).then(([P, sheets]) => {
        if (disposed) return;
        game = new P.Game({
            type: hardwareWebGL() ? P.WEBGL : P.CANVAS, canvas, width: Math.round(W * dpr), height: Math.round(H * dpr),
            transparent: true, banner: false, autoFocus: false, disableContextMenu: false,
            audio: { noAudio: true },
            input: { keyboard: false, mouse: false, touch: false, gamepad: false },
            scale: { mode: P.Scale.NONE, zoom: 1 / dpr },
            render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR', powerPreference: 'low-power' },
            scene: {
                key: 'umarell',
                create(this: PhaserT.Scene): void { if (!disposed) { onCreate(this, sheets); opts.onReady(); } },
                update: (_t: number, delta: number): void => frame(game?.loop.rawDelta ?? delta),
            },
        });
    }).catch((e: unknown) => {
        console.error('Umarell: scena non avviata, resta lo sfondo della pagina', e);
        if (!disposed) opts.onFail();
    });

    return {
        resize: () => setupCanvas(),
        reset: (n: number) => {
            bricks = Math.max(0, Math.min(WALL_TOTAL, n));
            finished = bricks >= WALL_TOTAL;
            day = 0;
            if (sc) applyState();
        },
        hit: (from: number, to: number, perfect: boolean) => {
            to = Math.min(WALL_TOTAL, to);
            bricks = to;
            if (!sc) return;
            sc.tweens.killTweensOf(crane);
            showWall(from);          // un colpo precedente ancora in volo si dà per posato
            if (perfect) gesture('uma.perfetta');
            const b = BAY_LIST[from], p = project(b.x, b.y, floorH(b.floor));
            const finish = (): void => {
                for (let i = from; i < to; i++) placeBay(i, perfect);
                floatText(p.x, p.y - 60, `+${to - from}`, perfect ? '#ffd34d' : '#ffffff');
                // piano finito: arriva la struttura di quello sopra
                for (let f = floorsFor(from); f < floorsFor(to); f++) dropIn(floors[f], 60, 420, 'Bounce.out');
                showBars(to);
                settleWorker(to);
                if (!finished) craneTo(to, false);
            };
            if (reduceMotion) { crane.loaded = false; finish(); return; }
            crane.loaded = true; crane.sway = 0;
            sc.tweens.add({
                targets: crane, ...overBay(from), duration: 140, ease: 'Sine.out',
                onComplete: () => sc?.tweens.add({
                    targets: crane, h: floorH(b.floor) + LOAD_DROP, duration: 200, ease: 'Quad.in',
                    onComplete: () => { crane.loaded = false; finish(); },
                }),
            });
        },
        miss: () => {
            if (!sc) return;
            gesture('uma.sbaglio');
            if (reduceMotion) return;
            crane.sway = 9;
            sc.cameras.main.shake(140, 0.003);
        },
        act: (g: VoiceGesture | null) => {
            if (!sc) return;
            // l'errore si gioca una volta sola e lo ha già avviato miss()
            if (g !== 'sbaglio') gesture(g ? `uma.${g}` : finished ? 'uma.applauso' : 'uma.fermo');
        },
        complete: () => {
            finished = true;
            bricks = WALL_TOTAL;
            if (!sc) return;
            sc.tweens.killTweensOf(crane);
            applyState();
            if (reduceMotion) return;
            crane.a = overBay(WALL_TOTAL - 1).a;
            craneTo(WALL_TOTAL, false);
            dropIn(roof, 120, 700, 'Bounce.out');
            flag.setScale(1, 0);
            sc.tweens.add({ targets: flag, scaleY: 1, duration: 600, delay: 700, ease: 'Back.out' });
            const top = project(FACE, FACE, floorH(FLOORS) + 20);
            sc.time.delayedCall(650, () => confetti.forEach(e => e.explode(26, top.x, top.y)));
        },
        setInsets: (v: Insets) => {
            const first = insetTarget.top + insetTarget.right + insetTarget.bottom + insetTarget.left === 0;
            insetTarget = v;
            if (first || !sc) { Object.assign(inset, v); layout(); }
        },
        zoomBy: (factor: number) => { userZoom = Math.max(1, Math.min(USER_ZOOM_MAX, userZoom * factor)); layout(); },
        setReduceMotion: (v: boolean) => {
            if (v === reduceMotion) return;
            reduceMotion = v;
            if (!sc) return;
            if (v) { digger.stop(); worker.stop(); uma.stop(); } else digger.play('cantiere.escavatore');
            applyState();
        },
        dispose: () => {
            disposed = true;
            sc = null;
            game?.destroy(false);
            game = null;
        },
    };
}
