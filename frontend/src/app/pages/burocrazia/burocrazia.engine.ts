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

import {
    BURO_SPRITE_META, BURO_BUILDINGS, BURO_BUILDING_LIGHT, BURO_TREES, BURO_HOME, BURO_CAR_TYPES, BURO_PLAYER, type BuroSpriteMeta,
} from './burocrazia.sprites';
// Solo i metodi STATICI di AppearanceService (conversione colore + contrasto): il README li
// dichiara puri/SSR-safe, quindi è il seam giusto per validare i colori dei prop di scena senza DI Angular.
import { AppearanceService } from '../../core/engine/services/appearance.service';
import type * as PhaserT from 'phaser';

// ─── tipi condivisi col componente ──────────────────────────────────────────
export type ClockTone = 'none' | 'warn' | 'crit';
export type ServeTone = 'normal' | 'muted' | 'amber' | 'red' | 'green' | 'gold';
export type CoachPulse = 'joy' | 'act' | 'dismount' | null;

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
    item: number;          // pratica scelta (indice dell'oggetto del permesso)
    queue: number[];       // uffici ancora da fare (il primo è il prossimo)
    served: number[];      // uffici già timbrati
    stamps: number;        // timbri ottenuti
    total: number;         // timbri totali della pratica
    clockMin: number;      // orario corrente (minuti dalla mezzanotte)
    bounceFlag: Record<number, boolean>;
    bounceCount: number;
    closedCount: number;
    homeFlag?: Record<number, boolean>;   // uffici che ti hanno già rimandato a casa (anti-loop); opzionale per retro-compatibilità
    homeCount?: number;
    hops: number;          // auto prese (per il recap finale)
    ridingMin: number;
    footMin: number;
    queueMin: number;
    routeLog: number[];    // ordine degli uffici timbrati (per il recap "il giro")
}

/**
 * Palette del canvas. Superfici e accenti arrivano dalle CSS var di Bootstrap/tema
 * (light o dark → mappa light o dark, in automatico); le tinte "artistiche" degli edifici
 * sono per-tono. Così i colori sul canvas restano coerenti col resto del sito.
 */
export interface Palette {
    void: string;          // sfondo mappa = --bs-body-bg (dissolve nella pagina)
    ground: string;        // isolati/verde = --bs-secondary-bg
    sidewalk: string;      // marciapiede/spazio pedonale che fiancheggia l'asfalto
    road: string;          // asfalto scuro
    surfaceOffice: string; // ufficio "a riposo" = --bs-secondary-bg
    surfaceDone: string;   // ufficio già fatto = --bs-tertiary-bg
    light: boolean;        // tema chiaro? → sceglie la variante sprite chiara dei palazzi
    buildings: string[];   // edifici (per-tono) — usati solo dal fallback vettoriale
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
    onPrat: (data: PratData | null) => void;
    onCoach: (data: CoachData | null, showStart: boolean, startPulse: boolean) => void;
    onAct: (label: string, dim: boolean, ariaLabel: string, showDismount: boolean) => void;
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
    /** Partita in corso salvata in precedenza (cookie), o null. Letta all'avvio per riprenderla. */
    savedRun: () => SavedRun | null;
    /** Salva lo stato della partita (il componente lo scrive nei cookie). Chiamato a ogni timbro. */
    onRunSave: (run: SavedRun) => void;
    /** La partita è finita o abbandonata: cancella lo stato salvato (il componente rimuove il cookie). */
    onRunClear: () => void;
    /** Una partita salvata è stata ripresa (il componente può avvisare l'utente). */
    onResumed: () => void;
}

export interface GameController {
    resize(): void;
    setPalette(p: Palette): void;
    /** Riduce/azzera le animazioni del canvas (da matchMedia('prefers-reduced-motion'), vedi il componente). */
    setReduceMotion(v: boolean): void;
    /** Moltiplica lo zoom mappa (es. 1.1 = avvicina, 0.9 = allontana), con clamp ai limiti. */
    zoomBy(factor: number): void;
    doAction(): void;
    doDismount(): void;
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
interface Vec { x: number; y: number; }
interface GNode { ix: number; iy: number; }
type Dir = Vec;
interface Car { ix: number; iy: number; dir: Dir; pdir: Dir; tx: number; ty: number; prog: number; pending: Dir | null; color: string; ci: number; ti: number; x: number; y: number; turning: boolean; lane: number; spd: number; }
interface OfficeGeom { ix: number; iy: number; bx: number; by: number; dx: number; dy: number; }
interface Building { cx: number; cy: number; s: number; sc: number; h: number; colIdx: number; lit: boolean; seed: number; typeIdx: number; }
interface Prop { kind: 'tree' | 'bed' | 'lamp'; x: number; y: number; seed: number; }
interface Player { x: number; y: number; riding: Car | null; }
interface FloatTxt { text: string; color: string; x: number; y: number; born: number; }
interface Ring { x: number; y: number; born: number; }
interface OfficeEvent { idx: number; m: number; shortcut?: boolean; closed?: boolean; }
interface Pratica { item: number; q: number[]; }

export function createBurocraziaGame(canvas: HTMLCanvasElement, stageEl: HTMLElement, hooks: GameHooks): GameController {
    const t = hooks.t;

    // ───────── TUNING — manopole di bilanciamento (tutto ciò che si ritocca a mano sta QUI) ─────────
    // Struttura/vista (COLS·ROWS, zoom, orari) e i valori DERIVATI restano vicino al loro uso; qui solo
    // gli scalari di gameplay che si toccano per bilanciare. I `const` più sotto ne leggono i valori.
    const TUNING = {
        cell: 234,                 // passo griglia → spaziatura isolati (la larghezza strada NON dipende da qui)
        carSpeed: 150,             // velocità base auto (poi × fattore per tipo)
        carScale: 0.85,            // dimensione sprite auto
        carTypeSpd: { sedan: 0.86, citycar: 0.94, coupe: 1.05, minivan: 0.78, truck: 0.68 } as Record<string, number>,
        lanes: 2, laneOff: 15, laneGap: 26, carHalf: 12, sidewalkW: 10,   // geometria carreggiata → larghezza strada
        turnSmooth: 0.22,          // frazione di segmento usata per arrotondare le svolte (curva fluida agli incroci)
        roundaboutCount: 5,        // quanti incroci a 4 vie diventano mini-rotonde (0 = disattiva)
        roundaboutIsland: 30,      // raggio (world) dell'isola centrale della rotonda
        gapSame: 0.34,             // distanza di sicurezza front-to-back (frazione di segmento)
        intersectApproachPad: 36,  // zona di "contesa" incrocio (oltre ROAD_HALF)
        intersectHoldPad: 6,       // margine linea di stop (oltre ROAD_HALF + carHalf)
        lureMax: 0.7, lureSigma: 4.5, ringKeep: 1,                       // richiamo del traffico verso il giocatore
        carMin: 150, carGrow: 80, carCap: 250,                          // auto: base, crescita verso la chiusura, tetto
        paceRefCell: 156,          // CELL a cui TIME_RATE=0.4 era tarato (ritmo orologio ∝ 1/CELL)
        perfSlowMs: 30,            // tempo-frame (ms) oltre cui il device è "lento" (~33fps)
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
        void: '#080B12', ground: '#101A2A', sidewalk: '#3b4654', road: '#2b3340',
        surfaceOffice: '#5a6a80', surfaceDone: '#3a4658', light: false,
        buildings: ['#1b2636', '#212e41', '#26344a', '#2c3a52', '#1f2a3a', '#324162', '#23344b', '#3a3550', '#2e3a40', '#43352f'],
        warning: '#FFD23F', info: '#38E1C6', success: '#9CE37D', danger: '#FF6B6B', mutedText: '#9aa6b8', body: '#C9D3E1',
    };
    const BUILDING_COUNT = 10;
    const HOME_SCALE = 1.2;           // casa del giocatore: un filo più grande dello sprite, deve leggersi fra i palazzi (che hanno la scala del proprio riquadro, vedi generateCity)

    // Visibilità dei prop di scena (a11y) SENZA sacrificare il "realismo": mantiene tinta e croma
    // (OKLCH H+C) — l'albero resta verde, il lampione ambra — e ritocca SOLO la luminanza finché il
    // colore stacca dal terreno di una soglia GENTILE. Non il 4.5:1 da testo: quello spegnerebbe la
    // semantica del colore; serve solo evitare che un prop scuro si fonda nel terreno scuro (dark mode).
    // Cache per-tinta, svuotata al cambio palette → nessun costo OKLCH nel frame.
    const VIS_MIN = 1.5;
    const visCache = new Map<string, string>();
    function vis(hex: string): string {
        const hit = visCache.get(hex);
        if (hit !== undefined) return hit;
        let out = hex;
        try {
            if (AppearanceService.calcContrastRatio(hex, pal.ground) < VIS_MIN) {
                const [L, C, H] = AppearanceService.hexToOklch(hex);
                const dir = AppearanceService.calcLuminance(pal.ground) < 0.5 ? 1 : -1;   // terreno scuro → schiarisci; chiaro → scurisci
                let best = hex, bestR = AppearanceService.calcContrastRatio(hex, pal.ground);
                for (let d = 0.06; d <= 0.5; d += 0.06) {
                    const cand = AppearanceService.oklchToHex(clamp(L + dir * d, 0, 1), C, H);
                    const r = AppearanceService.calcContrastRatio(cand, pal.ground);
                    if (r > bestR) { bestR = r; best = cand; }
                    if (r >= VIS_MIN) { best = cand; break; }
                }
                out = best;
            }
        } catch { /* colore non-hex (rgb/var): lascialo com'è */ }
        visCache.set(hex, out);
        return out;
    }

    // ---- sprite: asset SVG rasterizzati UNA volta in un canvas offscreen e registrati come TEXTURE Phaser ----
    // Geometria/anchor arrivano dal manifest generato. Finché una texture non è pronta l'oggetto resta
    // nascosto (il caricamento dura un istante e il gioco parte comunque dietro la schermata di benvenuto).
    // Le texture si rasterizzano a una densità un filo sopra quella dello schermo, così restano nitide anche
    // avvicinando la mappa: la scala di disegno (world) è costante, la fa la camera.
    interface TexInfo { key: string; ax: number; ay: number; w: number; h: number; }
    let spriteDpr = Math.min(window.devicePixelRatio || 1, 2);
    const texRes = (): number => Math.min(3, spriteDpr * 1.5);
    let texGen = 0;   // generazione delle texture: cambia col dpr → le chiavi vecchie non si riusano
    /** Registra un canvas come texture (chiave unica per generazione) e ne restituisce le info di disegno. */
    function addTex(key: string, off: HTMLCanvasElement, w: number, h: number, ax: number, ay: number): TexInfo | null {
        if (!scene) return null;
        const k = key + '@' + texGen;
        if (!scene.textures.exists(k)) scene.textures.addCanvas(k, off);
        return { key: k, ax, ay, w, h };
    }
    /** Rasterizza un'immagine caricata in un canvas offscreen (anchor/dim dal manifest) e la registra. */
    function bakeImg(key: string, img: HTMLImageElement, meta: BuroSpriteMeta): TexInfo | null {
        const res = texRes(), off = document.createElement('canvas');
        off.width = Math.max(1, Math.round(meta.w * res));
        off.height = Math.max(1, Math.round(meta.h * res));
        const octx = off.getContext('2d');
        if (!octx) return null;
        octx.setTransform(res, 0, 0, res, 0, 0);
        octx.drawImage(img, 0, 0, meta.w, meta.h);
        return addTex(key, off, meta.w, meta.h, meta.ax, meta.ay);
    }
    const spriteCache = new Map<string, TexInfo | null>();   // undefined=mai visto, null=in caricamento/assente
    function getSprite(id: string): TexInfo | null {
        const hit = spriteCache.get(id);
        if (hit !== undefined) return hit;
        spriteCache.set(id, null);
        const meta = BURO_SPRITE_META[id];
        if (!meta) return null;
        const gen = texGen, img = new Image();
        img.onload = (): void => { if (gen !== texGen || disposed) return; const b = bakeImg(id, img, meta); if (b) spriteCache.set(id, b); };
        img.onerror = (): void => { /* resta null → oggetto nascosto */ };
        img.src = hooks.assetUrl(id);
        return null;
    }
    // ---- auto: UNA forma per carrozzeria, COLORE applicato a RUNTIME ----
    // Il markup SVG ha il token __BODY__ sulla carrozzeria: si scarica UNA volta per (tipo,dir) e poi si
    // rasterizza una variante per ogni colore (sostituzione token → data-URL → texture), tutto in cache.
    // Così bastano <tipi>×4 file e ogni colore è gratis. (Il tint di Phaser moltiplica TUTTO lo sprite,
    // vetri e fari compresi: per questo il colore resta una sostituzione nel markup.)
    const carText = new Map<string, string | null>();     // template SVG per "tipo.dir" (null=in fetch/assente)
    const carBake = new Map<string, TexInfo | null>();    // texture per "tipo.dir.colore"
    function getCarSprite(type: string, dir: string, ci: number): TexInfo | null {
        const bk = type + '.' + dir + '.' + ci;
        const hit = carBake.get(bk);
        if (hit !== undefined) return hit;
        const id = 'buro.car.' + type + '.' + dir, meta = BURO_SPRITE_META[id];
        if (!meta) { carBake.set(bk, null); return null; }
        const td = type + '.' + dir, txt = carText.get(td);
        if (txt === undefined) {   // mai richiesto: scarica il template una volta sola
            carText.set(td, null);
            fetch(hooks.assetUrl(id)).then(r => r.text()).then(tx => carText.set(td, tx)).catch(() => { /* resta null */ });
            return null;
        }
        if (txt === null) return null;   // template ancora in arrivo
        carBake.set(bk, null);           // testo pronto → tinta questo colore e rasterizzalo
        const svg = txt.split('__BODY__').join(carColors[ci]);
        const gen = texGen, img = new Image();
        img.onload = (): void => { if (gen !== texGen || disposed) return; const b = bakeImg('car.' + bk, img, meta); if (b) carBake.set(bk, b); };
        img.onerror = (): void => { /* resta null */ };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        return null;
    }
    const carDir = (c: Car): string => c.dir.x > 0 ? 'e' : c.dir.x < 0 ? 'w' : c.dir.y < 0 ? 'n' : 's';
    const treeSpriteId = (seed: number): string => BURO_TREES[seed % BURO_TREES.length];
    const buildingSpriteId = (b: Building): string => BURO_BUILDINGS[b.typeIdx] + (pal.light ? BURO_BUILDING_LIGHT : '');

    // ---- audio ----  ogni voce è un ID del mapping asset (src/assets/mapping.json),
    // risolto come le immagini via AssetService → niente file inline. Vuoto = muto: il
    // gioco gira lo stesso. Per attivare un suono: aggiungi il file in src/assets/files,
    // mappalo (es. "burocrazia.stamp": "burocrazia/stamp.mp3") e metti qui l'id.
    const SOUND_SRC: Record<string, string> = {
        board: 'buro.sfx.board',       // SALI: salita a piedi su un'auto
        jump: 'buro.sfx.jump',         // SALTA: da auto ad auto
        dismount: 'buro.sfx.dismount', // SCENDI
        stamp: 'buro.sfx.stamp',       // timbro ottenuto
        bounce: 'buro.sfx.bounce',     // rimbalzato indietro
        closed: 'buro.sfx.closed',     // sportello chiuso
        shortcut: 'buro.sfx.shortcut', // scorciatoia concessa
        win: 'buro.sfx.win',           // permesso ottenuto
        lose: 'buro.sfx.lose',         // tempo scaduto
        warn: 'buro.sfx.warn',         // scatta l'ultima ora
        ambient: 'buro.sfx.ambient',   // sottofondo città in loop (Mixkit Free License); gli altri SFX sono Kenney CC0
    };
    const Sound = (() => {
        let ac: AudioContext | null = null, gSfx: GainNode | null = null, gAmb: GainNode | null = null, amb: AudioBufferSourceNode | null = null, muted = false;
        // Pausa di gioco (ESC/pulsante): sospende l'INTERO contesto audio (ambiente incluso) e
        // impedisce a unlock() di riattivarlo finché dura la pausa (ESC richiama unlock()).
        let paused = false;
        const buf: Record<string, AudioBuffer> = {};
        async function dec(name: string, id: string): Promise<void> {
            if (!id || !ac) return;
            try { const r = await fetch(hooks.assetUrl(id)); const ab = await r.arrayBuffer(); buf[name] = await ac.decodeAudioData(ab); } catch { /* asset assente o non valido: resta in silenzio */ }
        }
        function startAmbient(): void { if (!ac || !gAmb || muted || amb || !buf['ambient']) return; amb = ac.createBufferSource(); amb.buffer = buf['ambient']; amb.loop = true; amb.connect(gAmb); amb.start(); }
        function unlock(): void {                                    // va chiamato dentro un gesto (tap): sblocca l'audio su mobile
            if (ac) { if (ac.state === 'suspended' && !paused) void ac.resume(); return; }   // in pausa NON riattivare
            const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
                || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!AC) return;
            ac = new AC(); gSfx = ac.createGain(); gAmb = ac.createGain(); gSfx.gain.value = 0.9; gAmb.gain.value = 0.05;   // ambient quasi impercettibile: solo un velo di sottofondo
            gSfx.connect(ac.destination); gAmb.connect(ac.destination);
            Object.keys(SOUND_SRC).forEach(k => { void dec(k, SOUND_SRC[k]).then(() => { if (k === 'ambient') startAmbient(); }); });
        }
        function play(name: string): void { if (!ac || muted || !gSfx || !buf[name]) return; const s = ac.createBufferSource(); s.buffer = buf[name]; s.connect(gSfx); s.start(); }
        function toggle(): boolean { muted = !muted; if (gSfx) gSfx.gain.value = muted ? 0 : 0.9; if (gAmb) gAmb.gain.value = muted ? 0 : 0.05; if (!muted) startAmbient(); return muted; }
        // Pausa/ripresa di gioco: sospende o riprende tutto il grafo audio (ambiente + sfx). Idempotente.
        function setPaused(p: boolean): void { paused = p; if (!ac) return; if (p) { if (ac.state === 'running') void ac.suspend(); } else if (ac.state === 'suspended') void ac.resume(); }
        // Teardown all'uscita dalla pagina: ferma l'ambiente e CHIUDE il contesto audio. Senza questo
        // il loop continua dopo aver lasciato la pagina e ogni rientro creerebbe un nuovo AudioContext
        // (leak + limite del browser sul numero di contesti).
        function dispose(): void { paused = false; try { amb?.stop(); } catch { /* già fermo */ } amb = null; if (ac) { void ac.close().catch(() => { /* già chiuso */ }); ac = null; } gSfx = null; gAmb = null; }
        return { unlock, play, toggle, isMuted: (): boolean => muted, setPaused, dispose };
    })();

