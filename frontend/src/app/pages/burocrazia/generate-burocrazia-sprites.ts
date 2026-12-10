/**
 * Genera gli sprite isometrici del gioco "Burocrazia" come file SVG statici.
 *
 * Perché un generatore e non disegno a runtime: gli sprite sono FISSI (auto, palazzi,
 * alberi, casa). Disegnarli una volta come asset e poi solo "blittarli" su canvas è più
 * veloce e più curato che ridisegnarli a poligoni ad ogni frame. La proiezione qui DEVE
 * combaciare con quella del motore (ZOOM 0.9, altezze in px-schermo) così gli sprite si
 * appoggiano perfettamente su strade e tessere disegnate ancora in modo procedurale.
 *
 * Output:
 *   • src/assets/files/burocrazia/*.svg        (gli sprite, tracciati da git)
 *   • src/assets/mapping.json                  (fonde le voci "buro.*", preserva il resto)
 *   • src/app/pages/burocrazia/burocrazia.sprites.ts  (manifest: id → dimensioni/anchor/footprint)
 *
 * Eseguire con:  npm run generate:sprites      (NON gira nei pre-hook: gli asset sono committati)
 */

import { writeFileSync, mkdirSync, readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '../../../../');                             // -> frontend/
const ASSETS_DIR = join(ROOT, 'src', 'assets', 'files', 'burocrazia');
const MAPPING_PATH = join(ROOT, 'src', 'assets', 'mapping.json');
const MANIFEST_PATH = join(ROOT, 'src', 'app', 'pages', 'burocrazia', 'burocrazia.sprites.ts');

const Z = 0.9;   // === ZOOM del motore: footprint in px-schermo = (wx-wy)*Z ===
const BODY = '__BODY__';   // segnaposto del colore carrozzeria: il motore lo sostituisce a runtime col colore scelto

// ── colore: scurisci/schiarisci moltiplicando l'rgb ──────────────────────────
function shade(hex: string, f: number): string {
    const n = parseInt(hex.slice(1), 16);
    const c = (i: number): string => Math.max(0, Math.min(255, Math.round(((n >> i) & 255) * f))).toString(16).padStart(2, '0');
    return '#' + c(16) + c(8) + c(0);
}

// ── tela di uno sprite: accumula poligoni/ellissi e traccia il bounding box ───
// Origine locale (0,0) = centro a terra dello sprite (il punto iso(x,y,0) nel motore).
class Canvas {
    private parts: string[] = [];
    minX = Infinity; minY = Infinity; maxX = -Infinity; maxY = -Infinity;

    private bx(x: number, y: number): void {
        if (x < this.minX) this.minX = x; if (x > this.maxX) this.maxX = x;
        if (y < this.minY) this.minY = y; if (y > this.maxY) this.maxY = y;
    }
    // proiezione locale: wx,wy in world-px ; h in px-schermo (sottratta diretta)
    private sx(wx: number, wy: number): number { return +((wx - wy) * Z).toFixed(2); }
    private sy(wx: number, wy: number, h = 0): number { return +(((wx + wy) * Z * 0.5) - h).toFixed(2); }

