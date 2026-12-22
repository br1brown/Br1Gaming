// Burocrazia in prima persona: disegna la città vista da dentro. WebGL2 senza librerie, perché serve poco: modelli
// a tinte piatte ripetuti in tanti punti, un suolo tutto in piano, il cielo. Le regole restano nel motore
// (burocrazia.engine.ts), che a ogni fotogramma dice dove sono gli occhi e le auto.
//
// Assi: x e y sono quelli del mondo di gioco, z la quota. Vista dall'alto x va a destra e y verso il basso, quindi
// l'angolo cresce girando a destra.

import { COLORS, MODELS, VERTEX_BYTES, VERTEX_SCALE } from './burocrazia.modelli';

export interface Point { readonly x: number; readonly y: number; }
/** Un modello posato: `yaw` in radianti, `tint` colora le parti del modello che lo prevedono, `glow` (0-1) lo accende di verde,
 *  `band` mette sulla fiancata verso cui un'auto sta per girare una banda gialla bordata di nero, che non si confonde con la
 *  riga a terra: 1 destra, -1 sinistra; 0.5 e -0.5 = la stessa banda spenta, ambra scuro. */
export interface Placed { model: string; x: number; y: number; scale: number; yaw?: number; tint?: string; glow?: number; band?: number; }
export interface Eye { x: number; y: number; z: number; yaw: number; pitch: number; /** Campo visivo allargato, 1 = normale. */ wide?: number; }
export interface Seen { x: number; y: number; /** Quanto è lontano in avanti; negativo = alle spalle. */ depth: number; }

export interface StreetView {
    /** Città nuova: suolo (disegnato con `paint`, dal basso verso l'alto) e oggetti fermi. */
    setCity(paint: (g: Ground) => void, still: readonly Placed[], lamps: readonly Point[]): void;
    resize(width: number, height: number, ratio: number): void;
    /** `evening` 0-1: dal giorno alla sera; `flat` disegna i segni a terra del fotogramma, `beam` è la colonna di luce sulla meta. */
    draw(eye: Eye, evening: number, moving: readonly Placed[], flat: (g: Ground) => void, beam: Point | null): void;
    /** Quanto si vede di lato, in radianti dal centro dello schermo al bordo. */
    halfAngle(): number;
    /** Dove cade sullo schermo (px CSS) un punto del mondo nell'ultimo fotogramma. */
    project(x: number, y: number, z: number): Seen;
    dispose(): void;
}

/** Forme piatte a terra: si coprono nell'ordine in cui arrivano. */
export interface Ground {
    poly(points: readonly Point[], css: string, alpha?: number): void;
    disc(x: number, y: number, r: number, css: string, alpha?: number): void;
    ring(x: number, y: number, r: number, width: number, css: string, alpha?: number): void;
    band(a: Point, b: Point, width: number, css: string, alpha?: number): void;
    dash(a: Point, b: Point, width: number, on: number, off: number, phase: number, css: string, alpha?: number): void;
}