    // ---- canvas ----
    // Il canvas lo disegna Phaser (WebGL, con ripiego Canvas2D). La risoluzione interna è quella fisica
    // (CSS × dpr): lo ScaleManager lo riporta alla misura CSS con zoom = 1/dpr, la camera moltiplica per dpr.
    let W = 1000, H = 760, dpr = Math.min(window.devicePixelRatio || 1, 2);
    function setupCanvas(): void {
        const d = Math.min(window.devicePixelRatio || 1, 2);
        if (d !== spriteDpr) { spriteDpr = d; texGen++; spriteCache.clear(); carBake.clear(); vecCache.clear(); }   // texture (auto incluse) ri-rasterizzate alla nuova densità
        dpr = d;
        W = Math.max(1, Math.round(stageEl.clientWidth)); H = Math.max(1, Math.round(stageEl.clientHeight));
        if (game?.isBooted) { game.scale.setZoom(1 / dpr); game.scale.resize(Math.round(W * dpr), Math.round(H * dpr)); }
    }
    const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
    const randInt = (n: number): number => Math.floor(Math.random() * n);

    // ISOLATI GRANDI (look "Google Maps"): la STRADA tiene la sua larghezza (geometria corsie qui sotto,
    // invariata), ma il PASSO della griglia (CELL) è molto più ampio → tra una strada e l'altra c'è molto
    // più verde/edifici e le carreggiate si leggono come linee distanziate, non come un puzzle di incroci.
    // Nota: CELL non cambia la larghezza su schermo delle strade (che dipende solo da ROAD_HALF·zoom),
    // quindi ingrandirlo dà SOLO più spazio attorno. In cambio le tratte sono più lunghe → vedi TIME_RATE.
    const COLS = 26, ROWS = 22, CELL = TUNING.cell, lastX = COLS - 1, lastY = ROWS - 1;
    const worldW = CELL * lastX, worldH = CELL * lastY;
    const gx = (i: number): number => i * CELL, gy = (j: number): number => j * CELL;
    const DIRS: Record<'E' | 'W' | 'N' | 'S', Dir> = { E: { x: 1, y: 0 }, W: { x: -1, y: 0 }, N: { x: 0, y: -1 }, S: { x: 0, y: 1 } };
    const DIR_LIST: Dir[] = Object.values(DIRS);
    const rev = (d: Dir): Dir => d === DIRS.E ? DIRS.W : d === DIRS.W ? DIRS.E : d === DIRS.N ? DIRS.S : DIRS.N;
    const kk = (a: number, b: number): string => a + ',' + b;
    const eKey = (a: GNode, b: GNode): string => { const A = kk(a.ix, a.iy), B = kk(b.ix, b.iy); return A < B ? A + '|' + B : B + '|' + A; };