    private pt(wx: number, wy: number, h: number): string {
        const x = this.sx(wx, wy), y = this.sy(wx, wy, h); this.bx(x, y); return `${x},${y}`;
    }
    poly(pts: [number, number, number][], fill: string, opacity?: number): void {
        const p = pts.map(a => this.pt(a[0], a[1], a[2])).join(' ');
        this.parts.push(`<polygon points="${p}" fill="${fill}"${opacity != null ? ` opacity="${opacity}"` : ''}/>`);
    }
    /** Ellisse centrata su un punto-mondo proiettato (ruote, ombre, fari). */
    ellipse(wx: number, wy: number, h: number, rx: number, ry: number, fill: string, opacity?: number): void {
        const x = this.sx(wx, wy), y = this.sy(wx, wy, h);
        this.ellipseXY(x, y, rx, ry, fill, opacity);
    }
    /** Ellisse in coordinate-schermo dirette (chiome alberi). */
    ellipseXY(x: number, y: number, rx: number, ry: number, fill: string, opacity?: number): void {
        this.bx(x - rx, y - ry); this.bx(x + rx, y + ry);
        this.parts.push(`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${opacity != null ? ` opacity="${opacity}"` : ''}/>`);
    }
    /** Box isometrico: footprint ±(sx,sy) world-px, da z0 a z1 px-schermo.
     *  overlay=true → facce a colore-BASE + velo nero semitrasparente per l'ombra (così un singolo
     *  colore ricolora tutto il volume a runtime); false → ombreggiatura "cotta" via shade() (palazzi/casa). */
    box(cx: number, cy: number, sx: number, sy: number, z0: number, z1: number, col: string, overlay = false): void {
        const x0 = cx - sx, x1 = cx + sx, y0 = cy - sy, y1 = cy + sy;
        const yF: [number, number, number][] = [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]];   // +y
        const xF: [number, number, number][] = [[x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0]];   // +x
        const top: [number, number, number][] = [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
        if (overlay) {
            this.poly(yF, col); this.poly(yF, 'rgba(0,0,0,0.38)');   // 0.38 ≈ shade 0.62
            this.poly(xF, col); this.poly(xF, 'rgba(0,0,0,0.20)');   // 0.20 ≈ shade 0.80
            this.poly(top, col);
        } else {
            this.poly(yF, shade(col, 0.62)); this.poly(xF, shade(col, 0.80)); this.poly(top, col);
        }
    }
    /** Quad verticale su una faccia (finestre/parabrezza/porte). side: +1 faccia +, -1 faccia -. */
    facePane(cx: number, cy: number, sx: number, sy: number, face: 'x' | 'y', side: number, u0: number, u1: number, z0: number, z1: number, fill: string, opacity?: number): void {
        if (face === 'y') {
            const yy = cy + side * sy;
            this.poly([[cx + u0, yy, z1], [cx + u1, yy, z1], [cx + u1, yy, z0], [cx + u0, yy, z0]], fill, opacity);
        } else {
            const xx = cx + side * sx;
            this.poly([[xx, cy + u0, z1], [xx, cy + u1, z1], [xx, cy + u1, z0], [xx, cy + u0, z0]], fill, opacity);
        }
    }
    diamond(cx: number, cy: number, r: number, h: number, fill: string): void {
        this.poly([[cx, cy - r, h], [cx + r, cy, h], [cx, cy + r, h], [cx - r, cy, h]], fill);
    }
    body(): string { return this.parts.join(''); }
}

interface Meta { w: number; h: number; ax: number; ay: number; foot: number; }
interface Built { id: string; file: string; svg: string; meta: Meta; }

function finish(id: string, file: string, c: Canvas, foot: number): Built {
    const pad = 1;
    const minX = Math.floor(c.minX - pad), minY = Math.floor(c.minY - pad);
    const w = Math.ceil(c.maxX + pad) - minX, h = Math.ceil(c.maxY + pad) - minY;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${minX} ${minY} ${w} ${h}">${c.body()}</svg>\n`;
    return { id, file, svg, meta: { w, h, ax: -minX, ay: -minY, foot } };
}

// ── PALAZZI ──────────────────────────────────────────────────────────────────
// Ogni tipo è una ricetta (BldSpec): corpo, piani, colonne di finestre, piano terra (negozio con tenda o
// portone), tetto. Si vedono due facce: +y (in basso a sinistra a schermo) e +x (in basso a destra).
interface WinPal { on: string; off: string; frame: string; }
type Roof = 'cisterna' | 'clima' | 'giardino' | 'antenna' | 'falde';
interface BldSpec {
    suf: string; s: number; z: number; floors: number; cols: 2 | 3; seed: number;
    dark: string; light: string; roof: Roof;
    shop?: string;      // colore della tenda: piano terra a negozio
    glass?: boolean;    // facciata a vetri continui (torre uffici)
}
const bit = (seed: number, i: number): boolean => ((seed >> (i % 24)) & 1) === 1;

