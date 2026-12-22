// Il traffico di Burocrazia: come le auto si seguono, sorpassano e si dividono gli incroci. Solo conti, niente disegno,
// così si prova da solo. Garantisce che due auto non si attraversino mai: chi sta dietro tiene la distanza, e in un
// incrocio si entra solo se la propria traiettoria non taglia quella di chi è già dentro. Gli unici incidenti sono quelli
// chiesti con `provoke`: chi corre tampona chi va piano, e le altre auto ci girano attorno.

export interface Vec { x: number; y: number; }
/** `top` velocità, `acc` ripresa (unità/s²), `gap` spazio in più davanti, `bend` quanto rallenta in curva, `straight` quanto spesso tira dritto, `weave` = sorpassa. */
export interface Driving { top: number; acc: number; gap: number; bend: number; straight: number; weave: boolean; }
/** Un'auto sulla via a → b, venendo da `p` (-1 = nessuna) e diretta poi a `n`. `prog` 0..1 lungo la via, `lat` corsia anche a metà sorpasso. */
export interface Car {
    a: number; b: number; p: number; n: number | null; prog: number; color: string; ci: number; ti: number;
    x: number; y: number; ux: number; uy: number; lane: number; lat: number; v: number;
    /** Ha via libera all'incrocio `b`. */
    go: boolean;
    /** Da quanti secondi chiede di passare o, con via libera, è fermo ad aspettare qualcuno dentro l'incrocio. */
    wait: number;
    /** Da quanti secondi aspetta chi è a piedi. */
    polite: number;
    /** Quanto la strada vera è più lunga di quella contata sulla via: in curva all'esterno e in rotonda. */
    stretch: number;
    /** Ha avuto un incidente: sta ferma dentro le transenne. */
    hurt: boolean;
}
/** Un incidente in corso. `left` secondi alla rimozione; finché `done` è falso le due auto non si sono ancora toccate. */
export interface Crash { front: Car; rear: Car; left: number; done: boolean; /** Chi aspetta dietro alle transenne di potersi spostare, e da quanto. */ queued: Car | null; asked: number; /** Corsia alternata: l'ultima passata da quella bloccata, e quante dopo di lei da quella libera. */ merged: Car | null; passed: number; x: number; y: number; ux: number; uy: number; }
export interface Leg { a: Vec; b: Vec; x: number; y: number; len: number; }
export interface City { nodes: readonly Vec[]; near: readonly number[][]; roundabouts: ReadonlySet<number>; }
export interface TrafficRules {
    driving: readonly Driving[]; brake: number; lanes: number; laneOff: number; laneGap: number; turnLen: number;
    island: number; ring: number;
    /** Secondi prima che un incidente venga sgomberato. */
    clearUp: number;
}
/** Chi attraversa `at` da `from` a `to` tenendo la corsia `lane`. */
interface Move { from: number; at: number; to: number; lane: number; key: string; path: Pose[]; out: number; }
interface Pose { s: number; x: number; y: number; ux: number; uy: number; }

const HALF_L = 23.5, HALF_W = 11;      // ingombro dell'auto più grande, con un dito di margine
const NOSE_TO_TAIL = 2 * HALF_L + 5;  // centro-centro fra due auto ferme in coda
const FENCE = 34;                     // spazio in più davanti alle transenne: serve per spostarsi nell'altra corsia
const REACH = 170, STEP = 8;          // quanto prima e dopo l'incrocio si guardano le traiettorie, e ogni quanto

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Due auto in queste posizioni si toccano? (rettangoli orientati) */
export function touching(a: Vec & { ux: number; uy: number }, b: Vec & { ux: number; uy: number }, l = HALF_L, w = HALF_W): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, far = l + w;
    if (dx * dx + dy * dy > 4 * far * far) return false;
    const dot = Math.abs(a.ux * b.ux + a.uy * b.uy), cross = Math.abs(a.ux * b.uy - a.uy * b.ux), rl = l + l * dot + w * cross, rw = w + l * cross + w * dot;
    return Math.abs(dx * a.ux + dy * a.uy) < rl && Math.abs(dy * a.ux - dx * a.uy) < rw && Math.abs(dx * b.ux + dy * b.uy) < rl && Math.abs(dy * b.ux - dx * b.uy) < rw;
}

