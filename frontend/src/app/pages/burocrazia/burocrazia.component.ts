import { injectPrefersReducedMotion } from '../../core/engine/utils/breakpoints';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Component, computed, effect, ElementRef, inject, OnDestroy, signal, viewChild } from '@angular/core';
import { NuovaSchedaDirective } from '../../core/engine/directives/new-tab.directive';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { AppearanceService } from '../../core/engine/services/appearance.service';
import { CookieConsentService } from '../../core/engine/services/cookie-consent.service';
import {
    ClockTone, CoachData, GameController, IntroData, Palette, PratData, ResultData, SavedRun, ServeData, SignData, WelcomeData,
    createBurocraziaGame, type StreetCanvases,
} from './burocrazia.engine';
import { injectIsBrowser } from '../../core/engine/utils/platform';
import { trackMapGestures } from '../../core/services/map-gestures';

// Durata di vita della partita salvata: una settimana basta a riprenderla "più tardi" senza accumularla per sempre.
const SAVED_RUN_TTL = 60 * 60 * 24 * 7;

/**
 * BUROCRAZIA — gioco canvas isometrico a schermo pieno.
 *
 * Il guscio Angular tiene la UI dichiarativa (orologio, obiettivo, coach, pulsanti,
 * pannelli modali) come signal + template Bootstrap; la simulazione su canvas vive in
 * `burocrazia.engine.ts` (TS puro) e comunica lo stato qui tramite hook → signal.
 *
 * Mobile-friendly: la rotta è `layout: { role: 'giochini' }` in app.pages.ts (stessa scelta di
 * duce-non-duce) → riempie lo spazio sotto la navbar senza scroll di pagina; lo stage
 * prende l'altezza residua (root con `flex-grow-1` dentro l'host full-bleed) e il canvas la
 * insegue via ResizeObserver. NIENTE classi `d-*` sull'host: batterebbero il `display:flex`
 * della regola .fit-viewport (vedi base.css).
 *
 * I pannelli (scelta pratica, sportello, esito) sono overlay Angular @if: nessun
 * alert/confirm/dialog nativo del browser, nessuna manipolazione diretta del DOM.
 */
@Component({
    selector: 'app-burocrazia',
    standalone: true,
    imports: [TranslatePipe, CdkTrapFocus, NuovaSchedaDirective],
    templateUrl: './burocrazia.component.html',
    styleUrl: './burocrazia.component.css',
    host: {
        // Componente canvas/imperativo: l'hydration SSR su una vista che disegna a mano causa
        // mismatch (canvas "morto" da SSR sovrapposto a quello vero) → schermo nero su F5 mentre
        // via link funziona. ngSkipHydration lo rende fresco sul client, come la navigazione via link.
        'ngSkipHydration': 'true',
        '(window:keydown)': 'onKeyDown($event)',
        '(window:keyup)': 'onKeyUp($event)',
        '(window:blur)': 'onBlur()',
        '(document:visibilitychange)': 'onVisibility()',
    },
})
export class BurocraziaComponent extends PageBaseComponent<void> implements OnDestroy {
    private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cv');
    private readonly stageRef = viewChild<ElementRef<HTMLDivElement>>('stage');
    private readonly topRef = viewChild<ElementRef<HTMLDivElement>>('top');
    private readonly streetRef = viewChild<ElementRef<HTMLCanvasElement>>('streetCv');
    private readonly signsRef = viewChild<ElementRef<HTMLCanvasElement>>('signsCv');
    private readonly mapRef = viewChild<ElementRef<HTMLDivElement>>('map');
    private stopGestures?: () => void;