/** Una faccia: marcapiani, finestre (con davanzale chiaro) o vetrata continua, piano terra. */
function facade(c: Canvas, b: BldSpec, col: string, face: 'x' | 'y', win: WinPal, faceIdx: number): void {
    const s = b.s, base = b.shop ? 16 : 13, fh = (b.z - base - 4) / b.floors;
    c.facePane(0, 0, s, s, face, 1, -s, s, 0, base - 1, shade(col, 0.55), 0.45);   // zoccolo: il piano terra si stacca dai piani
    // marcapiani: una riga più scura fra un piano e l'altro
    for (let f = 1; f < b.floors; f++) { const zz = base + f * fh; c.facePane(0, 0, s, s, face, 1, -s, s, zz - 0.8, zz + 0.8, shade(col, 0.72), 0.55); }
    if (b.glass) {
        // vetrata: fasce verticali di vetro, qualche ufficio acceso
        const n = 4, w = (2 * s) / n;
        for (let k = 0; k < n; k++) for (let f = 0; f < b.floors; f++) {
            const u0 = -s + k * w + 1.2, z0 = base + f * fh + 1, on = bit(b.seed, f * 5 + k + faceIdx * 3);
            c.facePane(0, 0, s, s, face, 1, u0, u0 + w - 2.4, z0, z0 + fh - 2, on ? win.on : win.off);
        }
    } else {
        const w = (2 * s) / (b.cols * 2 + 1);   // finestra e spazio della stessa larghezza
        for (let f = 0; f < b.floors; f++) for (let k = 0; k < b.cols; k++) {
            const u0 = -s + w * (1 + 2 * k), z0 = base + f * fh + fh * 0.22, z1 = z0 + fh * 0.56;
            c.facePane(0, 0, s, s, face, 1, u0 - 0.8, u0 + w + 0.8, z0 - 1.6, z0 - 0.4, win.frame);   // davanzale
            c.facePane(0, 0, s, s, face, 1, u0, u0 + w, z0, z1, bit(b.seed, f * 6 + k + faceIdx * 3) ? win.on : win.off);
        }
    }
    if (b.shop) {
        // vetrina scura con luce calda dentro, poi la tenda a strisce che sporge sopra
        c.facePane(0, 0, s, s, face, 1, -s + 3, s - 3, 2, 11, 'rgba(20,28,40,0.85)');
        c.facePane(0, 0, s, s, face, 1, -s + 5, s - 5, 3, 10, win.on, 0.55);
        const out = 5, z1 = 15, z0 = 11;
        for (let k = 0; k < 6; k++) {
            const u0 = -s + (2 * s / 6) * k, u1 = u0 + 2 * s / 6, fill = k % 2 ? shade(b.shop, 1.25) : b.shop;
            if (face === 'y') c.poly([[u0, s, z1], [u1, s, z1], [u1, s + out, z0], [u0, s + out, z0]], fill);
            else c.poly([[s, u0, z1], [s, u1, z1], [s + out, u1, z0], [s + out, u0, z0]], fill);
        }
    } else if (face === 'y') {
        c.facePane(0, 0, s, s, face, 1, -s * 0.2, s * 0.2, 0, base - 2, shade(col, 0.35));                    // portone
        c.facePane(0, 0, s, s, face, 1, -s * 0.2 - 1, s * 0.2 + 1, base - 2, base - 0.5, win.frame);              // pensilina
    }
}