export class Traffic {
    private readonly moves = new Map<string, Move>();
    /** Per ogni coppia di traiettorie: fin dove la prima dà fastidio alla seconda, e da dove; null = non si incontrano. */
    private readonly clashes = new Map<string, { from: number; to: number } | null>();
    private readonly forks = new Map<string, number>();
    private readonly stops = new Map<string, number>();
    /** Chi ha via libera, incrocio per incrocio. */
    private readonly inside = new Map<number, { car: Car; move: Move }[]>();

    crash: Crash | null = null;

    constructor(private readonly city: City, private readonly rules: TrafficRules) { }

    leg(na: number, nb: number): Leg {
        const a = this.city.nodes[na], b = this.city.nodes[nb], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { a, b, x: (b.x - a.x) / len, y: (b.y - a.y) / len, len };
    }
    /** Di quanto si gira (radianti, + = destra) passando da `at` venendo da `from` e andando a `to`. */
    bendOf(from: number, at: number, to: number): number {
        const u = this.leg(from, at), v = this.leg(at, to);
        return Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
    }

    // ── posizione ──────────────────────────────────────────────────────────
    /** Dalla via e dal punto lungo la via alla posizione in strada: corsia di destra, curva raccordata, isola delle rotonde scansata. */
    place(c: Pick<Car, 'a' | 'b' | 'p' | 'n' | 'prog' | 'lat' | 'x' | 'y' | 'ux' | 'uy'>): void {
        const { laneOff, laneGap } = this.rules, l = this.leg(c.a, c.b), p = clamp(c.prog, 0, 1), off = laneOff + c.lat * laneGap;
        const last = c.n !== null ? this.turn(c.a, c.b, c.n, off) : 0, first = c.p >= 0 ? this.turn(c.p, c.a, c.b, off) : 0;
        if (c.n !== null && (1 - p) * l.len < last) this.corner(c, l.b, l, this.leg(c.b, c.n), 0.5 - (1 - p) * l.len / (2 * last), off, last, this.city.roundabouts.has(c.b));
        else if (c.p >= 0 && p * l.len < first) this.corner(c, l.a, this.leg(c.p, c.a), l, 0.5 + p * l.len / (2 * first), off, first, this.city.roundabouts.has(c.a));
        else {
            c.x = l.a.x + (l.b.x - l.a.x) * p - l.y * off; c.y = l.a.y + (l.b.y - l.a.y) * p + l.x * off; c.ux = l.x; c.uy = l.y;
        }
    }
    /** Da quanto prima dell'incrocio comincia la curva: di più se è stretta e si sta all'interno, o le due corsie si scavalcano. */
    private turn(from: number, at: number, to: number, off: number): number {
        const bend = this.bendOf(from, at, to), need = bend > 0 ? off * Math.tan(Math.min(1.35, bend / 2)) + 16 : 0;
        return Math.min(Math.max(this.rules.turnLen, need), 0.42 * Math.min(this.leg(from, at).len, this.leg(at, to).len));
    }
    /** Raccordo: Bézier quadratica dalla corsia in entrata a quella in uscita; il controllo è dove le due corsie si incontrano. */
    private corner(c: Vec & { ux: number; uy: number }, n: Vec, a: Vec, b: Vec, u: number, off: number, T: number, round: boolean): void {
        const k = off / Math.max(0.35, 1 + a.x * b.x + a.y * b.y);
        const ex = n.x - a.x * T - a.y * off, ey = n.y - a.y * T + a.x * off, xx = n.x + b.x * T - b.y * off, xy = n.y + b.y * T + b.x * off;
        if (round && this.circle(c, n, a, b, u, { x: ex, y: ey }, { x: xx, y: xy })) return;
        const cx = n.x - (a.y + b.y) * k, cy = n.y + (a.x + b.x) * k, w = (1 - u) * (1 - u), m = 2 * (1 - u) * u, e = u * u;
        c.x = w * ex + m * cx + e * xx; c.y = w * ey + m * cy + e * xy;
        const tx = (1 - u) * (cx - ex) + u * (xx - cx), ty = (1 - u) * (cy - ey) + u * (xy - cy), L = Math.hypot(tx, ty) || 1;
        c.ux = tx / L; c.uy = ty / L;
    }

