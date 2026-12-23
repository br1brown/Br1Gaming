// Burocrazia — motore di gioco (città isometrica su Phaser).
//
// Adattato dal sorgente standalone "La Pratica". Simulazione e regole restano imperative e nostre
// (città, traffico, percorso, sportelli, orologio); il DISEGNO e il loop sono di Phaser 3 (WebGL con
// ripiego Canvas2D): suolo statico disegnato una volta, oggetti come immagini ordinate per profondità,
// camera con zoom. Tutto ciò che era DOM o testo cablato resta fuori dal motore:
//   • il motore riceve il canvas e comunica lo stato della UI al componente tramite `hooks`, che li
//     mappa su signal Angular (clock, obiettivo, coach, modali).
//   • niente stringhe in chiaro: i testi passano da `t()` (TranslateService).
//   • niente input listener globali né input di Phaser: il componente inoltra tastiera/puntatore.
//   • Phaser si carica con un import dinamico: fuori dal bundle iniziale e mai eseguito lato server.
//   • la stessa partita si può guardare dalla strada (`setStreet`): cambiano solo il disegno (burocrazia.street.ts),
//     la direzione dei comandi (avanti è dove si guarda) e la mira; traffico e regole sono gli stessi.

import { BLOCKS, JUNCTIONS, STREETS } from './burocrazia.quartiere';
import { FOGLI } from './burocrazia.sprites';
import { Traffic, type Car, type Driving, type Leg, type Vec } from './burocrazia.traffic';
import { createRain, type Rain } from './burocrazia.rain';
import type { Ground, Placed, StreetView } from './burocrazia.street';
import { createDaylight, type Daylight } from '../../core/services/daylight';
import type * as PhaserT from 'phaser';
import { addSheet, hardwareWebGL, loadPhaser, loadSheet, type Sheet } from '../../core/services/phaser-loader';
import type { Modulistica } from '../../core/dto/modulistica.dto';

// ─── tipi condivisi col componente ──────────────────────────────────────────
export type ClockTone = 'none' | 'warn' | 'crit';
export type ServeTone = 'normal' | 'muted' | 'amber' | 'red' | 'green' | 'gold';
export type CoachPulse = 'joy' | 'act' | null;

/** `turn`: svolta in radianti, + = destra, 0 = dritto. */
/** `off`: lo sportello è a due passi, conviene scendere. */
export interface SignData { turn: number; tone: 'good' | 'wrong'; text: string; off: boolean; }
export interface PratData { item: string; nextOffice: string | null; stamps: number; total: number; }
export interface CoachData { label: string; text: string; pulse: CoachPulse; }
export interface ServeLine { text: string; tone: ServeTone; }
export interface ServeData { header: string; office: string; lines: ServeLine[]; cost: string; next: string; }
export interface ResultRecap { label: string; value: string; }
export interface ResultData { won: boolean; title: string; time: string; flavor: string; recap: ResultRecap[]; giro: string; }
export interface IntroOption { label: string; stamps: string; }
export interface IntroData { question: string; body: string; options: IntroOption[]; }
export interface WelcomeData { title: string; lines: string[]; cta: string; }

/**
 * Istantanea di una partita in corso, salvata nei cookie a ogni timbro per poterla riprendere.
 * Cattura solo lo stato logico della pratica (non la simulazione live: alla ripresa il giocatore
 * riparte da casa, le auto si rigenerano), abbastanza per restituire timbri, coda e orario.
 */
export interface SavedRun {
    item: string;          // pratica scelta (l'oggetto del permesso, generato: si salva il testo)
    queue: number[];       // uffici ancora da fare (il primo è il prossimo)
    served: number[];      // uffici già timbrati
    stamps: number;        // timbri ottenuti
    total: number;         // timbri totali della pratica
    clockMin: number;      // orario corrente (minuti dalla mezzanotte)
    bounceFlag: Record<number, boolean>;
    bounceCount: number;
    homeFlag?: Record<number, boolean>;   // uffici che ti hanno già rimandato a casa (anti-loop); opzionale per retro-compatibilità
    homeCount?: number;
    hops: number;          // auto prese (per il recap finale)
    ridingMin: number;
    footMin: number;
    queueMin: number;
    routeLog: number[];    // ordine degli uffici timbrati (per il recap "il giro")
}

/** Colori del canvas legati al sito: sfondo e accenti dalle CSS var del tema. Quelli della città stanno in `CITY`. */
export interface Palette {
    void: string;          // sfondo mappa = --bs-body-bg (dissolve nella pagina)
    surfaceOffice: string; // ufficio che non è la meta
    surfaceDone: string;   // ufficio già timbrato
    go: string;            // «salta qui»: il verde del pulsante SALTA (`btn-fosforo`)
    warning: string; info: string; success: string; danger: string;  // accenti semantici Bootstrap
    mutedText: string;     // --bs-secondary-color
    body: string;          // --bs-body-color
}

export interface GameHooks {
    t: (key: string, ...args: unknown[]) => string;
    /** Risolve un id del mapping asset in URL (AssetService.getUrl) — usato per gli sfx. */
    assetUrl: (id: string) => string;
    onClock: (text: string, tone: ClockTone, hourDeg: number, minDeg: number) => void;
    onFlash: () => void;
    onLand: () => void;
    onPrat: (data: PratData | null) => void;
    onCoach: (data: CoachData | null, showStart: boolean, startPulse: boolean) => void;
    onAct: (label: string, dim: boolean, ariaLabel: string, riding: boolean) => void;
    /** Il cartello in alto: dove va l'auto su cui sei; null = niente cartello. */
    onSign: (data: SignData | null) => void;
    onServe: (data: ServeData | null) => void;
    onResult: (data: ResultData | null) => void;
    onIntro: (data: IntroData | null) => void;
    /** Schermata iniziale di micro-contesto (cos'è il gioco / l'obiettivo); null = chiusa. */
    onWelcome: (data: WelcomeData | null) => void;
    /** Tutorial già completato? (persistito dal componente via il servizio cookie del framework). */
    tutorialDone: () => boolean;
    /** Notifica che il tutorial è stato completato (il componente lo salva nei cookie). */
    onTutorialDone: () => void;
    /** Notifica lo stato di pausa utente (il componente apre/chiude la finestra "In pausa"). */
    onPause: (paused: boolean) => void;
    /** Zoom mappa salvato dalla sessione precedente (cookie), o null se mai impostato. */
    savedZoom: () => number | null;
    /** Notifica il nuovo livello di zoom scelto dall'utente (il componente lo salva nei cookie). */
    onZoom: (zoom: number) => void;
    /** Il device è risultato troppo lento: la grafica è stata alleggerita → avvisa l'utente (una volta). */
    onPerfNotice: () => void;
    /** I nomi generati per una partita nuova; `null` se il server non risponde (l'avviso lo dà il componente). */
    modulistica: () => Promise<Modulistica | null>;
    /** Partita in corso salvata in precedenza (cookie), o null. Letta all'avvio per riprenderla. */
    savedRun: () => SavedRun | null;
    /** Salva lo stato della partita (il componente lo scrive nei cookie). Chiamato a ogni timbro. */
    onRunSave: (run: SavedRun) => void;
    /** La partita è finita o abbandonata: cancella lo stato salvato (il componente rimuove il cookie). */
    onRunClear: () => void;
    /** Una partita salvata è stata ripresa (il componente può avvisare l'utente). */
    onResumed: () => void;
    /** La vista dalla strada si è chiusa da sola: la scheda grafica non la regge più. */
    onStreetLost: () => void;
}
/** I due canvas della vista dalla strada: la città in 3D e, sopra, scritte e segni. */
export interface StreetCanvases { scene: HTMLCanvasElement; signs: HTMLCanvasElement; }

export interface GameController {
    resize(): void;
    /** Altezza coperta dalle scritte in alto: la vista si centra nello spazio che resta sotto. */
    setTopInset(px: number): void;
    setPalette(p: Palette): void;
    /** Riduce/azzera le animazioni del canvas (da matchMedia('prefers-reduced-motion'), vedi il componente). */
    setReduceMotion(v: boolean): void;
    /** Moltiplica lo zoom mappa (es. 1.1 = avvicina, 0.9 = allontana), con clamp ai limiti. */
    zoomBy(factor: number): void;
    /** Sposta la vista di (dx, dy) px CSS; dopo un attimo torna da sola sul giocatore. */
    panBy(dx: number, dy: number): void;
    /** Gira la vista di un quarto: 1 in un verso, -1 nell'altro. */
    rotate(step: 1 | -1): void;
    /** Riporta subito la vista sul giocatore. */
    recenter(): void;
    /** Passa alla vista dalla strada o torna alla mappa; false = qui la prima persona non può partire. */
    setStreet(on: boolean): Promise<boolean>;
    doAction(): void;
    /** Scendi dall'auto e prosegui a piedi. */
    stepOff(): void;
    /** Tocco o click in (x, y), px CSS della mappa: true se ha scelto una strada. */
    tapMap(x: number, y: number): boolean;
    /** C'è qualcosa da cliccare in (x, y)? */
    canTap(x: number, y: number): boolean;
    confirmStart(): void;
    choosePratica(index: number): void;
    dismissServe(): void;
    dismissWelcome(): void;
    restart(): void;
    keydown(e: KeyboardEvent): void;
    keyup(e: KeyboardEvent): void;
    setJoy(x: number, y: number): void;
    clearJoy(): void;
    toggleMute(): boolean;
    isMuted(): boolean;
    togglePause(): void;
    dropInputs(): void;
    dispose(): void;
}

// ─── tipi interni ────────────────────────────────────────────────────────────
interface OfficeGeom { n: number; bx: number; by: number; dx: number; dy: number; }
interface Building { cx: number; cy: number; s: number; sc: number; type: string; }
interface Pond { x: number; y: number; r: number; }
interface Prop { kind: 'tree' | 'bed' | 'lamp'; x: number; y: number; seed: number; }
interface Player { x: number; y: number; riding: Car | null; }
interface FloatTxt { text: string; color: string; x: number; y: number; born: number; }
interface Ring { x: number; y: number; born: number; }
interface OfficeEvent { idx: number; m: number; shortcut?: boolean; closed?: boolean; }
interface Pratica { item: string; q: number[]; }