function roof(c: Canvas, b: BldSpec, col: string): void {
    const s = b.s, z = b.z, i = 3;
    if (b.roof === 'falde') {
        const rh = s * 0.55;   // tetto a falde con colmo lungo x
        c.poly([[-s - 1, -s - 1, z], [s + 1, -s - 1, z], [s + 1, 0, z + rh], [-s - 1, 0, z + rh]], shade('#9B3A2A', 0.8));
        c.poly([[-s - 1, 0, z + rh], [s + 1, 0, z + rh], [s + 1, s + 1, z], [-s - 1, s + 1, z]], '#9B3A2A');
        c.poly([[s + 1, -s - 1, z], [s + 1, s + 1, z], [s + 1, 0, z + rh]], shade(col, 0.8));   // timpano
        c.box(-s * 0.45, -s * 0.3, 2.5, 2.5, z + rh * 0.4, z + rh + 6, shade(col, 0.6));         // comignolo
        return;
    }
    // tetto piano: parapetto (bordo chiaro) e superficie interna più scura
    c.poly([[-s + i, -s + i, z], [s - i, -s + i, z], [s - i, s - i, z], [-s + i, s - i, z]], shade(col, 0.68));
    if (b.roof === 'cisterna') {
        c.box(-s * 0.35, -s * 0.35, 5, 5, z, z + 4, '#5b6470');
        c.ellipse(-s * 0.35, -s * 0.35, z + 14, 6.5, 3.4, '#8a6a4a');
        c.box(-s * 0.35, -s * 0.35, 4.2, 4.2, z + 4, z + 13, '#a07a55');
        c.box(s * 0.35, s * 0.2, 4, 3, z, z + 5, '#7d8794');
    } else if (b.roof === 'clima') {
        for (const [x, y] of [[-0.45, -0.3], [0.1, -0.45], [0.4, 0.25]]) c.box(s * x, s * y, 4, 4, z, z + 5, '#9aa3ad');
    } else if (b.roof === 'giardino') {
        c.poly([[-s + 5, -s + 5, z + 1], [s - 5, -s + 5, z + 1], [s - 5, s - 5, z + 1], [-s + 5, s - 5, z + 1]], '#2f6b3c');
        c.ellipse(-s * 0.3, -s * 0.25, z + 4, 6, 3.4, '#3f8a4e'); c.ellipse(s * 0.3, s * 0.15, z + 4, 5, 2.8, '#4f9e5c');
        c.ellipse(0, -s * 0.05, z + 6, 4, 2.4, '#5fb46b');
    } else {   // antenna con luce rossa in cima
        c.box(s * 0.3, s * 0.1, 6, 6, z, z + 7, shade(col, 0.8));
        c.box(-s * 0.2, -s * 0.2, 0.9, 0.9, z, z + 34, '#c9d1db');
        c.ellipse(-s * 0.2, -s * 0.2, z + 35, 2.2, 2.2, '#ff5a4a');
    }
}

function building(id: string, file: string, b: BldSpec, col: string, win: WinPal): Built {
    const c = new Canvas();
    c.ellipse(0, 0, 0, b.s * Z * 1.25, b.s * Z * 0.66, 'rgba(0,0,0,0.30)');   // ombra
    c.box(0, 0, b.s, b.s, 0, b.z, col);
    facade(c, b, col, 'y', win, 0);
    facade(c, b, col, 'x', win, 1);
    roof(c, b, col);
    return finish(id, file, c, b.s);
}