    /** In rotonda si gira attorno all'isola, sempre dallo stesso verso; solo chi esce subito a destra taglia corto (false). */
    private circle(c: Vec & { ux: number; uy: number }, n: Vec, a: Vec, b: Vec, u: number, e: Vec, x: Vec): boolean {
        const from = Math.atan2(e.y - n.y, e.x - n.x), sweep = (from - Math.atan2(x.y - n.y, x.x - n.x) + 4 * Math.PI) % (2 * Math.PI);
        if (sweep < 1.1 || sweep > 5.6) return false;
        const re = Math.hypot(e.x - n.x, e.y - n.y), rx = Math.hypot(x.x - n.x, x.y - n.y);
        const at = (t: number): Vec => { const w = Math.sin(Math.PI * t), r = (re + (rx - re) * t) * (1 - w) + this.rules.ring * w, g = from - sweep * t; return { x: n.x + Math.cos(g) * r, y: n.y + Math.sin(g) * r }; };
        const here = at(u), q0 = at(u - 0.02), q1 = at(u + 0.02), L = Math.hypot(q1.x - q0.x, q1.y - q0.y) || 1, edge = Math.max(0, 1 - 5 * Math.min(u, 1 - u)), way = u < 0.5 ? a : b;
        const ux = (q1.x - q0.x) / L * (1 - edge) + way.x * edge, uy = (q1.y - q0.y) / L * (1 - edge) + way.y * edge, M = Math.hypot(ux, uy) || 1;
        c.x = here.x; c.y = here.y; c.ux = ux / M; c.uy = uy / M;
        return true;
    }