    // ── stato UI guidato dai hook del motore ───────────────────────────────
    readonly clockText = signal('09:00');
    readonly clockTone = signal<ClockTone>('none');
    readonly clockFlash = signal(false);
    readonly hourDeg = signal(0);
    readonly minDeg = signal(0);
    readonly prat = signal<PratData | null>(null);
    readonly coach = signal<CoachData | null>(null);
    readonly showStart = signal(false);
    private serveSince = 0;
    private introSince = 0;
    readonly startPulse = signal(false);
    readonly actLabel = signal('SALI');
    readonly actDim = signal(false);
    readonly sign = signal<SignData | null>(null);
    /** Altezza delle scritte in alto: il cartello ci sta subito sotto. */
    readonly topInset = signal(0);
    /** Freccia del cartello: dal basso verso il centro, poi nella direzione in cui va l'auto. */
    readonly signArrow = computed(() => {
        const a = this.sign()?.turn ?? 0, x = Math.sin(a) * 12, y = -4 - Math.cos(a) * 8;
        return { shaft: `M0 19 Q0 -4 ${x} ${y}`, head: `translate(${x} ${y}) rotate(${a * 180 / Math.PI})` };
    });
    readonly actAria = signal('');
    readonly riding = signal(false);
    readonly serve = signal<ServeData | null>(null);
    readonly result = signal<ResultData | null>(null);
    readonly intro = signal<IntroData | null>(null);
    readonly welcome = signal<WelcomeData | null>(null);
    readonly knobTransform = signal('translate(0,0)');
    readonly muted = signal(false);
    readonly paused = signal(false);
    /** Si gioca dalla strada (prima persona) invece che dalla mappa. */
    readonly street = signal(false);
    readonly streetLoading = signal(false);

    // joystick flottante: visibile mentre si guida, posizionato sotto il pollice (coord. stage)
    readonly joyVisible = signal(false);
    readonly joyX = signal(0);
    readonly joyY = signal(0);

    // pips dei timbri: array 1..total, riempiti fino a `stamps` (progresso pinnato sull'HUD)
    readonly pips = computed<number[]>(() => {
        const p = this.prat();
        return p ? Array.from({ length: p.total }, (_, i) => i + 1) : [];
    });

    private readonly theme = inject(AppearanceService);
    private readonly cookies = inject(CookieConsentService);
    private readonly isBrowser = injectIsBrowser();

    /** Preferenza "meno movimento" del sistema, reattiva (Engine): il canvas si adegua senza reload. */
    private readonly reduceMotion = injectPrefersReducedMotion();

    private game?: GameController;
    private gameCanvas?: HTMLCanvasElement;   // canvas su cui il gioco è agganciato: se cambia, si riaggancia
    private resizeObs?: ResizeObserver;
    private flashTimer?: ReturnType<typeof setTimeout>;

    // joystick flottante
    private joyId: number | null = null;
    private joyOriginX = 0;
    private joyOriginY = 0;
    private readonly JOY_R = 46;

    constructor() {
        super();
        // Sfondo, scritte e accenti della mappa seguono il tema del sito e i colori semantici Bootstrap:
        // ricalcola la palette al cambio tono. Guard: il game esiste solo dopo il render.
        effect(() => { this.theme.themeTone(); this.applyPalette(); });

        // Accessibilità: rispetta la preferenza "meno movimento" del sistema (signal reattivo,
        // stesso schema dell'effetto palette qui sopra).
        effect(() => { this.game?.setReduceMotion(this.reduceMotion()); });

        // (Ri)crea il gioco quando il canvas "vivo" cambia. Su F5 (SSR+hydration) il canvas a cui era
        // legato il gioco viene SOSTITUITO dopo la creazione → il gioco disegnava su un canvas staccato
        // (schermo nero su F5, mentre via link funzionava). L'effect lo riaggancia al canvas reale.
        // Solo browser: in SSR esce prima di leggere i viewChild (niente canvas/rAF lato server).
        effect(() => {
            if (!this.isBrowser) return;
            const canvas = this.canvasRef()?.nativeElement;
            const stage = this.stageRef()?.nativeElement;
            const map = this.mapRef()?.nativeElement;
            const scene = this.streetRef()?.nativeElement;
            const signs = this.signsRef()?.nativeElement;
            if (!canvas || !stage || !map || !scene || !signs || this.gameCanvas === canvas) return;
            this.gameCanvas = canvas;
            this.initGame(canvas, stage, map, { scene, signs });
        });
    }