// ── AUTO (axis 'x'|'y', front +1/-1 = lato muso) ─────────────────────────────
// Una sola forma per CARROZZERIA, disegnata col token BODY (tintabile a runtime). I parametri sotto
// (CarShape) cambiano proporzioni/altezze → berlina, utilitaria, coupé, monovolume, camion.
interface CarShape {
    len: number;                         // semilunghezza lungo l'asse di marcia (world)
    wid: number;                         // semilarghezza (world)
    cz: [number, number];                // z telaio (px-schermo)
    cab: { foot: number; z: [number, number]; off: number };    // cabina: frazione del corpo, z, offset (+ verso muso)
    cargo?: { foot: number; z: [number, number]; off: number }; // cassone (camion): box dietro, sopra il pianale
}
function car(id: string, file: string, axis: 'x' | 'y', front: number, shape: CarShape): Built {
    const c = new Canvas();
    const sx = axis === 'x' ? shape.len : shape.wid;
    const sy = axis === 'x' ? shape.wid : shape.len;
    c.ellipse(0, 0, 0, sx * Z + 6, sy * Z + 3, 'rgba(0,0,0,0.30)');           // ombra
    c.ellipse(-sx * 0.6, -sy * 0.6, 1, 4, 2.3, '#15181d');                    // ruote (angoli opposti, coord-schermo)
    c.ellipse(sx * 0.6, sy * 0.6, 1, 4, 2.3, '#15181d');
    c.box(0, 0, sx, sy, shape.cz[0], shape.cz[1], BODY, true);                // telaio/pianale (tintabile)
    if (shape.cargo) {                                                        // cassone (camion)
        const gx = axis === 'x' ? front * shape.cargo.off : 0, gy = axis === 'y' ? front * shape.cargo.off : 0;
        c.box(gx, gy, sx * shape.cargo.foot, sy * shape.cargo.foot, shape.cargo.z[0], shape.cargo.z[1], BODY, true);
    }
    const cbx = axis === 'x' ? front * shape.cab.off : 0, cby = axis === 'y' ? front * shape.cab.off : 0;
    const cabX = sx * shape.cab.foot, cabY = sy * shape.cab.foot;
    c.box(cbx, cby, cabX, cabY, shape.cab.z[0], shape.cab.z[1], BODY, true);  // cabina (tintabile)
    // FINESTRINO sulla faccia VISIBILE (+x/+y): parabrezza a est/sud (muso verso camera), lunotto a ovest/nord.
    const gz0 = shape.cab.z[0] + 1, gz1 = shape.cab.z[1] - 1;
    if (axis === 'x') c.facePane(cbx, cby, cabX, cabY, 'x', 1, -cabY * 0.8, cabY * 0.8, gz0, gz1, '#bfe8f5', 0.85);
    else c.facePane(cbx, cby, cabX, cabY, 'y', 1, -cabX * 0.8, cabX * 0.8, gz0, gz1, '#bfe8f5', 0.85);
    // luce all'estremità VISIBILE: faro chiaro se il muso guarda la camera, fanale ROSSO se si allontana
    const frontVisible = front > 0;
    const lx = axis === 'x' ? sx : 0, ly = axis === 'y' ? sy : 0;
    c.ellipse(lx, ly, 7, 5.2, 3.0, frontVisible ? '#fff3c4' : '#d23a3a');   // luce ingrandita: il verso si legge a colpo d'occhio
    return finish(id, file, c, sx);
}

// ── ALBERO ───────────────────────────────────────────────────────────────────
function tree(id: string, file: string, scale: number, seed: number): Built {
    const c = new Canvas();
    const r = 16 * scale, th = 16 * scale;
    c.ellipse(0, 0, 0, r * 0.85, r * 0.45, 'rgba(0,0,0,0.28)');               // ombra
    c.box(0, 0, 2.4, 2.4, 0, th, '#5a4030');                                  // tronco
    const topY = -th, dx = ((seed >> 1) & 3) - 1.5;                           // chioma sopra il tronco
    const blobs: [number, number, number, number, string][] = [
        [0, -8 * scale, r, r * 0.86, '#1f5a33'],
        [-6 * scale, -16 * scale, r * 0.66, r * 0.62, '#2c763f'],
        [7 * scale, -13 * scale, r * 0.55, r * 0.52, '#34924c'],
        [-2 * scale, -22 * scale, r * 0.36, r * 0.34, '#46ad5e'],
    ];
    for (const [bx, by, brx, bry, fill] of blobs) c.ellipseXY(bx + dx, topY + by, brx, bry, fill);
    return finish(id, file, c, r * 0.4);
}