    // ── incroci ────────────────────────────────────────────────────────────
    private move(from: number, at: number, to: number, lane: number): Move {
        const key = `${from}>${at}>${to}#${lane}`, had = this.moves.get(key); if (had) return had;
        const path: Pose[] = [], inLen = this.leg(from, at).len, outLen = this.leg(at, to).len;
        for (let s = -Math.min(REACH, inLen - 20); s <= Math.min(REACH, outLen - 20); s += STEP) {
            const ghost = s < 0 ? { a: from, b: at, p: -1, n: to, prog: 1 + s / inLen } : { a: at, b: to, p: from, n: null, prog: s / outLen }, q = { ...ghost, lat: lane, x: 0, y: 0, ux: 0, uy: 0 };
            this.place(q); path.push({ s, x: q.x, y: q.y, ux: q.ux, uy: q.uy });
        }
        const made: Move = { from, at, to, lane, key, path, out: 0 }; this.moves.set(key, made);
        for (const o of this.through(at)) { const c = this.clash(made, o); if (c) made.out = Math.max(made.out, c.to); }
        return made;
    }
    /** Tutte le traiettorie possibili in un incrocio. */
    private through(at: number): Move[] {
        const out = this.city.near[at];
        return out.flatMap(f => out.filter(t => t !== f).flatMap(t => Array.from({ length: this.rules.lanes }, (_, l) => this.move(f, at, t, l))));
    }
    /** Il tratto di `a` in cui può toccare chi percorre `b`. */
    private clash(a: Move, b: Move): { from: number; to: number } | null {
        const key = a.key + '|' + b.key, had = this.clashes.get(key); if (had !== undefined) return had;
        let from = Infinity, to = -Infinity;
        // in fila (stessa corsia da cui si viene, o in cui ci si è già immessi) basta la distanza di sicurezza
        const T = this.rules.turnLen, queued = (p: Pose, q: Pose): boolean => a.lane === b.lane && (a.from === b.from && Math.abs(p.s - q.s) < 84 || a.to === b.to && p.s > T && q.s > T);
        let from2 = Infinity, to2 = -Infinity;
        for (const p of a.path) for (let i = 0; i < b.path.length; i++) {
            const q = b.path[i], far = Math.hypot(q.x - p.x, q.y - p.y) - 2 * (HALF_L + HALF_W);
            if (far > 0) { i += Math.floor(far / (3 * STEP)); continue; }   // lontani: si saltano i punti che di sicuro non si toccano
            if (queued(p, q) || !touching(p, q)) continue;
            from = Math.min(from, p.s); to = Math.max(to, p.s); from2 = Math.min(from2, q.s); to2 = Math.max(to2, q.s);
        }
        const found = from <= to ? { from: from - STEP, to: to + STEP } : null;
        this.clashes.set(key, found); this.clashes.set(b.key + '|' + a.key, found && { from: from2 - STEP, to: to2 + STEP });   // vale nei due versi
        return found;
    }
    /** Quanto prima dell'incrocio ci si ferma, per non sporgere sulla strada di nessuno. */
    stopBefore(from: number, at: number, lane: number): number {
        const key = `${from}>${at}#${lane}`, had = this.stops.get(key); if (had !== undefined) return had;
        const mine = this.city.near[at].filter(t => t !== from).map(t => this.move(from, at, t, lane)), others = this.through(at).filter(o => o.from !== from || o.lane !== lane);
        let stop = this.rules.turnLen;
        for (const m of mine) for (const o of others) { const c = this.clash(m, o); if (c) stop = Math.max(stop, -c.from); }
        this.stops.set(key, stop); return stop;
    }
    /** Dove si trova `car` lungo la traiettoria `m` (0 = centro dell'incrocio); null = l'ha lasciata. */
    private along(car: Car, m: Move): number | null {
        if (car.a === m.from && car.b === m.at) return (car.prog - 1) * this.leg(car.a, car.b).len;
        return car.p === m.from && car.a === m.at && car.b === m.to ? car.prog * this.leg(car.a, car.b).len : null;
    }
    private giveWay(cars: readonly Car[], lanes: ReadonlyMap<string, Car[]>, mine: Car | null, dt: number): void {
        const known = new Set(cars);
        this.inside.forEach((list, at) => this.inside.set(at, list.filter(({ car, move }) => { const s = this.along(car, move); return known.has(car) && s !== null && s <= move.out; })));
        const asking = new Map<number, { car: Car; move: Move }[]>();
        lanes.forEach(line => {
            for (let i = line.length - 1; i >= 0; i--) {   // dal primo della fila: chi è dietro a uno fermo non chiede
                const car = line[i]; if (car.go) continue;
                if (car.n === null) break;
                const left = (1 - car.prog) * this.leg(car.a, car.b).len, stop = this.stopBefore(car.a, car.b, car.lane);
                if (left > stop + 30 + car.v * car.v / (1.2 * this.rules.brake)) break;
                car.wait += dt; const q = { car, move: this.move(car.a, car.b, car.n, car.lane) }, list = asking.get(car.b);
                if (list) list.push(q); else asking.set(car.b, [q]);
                break;
            }
        });
        asking.forEach((list, at) => {
            const here = this.inside.get(at) ?? [], first: Move[] = [];
            list.sort((x, y) => y.car.wait + (y.car === mine ? 3 : 0) - x.car.wait - (x.car === mine ? 3 : 0));   // chi aspetta da più tempo; la tua ha un occhio di riguardo
            for (const q of list) {
                if (!this.roomBeyond(q.car, q.move, here, lanes)) {   // via piena: chi può ne prende un'altra
                    const free = q.car === mine || q.car.wait < 1.5 ? [] : this.city.near[at].filter(n => n !== q.car.a && n !== q.car.b && n !== q.car.n && this.roomBeyond(q.car, this.move(q.car.a, at, n, q.car.lane), here, lanes));
                    if (free.length) { q.car.n = free[Math.floor(Math.random() * free.length)]; q.move = this.move(q.car.a, at, q.car.n, q.car.lane); }
                    else if (q.car.wait < (q.car === mine ? 7 : 20)) continue;
                }
                const cut = here.some(o => this.inTheWay(o, q));
                if (q.car.wait < (q.car === mine ? 9 : 14) && (cut || first.some(m => this.clash(m, q.move)))) { if (q.car.wait > 2.5 || q.car === mine) first.push(q.move); continue; }   // dopo un po' il turno è suo: nessun altro gli passa davanti
                q.car.go = true; q.car.wait = 0; here.push(q);
            }
            this.inside.set(at, here);
        });
    }
    /** Chi è già dentro mi taglia la strada? No, se sarà passato prima che ci arrivi io. */
    private inTheWay(o: { car: Car; move: Move }, q: { car: Car; move: Move }): boolean {
        const his = this.clash(o.move, q.move), mine = this.clash(q.move, o.move); if (!his || !mine) return false;
        const at = this.along(o.car, o.move); if (at === null || at > his.to) return false;
        if (o.car.v < 5 && o.car.wait > 0.6) return true;
        const pace = this.rules.driving[o.car.ti], top = pace.top * (Math.abs(this.bendOf(o.move.from, o.move.at, o.move.to)) > 0.5 ? pace.bend : 1);
        const gone = (his.to - at) / Math.max(o.car.v + 25, top * 0.6), dist = Math.max(0, mine.from - (this.along(q.car, q.move) ?? 0));
        const me = this.rules.driving[q.car.ti], v = q.car.v;
        return gone + 0.2 > Math.max(dist / me.top, (Math.sqrt(v * v + 2 * me.acc * dist) - v) / me.acc);
    }
    private stillCuts(o: { car: Car; move: Move }, m: Move): boolean {
        const c = this.clash(o.move, m); return !!c && (this.along(o.car, o.move) ?? Infinity) <= c.to;
    }
    /** Oltre l'incrocio c'è posto? Se no si aspetta fuori, o si blocca chi deve passare di traverso. */
    private roomBeyond(car: Car, m: Move, here: readonly { car: Car; move: Move }[], lanes: ReadonlyMap<string, Car[]>): boolean {
        const coming = here.filter(o => o.car !== car && o.move.to === m.to && o.move.lane === m.lane && o.car.a !== m.at).length;
        const last = lanes.get(laneKey(m.at, m.to, m.lane))?.[0], len = this.leg(m.at, m.to).len;
        const jam = this.crash?.front.a === m.at && this.crash.front.b === m.to;   // dove c'è un incidente la fila si ferma: serve posto davvero
        if (!last || !jam && (last.go || last.v > 45)) return coming < (jam ? 1 : 2);
        return last.prog * len - (coming + 1) * (NOSE_TO_TAIL + 6) >= m.out;
    }