    /** Crea (o ricrea) il motore sul canvas dato, ricollegando palette e ResizeObserver. */
    private initGame(canvas: HTMLCanvasElement, stage: HTMLDivElement, map: HTMLDivElement, streetEls: StreetCanvases): void {
        this.resizeObs?.disconnect();
        this.game?.dispose();
        this.game = createBurocraziaGame(canvas, stage, {
            t: (k, ...a) => this.translate.translate(k, ...a),
            assetUrl: id => this.asset.getUrl(id),
            onClock: (text, tone, hourDeg, minDeg) => { this.clockText.set(text); this.clockTone.set(tone); this.hourDeg.set(hourDeg); this.minDeg.set(minDeg); },
            onFlash: () => { this.clockFlash.set(true); clearTimeout(this.flashTimer); this.flashTimer = setTimeout(() => this.clockFlash.set(false), 520); },
            onPrat: d => this.prat.set(d),
            onCoach: (d, showStart, startPulse) => { this.coach.set(d); this.showStart.set(showStart); this.startPulse.set(startPulse); },
            onSign: d => this.sign.set(d),
            onAct: (label, dim, aria, riding) => { this.actLabel.set(label); this.actDim.set(dim); this.actAria.set(aria); this.riding.set(riding); },
            onServe: d => { this.serveSince = performance.now(); this.serve.set(d); },
            onLand: () => this.haptic(),
            onResult: d => this.result.set(d),
            onIntro: d => { this.introSince = performance.now(); this.intro.set(d); },
            onWelcome: d => this.welcome.set(d),
            tutorialDone: () => this.cookies.get('burocraziaTutorialDone') ?? false,
            onTutorialDone: () => this.cookies.set('burocraziaTutorialDone', true),
            onPause: p => { this.paused.set(p); if (p) void this.openPauseDialog(); },
            savedZoom: () => this.cookies.get('burocraziaZoom'),
            onZoom: z => this.persistZoom(z),
            // Senza nomi non c'è pratica da aprire: l'errore lo mostra già l'interceptor, e PRONTO ci riprova.
            modulistica: () => this.api.getModulistica().catch(() => null),
            // Progresso partita ↔ cookie (categoria Technical, gating GDPR gestito dal servizio del framework).
            savedRun: () => (this.cookies.get('burocraziaRun') as SavedRun | null),
            onRunSave: run => this.cookies.set('burocraziaRun', run, SAVED_RUN_TTL),
            onRunClear: () => this.cookies.remove('burocraziaRun'),
            onResumed: () => this.notify.toast(this.translate.translate('buroRunResumed'), 'info'),
            // Avviso "grafica alleggerita": toastOnce → la dedup "una volta per sessione" la fa il servizio.
            // (Il flag `lite` nel motore resta perché governa la qualità di rendering, non solo l'avviso.)
            onPerfNotice: () => this.notify.toastOnce('buro-lite', this.translate.translate('buroPerfNotice'), 'warning', { durationMs: 6000 }),
            onStreetLost: () => { this.street.set(false); this.notify.toast(this.translate.translate('buroStreetNo'), 'warning'); },
        }, streetEls);
        this.applyPalette();
        this.game.setReduceMotion(this.reduceMotion());   // stato iniziale (l'effect copre i cambi successivi)
        const top = this.topRef()?.nativeElement;
        this.resizeObs = new ResizeObserver(() => { this.game?.resize(); const h = top?.offsetHeight ?? 0; this.topInset.set(h); this.game?.setTopInset(h); });
        this.resizeObs.observe(stage);
        if (top) this.resizeObs.observe(top);
        this.street.set(false); this.streetLoading.set(false);
        void this.toggleStreet();   // si parte dalla strada; la mappa resta a un tocco, e fa da riserva se il 3D non va
        this.stopGestures?.();
        this.stopGestures = trackMapGestures(map, {
            zoom: f => this.game?.zoomBy(f),
            pan: (dx, dy) => this.game?.panBy(dx, dy),
            pinchStart: () => this.resetJoy(),   // il primo dito guidava: con due si guarda la mappa
            reset: () => this.game?.recenter(),
        }, e => e.pointerType === 'mouse' || (this.street() && e.pointerId !== this.joyId));   // dalla strada, il dito che non cammina gira la testa
    }

    ngOnDestroy(): void {
        clearTimeout(this.flashTimer);
        clearTimeout(this.zoomSaveTimer);
        this.stopGestures?.();
        this.resizeObs?.disconnect();
        this.game?.dispose();
    }