export function createBurocraziaGame(canvas: HTMLCanvasElement, stageEl: HTMLElement, hooks: GameHooks, streetEls: StreetCanvases): GameController {
    const t = hooks.t;

    // ───────── TUNING — manopole di bilanciamento (tutto ciò che si ritocca a mano sta QUI) ─────────
    // Struttura/vista (COLS·ROWS, zoom, orari) e i valori DERIVATI restano vicino al loro uso; qui solo
    // gli scalari di gameplay che si toccano per bilanciare. I `const` più sotto ne leggono i valori.
    const TUNING = {
        carSpeed: 140,             // velocità base auto (poi × fattore per tipo)
        carScale: 0.85,            // dimensione sprite auto
        // Ogni carrozzeria guida a modo suo, così dalla forma si sa cosa aspettarsi (campi: Driving, `top` × carSpeed).
        driving: {
            truck: { top: 0.62, acc: 50, gap: 34, bend: 0.6, straight: 0.85, weave: false },
            minivan: { top: 0.78, acc: 75, gap: 26, bend: 0.65, straight: 0.6, weave: false },
            sedan: { top: 0.9, acc: 100, gap: 16, bend: 0.75, straight: 0.45, weave: false },
            citycar: { top: 0.98, acc: 150, gap: 8, bend: 0.9, straight: 0.15, weave: true },
            coupe: { top: 1.25, acc: 190, gap: 4, bend: 0.75, straight: 0.4, weave: true },
        } as Record<string, Driving>,
        // un acquazzone a partita: quanto dura e quanto ci mette ad arrivare e a smettere (minuti dell'orologio), volume
        rain: { last: 100, fade: 9, volume: 0.5 },
        trailAlpha: 0.55,          // riga gialla: si vede la strada sotto, così non sembra segnaletica
        // motori: quante auto si sentono insieme, a che distanza dimezzano e a quale spariscono (unità), volume, timbro
        engines: { voices: 5, near: 85, far: 420, volume: 0.36, own: 45, pitch: { truck: 0.62, minivan: 0.82, sedan: 1, citycar: 1.22, coupe: 1.42 } as Record<string, number> },
        brake: 260,                // frenata comoda (unità/s²)
        walkSpeed: 47,             // a piedi: lento apposta
        footTime: 3.8,             // camminando l'orologio corre: due isolati convengono, tutto il giro no
        lanes: 2, laneOff: 15, laneGap: 26, carHalf: 12, sidewalkW: 10,   // geometria carreggiata → larghezza strada
        turnLen: 52,               // quanto prima dell'incrocio comincia la curva (unità di mondo)
        roundaboutCount: 2,        // quanti incroci a 4 vie diventano mini-rotonde (0 = disattiva)
        roundaboutIsland: 30,      // raggio (world) dell'isola centrale della rotonda
        crashes: 2, crashTime: 30, // incidenti a partita e secondi prima che li sgomberino
        cruise: 1.4,               // in auto, quando non c'è niente da decidere, il mondo va più svelto: meno attese (l'orologio corre con lui)
        yourTurn: 0.45,            // quando c'è da saltare il mondo va a questa velocità: si sceglie con calma, niente riflessi
        hopAir: 0.62,              // salto visto in prima persona: secondi in aria (il mondo intanto rallenta)
        hopReach: 145,             // salto: distanza massima dell'auto (unità di mondo): la corsia accanto o l'auto davanti, mai oltre un palazzo
        minPerSec: 0.8,            // orologio: minuti di gioco per ogni secondo di strada
        strayChance: 0.3,          // quante volte l'auto su cui sei, a un incrocio, prende la strada sbagliata: più alto = si salta più spesso
        lureMax: 1, lureSigma: 4.5, ringKeep: 1, crowdMax: 28,                       // richiamo del traffico verso il giocatore
        carMin: 74, carGrow: 16, carCap: 92,                          // auto: base, crescita verso la chiusura, tetto
        perfSlowMs: 42,            // tempo-frame (ms) oltre cui il device è "lento" comunque (~24fps)
        perfBusyMs: 14,            // lavoro per frame (ms) oltre cui è lento già sotto i 33fps: 30fps fissi e scarichi sono solo risparmio energetico
        perfSustainMs: 3000,       // durata della lentezza prima di passare in lite
        perfLiteScale: 0.5,        // quanto ridurre le auto in lite
    };

    // Accessibilità — rispetta prefers-reduced-motion: sul canvas niente lampeggi, niente
    // pulsazioni "elastiche" e camera che insegue di scatto invece che con inerzia. Il valore
    // NON lo leggiamo qui: lo spinge il componente via setReduceMotion() dal proprio signal
    // reattivo su matchMedia('prefers-reduced-motion') (convenzione del framework per i componenti canvas).
    let reduceMotion = false;

    // Palette corrente: default scuro, sovrascritta da setPalette() col tema reale del sito.
    let pal: Palette = {
        void: '#080B12', surfaceOffice: '#5a6a80', surfaceDone: '#3a4658',
        go: '#39ff14', warning: '#FFD23F', info: '#38E1C6', success: '#9CE37D', danger: '#FF6B6B', mutedText: '#9aa6b8', body: '#C9D3E1',
    };
    // La sera segue l'orologio del gioco, non il tema del sito: cala nelle ultime due ore e mezza e nell'ultima si accendono
    // le luci. Il suolo ha colori suoi, intonati ai palazzi.
    const CITY = { ground: '#8fbf72', park: '#7cb35f', sidewalk: '#cfc8bb', road: '#666d7a', island: '#7fb552', water: '#6db7dd' };
    const EVENING_MIN = 150;
    const HOME_SCALE = 1.2;           // casa del giocatore: un filo più grande dello sprite, deve leggersi fra i palazzi (che hanno la scala del proprio riquadro, vedi generateCity)

    // ---- sprite: fogli di fotogrammi resi in Blender (frontend/blender/README.md) ----
    // Auto e uffici arrivano grigi più una sagoma `.tinta` delle parti colorate: il colore si applica qui una volta
    // sola, su un canvas. (Il tint di Phaser moltiplicherebbe anche vetri e fari, e Canvas2D lo ignora.)
    const SHEET_ROAD = 'buro.foglio.strada', SHEET_CARS = 'buro.foglio.auto', SHEET_MAN = 'buro.foglio.omino', SHEET_CITY = 'buro.foglio.giorno', SHEET_LIGHTS = 'buro.foglio.luci';
    /** Palazzi: tipo → semilato in unità del mondo, lo stesso `s` di `blender/burocrazia_palazzi.py`. */
    const BUILDINGS: Readonly<Record<string, number>> = { a: 32, b: 34, c: 34, d: 30, e: 34, f: 33, g: 34, h: 34 };
    const BUILDING_TYPES = Object.keys(BUILDINGS);
    /** Dove si sta in piedi su ogni auto: altezza del tetto (px a ZOOM_BASE) e quanto sta indietro il suo centro. */
    const ROOF: Readonly<Record<string, { h: number; back: number }>> = {
        sedan: { h: 18.8, back: 2.5 }, citycar: { h: 21, back: 4 }, coupe: { h: 16, back: 3 }, minivan: { h: 23, back: 6 }, truck: { h: 28, back: 7.5 },
    };
    const CAR_TYPES = Object.keys(ROOF);
    /** Fotogramma da disegnare; `res` = suoi pixel per px di gioco (a ZOOM_BASE). */
    interface Spr { key: string; frame: string; res: number; }
    function spr(sheet: string, frame: string): Spr | null {
        const f = FOGLI[sheet][frame];
        return f && scene?.textures.exists(sheet) ? { key: sheet, frame, res: f[6] } : null;
    }
    /** Registra (una volta) un canvas con i fotogrammi `names` colorati di `css`, ridotti di `k`. */
    function tinted(sheet: string, key: string, names: readonly string[], css: string, k: number, width: number): string | null {
        if (!scene?.textures.exists(sheet)) return null;
        if (scene.textures.exists(key)) return key;
        const src = scene.textures.get(sheet).getSourceImage() as unknown as CanvasImageSource;
        const cells: { name: string; x: number; y: number; w: number; h: number }[] = [];
        let x = 0, y = 0, row = 0;
        for (const name of names) {
            const [, , fw, fh] = FOGLI[sheet][name], w = Math.ceil(fw * k), h = Math.ceil(fh * k);
            if (x + w > width) { x = 0; y += row + 2; row = 0; }
            cells.push({ name, x, y, w, h });
            x += w + 2; row = Math.max(row, h);
        }
        const off = document.createElement('canvas'), tint = document.createElement('canvas');
        off.width = tint.width = width; off.height = tint.height = 2 ** Math.ceil(Math.log2(y + row));   // potenza di due: vuole le mipmap
        const c = off.getContext('2d'), m = tint.getContext('2d');
        if (!c || !m) return null;
        const paint = (ctx: CanvasRenderingContext2D, suffix: string): void => {
            for (const cell of cells) {
                const [sx, sy, sw, sh, ax, ay] = FOGLI[sheet][cell.name + suffix], base = FOGLI[sheet][cell.name];
                ctx.drawImage(src, sx, sy, sw, sh, cell.x + (base[4] - ax) * k, cell.y + (base[5] - ay) * k, sw * k, sh * k);
            }
        };
        paint(c, ''); paint(m, '.tinta');
        m.globalCompositeOperation = 'multiply'; m.fillStyle = css; m.fillRect(0, 0, width, tint.height);
        m.globalCompositeOperation = 'destination-in';
        // una sagoma alla volta cancellerebbe le altre: prima si riuniscono su un canvas loro
        const mask = document.createElement('canvas'); mask.width = width; mask.height = tint.height;
        const mc = mask.getContext('2d');
        if (!mc) return null;
        paint(mc, '.tinta'); m.drawImage(mask, 0, 0);
        c.drawImage(tint, 0, 0);
        const tex = scene.textures.addCanvas(key, off);
        for (const cell of cells) {
            const f = tex?.add(cell.name, 0, cell.x, cell.y, cell.w, cell.h), [, , fw, fh, ax, ay] = FOGLI[sheet][cell.name];
            if (f) { f.customPivot = true; f.pivotX = ax / fw; f.pivotY = ay / fh; }
        }
        return key;
    }
    const CAR_K = 0.9, CAR_VIEWS = 16;   // auto: un fotogramma ogni 22,5°, le strade piegano e la vista gira
    const CAR_FRAMES = CAR_TYPES.flatMap(type => Array.from({ length: CAR_VIEWS }, (_, d) => `auto.${type}.${d}`));
    function carSpr(c: Car): Spr | null {
        const key = tinted(SHEET_CARS, 'buro.auto.' + c.ci, CAR_FRAMES, c.color, CAR_K, 1024), frame = `auto.${CAR_TYPES[c.ti]}.${carDir(c)}`;
        return key ? { key, frame, res: FOGLI[SHEET_CARS][frame][6] * CAR_K } : null;
    }
    function officeSpr(css: string): Spr | null {
        const key = tinted(SHEET_ROAD, 'buro.ufficio.' + css, ['ufficio.sede'], css, 1, 256);
        return key ? { key, frame: 'ufficio.sede', res: FOGLI[SHEET_ROAD]['ufficio.sede'][6] } : null;
    }
    /** Le finestre accese arrivano a gioco avviato: servono solo verso sera. */
    async function fetchLights(): Promise<void> {
        const sheet = await loadSheet(SHEET_LIGHTS, hooks.assetUrl(SHEET_LIGHTS));
        if (scene && !disposed) addSheet(scene.textures, sheet, FOGLI[SHEET_LIGHTS]);
    }
    const carDir = (c: Car): number => (Math.round(Math.atan2(c.uy, c.ux) / (Math.PI / 8)) + CAR_VIEWS + view * 4) % CAR_VIEWS;
    /** Verso dell'omino: 0 = +y (giù a sinistra), poi a passi di 45° verso +x. */
    const heading = (dx: number, dy: number): number => { const v = turn(dx, dy, view); return (Math.round(Math.atan2(v.x, v.y) / (Math.PI / 4)) + 8) % 8; };
    /** Punto del tetto su cui si sta. */
    const seat = (c: Car): { x: number; y: number; h: number } => { const r = ROOF[CAR_TYPES[c.ti]]; return { x: c.x - c.ux * r.back, y: c.y - c.uy * r.back, h: r.h }; };

    // ---- audio ----  ogni voce è un ID del mapping asset (src/assets/mapping.json),
    // risolto come le immagini via AssetService → niente file inline. Vuoto = muto: il
    // gioco gira lo stesso. Per attivare un suono: aggiungi il file in src/assets/files,
    // mappalo (es. "burocrazia.stamp": "burocrazia/stamp.mp3") e metti qui l'id.
    const SOUND_SRC: Record<string, string> = {
        board: 'buro.sfx.board',       // SALI: salita a piedi su un'auto
        jump: 'buro.sfx.jump',         // SALTA: da auto ad auto
        dismount: 'buro.sfx.dismount', // arrivo a casa
        stamp: 'buro.sfx.stamp',       // timbro ottenuto
        bounce: 'buro.sfx.bounce',     // rimbalzato indietro
        closed: 'buro.sfx.closed',     // sportello chiuso
        shortcut: 'buro.sfx.shortcut', // scorciatoia concessa
        win: 'buro.sfx.win',           // permesso ottenuto
        lose: 'buro.sfx.lose',         // tempo scaduto
        warn: 'buro.sfx.warn',         // scatta l'ultima ora
    };
    /** Un'auto vicina, sentita da chi gioca: distanza, lato (-1 sinistra, 1 destra), regime (0 ferma, 1 a tutta) e timbro del motore. */
    interface Heard { car: Car; dist: number; side: number; rev: number; pitch: number; }
    interface Voice { src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; car: Car | null; freeAt: number; }
    const Sound = (() => {
        let ac: AudioContext | null = null, gSfx: GainNode | null = null, gCars: GainNode | null = null, gRain: GainNode | null = null, voices: Voice[] = [], drizzle: AudioBufferSourceNode | null = null, muted = false;
        // Pausa di gioco (ESC/pulsante): sospende l'INTERO contesto audio (motori inclusi) e
        // impedisce a unlock() di riattivarlo finché dura la pausa (ESC richiama unlock()).
        let paused = false;
        const buf: Record<string, AudioBuffer> = {};
        async function dec(name: string, id: string): Promise<void> {
            if (!id || !ac) return;
            try { const r = await fetch(hooks.assetUrl(id)); const ab = await r.arrayBuffer(); buf[name] = await ac.decodeAudioData(ab); } catch { /* asset assente o non valido: resta in silenzio */ }
        }
        /** Il motore: un secondo che si ripete senza stacchi (solo frequenze intere), scoppi bassi più il fruscio delle gomme. Nessun file da scaricare. */
        function engineLoop(ctx: AudioContext): AudioBuffer {
            const rate = 22050, b = ctx.createBuffer(1, rate, rate), d = b.getChannelData(0), wave = (hz: number, k: number): void => {
                const at = Math.random() * 2 * Math.PI, w = 2 * Math.PI * hz / rate; for (let i = 0; i < rate; i++) d[i] += Math.sin(at + w * i) * k;
            };
            for (let n = 1; n <= 14; n++) wave(44 * n, 0.5 / n ** 0.9);
            for (let n = 0; n < 26; n++) wave(Math.round(150 + Math.random() * 900), 0.035);
            for (let i = 0; i < rate; i++) d[i] *= 0.8 + 0.2 * Math.sin(2 * Math.PI * 22 * i / rate);
            let top = 0; for (const x of d) top = Math.max(top, Math.abs(x));
            for (let i = 0; i < rate; i++) d[i] /= top;
            return b;
        }
        function startCars(ctx: AudioContext, out: GainNode): void {
            const loop = engineLoop(ctx);
            voices = Array.from({ length: TUNING.engines.voices }, () => {
                const src = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
                src.buffer = loop; src.loop = true; gain.gain.value = 0; src.connect(gain).connect(pan).connect(out); src.start(0, Math.random());
                return { src, gain, pan, car: null, freeAt: 0 };
            });
        }
        /** Lo scroscio: fruscio filtrato, con sopra il ticchettio delle gocce vicine. Passa dallo stesso volume dei motori, quindi tace con loro. */
        function startRain(ctx: AudioContext, out: GainNode): void {
            const rate = 22050, len = rate * 3, b = ctx.createBuffer(1, len, rate), d = b.getChannelData(0);
            for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.3;
            for (let n = 0; n < 130; n++) { const at = Math.floor(Math.random() * len), hz = 900 + Math.random() * 2600, k = 0.15 + Math.random() * 0.5; for (let i = 0; i < 260; i++) d[(at + i) % len] += Math.sin(i * hz * 2 * Math.PI / rate) * Math.exp(-i / 45) * k; }
            const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
            low.type = 'lowpass'; low.frequency.value = 5200; high.type = 'highpass'; high.frequency.value = 500;
            drizzle = ctx.createBufferSource(); drizzle.buffer = b; drizzle.loop = true; gRain = ctx.createGain(); gRain.gain.value = 0;
            drizzle.connect(high).connect(low).connect(gRain).connect(out); drizzle.start();
        }
        function rain(k: number): void { if (ac && gRain && ac.state === 'running') gRain.gain.setTargetAtTime(k * TUNING.rain.volume, ac.currentTime, 0.25); }
        /** I motori delle auto più vicine: più lontane, più piano. Va richiamata di continuo: se smette (scheda nascosta) sfumano da soli. */
        function engines(heard: readonly Heard[], on: boolean): void {
            if (!ac || !gCars || ac.state !== 'running') return;
            const at = ac.currentTime, { near, far, volume } = TUNING.engines;
            gCars.gain.cancelScheduledValues(at); gCars.gain.setTargetAtTime(on && !muted ? volume : 0, at, 0.1); gCars.gain.setTargetAtTime(0, at + 0.6, 0.1);
            for (const v of voices) if (v.car && !heard.some(h => h.car === v.car)) { v.car = null; v.freeAt = at + 0.4; v.gain.gain.setTargetAtTime(0, at, 0.08); }
            for (const h of heard) {
                let v = voices.find(x => x.car === h.car); const fresh = !v;
                v ??= voices.find(x => !x.car && x.freeAt <= at); if (!v) continue;
                v.car = h.car; const soft = fresh ? 0.001 : 0.12, edge = clamp(1 - h.dist / far, 0, 1);
                v.src.playbackRate.setTargetAtTime(h.pitch * (0.75 + h.rev * 0.75), at, soft); v.pan.pan.setTargetAtTime(clamp(h.side, -1, 1) * 0.8, at, soft);
                v.gain.gain.setTargetAtTime(edge / (1 + (h.dist / near) ** 2) * (0.45 + h.rev * 0.55), at, 0.12);
            }
        }
        function unlock(): void {                                    // va chiamato dentro un gesto (tap): sblocca l'audio su mobile
            if (ac) { if (ac.state === 'suspended' && !paused) void ac.resume(); return; }   // in pausa NON riattivare
            const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
                || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!AC) return;
            ac = new AC(); gSfx = ac.createGain(); gCars = ac.createGain(); gSfx.gain.value = 0.9; gCars.gain.value = 0;
            gSfx.connect(ac.destination); gCars.connect(ac.destination); startCars(ac, gCars); startRain(ac, gCars);
            Object.keys(SOUND_SRC).forEach(k => { void dec(k, SOUND_SRC[k]); });
        }
        function play(name: string): void { if (!ac || muted || !gSfx || !buf[name]) return; const s = ac.createBufferSource(); s.buffer = buf[name]; s.connect(gSfx); s.start(); }
        /** Tonfo dei piedi sul tetto. */
        function thud(): void {
            if (!ac || muted || !gSfx) return;
            const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime;
            o.frequency.setValueAtTime(150, at); o.frequency.exponentialRampToValueAtTime(48, at + 0.13);
            g.gain.setValueAtTime(0.7, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
            o.connect(g).connect(gSfx); o.start(at); o.stop(at + 0.22);
        }
        function toggle(): boolean { muted = !muted; if (gSfx) gSfx.gain.value = muted ? 0 : 0.9; return muted; }
        // Pausa/ripresa di gioco: sospende o riprende tutto il grafo audio (motori + effetti). Idempotente.
        function setPaused(p: boolean): void { paused = p; if (!ac) return; if (p) { if (ac.state === 'running') void ac.suspend(); } else if (ac.state === 'suspended') void ac.resume(); }
        // Teardown all'uscita dalla pagina: ferma i motori e CHIUDE il contesto audio. Senza questo
        // il loop continua dopo aver lasciato la pagina e ogni rientro creerebbe un nuovo AudioContext
        // (leak + limite del browser sul numero di contesti).
        function dispose(): void { paused = false; voices.forEach(v => v.src.stop()); voices = []; drizzle?.stop(); drizzle = null; gRain = null; if (ac) { void ac.close().catch(() => { /* già chiuso */ }); ac = null; } gSfx = null; gCars = null; }
        return { unlock, play, thud, engines, rain, toggle, isMuted: (): boolean => muted, setPaused, dispose };
    })();

    // ---- canvas ----
    // Il canvas lo disegna Phaser (WebGL, con ripiego Canvas2D). La risoluzione interna è quella fisica
    // (CSS × dpr): lo ScaleManager lo riporta alla misura CSS con zoom = 1/dpr, la camera moltiplica per dpr.
    let W = 1000, H = 760, dpr = Math.min(window.devicePixelRatio || 1, 2);
    function setupCanvas(): void {
        const d = Math.min(window.devicePixelRatio || 1, 2);
        dpr = d;
        W = Math.max(1, Math.round(stageEl.clientWidth)); H = Math.max(1, Math.round(stageEl.clientHeight));
        if (game?.isBooted) { game.scale.setZoom(1 / dpr); game.scale.resize(Math.round(W * dpr), Math.round(H * dpr)); }
        sizeStreet();
    }
    const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
    const randInt = (n: number): number => Math.floor(Math.random() * n);

    // La città è un quartiere vero semplificato (blender/burocrazia_quartiere.py): incroci numerati, vie fra due incroci,
    // isolati come contorni di incroci. A ogni partita si specchia a caso, così non è sempre la stessa pianta.
    const PAD = 420, NODES = JUNCTIONS.length;
    const worldW = Math.max(...JUNCTIONS.map(j => j[0])) + 2 * PAD, worldH = Math.max(...JUNCTIONS.map(j => j[1])) + 2 * PAD;
    const near: readonly number[][] = JUNCTIONS.map((_, n) => STREETS.filter(e => e.includes(n)).map(e => e[0] === n ? e[1] : e[0]));
    /** Quante vie ci sono fra due incroci: HOP[a][b]. */
    const HOP: readonly number[][] = JUNCTIONS.map((_, from) => {
        const d = Array<number>(NODES).fill(Infinity), q = [from]; d[from] = 0;
        for (const n of q) for (const m of near[n]) if (d[m] === Infinity) { d[m] = d[n] + 1; q.push(m); }
        return d;
    });
    let nodes: Vec[] = [], blocks: number[][] = [], traffic!: Traffic;
    let roundabouts = new Set<number>();
    function layCity(): void {
        const fx = Math.random() < 0.5, fy = Math.random() < 0.5;
        nodes = JUNCTIONS.map(([x, y]) => ({ x: fx ? worldW - PAD - x : PAD + x, y: fy ? worldH - PAD - y : PAD + y }));
        blocks = BLOCKS.map(b => fx === fy ? [...b] : [...b].reverse());
        layTraffic();
    }
    /** Dal nodo a al nodo b: verso (unitario) e lunghezza. */
    const leg = (na: number, nb: number): Leg => traffic.leg(na, nb);
    function layTraffic(): void {
        const { brake, lanes, laneOff, laneGap, turnLen, roundaboutIsland, crashTime } = TUNING;
        traffic = new Traffic({ nodes, near, roundabouts }, {
            driving: CAR_TYPES.map(k => ({ ...TUNING.driving[k], top: TUNING.driving[k].top * TUNING.carSpeed })), brake, lanes, laneOff, laneGap, turnLen,
            island: roundaboutIsland, ring: roundaboutIsland + TUNING.carHalf + 6, clearUp: crashTime,
        });
    }
    /** Il punto della via a-b più vicino a p. */
    function nearestOn(p: Vec, a: Vec, b: Vec): Vec {
        const dx = b.x - a.x, dy = b.y - a.y, u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        return { x: a.x + dx * u, y: a.y + dy * u };
    }
    /** Il quadrato più grande (semilato) centrato in p che non tocca né strada né marciapiede. */
    function room(p: Vec, streets: readonly (readonly number[])[]): number {
        let h = Infinity;
        for (const [a, b] of streets) {
            const q = nearestOn(p, nodes[a], nodes[b]), dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
            h = Math.min(h, (d - ROAD_HALF - SIDEWALK_W - 4) * d / (Math.abs(dx) + Math.abs(dy) || 1));
        }
        return h;
    }
    function inside(p: Vec, q: readonly number[]): boolean {
        let c = false;
        for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
            const a = nodes[q[i]], b = nodes[q[j]];
            if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
        }
        return c;
    }
    const sidesOf = (q: readonly number[]): number[][] => q.map((n, i) => [n, q[(i + 1) % q.length]]);
    interface Spot extends Vec { half: number; }
    /** Punti liberi di un isolato, dal più largo al più stretto. */
    function spotsIn(q: readonly number[]): Spot[] {
        const xs = q.map(n => nodes[n].x), ys = q.map(n => nodes[n].y), x0 = Math.min(...xs), y0 = Math.min(...ys), step = 11, out: Spot[] = [];
        for (let x = x0; x < Math.max(...xs); x += step) for (let y = y0; y < Math.max(...ys); y += step) {
            const p = { x, y }; if (!inside(p, q)) continue;
            const half = room(p, sidesOf(q)); if (half > 6) out.push({ x, y, half });
        }
        return out.sort((a, b) => b.half - a.half);
    }
    let buildings!: Building[], props!: Prop[];
    let ponds: Pond[] = [], squares = new Set<number>(), parks = new Set<number>();   // laghetti; isolati lastricati (piazze) e a prato più verde
    function generateCity(): void {
        layCity();
        const spots = blocks.map(spotsIn), taken = placeOffices(spots);
        buildings = []; props = []; ponds = []; parks = new Set(); squares = new Set();
        const MIN_HALF = 15;
        const tree = (x: number, y: number, j = 0): void => {
            props.push({ kind: Math.random() < 0.87 ? 'tree' : 'bed', x: x + (Math.random() - 0.5) * j, y: y + (Math.random() - 0.5) * j, seed: randInt(1 << 16) });
        };
        /** Riempie i posti liberi: ogni volta il palazzo più grande che ci sta (fino a `cap`), e fra pari il più vicino alla strada. */
        const fill4 = (free: Spot[], cap: () => number, max: number, green: number): void => {
            for (let n = 0; n < max; n++) {
                const c = cap(); let best: Spot | null = null;
                for (const p of free) if (p.half >= MIN_HALF && (!best || Math.min(p.half, c) > Math.min(best.half, c) + 0.5 || (p.half >= c && best.half > p.half))) best = p;
                if (!best) break;
                const { x, y } = best, half = Math.min(best.half, c);
                if (Math.random() < green) tree(x, y, 8);
                else { const type = BUILDING_TYPES[randInt(BUILDING_TYPES.length)], foot = BUILDINGS[type]; buildings.push({ cx: x, cy: y, s: foot, sc: half / foot, type }); }
                for (const p of free) p.half = Math.min(p.half, Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) - half - 4);
            }
            // nei ritagli rimasti, un albero ogni tanto
            for (const p of free) if (p.half > 7 && Math.random() < 0.3) { tree(p.x, p.y); for (const o of free) o.half = Math.min(o.half, Math.hypot(o.x - p.x, o.y - p.y) - 16); }
        };
        blocks.forEach((_, b) => {
            const free = spots[b]; if (!free.length) return;
            const c = { ...free[0] }, office = taken.get(b);
            if (office) {   // l'isolato dell'ufficio: il suo palazzo ha spazio intorno, il resto si riempie di giardino e qualche casa
                for (const p of free) p.half = Math.min(p.half, Math.max(Math.abs(p.x - office.bx), Math.abs(p.y - office.by)) - OFFICE_HALF * 1.2 - 16);
                parks.add(b); fill4(free, () => 26, 4, 0.5); return;
            }
            const r = Math.random();
            if (r < 0.12) {          // PIAZZA: lastricata, un'aiuola in mezzo, alberi e lampioni intorno
                squares.add(b); props.push({ kind: 'bed', x: c.x, y: c.y, seed: randInt(1 << 16) });
                for (const p of free) if (p.half > 8 && p.half < 16 && Math.random() < 0.2) { props.push({ kind: Math.random() < 0.7 ? 'tree' : 'lamp', x: p.x, y: p.y, seed: randInt(1 << 16) }); for (const o of free) if (Math.hypot(o.x - p.x, o.y - p.y) < 36) o.half = 0; }
            } else if (r < 0.26) {   // PARCO, con un laghetto se ci sta
                parks.add(b); const pond = c.half > 34 ? Math.min(c.half * 0.8, 70) : 0; if (pond) ponds.push({ x: c.x, y: c.y, r: pond });
                for (const p of free) if (Math.random() < 0.12 && Math.hypot(p.x - c.x, p.y - c.y) > pond * 1.35) tree(p.x, p.y, 6);
            } else {                 // CASE: palazzi di misura diversa, più o meno fitti
                const big = 24 + Math.random() * 14; fill4(free, () => big * (0.75 + Math.random() * 0.35), 30, r < 0.45 ? 0.35 : 0.08);
            }
        });
        // Attorno al quartiere la città continua: una fascia di palazzi oltre le ultime strade, poi alberi.
        const outer: Spot[] = [];
        for (let x = 40; x < worldW - 40; x += 24) for (let y = 40; y < worldH - 40; y += 24) {
            const p = { x, y }; if (blocks.some(q => inside(p, q))) continue;
            const half = room(p, STREETS); if (half > 14 && half < 290) outer.push({ x, y, half });
        }
        fill4(outer.filter(p => p.half < 200), () => 22 + Math.random() * 14, 150, 0.2);
        for (const p of outer) if (p.half >= 200 && Math.random() < 0.05) tree(p.x, p.y, 20);

        // Lampioni sugli angoli dei marciapiedi: a metà dell'angolo fra due vie vicine.
        nodes.forEach((o, n) => {
            if (Math.random() > 0.6) return;
            const way = near[n].map(m => Math.atan2(nodes[m].y - o.y, nodes[m].x - o.x)).sort((a, b) => a - b), k = randInt(way.length);
            const a = way[k], w = ((way[(k + 1) % way.length] - a) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI, d = (ROAD_HALF + SIDEWALK_W / 2) / Math.max(0.35, Math.sin(Math.min(w, Math.PI) / 2));
            props.push({ kind: 'lamp', x: o.x + Math.cos(a + w / 2) * d, y: o.y + Math.sin(a + w / 2) * d, seed: randInt(1 << 16) });
        });
        // davanti a casa e agli sportelli niente alberi: dalla strada coprirebbero tutta la vista
        const doors = [HOME, ...OFFICES];
        props = props.filter(p => p.kind !== 'tree' || doors.every(o => Math.hypot(p.x - o.dx, p.y - o.dy) > 75));
        // Mini-rotonde: incroci a quattro vie lontani da casa e sportelli.
        const busy = new Set([HOME.n, ...OFFICES.map(o => o.n)]);
        roundabouts = new Set(near.map((_, n) => n).filter(n => near[n].length > 3 && !busy.has(n)).sort(() => Math.random() - 0.5).slice(0, TUNING.roundaboutCount));
        layTraffic();   // le rotonde cambiano le traiettorie
    }

    const ZOOM_BASE = 0.9, ZOOM_MIN = 0.5, ZOOM_MAX = 1.8;   // 0.9 = zoom a cui sono tarati gli sprite
    // La vista gira a quarti di giro attorno al centro della città: `turn` porta un vettore del mondo in quello che si vede.
    // Palazzi e uffici hanno pianta quadrata e luce sempre dallo stesso lato dello schermo: la stessa immagine vale per ogni lato.
    let view = 0;
    const turn = (x: number, y: number, k: number): Vec => k === 1 ? { x: -y, y: x } : k === 2 ? { x: -x, y: -y } : k === 3 ? { x: y, y: -x } : { x, y };
    // Estensione isometrica (coord. raw), centrata: la stessa per ogni vista.
    const RAW_MAX_X = (worldW + worldH) / 2, RAW_MIN_X = -RAW_MAX_X, RAW_MAX_Y = RAW_MAX_X / 2, RAW_MIN_Y = -RAW_MAX_Y;
    /** Profondità di un punto: più è grande, più sta davanti. */
    const depthOf = (x: number, y: number): number => { const v = turn(x - worldW / 2, y - worldH / 2, view); return v.x + v.y; };
    // Zoom che fa entrare TUTTA la mappa nel viewport (vista d'insieme), con un filo di margine ai bordi.
    // Dipende da W/H → si ricalcola al volo (resize compreso). È il limite di zoom-out.
    const fitAllZoom = (): number => Math.min(W / (RAW_MAX_X - RAW_MIN_X), H / (RAW_MAX_Y - RAW_MIN_Y)) * 0.94;
    let zoom = clamp(hooks.savedZoom() ?? 1.05, ZOOM_MIN, ZOOM_MAX);   // ripristina lo zoom salvato (cookie); default ravvicinato e giocabile
    const raw = (x: number, y: number): Vec => { const v = turn(x - worldW / 2, y - worldH / 2, view); return { x: v.x - v.y, y: (v.x + v.y) / 2 }; };
    let camX = 0, camY = 0, topInset = 0;
    const midY = (): number => (H + topInset) / 2;   // centro della parte di mappa libera dalle scritte
    const iso = (x: number, y: number, lift = 0): Vec => { const r = raw(x, y); return { x: r.x * zoom - camX, y: r.y * zoom - camY - lift }; };
    // Tiene la camera dentro i bordi della mappa; se la mappa è più piccola del viewport (zoom-out
    // massimo) la centra, così si vede tutta. Va chiamata dopo ogni spostamento camera e cambio zoom.
    function clampCamera(): void {
        const loX = RAW_MIN_X * zoom, hiX = RAW_MAX_X * zoom;
        camX = (hiX - loX) <= W ? (loX + hiX) / 2 - W / 2 : clamp(camX, loX, hiX - W);
        const loY = RAW_MIN_Y * zoom, hiY = RAW_MAX_Y * zoom;
        camY = (hiY - loY) <= H - topInset ? (loY + hiY) / 2 - midY() : clamp(camY, loY - topInset, hiY - H);
    }
    function centerOn(x: number, y: number): void { const r = raw(x, y); camX = r.x * zoom - W / 2; camY = r.y * zoom - midY(); clampCamera(); }
    // Sguardo spostato con due dita (o col mouse): scarto dal giocatore, in coordinate raw. Resta dov'è mentre si tocca
    // e per un attimo dopo, poi la vista torna da sola sul giocatore.
    const LOOK_MS = 1600;
    const look: Vec = { x: 0, y: 0 };
    let lookUntil = 0;
    // In auto la vista guarda avanti, verso l'incrocio dove si sceglie: le frecce restano sullo schermo anche sul telefono.
    const LEAD = 0.35, lead: Vec = { x: 0, y: 0 };
    function lookBy(dx: number, dy: number): void {
        const r = raw(player.x, player.y);
        camX -= dx; camY -= dy; clampCamera();
        look.x = (camX + W / 2) / zoom - r.x - lead.x; look.y = (camY + midY()) / zoom - r.y - lead.y;
        lookUntil = performance.now() + LOOK_MS;
    }
    function camFollow(x: number, y: number, dt: number): void {
        if (performance.now() > lookUntil) { const f = reduceMotion ? 0 : Math.exp(-dt * 6); look.x *= f; look.y *= f; }
        const r = raw(x, y), c = player.riding, m = c && nodes[c.b], n = m ? raw(m.x, m.y) : r, f = 1 - Math.exp(-dt * 6);
        lead.x += ((n.x - r.x) * LEAD - lead.x) * f; lead.y += ((n.y - r.y) * LEAD - lead.y) * f;
        const tx = (r.x + look.x + lead.x) * zoom - W / 2, ty = (r.y + look.y + lead.y) * zoom - midY(), k = reduceMotion ? 1 : 1 - Math.exp(-dt * 11);
        camX += (tx - camX) * k; camY += (ty - camY) * k; clampCamera();
    }
    /** Un quarto di giro della vista (1 o -1), attorno al giocatore. */
    function rotateView(step: number): void {
        view = (view + step + 4) % 4;
        look.x = look.y = lead.x = lead.y = 0; lookUntil = 0; ring = null; floats = [];
        centerOn(player.x, player.y);
        if (!reduceMotion) scene?.cameras.main.fadeIn(260, 8, 11, 18);
    }
    const onScreen = (p: Vec, m: number): boolean => p.x >= -m && p.x <= W + m && p.y >= -m && p.y <= H + m;
    // Lampeggio temporizzato → luce fissa (sempre acceso) quando si preferisce meno movimento;
    // wob() azzera le piccole oscillazioni sinusoidali (pulse/bob) nello stesso caso.
    const flash = (period: number): boolean => reduceMotion || Math.floor(performance.now() / period) % 2 === 0;
    const wob = (v: number): number => reduceMotion ? 0 : v;

    const CAR_SPEED = TUNING.carSpeed, WALK_SPEED = TUNING.walkSpeed;   // unità di mondo al secondo
    // Strade a più corsie per senso di marcia: le auto si distribuiscono lateralmente invece di
    // accodarsi tutte sulla stessa linea → traffico più scorrevole, più auto a schermo, più spazio
    // per leggerle e saltarci sopra (anche questo è un aiuto all'accessibilità: meno "ingorghi").
    const LANES = TUNING.lanes, LANE_OFF = TUNING.laneOff, LANE_GAP = TUNING.laneGap, CAR_HALF = TUNING.carHalf;   // 2 corsie LARGHE per senso: auto ben distinte, niente sovrapposizione laterale
    // La STRADA si deriva da QUI: l'asfalto copre fino al bordo esterno della corsia più esterna,
    // così le auto stanno sempre sull'asfalto e la carreggiata è larga (città trafficata, edifici secondari).
    const ROAD_HALF = LANE_OFF + (LANES - 1) * LANE_GAP + CAR_HALF;   // semilarghezza asfalto in world
    const SIDEWALK_W = TUNING.sidewalkW;                             // marciapiede per lato (world)
    // Distribuzione del traffico "a campana": la probabilità che un'auto punti verso di te DECADE
    // gaussianamente con la distanza (in passi). Vicino → quasi tutte convergono (flusso costante su
    // cui salire); lontano → la spinta svanisce e le auto vagano libere → la città resta popolata e
    // la densità sfuma con continuità (mondo coerente anche con lo zoom-out). Quelle entro RING_KEEP
    // si scansano dalla tua cella → orbitano a tiro di salto, non si impilano. L'auto cavalcata è esclusa.
    const RING_KEEP = TUNING.ringKeep;
    // niente auto verdi: il verde vuol dire solo «salta qui»
    const carColors = ['#F2B441', '#FF6B6B', '#B084F5', '#5BC0EB', '#EDE6D6', '#F58CC1', '#FF9F5B'];
    const CAR_SCALE = TUNING.carScale;   // auto un filo più piccole: corsie più distinte sulla carreggiata larga
    function makeCar(s: number): Car {
        const ci = s % carColors.length, ti = randInt(CAR_TYPES.length), lane = randInt(LANES), v = CAR_SPEED * TUNING.driving[CAR_TYPES[ti]].top * 0.6;
        const c: Car = { a: 0, b: 0, p: -1, n: null, prog: 0, color: carColors[ci], ci, ti, x: 0, y: 0, ux: 0, uy: 0, lane, lat: lane, v, go: false, wait: 0, polite: 0, stretch: 1, hurt: false };
        for (let tries = 0; tries < 40; tries++) {   // a metà di una via, con posto attorno; se la partita è già avviata, dove non la si vede comparire
            c.a = randInt(NODES); c.b = near[c.a][randInt(near[c.a].length)]; c.prog = 0.3 + Math.random() * 0.2; traffic.place(c);
            if (!cars.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 80) && (tut < 4 || Math.hypot(c.x - player.x, c.y - player.y) > 600)) break;
        }
        return c;
    }
    /** Le vie da prendere arrivando in `at` da `from`: mai indietro. */
    const exits = (from: number, at: number): number[] => near[at].filter(n => n !== from);
    /** Verso dove l'auto sta per girare, o sta girando (>0 destra, <0 sinistra); 0 = va dritta. Accende la banda sulla fiancata. */
    function signalOf(c: Car): number {
        if (c.hurt) return 0;
        if (c.n !== null && isTurn(c.a, c.b, c.n)) return bendOf(c.a, c.b, c.n);
        return c.p >= 0 && c.prog * leg(c.a, c.b).len < TURN_LEN && isTurn(c.p, c.a, c.b) ? bendOf(c.p, c.a, c.b) : 0;
    }
    const bendOf = (from: number, at: number, to: number): number => traffic.bendOf(from, at, to);
    /** La via che continua più dritta. */
    const ahead = (from: number, at: number): number => exits(from, at).reduce((m, n) => Math.abs(bendOf(from, at, n)) < Math.abs(bendOf(from, at, m)) ? n : m);
    /** Serve la freccia: all'incrocio c'è una scelta, e questa non è tirare dritto. */
    const isTurn = (from: number, at: number, to: number): boolean => near[at].length > 2 && (to !== ahead(from, at) || Math.abs(bendOf(from, at, to)) > 0.7);
    const pickOne = (v: readonly number[]): number => v[randInt(v.length)];
    function decide(c: Car, toward: number | null, away = false): number {
        const from = c.a, at = c.b, out = exits(from, at), straight = TUNING.driving[CAR_TYPES[c.ti]].straight;
        if (toward !== null && Math.random() < 1 - straight * 0.4) return out.reduce((m, n) => (away ? HOP[n][toward] > HOP[m][toward] : HOP[n][toward] < HOP[m][toward]) ? n : m);
        return Math.random() < straight ? ahead(from, at) : pickOne(out);
    }
    const TURN_LEN = TUNING.turnLen;   // metà curva prima dell'incrocio, metà dopo
    const RB_ISLAND = TUNING.roundaboutIsland;
    /** L'auto su cui sei va per i fatti suoi: di solito si allontana dalla meta, e non ci entra mai da sola se ha un'altra via. */
    function stray(c: Car): number {
        const next = routeNext.get(c.b);
        if (c === rightCar && next !== undefined && exits(c.a, c.b).includes(next)) { rightCar = null; return next; }   // un salto giusto paga sempre: al primo incrocio va dalla parte della meta
        rightCar = null;
        const here = nodeDist(c.b), out = exits(c.a, c.b), off = out.filter(n => nodeDist(n) > here), side = out.filter(n => nodeDist(n) > 0);
        if (off.length && (here === 1 || Math.random() < TUNING.strayChance)) return pickOne(off);
        return here === 1 && side.length ? pickOne(side) : decide(c, null);
    }
    /** La via che un'auto prenderà dopo l'incrocio `b`: verso il giocatore se è nei paraggi, se no come le viene. */
    function chooseWay(c: Car): number {
        if (c === player.riding && tut >= 4) return stray(c);
        let toward: number | null = null, away = false;
        if (lure !== null && player.riding !== c) {
            const d = HOP[c.b][lure];
            if (!player.riding && d <= RING_KEEP) { toward = lure; away = true; }              // a piedi: troppo vicino → si scansa, orbita e non si impila; in auto il traffico viaggia con te
            else if (crowd >= TUNING.crowdMax) { if (d <= 2) { toward = lure; away = true; } }      // già abbastanza auto intorno: altre farebbero un ingorgo
            else if (Math.random() < TUNING.lureMax * Math.exp(-(d * d) / (2 * TUNING.lureSigma * TUNING.lureSigma))) toward = lure;   // bias gaussiano: forte vicino, svanisce lontano
        }
        return decide(c, toward, away);
    }
    /** Un paio di incidenti a partita, a orari a caso e dove li si vede: chi corre tampona chi va piano. */
    let crashAt: number[] = [], crashSeen = false;
    function planCrashes(): void {
        const left = Math.min(260, CLOSE_MIN - 90 - clockMin), n = TUNING.crashes;
        crashAt = Array.from({ length: n }, (_, i) => clockMin + 20 + (i + Math.random() * 0.7) * left / n); crashSeen = false;
    }
    function runCrashes(): void {
        const seen = (c: Car): boolean => { const d = Math.hypot(c.x - player.x, c.y - player.y); return d > 130 && d < 520 && inSight(c) && (!street || Math.cos(Math.atan2(c.y - player.y, c.x - player.x) - gaze.yaw) > 0.6); };
        if (crashAt.length && clockMin >= crashAt[0] && traffic.provoke(cars, player.riding, seen)) crashAt.shift();
        const k = traffic.crash, on = !!k?.done;
        if (on && !crashSeen && Math.hypot(k.x - player.x, k.y - player.y) < 700) { const p = iso(k.x, k.y, 40); Sound.thud(); addFloat(t('buroFloatCrash'), pal.danger, clamp(p.x, 90, W - 90), clamp(p.y, topInset + 130, H - 220)); }
        crashSeen = on;
    }
    /** Le transenne attorno a un incidente: posizione e verso di ogni pezzo (lungo 23). */
    function fences(): (Vec & { yaw: number })[] {
        const k = traffic.crash; if (!k?.done) return [];
        const yaw = Math.atan2(k.uy, k.ux), at = (f: number, s: number, turn = 0): Vec & { yaw: number } => ({ x: k.x + k.ux * f - k.uy * s, y: k.y + k.uy * f + k.ux * s, yaw: yaw + turn });
        return [...[-36, -12, 12, 36].flatMap(f => [at(f, -13.5), at(f, 13.5)]), at(-49, 0, Math.PI / 2), at(49, 0, Math.PI / 2)];
    }
    function desiredCars(min: number): number { const tt = clamp((min - 540) / 540, 0, 1); return Math.round(TUNING.carMin + tt * TUNING.carGrow); }   // città ampia → più auto per popolarla; cresce verso la chiusura
    function setCarCount(n: number): void { n = Math.min(n, TUNING.carCap); while (cars.length < n) cars.push(makeCar(cars.length)); if (cars.length > n) cars.length = n; }

    function nearestNode(x: number, y: number): number {
        let best = 0, bd = Infinity;
        nodes.forEach((n, k) => { const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < bd) { bd = d; best = k; } });
        return best;
    }
    /** Quante vie mancano allo sportello da un incrocio. */
    const nodeDist = (n: number): number => goalNode === null ? Infinity : HOP[goalNode][n];

    // ---- dati: coordinate fisse, testi via i18n (per indice) ----
    const SPORTELLO = 8, OFFICES: OfficeGeom[] = Array.from({ length: SPORTELLO + 1 }, () => ({ n: 0, bx: 0, by: 0, dx: 0, dy: 0 }));
    const HOME: OfficeGeom = { n: 0, bx: 0, by: 0, dx: 0, dy: 0 };
    /** Casa e sportelli, ognuno in un isolato suo, a 3-4 vie dalla tappa prima: a ogni partita il giro è un altro. */
    function placeOffices(spots: readonly Spot[][]): Map<number, OfficeGeom> {
        const NEED = OFFICE_HALF + 12, used = new Set<number>(), taken = new Map<number, OfficeGeom>();
        const homes = blocks.map((_, b) => b).filter(b => spots[b][0]?.half > NEED + 6);
        /** Mette `o` in un isolato con un incrocio a [lo, hi] vie da ogni tappa di `refs`. */
        const settle = (o: OfficeGeom, refs: readonly number[], lo: number, hi: number, minDeg = 3): boolean => {
            const all = homes.filter(b => !taken.has(b)).flatMap(b => sidesOf(blocks[b]).flatMap(([a, c]) => [[b, a, c], [b, c, a]]))
                .filter(([, n]) => !used.has(n) && near[n].length >= minDeg && refs.every(q => HOP[n][q] >= lo && HOP[n][q] <= hi));
            if (!all.length) return false;
            const [b, n, m] = all[randInt(all.length)], l = leg(n, m), dx = (l.a.x + l.b.x) / 2, dy = (l.a.y + l.b.y) / 2;
            // il posto più vicino all'ingresso fra quelli in cui il palazzo ci sta comodo
            const at = spots[b].filter(p => p.half > NEED).reduce((x, p) => Math.hypot(p.x - dx, p.y - dy) < Math.hypot(x.x - dx, x.y - dy) ? p : x);
            Object.assign(o, { n, dx, dy, bx: at.x, by: at.y }); taken.set(b, o); used.add(n);
            return true;
        };
        for (let go = 0; go < 60; go++) {
            used.clear(); taken.clear();
            const wide = go < 40 ? 4 : 6, low = go < 50 ? 3 : 2;
            if (!settle(HOME, [], 0, 0)) continue;
            // le due pratiche partono da casa: la prima tappa di ognuna (2 e 5) deve starle vicina
            if (ROUND_LONG.every((id, i) => settle(OFFICES[id], [...(i ? [OFFICES[ROUND_LONG[i - 1]].n] : [HOME.n]), ...(id === ROUND_SHORT[0] && i ? [HOME.n] : [])], low, wide))) break;
        }
        for (const id of [0, 1]) if (!settle(OFFICES[id], [], 0, 0, 2)) Object.assign(OFFICES[id], { n: -1, bx: -1e4, by: -1e4, dx: -1e4, dy: -1e4 });
        return taken;
    }
    const officeFull = (id: number): string => t(`buroOffice${id}Full`);
    const officeShort = (id: number): string => t(`buroOffice${id}Short`);
    const officeClerk = (id: number): string => t(`buroOffice${id}Clerk`);
    // Casa come TAPPA della coda (sentinel ≠ indice ufficio e ≠ -1 di "nessun obiettivo"): quando un
    // ufficio ti rimanda a casa per il documento, si infila HOME_ID davanti e poi si torna all'ufficio.
    const HOME_ID = 99;
    const isHome = (id: number): boolean => id === HOME_ID;
    const targetGeom = (id: number): OfficeGeom => isHome(id) ? HOME : OFFICES[id];
    const targetFull = (id: number): string => isHome(id) ? t('buroLabelHome') : officeFull(id);

    const EVENTS: OfficeEvent[] = [
        { idx: 0, m: 5 }, { idx: 1, m: 6 }, { idx: 2, m: 4 }, { idx: 3, m: 8 },
        { idx: 4, m: 5 }, { idx: 5, m: 0, shortcut: true }, { idx: 6, m: 6 }, { idx: 7, m: 12, closed: true },
    ];

    function queueWait(min: number): { lo: number; hi: number; label: string } {
        const h = min / 60;
        if (h < 10) return { lo: 8, hi: 14, label: t('buroQueueOpen') };
        if (h < 13) return { lo: 5, hi: 10, label: t('buroQueueMorning') };
        if (h < 15.5) return { lo: 7, hi: 13, label: t('buroQueueAfternoon') };
        return { lo: 10, hi: 18, label: t('buroQueueClosing') };
    }

    // Il tempo lo decide la strada: agli sportelli se ne va una parte piccola e prevedibile. La pratica corta è una commissione
    // che si comincia a mezzogiorno, la lunga prende la giornata. Imprevisti: ognuno esce al massimo una volta; quelli che
    // allungano la strada (documento a casa, rimbalzo) capitano solo nella lunga, e una volta sola.
    const START_MIN = 540, START_SHORT = 720, CLOSE_MIN = 990, TIME_RATE = TUNING.minPerSec;
    const LUNCH_START = 780, LUNCH_END = 800;
    const ROUND_LONG = [2, 3, 4, 5, 6, 7, SPORTELLO], ROUND_SHORT = ROUND_LONG.slice(-4);
    let eventBag: OfficeEvent[] = [];
    function drawEvent(): OfficeEvent {
        const long = totalStamps > ROUND_SHORT.length;
        if (!eventBag.length) eventBag = EVENTS.filter(e => long || !e.shortcut).sort(() => Math.random() - 0.5);
        return eventBag.pop()!;
    }

    // ---- stato ----
    let cars!: Car[], player!: Player, clockMin!: number, paused!: boolean, won!: boolean, lost!: boolean, winPending!: boolean;
    let queue!: number[], served!: Set<number>, atCounter!: boolean, stamps!: number, totalStamps = 7;
    let bounceFlag!: Record<number, boolean>, bounceCount!: number, item = '';
    let homeFlag!: Record<number, boolean>, homeCount!: number;   // "torna a casa a prendere il documento": una volta per ufficio, con tetto
    let routePath: number[] = [], recalc = 0, lure: number | null = null, routeNext = new Map<number, number>();
    let strolled = 0, footWarned = false; const met = new Set<number>();   // carrozzerie già provate: la prima volta si dice come guida
    let hops = 0, ridingMin = 0, footMin = 0, queueMin = 0, routeLog: number[] = [];
    let tut = 0, tutorialSeen = hooks.tutorialDone(), movedDist = 0;   // tutorial già fatto? (cookie) → si salta
    let floats: FloatTxt[] = [], ring: Ring | null = null;
    let walkPhase = 0, walkAmt = 0, facing = 1;
    /** L'auto su cui si è appena saltati col verde: vedi `stray`. */
    let rightCar: Car | null = null;
    let lastHop = -Infinity;
    let early = -Infinity, landed = -Infinity;   // SALTA premuto un attimo prima del verde; ultimo atterraggio
    let jumpAnim: { fx: number; fy: number; fromBase: number; born: number; dur: number } | null = null;
    let goalNode: number | null = null;                           // incrocio dello sportello da raggiungere
    let perfScale = 1, lite = false;                              // qualità adattiva: su device lenti meno auto + niente effetti costosi
    let aimTarget: Car | null = null;
    let crowd = 0;    // auto dirette a non più di due incroci dal giocatore
    let streak = 0;   // salti giusti di fila, azzerati quando si prende la strada sbagliata
    let pendingOptions: Pratica[] = [];
    let nomi: Modulistica | null = null, nomiInArrivo = false;   // permessi e moduli della partita, dal server

    // flag dei pannelli (il motore è la fonte di verità: il componente renderizza da onServe/onIntro/onResult)
    let introOpen = false, serveOpen = false, overlayOpen = false, userPaused = false, welcomeOpen = false, welcomeSeen = false;

    // tracking per emettere i hook UI solo al cambio (no spam di signal a 60fps)
    let lastActLabel = '', lastActDim = false, lastRiding = false, lastClockText = '', lastClockTone: ClockTone = 'none';

    const moveHint = (): string => t((street ? 'buroStreetHint' : 'buroMoveHint') + (matchMedia('(pointer:fine)').matches ? 'Fine' : 'Coarse'));

    function setCoach(step: number): void {
        if (step >= 4) { hooks.onCoach(null, false, false); tutorialSeen = true; hooks.onTutorialDone(); return; }
        const map: Record<number, CoachData & { showStart: boolean; startPulse: boolean }> = {
            0: { label: t('buroTutorial') + ' ' + t('buroStep', 1, 3), text: moveHint(), pulse: 'joy', showStart: false, startPulse: false },
            1: { label: t('buroTutorial') + ' ' + t('buroStep', 2, 3), text: t('buroCoach1'), pulse: 'act', showStart: false, startPulse: false },
            2: { label: t('buroTutorial') + ' ' + t('buroStep', 3, 3), text: t('buroCoach2'), pulse: 'act', showStart: false, startPulse: false },
            3: { label: t('buroReady'), text: t('buroCoach3'), pulse: null, showStart: true, startPulse: true },
        };
        const c = map[step];
        hooks.onCoach({ label: c.label, text: c.text, pulse: c.pulse }, c.showStart, c.startPulse);
    }

    /** Chiede al server i nomi della partita. Se non risponde, ci riprova PRONTO (vedi `confirmStart`). */
    async function caricaNomi(): Promise<void> {
        if (nomiInArrivo) return;
        nomiInArrivo = true;
        const arrivati = await hooks.modulistica();
        nomiInArrivo = false;
        if (!disposed) nomi = arrivati;
    }
    /** PRONTO: apre la scelta della pratica, appena ci sono i nomi. */
    async function pronto(): Promise<void> {
        if (!nomi) await caricaNomi();
        if (!disposed && tut === 3) openIntro();
    }
    function openIntro(): void {
        if (tut >= 4 || introOpen || !nomi) return;
        const [a, b] = nomi.permessi;
        const opts: Pratica[] = [{ item: a, q: ROUND_LONG }, { item: b, q: ROUND_SHORT }];
        if (Math.random() < 0.5) opts.reverse();
        pendingOptions = opts;
        introOpen = true;
        hooks.onIntro({
            question: t('buroIntroQuestion'),
            body: t('buroIntroBody'),
            options: opts.map(o => ({ label: t('buroPermessoPer', o.item), stamps: t('buroIntroStamps', o.q.length, hhmm(o.q.length > ROUND_SHORT.length ? START_MIN : START_SHORT)) })),
        });
    }
    function choosePratica(index: number): void {
        const opt = pendingOptions[index]; if (!opt) return;
        item = opt.item; queue = opt.q.slice(); totalStamps = opt.q.length;
        served = new Set(); stamps = 0; bounceFlag = {}; bounceCount = 0; homeFlag = {}; homeCount = 0; routeLog = [];
        introOpen = false; hooks.onIntro(null); hops = 0; eventBag = [];
        clockMin = totalStamps > ROUND_SHORT.length ? START_MIN : START_SHORT; emitClock(true);
        startGame();
    }
    function startGame(): void {
        if (tut >= 4) return;
        player.riding = null; player.x = HOME.dx; player.y = HOME.dy; centerOn(player.x, player.y);
        const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() }; addFloat(t('buroFloatCasa'), pal.warning, ps.x, ps.y - 26);
        tut = 4; planCrashes(); planRain(); setCoach(4); updatePrat();
    }

    function reset(resume = false): void {
        generateCity();
        cars = []; goalNode = null; lure = null;
        player = { x: HOME.dx, y: HOME.dy, riding: null };
        paused = false; won = false; lost = false; winPending = false;
        atCounter = false; routePath = []; recalc = 0; routeNext = new Map();
        floats = []; ring = null; streak = 0; movedDist = 0;
        centerOn(player.x, player.y);
        introOpen = false; serveOpen = false; overlayOpen = false;
        hooks.onServe(null); hooks.onResult(null); hooks.onIntro(null);

        // RIPRESA: se c'è una partita salvata ancora valida (timbri rimasti e sportelli non chiusi),
        // ripristina la pratica e va dritto in gioco — niente welcome/tutorial/scelta pratica.
        // Il giocatore riparte da casa e le auto si rigenerano: si conserva il PROGRESSO, non la scena.
        const sr = resume ? hooks.savedRun() : null;
        nomi = null; void caricaNomi();
        // Una partita salvata prima dei permessi generati ha un numero al posto del testo: non si riprende.
        if (sr && typeof sr.item === 'string' && sr.queue.length > 0 && sr.clockMin < CLOSE_MIN) {
            item = sr.item; queue = sr.queue.slice(); totalStamps = sr.total;
            served = new Set(sr.served); stamps = sr.stamps;
            bounceFlag = { ...sr.bounceFlag }; bounceCount = sr.bounceCount;
            homeFlag = { ...(sr.homeFlag ?? {}) }; homeCount = sr.homeCount ?? 0;
            hops = sr.hops; ridingMin = sr.ridingMin; footMin = sr.footMin; queueMin = sr.queueMin; routeLog = sr.routeLog.slice();
            clockMin = sr.clockMin;
            setCarCount(Math.round(desiredCars(clockMin) * perfScale));
            tut = 4; tutorialSeen = true; welcomeOpen = false; welcomeSeen = true;
            hooks.onWelcome(null); hooks.onCoach(null, false, false); planCrashes(); planRain();
            const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() }; addFloat(t('buroFloatCasa'), pal.warning, ps.x, ps.y - 26);
            updatePrat(); emitClock(true); hooks.onResumed();
            return;
        }

        // PARTITA NUOVA
        setCarCount(Math.round(desiredCars(START_MIN) * perfScale));
        clockMin = START_MIN;
        queue = ROUND_LONG.slice(); served = new Set(); stamps = 0;
        bounceFlag = {}; bounceCount = 0; homeFlag = {}; homeCount = 0; item = '';
        strolled = 0; footWarned = false; met.clear();
        hops = 0; ridingMin = 0; footMin = 0; queueMin = 0; routeLog = [];
        tut = tutorialSeen ? 3 : 0;
        welcomeOpen = !welcomeSeen;   // micro-contesto: una volta per sessione (non si ripete a ogni "nuova pratica")
        hooks.onWelcome(welcomeOpen ? { title: t('burocrazia'), lines: [t('buroWelcome1'), t('buroWelcome2')], cta: t('buroWelcomeCta') } : null);
        updatePrat(); setCoach(tut); emitClock(true);
    }

    // Istantanea della partita in corso → cookie (il componente la scrive). Chiamata a ogni timbro.
    function saveRun(): void {
        hooks.onRunSave({
            item, queue: queue.slice(), served: Array.from(served), stamps, total: totalStamps,
            clockMin, bounceFlag: { ...bounceFlag }, bounceCount, homeFlag: { ...homeFlag }, homeCount,
            hops, ridingMin, footMin, queueMin, routeLog: routeLog.slice(),
        });
    }

    const hhmm = (m: number): string => { m = Math.round(m); const h = Math.floor(m / 60), mm = m % 60; return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); };

    function updatePrat(): void {
        if (tut < 4) { hooks.onPrat(null); return; }
        const cur = queue[0];
        hooks.onPrat({ item, nextOffice: cur == null ? null : isHome(cur) ? t('buroLabelHome') : officeShort(cur), stamps, total: totalStamps });
    }

    function addFloat(text: string, color: string, sx: number, sy: number): void {
        if (street) { sx = W / 2; sy = midY() - 30 - floats.length * 30; }   // dalla strada il giocatore non si vede: le scritte escono al centro
        floats.push({ text, color, x: sx, y: sy, born: performance.now() });
    }

    // ---- input ----
    const held = { N: false, S: false, E: false, W: false };
    let joyActive = false; const joyVec = { x: 0, y: 0 };

    /** Quanti isolati mancano alla meta restando su `c`, svolta già decisa compresa (appena passato un incrocio non lo è: si conta la via migliore). */
    function toGoal(c: Car): number {
        const here = nodeDist(c.b);
        return 1 - c.prog + (here > 0 && c.n !== null ? 1 + nodeDist(c.n) : here);
    }
    /** Si salta sull'auto accanto: vicina, e senza un palazzo in mezzo. */
    function inReach(c: Car, k = 1): boolean {
        const dx = c.x - player.x, dy = c.y - player.y;
        if (Math.hypot(dx, dy) > TUNING.hopReach * k) return false;
        const hit = (x: number, y: number, h: number): boolean => [0.25, 0.5, 0.75].some(u => Math.abs(player.x + dx * u - x) < h && Math.abs(player.y + dy * u - y) < h);
        return !buildings.some(b => hit(b.cx, b.cy, b.s * b.sc)) && ![HOME, ...OFFICES].some(o => hit(o.bx, o.by, OFFICE_HALF));
    }
    /** L'auto del pulsante. In viaggio: solo se la tua sta sbagliando, una che porta alla meta meglio della tua. A piedi: quella verso cui punti, o la più utile. Nel tutorial, senza meta: la più vicina. */
    function pickCar(): Car | null {
        let ax = 0, ay = 0; const jm = Math.hypot(joyVec.x, joyVec.y), ride = player.riding, goal = tut >= 4;
        if (!ride) {
            if (street) { ax = Math.cos(gaze.yaw); ay = Math.sin(gaze.yaw); }   // dalla strada: l'auto che hai davanti
            else if (joyActive && jm > 0.2) { ax = joyVec.x; ay = joyVec.y; }
            // Mira da tastiera nello stesso sistema dello schermo del joystick: la direzione premuta è già quella visiva.
            else { ax = (held.E ? 1 : 0) - (held.W ? 1 : 0); ay = (held.S ? 1 : 0) - (held.N ? 1 : 0); }
        }
        const am = Math.hypot(ax, ay), aiming = am > 0.0001; if (aiming) { ax /= am; ay /= am; }
        const flat = (x: number, y: number): Vec => street ? { x, y } : raw(x, y), pp = flat(player.x, player.y), mine = ride && goal ? toGoal(ride) : Infinity;
        if (ride && goal && !wrongWay()) return null;   // una regola sola: cartello rosso = si salta. Finché è verde non si chiede niente
        let best: Car | null = null, bestScore = -Infinity;
        for (const c of cars) {
            if (c === ride || c.hurt || !inReach(c, c === aimTarget ? 1.4 : 1)) continue;
            const r = flat(c.x, c.y), sx = r.x - pp.x, sy = r.y - pp.y, sd = Math.hypot(sx, sy) || 1, left = goal ? toGoal(c) : 0;
            if (left > mine - (c === aimTarget ? 0.4 : 1)) continue;
            // la stessa auto resta indicata finché vale: il bersaglio non deve ballare mentre si preme
            const score = (aiming ? ((sx / sd) * ax + (sy / sd) * ay) * 5 : -left) - 0.004 * sd + (c === aimTarget ? 0.6 : 0);
            if (score > bestScore) { bestScore = score; best = c; }
        }
        return best;
    }
    /** La tua auto sta per sbagliare strada e nessuna a portata va bene: se può, un'altra va dalla parte giusta. La tua no: allo sportello ci si arriva saltando. */
    function helpRide(): void {
        const ride = player.riding; if (!ride || ride.n === null || aimTarget || tut < 4 || nodeDist(ride.b) === 0) return;
        const next = routeNext.get(ride.b); if (next === undefined || nodeDist(ride.n) <= nodeDist(next)) return;
        const other = cars.find(c => c !== ride && c.b === ride.b && c.a !== next && (1 - c.prog) * leg(c.a, c.b).len > TURN_LEN && inReach(c));
        if (other && !other.go) other.n = next;
    }
    /** La tua auto ha già scelto una svolta che allontana dalla meta. */
    function wrongWay(): boolean {
        const r = player.riding;
        return !!r && r.n !== null && tut >= 4 && nodeDist(r.n) > nodeDist(r.b);
    }
    function hopTo(c: Car): void {
        const from = player.riding ? seat(player.riding) : { x: player.x, y: player.y, h: 0 };
        Sound.play(player.riding ? 'jump' : 'board');
        if (player.riding && c === aimTarget && tut >= 4 && ++streak > 1) { const p = iso(c.x, c.y, 60); addFloat(t('buroFloatStreak', streak), pal.success, p.x, p.y); }
        if (tut >= 4 && !met.has(c.ti)) { met.add(c.ti); const p = iso(c.x, c.y, 60); addFloat(t(`buroGuida_${CAR_TYPES[c.ti]}`), pal.success, p.x, p.y - 22); }
        rightCar = c === aimTarget ? c : null; early = -Infinity;
        player.riding = c; aimTarget = null; player.x = c.x; player.y = c.y; hops++; lastHop = performance.now(); startJump(from.x, from.y, from.h);
        const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() };
    }
    /** Scendi e prosegui a piedi: ci si ritrova sul bordo della strada, accanto all'auto. */
    function stepOff(): void {
        const c = player.riding; if (!c || tut < 4 || jumpAnim || userPaused || paused || won || lost) return;
        const side = ROAD_HALF + 4 - LANE_OFF - c.lat * LANE_GAP, x = c.x - c.uy * side, y = c.y + c.ux * side, free = !blocked(x, y);
        player.riding = null; player.x = free ? x : c.x; player.y = free ? y : c.y; streak = 0; aimTarget = null; early = -Infinity;
        Sound.play('dismount'); emitClock(); emitAct(); emitSign();
    }
    /** L'auto sotto il dito o il mouse. */
    function carAt(x: number, y: number): Car | null {
        if (userPaused || paused || won || lost || jumpAnim) return null;
        if (street) return carAhead(x, y);
        let best: Car | null = null, bd = 44;
        for (const c of cars) { if (c === player.riding) continue; const p = iso(c.x, c.y, 10), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = c; } }
        return best;
    }
    /** Tocco o click su un'auto vicina: ci si salta sopra, dovunque vada. */
    function tapMap(x: number, y: number): boolean {
        const c = carAt(x, y); if (!c) return false;
        if (!inReach(c)) { const p = iso(c.x, c.y, 30); addFloat(t('buroFloatFar'), pal.mutedText, p.x, p.y); return false; }
        hopTo(c); return true;
    }
    // Ufficio: sprite a scala OFFICE_SCALE; il corpo (semilato 21 a scala 1, gradini esclusi) dà la collisione.
    const OFFICE_SCALE = 1.15, OFFICE_HALF = 21 * OFFICE_SCALE, OFFICE_TOP = 84;   // OFFICE_TOP: punta della bandiera (px a scala 1)
    function blocked(x: number, y: number): boolean {
        const pr = 5;
        // raggio = footprint EFFETTIVO (come a schermo: foot · scala-blit), non il foot grezzo: altrimenti
        // la collisione è più larga del palazzo disegnato e, coi grappoli, creerebbe muri invisibili in strada.
        for (const b of buildings) { const r = b.s * b.sc; if (Math.abs(x - b.cx) < r + pr && Math.abs(y - b.cy) < r + pr) return true; }
        for (const o of OFFICES) { if (Math.abs(x - o.bx) < OFFICE_HALF + pr && Math.abs(y - o.by) < OFFICE_HALF + pr) return true; }
        return false;
    }
    /** Il giocatore (raggio 5) è a contatto con l'edificio di un ufficio o di casa: box di 20 + 5 di raggio + 10 di tolleranza. */
    function touchesBuilding(x: number, y: number, o: { bx: number; by: number }): boolean {
        const reach = OFFICE_HALF + 5 + 10;   // ingombro + margine di collisione + un passo
        return Math.abs(x - o.bx) < reach && Math.abs(y - o.by) < reach;
    }
    function startJump(fx: number, fy: number, fromBase: number): void { jumpAnim = { fx, fy, fromBase, born: performance.now(), dur: street ? TUNING.hopAir : 0.34 }; if (street) throwSheets(); }

    function doAction(): void {
        if (userPaused || paused || won || lost || jumpAnim) return;
        const ps = iso(player.x, player.y, 22), foot = !player.riding;
        if (aimTarget) { hopTo(aimTarget); if (foot && tut < 4) addFloat(t('buroFloatBoard'), pal.success, ps.x, ps.y - 26); }
        else if (foot) addFloat(t('buroFloatNoCarRoad'), pal.danger, ps.x, ps.y - 26);
        else if (wrongWay()) { early = performance.now(); addFloat(t('buroFloatWait'), pal.warning, ps.x, ps.y - 40); }
        else addFloat(t('buroFloatStay'), pal.success, ps.x, ps.y - 40);
    }
    /** Pausa/riprendi a comando dell'utente (ESC o pulsante): congela tutto e avvisa il componente. */
    function togglePause(): void {
        if (won || lost || introOpen || serveOpen || overlayOpen || welcomeOpen) return;   // niente pausa su pannelli o partita finita
        userPaused = !userPaused;
        if (userPaused) {
            dropInputs();                 // niente movimento residuo alla ripresa
            if (tut >= 4) saveRun();      // mettere in pausa salva lo stato attuale (solo a pratica avviata)
        }
        Sound.setPaused(userPaused);    // in pausa tacciono anche i motori; alla ripresa tornano
        hooks.onPause(userPaused);
    }

    // ---- flow ----
    function serve(oid: number): void {
        if (player.riding) player.riding = null;
        paused = true; serveOpen = true;
        const lunch = clockMin >= LUNCH_START && clockMin < LUNCH_END ? LUNCH_END - clockMin : 0;
        const qw = queueWait(clockMin + lunch), wait = lunch + qw.lo + randInt(qw.hi - qw.lo + 1);
        let next = '', cost: number; const lines: ServeLine[] = []; let gotStamp = false;
        if (lunch) lines.push({ text: t('buroLunch'), tone: 'amber' });
        if (served.has(oid)) {
            cost = wait; queue.shift();
            lines.push({ text: t('buroAlreadyStamped'), tone: 'normal' });
            addFloat(t('buroFloatPass'), pal.mutedText, W / 2, midY() - 60);
            next = queue.length === 0 ? t('buroPraticaDone') : t('buroNextGoto', targetFull(queue[0]));
            if (queue.length === 0) winPending = true;
        } else {
            const ev = drawEvent(), detours = totalStamps > ROUND_SHORT.length && homeCount + bounceCount < 1;
            cost = wait + ev.m;
            lines.push({ text: t('buroClerk', officeClerk(oid)), tone: 'normal' });
            lines.push({ text: t('buroQueueInfo', qw.label), tone: 'muted' });
            lines.push({ text: t(`buroEvent${ev.idx}`), tone: 'normal' });
            if (detours && nomi && !homeFlag[oid] && Math.random() < 0.2) {
                // Manca il modulo di questo ufficio: torna a CASA a prenderlo, poi rientra in QUESTO ufficio (oid resta in coda dopo HOME).
                homeFlag[oid] = true; homeCount++;
                queue.unshift(HOME_ID);
                lines.push({ text: t('buroWrongDoc', nomi.moduli[oid]), tone: 'red' });
                addFloat(t('buroFloatHome'), pal.warning, W / 2, midY() - 60); next = t('buroNextGoHome'); Sound.play('bounce');
            }
            else if (detours && served.size > 0 && !bounceFlag[oid] && Math.random() < (oid === 7 ? 0.5 : 0.25)) {
                bounceFlag[oid] = true; bounceCount++;
                const doneList = Array.from(served), back = doneList[randInt(doneList.length)];
                queue.unshift(back);
                lines.push({ text: oid === 7 ? t('buroCommissionBounce') : t(`buroBounce${randInt(4)}`), tone: 'red' });
                addFloat(t('buroFloatBounced'), pal.danger, W / 2, midY() - 60); next = t('buroNextBackFirst', officeFull(queue[0])); Sound.play('bounce');
            } else {
                stamps++; served.add(oid); queue.shift(); routeLog.push(oid); gotStamp = true;
                addFloat(t('buroFloatStamp', stamps, totalStamps), pal.success, W / 2, midY() - 60); Sound.play(ev.closed ? 'closed' : 'stamp');
                if (oid === SPORTELLO) lines.push({ text: t('buroFinalStamp'), tone: 'gold' });
                if (ev.shortcut && queue.length > 1) { const sk = queue.shift()!; lines.push({ text: t('buroShortcut', officeShort(sk)), tone: 'green' }); Sound.play('shortcut'); }
                next = queue.length === 0 ? t('buroPraticaDone') : t('buroNextGoto', targetFull(queue[0]));
                if (queue.length === 0) winPending = true;
            }
        }
        clockMin += cost; queueMin += cost; hooks.onFlash(); emitClock();
        updatePrat();   // il conto dei timbri in alto segue subito, anche dietro la finestra e a pratica chiusa
        // Salva il progresso a ogni timbro (non all'ultimo: lì la pratica è conclusa e endGame pulisce).
        if (gotStamp && !winPending) saveRun();
        pendingBurst = gotStamp ? { oid, big: winPending } : null;   // la festa parte quando si chiude la finestra (ora coprirebbe la mappa)
        hooks.onServe({ header: t('buroServeHeader'), office: officeFull(oid), lines, cost: t('buroCost', Math.round(cost), hhmm(clockMin)), next });
    }
    // Tappa a casa: recuperi il documento mancante e torni all'ufficio. Nessun timbro, piccolo costo.
    function serveHome(): void {
        if (player.riding) player.riding = null;
        paused = true; serveOpen = true;
        queue.shift();   // tolto HOME dalla coda → il prossimo obiettivo è di nuovo l'ufficio
        const cost = 5 + randInt(6);
        clockMin += cost; queueMin += cost; hooks.onFlash(); emitClock();
        addFloat(t('buroFloatDocFetched'), pal.info, W / 2, midY() - 60); Sound.play('dismount');
        saveRun();   // tappa raggiunta: aggiorna l'orario salvato
        const next = queue.length === 0 ? t('buroPraticaDone') : t('buroNextGoto', targetFull(queue[0]));
        hooks.onServe({ header: t('buroHomeHeader'), office: t('buroLabelHome'), lines: [{ text: t('buroHomePickup'), tone: 'normal' }], cost: t('buroCost', cost, hhmm(clockMin)), next });
    }
    function dismissServe(): void {
        if (!serveOpen) return;
        serveOpen = false; hooks.onServe(null); paused = false;
        if (pendingBurst) { const o = OFFICES[pendingBurst.oid]; burst(o.bx, o.by, pendingBurst.big); pendingBurst = null; }
        if (winPending) { endGame(true); return; }
        if (clockMin >= CLOSE_MIN) { endGame(false); return; }
        updatePrat();
    }
    function dismissWelcome(): void {
        if (!welcomeOpen) return;
        welcomeOpen = false; welcomeSeen = true; hooks.onWelcome(null);   // poi prosegue col tutorial (prima volta) o con la scelta pratica
    }
    function endGame(win: boolean): void {
        won = win; lost = !win; paused = true; overlayOpen = true; Sound.play(win ? 'win' : 'lose');
        hooks.onRunClear();   // partita conclusa: niente ripresa

        const dur = (m: number): string => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
        const giro = routeLog.length ? routeLog.map(id => officeShort(id)).join(' → ') : '—';
        const flav = win
            ? t('buroWinFlavor', item, stamps, totalStamps)
            : t('buroLoseFlavor', hhmm(clockMin), stamps, totalStamps) + (footMin > ridingMin ? t('buroLoseWalked') : '');
        hooks.onResult({
            won: win,
            title: win ? t('buroWinTitle') : t('buroLoseTitle'),
            time: hhmm(clockMin),
            flavor: flav,
            recap: [
                { label: t('buroRecapCars'), value: String(hops) },
                { label: t('buroRecapRiding'), value: dur(ridingMin) },
                { label: t('buroRecapFoot'), value: dur(footMin) },
                { label: t('buroRecapQueue'), value: dur(queueMin) },
            ],
            giro,
        });
    }

    // ---- update ----
    let lastSign = '';
    function emitSign(): void {
        const ride = player.riding, on = ride && tut >= 4 && !jumpAnim, bad = wrongWay(), turn = on ? Math.round(clamp(signalOf(ride) * 1.1, -2.2, 2.2) * 5) / 5 : 0;
        const door = queue.length ? targetGeom(queue[0]) : null, off = !!on && !aimTarget && !!door && Math.hypot(door.dx - ride.x, door.dy - ride.y) < 340;
        const key = !on ? '' : aimTarget ? 'buroSignJump' : off ? 'buroSignOff' : bad ? 'buroSbaglia' : 'buroResta', id = `${key}${turn}${bad}`;
        if (id === lastSign) return;
        lastSign = id; hooks.onSign(on ? { turn, tone: bad && !off ? 'wrong' : 'good', text: t(key), off } : null);
    }
    function emitAct(): void {
        const riding = !!player.riding, wrong = !aimTarget && wrongWay();
        const label = t(riding ? 'buroSalta' : 'buroSali');
        const dim = !aimTarget;
        if (label !== lastActLabel || dim !== lastActDim || riding !== lastRiding) {
            lastActLabel = label; lastActDim = dim; lastRiding = riding;
            hooks.onAct(label, dim, t(aimTarget ? 'buroAriaSali' : wrong ? 'buroFloatWait' : 'buroAriaResta'), riding);
        }
    }
    function emitClock(force = false): void {
        const text = hhmm(clockMin);
        const warn = clockMin >= CLOSE_MIN - 180 && clockMin < CLOSE_MIN - 60, crit = clockMin >= CLOSE_MIN - 60;
        const tone: ClockTone = crit ? 'crit' : warn || (tut >= 4 && !player.riding && walkAmt > 0.5) ? 'warn' : 'none';   // camminando si accende: il tempo corre
        if (force || text !== lastClockText || tone !== lastClockTone) {
            lastClockText = text; lastClockTone = tone;
            hooks.onClock(text, tone, (clockMin / 60 % 12) / 12 * 360, (clockMin % 60) / 60 * 360);
        }
    }

    function update(dt: number): void {
        if (userPaused) return;   // pausa utente: tutto fermo (auto, orologio, player)
        const ride = player.riding, at = ride?.a, was = ride ? nodeDist(ride.a) : 0;
        const hub = lure; crowd = hub === null ? 0 : cars.filter(c => HOP[c.b][hub] <= 2).length;
        traffic.step(cars, dt, chooseWay, player.riding, player.riding || jumpAnim ? null : player);
        if (paused || won || lost) return;
        if (ride && at !== ride.a && nodeDist(ride.b) > was) streak = 0;
        let footStep = 0;
        if (player.riding) {
            player.x = player.riding.x; player.y = player.riding.y;
        }
        else {
            let wx = 0, wy = 0, mag = 0; const jm = Math.hypot(joyVec.x, joyVec.y);
            if (street) { mag = steer(dt); wx = Math.cos(gaze.yaw) * Math.sign(mag); wy = Math.sin(gaze.yaw) * Math.sign(mag); mag = Math.abs(mag); }
            else if (joyActive && jm > 0.12) { const gxd = joyVec.x + 2 * joyVec.y, gyd = 2 * joyVec.y - joyVec.x, m = Math.hypot(gxd, gyd) || 1; wx = gxd / m; wy = gyd / m; mag = Math.min(1, jm); }
            // Tastiera screen-relative come il joystick: W=su, S=giù, A=sinistra, D=destra.
            // (sx,sy) è la direzione voluta SULLO SCHERMO; stesso inverso-iso del ramo joystick sopra,
            // così W va dritto in alto invece che in diagonale (coerenza tastiera↔joystick).
            else { const sx = (held.E ? 1 : 0) - (held.W ? 1 : 0), sy = (held.S ? 1 : 0) - (held.N ? 1 : 0); if (sx || sy) { const gxd = sx + 2 * sy, gyd = 2 * sy - sx, m = Math.hypot(gxd, gyd) || 1; wx = gxd / m; wy = gyd / m; mag = 1; } }
            if (mag > 0) {
                if (!street) ({ x: wx, y: wy } = turn(wx, wy, (4 - view) % 4));   // dallo schermo al mondo, comunque sia girata la vista
                const step = WALK_SPEED * mag * dt, ox = player.x, oy = player.y;
                let nx = clamp(ox + wx * step, 0, worldW); if (blocked(nx, oy)) nx = ox;
                let ny = clamp(oy + wy * step, 0, worldH); if (blocked(nx, ny)) ny = oy;
                const dd = Math.hypot(nx - ox, ny - oy); if (dd > 0) { player.x = nx; player.y = ny; movedDist += dd; footStep = dd; facing = heading(nx - ox, ny - oy); }
            }
        }
        const walking = footStep > 0 && !player.riding;
        walkAmt = walking ? Math.min(1, walkAmt + dt * 7) : Math.max(0, walkAmt - dt * 8);
        if (walking) walkPhase += footStep * 0.45;
        if (tut >= 4) {
            const d = dt * TIME_RATE * (footStep > 0 ? TUNING.footTime : 1); clockMin += d;
            strolled += footStep; if (!footWarned && strolled > 60) { footWarned = true; addFloat(t('buroFloatFoot'), pal.warning, W / 2, midY() - 60); }
            if (player.riding) ridingMin += d; else footMin += d;
            setCarCount(Math.round(desiredCars(clockMin) * perfScale));
            if (clockMin >= CLOSE_MIN) { endGame(false); emitClock(); return; }
            runCrashes();
        }
        camFollow(player.x, player.y, dt); if (street) followGaze(jumpAnim ? dt : dt / pace);
        // Convergenza continua verso la tua cella (anche mentre cavalchi, così appena scendi/salti
        // ne hai una pronta) — l'auto su cui sei è esclusa in updateCar.
        lure = player.riding ? player.riding.b : nearestNode(player.x, player.y);
        if (tut < 4) {
            if (tut === 0 && (movedDist > 45 || player.riding)) { tut = player.riding ? 2 : 1; setCoach(tut); }
            else if (tut === 1 && player.riding) { tut = 2; setCoach(2); }
            else if (tut === 2 && hops > 1) { tut = 3; hooks.onCoach(null, false, false); }
            else if (tut === 3 && !introOpen && !jumpAnim && performance.now() - lastHop > 1100) openIntro();
        }
        const cur = queue[0];
        // Si entra dall'ingresso sulla strada (door), dall'incrocio, oppure arrivando a piedi fino al palazzo da
        // qualunque lato: l'edificio sta al centro dell'isolato, ~100 unità dentro la strada, e chi lo raggiungeva
        // camminando sul prato restava lì davanti senza che lo sportello si aprisse.
        if (cur != null) { const o = targetGeom(cur); const inR = Math.hypot(player.x - o.dx, player.y - o.dy) < 46 || Math.hypot(player.x - nodes[o.n].x, player.y - nodes[o.n].y) < 40 || (player.riding?.a === o.n && player.riding.prog < 0.2) || (!player.riding && touchesBuilding(player.x, player.y, o)); if (inR && !atCounter && tut >= 4 && !jumpAnim) { atCounter = true; if (isHome(cur)) serveHome(); else serve(cur); } if (!inR) atCounter = false; }
        goalNode = cur != null && tut >= 4 ? targetGeom(cur).n : null;
        recalc -= dt;
        if (recalc <= 0) {
            recalc = 0.3; routePath = []; routeNext = new Map();
            if (cur != null && tut >= 4) {
                // Dall'incrocio in cui si può ancora scegliere. Mai indietro (un'auto non si gira), e a parità di strada
                // si va dritti: meno svolte da ricordare.
                const ride = player.riding; let came = ride ? ride.a : -1, n = ride ? ride.b : nearestNode(player.x, player.y);
                routePath.push(n);
                while (nodeDist(n) > 0 && !routeNext.has(n)) {
                    const out = exits(came, n), dry = came >= 0 ? ahead(came, n) : -1, v = (m: number): number => nodeDist(m) - (m === dry ? 0.5 : 0);
                    const nx = out.reduce((m, o) => v(o) < v(m) ? o : m);
                    routePath.push(nx); routeNext.set(n, nx); came = n; n = nx;
                }
            }
        }
        if (jumpAnim) { aimTarget = null; emitClock(); emitSign(); return; }   // in volo si guarda dove si atterra, il resto dopo
        aimTarget = pickCar(); helpRide();
        if (aimTarget && performance.now() - early < 900) hopTo(aimTarget);   // premuto un attimo prima del verde: vale
        emitClock(); emitAct(); emitSign();
    }

    // ---- render (Phaser) ----
    // Il mondo Phaser è lo spazio isometrico "raw" (raw(x,y) = (x−y, (x+y)/2)); la camera fa zoom e scorrimento.
    // camX/camY/zoom restano la verità (clamp, inseguimento, zoom salvato: invariati): a ogni frame la camera
    // Phaser li ricopia. Strati, dal basso:
    //   • suolo STATICO (isolati, marciapiedi, asfalto, mezzeria, rotonde, ombre fisse) disegnato UNA volta in
    //     blocchi di celle, ognuno acceso solo se in vista: niente più ridisegno dell'intera città a ogni frame;
    //   • effetti a terra del frame (percorso evidenziato, anello dello sportello, ombra del giocatore);
    //   • oggetti (palazzi, alberi, lampioni, aiuole, uffici, casa, auto, giocatore) come immagini ordinate per
    //     profondità x+y: l'ordinamento del pittore lo fa il display list di Phaser;
    //   • sovrimpressione in coordinate SCHERMO (etichette, mirino, frecce di svolta, bussola, scritte): il suo
    //     contenitore segue la camera con scala 1/zoom, quindi misure e testi restano in px CSS come prima.
    const D_GROUND = -4e7, D_WALK = -3e7, D_ROAD = -2e7, D_MARK = -1e7, D_UNDER = -5e6, D_OVER = 1e9;
    const FONT = 'ui-sans-serif, system-ui, sans-serif';
    const BLINK_NEAR = 420;   // raggio (mondo) entro cui si vedono le frecce delle auto
    // Due colori, due significati, uguali nelle due viste: GIALLO = dove devi andare, VERDE = premi adesso.
    const INK = 0x06090f;   // alone scuro dietro scritte e segni: leggibili su mappa chiara o scura
    let game: PhaserT.Game | null = null, scene: PhaserT.Scene | null = null, disposed = false;

    // Colori CSS qualsiasi (hex, rgb, oklch, var risolte dal tema) → numero + alpha per la Graphics di Phaser.
    // Si legge il pixel da un canvas 1×1: è l'unico modo che capisce ogni sintassi di colore del browser.
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const colCache = new Map<string, [number, number]>();
    function rgb(css: string): [number, number] {
        const hit = colCache.get(css);
        if (hit) return hit;
        let out: [number, number] = [0x808080, 1];
        if (probe) {
            probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#000'; probe.fillStyle = css; probe.fillRect(0, 0, 1, 1);
            const d = probe.getImageData(0, 0, 1, 1).data;
            const a = d[3] / 255;
            out = [(d[0] << 16) | (d[1] << 8) | d[2], a];   // getImageData NON è premoltiplicato: i canali sono già quelli veri
        }
        colCache.set(css, out);
        return out;
    }
    const fill = (g: PhaserT.GameObjects.Graphics, css: string, k = 1): void => { const [c, a] = rgb(css); g.fillStyle(c, a * k); };
    const line = (g: PhaserT.GameObjects.Graphics, w: number, css: string, k = 1): void => { const [c, a] = rgb(css); g.lineStyle(w, c, a * k); };

    // Primitive in coordinate raw (mondo Phaser).
    const R = (x: number, y: number): Vec => raw(x, y);
    // Il fillCircle di Phaser ha 600 lati e si ricalcola a ogni fotogramma: moltiplicato per gli incroci in vista era il
    // grosso del lavoro della mappa. A queste misure 20 lati sono già un cerchio.
    const RIM = Array.from({ length: 20 }, (_, i) => ({ x: Math.cos(i * Math.PI / 10), y: Math.sin(i * Math.PI / 10) }));
    function disc(g: PhaserT.GameObjects.Graphics, x: number, y: number, rx: number, ry = rx): void {
        g.fillPoints(RIM.map(p => ({ x: x + p.x * rx, y: y + p.y * ry })), true);
    }
    /** Tratto spesso fra due punti raw (larghezza misurata a schermo, come lo stroke del canvas di prima). */
    function band(g: PhaserT.GameObjects.Graphics, a: Vec, b: Vec, w: number): void {
        const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w / 2, ny = dx / L * w / 2;
        g.fillPoints([{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }], true);
    }
    function dash(g: PhaserT.GameObjects.Graphics, a: Vec, b: Vec, on: number, off: number, phase = 0): void {
        const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); if (L <= 0) return;
        const ux = dx / L, uy = dy / L, per = on + off;
        for (let s = -(((phase % per) + per) % per); s < L; s += per) {
            const s0 = Math.max(0, s), s1 = Math.min(L, s + on);
            if (s1 > s0) g.lineBetween(a.x + ux * s0, a.y + uy * s0, a.x + ux * s1, a.y + uy * s1);
        }
    }

    // ---- suolo statico, a blocchi ----
    const CH = 700;   // lato di un blocco, in unità del mondo
    interface Chunk { gs: PhaserT.GameObjects.Graphics[]; x0: number; y0: number; x1: number; y1: number; }
    let chunks: Chunk[] = [], staticFor: unknown = null, staticView = -1;
    function buildStatic(): void {
        if (!scene) return;
        chunks.forEach(c => c.gs.forEach(g => g.destroy())); chunks = [];
        const nx = Math.ceil(worldW / CH), ny = Math.ceil(worldH / CH), sc = scene;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
            chunks.push({ gs: [D_GROUND, D_WALK, D_ROAD, D_MARK].map(d => sc.add.graphics().setDepth(d)), x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
        const at = (x: number, y: number, ext: number): Chunk => {   // blocco del punto (game) + allarga i suoi limiti raw
            const c = chunks[clamp(Math.floor(y / CH), 0, ny - 1) * nx + clamp(Math.floor(x / CH), 0, nx - 1)];
            const r = R(x, y); c.x0 = Math.min(c.x0, r.x - ext); c.x1 = Math.max(c.x1, r.x + ext); c.y0 = Math.min(c.y0, r.y - ext); c.y1 = Math.max(c.y1, r.y + ext);
            return c;
        };
        const RWw = 2 * ROAD_HALF, BANDw = RWw + 2 * SIDEWALK_W;
        const city = CITY, [gc, ga] = rgb(city.ground), park = rgb(city.park)[0], paved = rgb(city.sidewalk)[0];
        const poly = (g: PhaserT.GameObjects.Graphics, v: readonly Vec[]): void => { g.fillPoints(v.map(p => R(p.x, p.y)), true); };
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {   // il prato: un riquadro per blocco, con un filo di sovrapposizione
            const x0 = i * CH - 1, y0 = j * CH - 1, x1 = Math.min(worldW, x0 + CH + 2), y1 = Math.min(worldH, y0 + CH + 2), g = at((x0 + x1) / 2, (y0 + y1) / 2, CH).gs[0];
            g.fillStyle(gc, ga); poly(g, [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
        }
        blocks.forEach((q, b) => {
            if (!squares.has(b) && !parks.has(b)) return;
            const v = q.map(n => nodes[n]), m = v[0], g = at(m.x, m.y, 900).gs[0]; g.fillStyle(squares.has(b) ? paved : park, 1); poly(g, v);
        });
        ponds.forEach(p => {
            const g = at(p.x, p.y, 200).gs[1], ring = (k: number): Vec[] => RIM.map((v, n) => { const w = p.r * k * (1 + 0.13 * Math.sin(n * 0.63 + p.x)); return R(p.x + v.x * w, p.y + v.y * w); });
            fill(g, city.sidewalk); g.fillPoints(ring(1.1), true); fill(g, city.water); g.fillPoints(ring(1), true);
        });
        chunks.forEach(c => { fill(c.gs[1], city.sidewalk); fill(c.gs[2], city.road); line(c.gs[3], Math.max(1.4, RWw * 0.028), 'rgba(255,255,255,0.85)'); });
        STREETS.forEach(([a, b]) => {
            const l = leg(a, b), p = R(l.a.x, l.a.y), q = R(l.b.x, l.b.y), c = at((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, l.len / 2 + 80);
            band(c.gs[1], p, q, BANDw); band(c.gs[2], p, q, RWw);
            // Mezzeria: tratteggio sottile al centro, accorciato agli estremi per non invadere gli incroci.
            let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
            const inset = Math.min(L * 0.5 - 1, RWw * 0.62);
            dash(c.gs[3], { x: p.x + dx * inset, y: p.y + dy * inset }, { x: q.x - dx * inset, y: q.y - dy * inset }, 13 / ZOOM_BASE, 12 / ZOOM_BASE);
        });
        nodes.forEach(n => {
            const c = at(n.x, n.y, 90), r = R(n.x, n.y);
            disc(c.gs[1], r.x, r.y, BANDw / 2); disc(c.gs[2], r.x, r.y, RWw / 2);
        });
        roundabouts.forEach(id => {
            const n = nodes[id], g = at(n.x, n.y, 90).gs[3], r = R(n.x, n.y);
            fill(g, city.sidewalk); disc(g, r.x, r.y, RB_ISLAND, RB_ISLAND / 2);
            fill(g, city.island); disc(g, r.x, r.y, RB_ISLAND * 0.68, RB_ISLAND * 0.34);
        });
        staticFor = nodes; staticView = view;
    }

    // ---- immagini (oggetti ordinati per profondità) ----
    type Img = PhaserT.GameObjects.Image;
    const newImg = (): Img | null => scene ? scene.add.image(0, 0, '__DEFAULT').setVisible(false) : null;
    /** Il palazzo copre alla vista quel punto della strada? (sta davanti, e la sua immagine ci passa sopra) */
    function hides(o: Img, b: Building, p: Vec): boolean {
        if (depthOf(b.cx, b.cy) <= depthOf(p.x, p.y)) return false;
        const r = R(p.x, p.y), y = r.y - 14, left = o.x - o.displayOriginX * o.scaleX, top = o.y - o.displayOriginY * o.scaleY;
        return r.x > left && r.x < left + o.displayWidth && y > top && y < o.y;
    }
    /** Posa un'immagine: il perno è l'origine del fotogramma, la scala è costante nel mondo (lo zoom lo fa la camera). */
    function put(o: Img, s: Spr | null, wx: number, wy: number, scale: number, depth: number, show: boolean): void {
        if (!s || !show) { if (o.visible) o.setVisible(false); return; }
        if (o.texture.key !== s.key || o.frame.name !== s.frame) o.setTexture(s.key, s.frame);
        o.setScale(scale / ZOOM_BASE / s.res);
        o.setPosition(wx, wy);
        if (o.depth !== depth) o.setDepth(depth);
        if (!o.visible) o.setVisible(true);
    }
    const cImgs: Img[] = [];
    const fImgs: Img[] = [];   // transenne
    let bImgs: Img[] = [], litImgs: Img[] = [], glowImgs: Img[] = [], pImgs: Img[] = [], oImgs: Img[] = [], homeImg: Img | null = null, playerImg: Img | null = null;
    let objFor: unknown = null, daylight: Daylight | null = null;
    const LAMP_HEAD = 38;   // altezza della lampada (px a ZOOM_BASE)
    function buildObjects(): void {
        [...bImgs, ...litImgs, ...glowImgs, ...pImgs, ...oImgs].forEach(o => o.destroy());
        bImgs = buildings.map(() => newImg()).filter((o): o is Img => !!o);
        litImgs = buildings.map(() => newImg()).filter((o): o is Img => !!o);
        glowImgs = daylight ? props.filter(p => p.kind === 'lamp').map(() => daylight!.glow(64 / ZOOM_BASE, 64 / ZOOM_BASE).setVisible(false)) : [];
        pImgs = props.map(() => newImg()).filter((o): o is Img => !!o);
        oImgs = OFFICES.map(() => newImg()).filter((o): o is Img => !!o);
        homeImg ??= newImg(); playerImg ??= newImg();
        objFor = buildings;
    }

    // ---- sovrimpressione in coordinate schermo ----
    let gUnder: PhaserT.GameObjects.Graphics | null = null, gOver: PhaserT.GameObjects.Graphics | null = null, ov: PhaserT.GameObjects.Container | null = null;
    const texts: PhaserT.GameObjects.Text[] = [], textKey = new WeakMap<PhaserT.GameObjects.Text, string>();
    let textN = 0;
    /** Scritta con alone (testo Phaser riusato da un pool: si ridisegna solo se cambia contenuto o stile). */
    function label(s: string, x: number, y: number, size: number, weight: string, color: string, alpha = 1, sw = 4): void {
        if (!scene || !ov) return;
        let o = texts[textN];
        if (!o) { o = scene.add.text(0, 0, '').setOrigin(0.5, 1).setResolution(dpr); ov.add(o); texts.push(o); }
        textN++;
        const k = size + '|' + weight + '|' + color + '|' + sw;
        if (textKey.get(o) !== k) { o.setStyle({ fontFamily: FONT, fontSize: size + 'px', fontStyle: weight, color, stroke: 'rgba(6,9,15,.85)', strokeThickness: sw }); textKey.set(o, k); }
        if (o.text !== s) o.setText(s);
        o.setPosition(x, y + 3).setAlpha(alpha).setVisible(true);   // +3: il fondo del box testo sta sotto la linea di base
    }
    function triangle(g: PhaserT.GameObjects.Graphics, x: number, y: number, ang: number, pts: [number, number][]): Vec[] {
        const c = Math.cos(ang), s = Math.sin(ang);
        return pts.map(([px, py]) => ({ x: x + px * c - py * s, y: y + px * s + py * c }));
    }

    function render(): void {
        if (!scene || !gUnder || !gOver || !ov) return;
        if (staticFor !== nodes || staticView !== view) buildStatic();
        if (objFor !== buildings) buildObjects();
        const cam = scene.cameras.main;
        cam.setZoom(zoom * dpr); cam.setScroll(camX / zoom, camY / zoom);
        const vx0 = camX / zoom, vy0 = camY / zoom, vx1 = (camX + W) / zoom, vy1 = (camY + H) / zoom;
        chunks.forEach(c => { const v = c.x1 >= vx0 && c.x0 <= vx1 && c.y1 >= vy0 && c.y0 <= vy1; if (c.gs[0].visible !== v) c.gs.forEach(g => g.setVisible(v)); });
        const sf = zoom / ZOOM_BASE, now = performance.now();

        // ── effetti a terra del frame ──
        const g = gUnder; g.clear();
        // percorso: un filo tratteggiato che scorre verso lo sportello
        const from = player.riding ?? player, trail = routePath.map(n => R(nodes[n].x, nodes[n].y));
        if (trail.length) {
            trail.unshift(R(from.x, from.y)); if (queue[0] != null) { const o = targetGeom(queue[0]); trail.push(R(o.dx, o.dy)); }
            for (const [w, css, k] of [[9, '#06090f', 0.15], [5, pal.warning, TUNING.trailAlpha]] as const) {
                line(g, w, css, k); let acc = reduceMotion ? 0 : -(now / 1000) * 40;
                for (let i = 1; i < trail.length; i++) { const a = trail[i - 1], b = trail[i]; dash(g, a, b, 16, 14, acc); acc += Math.hypot(b.x - a.x, b.y - a.y); }
            }
        }
        const cur = queue[0];
        if (cur != null && tut >= 4) {
            const o = targetGeom(cur), q = R(o.dx, o.dy);
            const pulse = (27 + wob(Math.sin(now / 250) * 4)) / ZOOM_BASE;
            line(g, 3 / ZOOM_BASE, pal.warning); g.strokeEllipse(q.x, q.y, pulse * 2, pulse);
        }
        // l'auto su cui saltare: un alone a terra, così si trova con la coda dell'occhio
        if (aimTarget) { const q = R(aimTarget.x, aimTarget.y), rr = 46 + wob(Math.sin(now / 140) * 4), css = pal.go; g.fillStyle(rgb(css)[0], 0.4); g.fillEllipse(q.x, q.y, rr * 2, rr); line(g, 5 / ZOOM_BASE, css); g.strokeEllipse(q.x, q.y, rr * 2, rr); }
        // giocatore: posizione (interpolata durante il salto) e quota (px schermo → mondo)
        const on = player.riding ? seat(player.riding) : { x: player.x, y: player.y, h: 0 };
        let px = on.x, py = on.y, base = on.h, airborne = false;
        if (jumpAnim) {
            const k = (now - jumpAnim.born) / (jumpAnim.dur * 1000);
            if (k >= 1) jumpAnim = null;
            else { px = jumpAnim.fx + (on.x - jumpAnim.fx) * k; py = jumpAnim.fy + (on.y - jumpAnim.fy) * k; base = jumpAnim.fromBase + (on.h - jumpAnim.fromBase) * k + Math.sin(k * Math.PI) * 26; airborne = true; }
        }
        if (!player.riding || airborne) { const s = R(px, py); g.fillStyle(0, 0.28); disc(g, s.x, s.y, 9 / ZOOM_BASE, 4.5 / ZOOM_BASE); }

        // ── oggetti ordinati per x+y ──
        const vis2 = (x: number, y: number, m: number): boolean => onScreen(iso(x, y), m);
        const night = daylight?.set(clamp((clockMin - CLOSE_MIN) / EVENING_MIN + 1, 0, 1)) ?? 0;
        const watched = aimTarget ? [player, aimTarget] : [player];
        buildings.forEach((b, i) => {
            const o = bImgs[i]; if (!o) return;
            const r = R(b.cx, b.cy);
            const seen = vis2(b.cx, b.cy, b.s + 200), lit = litImgs[i];
            put(o, spr(SHEET_CITY, 'giorno.' + b.type), r.x, r.y, b.sc, depthOf(b.cx, b.cy), seen);
            put(lit, night > 0 ? spr(SHEET_LIGHTS, 'luci.' + b.type) : null, r.x, r.y, b.sc, depthOf(b.cx, b.cy) + 0.01, seen);
            if (!o.visible) return;
            const alpha = watched.some(p => hides(o, b, p)) ? 0.35 : 1;
            if (o.alpha !== alpha) o.setAlpha(reduceMotion || Math.abs(alpha - o.alpha) < 0.03 ? alpha : o.alpha + (alpha - o.alpha) * 0.18);
            lit.setAlpha(night * o.alpha);
        });
        let lampN = 0;
        props.forEach((p, i) => {
            const o = pImgs[i]; if (!o) return;
            const s = spr(SHEET_ROAD, p.kind === 'tree' ? 'albero.' + p.seed % 3 : p.kind === 'lamp' ? 'arredo.lampione' : 'arredo.aiuola.' + p.seed % 3);
            const r = R(p.x, p.y); put(o, s, r.x, r.y, 1, depthOf(p.x, p.y), vis2(p.x, p.y, 60));
            if (p.kind === 'lamp') glowImgs[lampN++]?.setPosition(r.x, r.y - LAMP_HEAD / ZOOM_BASE).setDepth(depthOf(p.x, p.y) + 0.01).setAlpha(night).setVisible(night > 0 && o.visible);
        });
        OFFICES.forEach((o, id) => {
            const im = oImgs[id]; if (!im) return;
            const isCur = id === cur, done = served.has(id), col = isCur ? pal.warning : done ? pal.surfaceDone : pal.surfaceOffice;
            const r = R(o.bx, o.by); put(im, officeSpr(col), r.x, r.y, OFFICE_SCALE * (isCur ? 1.12 : 1), depthOf(o.bx, o.by), vis2(o.bx, o.by, 120));
        });
        if (homeImg) { const r = R(HOME.bx, HOME.by); put(homeImg, spr(SHEET_ROAD, 'casa'), r.x, r.y, HOME_SCALE, depthOf(HOME.bx, HOME.by), vis2(HOME.bx, HOME.by, 140)); }
        while (cImgs.length < cars.length) { const o = newImg(); if (!o) break; cImgs.push(o); }
        cImgs.forEach((o, i) => {
            const c = cars[i];
            if (!c) { if (o.visible) o.setVisible(false); return; }
            const r = R(c.x, c.y); put(o, carSpr(c), r.x, r.y, CAR_SCALE, depthOf(c.x, c.y), vis2(c.x, c.y, 80));
        });
        fences().forEach((f, i) => {
            const o = fImgs[i] ?? newImg(); if (!o) return; fImgs[i] = o;
            const r = R(f.x, f.y), d = Math.round((f.yaw / (2 * Math.PI) + view / 4) * 16 + 64) % 8;
            put(o, spr(SHEET_ROAD, `arredo.transenna.${d}`), r.x, r.y, 1, depthOf(f.x, f.y), vis2(f.x, f.y, 60));
        });
        if (!traffic.crash?.done) for (const o of fImgs) o.setVisible(false);
        if (playerImg) {
            // in piedi sul tetto, in volo fra due auto, a passo d'uomo o fermo
            const c = player.riding, aloft = c || airborne;
            if (c) facing = heading(c.ux, c.uy);
            const frame = aloft ? `omino.sale.${facing & ~1}` : walkAmt > 0.2 ? `omino.cammina.${facing}.${Math.floor(walkPhase) % 8}` : `omino.fermo.${facing}`;
            const r = R(px, py);
            put(playerImg, spr(SHEET_MAN, frame), r.x, r.y - base / ZOOM_BASE, 1, depthOf(player.x, player.y) + (c ? 0.5 : 0), true);
        }

        // ── sovrimpressione (px CSS dello schermo) ──
        gOver.setPosition(vx0, vy0).setScale(1 / zoom); ov.setPosition(vx0, vy0).setScale(1 / zoom);
        const G = gOver; G.clear(); textN = 0;
        OFFICES.forEach((o, id) => {
            if (!onScreen(iso(o.bx, o.by, 0), 80)) return;
            const isCur = id === cur, done = served.has(id), top = iso(o.bx, o.by, OFFICE_TOP * OFFICE_SCALE * (isCur ? 1.12 : 1) * sf);
            const tcol = isCur ? pal.warning : done ? pal.mutedText : pal.body;
            label((done ? '✓ ' : '') + officeShort(id), top.x, top.y - 8, isCur ? 13 : 11, isCur ? 'bold' : '600', tcol);
        });
        if (onScreen(iso(HOME.bx, HOME.by, 0), 100)) { const ap = iso(HOME.bx, HOME.by, 52 * HOME_SCALE * sf); label(t('buroLabelHome'), ap.x, ap.y - 5, 12, 'bold', pal.warning); }

        const tgt = aimTarget;
        if (tgt) {
            const col = pal.go;
            const from = iso(player.x, player.y, 16 * sf), roof = seat(tgt), to = iso(roof.x, roof.y, roof.h * sf);
            const mx = (from.x + to.x) / 2, my = Math.min(from.y, to.y) - 38;
            // arco tratteggiato che "scorre" verso l'auto (fermo con meno movimento)
            line(G, 4, col);
            const N = 28, pts: Vec[] = [];
            for (let k = 0; k <= N; k++) { const u = k / N, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u; pts.push({ x: a * from.x + b * mx + c * to.x, y: a * from.y + b * my + c * to.y }); }
            let acc = reduceMotion ? 0 : (now / 300) * 6;
            for (let k = 0; k < N; k++) { const L = Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].y - pts[k].y); dash(G, pts[k], pts[k + 1], 9, 8, acc); acc += L; }
            const tri = triangle(G, to.x, to.y, Math.atan2(to.y - my, to.x - mx), [[5, 0], [-13, -7], [-13, 7]]);
            fill(G, col); G.fillTriangle(tri[0].x, tri[0].y, tri[1].x, tri[1].y, tri[2].x, tri[2].y);
            const lp = iso(tgt.x, tgt.y, (roof.h + 20) * sf);
            label(t(player.riding ? 'buroSalta' : 'buroSali'), lp.x, lp.y - 10, 22, 'bold', col, 1, 6);
        }
        // Freccia dell'auto: una banda lungo tutta la fiancata verso cui sta per girare, bordata di nero con il giallo
        // che lampeggia dentro (il bordo la stacca dalla riga gialla a terra). Senza banda, va dritta.
        const lit = flash(280);
        for (const c of cars) {
            // svolta in arrivo, o quella che sta finendo
            const bend = signalOf(c);
            if (!bend || Math.hypot(c.x - player.x, c.y - player.y) > BLINK_NEAR || !onScreen(iso(c.x, c.y), 40)) continue;
            const side = bend > 0 ? 10 : -10, at = (along: number): Vec => iso(c.x - c.uy * side + c.ux * along, c.y + c.ux * side + c.uy * along, 8 * sf), a = at(-19), b = at(19), a1 = at(-22), b1 = at(22);
            if (lit && !reduceMotion && !lite) { G.lineStyle(15 * sf, 0xFFC83A, 0.25); G.lineBetween(a.x, a.y, b.x, b.y); }
            G.lineStyle(12 * sf, INK, 1); G.lineBetween(a1.x, a1.y, b1.x, b1.y);
            G.lineStyle(6.5 * sf, lit ? 0xFFC83A : 0x6B4A08, 1).lineBetween(a.x, a.y, b.x, b.y);
        }

        // Bussola: se lo sportello corrente è fuori schermo, una freccia sul bordo punta verso di esso.
        if (cur != null && tut >= 4) {
            const o = targetGeom(cur), tp = iso(o.dx, o.dy, 0);
            if (tp.x < 40 || tp.x > W - 40 || tp.y < topInset + 24 || tp.y > H - 40) {
                const cx = W / 2, cy = midY();
                let dx = tp.x - cx, dy = tp.y - cy; const dd = Math.hypot(dx, dy) || 1; dx /= dd; dy /= dd;
                const halfW = W / 2 - 34, halfH = (H - topInset) / 2 - 34;
                const tt = Math.min(halfW / Math.max(Math.abs(dx), 1e-3), halfH / Math.max(Math.abs(dy), 1e-3));
                const ax = cx + dx * tt, ay = Math.min(cy + dy * tt, H - 170);   // mai sotto i pulsanti
                G.fillStyle(INK, 0.5); G.fillCircle(ax, ay, 16);
                const tri = triangle(G, ax, ay, Math.atan2(dy, dx), [[12, 0], [-8, -8], [-8, 8]]);
                fill(G, pal.warning); G.fillTriangle(tri[0].x, tri[0].y, tri[1].x, tri[1].y, tri[2].x, tri[2].y);
            }
        }

        // Beacon del giocatore: marcatore bianco SEMPRE in cima sopra l'avatar, così non lo perdi dietro i palazzi.
        {
            const bp = iso(player.x, player.y, ((player.riding ? seat(player.riding).h : 0) + 36) * sf + wob(Math.sin(now / 320) * 2));
            G.fillStyle(INK, 0.55); G.fillEllipse(bp.x, bp.y - 5, 16, 9);
            G.fillStyle(0xeef4ff, 1); G.fillTriangle(bp.x - 7, bp.y - 12, bp.x + 7, bp.y - 12, bp.x, bp.y - 1);
            G.lineStyle(2, INK, 0.7); G.strokeTriangle(bp.x - 7, bp.y - 12, bp.x + 7, bp.y - 12, bp.x, bp.y - 1);
        }

        if (ring) { const k = (now - ring.born) / 430; if (k >= 1) ring = null; else { line(G, 3, pal.info, 1 - k); G.strokeCircle(ring.x, ring.y, 9 + k * 28); } }
        floats = floats.filter(f => now - f.born < 1300);
        const fs = Math.max(20, Math.round(W * 0.030));
        floats.forEach(f => { const k = (now - f.born) / 1300; label(f.text, f.x, f.y - k * 46, fs, 'bold', f.color, Math.min(1, (1 - k) * 1.4), 5); });
        for (let i = textN; i < texts.length; i++) if (texts[i].visible) texts[i].setVisible(false);
    }

    // ---- vista dalla strada ----
    // Un secondo modo di guardare la stessa partita: gli occhi stanno sul giocatore (a piedi o in piedi sul tetto).
    const PX_UNIT = 1.1, EYES = 17;   // px di quota per unità del mondo; altezza degli occhi
    let street = false, streetView: StreetView | null = null, streetLoading: Promise<StreetView> | null = null, streetLoop = 0, streetLast = 0, streetFor: unknown = null;
    const signs = streetEls.signs.getContext('2d');
    const officeModels: Placed[] = [];
    /** Lo sguardo: angolo sul piano e verso l'alto. In auto gira con lei; se si trascina resta lì fino a `until`, poi torna avanti. `own` = chi gioca ha già girato la testa da sé. */
    const gaze = { yaw: 0, pitch: -0.1, until: 0, own: false, car: null as Car | null, carYaw: 0 };
    const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
    const REST_CAR = -0.24, REST_FOOT = -0.06, REST_JUMP = -0.46;

    function sizeStreet(): void {
        const ratio = lite ? 1 : Math.min(dpr, 1.6);
        streetView?.resize(W, H, ratio);
        streetEls.signs.width = Math.round(W * dpr); streetEls.signs.height = Math.round(H * dpr);
    }
    async function setStreet(on: boolean): Promise<boolean> {
        if (on && !streetView) {
            try {
                streetLoading ??= import('./burocrazia.street').then(m => m.createStreetView(streetEls.scene, hooks.assetUrl('buro.modelli'), () => { streetView = null; void setStreet(false); hooks.onStreetLost(); }));
                streetView = await streetLoading;
            } catch (e: unknown) { console.error('Burocrazia: la prima persona non parte', e); streetLoading = null; startMap(); return false; }
            if (disposed) { streetView.dispose(); return false; }
            streetFor = null;
        }
        if (!on) startMap();
        if (on === street) return true;
        street = on; dropInputs(); floats = []; ring = null;
        faceRoute();
        if (tut < 4) setCoach(tut);
        cancelAnimationFrame(streetLoop);
        if (on) {
            sizeStreet(); game?.loop.sleep(); streetLast = performance.now();
            const tick = (now: number): void => {
                streetLoop = requestAnimationFrame(tick); frame(now - streetLast); streetLast = now;
                workEMA += (performance.now() - workStart - workEMA) * 0.08;
            };
            streetLoop = requestAnimationFrame(tick);
        } else { centerOn(player.x, player.y); if (game?.isBooted) game.loop.wake(); }
        return true;
    }

    /** Si parte guardando verso la prima via da prendere, non un muro. */
    function faceRoute(): void {
        const n = routePath.map(k => nodes[k]).find(p => Math.hypot(p.x - player.x, p.y - player.y) > 60) ?? nodes[HOME.n];
        gaze.yaw = player.riding ? Math.atan2(player.riding.uy, player.riding.ux) : Math.atan2(n.y - player.y, n.x - player.x);
        gaze.pitch = REST_FOOT; gaze.until = 0; gaze.car = null; gaze.own = false;
    }
    /** Trascinando si gira la testa: come tirare la scena con il dito. */
    function turnHead(dx: number, dy: number): void {
        const k = 2.2 / Math.max(420, Math.min(W, 900));
        gaze.yaw = wrap(gaze.yaw - dx * k); gaze.pitch = clamp(gaze.pitch + dy * k, -0.75, 0.6); gaze.until = performance.now() + 1800; gaze.own = true;
    }
    /** A piedi: sinistra e destra girano, su e giù camminano. Restituisce il passo, da -1 a 1 (indietro si va piano). */
    function steer(dt: number): number {
        const jm = Math.hypot(joyVec.x, joyVec.y), joy = joyActive && jm > 0.12;
        const side = joy ? joyVec.x : (held.E ? 1 : 0) - (held.W ? 1 : 0), go = joy ? -joyVec.y : (held.N ? 1 : 0) - (held.S ? 1 : 0);
        if (side) gaze.own = true;
        gaze.yaw = wrap(gaze.yaw + side * Math.abs(side) * 1.5 * dt);
        if (go > 0.12 && Math.abs(side) < 0.6) goAround(dt);
        return Math.abs(go) < 0.12 ? 0 : go < 0 ? go * 0.6 : go;
    }
    let dodge = 0, dodgeUntil = 0;   // da che parte si sta girando attorno a un palazzo (-1, 1) e fino a quando vale: cambiare idea a ogni passo inchioda sul posto
    /** Un palazzo davanti non deve fermare chi cammina dritto: lo sguardo piega verso il lato libero più vicino. Alla porta della meta no. */
    function goAround(dt: number): void {
        const door = queue.length ? targetGeom(queue[0]) : null;
        const free = (a: number): boolean => [10, 20, 30].every(d => !blocked(player.x + Math.cos(gaze.yaw + a) * d, player.y + Math.sin(gaze.yaw + a) * d));
        if (free(0) || (door && Math.hypot(player.x - door.dx, player.y - door.dy) < 70)) return;
        const now = performance.now(); if (now > dodgeUntil) dodge = 0; dodgeUntil = now + 2500;
        if (!dodge) for (let a = 0.2; a < 2.4 && !dodge; a += 0.2) dodge = free(a) ? 1 : free(-a) ? -1 : 0;
        gaze.yaw = wrap(gaze.yaw + dodge * 2.2 * dt);
    }
    /** Dove porta lo sguardo da sé, in auto: di lato quanto basta a vedere l'auto su cui saltare, o dentro la curva che arriva. */
    function glance(c: Car, yaw: number): number {
        if (reduceMotion) return 0;
        if (aimTarget) {
            const to = wrap(Math.atan2(aimTarget.y - player.y, aimTarget.x - player.x) - yaw), over = Math.abs(to) - (streetView?.halfAngle() ?? 0.5) * 0.6;
            return over > 0 ? Math.sign(to) * Math.min(over, 1.2) : 0;
        }
        return c.n === null || (1 - c.prog) * leg(c.a, c.b).len < 170 ? clamp(signalOf(c) * 0.35, -0.45, 0.45) : 0;
    }
    function followGaze(dt: number): void {
        const c = player.riding, k = 1 - Math.exp(-dt * 4), free = performance.now() < gaze.until;
        const swing = (to: number, rate: number): void => { gaze.yaw = wrap(gaze.yaw + clamp(wrap(to - gaze.yaw) * k, -rate * dt, rate * dt)); };   // mai di scatto: dà il mal di mare
        if (c && jumpAnim) {   // in volo si guarda il tetto su cui si atterra (dt qui è rallentato)
            const real = dt / (reduceMotion ? 1 : 0.45), q = 1 - Math.exp(-real * 9), on = seat(c);
            gaze.yaw = wrap(gaze.yaw + clamp(wrap(Math.atan2(on.y - jumpAnim.fy, on.x - jumpAnim.fx) - gaze.yaw) * q, -4.5 * real, 4.5 * real));
            gaze.pitch += (REST_JUMP - gaze.pitch) * q; gaze.until = 0; gaze.car = null;
            return;
        }
        if (c) {
            const yaw = Math.atan2(c.uy, c.ux);
            if (gaze.car === c) gaze.yaw = wrap(gaze.yaw + wrap(yaw - gaze.carYaw));   // curva l'auto, curva lo sguardo
            gaze.carYaw = yaw;
            const side = (held.E ? 1 : 0) - (held.W ? 1 : 0);
            if (side) { gaze.yaw = wrap(gaze.yaw + side * 2.6 * dt); gaze.until = performance.now() + 900; }   // in auto i tasti di lato girano la testa
            else if (!free) swing(yaw + glance(c, yaw), 2);
        }
        else if (tut < 2 && aimTarget && !gaze.own) gaze.yaw = wrap(gaze.yaw + wrap(Math.atan2(aimTarget.y - player.y, aimTarget.x - player.x) - gaze.yaw) * k * 0.5);   // primo tutorial: si guarda l'auto su cui salire
        gaze.car = c;
        if (!free) gaze.pitch += ((c ? REST_CAR : REST_FOOT) - gaze.pitch) * k;
    }
    /** L'auto sotto il dito, dalla strada: fra quelle toccate la più vicina. */
    function carAhead(x: number, y: number): Car | null {
        let best: Car | null = null, near1 = Infinity;
        for (const c of cars) {
            if (c === player.riding) continue;
            const p = streetView?.project(c.x, c.y, 8); if (!p || p.depth < 4 || p.depth > near1) continue;
            const edge = streetView!.project(c.x, c.y, 28), r = clamp(Math.abs(edge.y - p.y) * 1.3, 30, 200);
            if (Math.hypot(p.x - x, p.y - y) < r && inSight(c)) { near1 = p.depth; best = c; }
        }
        return best;
    }
    /** Nessun palazzo fra il giocatore e l'auto? */
    function inSight(c: Vec): boolean {
        const dx = c.x - player.x, dy = c.y - player.y, steps = Math.ceil(Math.hypot(dx, dy) / 22);
        for (let i = 1; i < steps; i++) {
            const x = player.x + dx * i / steps, y = player.y + dy * i / steps;
            if (buildings.some(b => Math.abs(x - b.cx) < b.s * b.sc && Math.abs(y - b.cy) < b.s * b.sc)) return false;
        }
        return true;
    }

    /** Il suolo della città, dal prato alle strisce: lo stesso di `buildStatic`, più le zebre che dall'alto non servono. */
    function paintGround(g: Ground): void {
        const road = 2 * ROAD_HALF, walk = road + 2 * SIDEWALK_W, F = 4000;
        g.poly([{ x: -F, y: -F }, { x: worldW + F, y: -F }, { x: worldW + F, y: worldH + F }, { x: -F, y: worldH + F }], CITY.ground);
        blocks.forEach((q, b) => { if (squares.has(b) || parks.has(b)) g.poly(q.map(n => nodes[n]), squares.has(b) ? CITY.sidewalk : CITY.park); });
        ponds.forEach(p => { for (const [k, css] of [[1.1, CITY.sidewalk], [1, CITY.water]] as const) g.poly(RIM.map((v, n) => { const w = p.r * k * (1 + 0.13 * Math.sin(n * 0.63 + p.x)); return { x: p.x + v.x * w, y: p.y + v.y * w }; }), css); });
        const legs = STREETS.map(([a, b]) => leg(a, b));
        legs.forEach(l => g.band(l.a, l.b, walk, CITY.sidewalk)); nodes.forEach(n => g.disc(n.x, n.y, walk / 2, CITY.sidewalk));
        legs.forEach(l => { g.band(l.a, l.b, road + 2, '#a9a397'); }); nodes.forEach(n => g.disc(n.x, n.y, road / 2 + 1, '#a9a397'));   // il cordolo
        legs.forEach(l => g.band(l.a, l.b, road, CITY.road)); nodes.forEach(n => g.disc(n.x, n.y, road / 2, CITY.road));
        for (const l of legs) {
            const at = (d: number): Vec => ({ x: l.a.x + l.x * d, y: l.a.y + l.y * d }), inset = Math.min(l.len / 2 - 1, ROAD_HALF + 34);
            g.dash(at(inset), at(l.len - inset), 2, 18, 16, 0, '#f4f4f0', 0.85);
            for (const s of [-1, 1]) g.dash({ x: at(inset).x - l.y * s * (LANE_OFF + LANE_GAP / 2), y: at(inset).y + l.x * s * (LANE_OFF + LANE_GAP / 2) }, { x: at(l.len - inset).x - l.y * s * (LANE_OFF + LANE_GAP / 2), y: at(l.len - inset).y + l.x * s * (LANE_OFF + LANE_GAP / 2) }, 1.2, 9, 22, 0, '#f4f4f0', 0.45);
            if (l.len > 4 * ROAD_HALF) for (const d of [ROAD_HALF + 10, l.len - ROAD_HALF - 24]) for (let o = -ROAD_HALF + 6; o < ROAD_HALF - 3; o += 11) {
                const p = at(d), q = at(d + 14); g.band({ x: p.x - l.y * o, y: p.y + l.x * o }, { x: q.x - l.y * o, y: q.y + l.x * o }, 5.5, '#f4f4f0', 0.85);
            }
        }
        roundabouts.forEach(id => { const n = nodes[id]; g.disc(n.x, n.y, RB_ISLAND, CITY.sidewalk); g.disc(n.x, n.y, RB_ISLAND * 0.8, CITY.island); });
    }
    function buildStreet(view3: StreetView): void {
        officeModels.length = 0;
        OFFICES.forEach(o => officeModels.push({ model: 'ufficio', x: o.bx, y: o.by, scale: OFFICE_SCALE, tint: pal.surfaceOffice }));
        view3.setCity(paintGround, [
            ...buildings.map(b => ({ model: 'palazzo.' + b.type, x: b.cx, y: b.cy, scale: b.sc })),
            ...props.map(p => ({ model: p.kind === 'tree' ? 'albero.' + p.seed % 3 : p.kind === 'lamp' ? 'lampione' : 'aiuola.' + p.seed % 3, x: p.x, y: p.y, scale: 1, yaw: p.seed % 6 })),
            ...[...roundabouts].map(id => ({ model: 'aiuola.0', x: nodes[id].x, y: nodes[id].y, scale: 1.7 })),
            { model: 'casa', x: HOME.bx, y: HOME.by, scale: HOME_SCALE }, ...officeModels,
        ], props.filter(p => p.kind === 'lamp'));
        streetFor = buildings; faceRoute();
    }

    interface Paper { x: number; y: number; vx: number; vy: number; css: string; born: number; size?: number; }
    let papers: Paper[] = [];
    /** Qualche modulo che sfugge di mano al momento del salto. */
    function throwSheets(): void {
        if (reduceMotion) return;
        for (let i = 0; i < 6; i++) papers.push({ x: W * (0.3 + 0.4 * Math.random()), y: H * 0.9, vx: (Math.random() - 0.5) * W * 0.7, vy: -(240 + Math.random() * 260), css: '#ffffff', born: performance.now(), size: 3 });
    }
    /** In volo: aria che scorre ai bordi e le braccia tese in avanti. */
    function flight(c: CanvasRenderingContext2D, arc: number, now: number): void {
        const far = Math.hypot(W, H) / 2;
        c.save(); c.lineCap = 'round'; c.translate(W / 2, H * 0.5); c.strokeStyle = '#ffffff'; c.globalAlpha = 0.5 * arc;
        for (let i = 0; i < 26; i++) {
            const a = i / 26 * Math.PI * 2 + (i * 7 % 5) * 0.05, s = ((now / 260 + i * 0.37) % 1), r = far * (0.62 + s * 0.4);
            c.lineWidth = 2 + (i % 3); c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * (r + far * 0.13), Math.sin(a) * (r + far * 0.13)); c.stroke();
        }
        c.restore();
        const u = Math.min(W, H) / 400;
        for (const side of [-1, 1]) {
            const sx = W / 2 + side * Math.min(W * 0.42, 250 * u), sy = H + 60 * u, hx = W / 2 + side * Math.min(W * 0.3, 165 * u), hy = H + 40 * u - 150 * u * arc;
            const stroke = (w: number, css: string, x0: number, y0: number, x1: number, y1: number): void => { c.lineCap = 'round'; c.lineWidth = w * u; c.strokeStyle = css; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
            const cuff = 0.62, cx = sx + (hx - sx) * cuff, cy = sy + (hy - sy) * cuff;
            stroke(42, '#0a0e16', sx, sy, cx, cy); stroke(36, '#f4f1ea', sx, sy, cx, cy);
            for (const [grow, css] of [[6, '#0a0e16'], [0, '#f0b48c']] as const) {
                stroke(24 + grow, css, cx, cy - 8 * u, hx, hy);
                c.beginPath(); c.fillStyle = css; c.arc(hx, hy, (17 + grow / 2) * u, 0, 7); c.fill();
                for (let f = 0; f < 4; f++) { const a = -Math.PI / 2 + (f - 1.5) * 0.3, r = f === 0 || f === 3 ? 31 : 36; stroke(8 + grow, css, hx + Math.cos(a) * 13 * u, hy + Math.sin(a) * 13 * u, hx + Math.cos(a) * r * u, hy + Math.sin(a) * r * u); }
                stroke(9 + grow, css, hx - side * 10 * u, hy + 4 * u, hx - side * 29 * u, hy - 8 * u);   // pollice, verso il centro
            }
        }
    }
    function throwPaper(big: boolean): void {
        if (reduceMotion) return;
        const mixCss = big ? CONFETTI_GOLD : CONFETTI_MIX;
        papers = Array.from({ length: big ? 110 : 60 }, (_, i) => ({ x: W / 2, y: H * 0.62, vx: (Math.random() - 0.5) * W * 0.9, vy: -(260 + Math.random() * 420), css: mixCss[i % mixCss.length], born: performance.now() }));
    }
    const hexOf = (css: string): string => '#' + rgb(css)[0].toString(16).padStart(6, '0');

    function renderStreet(): void {
        const v = streetView; if (!v || !signs) return;
        if (streetFor !== buildings) buildStreet(v);
        const now = performance.now(), cur = queue[0], ride = player.riding, goal = cur != null && tut >= 4 ? targetGeom(cur) : null;
        // occhi: sul tetto, a terra col passo che dondola, o in volo fra i due
        const on = ride ? seat(ride) : { x: player.x, y: player.y, h: 0 };
        let ex = on.x, ey = on.y, base = on.h / PX_UNIT, air = 0;   // air: 0 a terra, poi 0-1 lungo il volo
        if (jumpAnim) {
            const k = (now - jumpAnim.born) / (jumpAnim.dur * 1000);
            if (k >= 1) { jumpAnim = null; landed = now; Sound.thud(); hooks.onLand(); }
            else { air = k; ex = jumpAnim.fx + (on.x - jumpAnim.fx) * k; ey = jumpAnim.fy + (on.y - jumpAnim.fy) * k; base = (jumpAnim.fromBase + (on.h - jumpAnim.fromBase) * k) / PX_UNIT + (reduceMotion ? 0 : Math.sin(k * Math.PI) * 24); }
        }
        const since = (now - landed) / 1000, arc = reduceMotion ? 0 : Math.sin(air * Math.PI);
        if (!reduceMotion && since < 0.6) base -= 8 * Math.exp(-6 * since) * Math.sin(15 * since);   // le ginocchia che si piegano all'atterraggio
        // in auto ci si tiene un passo indietro, così il tetto che si ha sotto i piedi si vede sempre (in verticale si vede già)
        const lean = ride && W > H ? 9 * (air || 1) : 0, tall = ride && W > H ? 13 : EYES;
        const eye = { x: ex - Math.cos(gaze.yaw) * lean, y: ey - Math.sin(gaze.yaw) * lean, wide: 1 + arc * 0.16, z: base + tall + (ride ? 0 : wob(Math.sin(walkPhase) * walkAmt * 0.5)), yaw: gaze.yaw, pitch: gaze.pitch };

        OFFICES.forEach((_, id) => { officeModels[id].tint = hexOf(id === cur ? pal.warning : served.has(id) ? pal.surfaceDone : pal.surfaceOffice); });
        const blink = flash(280), go = hexOf(pal.go), moving: Placed[] = cars.filter(c => c === ride || jumpAnim || Math.hypot(c.x - ex, c.y - ey) > 30).map(c => ({   // a piedi un'auto addosso riempirebbe la vista del suo interno
            model: 'auto.' + CAR_TYPES[c.ti], x: c.x, y: c.y, scale: CAR_SCALE, yaw: Math.atan2(c.uy, c.ux), tint: c.color, glow: jumpAnim && c === ride ? 0.4 : c === aimTarget ? 0.35 + wob(Math.sin(now / 140) * 0.15) : 0,
            band: Math.hypot(c.x - player.x, c.y - player.y) < BLINK_NEAR ? Math.sign(signalOf(c)) * (blink ? 1 : 0.5) : 0,
        }));
        for (const f of fences()) moving.push({ model: 'transenna', x: f.x, y: f.y, yaw: f.yaw, scale: 1 });
        v.draw(eye, clamp((clockMin - CLOSE_MIN) / EVENING_MIN + 1, 0, 1), moving, g => {
            const trail: Vec[] = routePath.map(n => nodes[n]);
            if (trail.length && goal) {
                trail.unshift({ x: player.x, y: player.y }); trail.push({ x: goal.dx, y: goal.dy });
                for (const [w, css, a] of [[13, '#20242c', 0.15], [8, hexOf(pal.warning), TUNING.trailAlpha]] as const) {
                    let acc = reduceMotion ? 0 : -(now / 1000) * 40;
                    for (let i = 1; i < trail.length; i++) { const p = trail[i - 1], q = trail[i]; g.dash(p, q, w, 26, 18, acc, css, a); acc += Math.hypot(q.x - p.x, q.y - p.y); }
                }
            }
            if (goal) g.ring(goal.dx, goal.dy, 26 + wob(Math.sin(now / 250) * 3), 5, hexOf(pal.warning));
            if (since < 0.45 && ride) g.ring(ride.x, ride.y, 24 + since * 90, 7 * (1 - since / 0.45), '#ffffff');
            if (air && ride) g.disc(ride.x, ride.y, 34, hexOf(pal.go), 0.6);   // dove si atterra
            if (aimTarget) g.disc(aimTarget.x, aimTarget.y, 32 + wob(Math.sin(now / 140) * 3), go, 0.55);
        }, goal ? { x: goal.dx, y: goal.dy } : null);

        // ── segni e scritte, in px CSS ──
        const c2 = signs; c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, W, H); c2.textAlign = 'center'; c2.lineJoin = 'round';
        const text = (s: string, x: number, y: number, size: number, color: string, alpha = 1, bold = true): void => {
            c2.globalAlpha = alpha; c2.font = `${bold ? 700 : 600} ${size}px ${FONT}`; c2.lineWidth = size / 4 + 1; c2.strokeStyle = 'rgba(6,9,15,.85)'; c2.strokeText(s, x, y); c2.fillStyle = color; c2.fillText(s, x, y); c2.globalAlpha = 1;
        };
        const shape = (x: number, y: number, ang: number, k: number, pts: readonly (readonly [number, number])[], color: string): void => {
            c2.save(); c2.translate(x, y); c2.rotate(ang); c2.scale(k, k); c2.beginPath(); pts.forEach(([px, py], i) => i ? c2.lineTo(px, py) : c2.moveTo(px, py)); c2.closePath();
            c2.lineWidth = 4; c2.strokeStyle = 'rgba(6,9,15,.8)'; c2.stroke(); c2.fillStyle = color; c2.fill(); c2.restore();
        };
        const HEAD = [[13, 0], [-9, -10], [-9, 10]] as const;
        const meters = (o: Vec): string => `${Math.max(5, Math.round(Math.hypot(o.x - player.x, o.y - player.y) / 45) * 5)} m`;
        /** Freccia che entra con un verso ed esce con un altro (radianti, 0 = in su): la curva che un'auto farà. */
        const bent = (x: number, y: number, k: number, from: number, to: number, color: string, edge: string): void => {
            c2.save(); c2.translate(x, y); c2.scale(k, k); c2.lineCap = 'round';
            const ax = -Math.sin(from) * 15, ay = Math.cos(from) * 15, bx = Math.sin(to) * 10, by = -Math.cos(to) * 10;
            for (const [w, css] of [[11, edge], [6, color]] as const) {
                c2.lineWidth = w; c2.strokeStyle = css; c2.beginPath(); c2.moveTo(ax, ay); c2.quadraticCurveTo(0, 0, bx, by); c2.stroke();
                c2.save(); c2.translate(bx, by); c2.rotate(to); c2.beginPath(); c2.moveTo(0, -11); c2.lineTo(9, 1); c2.lineTo(-9, 1); c2.closePath(); c2.lineWidth = w - 6; if (w > 6) c2.stroke(); c2.fillStyle = css; c2.fill(); c2.restore();
            }
            c2.restore();
        };
        const under = topInset + (tut < 4 ? 110 : 0);   // finché c'è il tutorial, sotto il suo riquadro
        const top = under + 34 + (ride && tut >= 4 ? 84 : 0), left = 46;
        if (arc) flight(c2, arc, now);

        // la meta: il suo nome resta sempre sullo schermo, sul bordo se è altrove. Gli altri uffici tacciono: un nome solo da seguire
        if (goal && cur != null && !(aimTarget && ride)) {   // un richiamo alla volta: quando c'è da saltare, si salta
            const p = v.project(goal.dx, goal.dy, 60), name = isHome(cur) ? t('buroLabelHome') : officeShort(cur), accent = '#ffd640';
            if (p.depth > 10 && p.x > left && p.x < W - left) { const y = clamp(p.y, top + 20, H - 220); text(name, p.x, y - 16, 17, accent); text(meters({ x: goal.dx, y: goal.dy }), p.x, y, 13, '#ffffff'); }
            else {
                const side = wrap(Math.atan2(goal.dy - player.y, goal.dx - player.x) - gaze.yaw) > 0 ? 1 : -1, x = side > 0 ? W - 26 : 26, y = H * 0.42;
                shape(x, y, side > 0 ? 0 : Math.PI, 1.2, HEAD, accent);
                c2.textAlign = side > 0 ? 'right' : 'left'; text(name, x + side * 12, y - 22, 14, accent); text(meters({ x: goal.dx, y: goal.dy }), x + side * 12, y + 32, 12, '#ffffff'); c2.textAlign = 'center';
            }
        }
        // l'auto su cui saltare: freccia sopra il tetto, o sul bordo se sta di lato o dietro
        if (aimTarget) {
            const p = v.project(aimTarget.x, aimTarget.y, 38), word = t(ride ? 'buroSalta' : 'buroSali'), bob = wob(Math.sin(now / 160) * 5);
            // accanto alla scritta, dove andrà quell'auto vista da qui: la sua fiancata può essere quella nascosta
            const from = wrap(Math.atan2(aimTarget.uy, aimTarget.ux) - gaze.yaw), to = from + signalOf(aimTarget);
            if (p.depth > 6 && p.x > 30 && p.x < W - 30) { const y = clamp(p.y, top + 40, H - 170); shape(p.x, y - 14 + bob, Math.PI / 2, 1.6, HEAD, go); text(word, p.x - 16, y - 40 + bob, 24, go); bent(p.x + c2.measureText(word).width / 2 + 6, y - 48 + bob, 0.95, from, to, go, 'rgba(6,9,15,.9)'); }
            else {
                const right = wrap(Math.atan2(aimTarget.y - player.y, aimTarget.x - player.x) - gaze.yaw) > 0, x = right ? W - 30 : 30, y = H * 0.58;
                shape(x + bob, y, right ? 0 : Math.PI, 1.9, HEAD, go); c2.textAlign = right ? 'right' : 'left'; text(word, right ? W - 14 : 14, y - 28, 22, go); c2.textAlign = 'center'; bent(right ? W - 32 : 32, y - 70, 0.95, from, to, go, 'rgba(6,9,15,.9)');
            }
        }
        papers = papers.filter(p => now - p.born < 1500);
        for (const p of papers) { const s = (now - p.born) / 1000; c2.globalAlpha = Math.min(1, 2.4 - s * 1.6); c2.fillStyle = p.css; c2.save(); c2.translate(p.x + p.vx * s, p.y + p.vy * s + 330 * s * s); c2.rotate(s * 7 + p.vx); const z = p.size ?? 1; c2.fillRect(-5 * z, -3 * z, 10 * z, 6 * z); c2.restore(); }
        c2.globalAlpha = 1;
        floats = floats.filter(f => now - f.born < 1300);
        const size = Math.max(20, Math.min(34, Math.round(W * 0.03)));
        floats.forEach(f => { const k = (now - f.born) / 1300; text(f.text, f.x, f.y - k * 46, size, f.color === pal.success ? '#8dff7a' : f.color === pal.danger ? '#ff8f8f' : hexOf(f.color), Math.min(1, (1 - k) * 1.4)); });
    }

    // ---- zoom fluido ----
    // Rotella e bottoni spostano un BERSAGLIO; lo zoom lo raggiunge in ~0,2 s tenendo fermo il centro dello
    // schermo (prima saltava di colpo e la camera recuperava a strappi).
    let zoomTarget = zoom;
    function setZoom(z: number): void {
        const cx = (camX + W / 2) / zoom, cy = (camY + midY()) / zoom;   // punto del mondo al centro dello schermo
        zoom = z; camX = cx * zoom - W / 2; camY = cy * zoom - midY(); clampCamera();
    }
    function easeZoom(dt: number): void {
        if (zoom === zoomTarget) return;
        const k = 1 - Math.exp(-Math.min(dt, 0.1) * 16), z = zoom + (zoomTarget - zoom) * k;
        setZoom(Math.abs(zoomTarget - z) < 0.002 ? zoomTarget : z);
    }

    // ---- festa del timbro (particelle Phaser) ----
    // Coriandoli che schizzano dallo sportello appena timbrato; più fitti e dorati sull'ultimo timbro.
    // Niente con meno movimento: il riscontro resta la scritta e il suono.
    let pendingBurst: { oid: number; big: boolean } | null = null;
    // Un fotogramma per colore (non il tint: il renderer Canvas2D di Phaser lo ignora e uscirebbero bianchi).
    const CONFETTI_GOLD = ['#FFD23F', '#FFE7A6', '#F2B441'], CONFETTI_MIX = ['#9CE37D', '#38E1C6', '#FFD23F', '#F58CC1', '#B084F5'];
    let confetti: PhaserT.GameObjects.Particles.ParticleEmitter | null = null;
    function burst(x: number, y: number, big: boolean): void {
        if (street) { throwPaper(big); return; }
        if (!scene || reduceMotion) return;
        const all = [...CONFETTI_GOLD, ...CONFETTI_MIX];
        if (!confetti) {
            if (!scene.textures.exists('buro.confetti')) {
                const off = document.createElement('canvas'); off.width = 8 * all.length; off.height = 5;
                const c = off.getContext('2d'); if (!c) return;
                all.forEach((col, i) => { c.fillStyle = col; c.fillRect(i * 8, 0, 8, 5); });
                const tex = scene.textures.addCanvas('buro.confetti', off);
                all.forEach((_, i) => tex?.add(String(i), 0, i * 8, 0, 8, 5));
            }
            confetti = scene.add.particles(0, 0, 'buro.confetti', {
                emitting: false, lifespan: { min: 800, max: 1400 }, speed: { min: 140, max: 380 }, angle: { min: 205, max: 335 },
                gravityY: 480, rotate: { min: 0, max: 360 }, scale: { start: 1.3, end: 0.5 }, alpha: { start: 1, end: 0 },
            }).setDepth(D_OVER - 1);
        }
        const from = big ? 0 : CONFETTI_GOLD.length, n = big ? CONFETTI_GOLD.length : CONFETTI_MIX.length;
        confetti.setEmitterFrame(Array.from({ length: n }, (_, i) => String(from + i)));   // oro sull'ultimo timbro, colori sugli altri
        const r = raw(x, y);
        confetti.explode(big ? 110 : 50, r.x, r.y - 30 / ZOOM_BASE);
    }

    // ---- loop (quello di Phaser) ----
    let prevCrit = false;
    // Qualità adattiva: misura il tempo-frame (EMA) e, se il device resta lento per qualche secondo
    // (dopo un warmup che ignora il caricamento delle texture), passa in "lite" UNA volta — meno auto +
    // niente alone sulle frecce — e avvisa l'utente. Gli spike isolati (cambio tab, GC) sono ignorati.
    let pace = 1;   // velocità del mondo: vedi TUNING.yourTurn
    let frameEMA = 16, workEMA = 4, workStart = 0, warmupMs = 0, slowMs = 0;
    /** Quanto piove adesso, 0-1: sale, scroscia a ondate, smette. Lo stesso numero muove le gocce e il loro rumore. */
    let rainAt = Infinity;
    let rainView: Rain | null = null;   // si prepara alla prima goccia
    function planRain(): void { rainAt = clockMin + 25 + Math.random() * Math.max(0, Math.min(200, CLOSE_MIN - TUNING.rain.last - 40 - clockMin)); }
    function weather(now: number): void {
        const { last, fade } = TUNING.rain, k = tut < 4 ? 0 : clamp(Math.min(clockMin - rainAt, rainAt + last - clockMin) / fade, 0, 1);
        const gust = k * (0.8 + 0.2 * Math.sin(now / 1700) * Math.sin(now / 610));
        if (gust > 0) rainView ??= createRain(streetEls.scene, reduceMotion);
        rainView?.lens(street); rainView?.hold(userPaused); rainView?.level(gust); Sound.rain(gust);
    }
    /** Cosa si sente da qui: le auto più vicine, a destra o a sinistra secondo dove si guarda (strada) o dove sono sullo schermo (mappa). */
    let listened = 0;
    function listen(now: number): void {
        if (now - listened < 60) return;
        listened = now; weather(now);
        const { voices, far, own, pitch } = TUNING.engines, here = iso(player.x, player.y), heard: Heard[] = [];
        for (const c of cars) {
            const dx = c.x - player.x, dy = c.y - player.y, mine = c === player.riding, dist = mine ? own : Math.hypot(dx, dy);
            if (c.hurt || dist > far) continue;
            const side = mine ? 0 : street ? (dy * Math.cos(gaze.yaw) - dx * Math.sin(gaze.yaw)) / Math.max(dist, 40) : (iso(c.x, c.y).x - here.x) / (W / 2);
            heard.push({ car: c, dist, side, rev: clamp(c.v / (TUNING.carSpeed * 1.25), 0, 1), pitch: pitch[CAR_TYPES[c.ti]] });
        }
        Sound.engines(heard.sort((a, b) => a.dist - b.dist).slice(0, voices), !paused && !won && !lost);
    }
    function frame(rawMs: number): void {
        if (disposed) return;
        workStart = performance.now();
        // Auto-riparazione: se una race SSR/hydration ha lasciato il canvas non dimensionato
        // (stage cresciuto ma ResizeObserver non scattato), ridimensiona qui invece di disegnare nel nulla.
        if (stageEl.clientWidth !== W || stageEl.clientHeight !== H) setupCanvas();
        const real = Math.min(0.05, rawMs / 1000);
        pace += ((player.riding && tut >= 4 ? aimTarget ? TUNING.yourTurn : TUNING.cruise : 1) - pace) * (1 - Math.exp(-real * 7));
        easeZoom(rawMs / 1000); update(real * (street && jumpAnim && !reduceMotion ? 0.45 : pace)); if (street) renderStreet(); else render();
        listen(performance.now());
        const frameMs = rawMs > 120 ? frameEMA : rawMs;   // ignora spike isolati (tab nascosta/GC)
        frameEMA += (frameMs - frameEMA) * 0.08; warmupMs += frameMs;
        if (!lite && warmupMs > 2500) {                    // valuta solo dopo il warmup di caricamento
            if (frameEMA > TUNING.perfSlowMs || (frameEMA > 30 && workEMA > TUNING.perfBusyMs)) slowMs += frameMs; else slowMs = Math.max(0, slowMs - frameMs * 2);
            if (slowMs > TUNING.perfSustainMs) { lite = true; perfScale = TUNING.perfLiteScale; setCarCount(Math.round(desiredCars(clockMin) * perfScale)); sizeStreet(); hooks.onPerfNotice(); }
        }
        const crit = clockMin >= CLOSE_MIN - 60;
        if (crit && !prevCrit && !won && !lost) Sound.play('warn');   // tocco sonoro all'ultima ora
        prevCrit = crit;
    }

    // ---- input pubblico ----
    const MOVE: Record<string, string> = { KeyW: 'N', KeyS: 'S', KeyA: 'W', KeyD: 'E', ArrowUp: 'N', ArrowDown: 'S', ArrowLeft: 'W', ArrowRight: 'E' };
    const pressed = new Set<string>();
    function syncHeld(): void {
        held.N = pressed.has('KeyW') || pressed.has('ArrowUp');
        held.S = pressed.has('KeyS') || pressed.has('ArrowDown');
        held.W = pressed.has('KeyA') || pressed.has('ArrowLeft');
        held.E = pressed.has('KeyD') || pressed.has('ArrowRight');
    }
    function dropInputs(): void { pressed.clear(); syncHeld(); joyActive = false; joyVec.x = 0; joyVec.y = 0; }

    /** Scena pronta: camera (origine in alto a sinistra: lo scorrimento è il punto del mondo in quell'angolo) e strati del frame. */
    function onCreate(sc: PhaserT.Scene, sheets: readonly Sheet[]): void {
        scene = sc;
        sc.game.events.on('postrender', () => { workEMA += (performance.now() - workStart - workEMA) * 0.08; });
        for (const sheet of sheets) addSheet(sc.textures, sheet, FOGLI[sheet.id]);
        void fetchLights().catch((e: unknown) => console.error('Burocrazia: le luci della sera non sono arrivate, i palazzi restano spenti', e));
        sc.cameras.main.setOrigin(0, 0).setBackgroundColor(pal.void);
        daylight = createDaylight(sc, D_OVER - 2);
        gUnder = sc.add.graphics().setDepth(D_UNDER);
        gOver = sc.add.graphics().setDepth(D_OVER);
        ov = sc.add.container(0, 0).setDepth(D_OVER + 1);
        if (street) game?.loop.sleep();
    }

    // avvio: lo stato logico parte SUBITO (benvenuto/ripresa partita via hooks); il disegno lo sceglie il componente
    // con `setStreet`. Phaser e i fogli della mappa si scaricano solo se la mappa si apre davvero.
    setupCanvas(); reset(true);
    let mapStarted = false;
    function startMap(): void {
        if (mapStarted || disposed) return;
        mapStarted = true;
        const firstSheets = [SHEET_ROAD, SHEET_CARS, SHEET_MAN, SHEET_CITY];
        void Promise.all([loadPhaser(), ...firstSheets.map(id => loadSheet(id, hooks.assetUrl(id)))]).then(([P, ...sheets]) => {
            if (disposed) return;
            game = new P.Game({
                type: hardwareWebGL() ? P.WEBGL : P.CANVAS, canvas, width: Math.round(W * dpr), height: Math.round(H * dpr),
                backgroundColor: pal.void, banner: false, autoFocus: false, disableContextMenu: false,
                audio: { noAudio: true },                                        // l'audio resta il nostro WebAudio (Sound)
                input: { keyboard: false, mouse: false, touch: false, gamepad: false },   // l'input lo inoltra il componente
                scale: { mode: P.Scale.NONE, zoom: 1 / dpr },
                render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR', powerPreference: 'high-performance' },
                scene: {
                    key: 'buro',
                    create(this: PhaserT.Scene): void { onCreate(this, sheets); },
                    update: (_time: number, delta: number): void => { if (!street) frame(game?.loop.rawDelta ?? delta); },
                },
            });
        }).catch((e: unknown) => console.error('Burocrazia: Phaser non avviato, resta la UI senza mappa', e));
    }

    return {
        resize: () => setupCanvas(),
        setPalette: (p: Palette) => { pal = p; scene?.cameras.main.setBackgroundColor(p.void); },
        setReduceMotion: (v: boolean) => { reduceMotion = v; },
        // Limite di zoom-out = "mappa intera" (fitAllZoom, sotto ZOOM_MIN); zoom-in fino a ZOOM_MAX.
        // Lo zoom va verso il bersaglio con un'animazione breve (vedi easeZoom), subito con meno movimento.
        zoomBy: (factor: number) => { zoomTarget = clamp(zoomTarget * factor, Math.min(ZOOM_MIN, fitAllZoom()), ZOOM_MAX); if (reduceMotion) setZoom(zoomTarget); hooks.onZoom(zoomTarget); },
        setTopInset: (px: number) => { topInset = px; },
        panBy: (dx: number, dy: number) => { if (street) turnHead(dx, dy); else lookBy(dx, dy); },
        setStreet,
        rotate: rotateView,
        recenter: () => { lookUntil = 0; gaze.until = 0; },
        doAction: () => { Sound.unlock(); doAction(); },
        stepOff,
        canTap: (x: number, y: number) => carAt(x, y) !== null,
        tapMap: (x: number, y: number) => { Sound.unlock(); return tapMap(x, y); },
        confirmStart: () => { Sound.unlock(); if (tut === 3) void pronto(); },
        choosePratica: (i: number) => { Sound.unlock(); choosePratica(i); },
        dismissServe,
        dismissWelcome: () => { Sound.unlock(); dismissWelcome(); },
        restart: () => { hooks.onRunClear(); reset(false); },   // "Nuova pratica": abbandona la partita salvata
        keydown: (e: KeyboardEvent) => {
            if (e.code === 'Escape') { e.preventDefault(); Sound.unlock(); if (!userPaused) togglePause(); return; }   // ESC METTE in pausa; la ripresa la guida il dialogo (niente doppio-toggle)
            if (welcomeOpen || introOpen || serveOpen || overlayOpen || userPaused) return;
            Sound.unlock();   // l'audio si sblocca al primo gesto (regola mobile)
            if (e.code === 'Space' && e.target instanceof Element && e.target.closest('button, a')) return;   // su un pulsante Spazio preme quel pulsante
            if (e.code === 'Space' && e.repeat) { e.preventDefault(); return; }
            if (e.code === 'KeyE') { stepOff(); return; }
            if (e.code === 'Space') { e.preventDefault(); if (tut === 3) void pronto(); else doAction(); return; }   // NB: Tab NON è azione → resta libero per la navigazione da tastiera (a11y)
            if (!street && (e.code === 'KeyQ' || e.code === 'KeyE')) { if (!e.repeat) rotateView(e.code === 'KeyE' ? 1 : -1); return; }
            if (MOVE[e.code]) { pressed.add(e.code); syncHeld(); e.preventDefault(); }
        },
        keyup: (e: KeyboardEvent) => { if (pressed.delete(e.code)) syncHeld(); },
        setJoy: (x: number, y: number) => { Sound.unlock(); joyActive = true; joyVec.x = x; joyVec.y = y; },
        clearJoy: () => { joyActive = false; joyVec.x = 0; joyVec.y = 0; },
        toggleMute: () => Sound.toggle(),
        isMuted: () => Sound.isMuted(),
        togglePause: () => { Sound.unlock(); togglePause(); },
        dropInputs,
        dispose: () => { disposed = true; cancelAnimationFrame(streetLoop); streetView?.dispose(); streetView = null; Sound.dispose(); rainView?.dispose(); game?.destroy(false); game = null; scene = null; },   // il canvas è di Angular: Phaser non lo rimuove
    };
}
