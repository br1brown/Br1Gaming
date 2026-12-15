import type { SmokeSettings } from '../../smoke';

/** Un colore già risolto nel tono corrente: canali 0–255, alpha 0–1. */
export interface ColoreRgba {
    r: number;
    g: number;
    b: number;
    a: number;
}

interface Particella {
    x: number;
    y: number;
    raggio: number;
    /** px al secondo. */
    velocita: number;
    /** Direzione, in radianti: la corrente la piega piano, così il moto curva invece di andare dritto. */
    direzione: number;
    /** Sfasa la corrente e il respiro fra una particella e l'altra. */
    fase: number;
    /** Quanto è vicina (0 lontana – 1 vicina): le vicine sono più grandi, più veloci e più presenti, così lo strato ha profondità. */
    profondita: number;
    /** Quale sbuffo (`SPRITE_VARIANTI`): non sono tutti uguali. */
    variante: number;
    /** Quanto è allungata nel verso in cui va (1 = tonda): uno sbuffo grande diventa una scia che segue la corrente. */
    allungamento: number;
    /** Di quanto la scia è storta rispetto al moto, in radianti: non tutte puntano dritte. */
    inclinazione: number;
    /** Opacità relativa attuale (0–1): sale alla nascita, scende all'uscita. */
    vita: number;
    /** In uscita: svanisce e poi sparisce (cambio d'atmosfera, schermo rimpicciolito). */
    uscita: boolean;
}

/** Durata della dissolvenza di una particella che nasce o esce, in secondi. */
export const DISSOLVENZA_S = 1.4;
/** Passo massimo di una simulazione: dopo una scheda in sottofondo si riparte da dove si era, senza salti. */
const PASSO_MAX_S = 0.1;
/** Limiti del numero di particelle, qualunque sia lo schermo. */
const PARTICELLE_MIN = 3;
const PARTICELLE_MAX = 300;
/** Il devicePixelRatio oltre il quale il canvas non cresce: lo smoke è sfocato per natura. */
const DPR_MAX = 2;
/** Quanti pixel del canvas bastano al raggio della particella più grande: uno sbuffo è sfumato, e il browser lo ingrandisce
 *  senza che si veda. Particelle grandi = un canvas piccolo, ingrandito dal CSS: riempirlo costa una frazione, e così le
 *  particelle possono essere tante quante servono a fare un velo. Mai sotto `SCALA_MIN` pixel per px CSS. */
const PIXEL_PER_RAGGIO = 40;
const SCALA_MIN = 0.2;
/** Il respiro: la presenza di ogni particella oscilla piano attorno al suo valore, di questa frazione, con questo periodo (s).
 *  Respiro e profondità valgono 1 in media: la presenza dell'atmosfera resta quella. */
const RESPIRO = 0.18;
const RESPIRO_PERIODO_S = 17;
/** La sfumatura di un lobo, dal centro al bordo: una curva a campana invece di una rampa, niente "disco" visibile. */
const SFUMATURA: readonly [number, number][] = [[0, 1], [0.2, 0.82], [0.42, 0.48], [0.65, 0.18], [0.85, 0.04], [1, 0]];
/** Quanti sbuffi diversi, e di quanti lobi ognuno. */
const SPRITE_VARIANTI = 3;
const LOBI = 9;
/** Sotto questo raggio (px) una particella resta un granello tondo: lo sbuffo e la scia non si vedrebbero. */
const RAGGIO_SBUFFO = 24;
/** Sotto questo raggio in pixel del canvas uno sbuffo si disegna tondo: i lobi, così piccoli, diventerebbero schegge. */
const LOBI_MIN_PX = 14;
/** L'allungamento massimo di una scia, per le particelle più grandi. */
const ALLUNGAMENTO_MAX = 1.7;
/** Larghezza di riferimento per il raggio: sotto, le particelle si rimpiccioliscono in proporzione (fino a metà circa). */
const LATO_RIFERIMENTO = 900;