    // ── incidenti ──────────────────────────────────────────────────────────
    /** Fa tamponare due auto a metà di una via, scelte fra quelle per cui `near` dice sì; false = ora non ce ne sono di adatte. */
    provoke(cars: readonly Car[], mine: Car | null, near: (c: Car) => boolean): boolean {
        if (this.crash) return false;
        for (const rear of cars) {
            if (rear === mine || rear.go || rear.lat !== rear.lane || !near(rear)) continue;
            const len = this.leg(rear.a, rear.b).len, at = rear.prog * len, fast = this.rules.driving[rear.ti].top;
            const room = Math.min(...Array.from({ length: this.rules.lanes }, (_, l) => len - this.stopBefore(rear.a, rear.b, l)));
            if (at < 110 || at > room - 190) continue;
            const front = cars.filter(o => o.a === rear.a && o.b === rear.b && o.lane === rear.lane && o.lat === o.lane && o.prog > rear.prog).sort((x, y) => x.prog - y.prog)[0];
            if (!front || front === mine || front.go || (front.prog - rear.prog) * len > 130 || this.rules.driving[front.ti].top >= fast) continue;
            this.crash = { front, rear, left: 4, done: false, queued: null, asked: 0, merged: null, passed: 0, x: 0, y: 0, ux: front.ux, uy: front.uy };
            return true;
        }
        return false;
    }
    private tickCrash(cars: readonly Car[], mine: Car | null, dt: number): void {
        const k = this.crash; if (!k) return;
        k.left -= dt;
        const gone = !cars.includes(k.front) || !cars.includes(k.rear);
        if (k.left <= 0 || gone || !k.done && (k.front === mine || k.rear === mine)) { k.front.hurt = k.rear.hurt = false; this.crash = null; return; }
        if (!k.done && touching(k.front, k.rear, HALF_L - 4)) {
            k.done = true; k.left = this.rules.clearUp; k.front.hurt = k.rear.hurt = true; k.front.v = k.rear.v = 0;
            k.x = (k.front.x + k.rear.x) / 2; k.y = (k.front.y + k.rear.y) / 2; k.ux = k.front.ux; k.uy = k.front.uy;
        }
    }