// ── CASA ──────────────────────────────────────────────────────────────────────
function home(id: string, file: string): Built {
    const c = new Canvas();
    const s = 20, hh = 22, rh = 16;
    c.ellipse(0, 0, 0, s * Z * 1.2, s * Z * 0.62, 'rgba(0,0,0,0.28)');        // ombra
    c.box(0, 0, s, s, 0, hh, '#C2703B');
    // tetto a falde (apice)
    c.poly([[0, 0, hh + rh], [-s, -s, hh], [s, -s, hh]], '#7E2F22');
    c.poly([[0, 0, hh + rh], [s, -s, hh], [s, s, hh]], '#9B3A2A');
    c.poly([[0, 0, hh + rh], [s, s, hh], [-s, s, hh]], '#7E2F22');
    c.poly([[0, 0, hh + rh], [-s, s, hh], [-s, -s, hh]], '#5F231A');
    c.facePane(0, 0, s, s, 'y', 1, -s * 0.3, s * 0.3, 0, hh * 0.6, '#3a1a12');   // porta
    c.facePane(0, 0, s, s, 'y', 1, s * 0.4, s * 0.7, hh * 0.45, hh * 0.8, 'rgba(255,221,160,0.9)'); // finestra
    c.box(s * 0.5, -s * 0.4, 3, 3, hh + 4, hh + 12, '#8a4a2a');               // comignolo
    return finish(id, file, c, s);
}

// ── GIOCATORE (impiegato con cartellina) ───────────────────────────────────────
// 3 pose: 'a'/'b' = camminata (alternate sul passo dal motore), 'ride' = seduto sull'auto.
// NIENTE ombra cotta: l'avatar si solleva quando cavalca/salta, quindi il motore disegna l'ombra a terra.
function player(id: string, file: string, pose: 'a' | 'b' | 'ride'): Built {
    const c = new Canvas();
    const skin = '#e6b58c', shirt = '#1f9e8c', trouser = '#2c3e52', folder = '#caa23f', paper = '#fdfdf5';
    const ride = pose === 'ride';
    if (ride) {
        c.box(1.8, 1.8, 2.4, 2.4, 0, 6, trouser);                 // gambe piegate (seduto)
        c.box(0, 0, 4.4, 4.4, 5, 15, shirt);                      // busto
        c.box(0, 0, 3.2, 3.2, 15, 22, skin);                      // testa
    } else {
        const fwd = pose === 'a' ? 1 : -1;                        // quale gamba è avanti (frame di passo)
        c.box(fwd * 1.7, fwd * 1.7, 1.9, 1.9, 0, 9, trouser);     // gamba avanti
        c.box(-fwd * 1.7, -fwd * 1.7, 1.9, 1.9, 0, 9, shade(trouser, 0.82)); // gamba dietro
        c.box(0, 0, 4.2, 4.2, 9, 19, shirt);                      // busto
        c.box(0, 0, 3.2, 3.2, 19, 26, skin);                      // testa
    }
    const fz0 = ride ? 8 : 11, fz1 = fz0 + 6;                     // cartellina di documenti tenuta davanti (lato camera)
    c.box(3.4, 3.4, 2.5, 1.3, fz0, fz1, folder);
    c.box(3.4, 3.4, 2.1, 1.0, fz1, fz1 + 0.8, paper);            // foglio sopra la cartella
    return finish(id, file, c, 5);
}