/**
 * Il motore dello smoke, senza Angular. Ogni particella è uno sbuffo (uno sprite di lobi sfumati, preparato una volta per
 * colore in qualche variante), allungato nel verso del moto, che curva in una corrente lenta: così i grandi diventano scie
 * che seguono il flusso, i piccoli restano granelli. Le particelle stanno su piani diversi (le vicine più grandi, veloci e
 * presenti) e la presenza respira piano. L'opacità di ognuna si divide fra quelle che si sovrappongono: la `presenza` è
 * quanto si vede il velo, quante che siano. Il moto si misura in secondi, uguale a 60 o 120 Hz. Cambiando atmosfera le
 * particelle vecchie svaniscono mentre le nuove compaiono. Chi lo usa decide quando fare un passo e quando disegnare
 * (`SmokeEffectComponent`: loop, pausa, riduzione del movimento).
 */
export class SmokeEngine {
    private particelle: Particella[] = [];
    private impostazioni: SmokeSettings | null = null;
    private colore: ColoreRgba = { r: 0, g: 0, b: 0, a: 1 };
    /** La presenza mostrata: insegue quella dell'atmosfera, così anche lei cambia piano. */
    private presenza = 0;
    /** L'opacità di una particella perché, sovrapposte, arrivino alla presenza (`alfaParticella`). */
    private quotaAlfa = 1;
    private sprite: HTMLCanvasElement[] | null = null;
    private larghezza = 0;
    private altezza = 0;
    /** Il devicePixelRatio dello schermo (fino a `DPR_MAX`). */
    private dpr = 1;
    /** Pixel del canvas per px CSS: il dpr per i granelli, meno per gli sbuffi grandi (`PIXEL_PER_RAGGIO`). */
    private scala = 1;
    /** Il tempo della corrente, in secondi. */
    private tempo = 0;

    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly ctx: CanvasRenderingContext2D,
        private readonly caso: () => number = Math.random,
    ) { }

    /** Porta il canvas alla misura dell'area (px CSS). Restituisce `false` se non è cambiato niente: ridimensionare svuota il canvas. */
    ridimensiona(larghezza: number, altezza: number, dpr: number): boolean {
        const d = Math.min(Math.max(dpr, 1), DPR_MAX);
        if (larghezza === this.larghezza && altezza === this.altezza && d === this.dpr) return false;
        this.larghezza = larghezza;
        this.altezza = altezza;
        this.dpr = d;
        this.allineaScala(true);
        // Area vuota (l'host nascosto da una preferenza): niente da popolare, le particelle restano dove sono.
        if (larghezza === 0 || altezza === 0) return true;
        // Chi è rimasto fuori dall'area rientra dal bordo; la popolazione segue la nuova area. Anche alla prima misura
        // vera dopo un'atmosfera già configurata (l'host era nascosto e ora si vede): senza, il canvas resterebbe vuoto.
        for (const p of this.particelle) {
            p.x = ((p.x % larghezza) + larghezza) % larghezza;
            p.y = ((p.y % altezza) + altezza) % altezza;
        }
        this.popola(true);
        return true;
    }

    /** Nuova atmosfera o nuovo colore. `dissolvi`: le particelle nascono e svaniscono piano invece di comparire di colpo. */
    configura(impostazioni: SmokeSettings, colore: ColoreRgba, dissolvi: boolean): void {
        const prima = this.impostazioni;
        this.impostazioni = impostazioni;
        if (!sameColore(colore, this.colore)) {
            this.colore = colore;
            this.sprite = null;
        }
        if (!prima) this.presenza = impostazioni.presenza;
        const forma = !prima || prima.raggio !== impostazioni.raggio || prima.velocita !== impostazioni.velocita;
        if (forma) {
            // Un'altra forma: le particelle di prima se ne vanno, ne nascono di nuove.
            for (const p of this.particelle) p.uscita = true;
            if (!dissolvi) this.particelle = [];
            this.sprite = null;
            this.allineaScala(false);
        }
        this.popola(dissolvi);
    }

    /** Avanza di `dt` secondi (tagliati a un decimo: dopo una pausa si riparte, non si recupera). */
    passo(dt: number): void {
        const s = this.impostazioni;
        if (!s) return;
        const t = Math.min(Math.max(dt, 0), PASSO_MAX_S);
        this.tempo += t;
        this.presenza += (s.presenza - this.presenza) * Math.min(1, t / DISSOLVENZA_S * 3);
        const dVita = t / DISSOLVENZA_S;
        const { larghezza: w, altezza: h, tempo } = this;
        for (const p of this.particelle) {
            // Corrente: due onde lente nello spazio e nel tempo, sfasate per particella, piegano la direzione.
            const corrente = Math.sin(p.x * 0.0021 + tempo * 0.13 + p.fase) + Math.cos(p.y * 0.0017 - tempo * 0.11 + p.fase * 1.3);
            p.direzione += corrente * 0.22 * t;
            p.x += Math.cos(p.direzione) * p.velocita * t;
            p.y += Math.sin(p.direzione) * p.velocita * t;
            // Il margine è la mezza lunghezza della scia: si esce del tutto prima di rientrare dall'altro lato.
            const m = p.raggio * p.allungamento;
            if (p.x < -m) p.x = w + m;
            else if (p.x > w + m) p.x = -m;
            if (p.y < -m) p.y = h + m;
            else if (p.y > h + m) p.y = -m;
            p.vita = p.uscita ? Math.max(0, p.vita - dVita) : Math.min(1, p.vita + dVita);
        }
        if (this.particelle.some(p => p.uscita && p.vita === 0)) this.particelle = this.particelle.filter(p => !(p.uscita && p.vita === 0));
    }

    /** Disegna lo stato attuale. `fermo`: un fotogramma immobile, come sarà a dissolvenze finite (senza chi sta uscendo). */
    disegna(fermo = false): void {
        const { ctx, scala } = this;
        ctx.setTransform(scala, 0, 0, scala, 0, 0);
        ctx.clearRect(0, 0, this.larghezza, this.altezza);
        const s = this.impostazioni;
        if (!s) return;
        const sprite = this.sprite ??= this.creaSprite();
        // Le particelle piccole sono lo sbuffo grande rimpicciolito: col filtro di serie i lobi diventano schegge.
        ctx.imageSmoothingQuality = 'high';
        const presenza = fermo ? s.presenza : this.presenza;
        const alfaBase = alfaParticella(presenza, this.quotaAlfa) * this.colore.a;
        const onda = this.tempo * (Math.PI * 2 / RESPIRO_PERIODO_S);
        for (const p of this.particelle) {
            const vita = fermo ? (p.uscita ? 0 : 1) : p.vita;
            if (vita <= 0) continue;
            const respiro = 1 + RESPIRO * Math.sin(onda + p.fase * 2);
            ctx.globalAlpha = Math.min(1, alfaBase * vita * (0.7 + 0.6 * p.profondita) * respiro);
            // Lo sbuffo, orientato nel verso del moto e allungato lungo quello: una matrice sola, niente save/restore.
            const angolo = p.direzione + p.inclinazione;
            const cos = Math.cos(angolo) * scala, sin = Math.sin(angolo) * scala;
            ctx.setTransform(cos * p.allungamento, sin * p.allungamento, -sin, cos, p.x * scala, p.y * scala);
            const forma = p.raggio * scala < LOBI_MIN_PX ? sprite[sprite.length - 1] : sprite[p.variante];
            ctx.drawImage(forma, -p.raggio, -p.raggio, p.raggio * 2, p.raggio * 2);
        }
        ctx.globalAlpha = 1;
        ctx.setTransform(scala, 0, 0, scala, 0, 0);
    }

    /** `true` quando l'atmosfera di prima è del tutto andata: nessuna particella che svanisce e la presenza arrivata.
     *  Il velo di prima (`data-smoke-prima`) si toglie qui, non a tempo: in una scheda in sottofondo il tempo passa e le
     *  particelle no. */
    assestato(): boolean {
        const s = this.impostazioni;
        return !this.particelle.some(p => p.uscita) && (!s || Math.abs(this.presenza - s.presenza) < 0.01);
    }

    /** Svuota il canvas (pausa, riduzione del movimento): lo stato resta, alla ripresa si continua da lì. */
    svuota(): void {
        this.ctx.setTransform(this.scala, 0, 0, this.scala, 0, 0);
        this.ctx.clearRect(0, 0, this.larghezza, this.altezza);
    }

    /** Porta il canvas alla risoluzione che serve alle particelle di adesso (`PIXEL_PER_RAGGIO`). Riallocarlo lo svuota:
     *  succede solo con un'altra forma o un'altra misura, e il fotogramma dopo lo ridisegna. `sempre`: anche a scala uguale. */
    private allineaScala(sempre: boolean): void {
        const scala = Math.min(this.dpr, Math.max(SCALA_MIN, PIXEL_PER_RAGGIO / this.raggioMassimo()));
        if (!sempre && scala === this.scala) return;
        this.scala = scala;
        this.canvas.width = Math.max(1, Math.round(this.larghezza * scala));
        this.canvas.height = Math.max(1, Math.round(this.altezza * scala));
        this.sprite = null;
    }

    /** Il raggio massimo sullo schermo attuale: sotto `LATO_RIFERIMENTO` scende in proporzione, fino a poco meno di metà. */
    private raggioMassimo(): number {
        const s = this.impostazioni;
        if (!s) return 1;
        const scala = Math.min(1, Math.max(0.45, Math.min(this.larghezza, this.altezza) / LATO_RIFERIMENTO));
        return Math.max(1, s.raggio * scala);
    }

    /** Aggiunge o congeda particelle finché quelle attive sono quante ne vuole l'area. */
    private popola(dissolvi: boolean): void {
        const s = this.impostazioni;
        if (!s || this.larghezza === 0 || this.altezza === 0) return;
        const area = this.larghezza * this.altezza;
        const volute = Math.round(s.densita * area / 1_000_000);
        const obiettivo = Math.min(PARTICELLE_MAX, Math.max(PARTICELLE_MIN, volute));
        const attive = this.particelle.filter(p => !p.uscita);
        for (let i = obiettivo; i < attive.length; i++) attive[i].uscita = true;
        const raggio = this.raggioMassimo();
        // Quanto i grandi si allungano: niente per i granelli, fino a ALLUNGAMENTO_MAX per gli sbuffi.
        const quotaSbuffo = Math.min(1, Math.max(0, (raggio - RAGGIO_SBUFFO) / (RAGGIO_SBUFFO * 3)));
        for (let i = attive.length; i < obiettivo; i++) {
            const profondita = this.caso();
            this.particelle.push({
                x: this.caso() * this.larghezza,
                y: this.caso() * this.altezza,
                raggio: 1 + (0.25 + 0.75 * profondita) * (raggio - 1),
                velocita: s.velocita * (0.35 + 0.65 * profondita),
                direzione: this.caso() * Math.PI * 2,
                fase: this.caso() * Math.PI * 2,
                profondita,
                variante: Math.floor(this.caso() * SPRITE_VARIANTI),
                // Solo le grandi (vicine) si allungano in scia: una piccola allungata sembra una scheggia.
                allungamento: 1 + quotaSbuffo * profondita * profondita * (ALLUNGAMENTO_MAX - 1) * (0.5 + 0.5 * this.caso()),
                inclinazione: (this.caso() - 0.5) * 0.6 * quotaSbuffo * profondita,
                vita: dissolvi ? 0 : 1,
                uscita: false,
            });
        }
        // Dalle lontane alle vicine: le vicine si disegnano sopra. Si ordina qui, non a ogni fotogramma.
        this.particelle.sort((a, b) => a.profondita - b.profondita);
        // Quante si sovrappongono in media in un punto: l'area delle attive sull'area dello schermo.
        const copertura = this.particelle.filter(p => !p.uscita)
            .reduce((somma, p) => somma + Math.PI * p.raggio * p.raggio * p.allungamento * 0.35, 0) / area;
        this.quotaAlfa = 1 / Math.max(1, copertura);
    }

    /** Gli sbuffi, disegnati una volta alla misura più grande: le particelle li copiano rimpiccioliti e ruotati. Un granello
     *  (raggio piccolo) è un lobo solo, tondo; uno sbuffo è un grappolo di lobi sfumati, diverso per variante ma sempre lo
     *  stesso da una volta all'altra (il caso è fisso per variante). */
    private creaSprite(): HTMLCanvasElement[] {
        const maggiore = Math.max(this.raggioMassimo(), ...this.particelle.map(p => p.raggio));
        const lato = Math.min(1024, Math.max(16, Math.ceil(maggiore * 2 * this.scala)));
        const lobi = maggiore >= RAGGIO_SBUFFO ? LOBI : 1;
        const sbuffi = Array.from({ length: SPRITE_VARIANTI }, (_, variante) => this.creaSbuffo(lato, lobi, casoFisso(variante + 1)));
        // In fondo il granello tondo, per le particelle che sul canvas sono troppo piccole per i lobi (`LOBI_MIN_PX`).
        return lobi === 1 ? sbuffi : [...sbuffi, this.creaSbuffo(Math.min(lato, LOBI_MIN_PX * 4), 1, casoFisso(0))];
    }

    private creaSbuffo(lato: number, lobi: number, caso: () => number): HTMLCanvasElement {
        const sprite = this.canvas.ownerDocument.createElement('canvas');
        sprite.width = sprite.height = lato;
        const g = sprite.getContext('2d');
        if (!g) return sprite;
        const { r, g: verde, b } = this.colore;
        const R = lato / 2;
        // Lobi che si sovrappongono: insieme arrivano quasi pieni al centro, e il bordo resta irregolare.
        g.globalAlpha = lobi === 1 ? 1 : 0.3;
        for (let i = 0; i < lobi; i++) {
            const distanza = lobi === 1 ? 0 : R * 0.45 * Math.sqrt(caso());
            const angolo = caso() * Math.PI * 2;
            const cx = R + Math.cos(angolo) * distanza;
            const cy = R + Math.sin(angolo) * distanza;
            const raggio = Math.min(R - distanza, R * (lobi === 1 ? 1 : 0.4 + 0.25 * caso()));
            const gradiente = g.createRadialGradient(cx, cy, 0, cx, cy, raggio);
            for (const [punto, opacita] of SFUMATURA) gradiente.addColorStop(punto, `rgba(${r},${verde},${b},${opacita})`);
            g.fillStyle = gradiente;
            g.fillRect(0, 0, lato, lato);
        }
        return sprite;
    }
}