    /** Salva lo zoom scelto nei cookie (debounce: la rotella emette molti eventi ravvicinati). */
    private zoomSaveTimer?: ReturnType<typeof setTimeout>;
    private persistZoom(z: number): void {
        clearTimeout(this.zoomSaveTimer);
        this.zoomSaveTimer = setTimeout(() => this.cookies.set('burocraziaZoom', Math.round(z * 100) / 100, 60 * 60 * 24 * 365), 400);
    }

    /** Costruisce la palette del canvas leggendo le CSS var del tema corrente. */
    private applyPalette(): void {
        if (!this.game) return;
        const cs = getComputedStyle(document.documentElement);
        const v = (name: string, fallback: string): string => { const x = cs.getPropertyValue(name).trim(); return x || fallback; };
        const dark = this.theme.themeTone() === 'dark';
        const palette: Palette = {
            void: v('--bs-body-bg', dark ? '#080B12' : '#ffffff'),
            // sede degli uffici: chiara, si deve distinguere dai palazzi anche quando non è la meta
            surfaceOffice: '#a9b8d6',
            surfaceDone: '#7f8896',
            go: v('--bs-fosforo', '#39ff14'),
            warning: v('--bs-warning', '#ffc107'),
            info: v('--bs-primary', dark ? '#46d8c1' : '#29805c'),   // accento "corrente/obiettivo" sul brand del tema
            success: v('--bs-success-text-emphasis', '#198754'),
            danger: v('--bs-danger-text-emphasis', '#dc3545'),
            mutedText: v('--bs-secondary-color', dark ? '#9aa6b8' : '#6c757d'),
            body: v('--bs-body-color', dark ? '#C9D3E1' : '#212529'),
        };
        this.game.setPalette(palette);
    }

    // ── input inoltrato al motore ──────────────────────────────────────────
    onKeyDown(e: KeyboardEvent): void { this.game?.keydown(e); }
    onKeyUp(e: KeyboardEvent): void { this.game?.keyup(e); }
    onBlur(): void { this.game?.dropInputs(); this.resetJoy(); }
    onVisibility(): void { if (document.hidden) { this.game?.dropInputs(); this.resetJoy(); } }

    // ── pulsanti azione (pointerdown = reazione immediata, da gioco) ────────
    stepOff(e: Event): void { e.preventDefault(); this.game?.stepOff(); this.haptic(); }
    doAction(e: Event): void { e.preventDefault(); this.game?.doAction(); this.haptic(); }
    /** Micro-feedback tattile su mobile (no-op dove non supportato). */
    private haptic(): void { try { navigator.vibrate?.(10); } catch { /* non supportato */ } }
    // ── zoom mappa (regolabile dall'utente) ─────────────────────────────────
    zoomIn(e: Event): void { e.preventDefault(); this.game?.zoomBy(1.18); this.haptic(); }
    zoomOut(e: Event): void { e.preventDefault(); this.game?.zoomBy(1 / 1.18); this.haptic(); }
    /** Dalla mappa alla strada e ritorno, a partita in corso. */
    async toggleStreet(): Promise<void> {
        if (this.streetLoading()) return;
        const on = !this.street();
        this.resetJoy();
        this.streetLoading.set(true);
        const game = this.game, ok = await game?.setStreet(on);
        if (game !== this.game) return;   // nel frattempo il motore è stato ricreato
        this.streetLoading.set(false);
        if (ok) this.street.set(on);
        else this.notify.toast(this.translate.translate('buroStreetNo'), 'warning');
    }
    rotate(): void { this.game?.rotate(1); this.haptic(); }
    confirmStart(): void { this.game?.confirmStart(); }
    choose(index: number): void { if (performance.now() - this.introSince > 500) this.game?.choosePratica(index); }
    dismissServe(): void { if (performance.now() - this.serveSince > 500) this.game?.dismissServe(); }   // chi stava premendo SALTA non chiude la finestra senza leggerla
    dismissWelcome(): void { this.game?.dismissWelcome(); }
    restart(): void { this.game?.restart(); }
    toggleMute(): void { const m = this.game?.toggleMute() ?? false; this.muted.set(m); }
    togglePause(): void { this.game?.togglePause(); }
    /** Pausa = notifica standard (SweetAlert) bloccante a UN solo bottone (niente "Annulla");
     *  alla chiusura (Riprendi / ESC / clic fuori) riprende il gioco. */
    private async openPauseDialog(): Promise<void> {
        await this.notify.alert(this.translate.translate('buroPaused'), '', { icon: 'info', confirmText: this.translate.translate('buroResume') });
        if (this.paused()) this.game?.togglePause();   // riprendi se non già ripreso (es. via tasto pausa nascosto)
    }