// ── definizione del set ────────────────────────────────────────────────────────
// id-suffix, sx, sy, z(px), piani, seed-finestre, colore-SCURO, colore-CHIARO
const BUILDINGS: BldSpec[] = [
    { suf: 'a', s: 32, z: 124, floors: 7, cols: 3, seed: 0x5a3c97, dark: '#2c4566', light: '#9db4d2', roof: 'antenna', glass: true },
    { suf: 'b', s: 34, z: 74, floors: 4, cols: 3, seed: 0x2d1b6e, dark: '#3d5184', light: '#aab6d8', roof: 'cisterna' },
    { suf: 'c', s: 34, z: 54, floors: 2, cols: 2, seed: 0x0b6a3d, dark: '#7a6450', light: '#d6c6ac', roof: 'clima', shop: '#c8463d' },
    { suf: 'd', s: 30, z: 30, floors: 1, cols: 2, seed: 0x1c0f25, dark: '#8a5a44', light: '#e2bda4', roof: 'falde' },
    { suf: 'e', s: 34, z: 90, floors: 5, cols: 3, seed: 0x6e2b5d, dark: '#6b4038', light: '#d9aa98', roof: 'giardino' },
    { suf: 'f', s: 33, z: 42, floors: 1, cols: 2, seed: 0x3a5c12, dark: '#37514e', light: '#aec7c0', roof: 'clima', shop: '#2f8f5b' },
    { suf: 'g', s: 34, z: 100, floors: 6, cols: 3, seed: 0x4d3a2b, dark: '#46577d', light: '#b3bedb', roof: 'cisterna' },
    { suf: 'h', s: 34, z: 72, floors: 3, cols: 3, seed: 0x2b7c49, dark: '#3a4a66', light: '#b8c2d6', roof: 'giardino', shop: '#d9a52b' },
];
// finestre: di notte (tema scuro) calde su buio; di giorno (tema chiaro) soft su grigio
const WIN_DARK: WinPal = { on: 'rgba(255,221,160,0.92)', off: 'rgba(10,16,26,0.55)', frame: 'rgba(255,255,255,0.18)' };
const WIN_LIGHT: WinPal = { on: 'rgba(250,228,160,0.85)', off: 'rgba(90,110,140,0.45)', frame: 'rgba(255,255,255,0.6)' };
/** Suffisso della variante palazzo per tema chiaro (stesso geometria/anchor, solo colori). */
const LIGHT_SUFFIX = '.lt';
// Carrozzerie: una forma ciascuna, colore applicato a runtime. off in world-px lungo l'asse di marcia (+ = verso il muso).
const CAR_TYPE_ORDER = ['sedan', 'citycar', 'coupe', 'minivan', 'truck'];
const CAR_SHAPES: Record<string, CarShape> = {
    sedan:   { len: 23, wid: 12,   cz: [3, 12], cab: { foot: 0.62, z: [12, 20], off: -3 } },
    citycar: { len: 18, wid: 12,   cz: [3, 11], cab: { foot: 0.76, z: [11, 20], off: -1 } },
    coupe:   { len: 24, wid: 12,   cz: [3, 10], cab: { foot: 0.50, z: [10, 17], off: -5 } },
    minivan: { len: 23, wid: 12.5, cz: [3, 12], cab: { foot: 0.84, z: [12, 24], off:  0 } },
    truck:   { len: 27, wid: 12.5, cz: [3, 8],  cab: { foot: 0.30, z: [8, 25],  off: 17 }, cargo: { foot: 0.60, z: [8, 21], off: -8 } },
};
const CAR_DIRS: [string, 'x' | 'y', number][] = [['e', 'x', 1], ['w', 'x', -1], ['n', 'y', -1], ['s', 'y', 1]];
const TREES: [string, number, number][] = [['a', 1.0, 0b011], ['b', 0.8, 0b101], ['c', 1.2, 0b110]];