/** L'opacità di una particella perché `1 / quota` particelle sovrapposte arrivino insieme a `presenza`:
 *  1 − (1 − a)^n = presenza. Con una copertura sotto 1 (granelli che non si toccano) ognuna vale la presenza. */
function alfaParticella(presenza: number, quota: number): number {
    return 1 - Math.pow(1 - Math.min(presenza, 0.999), quota);
}

/** Un caso ripetibile (mulberry32): lo stesso seme dà gli stessi sbuffi a ogni avvio. */
function casoFisso(seme: number): () => number {
    let a = seme * 0x9e3779b9;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function sameColore(a: ColoreRgba, b: ColoreRgba): boolean {
    return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
}

/** `rgb(1, 2, 3)` / `rgba(1, 2, 3, 0.5)` / `color(srgb 0.1 0.2 0.3 / 0.5)` (come `getComputedStyle` scrive un colore) → canali,
 *  o `null` se la stringa non è riconosciuta. */
export function parseColoreCss(valore: string): ColoreRgba | null {
    const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(valore.trim());
    if (rgb) return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: alfa(rgb[4]) };
    const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(valore.trim());
    if (srgb) return { r: Math.round(+srgb[1] * 255), g: Math.round(+srgb[2] * 255), b: Math.round(+srgb[3] * 255), a: alfa(srgb[4]) };
    return null;
}

function alfa(valore: string | undefined): number {
    if (valore === undefined) return 1;
    return valore.endsWith('%') ? parseFloat(valore) / 100 : parseFloat(valore);
}
