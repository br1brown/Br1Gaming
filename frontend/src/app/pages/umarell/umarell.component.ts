import { afterNextRender, Component, effect, ElementRef, HostListener, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { CookieConsentService } from '../../core/engine/services/cookie-consent.service';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { injectPrefersReducedMotion } from '../../core/engine/utils/breakpoints';
import { injectIsBrowser } from '../../core/engine/utils/platform';
import { trackMapGestures } from '../../core/services/map-gestures';
import { createUmarellScene, WALL_TOTAL, type UmarellScene } from './umarell.scene';
import { VOICES, type Voice, type VoiceGesture, type VoiceKey } from './umarell.voices';

/** Critiche pescate a caso a ogni colpo riuscito (tutte tranne "fail", il verso di "occasione persa", e la
 *  battuta finale). */
const FINAL_QUOTE: VoiceKey = 'cemento';   // «Troppa sabbia, poco cemento…»: chiude sempre il palazzo, e solo quello
const QUOTES = (Object.keys(VOICES) as VoiceKey[]).filter(k => k !== 'fail' && k !== FINAL_QUOTE);

/** Il pugno alzato della critica perfetta si vede per intero prima che parta il gesto della battuta. */
const PERFECT_GESTURE_MS = 900;

/** Quante frasi recenti restano escluse dal pool prima di ripescare: evita di sentire la stessa
 *  critica due o tre colpi di fila su un totale di 9 (`QUOTES.length`). */
const RECENT_QUOTES_TO_AVOID = 5;

/** Tempo di percorrenza della corsia (spawn → fine), in ms: fisso, condiviso con l'animazione
 *  CSS (`.umarell-note`, bindata su questa stessa costante) così JS e animazione restano sincroni. */
const TRAVEL_MS = 2400;

/** Quanto prima della fine reale dell'audio (critica o fallimento) compare già la nota successiva,
 *  mentre la battuta sta ancora suonando: dà il senso di urgenza tipico di un rhythm game (l'audio
 *  sta per finire, meglio prepararsi) invece di un buco morto fra una battuta e l'altra. Basato
 *  sulla durata reale di ogni singola battuta (`audio.duration`) — aggiungere nuove battute non
 *  richiede ricalibrare nulla. */
const NOTE_LEAD_MS = 1000;

/** Ritardo di fallback se la durata dell'audio non è ancora nota (metadata non caricati, o asset
 *  mancante): via di mezzo ragionevole, né istantanea né troppo lunga. */
const FALLBACK_NOTE_DELAY_MS = 2000;

/** Volume delle battute vocali: le registrazioni escono già molto forti su un dispositivo medio,
 *  dimezzato in riproduzione (il file resta invariato). */
const VOICE_VOLUME = 0.5;

/** Pausa prima della primissima nota di un turno: senza questa, la nota partiva nello stesso
 *  istante del click su "Indossa il gilet e inizia", prima ancora che lo sguardo si fosse spostato
 *  sulla corsia — il primo colpo falliva quasi sempre (solo audio di "fail", nessuna nota vista). */
const FIRST_NOTE_DELAY_MS = 1200;

/** Zona di critica sulla corsia (percentuale), stessa geometria della fascia gialla in CSS. */
const SWEET_CENTER = 82.5;
const GOOD_MIN = 70;
const GOOD_MAX = 95;
const PERFECT_HALF = 3.5;

/** Ogni colpo vale tanti mattoni quanti sono i colpi di fila (il terzo ne posa 3, il quarto 4…): il
 *  palazzo si finisce in una decina di colpi. La critica perfetta ne aggiunge uno. */
const PERFECT_BONUS = 1;

/** Un edificio completo = 30 mattoni (5 piani da 6 campate, vedi `umarell.scene.ts`): raggiunto il
 *  tetto il turno finisce da solo (schermata di riepilogo), niente più ciclo infinito — coerente col
 *  numero di battute vocali disponibili (una decina), che altrimenti si sentirebbero ripetere troppe
 *  volte in una sessione. */
const TOTAL_BRICKS = WALL_TOTAL;

interface Note {
    readonly id: number;
    readonly spawnMs: number;
}

/** Riepilogo mostrato a edificio completato. */
interface TurnResult {
    readonly peakCombo: number;
    readonly errors: number;
    readonly seconds: number;
}

/** Record personali persistiti (cookie `umarellRecord`, JSON come `duceNonDuceRecord`): i mattoni
 *  non hanno più senso come record dato che sono sempre 30 a edificio completato (vedi
 *  `TOTAL_BRICKS`) — quello che varia da un turno all'altro è quanto sei stato bravo a ottenerli. */
interface RecordStats {
    combo: number | null;
    errors: number | null;
    seconds: number | null;
    /** Regole con cui è stato fatto: un record con quelle di prima (un mattone a colpo) non è confrontabile. */
    rules?: number;
}

const RULES = 2;

type Mood = 'neutral' | 'angry' | 'smug' | 'sad' | 'joy';
const MOODS: Readonly<Record<VoiceGesture, Mood>> = { indica: 'angry', ricordo: 'smug', furia: 'angry', polvere: 'sad', rumore: 'smug', sbaglio: 'angry' };

@Component({
    selector: 'app-umarell',
    standalone: true,
    templateUrl: './umarell.component.html',
    styleUrl: './umarell.component.css',
    host: {
        // La scena è un canvas disegnato a mano: l'hydration SSR lo sostituirebbe dopo la creazione
        // del gioco (stesso motivo di burocrazia), quindi la vista nasce fresca sul client.
        'ngSkipHydration': 'true',
    },
})
export class UmarellComponent extends PageBaseComponent<void> implements OnDestroy {
    private readonly cookies = inject(CookieConsentService);
    private readonly isBrowser = injectIsBrowser();
    private readonly reduceMotion = injectPrefersReducedMotion();
    private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cv');
    private readonly stageRef = viewChild<ElementRef<HTMLDivElement>>('stage');
    /** Ciò che copre la scena: il plastico si inquadra nello spazio che questi pannelli lasciano libero. */
    private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');
    private readonly hudRef = viewChild<ElementRef<HTMLElement>>('hud');
    private readonly dockRef = viewChild<ElementRef<HTMLElement>>('dock');
    /** La scena del cantiere (Phaser): solo grafica, la meccanica resta qui. */
    private scene: UmarellScene | null = null;
    private sceneCanvas?: HTMLCanvasElement;
    private resizeObs?: ResizeObserver;
    private stopGestures?: () => void;

    /** Costante esposta al template per bindare la durata dell'animazione CSS delle note. */
    protected readonly travelMs = TRAVEL_MS;
    /** Costante esposta al template per la schermata di riepilogo ("hai posato tutti e N i mattoni"). */
    protected readonly totalBricks = TOTAL_BRICKS;

    /** Zona perfetta sulla corsia, in percentuale: la fascia più chiara dentro quella gialla. */
    protected readonly perfectStart = SWEET_CENTER - PERFECT_HALF;
    protected readonly perfectWidth = PERFECT_HALF * 2;

    readonly gameStarted = signal(false);
    /** A che punto è la scena: finché non è pronta il canvas è vuoto, e sopra lo sfondo c'è un messaggio. */
    readonly sceneState = signal<'loading' | 'ready' | 'failed'>('loading');
    /** La vista è stata spostata o ingrandita: compare il pulsante per ricentrarla. */
    /** I punti SONO i mattoni posati: cresce a ogni colpo a tempo, il muro nella scena lo mostra;
     *  non supera mai `totalBricks` — al tetto il turno finisce (vedi `completeBuilding`). */
    readonly bricks = signal(0);
    readonly combo = signal(0);
    /** Combo più alta raggiunta nel turno corrente: mostrata nel riepilogo di fine edificio. */
    readonly peakCombo = signal(0);
    /** Errori commessi nel turno corrente (nota scaduta o colpo fuori zona). */
    readonly errors = signal(0);
    readonly feedback = signal<string | null>(null);
    /** Quello che l'umarell sta dicendo, riga per riga insieme alla voce. */
    readonly caption = signal<string | null>(null);
    /** Umore della faccetta sotto il fumetto: lo decide il gesto che accompagna la battuta. */
    readonly mood = signal<Mood>('neutral');
    readonly facesUrl = `url("${this.asset.getUrl('uma.facce')}")`;
    /** Record personali (combo massima, errori minimi, tempo migliore): aggiornati indipendentemente
     *  l'uno dall'altro a ogni edificio completato, non "tutti insieme sullo stesso turno". */
    readonly recordCombo = signal<number | null>(null);
    readonly recordErrors = signal<number | null>(null);
    readonly recordSeconds = signal<number | null>(null);
    readonly notes = signal<Note[]>([]);
    /** Non-null solo dopo un edificio completato (30/30): innesca la schermata di riepilogo al
     *  posto della normale schermata iniziale. */
    readonly turnResult = signal<TurnResult | null>(null);

    /** Riempito al primo turno: chi apre la pagina e non gioca non scarica le voci. */
    private readonly audioPool: Partial<Record<VoiceKey, HTMLAudioElement>> = {};

    /** Palazzo finito, riepilogo in attesa che l'umarell chiuda la battuta. */
    private finale: TurnResult | null = null;
    private nextNoteId = 0;
    private beatTimer: ReturnType<typeof setTimeout> | null = null;
    private lineTimers: ReturnType<typeof setTimeout>[] = [];
    private feedbackTimer: ReturnType<typeof setTimeout> | null = null;
    /** Ultime frasi pescate da `pickQuote`, più recente in coda: tenute fuori dal pool finché non
     *  scorrono via (FIFO di lunghezza `RECENT_QUOTES_TO_AVOID`). */
    private recentQuotes: VoiceKey[] = [];
    /** Istante di inizio turno (`performance.now()`), per calcolare il tempo impiegato a riepilogo. */
    private turnStartMs = 0;

    constructor() {
        super();
        // (Ri)aggancia la scena al canvas vivo; solo nel browser (Phaser non gira in SSR).
        effect(() => {
            if (!this.isBrowser) return;
            const canvas = this.canvasRef()?.nativeElement;
            const stage = this.stageRef()?.nativeElement;
            if (!canvas || !stage || this.sceneCanvas === canvas) return;
            this.sceneCanvas = canvas;
            this.resizeObs?.disconnect();
            this.scene?.dispose();
            this.sceneState.set('loading');
            this.scene = createUmarellScene(canvas, stage, {
                assetUrl: id => this.asset.getUrl(id),
                bricks: this.bricks(),
                playing: () => this.gameStarted(),
                reduceMotion: this.reduceMotion(),
                onReady: () => this.sceneState.set('ready'),
                onFail: () => this.sceneState.set('failed'),
            });
            this.resizeObs = new ResizeObserver(() => { this.scene?.resize(); this.updateInsets(); });
            this.resizeObs.observe(stage);
            this.stopGestures?.();
            this.stopGestures = trackMapGestures(canvas, {
                zoom: f => this.scene?.zoomBy(f),
            });
        });
        effect(onCleanup => {
            const covers = [this.panelRef(), this.hudRef(), this.dockRef()].filter(r => r !== undefined);
            if (!this.isBrowser || covers.length === 0) return;
            const obs = new ResizeObserver(() => this.updateInsets());
            for (const c of covers) obs.observe(c.nativeElement);
            onCleanup(() => obs.disconnect());
        });
        effect(() => {
            const v = this.reduceMotion();
            this.scene?.setReduceMotion(v);
        });
        afterNextRender(() => {
            // valueType 'json' nel registro: il servizio deserializza da sé (null se corrotto). Un
            // cookie nel vecchio formato (solo mattoni, un numero) non ha i campi: ignorato.
            const parsed = this.cookies.get('umarellRecord') as Partial<RecordStats> | null;
            if (parsed && typeof parsed === 'object' && parsed.rules === RULES) {
                if (typeof parsed.combo === 'number') this.recordCombo.set(parsed.combo);
                if (typeof parsed.errors === 'number') this.recordErrors.set(parsed.errors);
                if (typeof parsed.seconds === 'number') this.recordSeconds.set(parsed.seconds);
            }
        });
    }

    ngOnDestroy(): void {
        this.clearTimers();
        this.stopVoices();
        this.stopGestures?.();
        this.resizeObs?.disconnect();
        this.scene?.dispose();
        this.scene = null;
    }

    // ── vista ──────────────────────────────────────────────────────────────
    zoomIn(): void { this.scene?.zoomBy(1.3); }
    zoomOut(): void { this.scene?.zoomBy(1 / 1.3); }

    /** Misura quanto stage coprono i pannelli. Quello iniziale sta di lato sugli schermi larghi, in
     *  basso sugli altri: lo dice la sua forma, non un breakpoint ripetuto qui. */
    private updateInsets(): void {
        const stage = this.stageRef()?.nativeElement.getBoundingClientRect();
        if (!stage || !this.scene) return;
        const v = { top: 0, right: 0, bottom: 0, left: 0 };
        const hud = this.hudRef()?.nativeElement.getBoundingClientRect();
        if (hud) v.top = hud.bottom - stage.top;
        const dock = this.dockRef()?.nativeElement.getBoundingClientRect();
        if (dock) {
            // telefono di traverso: comandi nella metà destra, il cantiere ha tutta l'altezza della sinistra
            if (dock.width < stage.width * 0.6) { v.right = stage.right - dock.left; v.top = 16; }
            else v.bottom = stage.bottom - dock.top;
        }
        const panel = this.panelRef()?.nativeElement.getBoundingClientRect();
        if (panel) {
            if (panel.width < stage.width * 0.6) v.left = panel.right - stage.left;
            else v.bottom = stage.bottom - panel.top;
        }
        this.scene.setInsets(v);
    }

    startGame(): void {
        this.loadVoices();
        this.gameStarted.set(true);
        this.bricks.set(0);
        this.combo.set(0);
        this.peakCombo.set(0);
        this.errors.set(0);
        this.turnResult.set(null);
        this.notes.set([]);
        this.recentQuotes = [];
        this.turnStartMs = performance.now();
        this.scene?.reset(0);
        this.beatTimer = setTimeout(() => {
            if (this.gameStarted()) this.spawnNote();
        }, FIRST_NOTE_DELAY_MS);
    }

    /** Chiude il turno volontariamente (nessun record: quelli si guadagnano solo completando
     *  l'edificio) e torna alla schermata iniziale — il muro resta in vista finché non si ricomincia. */
    endTurn(): void {
        if (this.finale) { this.stopVoices(); this.showResult(); return; }   // palazzo già finito: si salta solo la battuta
        this.clearTimers();
        this.stopVoices();
        this.act(null);
        this.gameStarted.set(false);
        this.notes.set([]);
    }

    @HostListener('window:keydown.space', ['$event'])
    onSpace(event: Event): void {
        if (!this.gameStarted()) return;
        event.preventDefault();
        // tenuto premuto, il tasto si ripete: conta solo la prima pressione
        if ((event as KeyboardEvent).repeat) return;
        this.attemptHit();
    }

    /** Dito o mouse sulla barra: conta l'istante in cui si preme, non quello in cui si rilascia. */
    onTrackDown(event: PointerEvent): void {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        this.attemptHit();
    }

    /** Click senza puntatore (Invio, lettore di schermo): gli altri li ha già presi `onTrackDown`. */
    onTrackClick(event: MouseEvent): void {
        if (event.detail === 0) this.attemptHit();
    }

    /** Colpo tentato: da SPAZIO o dal tap sulla corsia (mobile). Premere col binario vuoto (nessuna
     *  nota ancora spawnata) resta innocuo; premere mentre una nota è in corsa ma fuori dalla zona
     *  gialla conta invece come un errore a tutti gli effetti — la nota sparisce subito (non finisce
     *  la sua corsa) ed è come lasciarla scadere. */
    attemptHit(): void {
        if (!this.gameStarted()) return;
        if (this.notes().length === 0) return;

        const now = performance.now();
        let best: Note | null = null;
        let bestDiff = Infinity;
        for (const note of this.notes()) {
            const progress = this.noteProgress(note, now);
            if (progress < GOOD_MIN || progress > GOOD_MAX) continue;
            const diff = Math.abs(progress - SWEET_CENTER);
            if (diff < bestDiff) { bestDiff = diff; best = note; }
        }
        if (!best) {
            this.notes.set([]);
            this.registerMiss();
            return;
        }

        this.notes.update(ns => ns.filter(n => n.id !== best!.id));
        const newCombo = this.combo() + 1;
        this.combo.set(newCombo);
        this.peakCombo.update(p => Math.max(p, newCombo));
        const perfect = bestDiff <= PERFECT_HALF;
        const oldBricks = this.bricks();
        const newBricks = Math.min(TOTAL_BRICKS, oldBricks + newCombo + (perfect ? PERFECT_BONUS : 0));
        const gained = newBricks - oldBricks;
        this.bricks.set(newBricks);
        this.scene?.hit(oldBricks, newBricks, perfect);
        this.showFeedback(`${perfect ? 'CRITICA PERFETTA!' : 'BEL COLPO!'} +${gained} ${gained === 1 ? 'mattone' : 'mattoni'}`);

        if (newBricks >= TOTAL_BRICKS) {
            this.completeBuilding();
            return;
        }
        this.playThenScheduleNext(this.pickQuote(), perfect ? PERFECT_GESTURE_MS : 0);
    }

    /** Fine naturale dell'animazione CSS di una nota (bindato da `(animationend)` nel template):
     *  se è ancora in lista non è stata colpita in tempo → combo persa. */
    onNoteExpired(id: number): void {
        const stillThere = this.notes().some(n => n.id === id);
        if (!stillThere) return;
        this.notes.update(ns => ns.filter(n => n.id !== id));
        this.registerMiss();
    }

    /** Pesca una critica escludendo le ultime `RECENT_QUOTES_TO_AVOID` già uscite; con 9 frasi
     *  totali e 5 escluse il pool residuo non è mai vuoto. */
    private pickQuote(): VoiceKey {
        const pool = QUOTES.filter(q => !this.recentQuotes.includes(q));
        const picked = pool[Math.floor(Math.random() * pool.length)];
        this.recentQuotes.push(picked);
        if (this.recentQuotes.length > RECENT_QUOTES_TO_AVOID) this.recentQuotes.shift();
        return picked;
    }

    private noteProgress(note: Note, now: number): number {
        return (now - note.spawnMs) / TRAVEL_MS * 100;
    }

    /** Errore registrato (nota scaduta o colpo fuori zona): azzera la combo, conta l'errore, mostra
     *  il feedback e fa partire il farfugliamento — condiviso dai due percorsi di fallimento. */
    private registerMiss(): void {
        this.combo.set(0);
        this.errors.update(e => e + 1);
        this.showFeedback('COMMENTO FUORI TEMPO!');
        this.scene?.miss();
        this.playThenScheduleNext('fail');
    }

    /** Tetto dei mattoni raggiunto: niente nota successiva, tempo fermo e record aggiornati. L'umarell dice
     *  la battuta finale davanti al palazzo finito, poi arriva il riepilogo. */
    private completeBuilding(): void {
        this.notes.set([]);
        const result: TurnResult = {
            peakCombo: this.peakCombo(),
            errors: this.errors(),
            seconds: Math.round((performance.now() - this.turnStartMs) / 1000),
        };
        this.updateRecords(result);
        this.scene?.complete();
        this.playAudio(FINAL_QUOTE);
        this.followVoice(VOICES[FINAL_QUOTE], 0);
        this.finale = result;
        this.beatTimer = setTimeout(() => this.showResult(), VOICES[FINAL_QUOTE].seconds * 1000);
    }

    private showResult(): void {
        this.clearTimers();
        this.feedback.set(null);
        this.act(null);
        this.gameStarted.set(false);
        this.turnResult.set(this.finale);
        this.finale = null;
    }

    /** Formatta i secondi del riepilogo come m:ss. */
    protected formatDuration(totalSeconds: number): string {
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }

    private spawnNote(): void {
        this.notes.update(ns => [...ns, { id: this.nextNoteId++, spawnMs: performance.now() }]);
    }

    /** Fa partire l'audio e pianifica già la nota successiva a `NOTE_LEAD_MS` dalla sua fine reale
     *  (nota `audio.duration`, non l'evento `ended`): la nota compare mentre la battuta sta ancora
     *  suonando, l'ultimo secondo di audio e l'inizio della corsa si sovrappongono apposta. */
    private playThenScheduleNext(key: VoiceKey, gestureDelayMs = 0): void {
        const sound = this.audioPool[key];
        const durationMs = sound && Number.isFinite(sound.duration) && sound.duration > 0
            ? sound.duration * 1000
            : 0;
        const leadMs = durationMs > 0 ? Math.max(0, durationMs - NOTE_LEAD_MS) : FALLBACK_NOTE_DELAY_MS;
        this.playAudio(key);
        this.followVoice(VOICES[key], gestureDelayMs);
        this.beatTimer = setTimeout(() => {
            if (this.gameStarted()) this.spawnNote();
        }, leadMs);
    }

    /** Didascalia e gesto a tempo con la voce. Vanno a orologio, non sull'audio: così la battuta si
     *  legge anche col telefono muto o con la riproduzione bloccata. */
    private followVoice(voice: Voice, gestureDelayMs: number): void {
        this.clearLines();
        for (const { at, text, gesture } of voice.lines) {
            const ms = at * 1000;
            if (ms === 0) this.caption.set(text);
            else this.lineTimers.push(setTimeout(() => this.caption.set(text), ms));
            if (!gesture) continue;
            const wait = Math.max(ms, gestureDelayMs);
            if (wait === 0) this.act(gesture);
            else this.lineTimers.push(setTimeout(() => this.act(gesture), wait));
        }
        this.lineTimers.push(setTimeout(() => { this.caption.set(null); this.act(null); }, voice.seconds * 1000));
    }

    /** Gesto nel cantiere e faccia nel fumetto, insieme. */
    private act(gesture: VoiceGesture | null): void {
        this.scene?.act(gesture);
        this.mood.set(gesture ? MOODS[gesture] : this.finale ? 'joy' : 'neutral');
    }

    private clearLines(): void {
        this.lineTimers.forEach(clearTimeout);
        this.lineTimers = [];
        this.caption.set(null);
    }

    private showFeedback(message: string): void {
        this.feedback.set(message);
        if (this.feedbackTimer !== null) clearTimeout(this.feedbackTimer);
        this.feedbackTimer = setTimeout(() => this.feedback.set(null), 1500);
    }

    private loadVoices(): void {
        for (const key of Object.keys(VOICES) as VoiceKey[]) {
            if (this.audioPool[key]) continue;
            const audio = new Audio(this.asset.getUrl(VOICES[key].asset));
            audio.preload = 'auto';
            audio.volume = VOICE_VOLUME;
            this.audioPool[key] = audio;
        }
    }

    private stopVoices(): void {
        for (const audio of Object.values(this.audioPool)) audio.pause();
    }

    private playAudio(key: VoiceKey): void {
        const sound = this.audioPool[key];
        if (!sound) return;
        sound.currentTime = 0;
        void sound.play().catch(() => { /* asset audio assente o autoplay bloccato: silenzioso */ });
    }

    /** Aggiorna ogni record indipendentemente dagli altri (combo più alta, meno errori, meno
     *  tempo) e, se qualcosa è cambiato, persiste tutti e tre insieme in un solo cookie JSON. */
    private updateRecords(result: TurnResult): void {
        let changed = false;
        if (this.recordCombo() === null || result.peakCombo > this.recordCombo()!) {
            this.recordCombo.set(result.peakCombo);
            changed = true;
        }
        if (this.recordErrors() === null || result.errors < this.recordErrors()!) {
            this.recordErrors.set(result.errors);
            changed = true;
        }
        if (this.recordSeconds() === null || result.seconds < this.recordSeconds()!) {
            this.recordSeconds.set(result.seconds);
            changed = true;
        }
        if (!changed) return;
        const payload: RecordStats = {
            combo: this.recordCombo(),
            errors: this.recordErrors(),
            seconds: this.recordSeconds(),
            rules: RULES,
        };
        this.cookies.set('umarellRecord', payload, 60 * 60 * 24 * 365);
    }

    resetRecords(): void {
        this.recordCombo.set(null);
        this.recordErrors.set(null);
        this.recordSeconds.set(null);
        this.cookies.remove('umarellRecord');
    }

    private clearTimers(): void {
        if (this.beatTimer !== null) { clearTimeout(this.beatTimer); this.beatTimer = null; }
        if (this.feedbackTimer !== null) { clearTimeout(this.feedbackTimer); this.feedbackTimer = null; }
        this.clearLines();
    }
}