    // ── guida ──────────────────────────────────────────────────────────────
    /** Un passo di traffico. `choose` decide la via dopo l'incrocio; `mine` è l'auto del giocatore, `walker` il giocatore a piedi. */
    step(cars: readonly Car[], dt: number, choose: (c: Car) => number, mine: Car | null, walker: Vec | null): void {
        if (!(dt > 0)) return;   // due fotogrammi nello stesso istante (cambio di vista): non c'è niente da muovere, e si dividerebbe per zero
        const lanes = new Map<string, Car[]>();
        for (const c of cars) {
            const k = laneKey(c.a, c.b, c.lane), g = lanes.get(k); if (g) g.push(c); else lanes.set(k, [c]);
        }
        // quante auto per metro ci sono già in una via: se è piena si va altrove
        const load = (a: number, b: number): number => { let n = 0; for (let l = 0; l < this.rules.lanes; l++) n += lanes.get(laneKey(a, b, l))?.length ?? 0; return n * 100 / this.leg(a, b).len + (this.crash && this.crash.front.a === a && this.crash.front.b === b ? 0.25 : 0); };
        for (const c of cars) if (c.prog > 0.06 && c.n === null) {
            c.n = choose(c);
            if (c !== mine && load(c.b, c.n) >= 1) c.n = this.city.near[c.b].filter(n => n !== c.a).reduce((m, n) => load(c.b, n) < load(c.b, m) ? n : m, c.n);
        }
        lanes.forEach(g => g.sort((a, b) => a.prog - b.prog));
        this.giveWay(cars, lanes, mine, dt);
        this.tickCrash(cars, mine, dt);
        const plans = cars.map(c => this.plan(c, lanes, walker, dt));
        cars.forEach((c, i) => {
            const len = this.leg(c.a, c.b).len; c.v = plans[i].v;
            const slide = dt * clamp(c.v / 18, 0.35, 1.6); c.lat += clamp(c.lane - c.lat, -slide, slide);   // ci si sposta andando avanti; da fermi pianissimo, per non restare a cavallo delle corsie
            c.prog += plans[i].ds / len;
            if (c.prog >= 1) {
                const n = c.n ?? choose(c);
                c.prog = (c.prog - 1) * len / this.leg(c.b, n).len; c.p = c.a; c.a = c.b; c.b = n; c.n = null; c.go = false; c.wait = 0;
            }
            const x = c.x, y = c.y; this.place(c);
            if (plans[i].ds > 0.2) c.stretch = clamp(Math.hypot(c.x - x, c.y - y) / plans[i].ds, 1, 3);
        });
    }
    /** Velocità e passo: accelera verso la propria e frena in base a cosa ha davanti (Intelligent Driver Model, https://arxiv.org/abs/cond-mat/0002177). */
    private plan(c: Car, lanes: ReadonlyMap<string, Car[]>, walker: Vec | null, dt: number): { v: number; ds: number } {
        if (c.hurt) return { v: 0, ds: 0 };
        const k0 = this.crash && !this.crash.done ? this.crash : null;
        if (k0?.front === c) { const v = Math.max(0, c.v - 170 * dt); return { v, ds: v * dt }; }   // inchioda
        if (k0?.rear === c) { const v = Math.min(c.v + 90 * dt, this.rules.driving[c.ti].top * 1.15); return { v, ds: v * dt }; }   // e quello dietro non se ne accorge
        const d = this.rules.driving[c.ti], len = this.leg(c.a, c.b).len, at = c.prog * len, left = len - at, line = lanes.get(laneKey(c.a, c.b, c.lane)) ?? [];
        let room = Infinity, leadV = 0;
        const behind = (gap: number, o: Car): void => { const r = Math.min(gap, Math.hypot(o.x - c.x, o.y - c.y)) - NOSE_TO_TAIL - (o.hurt ? c.lat === c.lane ? FENCE : 6 : 0); if (r < room) { room = r; leadV = o.v; } };   // in curva stretta conta la distanza vera
        if (Math.abs(c.lat - c.lane) > 0.08) for (const o of lanes.get(laneKey(c.a, c.b, 1 - c.lane)) ?? []) if (o.prog > c.prog) { behind((o.prog - c.prog) * len, o); break; }
        const ahead = line[line.indexOf(c) + 1]; if (ahead) behind((ahead.prog - c.prog) * len, ahead);
        else if (c.n !== null && left < 260) {
            const tail = lanes.get(laneKey(c.b, c.n, c.lane))?.[0]; if (tail) behind(left + tail.prog * this.leg(c.b, c.n).len, tail);
            // chi ha appena lasciato la mia corsia per un'altra via ha ancora la coda davanti a me
            for (const o of this.inside.get(c.b) ?? []) if (o.car.a === c.b && o.car.p === c.a && o.car.lane === c.lane && o.car.b !== c.n) { const s = o.car.prog * this.leg(o.car.a, o.car.b).len; if (s < this.fork(o.move, this.move(c.a, c.b, c.n, c.lane))) behind(left + s, o.car); }
        }
        const jam = this.crash;
        if (jam?.done) {
            if (ahead?.hurt && c.v < 5 && c.lat === c.lane) { if (jam.queued !== c) { jam.queued = c; jam.asked = 0; } jam.asked += dt; }
            // corsia alternata: dopo ogni auto della corsia libera tocca a una di quella bloccata
            const w = jam.queued; if (w && w !== c && jam.asked > 0.4 && (jam.passed > 0 || jam.asked > 4) && w.a === c.a && w.b === c.b && w.lat === w.lane && w.lane !== c.lane && !w.hurt) { const gap = (w.prog - c.prog) * len; if (gap > NOSE_TO_TAIL + 24) behind(gap - 24, w); }
        }
        const bent = c.n !== null && left < this.rules.turnLen + 30 ? this.bendOf(c.a, c.b, c.n) : c.p >= 0 && at < this.rules.turnLen ? this.bendOf(c.p, c.a, c.b) : 0;
        let calm = 1;
        if (jam?.done && !c.hurt && c.a === jam.front.a && c.b === jam.front.b) {   // accanto alle transenne si va piano
            const mid = (jam.front.prog + jam.rear.prog) / 2 * len;
            if (at > mid - 100 && at < mid + 60) calm = 0.45;
            if (c !== jam.merged && c.lane !== jam.front.lane && at < mid && at + c.v * dt >= mid) jam.passed++;
        }
        const top = d.top * (Math.abs(bent) > 0.5 ? d.bend : 1) * calm, soft = 2 * Math.sqrt(d.acc * this.rules.brake);
        let brake = room < Infinity ? ((d.gap + c.v * 0.3 + Math.max(0, c.v * (c.v - leadV) / soft)) / Math.max(4, room)) ** 2 : 0, free = room;
        const wall = (dist: number): void => { brake = Math.max(brake, ((3 + c.v * 0.1 + c.v * c.v / soft) / Math.max(3, dist)) ** 2); free = Math.min(free, dist); };
        if (!c.go && left < 260) { const dist = left - this.stopBefore(c.a, c.b, c.lane); if (dist > -REACH) wall(dist); }
        // dentro l'incrocio chi è entrato dopo cede a chi è entrato prima: fermo un passo fuori dalla sua traiettoria
        if (c.go) {
            c.wait = c.wait > 2.5 ? 99 : c.v < 5 ? c.wait + dt : 0;
        }
        if (c.go && c.wait < 2.5) {   // oltre, si aspettano in cerchio: passa
            const list = this.inside.get(c.b) ?? [], me = list.findIndex(o => o.car === c);
            list.forEach((o, i) => {
                if (i === me) return;
                const his = this.clash(o.move, list[me].move), k = this.clash(list[me].move, o.move), at = this.along(o.car, o.move);
                if (his && k && at !== null && at <= his.to && (i < me || at >= his.from) && k.from + left > -STEP) wall(k.from + left);
            });
        }
        if (walker) {   // qualcuno a piedi davanti al muso: si aspetta, ma non per sempre
            const dx = walker.x - c.x, dy = walker.y - c.y, fwd = dx * c.ux + dy * c.uy, side = Math.abs(dy * c.ux - dx * c.uy);
            if (fwd > 0 && fwd < 110 && side < HALF_W + 7 && c.polite < 4) { wall(fwd - HALF_L - 10); if (c.v < 5) c.polite += dt; }
            else if (fwd < -HALF_L || fwd > 130 || side > 40) c.polite = 0;
        }
        const v = clamp(c.v + clamp(d.acc * (1 - (c.v / top) ** 4 - brake), -this.rules.brake * 1.6, d.acc) * dt, 0, d.top), ds = Math.min(v * dt / c.stretch, Math.max(0, free));
        this.overtake(c, d, len, room, leadV, lanes);
        return { v: free <= 0 ? 0 : Math.min(v, ds * c.stretch / dt + 1), ds };
    }
    /** Due traiettorie che partono insieme e si dividono: da qui in poi chi va di là non è più davanti a chi va di qua. */
    private fork(a: Move, b: Move): number {
        const key = a.key + '^' + b.key, had = this.forks.get(key); if (had !== undefined) return had;
        const apart = a.path.findIndex(p => p.s > 0 && !b.path.some(q => touching(p, q))), at = apart < 0 ? REACH : a.path[apart].s + STEP;
        this.forks.set(key, at); return at;
    }
    /** Cambio di corsia, mai vicino a un incrocio e solo se di là c'è posto: chi deve girare si mette dal lato giusto, chi ha fretta sorpassa. */
    private overtake(c: Car, d: Driving, len: number, room: number, leadV: number, lanes: ReadonlyMap<string, Car[]>): void {
        if (c.lat !== c.lane || c.go || room < -8) return;
        const bend = c.n === null ? 0 : this.bendOf(c.a, c.b, c.n), side = bend > 0.4 ? this.rules.lanes - 1 : bend < -0.4 ? 0 : c.lane, other = 1 - c.lane;
        const wants = side !== c.lane || Math.abs(bend) <= 0.4 && d.weave && room < 90 && leadV < d.top * 0.85;
        const at = c.prog * len, line = lanes.get(laneKey(c.a, c.b, c.lane)) ?? [], ahead = line[line.indexOf(c) + 1];
        const stuck = ahead?.hurt === true && room < 90;
        if (!stuck && (!wants || room < 26)) return;   // spostarsi vuole spazio davanti, o si resta di traverso
        if (c.p >= 0 && at < this.move(c.p, c.a, c.b, c.lane).out + 10 || !stuck && len - at < Math.max(this.stopBefore(c.a, c.b, 0), this.stopBefore(c.a, c.b, 1)) + 50) return;
        const beside = lanes.get(laneKey(c.a, c.b, other)) ?? [];
        if (beside.every(o => { if (o.hurt && o.prog * len > at - 60 && o.prog * len < at + 260) return false; const gap = o.prog * len - at; return gap > NOSE_TO_TAIL + 20 + Math.max(0, c.v - o.v) * 0.8 || gap < -NOSE_TO_TAIL - 15 - Math.max(0, o.v - c.v); })
            && !(this.inside.get(c.a) ?? []).some(o => o.move.to === c.b && o.move.lane === other)) {
            c.lane = other;
            const jam = this.crash; if (stuck && jam) { jam.merged = c; jam.passed = 0; jam.queued = null; jam.asked = 0; }
        }
    }
}
const laneKey = (a: number, b: number, lane: number): string => `${a}>${b}#${lane}`;