type Rgb = readonly [number, number, number];
const hex = (css: string): Rgb => { const n = parseInt(css.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (c: Rgb): Rgb => [c[0] / 255, c[1] / 255, c[2] / 255];

/** L'aria della giornata: mezzogiorno, tramonto, sera. */
interface Air { zenith: Rgb; horizon: Rgb; sun: Rgb; shade: Rgb; }
const AIR: readonly { p: number; air: Air }[] = [
    { p: 0, air: { zenith: hex('#4f9fe0'), horizon: hex('#cfe6f2'), sun: hex('#8f8672'), shade: hex('#8a93a6') } },
    { p: 0.6, air: { zenith: hex('#6f7fc0'), horizon: hex('#ffc487'), sun: hex('#a87443'), shade: hex('#7d7486') } },
    { p: 1, air: { zenith: hex('#1d2048'), horizon: hex('#8a5a86'), sun: hex('#3c2f4c'), shade: hex('#4b4a70') } },
];
const LAMPS_ON = 0.65;
const FAR = 1500, NEAR = 1.2;
const SUN: Rgb = [-0.52, -0.36, 0.78];

const BAND_FROM = 8;   // da qui in fuori (unità del modello) è fiancata: la banda si vede di lato, da dietro e, sul bordo del tetto, da chi ci sta sopra
const FOG = `
uniform vec3 eye, horizon;
vec3 fog(vec3 c, vec3 p) { float d = distance(p, eye); return mix(c, horizon, smoothstep(350.0, ${FAR.toFixed(1)}, d)); }`;

const SOLID_VS = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in uvec2 look;        // colore, tipo
layout(location=2) in vec4 place;        // x, y, scala, angolo
layout(location=3) in vec4 tint;         // colore delle parti tinte, bagliore (+2 o +4 = banda a destra o a sinistra, +4 se è spenta)
uniform mat4 camera;
uniform vec3 palette[64];
out vec3 world; flat out vec3 color; flat out uint kind; flat out float glow; out float height, band; flat out float lit;
void main() {
    float c = cos(place.w), s = sin(place.w);
    vec3 p = pos * (place.z / ${VERTEX_SCALE.toFixed(1)});
    world = vec3(place.x + p.x * c - p.y * s, place.y + p.x * s + p.y * c, p.z);
    color = look.y == 1u ? tint.rgb : palette[look.x];
    kind = look.y; glow = mod(tint.a, 2.0); height = p.z;
    float signal = floor(tint.a / 2.0); lit = signal < 2.5 ? 1.0 : 0.0;
    band = signal < 0.5 ? 0.0 : mod(signal, 2.0) > 0.5 ? pos.y / ${VERTEX_SCALE.toFixed(1)} : -pos.y / ${VERTEX_SCALE.toFixed(1)};   // distanza dall'asse, verso il lato che gira
    gl_Position = camera * vec4(world, 1.0);
}`;
const SOLID_FS = `#version 300 es
precision highp float;
in vec3 world; flat in vec3 color; flat in uint kind; flat in float glow; in float height, band; flat in float lit;
uniform vec3 toSun, sun, shade, zenith; uniform float night;
${FOG}
out vec4 o;
void main() {
    vec3 n = normalize(cross(dFdx(world), dFdy(world)));   // facce piatte: la normale viene dalla geometria
    vec3 v = normalize(world - eye);
    if (dot(n, v) > 0.0) n = -n;
    vec3 light = shade * (0.82 + 0.3 * n.z) + sun * max(dot(n, toSun), 0.0);
    vec3 c = color * light * 1.12 * mix(0.8, 1.0, smoothstep(0.0, 9.0, height));
    if (kind == 4u) c = mix(c, mix(horizon, zenith, clamp(reflect(v, n).z, 0.0, 1.0)), 0.32);
    if (kind == 2u) c = max(c, color * 0.95);
    if (kind == 3u) c = mix(c, vec3(1.0, 0.85, 0.5), night);
    c = mix(c, vec3(0.43, 1.0, 0.36), glow);
    if (band > ${BAND_FROM.toFixed(1)} && height > 3.0 && (height < 13.0 || n.z > 0.7)) {
        bool edge = band < ${(BAND_FROM + 1).toFixed(1)} || (n.z <= 0.7 && (height < 4.8 || height > 11.2));
        c = edge ? vec3(0.04, 0.05, 0.07) : lit < 0.5 ? vec3(0.42, 0.29, 0.03) : vec3(1.0, 0.78, 0.1);
    }
    o = vec4(fog(c, world), 1.0);
}`;
const FLAT_VS = `#version 300 es
layout(location=0) in vec3 pos; layout(location=1) in vec4 color;
uniform mat4 camera; out vec3 world; out vec4 tone;
void main() { world = pos; tone = color; gl_Position = camera * vec4(pos, 1.0); }`;
const FLAT_FS = `#version 300 es
precision highp float;
in vec3 world; in vec4 tone; uniform vec3 light; ${FOG}
out vec4 o;
void main() { o = vec4(fog(tone.rgb * light, world), tone.a); }`;
const SKY_VS = `#version 300 es
out vec2 at; void main() { at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(at, 1.0, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float;
in vec2 at; uniform vec3 forward, right, up, horizon, zenith, sun, toSun; uniform float night;
out vec4 o;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y); }
void main() {
    vec3 d = normalize(forward + right * at.x + up * at.y);
    float h = max(d.z, 0.0);
    vec3 c = mix(horizon, zenith, pow(h, 0.55));
    if (d.z > 0.03) {
        vec2 q = d.xy / (d.z + 0.25) * 2.4;
        float cloud = noise(q) * 0.65 + noise(q * 2.7) * 0.35;
        c = mix(c, mix(vec3(1.0), horizon, night * 0.7 + 0.15), smoothstep(0.56, 0.74, cloud) * 0.75 * smoothstep(0.03, 0.2, d.z) * (1.0 - night * 0.7));
        c += vec3(1.0) * step(0.9975, rnd(floor(d.xy / (d.z + 0.6) * 170.0))) * night * 0.7;
    }
    c += sun * smoothstep(0.996, 0.9985, dot(d, toSun)) * (1.0 - night);
    o = vec4(c, 1.0);
}`;

function program(gl: WebGL2RenderingContext, vs: string, fs: string): { id: WebGLProgram; at: (name: string) => WebGLUniformLocation | null } {
    const id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type); if (!s) throw new Error('shader');
        gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(id, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id) ?? 'program');
    const seen = new Map<string, WebGLUniformLocation | null>();
    return { id, at: name => { if (!seen.has(name)) seen.set(name, gl.getUniformLocation(id, name)); return seen.get(name) ?? null; } };
}

/** Triangoli di un poligono qualunque, anche con rientranze (gli isolati hanno pochi lati: basta tagliare un'orecchia per volta). */
function triangles(v: readonly Point[]): Point[] {
    const cross = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const area = v.reduce((s, p, i) => { const q = v[(i + 1) % v.length]; return s + p.x * q.y - q.x * p.y; }, 0), way = Math.sign(area) || 1;
    const left = [...v], out: Point[] = [];
    while (left.length > 3) {
        const n = left.length;
        let ear = left.findIndex((b, i) => {
            const a = left[(i + n - 1) % n], c = left[(i + 1) % n];
            return cross(a, b, c) * way > 0 && !left.some(p => p !== a && p !== b && p !== c && cross(a, b, p) * way >= 0 && cross(b, c, p) * way >= 0 && cross(c, a, p) * way >= 0);
        });
        if (ear < 0) ear = 0;
        out.push(left[(ear + n - 1) % n], left[ear], left[(ear + 1) % n]);
        left.splice(ear, 1);
    }
    return [...out, ...left];
}

/** Raccoglie triangoli colorati a terra: 16 byte a vertice (x, y, z e un colore). */
class FlatMesh implements Ground {
    private data = new ArrayBuffer(16 * 1024);
    private pos = new Float32Array(this.data);
    private rgba = new Uint8Array(this.data);
    count = 0;
    private readonly inks = new Map<string, Rgb>();
    clear(): void { this.count = 0; }
    bytes(): Uint8Array { return this.rgba.subarray(0, this.count * 16); }
    put(x: number, y: number, z: number, c: Rgb, alpha: number): void {
        if ((this.count + 1) * 16 > this.data.byteLength) {
            const more = new ArrayBuffer(this.data.byteLength * 2); new Uint8Array(more).set(this.rgba);
            this.data = more; this.pos = new Float32Array(more); this.rgba = new Uint8Array(more);
        }
        const i = this.count++, f = i * 4, b = i * 16 + 12;
        this.pos[f] = x; this.pos[f + 1] = y; this.pos[f + 2] = z;
        this.rgba[b] = c[0]; this.rgba[b + 1] = c[1]; this.rgba[b + 2] = c[2]; this.rgba[b + 3] = alpha * 255;
    }
    private ink(css: string): Rgb { let c = this.inks.get(css); if (!c) { c = hex(css); this.inks.set(css, c); } return c; }
    poly(points: readonly Point[], css: string, alpha = 1): void { const c = this.ink(css); for (const p of triangles(points)) this.put(p.x, p.y, 0, c, alpha); }
    disc(x: number, y: number, r: number, css: string, alpha = 1): void { this.fan(x, y, r, this.ink(css), alpha, alpha); }
    /** Cerchio che può sfumare verso il bordo. */
    fan(x: number, y: number, r: number, c: Rgb, middle: number, edge: number): void {
        const n = 28;
        for (let i = 0; i < n; i++) {
            const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI;
            this.put(x, y, 0, c, middle); this.put(x + Math.cos(a) * r, y + Math.sin(a) * r, 0, c, edge); this.put(x + Math.cos(b) * r, y + Math.sin(b) * r, 0, c, edge);
        }
    }
    ring(x: number, y: number, r: number, width: number, css: string, alpha = 1): void {
        const n = 32, at = (i: number, d: number): Point => ({ x: x + Math.cos(i / n * 2 * Math.PI) * d, y: y + Math.sin(i / n * 2 * Math.PI) * d }), c = this.ink(css);
        for (let i = 0; i < n; i++) this.quad(at(i, r), at(i + 1, r), at(i + 1, r + width), at(i, r + width), c, alpha);
    }
    private quad(a: Point, b: Point, c: Point, d: Point, ink: Rgb, alpha: number): void { for (const p of [a, b, c, a, c, d]) this.put(p.x, p.y, 0, ink, alpha); }
    band(a: Point, b: Point, width: number, css: string, alpha = 1): void {
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l * width / 2, ny = (b.x - a.x) / l * width / 2;
        this.quad({ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }, this.ink(css), alpha);
    }
    dash(a: Point, b: Point, width: number, on: number, off: number, phase: number, css: string, alpha = 1): void {
        const l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 0.01) return;
        const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l, per = on + off;
        for (let s = -(((phase % per) + per) % per); s < l; s += per) {
            const s0 = Math.max(0, s), s1 = Math.min(l, s + on);
            if (s1 > s0) this.band({ x: a.x + ux * s0, y: a.y + uy * s0 }, { x: a.x + ux * s1, y: a.y + uy * s1 }, width, css, alpha);
        }
    }
}

/** Ingombro dei modelli che fanno ombra: semilati e altezza, in unità del mondo a scala 1. */
const SHADOWS: Readonly<Record<string, readonly [number, number, number]>> = {
    'palazzo.a': [32, 32, 112], 'palazzo.b': [34, 34, 67], 'palazzo.c': [34, 34, 49], 'palazzo.d': [30, 30, 34], 'palazzo.e': [34, 34, 82],
    'palazzo.f': [33, 33, 42], 'palazzo.g': [34, 34, 91], 'palazzo.h': [34, 34, 65], ufficio: [22, 22, 44], casa: [17, 15, 28],
    'albero.0': [6, 6, 24], 'albero.1': [6, 6, 26], 'albero.2': [7, 7, 28], lampione: [1, 1, 34],
};
const CAST = 0.55;   // quanto è lunga l'ombra rispetto all'altezza

/** Contorno convesso: l'ombra di una scatola è quello fra la sua pianta e la stessa pianta spostata. */
function hull(pts: Point[]): Point[] {
    pts.sort((a, b) => a.x - b.x || a.y - b.y);
    const half = (v: Point[]): Point[] => {
        const h: Point[] = [];
        for (const p of v) { while (h.length > 1 && (h[h.length - 1].x - h[h.length - 2].x) * (p.y - h[h.length - 2].y) - (h[h.length - 1].y - h[h.length - 2].y) * (p.x - h[h.length - 2].x) <= 0) h.pop(); h.push(p); }
        h.pop(); return h;
    };
    return [...half(pts), ...half([...pts].reverse())];
}

export async function createStreetView(canvas: HTMLCanvasElement, modelsUrl: string, onLost: () => void): Promise<StreetView> {
    const reply = await fetch(modelsUrl);
    if (!reply.ok) throw new Error(`modelli: ${reply.status}`);
    const file = await reply.arrayBuffer();
    const context = canvas.getContext('webgl2', { antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance' });
    if (!context) throw new Error('WebGL2 non disponibile');
    const gl = context, off = new AbortController();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); onLost(); }, { signal: off.signal });

    const solid = program(gl, SOLID_VS, SOLID_FS), flat = program(gl, FLAT_VS, FLAT_FS), sky = program(gl, SKY_VS, SKY_FS);
    const vertices = gl.createBuffer(), indices = gl.createBuffer(), blank = gl.createVertexArray();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(file, 0, VERTEX_BYTES), gl.STATIC_DRAW);
    gl.useProgram(solid.id); gl.uniform3fv(solid.at('palette'), new Float32Array(COLORS.flatMap(c => unit(hex(c)))));

    // Ogni modello ha il suo elenco di posti: [x, y, scala, angolo, r, g, b, bagliore].
    const PLACE = 8;
    class Batch {
        readonly vao = gl.createVertexArray(); readonly buffer = gl.createBuffer();
        data = new Float32Array(PLACE * 32); n = 0; private room = 0;
        constructor(readonly spec: readonly [number, number, number]) {
            gl.bindVertexArray(this.vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
            gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 8, spec[0] * 8);
            gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_BYTE, 8, spec[0] * 8 + 6);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
            for (const [at, shift] of [[2, 0], [3, 16]]) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 32, shift); gl.vertexAttribDivisor(at, 1); }
        }
        add(p: Placed): void {
            if ((this.n + 1) * PLACE > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
            const c = p.tint ? tone(p.tint) : WHITE; this.data.set([p.x, p.y, p.scale, p.yaw ?? 0, c[0], c[1], c[2], Math.min(p.glow ?? 0, 0.99) + (p.band ? (p.band > 0 ? 2 : 4) + (Math.abs(p.band) < 1 ? 4 : 0) : 0)], this.n++ * PLACE);
        }
        draw(): void {
            if (!this.n) return;
            gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
            if (this.data.length > this.room) { this.room = this.data.length; gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW); }
            else gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * PLACE);
            gl.drawElementsInstanced(gl.TRIANGLES, this.spec[2], gl.UNSIGNED_SHORT, this.spec[1] * 2, this.n);
        }
    }
    const WHITE: Rgb = [1, 1, 1], tones = new Map<string, Rgb>();
    const tone = (css: string): Rgb => { let c = tones.get(css); if (!c) { c = unit(hex(css)); tones.set(css, c); } return c; };
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(file, VERTEX_BYTES), gl.STATIC_DRAW);
    const batches = new Map(Object.entries(MODELS).map(([name, spec]) => [name, new Batch(spec)]));

    /** Un mucchio di triangoli piatti sulla scheda grafica. */
    class FlatLayer {
        readonly mesh = new FlatMesh(); private readonly vao = gl.createVertexArray(); private readonly buffer = gl.createBuffer();
        constructor() {
            gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
            gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
            gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 12);
        }
        send(usage: number): void { gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, this.mesh.bytes(), usage); }
        draw(): void { if (this.mesh.count) { gl.bindVertexArray(this.vao); gl.drawArrays(gl.TRIANGLES, 0, this.mesh.count); } }
    }
    const ground = new FlatLayer(), shadows = new FlatLayer(), pools = new FlatLayer(), marks = new FlatLayer(), underCars = new FlatLayer(), column = new FlatLayer();
    let still: readonly Placed[] = [];

    let W = 1, H = 1;
    const camera = new Float32Array(16);
    const forward = [1, 0, 0], right = [0, 1, 0], up = [0, 0, 1];
    let at: Eye = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, tanX = 1, tanY = 1;

    function aim(eye: Eye): void {
        at = eye;
        // in verticale (telefono) il campo si allarga in altezza, o ai lati non si vedrebbe l'auto accanto
        const aspect = W / H;
        tanY = Math.min(Math.max(Math.tan(Math.PI / 6) / aspect, Math.tan(31 * Math.PI / 180)), Math.tan(43 * Math.PI / 180)) * (eye.wide ?? 1); tanX = tanY * aspect;
        const cy = Math.cos(eye.yaw), sy = Math.sin(eye.yaw), cp = Math.cos(eye.pitch), sp = Math.sin(eye.pitch);
        forward[0] = cy * cp; forward[1] = sy * cp; forward[2] = sp;
        right[0] = -sy; right[1] = cy; right[2] = 0;
        up[0] = -cy * sp; up[1] = -sy * sp; up[2] = cp;
        const a = (FAR * 1.6 + NEAR) / (FAR * 1.6 - NEAR), b = -2 * FAR * 1.6 * NEAR / (FAR * 1.6 - NEAR);
        const dot = (v: number[]): number => v[0] * eye.x + v[1] * eye.y + v[2] * eye.z, dr = -dot(right), du = -dot(up), df = -dot(forward);
        for (let i = 0; i < 3; i++) { camera[i * 4] = right[i] / tanX; camera[i * 4 + 1] = up[i] / tanY; camera[i * 4 + 2] = forward[i] * a; camera[i * 4 + 3] = forward[i]; }
        camera[12] = dr / tanX; camera[13] = du / tanY; camera[14] = df * a + b; camera[15] = df;
    }
    /** Sta davanti agli occhi, entro la foschia? (in pianta, con un margine per l'ingombro) */
    function inView(p: Placed): boolean {
        const dx = p.x - at.x, dy = p.y - at.y, m = 60 * p.scale, f = dx * Math.cos(at.yaw) + dy * Math.sin(at.yaw), s = Math.abs(-dx * Math.sin(at.yaw) + dy * Math.cos(at.yaw));
        return f > -m && f < FAR && s < Math.max(f, 0) * tanX * 1.15 + m * 1.6;
    }

    function common(p: ReturnType<typeof program>, air: Air): void {
        gl.useProgram(p.id);
        gl.uniformMatrix4fv(p.at('camera'), false, camera);
        gl.uniform3f(p.at('eye'), at.x, at.y, at.z); gl.uniform3fv(p.at('horizon'), unit(air.horizon));
    }

    return {
        setCity(paint, things, lamps) {
            still = things;
            ground.mesh.clear(); paint(ground.mesh); ground.send(gl.STATIC_DRAW);
            shadows.mesh.clear();
            for (const t of things) {
                const s = SHADOWS[t.model]; if (!s) continue;
                const [w, d, h] = s.map(v => v * t.scale), sx = -SUN[0] * h * CAST / SUN[2] * 1.2, sy = -SUN[1] * h * CAST / SUN[2] * 1.2;
                const foot = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => ({ x: t.x + x, y: t.y + y }));
                shadows.mesh.poly(hull([...foot, ...foot.map(p => ({ x: p.x + sx, y: p.y + sy }))]), '#101430', 1);
            }
            shadows.send(gl.STATIC_DRAW);
            pools.mesh.clear(); lamps.forEach(l => pools.mesh.fan(l.x, l.y, 70, [255, 206, 120], 0.55, 0)); pools.send(gl.STATIC_DRAW);
        },
        resize(width, height, ratio) {
            W = width; H = height; canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio);
            gl.viewport(0, 0, canvas.width, canvas.height);
        },
        draw(eye, evening, moving, flatMarks, beam) {
            aim(eye);
            const i = Math.max(1, AIR.findIndex(k => evening <= k.p)), a = AIR[i - 1], b = AIR[i], t = (evening - a.p) / (b.p - a.p);
            const air: Air = { zenith: mix(a.air.zenith, b.air.zenith, t), horizon: mix(a.air.horizon, b.air.horizon, t), sun: mix(a.air.sun, b.air.sun, t), shade: mix(a.air.shade, b.air.shade, t) };
            const night = Math.max(0, (evening - LAMPS_ON) / (1 - LAMPS_ON)), base: Rgb = [(air.shade[0] * 1.12 + air.sun[0] * 0.78) / 255 * 1.12, (air.shade[1] * 1.12 + air.sun[1] * 0.78) / 255 * 1.12, (air.shade[2] * 1.12 + air.sun[2] * 0.78) / 255 * 1.12];

            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
            gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
            gl.useProgram(sky.id); gl.bindVertexArray(blank);
            gl.uniform3fv(sky.at('forward'), forward); gl.uniform3f(sky.at('right'), right[0] * tanX, right[1] * tanX, right[2] * tanX); gl.uniform3f(sky.at('up'), up[0] * tanY, up[1] * tanY, up[2] * tanY);
            gl.uniform3fv(sky.at('horizon'), unit(air.horizon)); gl.uniform3fv(sky.at('zenith'), unit(air.zenith)); gl.uniform3f(sky.at('sun'), 1, 0.95, 0.75); gl.uniform3fv(sky.at('toSun'), SUN); gl.uniform1f(sky.at('night'), night);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            // Il suolo è tutto in piano: si dipinge dal basso verso l'alto senza profondità, poi ombre, luci e segni.
            gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            common(flat, air); gl.uniform3fv(flat.at('light'), base); ground.draw();
            // ombre: ognuna scurisce una volta sola, anche dove si sovrappongono
            underCars.mesh.clear();
            for (const m of moving) {
                if (!m.model.startsWith('auto.') || !inView(m)) continue;
                const c = Math.cos(m.yaw ?? 0), s = Math.sin(m.yaw ?? 0), l = (m.model === 'auto.truck' ? 29 : m.model === 'auto.citycar' ? 20 : 25) * m.scale, w = 14 * m.scale;
                underCars.mesh.poly([[-l, -w], [l, -w], [l, w], [-l, w]].map(([x, y]) => ({ x: m.x + x * c - y * s + 3, y: m.y + x * s + y * c + 2 })), '#101430');
            }
            underCars.send(gl.STREAM_DRAW);
            gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
            gl.blendColor(0, 0, 0, 0.3 - night * 0.1); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
            shadows.draw(); underCars.draw();
            gl.disable(gl.STENCIL_TEST);
            gl.uniform3f(flat.at('light'), 1, 1, 1);
            if (night > 0) { gl.uniform3f(flat.at('light'), night, night, night); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); pools.draw(); gl.uniform3f(flat.at('light'), 1, 1, 1); }
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            marks.mesh.clear(); flatMarks(marks.mesh); marks.send(gl.STREAM_DRAW); marks.draw();

            // modelli
            gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
            batches.forEach(k => { k.n = 0; });
            for (const list of [still, moving]) for (const p of list) if (inView(p)) batches.get(p.model)?.add(p);
            common(solid, air);
            gl.uniform3fv(solid.at('toSun'), SUN); gl.uniform3fv(solid.at('sun'), unit(air.sun)); gl.uniform3fv(solid.at('shade'), unit(air.shade));
            gl.uniform3fv(solid.at('zenith'), unit(air.zenith)); gl.uniform1f(solid.at('night'), night);
            batches.forEach(k => k.draw());

            gl.disable(gl.CULL_FACE); gl.depthMask(false);
            // colonna di luce sulla meta: si vede da lontano, sopra i tetti
            if (beam) {
                column.mesh.clear(); const r = 9, ink: Rgb = [255, 214, 64], n = 10;
                for (let k = 0; k < n; k++) {
                    const p = [k, k + 1].map(j => ({ x: beam.x + Math.cos(j / n * 2 * Math.PI) * r, y: beam.y + Math.sin(j / n * 2 * Math.PI) * r }));
                    column.mesh.put(p[0].x, p[0].y, 0, ink, 0.5); column.mesh.put(p[1].x, p[1].y, 0, ink, 0.5); column.mesh.put(p[1].x, p[1].y, 420, ink, 0);
                    column.mesh.put(p[0].x, p[0].y, 0, ink, 0.5); column.mesh.put(p[1].x, p[1].y, 420, ink, 0); column.mesh.put(p[0].x, p[0].y, 420, ink, 0);
                }
                column.send(gl.STREAM_DRAW);
                common(flat, air); gl.uniform3f(flat.at('light'), 1, 1, 1); gl.enable(gl.BLEND); column.draw();
            }
            gl.depthMask(true); gl.bindVertexArray(null);
        },
        halfAngle: () => Math.atan(tanX),
        project(x, y, z) {
            const d = [x - at.x, y - at.y, z - at.z], dot = (v: number[]): number => v[0] * d[0] + v[1] * d[1] + v[2] * d[2], depth = dot(forward), k = 1 / Math.max(Math.abs(depth), 0.5);
            return { x: W / 2 * (1 + dot(right) * k / tanX), y: H / 2 * (1 - dot(up) * k / tanY), depth };
        },
        dispose() { off.abort(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
}