    // ── joystick flottante: nasce dove il pollice tocca la zona-movimento (sinistra) ─
    // La leva compare sotto il dito (coord. relative allo stage), così non c'è una
    // posizione fissa da "cercare". Il dito lo cattura il contenitore della mappa (trackMapGestures),
    // così non interferisce con l'altro pollice sui tasti azione (multitouch).
    // Tocco breve sulla mappa (anche nella zona del joystick): salta sull'auto sotto il dito.
    private tapFrom: { id: number; x: number; y: number } | null = null;
    onMapDown(e: PointerEvent): void { this.tapFrom = this.tapFrom ? null : { id: e.pointerId, x: e.clientX, y: e.clientY }; }
    /** Col mouse, la mano dice che lì si può cliccare. */
    onMapHover(e: PointerEvent): void {
        const map = this.mapRef()?.nativeElement; if (e.pointerType !== 'mouse' || !map) return;
        const r = map.getBoundingClientRect();
        map.style.cursor = this.game?.canTap(e.clientX - r.left, e.clientY - r.top) ? 'pointer' : '';
    }
    tapCancel(): void { this.tapFrom = null; }
    onMapUp(e: PointerEvent): void {
        const from = this.tapFrom; this.tapFrom = null;
        const r = this.mapRef()?.nativeElement.getBoundingClientRect();
        if (!r || from?.id !== e.pointerId || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 12) return;
        if (this.game?.tapMap(e.clientX - r.left, e.clientY - r.top)) this.haptic();
    }

    onMoveDown(e: PointerEvent): void {
        if (this.joyId !== null || this.riding()) return;   // già in uso con un altro dito, o in auto: lì si salta e basta
        e.preventDefault();
        this.joyId = e.pointerId;
        this.joyOriginX = e.clientX; this.joyOriginY = e.clientY;
        const stage = this.stageRef()?.nativeElement; if (!stage) return;
        const r = stage.getBoundingClientRect();
        this.joyX.set(e.clientX - r.left); this.joyY.set(e.clientY - r.top);
        this.knobTransform.set('translate(0,0)');
        this.joyVisible.set(true);
        this.game?.setJoy(0, 0);
    }
    onMoveMove(e: PointerEvent): void {
        if (this.joyId !== e.pointerId) return;
        let dx = e.clientX - this.joyOriginX, dy = e.clientY - this.joyOriginY;
        const d = Math.hypot(dx, dy);
        if (d > this.JOY_R) { dx = dx / d * this.JOY_R; dy = dy / d * this.JOY_R; }
        this.knobTransform.set(`translate(${dx}px,${dy}px)`);
        this.game?.setJoy(dx / this.JOY_R, dy / this.JOY_R);
    }
    onMoveEnd(e: PointerEvent): void {
        if (this.joyId !== e.pointerId) return;
        this.resetJoy();
    }
    /** Riporta il joystick allo stato di riposo (rilascio, blur, tab nascosta). */
    private resetJoy(): void {
        this.joyId = null;
        this.joyVisible.set(false);
        this.knobTransform.set('translate(0,0)');
        this.game?.clearJoy();
    }

    /** Mappa il "tone" delle righe sportello su una classe di testo Bootstrap (tema-aware). */
    toneClass(tone: ServeData['lines'][number]['tone']): string {
        switch (tone) {
            case 'amber': case 'gold': return 'text-warning';
            case 'red': return 'text-danger';
            case 'green': return 'text-success';
            case 'muted': return 'text-body-secondary';
            default: return '';
        }
    }
}