function main(): void {
    mkdirSync(ASSETS_DIR, { recursive: true });
    const built: Built[] = [];

    for (const b of BUILDINGS) {
        built.push(building(`buro.bld.${b.suf}`, `burocrazia/bld-${b.suf}.svg`, b, b.dark, WIN_DARK));
        built.push(building(`buro.bld.${b.suf}${LIGHT_SUFFIX}`, `burocrazia/bld-${b.suf}-lt.svg`, b, b.light, WIN_LIGHT));
    }
    for (const type of CAR_TYPE_ORDER) for (const [d, axis, front] of CAR_DIRS) built.push(car(`buro.car.${type}.${d}`, `burocrazia/car-${type}-${d}.svg`, axis, front, CAR_SHAPES[type]));
    for (const [suf, sc, sd] of TREES) built.push(tree(`buro.tree.${suf}`, `burocrazia/tree-${suf}.svg`, sc, sd));
    built.push(home('buro.home', 'burocrazia/home.svg'));
    (['a', 'b', 'ride'] as const).forEach(p => built.push(player(`buro.player.${p}`, `burocrazia/player-${p}.svg`, p)));

    // scrivi gli SVG
    for (const b of built) writeFileSync(join(ROOT, 'src', 'assets', 'files', b.file), b.svg);

    // fondi mapping.json (preserva tutte le altre voci)
    const mapping = JSON.parse(readFileSync(MAPPING_PATH, 'utf-8')) as Record<string, string>;
    for (const k of Object.keys(mapping)) if (k.startsWith('buro.car.')) delete mapping[k];   // schema auto cambiato (tipo×dir, non più colore×dir): via le voci vecchie
    for (const b of built) mapping[b.id] = b.file;
    writeFileSync(MAPPING_PATH, JSON.stringify(mapping, null, 2) + '\n');

    // scrivi il manifest TS
    const meta: Record<string, Meta> = {};
    for (const b of built) meta[b.id] = b.meta;
    const manifest = `// GENERATO da pages/burocrazia/generate-burocrazia-sprites.ts — non modificare a mano.
// Metadati degli sprite isometrici: dimensioni px, anchor (offset del centro-a-terra
// dall'angolo alto-sx dell'immagine) e footprint world-px (collisione/ombra).

export interface BuroSpriteMeta { w: number; h: number; ax: number; ay: number; foot: number; }

export const BURO_SPRITE_META: Record<string, BuroSpriteMeta> = ${JSON.stringify(meta, null, 4)};

export const BURO_BUILDINGS: readonly string[] = [${BUILDINGS.map(b => `'buro.bld.${b.suf}'`).join(', ')}];
/** Su tema chiaro, aggiungere questo suffisso all'id del palazzo per la variante chiara. */
export const BURO_BUILDING_LIGHT = '${LIGHT_SUFFIX}';
export const BURO_TREES: readonly string[] = [${TREES.map(t => `'buro.tree.${t[0]}'`).join(', ')}];
export const BURO_HOME = 'buro.home';
/** Giocatore (impiegato): 2 frame di camminata (alternati sul passo) + posa seduta quando cavalca. */
export const BURO_PLAYER = { walkA: 'buro.player.a', walkB: 'buro.player.b', ride: 'buro.player.ride' };

/** Carrozzerie: id sprite = 'buro.car.<tipo>.<dir>'. Il colore è applicato a RUNTIME (token __BODY__ nel
 *  markup SVG), così bastano <tipi>×4 sprite e ogni colore in più è gratis (nessun file aggiuntivo). */
export const BURO_CAR_TYPES: readonly string[] = [${CAR_TYPE_ORDER.map(t => `'${t}'`).join(', ')}];
export const BURO_CAR_DIR: Record<string, number> = { e: 0, w: 1, n: 2, s: 3 };
`;
    writeFileSync(MANIFEST_PATH, manifest);

    console.log(`[buro-sprites] ${built.length} sprite generati in ${ASSETS_DIR}`);
    console.log(`[buro-sprites] mapping.json aggiornato (${built.length} voci buro.*)`);
    console.log(`[buro-sprites] manifest: ${MANIFEST_PATH}`);
}

main();