    let edgeSet!: Set<string>, edgeArr!: [GNode, GNode][], buildings!: Building[], props!: Prop[];
    let roundabouts = new Set<string>();
    let parks = new Set<string>();         // isolati a parco ("ix,iy" della cella): prato più verde   // chiavi "ix,iy" dei nodi che sono mini-rotonde
    function generateCity(): void {
        const N = COLS * ROWS, par = [...Array(N).keys()];
        const find = (x: number): number => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
        const all: [GNode, GNode][] = [];
        for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
            if (i < COLS - 1) all.push([{ ix: i, iy: j }, { ix: i + 1, iy: j }]);
            if (j < ROWS - 1) all.push([{ ix: i, iy: j }, { ix: i, iy: j + 1 }]);
        }
        for (let i = all.length - 1; i > 0; i--) { const k = randInt(i + 1); [all[i], all[k]] = [all[k], all[i]]; }
        edgeSet = new Set(); edgeArr = []; const id = (n: GNode): number => n.iy * COLS + n.ix;
        for (const [a, b] of all) {
            const ra = find(id(a)), rb = find(id(b));
            if (ra !== rb) { par[ra] = rb; edgeSet.add(eKey(a, b)); edgeArr.push([a, b]); }
            else if (Math.random() < 0.5) { edgeSet.add(eKey(a, b)); edgeArr.push([a, b]); }
        }
        buildings = []; props = []; parks = new Set(); const skip = new Set<string>();
        OFFICES.forEach(o => [[o.ix - 1, o.iy - 1], [o.ix, o.iy - 1], [o.ix - 1, o.iy], [o.ix, o.iy]].forEach(c => skip.add(c[0] + ',' + c[1])));
        [[HOME.ix - 1, HOME.iy - 1], [HOME.ix, HOME.iy - 1], [HOME.ix - 1, HOME.iy], [HOME.ix, HOME.iy]].forEach(c => skip.add(c[0] + ',' + c[1]));
        // Isolati: l'interno edificabile è un quadrato di semilato INNER (dal centro cella al marciapiede, con
        // margine). Ogni isolato sceglie una disposizione; i palazzi hanno ciascuno il proprio riquadro, quindi
        // non si compenetrano mai e non escono dall'isolato. Gli angoli liberi prendono alberi.
        const INNER = CELL / 2 - ROAD_HALF - SIDEWALK_W - 4, SLOT = INNER / 2;
        const addBld = (x: number, y: number, half: number): void => {
            const typeIdx = randInt(BURO_BUILDINGS.length), foot = BURO_SPRITE_META[BURO_BUILDINGS[typeIdx]].foot;
            buildings.push({ cx: x, cy: y, s: foot, sc: half / foot, h: 5 + randInt(6), colIdx: typeIdx % BUILDING_COUNT, lit: Math.random() < 0.32, seed: randInt(1 << 20), typeIdx });
        };
        const treeIn = (x: number, y: number, j: number): void => {
            const r = Math.random();
            props.push({ kind: r < 0.85 ? 'tree' : 'bed', x: x + (Math.random() - 0.5) * j, y: y + (Math.random() - 0.5) * j, seed: randInt(1 << 16) });
        };
        for (let i = 0; i < lastX; i++) for (let j = 0; j < lastY; j++) {
            if (skip.has(i + ',' + j)) continue;
            const cx = gx(i) + CELL / 2, cy = gy(j) + CELL / 2;
            const slots = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => ({ x: cx + sx * SLOT, y: cy + sy * SLOT }));
            for (let k = slots.length - 1; k > 0; k--) { const q = randInt(k + 1); [slots[k], slots[q]] = [slots[q], slots[k]]; }
            const r = Math.random();
            if (r < 0.2) {
                // TORRE: un palazzo grande al centro, alberi agli angoli rimasti a vista
                addBld(cx, cy, INNER * 0.78);
                if (Math.random() < 0.5) treeIn(slots[0].x + (slots[0].x - cx) * 0.25, slots[0].y + (slots[0].y - cy) * 0.25, 4);
            } else if (r < 0.62) {
                // ISOLATO FITTO: 3-4 palazzi, uno per riquadro
                const n = 3 + randInt(2);
                slots.forEach((sl, k) => { if (k < n) addBld(sl.x, sl.y, SLOT - 2); else treeIn(sl.x, sl.y, 10); });
            } else if (r < 0.78) {
                // MISTO: 2 palazzi e verde
                slots.forEach((sl, k) => { if (k < 2) addBld(sl.x, sl.y, SLOT - 2); else treeIn(sl.x, sl.y, 14); });
            } else {
                // PARCO: prato più verde, alberi sparsi e qualche aiuola
                parks.add(kk(i, j));
                for (let n = 5 + randInt(4); n > 0; n--) treeIn(cx + (Math.random() - 0.5) * INNER * 1.6, cy + (Math.random() - 0.5) * INNER * 1.6, 0);
            }
        }
        // Lampioni sugli angoli dei marciapiedi degli incroci (non più sparsi negli isolati).
        const corner = ROAD_HALF + SIDEWALK_W / 2;
        for (let i = 0; i <= lastX; i++) for (let j = 0; j <= lastY; j++) {
            if (!DIR_LIST.some(d => neighbor(i, j, d)) || Math.random() > 0.45) continue;
            const sx = Math.random() < 0.5 ? -1 : 1, sy = Math.random() < 0.5 ? -1 : 1;
            props.push({ kind: 'lamp', x: gx(i) + sx * corner, y: gy(j) + sy * corner, seed: randInt(1 << 16) });
        }
        const place = (ix: number, iy: number): { bx: number; by: number; dx: number; dy: number } => {
            const inB = (x: number, y: number): boolean => x >= 0 && y >= 0 && x <= lastX && y <= lastY;
            let pick: { d: Dir; p: Dir } | null = null;
            for (const d of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
                const nb = { ix: ix + d.x, iy: iy + d.y };
                if (!inB(nb.ix, nb.iy) || !edgeSet.has(eKey({ ix, iy }, nb))) continue;
                const ps = [{ x: -d.y, y: d.x }, { x: d.y, y: -d.x }].sort((p, q) => Math.hypot((ix + p.x) - COLS / 2, (iy + p.y) - ROWS / 2) - Math.hypot((ix + q.x) - COLS / 2, (iy + q.y) - ROWS / 2));
                for (const p of ps) { if (inB(ix + p.x, iy + p.y)) { pick = { d, p }; break; } }
                if (pick) break;
            }
            if (pick) { const dx = gx(ix) + pick.d.x * CELL / 2, dy = gy(iy) + pick.d.y * CELL / 2; return { dx, dy, bx: dx + pick.p.x * CELL / 2, by: dy + pick.p.y * CELL / 2 }; }
            let best: number[] | null = null, bd = Infinity;
            for (const [bi, bj] of [[ix - 1, iy - 1], [ix, iy - 1], [ix - 1, iy], [ix, iy]]) {
                if (bi < 0 || bj < 0 || bi >= lastX || bj >= lastY) continue;
                const dd = Math.hypot((bi + 0.5) - COLS / 2, (bj + 0.5) - ROWS / 2); if (dd < bd) { bd = dd; best = [bi, bj]; }
            }
            const b = best || [ix - 1, iy - 1]; return { bx: b[0] * CELL + CELL / 2, by: b[1] * CELL + CELL / 2, dx: gx(ix), dy: gy(iy) };
        };
        OFFICES.forEach(o => { const r = place(o.ix, o.iy); o.bx = r.bx; o.by = r.by; o.dx = r.dx; o.dy = r.dy; });
        { const r = place(HOME.ix, HOME.iy); HOME.bx = r.bx; HOME.by = r.by; HOME.dx = r.dx; HOME.dy = r.dy; }
        // Isolati riservati attorno a casa e uffici: quelli rimasti vuoti diventano giardini (alberi agli angoli),
        // quello con l'edificio resta sgombro. Gli alberi non bloccano il passo: l'accesso allo sportello non cambia.
        const occupied = new Set([HOME, ...OFFICES].map(o => kk(Math.floor(o.bx / CELL), Math.floor(o.by / CELL))));
        skip.forEach(key => {
            const [i, j] = key.split(',').map(Number);
            if (occupied.has(key) || i < 0 || j < 0 || i >= lastX || j >= lastY) return;
            parks.add(key);
            const cx = gx(i) + CELL / 2, cy = gy(j) + CELL / 2;
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => { if (Math.random() < 0.75) treeIn(cx + sx * SLOT, cy + sy * SLOT, 12); });
        });

        // Mini-rotonde: scegli alcuni incroci a 4 vie (interni, lontani da uffici/casa), distribuiti uniformemente.
        roundabouts = new Set();
        if (TUNING.roundaboutCount > 0) {
            const busy = new Set<string>([HOME.ix + ',' + HOME.iy, ...OFFICES.map(o => o.ix + ',' + o.iy)]);
            const fourWay: string[] = [];
            for (let i = 2; i < lastX - 1; i++) for (let j = 2; j < lastY - 1; j++) {
                if (busy.has(i + ',' + j)) continue;
                if (DIR_LIST.every(d => neighbor(i, j, d))) fourWay.push(i + ',' + j);
            }
            const step = Math.max(1, Math.floor(fourWay.length / TUNING.roundaboutCount));
            for (let k = 0; k < fourWay.length && roundabouts.size < TUNING.roundaboutCount; k += step) roundabouts.add(fourWay[k]);
        }
    }
    const neighbor = (ix: number, iy: number, d: Dir): GNode | null => {
        const nx = ix + d.x, ny = iy + d.y;
        if (nx < 0 || nx > lastX || ny < 0 || ny > lastY) return null;
        return edgeSet.has(eKey({ ix, iy }, { ix: nx, iy: ny })) ? { ix: nx, iy: ny } : null;
    };

    const ZOOM_BASE = 0.9, ZOOM_MIN = 0.5, ZOOM_MAX = 1.5;   // 0.9 = zoom a cui sono tarati gli sprite
    // Estensione isometrica del mondo (coord. raw): raw.x = x−y ∈ [−worldH, worldW], raw.y = (x+y)/2 ∈ [0, (worldW+worldH)/2].
    const RAW_MIN_X = -worldH, RAW_MAX_X = worldW, RAW_MIN_Y = 0, RAW_MAX_Y = (worldW + worldH) * 0.5;
    // Zoom che fa entrare TUTTA la mappa nel viewport (vista d'insieme), con un filo di margine ai bordi.
    // Dipende da W/H → si ricalcola al volo (resize compreso). È il limite di zoom-out.
    const fitAllZoom = (): number => Math.min(W / (RAW_MAX_X - RAW_MIN_X), H / (RAW_MAX_Y - RAW_MIN_Y)) * 0.94;
    let zoom = clamp(hooks.savedZoom() ?? 1.05, ZOOM_MIN, ZOOM_MAX);   // ripristina lo zoom salvato (cookie); default ravvicinato e giocabile
    const raw = (x: number, y: number): Vec => ({ x: (x - y), y: (x + y) * 0.5 });
    let camX = 0, camY = 0;
    const iso = (x: number, y: number, lift = 0): Vec => { const r = raw(x, y); return { x: r.x * zoom - camX, y: r.y * zoom - camY - lift }; };
    // Tiene la camera dentro i bordi della mappa; se la mappa è più piccola del viewport (zoom-out
    // massimo) la centra, così si vede tutta. Va chiamata dopo ogni spostamento camera e cambio zoom.
    function clampCamera(): void {
        const loX = RAW_MIN_X * zoom, hiX = RAW_MAX_X * zoom;
        camX = (hiX - loX) <= W ? (loX + hiX) / 2 - W / 2 : clamp(camX, loX, hiX - W);
        const loY = RAW_MIN_Y * zoom, hiY = RAW_MAX_Y * zoom;
        camY = (hiY - loY) <= H ? (loY + hiY) / 2 - H / 2 : clamp(camY, loY, hiY - H);
    }
    function centerOn(x: number, y: number): void { const r = raw(x, y); camX = r.x * zoom - W / 2; camY = r.y * zoom - H / 2; clampCamera(); }
    function camFollow(x: number, y: number, dt: number): void { const r = raw(x, y), tx = r.x * zoom - W / 2, ty = r.y * zoom - H / 2, k = reduceMotion ? 1 : 1 - Math.exp(-dt * 11); camX += (tx - camX) * k; camY += (ty - camY) * k; clampCamera(); }
    const onScreen = (p: Vec, m: number): boolean => p.x >= -m && p.x <= W + m && p.y >= -m && p.y <= H + m;
    // Lampeggio temporizzato → luce fissa (sempre acceso) quando si preferisce meno movimento;
    // wob() azzera le piccole oscillazioni sinusoidali (pulse/bob) nello stesso caso.
    const flash = (period: number): boolean => reduceMotion || Math.floor(performance.now() / period) % 2 === 0;
    const wob = (v: number): number => reduceMotion ? 0 : v;

    const CAR_SPEED = TUNING.carSpeed, WALK_SPEED = 47, LANE = 62, REACH = 156, MAX_BOARD = 154, JUMP_SCREEN = 112;   // distanze world +30%; JUMP_SCREEN (px schermo) ridotto per lo zoom-out
    // Velocità PER TIPO di carrozzeria (NON casuale): la velocità è così LEGGIBILE dalla forma — camion
    // lento, coupé veloce — e l'utente sa cosa aspettarsi (niente auto identiche con velocità a sorpresa).
    // Il MIX di tipi sulla stessa strada crea comunque il dislivello che fa "lavorare" distanza di sicurezza
    // (spaceCars) e precedenze agli incroci. Chiavi = BURO_CAR_TYPES; fattore × CAR_SPEED.
    const CAR_TYPE_SPD = TUNING.carTypeSpd;
    const ARROW_NEAR = 250;   // raggio (world) entro cui le auto mostrano la freccia di direzione: le opzioni di salto attorno a te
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
    const LURE_MAX = TUNING.lureMax, LURE_SIGMA = TUNING.lureSigma, RING_KEEP = TUNING.ringKeep;
    const carColors = ['#F2B441', '#FF6B6B', '#B084F5', '#5BC0EB', '#9CE37D', '#F58CC1', '#FF9F5B'];
    const CAR_SCALE = TUNING.carScale;   // auto un filo più piccole: corsie più distinte sulla carreggiata larga
    function makeCar(s: number): Car {
        let tries = 0, ix = 0, iy = 0, opts: Dir[] = [];
        do { ix = randInt(COLS); iy = randInt(ROWS); opts = DIR_LIST.filter(d => neighbor(ix, iy, d)); tries++; } while (!opts.length && tries < 80);
        const dir = opts[randInt(opts.length)], tt = neighbor(ix, iy, dir)!;
        const ci = s % carColors.length, ti = randInt(BURO_CAR_TYPES.length);
        return { ix, iy, dir, pdir: dir, tx: tt.ix, ty: tt.iy, prog: Math.random() * 0.4, pending: null, color: carColors[ci], ci, ti, x: gx(ix), y: gy(iy), turning: false, lane: randInt(LANES), spd: CAR_TYPE_SPD[BURO_CAR_TYPES[ti]] ?? 0.9 };
    }
    function decide(ix: number, iy: number, cur: Dir, toward: GNode | null, away = false): Dir {
        const valid = DIR_LIST.filter(d => d !== rev(cur) && neighbor(ix, iy, d));
        if (!valid.length) return rev(cur);
        if (toward) {
            let best: Dir | null = null, bd = away ? -Infinity : Infinity;   // away: massimizza la distanza (si allontana) invece di minimizzarla
            for (const d of valid) { const n = neighbor(ix, iy, d)!, dist = Math.abs(n.ix - toward.ix) + Math.abs(n.iy - toward.iy); if (away ? dist > bd : dist < bd) { bd = dist; best = d; } }
            if (best && Math.random() < 0.8) return best;
        }
        if (valid.includes(cur) && Math.random() < 0.45) return cur;
        const turns = valid.filter(d => d !== cur); return turns.length ? turns[randInt(turns.length)] : cur;
    }
    // Offset di corsia: normale DESTRA al senso di marcia (-dir.y, +dir.x) → guida a destra.
    const perpOff = (d: Dir, off: number): Vec => ({ x: -d.y * off, y: d.x * off });
    const TURN_SMOOTH = TUNING.turnSmooth;   // metà curva su questo segmento, metà sul successivo
    // Rotonde: raggio dell'isola centrale e raggio dell'anello su cui scorrono le auto attorno ad essa.
    const RB_ISLAND = TUNING.roundaboutIsland, RB_RING = Math.min(ROAD_HALF - 2, RB_ISLAND + CAR_HALF + 6);
    // Spinge la posizione dell'auto FUORI dall'isola, lungo il raggio (cioè sul lato in cui già viaggia per
    // via dell'offset destro): così l'auto gira intorno all'isola tenendola a sinistra, senza salti (la
    // correzione è continua: al bordo dell'anello lo spostamento è nullo). Solo posizione, nessuna logica.
    function roundaboutClamp(c: Car): void {
        const check = (ix: number, iy: number): void => {
            if (!roundabouts.has(ix + ',' + iy)) return;
            const nx = gx(ix), ny = gy(iy), dx = c.x - nx, dy = c.y - ny, d = Math.hypot(dx, dy);
            if (d < RB_RING && d > 0.01) { const k = RB_RING / d; c.x = nx + dx * k; c.y = ny + dy * k; }
        };
        check(c.ix, c.iy); check(c.tx, c.ty);
    }
    // Raccordo della svolta: Bézier quadratica E→C→X attorno al nodo (nodeX,nodeY), dal verso d al verso d2.
    // I due capi giacciono sulle corsie dritte (offset perpendicolare); il controllo C è l'angolo interno
    // (somma dei due offset), così la curva passa raso all'incrocio invece di "saltare".
    function cornerPos(c: Car, nodeX: number, nodeY: number, d: Dir, d2: Dir, u: number, off: number): void {
        const s = TURN_SMOOTH * CELL, pa = perpOff(d, off), pb = perpOff(d2, off);
        const ex = nodeX - d.x * s + pa.x, ey = nodeY - d.y * s + pa.y;     // capo in entrata
        const xx = nodeX + d2.x * s + pb.x, xy = nodeY + d2.y * s + pb.y;   // capo in uscita
        const cx = nodeX + pa.x + pb.x, cy = nodeY + pa.y + pb.y;           // controllo = angolo interno
        const w = (1 - u) * (1 - u), m = 2 * (1 - u) * u, e = u * u;
        c.x = w * ex + m * cx + e * xx;
        c.y = w * ey + m * cy + e * xy;
    }
    function placeCar(c: Car): void {
        const ax = gx(c.ix), ay = gy(c.iy), bx = gx(c.tx), by = gy(c.ty), p = clamp(c.prog, 0, 1);
        const off = LANE_OFF + c.lane * LANE_GAP;   // corsie impilate verso l'esterno sul proprio lato di marcia
        // USCITA dalla curva: ultimo tratto prima del nodo, con svolta a 90° già decisa (pending) → arrotonda.
        if (c.pending && c.pending !== c.dir && c.pending !== rev(c.dir) && p > 1 - TURN_SMOOTH && neighbor(c.tx, c.ty, c.pending)) {
            cornerPos(c, bx, by, c.dir, c.pending, (p - (1 - TURN_SMOOTH)) / (2 * TURN_SMOOTH), off);   // u: 0 → 0.5
        }
        // ENTRATA nella curva: primo tratto dopo aver svoltato (pdir ≠ dir a 90°) → completa l'arco.
        else if (c.pdir !== c.dir && c.pdir !== rev(c.dir) && p < TURN_SMOOTH) {
            cornerPos(c, ax, ay, c.pdir, c.dir, 0.5 + p / (2 * TURN_SMOOTH), off);                      // u: 0.5 → 1
        }
        // Tratto dritto.
        else {
            const pp = perpOff(c.dir, off);
            c.x = ax + (bx - ax) * p + pp.x;
            c.y = ay + (by - ay) * p + pp.y;
        }
        // Mini-rotonde: se l'auto è vicino a un nodo-rotonda, scansa l'isola centrale.
        if (roundabouts.size) roundaboutClamp(c);
    }
    function updateCar(c: Car, dt: number): void {
        let ax = gx(c.ix), ay = gy(c.iy); const seg = Math.hypot(gx(c.tx) - ax, gy(c.ty) - ay) || 1;
        let toward: GNode | null = null, away = false;
        if (lure && player && player.riding !== c) {
            const d = Math.abs(c.ix - lure.ix) + Math.abs(c.iy - lure.iy);
            if (d <= RING_KEEP) { toward = lure; away = true; }              // troppo vicino → si scansa: orbita, non si impila
            else if (Math.random() < LURE_MAX * Math.exp(-(d * d) / (2 * LURE_SIGMA * LURE_SIGMA))) toward = lure;   // bias gaussiano: forte vicino, svanisce lontano
        }
        if (c.prog > 0.06 && !c.pending) c.pending = decide(c.tx, c.ty, c.dir, toward, away);
        c.prog += (CAR_SPEED * c.spd * dt) / seg;
        if (c.prog >= 1) {
            c.ix = c.tx; c.iy = c.ty; let nd = c.pending || decide(c.ix, c.iy, c.dir, toward, away);
            if (!neighbor(c.ix, c.iy, nd)) nd = decide(c.ix, c.iy, c.dir, toward, away);
            c.pdir = c.dir; c.dir = nd; const tt = (neighbor(c.ix, c.iy, nd) || neighbor(c.ix, c.iy, rev(nd)))!;
            c.tx = tt.ix; c.ty = tt.iy; c.prog -= 1; c.pending = null; ax = gx(c.ix); ay = gy(c.iy);
        }
        placeCar(c);
        c.turning = !!c.pending && c.pending !== c.dir;
    }
    // Distanza di sicurezza: con 2 corsie larghe le auto NON si sovrappongono lateralmente, quindi basta
    // tenerle distanziate front-to-back nella STESSA corsia (gap > lunghezza auto): scorrono affiancate.
    const GAP_SAME = TUNING.gapSame;
    function spaceCars(): void {
        const lanes = new Map<string, Car[]>();
        for (const c of cars) { const key = c.ix + ',' + c.iy + '>' + c.tx + ',' + c.ty + '#' + c.lane; const g = lanes.get(key); if (g) g.push(c); else lanes.set(key, [c]); }
        
        for (const c of cars) {
            if (c.prog > 1 - GAP_SAME && c.pending) {
                const nextKey = c.tx + ',' + c.ty + '>' + (c.tx + c.pending.x) + ',' + (c.ty + c.pending.y) + '#' + c.lane;
                const nextGroup = lanes.get(nextKey);
                if (nextGroup) {
                    let firstAhead: Car | null = null;
                    for (const nc of nextGroup) { if (!firstAhead || nc.prog < firstAhead.prog) firstAhead = nc; }
                    if (firstAhead) {
                        const dist = (1 - c.prog) + firstAhead.prog;
                        if (dist < GAP_SAME) { c.prog = Math.max(0, 1 - (GAP_SAME - firstAhead.prog)); placeCar(c); }
                    }
                }
            }
        }

        lanes.forEach(g => {
            if (g.length < 2) return;
            g.sort((a, b) => a.prog - b.prog);
            for (let i = g.length - 1; i > 0; i--) { const ahead = g[i], behind = g[i - 1]; if (behind.prog > ahead.prog - GAP_SAME) { behind.prog = Math.max(0, ahead.prog - GAP_SAME); placeCar(behind); } }
        });
    }
    // Precedenza all'INCROCIO: la distanza di sicurezza qui sopra è front-to-back nella stessa corsia,
    // quindi NON impedisce a due auto su strade PERPENDICOLARI di attraversarsi nel crocevia. Qui le auto
    // che puntano allo stesso nodo si contendono l'incrocio: passa la più "impegnata" (più vicina al
    // centro); chi arriva perpendicolare si ferma a una linea di stop finché l'incrocio non è libero.
    // Senza semaforo e senza deadlock: il leader (la più vicina) non cede mai → l'incrocio si svuota sempre.
    const carNodeDist = (c: Car): number => Math.hypot(gx(c.tx) - c.x, gy(c.ty) - c.y);
    const INTERSECT_APPROACH = ROAD_HALF + TUNING.intersectApproachPad;   // entro qui un'auto "contende" il nodo davanti a sé
    const INTERSECT_HOLD = ROAD_HALF + CAR_HALF + TUNING.intersectHoldPad; // linea di stop: ferma prima della carreggiata trasversale
    function resolveIntersections(): void {
        const grp = new Map<string, Car[]>();
        for (const c of cars) {
            if (carNodeDist(c) > INTERSECT_APPROACH) continue;
            const key = c.tx + ',' + c.ty; const g = grp.get(key); if (g) g.push(c); else grp.set(key, [c]);
        }
        grp.forEach(g => {
            if (g.length < 2) return;
            let leader = g[0]; for (const c of g) if (carNodeDist(c) < carNodeDist(leader)) leader = c;
            const leaderHoriz = leader.dir.x !== 0;
            for (const c of g) {
                if (c === leader || c === player.riding) continue;          // tu non cedi mai; il leader passa
                if ((c.dir.x !== 0) === leaderHoriz) continue;              // stessa giacitura → le corsie la separano, niente conflitto
                const segLen = Math.hypot(gx(c.tx) - gx(c.ix), gy(c.ty) - gy(c.iy)) || 1;
                const stopProg = 1 - INTERSECT_HOLD / segLen;
                if (c.prog > stopProg) { c.prog = stopProg; placeCar(c); }  // fermati alla linea di stop
            }
        });
    }
    function desiredCars(min: number): number { const tt = clamp((min - 540) / 540, 0, 1); return Math.round(TUNING.carMin + tt * TUNING.carGrow); }   // città ampia → più auto per popolarla; cresce verso la chiusura
    function setCarCount(n: number): void { n = Math.min(n, TUNING.carCap); while (cars.length < n) cars.push(makeCar(cars.length)); if (cars.length > n) cars.length = n; }

    function nearestNode(x: number, y: number): GNode { return { ix: clamp(Math.round(x / CELL), 0, lastX), iy: clamp(Math.round(y / CELL), 0, lastY) }; }
    function bfsField(goal: GNode): Map<string, number> {
        const dist = new Map<string, number>(); const q: GNode[] = [goal]; dist.set(kk(goal.ix, goal.iy), 0);
        while (q.length) {
            const c = q.shift()!; const dc = dist.get(kk(c.ix, c.iy))!;
            for (const d of DIR_LIST) { const nb = neighbor(c.ix, c.iy, d); if (nb && !dist.has(kk(nb.ix, nb.iy))) { dist.set(kk(nb.ix, nb.iy), dc + 1); q.push(nb); } }
        }
        return dist;
    }
    function nodeDist(ix: number, iy: number): number { const v = distGoal.get(kk(ix, iy)); return v == null ? Infinity : v; }
    function carAdvances(c: Car): boolean { return nodeDist(c.tx, c.ty) < nodeDist(c.ix, c.iy); }

    // ---- dati: coordinate fisse, testi via i18n (per indice) ----
    const OFFICES: OfficeGeom[] = ([
        { ix: 2, iy: 13 }, { ix: 8, iy: 14 }, { ix: 16, iy: 13 }, { ix: 16, iy: 8 }, { ix: 10, iy: 9 },
        { ix: 2, iy: 7 }, { ix: 8, iy: 2 }, { ix: 16, iy: 1 }, { ix: 11, iy: 12 },
    ]).map(o => ({ ...o, bx: 0, by: 0, dx: 0, dy: 0 }));
    const SPORTELLO = 8;
    const HOME = { ix: 9, iy: 7, bx: 0, by: 0, dx: 0, dy: 0 };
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
        { idx: 0, m: 10 }, { idx: 1, m: 12 }, { idx: 2, m: 8 }, { idx: 3, m: 14 },
        { idx: 4, m: 10 }, { idx: 5, m: 2, shortcut: true }, { idx: 6, m: 12 }, { idx: 7, m: 4, closed: true },
    ];
    const ITEM_COUNT = 8;
    const DOC_COUNT = 8;   // documenti "mancanti" (buroDoc0..N) pescati a caso quando ti rimandano a casa

    function queueWait(min: number): { lo: number; hi: number; label: string } {
        const h = min / 60;
        if (h < 10) return { lo: 10, hi: 20, label: t('buroQueueOpen') };
        if (h < 13.5) return { lo: 6, hi: 16, label: t('buroQueueMorning') };
        if (h < 15.5) return { lo: 12, hi: 24, label: t('buroQueueAfternoon') };
        return { lo: 18, hi: 34, label: t('buroQueueClosing') };
    }

    // Ritmo orologio DERIVATO dalla spaziatura (CELL): la velocità di guida su schermo è fissa, quindi
    // isolati più grandi = tratte più lunghe. TIME_RATE ∝ 1/CELL tiene COSTANTE il budget di minuti-gioco
    // per attraversare la città a qualunque CELL (0.4 era tarato a PACE_REF_CELL=156): cambi CELL e il
    // bilanciamento si riallinea da solo, senza ritoccare a mano una costante "magica".
    const PACE_REF_CELL = TUNING.paceRefCell;
    const START_MIN = 540, CLOSE_MIN = 990, TIME_RATE = 0.4 * PACE_REF_CELL / CELL;
    const LUNCH_START = 810, LUNCH_END = 870;

    // ---- stato ----
    let cars!: Car[], player!: Player, clockMin!: number, paused!: boolean, won!: boolean, lost!: boolean, winPending!: boolean;
    let queue!: number[], served!: Set<number>, atCounter!: boolean, stamps!: number, totalStamps = 9;
    let bounceFlag!: Record<number, boolean>, bounceCount!: number, closedCount!: number, item!: number;
    let homeFlag!: Record<number, boolean>, homeCount!: number;   // "torna a casa a prendere il documento": una volta per ufficio, con tetto
    let highlight = new Set<string>(), recalc = 0, lure: GNode | null = null, routeNext = new Map<string, GNode>();
    let hops = 0, ridingMin = 0, footMin = 0, queueMin = 0, routeLog: number[] = [];
    let tut = 0, tutorialSeen = hooks.tutorialDone(), movedDist = 0, rodeOnce = false;   // tutorial già fatto? (cookie) → si salta
    let floats: FloatTxt[] = [], ring: Ring | null = null;
    let walkPhase = 0, walkAmt = 0;
    let jumpAnim: { fx: number; fy: number; fromBase: number; toBase: number; born: number; dur: number } | null = null;
    let distGoal = new Map<string, number>(), distGoalKey = -1;   // campo BFS verso lo sportello: ricalcolato SOLO al cambio ufficio (non ogni frame)
    let perfScale = 1, lite = false;                              // qualità adattiva: su device lenti meno auto + niente effetti costosi
    let aimTarget: Car | null = null;
    let pendingOptions: Pratica[] = [];

    // flag dei pannelli (il motore è la fonte di verità: il componente renderizza da onServe/onIntro/onResult)
    let introOpen = false, serveOpen = false, overlayOpen = false, userPaused = false, welcomeOpen = false, welcomeSeen = false;

    // tracking per emettere i hook UI solo al cambio (no spam di signal a 60fps)
    let lastActLabel = '', lastActDim = false, lastDismount = false, lastClockText = '', lastClockTone: ClockTone = 'none';

    const MOVE_HINT = matchMedia('(pointer:fine)').matches ? t('buroMoveHintFine') : t('buroMoveHintCoarse');

    function setCoach(step: number): void {
        if (step >= 4) { hooks.onCoach(null, false, false); tutorialSeen = true; hooks.onTutorialDone(); return; }
        const map: Record<number, CoachData & { showStart: boolean; startPulse: boolean }> = {
            0: { label: t('buroTutorial') + ' ' + t('buroStep', 1, 3), text: MOVE_HINT, pulse: 'joy', showStart: false, startPulse: false },
            1: { label: t('buroTutorial') + ' ' + t('buroStep', 2, 3), text: t('buroCoach1'), pulse: 'act', showStart: false, startPulse: false },
            2: { label: t('buroTutorial') + ' ' + t('buroStep', 3, 3), text: t('buroCoach2'), pulse: 'dismount', showStart: false, startPulse: false },
            3: { label: t('buroReady'), text: t('buroCoach3'), pulse: null, showStart: true, startPulse: true },
        };
        const c = map[step];
        hooks.onCoach({ label: c.label, text: c.text, pulse: c.pulse }, c.showStart, c.startPulse);
    }

    function openIntro(): void {
        if (tut >= 4 || introOpen) return;
        const a = randInt(ITEM_COUNT); let b: number; do { b = randInt(ITEM_COUNT); } while (b === a);
        const opts: Pratica[] = [{ item: a, q: [0, 1, 2, 3, 4, 5, 6, 7, SPORTELLO] }, { item: b, q: [1, 3, 5, 6, SPORTELLO] }];
        if (Math.random() < 0.5) opts.reverse();
        pendingOptions = opts;
        introOpen = true;
        hooks.onIntro({
            question: t('buroIntroQuestion'),
            body: t('buroIntroBody'),
            options: opts.map(o => ({ label: t('buroPermessoPer', t(`buroItem${o.item}`)), stamps: t('buroIntroStamps', o.q.length) })),
        });
    }
    function choosePratica(index: number): void {
        const opt = pendingOptions[index]; if (!opt) return;
        item = opt.item; queue = opt.q.slice(); totalStamps = opt.q.length;
        served = new Set(); stamps = 0; bounceFlag = {}; bounceCount = 0; closedCount = 0; homeFlag = {}; homeCount = 0; routeLog = [];
        introOpen = false; hooks.onIntro(null);
        startGame();
    }
    function startGame(): void {
        if (tut >= 4) return;
        player.riding = null; player.x = HOME.dx; player.y = HOME.dy; centerOn(player.x, player.y);
        const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() }; addFloat(t('buroFloatCasa'), pal.warning, ps.x, ps.y - 26);
        tut = 4; setCoach(4); updatePrat();
    }

    function reset(resume = false): void {
        generateCity();
        cars = []; distGoalKey = -1;
        player = { x: HOME.dx, y: HOME.dy, riding: null };
        paused = false; won = false; lost = false; winPending = false;
        atCounter = false; highlight = new Set(); recalc = 0; routeNext = new Map();
        floats = []; ring = null; movedDist = 0; rodeOnce = false;
        centerOn(player.x, player.y);
        introOpen = false; serveOpen = false; overlayOpen = false;
        hooks.onServe(null); hooks.onResult(null); hooks.onIntro(null);

        // RIPRESA: se c'è una partita salvata ancora valida (timbri rimasti e sportelli non chiusi),
        // ripristina la pratica e va dritto in gioco — niente welcome/tutorial/scelta pratica.
        // Il giocatore riparte da casa e le auto si rigenerano: si conserva il PROGRESSO, non la scena.
        const sr = resume ? hooks.savedRun() : null;
        if (sr && sr.queue.length > 0 && sr.clockMin < CLOSE_MIN) {
            item = sr.item; queue = sr.queue.slice(); totalStamps = sr.total;
            served = new Set(sr.served); stamps = sr.stamps;
            bounceFlag = { ...sr.bounceFlag }; bounceCount = sr.bounceCount; closedCount = sr.closedCount;
            homeFlag = { ...(sr.homeFlag ?? {}) }; homeCount = sr.homeCount ?? 0;
            hops = sr.hops; ridingMin = sr.ridingMin; footMin = sr.footMin; queueMin = sr.queueMin; routeLog = sr.routeLog.slice();
            clockMin = sr.clockMin;
            setCarCount(Math.round(desiredCars(clockMin) * perfScale));
            tut = 4; tutorialSeen = true; welcomeOpen = false; welcomeSeen = true;
            hooks.onWelcome(null); hooks.onCoach(null, false, false);
            const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() }; addFloat(t('buroFloatCasa'), pal.warning, ps.x, ps.y - 26);
            updatePrat(); emitClock(true); hooks.onResumed();
            return;
        }

        // PARTITA NUOVA
        setCarCount(Math.round(desiredCars(START_MIN) * perfScale));
        clockMin = START_MIN;
        queue = [0, 1, 2, 3, 4, 5, 6, 7, SPORTELLO]; served = new Set(); stamps = 0;
        bounceFlag = {}; bounceCount = 0; closedCount = 0; homeFlag = {}; homeCount = 0; item = randInt(ITEM_COUNT);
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
            clockMin, bounceFlag: { ...bounceFlag }, bounceCount, closedCount, homeFlag: { ...homeFlag }, homeCount,
            hops, ridingMin, footMin, queueMin, routeLog: routeLog.slice(),
        });
    }

    const hhmm = (m: number): string => { m = Math.round(m); const h = Math.floor(m / 60), mm = m % 60; return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); };

    function updatePrat(): void {
        if (tut < 4) { hooks.onPrat(null); return; }
        const cur = queue[0];
        hooks.onPrat({ item: t(`buroItem${item}`), nextOffice: cur != null ? targetFull(cur) : null, stamps, total: totalStamps });
    }

    function addFloat(text: string, color: string, sx: number, sy: number): void { floats.push({ text, color, x: sx, y: sy, born: performance.now() }); }

    // ---- input ----
    const held = { N: false, S: false, E: false, W: false };
    let joyActive = false; const joyVec = { x: 0, y: 0 };

    function canBoard(c: Car): boolean {
        const u = c.dir, dx = player.x - c.x, dy = player.y - c.y;
        const along = dx * u.x + dy * u.y, perp = dx * (-u.y) + dy * u.x;
        return Math.abs(perp) < LANE && Math.abs(along) < REACH && (dx * dx + dy * dy) < MAX_BOARD * MAX_BOARD;
    }
    function pickBoardable(except: Car | null): Car | null {
        let ax = 0, ay = 0; const jm = Math.hypot(joyVec.x, joyVec.y);
        if (joyActive && jm > 0.2) { ax = joyVec.x; ay = joyVec.y; }
        // Mira "imbarco" da tastiera nello stesso sistema dello schermo del joystick (sopra): la
        // direzione premuta è già quella visiva, niente conversione iso (coerente col movimento).
        else { ax = (held.E ? 1 : 0) - (held.W ? 1 : 0); ay = (held.S ? 1 : 0) - (held.N ? 1 : 0); }
        const am = Math.hypot(ax, ay), aiming = am > 0.0001; if (aiming) { ax /= am; ay /= am; }
        const pp = iso(player.x, player.y);
        const inRange = (c: Car, sd: number): boolean => except ? sd < JUMP_SCREEN : canBoard(c);
        if (aiming) {
            let best: Car | null = null, bs = -Infinity;
            for (const c of cars) {
                if (c === except) continue;
                const scc = iso(c.x, c.y), sx = scc.x - pp.x, sy = scc.y - pp.y, sd = Math.hypot(sx, sy);
                if (!inRange(c, sd)) continue;
                const sm = sd || 1, score = (sx / sm) * ax + (sy / sm) * ay - 0.002 * sd; if (score > bs) { bs = score; best = c; }
            }
            return best;
        }
        let adv: Car | null = null, advRank = Infinity, advNear = Infinity, near: Car | null = null, nearD = Infinity;
        for (const c of cars) {
            if (c === except) continue;
            const scc = iso(c.x, c.y), sd = Math.hypot(scc.x - pp.x, scc.y - pp.y);
            if (!inRange(c, sd)) continue;
            if (sd < nearD) { nearD = sd; near = c; }
            if (carAdvances(c)) { const rank = nodeDist(c.tx, c.ty); if (rank < advRank || (rank === advRank && sd < advNear)) { advRank = rank; advNear = sd; adv = c; } }
        }
        return adv || near;
    }
    // Ufficio: sprite a scala OFFICE_SCALE; il corpo (semilato 19 a scala 1, gradini esclusi) dà la collisione.
    const OFFICE_SCALE = 1.25, OFFICE_HALF = 19 * OFFICE_SCALE;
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
    function startJump(fx: number, fy: number, fromBase: number, toBase: number): void { jumpAnim = { fx, fy, fromBase, toBase, born: performance.now(), dur: 0.34 }; }

    function doAction(): void {
        if (userPaused || paused || won || lost) return;
        const ox = player.x, oy = player.y;
        if (player.riding) {
            const tgt = aimTarget;
            if (tgt) {
                player.riding = tgt; player.x = tgt.x; player.y = tgt.y; hops++; startJump(ox, oy, 16, 16); Sound.play('jump');
                const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() }; addFloat(t('buroFloatJump'), pal.info, ps.x, ps.y - 26);
            } else { const ps = iso(player.x, player.y, 40); addFloat(t('buroFloatNoCarReach'), pal.mutedText, ps.x, ps.y - 10); }
        } else {
            const best = aimTarget;
            if (best) {
                player.riding = best; player.x = best.x; player.y = best.y; hops++; startJump(ox, oy, 0, 16); Sound.play('board');
                const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() }; addFloat(t('buroFloatBoard'), pal.info, ps.x, ps.y - 26);
            } else { const ps = iso(player.x, player.y, 22); addFloat(t('buroFloatNoCarRoad'), pal.danger, ps.x, ps.y - 26); }
        }
    }
    function doDismount(): void {
        if (userPaused || paused || won || lost || !player.riding) return;
        const ox = player.x, oy = player.y;
        player.x = player.riding.x; player.y = player.riding.y; player.riding = null; startJump(ox, oy, 16, 0); Sound.play('dismount');
        const ps = iso(player.x, player.y, 22); ring = { x: ps.x, y: ps.y, born: performance.now() }; addFloat(t('buroFloatFoot'), pal.mutedText, ps.x, ps.y - 26);
    }
    /** Pausa/riprendi a comando dell'utente (ESC o pulsante): congela tutto e avvisa il componente. */
    function togglePause(): void {
        if (won || lost || introOpen || serveOpen || overlayOpen || welcomeOpen) return;   // niente pausa su pannelli o partita finita
        userPaused = !userPaused;
        if (userPaused) {
            dropInputs();                 // niente movimento residuo alla ripresa
            if (tut >= 4) saveRun();      // mettere in pausa salva lo stato attuale (solo a pratica avviata)
        }
        Sound.setPaused(userPaused);    // in pausa tace anche l'ambiente sonoro; alla ripresa torna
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
            addFloat(t('buroFloatPass'), pal.mutedText, W / 2, H / 2 - 60);
            next = queue.length === 0 ? t('buroPraticaDone') : t('buroNextGoto', targetFull(queue[0]));
            if (queue.length === 0) winPending = true;
        } else {
            let ev = EVENTS[randInt(EVENTS.length)];
            if (ev.closed && closedCount >= 2) { do { ev = EVENTS[randInt(EVENTS.length)]; } while (ev.closed); }
            cost = wait + ev.m;
            lines.push({ text: t('buroClerk', officeClerk(oid)), tone: 'normal' });
            lines.push({ text: t('buroQueueInfo', qw.label), tone: 'muted' });
            lines.push({ text: t(`buroEvent${ev.idx}`), tone: 'normal' });
            if (ev.closed) { closedCount++; next = t('buroClosedMsg'); addFloat(t('buroFloatClosed'), pal.warning, W / 2, H / 2 - 60); Sound.play('closed'); }
            else if (homeCount < 2 && !homeFlag[oid] && Math.random() < 0.2) {
                // Documento sbagliato: torna a CASA a prenderlo, poi rientra in QUESTO ufficio (oid resta in coda dopo HOME).
                homeFlag[oid] = true; homeCount++;
                queue.unshift(HOME_ID);
                lines.push({ text: t('buroWrongDoc', t(`buroDoc${randInt(DOC_COUNT)}`)), tone: 'red' });
                addFloat(t('buroFloatHome'), pal.warning, W / 2, H / 2 - 60); next = t('buroNextGoHome'); Sound.play('bounce');
            }
            else if (served.size > 0 && bounceCount < 2 && !bounceFlag[oid] && Math.random() < (oid === 7 ? 0.5 : 0.25)) {
                bounceFlag[oid] = true; bounceCount++;
                const doneList = Array.from(served), back = doneList[randInt(doneList.length)];
                queue.unshift(back);
                lines.push({ text: oid === 7 ? t('buroCommissionBounce') : t(`buroBounce${randInt(4)}`), tone: 'red' });
                addFloat(t('buroFloatBounced'), pal.danger, W / 2, H / 2 - 60); next = t('buroNextBackFirst', officeFull(queue[0])); Sound.play('bounce');
            } else {
                stamps++; served.add(oid); queue.shift(); routeLog.push(oid); gotStamp = true;
                addFloat(t('buroFloatStamp', stamps, totalStamps), pal.success, W / 2, H / 2 - 60); Sound.play('stamp');
                if (oid === SPORTELLO) lines.push({ text: t('buroFinalStamp'), tone: 'gold' });
                if (ev.shortcut && queue.length > 1) { const sk = queue.shift()!; lines.push({ text: t('buroShortcut', officeShort(sk)), tone: 'green' }); Sound.play('shortcut'); }
                next = queue.length === 0 ? t('buroPraticaDone') : t('buroNextGoto', targetFull(queue[0]));
                if (queue.length === 0) winPending = true;
            }
        }
        clockMin += cost; queueMin += cost; hooks.onFlash(); emitClock();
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
        addFloat(t('buroFloatDocFetched'), pal.info, W / 2, H / 2 - 60); Sound.play('board');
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
            ? t('buroWinFlavor', t(`buroItem${item}`), stamps, totalStamps)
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
    function emitAct(): void {
        const riding = !!player.riding;
        // Segnale ridondante al colore (a11y/daltonismo): un ✓ davanti all'azione quando l'auto
        // mirata ti avvicina allo sportello — stesso "buono" che sul canvas è solo verde.
        const good = !!aimTarget && tut >= 4 && carAdvances(aimTarget);
        const label = (good ? '✓ ' : '') + (riding ? t('buroSalta') : t('buroSali'));
        const dim = riding && !aimTarget;
        if (label !== lastActLabel || dim !== lastActDim || riding !== lastDismount) {
            lastActLabel = label; lastActDim = dim; lastDismount = riding;
            hooks.onAct(label, dim, riding ? t('buroAriaSalta') : t('buroAriaSali'), riding);
        }
    }
    function emitClock(force = false): void {
        const text = hhmm(clockMin);
        const warn = clockMin >= CLOSE_MIN - 180 && clockMin < CLOSE_MIN - 60, crit = clockMin >= CLOSE_MIN - 60;
        const tone: ClockTone = crit ? 'crit' : warn ? 'warn' : 'none';
        if (force || text !== lastClockText || tone !== lastClockTone) {
            lastClockText = text; lastClockTone = tone;
            hooks.onClock(text, tone, (clockMin / 60 % 12) / 12 * 360, (clockMin % 60) / 60 * 360);
        }
    }

    function update(dt: number): void {
        if (userPaused) return;   // pausa utente: tutto fermo (auto, orologio, player)
        cars.forEach(c => updateCar(c, dt)); resolveIntersections(); spaceCars();
        if (paused || won || lost) { aimTarget = pickBoardable(player ? player.riding : null); emitAct(); return; }
        let moved = false, footStep = 0;
        if (player.riding) { player.x = player.riding.x; player.y = player.riding.y; moved = true; }
        else {
            let wx = 0, wy = 0, mag = 0; const jm = Math.hypot(joyVec.x, joyVec.y);
            if (joyActive && jm > 0.12) { const gxd = joyVec.x + 2 * joyVec.y, gyd = 2 * joyVec.y - joyVec.x, m = Math.hypot(gxd, gyd) || 1; wx = gxd / m; wy = gyd / m; mag = Math.min(1, jm); }
            // Tastiera screen-relative come il joystick: W=su, S=giù, A=sinistra, D=destra.
            // (sx,sy) è la direzione voluta SULLO SCHERMO; stesso inverso-iso del ramo joystick sopra,
            // così W va dritto in alto invece che in diagonale (coerenza tastiera↔joystick).
            else { const sx = (held.E ? 1 : 0) - (held.W ? 1 : 0), sy = (held.S ? 1 : 0) - (held.N ? 1 : 0); if (sx || sy) { const gxd = sx + 2 * sy, gyd = 2 * sy - sx, m = Math.hypot(gxd, gyd) || 1; wx = gxd / m; wy = gyd / m; mag = 1; } }
            if (mag > 0) {
                const step = WALK_SPEED * mag * dt, ox = player.x, oy = player.y;
                let nx = clamp(ox + wx * step, 0, worldW); if (blocked(nx, oy)) nx = ox;
                let ny = clamp(oy + wy * step, 0, worldH); if (blocked(nx, ny)) ny = oy;
                const dd = Math.hypot(nx - ox, ny - oy); if (dd > 0) { player.x = nx; player.y = ny; movedDist += dd; moved = true; footStep = dd; }
            }
        }
        const walking = footStep > 0 && !player.riding;
        walkAmt = walking ? Math.min(1, walkAmt + dt * 7) : Math.max(0, walkAmt - dt * 8);
        if (walking) walkPhase += footStep * 0.45;
        if (tut >= 4) {
            const d = dt * TIME_RATE; clockMin += d;
            if (moved) { if (player.riding) ridingMin += d; else footMin += d; }
            setCarCount(Math.round(desiredCars(clockMin) * perfScale));
            if (clockMin >= CLOSE_MIN) { endGame(false); emitClock(); return; }
        }
        camFollow(player.x, player.y, dt);
        // Convergenza continua verso la tua cella (anche mentre cavalchi, così appena scendi/salti
        // ne hai una pronta) — l'auto su cui sei è esclusa in updateCar.
        lure = nearestNode(player.x, player.y);
        if (tut < 4) {
            if (player.riding) rodeOnce = true;
            if (tut === 0 && (movedDist > 60 || player.riding)) { tut = player.riding ? 2 : 1; setCoach(tut); }
            else if (tut === 1 && player.riding) { tut = 2; setCoach(2); }
            else if (tut === 2 && rodeOnce && !player.riding) { tut = 3; setCoach(3); }
        }
        const cur = queue[0];
        // Si entra dall'ingresso sulla strada (door), dall'incrocio, oppure arrivando a piedi fino al palazzo da
        // qualunque lato: l'edificio sta al centro dell'isolato, ~100 unità dentro la strada, e chi lo raggiungeva
        // camminando sul prato restava lì davanti senza che lo sportello si aprisse.
        if (cur != null) { const o = targetGeom(cur); const inR = Math.hypot(player.x - o.dx, player.y - o.dy) < 46 || Math.hypot(player.x - gx(o.ix), player.y - gy(o.iy)) < 40 || (!player.riding && touchesBuilding(player.x, player.y, o)); if (inR && !atCounter && tut >= 4) { atCounter = true; if (isHome(cur)) serveHome(); else serve(cur); } if (!inR) atCounter = false; }
        // BFS verso l'obiettivo (ufficio o casa): ricalcola solo quando l'obiettivo cambia, non ogni frame.
        if (cur != null && tut >= 4) { if (cur !== distGoalKey) { const g = targetGeom(cur); distGoal = bfsField({ ix: g.ix, iy: g.iy }); distGoalKey = cur; } }
        else if (distGoalKey !== -1) { distGoal = new Map(); distGoalKey = -1; }
        recalc -= dt;
        if (recalc <= 0) {
            recalc = 0.3; highlight = new Set(); routeNext = new Map();
            if (cur != null && tut >= 4) {
                let n = player.riding ? { ix: player.riding.ix, iy: player.riding.iy } : nearestNode(player.x, player.y);
                for (let g = 0; g < 400; g++) {
                    const dn = distGoal.get(kk(n.ix, n.iy)); if (dn == null || dn === 0) break;
                    let nx: GNode | null = null;
                    for (const d of DIR_LIST) { const nb = neighbor(n.ix, n.iy, d); if (nb && distGoal.get(kk(nb.ix, nb.iy)) === dn - 1) { nx = nb; break; } }
                    if (!nx) break; highlight.add(eKey(n, nx)); routeNext.set(kk(n.ix, n.iy), nx); n = nx;
                }
            }
        }
        aimTarget = pickBoardable(player.riding);
        emitClock(); emitAct();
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
    /** Miscela due colori numerici (k = quota del secondo). */
    const mix = (a: number, b: number, k: number): number => {
        const ch = (n: number, sh: number): number => (n >> sh) & 255, m = (sh: number): number => Math.round(ch(a, sh) * (1 - k) + ch(b, sh) * k);
        return (m(16) << 16) | (m(8) << 8) | m(0);
    };
    const fill = (g: PhaserT.GameObjects.Graphics, css: string, k = 1): void => { const [c, a] = rgb(css); g.fillStyle(c, a * k); };
    const line = (g: PhaserT.GameObjects.Graphics, w: number, css: string, k = 1): void => { const [c, a] = rgb(css); g.lineStyle(w, c, a * k); };

    // Primitive in coordinate raw (mondo Phaser).
    const R = (x: number, y: number): Vec => raw(x, y);
    function diamondR(g: PhaserT.GameObjects.Graphics, x: number, y: number, s: number): void {
        g.fillPoints([R(x - s, y), R(x, y - s), R(x + s, y), R(x, y + s)], true);   // un poligono solo: due triangoli lascerebbero una cucitura in Canvas2D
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
    const CH = 5;   // celle per lato di un blocco
    interface Chunk { gs: PhaserT.GameObjects.Graphics[]; x0: number; y0: number; x1: number; y1: number; }
    let chunks: Chunk[] = [], staticFor: unknown = null, staticPal: Palette | null = null;
    function buildStatic(): void {
        if (!scene) return;
        chunks.forEach(c => c.gs.forEach(g => g.destroy())); chunks = [];
        const nx = Math.ceil(COLS / CH), ny = Math.ceil(ROWS / CH), sc = scene;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
            chunks.push({ gs: [D_GROUND, D_WALK, D_ROAD, D_MARK].map(d => sc.add.graphics().setDepth(d)), x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
        const at = (x: number, y: number, ext: number): Chunk => {   // blocco del punto (game) + allarga i suoi limiti raw
            const c = chunks[clamp(Math.floor(y / (CH * CELL)), 0, ny - 1) * nx + clamp(Math.floor(x / (CH * CELL)), 0, nx - 1)];
            const r = R(x, y); c.x0 = Math.min(c.x0, r.x - ext); c.x1 = Math.max(c.x1, r.x + ext); c.y0 = Math.min(c.y0, r.y - ext); c.y1 = Math.max(c.y1, r.y + ext);
            return c;
        };
        const RWw = 2 * ROAD_HALF, BANDw = RWw + 2 * SIDEWALK_W;
        // Isolati PIENI (quadrato della cella; strade e marciapiedi ci passano sopra): niente più vuoti scuri
        // fra prato e strada. I parchi hanno il terreno virato al verde, gli altri il colore del tema.
        const [gc, ga] = rgb(pal.ground), park = mix(gc, 0x2f7a46, 0.38);
        for (let i = 0; i < lastX; i++) for (let j = 0; j < lastY; j++) {
            const x = gx(i) + CELL / 2, y = gy(j) + CELL / 2, g = at(x, y, CELL).gs[0];
            g.fillStyle(parks.has(kk(i, j)) ? park : gc, ga);
            g.fillPoints([R(gx(i), gy(j)), R(gx(i + 1), gy(j)), R(gx(i + 1), gy(j + 1)), R(gx(i), gy(j + 1))], true);
        }
        chunks.forEach(c => { fill(c.gs[1], pal.sidewalk); fill(c.gs[2], pal.road); line(c.gs[3], Math.max(1.4, RWw * 0.028), 'rgba(255,255,255,0.85)'); });
        const nodes = new Set<string>();
        edgeArr.forEach(([a, b]) => {
            const p = R(gx(a.ix), gy(a.iy)), q = R(gx(b.ix), gy(b.iy)), c = at((gx(a.ix) + gx(b.ix)) / 2, (gy(a.iy) + gy(b.iy)) / 2, CELL);
            band(c.gs[1], p, q, BANDw); band(c.gs[2], p, q, RWw);
            nodes.add(kk(a.ix, a.iy)); nodes.add(kk(b.ix, b.iy));
            // Mezzeria: tratteggio sottile al centro, accorciato agli estremi per non invadere gli incroci.
            let dx = q.x - p.x, dy = q.y - p.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
            const inset = Math.min(L * 0.5 - 1, RWw * 0.62);
            dash(c.gs[3], { x: p.x + dx * inset, y: p.y + dy * inset }, { x: q.x - dx * inset, y: q.y - dy * inset }, 13 / ZOOM_BASE, 12 / ZOOM_BASE);
        });
        nodes.forEach(key => {   // giunti arrotondati agli incroci (come il lineCap 'round' di prima)
            const [ix, iy] = key.split(',').map(Number), c = at(gx(ix), gy(iy), CELL), r = R(gx(ix), gy(iy));
            c.gs[1].fillCircle(r.x, r.y, BANDw / 2); c.gs[2].fillCircle(r.x, r.y, RWw / 2);
        });
        roundabouts.forEach(key => {
            const [ix, iy] = key.split(',').map(Number), g = at(gx(ix), gy(iy), CELL).gs[3], r = R(gx(ix), gy(iy));
            fill(g, pal.sidewalk); g.fillEllipse(r.x, r.y, RB_ISLAND * 2, RB_ISLAND);
            fill(g, vis('#24502c')); g.fillEllipse(r.x, r.y, RB_ISLAND * 2 * 0.68, RB_ISLAND * 0.68);
        });
        // Ombre a terra fisse: lampioni. Palazzi, uffici, auto e alberi hanno l'ombra già nello sprite.
                props.forEach(p => { if (p.kind !== 'lamp') return; const g = at(p.x, p.y, 20).gs[3]; g.fillStyle(0, 0.35); diamondR(g, p.x, p.y, 3); });
        staticFor = edgeArr; staticPal = pal;
    }

    // ---- immagini (oggetti ordinati per profondità) ----
    type Img = PhaserT.GameObjects.Image;
    const newImg = (): Img | null => scene ? scene.add.image(0, 0, '__DEFAULT').setVisible(false) : null;
    /** Posa un'immagine: texture + anchor dal manifest, scala costante nel mondo (la camera fa lo zoom). */
    function put(o: Img, tex: TexInfo | null, wx: number, wy: number, scale: number, depth: number, show: boolean): void {
        if (!tex || !show) { if (o.visible) o.setVisible(false); return; }
        if (o.texture.key !== tex.key) { o.setTexture(tex.key); o.setOrigin(tex.ax / tex.w, tex.ay / tex.h); }
        o.setScale(scale / ZOOM_BASE * tex.w / o.width);
        o.setPosition(wx, wy);
        if (o.depth !== depth) o.setDepth(depth);
        if (!o.visible) o.setVisible(true);
    }
    const cImgs: Img[] = [];
    let bImgs: Img[] = [], pImgs: Img[] = [], oImgs: Img[] = [], homeImg: Img | null = null, playerImg: Img | null = null;
    let objFor: unknown = null;
    function buildObjects(): void {
        [...bImgs, ...pImgs, ...oImgs].forEach(o => o.destroy());
        bImgs = buildings.map(() => newImg()).filter((o): o is Img => !!o);
        pImgs = props.map(() => newImg()).filter((o): o is Img => !!o);
        oImgs = OFFICES.map(() => newImg()).filter((o): o is Img => !!o);
        homeImg ??= newImg(); playerImg ??= newImg();
        objFor = buildings;
    }

    // Forme vettoriali (uffici, lampioni, aiuole) disegnate UNA volta in 2D e registrate come texture: così
    // entrano nell'ordinamento per profondità come gli sprite. P = proiezione locale allo zoom di taratura.
    const vecCache = new Map<string, TexInfo | null>();
    type Proj = (x: number, y: number, l: number) => Vec;
    function bakeVec(key: string, w: number, h: number, ax: number, ay: number, draw: (c: CanvasRenderingContext2D, P: Proj) => void): TexInfo | null {
        const hit = vecCache.get(key);
        if (hit !== undefined) return hit;
        const res = texRes(), off = document.createElement('canvas');
        off.width = Math.ceil(w * res); off.height = Math.ceil(h * res);
        const c = off.getContext('2d');
        if (!c) { vecCache.set(key, null); return null; }
        c.setTransform(res, 0, 0, res, 0, 0);
        draw(c, (x, y, l) => ({ x: ax + (x - y) * ZOOM_BASE, y: ay + (x + y) * 0.5 * ZOOM_BASE - l }));
        const tex = addTex('vec.' + key, off, w, h, ax, ay);
        vecCache.set(key, tex);
        return tex;
    }
    function poly2(c: CanvasRenderingContext2D, pts: Vec[], col: string): void { c.fillStyle = col; c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y); c.closePath(); c.fill(); }
    // Ombreggiatura per-faccia con overlay traslucido invece di scurire il colore: accetta QUALSIASI colore CSS.
    function boxR2(c: CanvasRenderingContext2D, P: Proj, cx: number, cy: number, hx: number, hy: number, z0: number, z1: number, col: string): void {
        const t0 = P(cx - hx, cy - hy, z1), t1 = P(cx + hx, cy - hy, z1), t2 = P(cx + hx, cy + hy, z1), t3 = P(cx - hx, cy + hy, z1), a1 = P(cx + hx, cy - hy, z0), a2 = P(cx + hx, cy + hy, z0), a3 = P(cx - hx, cy + hy, z0);
        poly2(c, [t1, t2, a2, a1], col); poly2(c, [t1, t2, a2, a1], 'rgba(0,0,0,0.4)');
        poly2(c, [t2, t3, a3, a2], col); poly2(c, [t2, t3, a3, a2], 'rgba(0,0,0,0.55)');
        poly2(c, [t0, t1, t2, t3], col);
    }
    const ell = (c: CanvasRenderingContext2D, p: Vec, rx: number, ry: number, col: string): void => { c.fillStyle = col; c.beginPath(); c.ellipse(p.x, p.y, rx, ry, 0, 0, 7); c.fill(); };
    /** Quad verticale su una faccia visibile del box ±s (face 'y' = +y, 'x' = +x), u lungo la faccia. */
    function pane2(c: CanvasRenderingContext2D, P: Proj, s: number, face: 'x' | 'y', u0: number, u1: number, z0: number, z1: number, col: string): void {
        if (face === 'y') poly2(c, [P(u0, s, z1), P(u1, s, z1), P(u1, s, z0), P(u0, s, z0)], col);
        else poly2(c, [P(s, u0, z1), P(s, u1, z1), P(s, u1, z0), P(s, u0, z0)], col);
    }
    // Ufficio pubblico: basamento a gradini, corpo nel colore di stato (corrente/fatto/sportello/altro),
    // colonne chiare sulle facce, cornicione e asta con stendardo. Riconoscibile fra i palazzi.
    const officeTex = (col: string, h: number): TexInfo | null => bakeVec('off2.' + col + '.' + h, 84, h + 66, 42, h + 22, (c, P) => {
        c.globalAlpha = 0.3; ell(c, P(0, 0, 0), 30, 15, '#000'); c.globalAlpha = 1;
        boxR2(c, P, 0, 0, 23, 23, 0, 2.5, '#8b95a3');            // gradini
        boxR2(c, P, 0, 0, 21, 21, 2.5, 5, '#a3adba');
        boxR2(c, P, 0, 0, 19, 19, 5, h - 4, col);                 // corpo
        for (const face of ['y', 'x'] as const) {
            for (let k = 0; k < 4; k++) { const u = -15 + k * 10; pane2(c, P, 19, face, u - 1.6, u + 1.6, 5, h - 4, 'rgba(255,255,255,0.32)'); }   // colonne
            pane2(c, P, 19, face, -5, 5, 5, 15, 'rgba(10,16,26,0.55)');                                                                         // ingresso
        }
        boxR2(c, P, 0, 0, 21.5, 21.5, h - 4, h, col);             // cornicione
        poly2(c, [P(-21.5, -21.5, h), P(21.5, -21.5, h), P(21.5, 21.5, h), P(-21.5, 21.5, h)], 'rgba(255,255,255,0.22)');
        boxR2(c, P, -14, -14, 0.8, 0.8, h, h + 30, '#d5dbe3');    // asta
        poly2(c, [P(-14, -14, h + 29), P(-14, -2, h + 27), P(-14, -2, h + 19), P(-14, -14, h + 21)], col);            // stendardo
        poly2(c, [P(-14, -14, h + 29), P(-14, -2, h + 27), P(-14, -2, h + 19), P(-14, -14, h + 21)], 'rgba(255,255,255,0.25)');
    });
    const lampTex = (): TexInfo | null => bakeVec('lamp.' + pal.ground, 26, 46, 13, 40, (c, P) => {
        boxR2(c, P, 0, 0, 1.6, 1.6, 0, 30, vis('#39424f'));
        const hp = P(0, 0, 33); c.globalAlpha = 0.22; ell(c, hp, 11, 5.5, '#ffd98a'); c.globalAlpha = 1; ell(c, hp, 4, 2.2, '#ffe7a6');
    });
    const bedTex = (seed: number): TexInfo | null => { const v = seed % 8; return bakeVec('bed.' + v + '.' + pal.ground, 30, 20, 15, 10, (c, P) => {
        const sd = (v + 1) * 40503;
        poly2(c, [P(-12, 0, 0), P(0, -12, 0), P(12, 0, 0), P(0, 12, 0)], vis('#24502c'));
        const fc = ['#E5736B', '#E7C04A', '#D98AD0', '#7FB3E5'];
        for (let k = 0; k < 4; k++) { const a = ((sd >> (k * 3)) & 7) / 8 * 6.283, rr = 5 + ((sd >> (k + 9)) & 3); ell(c, P(Math.cos(a) * rr, Math.sin(a) * rr, 1), 2.4, 1.4, fc[k]); }
    }); };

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
        if (staticFor !== edgeArr || staticPal !== pal) buildStatic();
        if (objFor !== buildings) buildObjects();
        const cam = scene.cameras.main;
        cam.setZoom(zoom * dpr); cam.setScroll(camX / zoom, camY / zoom);
        const vx0 = camX / zoom, vy0 = camY / zoom, vx1 = (camX + W) / zoom, vy1 = (camY + H) / zoom;
        chunks.forEach(c => { const v = c.x1 >= vx0 && c.x0 <= vx1 && c.y1 >= vy0 && c.y0 <= vy1; if (c.gs[0].visible !== v) c.gs.forEach(g => g.setVisible(v)); });
        const sf = zoom / ZOOM_BASE, now = performance.now();

        // ── effetti a terra del frame ──
        const g = gUnder; g.clear();
        const RWw = 2 * ROAD_HALF;
        fill(g, pal.warning, 0.5);   // percorso: giallo SEMI-TRASPARENTE, lascia leggere strada e mezzeria sotto
        edgeArr.forEach(([a, b]) => { if (highlight.has(eKey(a, b))) { const p = R(gx(a.ix), gy(a.iy)), q = R(gx(b.ix), gy(b.iy)); band(g, p, q, RWw * 0.66); g.fillCircle(p.x, p.y, RWw * 0.33); g.fillCircle(q.x, q.y, RWw * 0.33); } });
        const cur = queue[0];
        if (cur != null && tut >= 4) {
            const o = targetGeom(cur), p = R(gx(o.ix), gy(o.iy)), q = R(o.dx, o.dy);
            band(g, p, q, RWw * 0.66); g.fillCircle(q.x, q.y, RWw * 0.33);
            const pulse = (27 + wob(Math.sin(now / 250) * 4)) / ZOOM_BASE;
            line(g, 3 / ZOOM_BASE, pal.info); g.strokeEllipse(q.x, q.y, pulse * 2, pulse);
        }
        // giocatore: posizione (interpolata durante il salto) e quota (px schermo → mondo)
        let px = player.x, py = player.y, base = player.riding ? 16 : 0, airborne = false;
        if (jumpAnim) {
            const k = (now - jumpAnim.born) / (jumpAnim.dur * 1000);
            if (k >= 1) jumpAnim = null;
            else { px = jumpAnim.fx + (player.x - jumpAnim.fx) * k; py = jumpAnim.fy + (player.y - jumpAnim.fy) * k; base = jumpAnim.fromBase + (jumpAnim.toBase - jumpAnim.fromBase) * k + Math.sin(k * Math.PI) * 26; airborne = true; }
        }
        g.fillStyle(0, 0.35); diamondR(g, player.x, player.y, 11);
        if (!player.riding || airborne) { const s = R(px, py); g.fillStyle(0, 0.4); g.fillEllipse(s.x, s.y, 22 / ZOOM_BASE, 11 / ZOOM_BASE); }

        // ── oggetti ordinati per x+y ──
        const vis2 = (x: number, y: number, m: number): boolean => onScreen(iso(x, y), m);
        buildings.forEach((b, i) => { const o = bImgs[i]; if (!o) return; const r = R(b.cx, b.cy); put(o, getSprite(buildingSpriteId(b)), r.x, r.y, b.sc, b.cx + b.cy, vis2(b.cx, b.cy, b.s + CELL)); });
        props.forEach((p, i) => {
            const o = pImgs[i]; if (!o) return;
            const tex = p.kind === 'tree' ? getSprite(treeSpriteId(p.seed)) : p.kind === 'lamp' ? lampTex() : bedTex(p.seed);
            const r = R(p.x, p.y); put(o, tex, r.x, r.y, 1, p.x + p.y, vis2(p.x, p.y, 60));
        });
        OFFICES.forEach((o, id) => {
            const im = oImgs[id]; if (!im) return;
            const isCur = id === cur, done = served.has(id), col = isCur ? pal.info : done ? pal.surfaceDone : (id === SPORTELLO ? pal.warning : pal.surfaceOffice);
            const r = R(o.bx, o.by); put(im, officeTex(col, isCur ? 64 : 48), r.x, r.y, OFFICE_SCALE, o.bx + o.by, vis2(o.bx, o.by, 120));
        });
        if (homeImg) { const r = R(HOME.bx, HOME.by); put(homeImg, getSprite(BURO_HOME), r.x, r.y, HOME_SCALE, HOME.bx + HOME.by, vis2(HOME.bx, HOME.by, 140)); }
        while (cImgs.length < cars.length) { const o = newImg(); if (!o) break; cImgs.push(o); }
        cImgs.forEach((o, i) => {
            const c = cars[i];
            if (!c) { if (o.visible) o.setVisible(false); return; }
            const r = R(c.x, c.y); put(o, getCarSprite(BURO_CAR_TYPES[c.ti], carDir(c), c.ci), r.x, r.y, CAR_SCALE, c.x + c.y, vis2(c.x, c.y, 80));
        });
        if (playerImg) {
            const bob = (player.riding && !airborne) ? 0 : Math.abs(Math.sin(walkPhase)) * 1.5 * walkAmt;
            // sprite "impiegato": posa seduta se cavalca, altrimenti i due frame di camminata alternati sul passo
            const pid = (player.riding && !airborne) ? BURO_PLAYER.ride
                : (walkAmt > 0.2 && Math.floor(walkPhase * 0.3) % 2 === 0) ? BURO_PLAYER.walkB : BURO_PLAYER.walkA;
            const r = R(px, py);
            put(playerImg, getSprite(pid), r.x, r.y - (base + bob) / ZOOM_BASE, 1, player.x + player.y + (player.riding ? 0.5 : 0), true);
        }

        // ── sovrimpressione (px CSS dello schermo) ──
        gOver.setPosition(vx0, vy0).setScale(1 / zoom); ov.setPosition(vx0, vy0).setScale(1 / zoom);
        const G = gOver; G.clear(); textN = 0;
        OFFICES.forEach((o, id) => {
            if (!onScreen(iso(o.bx, o.by, 0), 80)) return;
            const isCur = id === cur, done = served.has(id), top = iso(o.bx, o.by, ((isCur ? 64 : 48) + 32) * OFFICE_SCALE * sf);
            const tcol = isCur ? pal.info : done ? pal.mutedText : (id === SPORTELLO ? pal.warning : pal.mutedText);
            label((done ? '✓ ' : '') + officeShort(id), top.x, top.y - 8, isCur ? 13 : 11, isCur ? 'bold' : '600', tcol);
        });
        if (onScreen(iso(HOME.bx, HOME.by, 0), 100)) { const ap = iso(HOME.bx, HOME.by, 46 * HOME_SCALE * sf); label(t('buroLabelHome'), ap.x, ap.y - 5, 12, 'bold', pal.warning); }

        const tgt = aimTarget;
        if (tgt) {
            const word = player.riding ? t('buroSalta') : t('buroSali');
            const good = tut >= 4 && carAdvances(tgt);
            const col = good ? pal.success : (tut >= 4 ? pal.warning : pal.info);
            const from = iso(player.x, player.y, (player.riding ? 22 : 16) * sf), to = iso(tgt.x, tgt.y, 14 * sf);
            const mx = (from.x + to.x) / 2, my = Math.min(from.y, to.y) - 38;
            // arco tratteggiato che "scorre" verso l'auto (fermo con meno movimento)
            line(G, 3, col);
            const N = 28, pts: Vec[] = [];
            for (let k = 0; k <= N; k++) { const u = k / N, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u; pts.push({ x: a * from.x + b * mx + c * to.x, y: a * from.y + b * my + c * to.y }); }
            let acc = reduceMotion ? 0 : (now / 300) * 6;
            for (let k = 0; k < N; k++) { const L = Math.hypot(pts[k + 1].x - pts[k].x, pts[k + 1].y - pts[k].y); dash(G, pts[k], pts[k + 1], 9, 8, acc); acc += L; }
            const tri = triangle(G, to.x, to.y, Math.atan2(to.y - my, to.x - mx), [[5, 0], [-13, -7], [-13, 7]]);
            if (good || tut < 4) { fill(G, col); G.fillTriangle(tri[0].x, tri[0].y, tri[1].x, tri[1].y, tri[2].x, tri[2].y); }
            else { line(G, 2.5, col); G.strokeTriangle(tri[0].x, tri[0].y, tri[1].x, tri[1].y, tri[2].x, tri[2].y); }
            const lp = iso(tgt.x, tgt.y, 40 * sf);
            label(good ? '✓ ' + word : word, lp.x, lp.y - 10, 13, 'bold', col);   // ✓ ridondante al verde (a11y/daltonismo)
        }
        if (player.riding && tut >= 4 && !carAdvances(player.riding)) {
            const hp = iso(player.x, player.y, 58 * sf), b = 3 + wob(Math.sin(now / 220) * 2);
            fill(G, pal.warning); G.fillTriangle(hp.x - 8, hp.y - b, hp.x + 8, hp.y - b, hp.x, hp.y + 6 - b);
            label(t('buroLabelOffRoute'), hp.x, hp.y - 14, 11, 'bold', pal.warning);
        }

        // Preavviso di SVOLTA = la "freccia" dell'auto: linea GIALLA lampeggiante lungo il lato verso cui sta per
        // girare. Solo auto su cui sei / candidata / a tiro di salto; auto dritte o lontane: niente.
        if (flash(280)) {
            const NEAR2 = ARROW_NEAR * ARROW_NEAR;
            for (const c of cars) {
                let pd: Dir | null = null;
                if (c.pending && c.pending !== c.dir) pd = c.pending;
                else if (c.pdir !== c.dir && c.pdir !== rev(c.dir) && c.prog < TURN_SMOOTH) pd = rev(c.pdir);
                if (!pd) continue;
                if (c !== player.riding && c !== aimTarget) { const dx = c.x - player.x, dy = c.y - player.y; if (dx * dx + dy * dy > NEAR2) continue; }
                if (!onScreen(iso(c.x, c.y, 0), 60)) continue;
                const horiz = c.dir.x !== 0, hx = horiz ? 23 : 12, hy = horiz ? 12 : 23;
                let e1: Vec, e2: Vec;
                if (horiz) { const sy = c.y + pd.y * hy; e1 = iso(c.x - hx, sy, 9 * sf); e2 = iso(c.x + hx, sy, 9 * sf); }
                else { const sx = c.x + pd.x * hx; e1 = iso(sx, c.y - hy, 9 * sf); e2 = iso(sx, c.y + hy, 9 * sf); }
                if (!reduceMotion && !lite) { G.lineStyle(13 * sf, 0xFFC83A, 0.25); G.lineBetween(e1.x, e1.y, e2.x, e2.y); }   // alone luminoso
                G.lineStyle(7 * sf, INK, 0.7); G.lineBetween(e1.x, e1.y, e2.x, e2.y);                                           // contorno scuro
                G.lineStyle(4.5 * sf, 0xFFC83A, 1); G.lineBetween(e1.x, e1.y, e2.x, e2.y);                                      // giallo "freccia"
            }
        }

        // Bussola: se lo sportello corrente è fuori schermo, una freccia sul bordo punta verso di esso.
        if (cur != null && tut >= 4) {
            const o = OFFICES[cur], tp = iso(o.dx, o.dy, 0);
            if (tp.x < 40 || tp.x > W - 40 || tp.y < 104 || tp.y > H - 40) {
                const cx = W / 2, cy = H / 2 + 20;
                let dx = tp.x - cx, dy = tp.y - cy; const dd = Math.hypot(dx, dy) || 1; dx /= dd; dy /= dd;
                const halfW = W / 2 - 34, halfH = (H - 138) / 2;
                const tt = Math.min(halfW / Math.max(Math.abs(dx), 1e-3), halfH / Math.max(Math.abs(dy), 1e-3));
                const ax = cx + dx * tt, ay = cy + dy * tt;
                G.fillStyle(INK, 0.5); G.fillCircle(ax, ay, 16);
                const tri = triangle(G, ax, ay, Math.atan2(dy, dx), [[12, 0], [-8, -8], [-8, 8]]);
                fill(G, pal.info); G.fillTriangle(tri[0].x, tri[0].y, tri[1].x, tri[1].y, tri[2].x, tri[2].y);
            }
        }

        // Beacon del giocatore: marcatore bianco SEMPRE in cima sopra l'avatar, così non lo perdi dietro i palazzi.
        {
            const bp = iso(player.x, player.y, (player.riding ? 44 : 32) * sf + wob(Math.sin(now / 320) * 2));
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

    // ---- zoom fluido ----
    // Rotella e bottoni spostano un BERSAGLIO; lo zoom lo raggiunge in ~0,2 s tenendo fermo il centro dello
    // schermo (prima saltava di colpo e la camera recuperava a strappi).
    let zoomTarget = zoom;
    function setZoom(z: number): void {
        const cx = (camX + W / 2) / zoom, cy = (camY + H / 2) / zoom;   // punto del mondo al centro dello schermo
        zoom = z; camX = cx * zoom - W / 2; camY = cy * zoom - H / 2; clampCamera();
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
    // Qualità adattiva: misura il tempo-frame (EMA) e, se il device resta sotto ~33fps per qualche secondo
    // (dopo un warmup che ignora il caricamento delle texture), passa in "lite" UNA volta — meno auto +
    // niente alone sulle frecce — e avvisa l'utente. Gli spike isolati (cambio tab, GC) sono ignorati.
    let frameEMA = 16, warmupMs = 0, slowMs = 0;
    function frame(rawMs: number): void {
        if (disposed) return;
        // Auto-riparazione: se una race SSR/hydration ha lasciato il canvas non dimensionato
        // (stage cresciuto ma ResizeObserver non scattato), ridimensiona qui invece di disegnare nel nulla.
        if (stageEl.clientWidth !== W || stageEl.clientHeight !== H) setupCanvas();
        easeZoom(rawMs / 1000); update(Math.min(0.05, rawMs / 1000)); render();
        const frameMs = rawMs > 120 ? frameEMA : rawMs;   // ignora spike isolati (tab nascosta/GC)
        frameEMA += (frameMs - frameEMA) * 0.08; warmupMs += frameMs;
        if (!lite && warmupMs > 2500) {                    // valuta solo dopo il warmup di caricamento
            if (frameEMA > TUNING.perfSlowMs) slowMs += frameMs; else slowMs = Math.max(0, slowMs - frameMs * 2);
            if (slowMs > TUNING.perfSustainMs) { lite = true; perfScale = TUNING.perfLiteScale; setCarCount(Math.round(desiredCars(clockMin) * perfScale)); hooks.onPerfNotice(); }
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
    function onCreate(sc: PhaserT.Scene): void {
        scene = sc;
        sc.cameras.main.setOrigin(0, 0).setBackgroundColor(pal.void);
        gUnder = sc.add.graphics().setDepth(D_UNDER);
        gOver = sc.add.graphics().setDepth(D_OVER);
        ov = sc.add.container(0, 0).setDepth(D_OVER + 1);
    }

    /** Con un canvas già dato Phaser vuole il renderer esplicito. WebGL solo se ACCELERATO in hardware: quello
     *  emulato in software (SwiftShader, llvmpipe) fa ~13 fps dove Canvas2D ne fa 60 (misurato). Si prova su un
     *  canvas usa e getta, per non legare un contesto a quello vero. */
    function hardwareWebGL(): boolean {
        const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
        if (!gl) return false;
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return !/swiftshader|llvmpipe|software|basic render/i.test(name);
    }

    // avvio: lo stato logico parte SUBITO (benvenuto/ripresa partita via hooks), il disegno appena Phaser è
    // pronto. Phaser si carica a parte (import dinamico): resta fuori dal bundle e fuori dal server (SSR).
    setupCanvas(); reset(true);
    void import('phaser').then(P => {
        if (disposed) return;
        game = new P.Game({
            type: hardwareWebGL() ? P.WEBGL : P.CANVAS, canvas, width: Math.round(W * dpr), height: Math.round(H * dpr),
            backgroundColor: pal.void, banner: false, autoFocus: false, disableContextMenu: false,
            audio: { noAudio: true },                                        // l'audio resta il nostro WebAudio (Sound)
            input: { keyboard: false, mouse: false, touch: false, gamepad: false },   // l'input lo inoltra il componente
            scale: { mode: P.Scale.NONE, zoom: 1 / dpr },
            render: { antialias: true, powerPreference: 'high-performance' },
            scene: {
                key: 'buro',
                create(this: PhaserT.Scene): void { onCreate(this); },
                update: (_time: number, delta: number): void => frame(game?.loop.rawDelta ?? delta),
            },
        });
    }).catch(() => { /* chunk non caricato (rete): resta la UI, senza mappa */ });

    return {
        resize: () => setupCanvas(),
        setPalette: (p: Palette) => { pal = p; visCache.clear(); vecCache.clear(); scene?.cameras.main.setBackgroundColor(p.void); },   // i colori "visibili" dei prop dipendono dal terreno → ricalcolo al cambio tema
        setReduceMotion: (v: boolean) => { reduceMotion = v; },
        // Limite di zoom-out = "mappa intera" (fitAllZoom, sotto ZOOM_MIN); zoom-in fino a ZOOM_MAX.
        // Lo zoom va verso il bersaglio con un'animazione breve (vedi easeZoom), subito con meno movimento.
        zoomBy: (factor: number) => { zoomTarget = clamp(zoomTarget * factor, Math.min(ZOOM_MIN, fitAllZoom()), ZOOM_MAX); if (reduceMotion) setZoom(zoomTarget); hooks.onZoom(zoomTarget); },
        doAction: () => { Sound.unlock(); doAction(); },
        doDismount: () => { Sound.unlock(); doDismount(); },
        confirmStart: () => { Sound.unlock(); if (tut === 3) openIntro(); },
        choosePratica: (i: number) => { Sound.unlock(); choosePratica(i); },
        dismissServe,
        dismissWelcome: () => { Sound.unlock(); dismissWelcome(); },
        restart: () => { hooks.onRunClear(); reset(false); },   // "Nuova pratica": abbandona la partita salvata
        keydown: (e: KeyboardEvent) => {
            if (e.code === 'Escape') { e.preventDefault(); Sound.unlock(); if (!userPaused) togglePause(); return; }   // ESC METTE in pausa; la ripresa la guida il dialogo (niente doppio-toggle)
            if (welcomeOpen || introOpen || serveOpen || overlayOpen || userPaused) return;
            Sound.unlock();   // l'audio si sblocca al primo gesto (regola mobile)
            if (e.code === 'Space') { e.preventDefault(); if (tut === 3) openIntro(); else doAction(); return; }   // NB: Tab NON è azione → resta libero per la navigazione da tastiera (a11y)
            if (e.code === 'KeyX' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); doDismount(); return; }
            if (MOVE[e.code]) { pressed.add(e.code); syncHeld(); e.preventDefault(); }
        },
        keyup: (e: KeyboardEvent) => { if (pressed.delete(e.code)) syncHeld(); },
        setJoy: (x: number, y: number) => { Sound.unlock(); joyActive = true; joyVec.x = x; joyVec.y = y; },
        clearJoy: () => { joyActive = false; joyVec.x = 0; joyVec.y = 0; },
        toggleMute: () => Sound.toggle(),
        isMuted: () => Sound.isMuted(),
        togglePause: () => { Sound.unlock(); togglePause(); },
        dropInputs,
        dispose: () => { disposed = true; Sound.dispose(); game?.destroy(false); game = null; scene = null; },   // il canvas è di Angular: Phaser non lo rimuove
    };
}
