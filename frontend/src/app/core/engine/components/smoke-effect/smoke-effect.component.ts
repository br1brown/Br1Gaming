import {
    Component,
    DestroyRef,
    ElementRef,
    afterNextRender,
    computed,
    effect,
    inject,
    input,
    viewChild,
} from '@angular/core';
import { SmokeSettings } from '../../../../site';
import { AppearanceService } from '../../services/appearance.service';
import { CookieConsentService } from '../../services/cookie-consent.service';
import { injectPrefersReducedMotion } from '../../utils/breakpoints';

/** Effetto decorativo a particelle di fumo su `<canvas>`, parametri dal design system attivo.
 *  Anima via `requestAnimationFrame`. Fermo (canvas vuoto) con `prefers-reduced-motion`, anche cambiata a pagina aperta, o in
 *  pausa (`AppearanceService.setSmokePaused`, WCAG 2.2.2); alla ripresa le particelle ripartono da dove erano. Immobile
 *  (un fotogramma, senza loop) col banner dei cookie aperto, che copre il pulsante di pausa. */
@Component({
    selector: 'app-smoke-effect',
    templateUrl: './smoke-effect.component.html',
    styleUrl: './smoke-effect.component.scss',
    // Decorazione di sfondo: fuori dall'albero di accessibilità (niente regione "orfana" fuori dai landmark).
    host: { 'aria-hidden': 'true' },
})
export class SmokeEffectComponent {
    readonly config = input.required<SmokeSettings>();

    private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
    private readonly destroyRef = inject(DestroyRef);
    private readonly paused = inject(AppearanceService).smokePaused;
    private readonly reducedMotion = injectPrefersReducedMotion();
    private readonly cookie = inject(CookieConsentService);
    /** Banner dei cookie aperto: il pulsante di pausa (`app-motion-pause`) è nascosto, quindi niente movimento (WCAG 2.2.2). */
    private readonly held = computed(() => this.cookie.isNeeded() && !this.cookie.responded());
    private ctx: CanvasRenderingContext2D | null = null;

    private animationId = 0;
    private particles: Particle[] = [];
    private rgb: { r: number; g: number; b: number } = { r: 0, g: 0, b: 0 };

    constructor() {
        // afterNextRender gira solo nel browser, mai in SSR — isBrowser check non necessario
        afterNextRender(() => {

            const canvas = this.canvasRef().nativeElement;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;

            this.resizeCanvas(canvas);

            // rgb calcolato una sola volta: animate() gira a 60fps,
            // non vogliamo riparsare la stringa hex ad ogni frame
            this.rgb = SmokeEffectComponent.parseHexColor(this.config().color);

            this.initParticles(canvas);
            this.ctx = ctx;
            this.destroyRef.onDestroy(() => cancelAnimationFrame(this.animationId));
            // Listener passivo fuori dai template: un resize ridimensiona il canvas senza far girare la change detection.
            // Ridimensionare svuota il canvas: fermo (pausa o banner) si ridisegna lo stato giusto, in movimento ci pensa il loop.
            const onResize = (): void => {
                this.resizeCanvas(canvas);
                if (this.animationId === 0) this.syncPause();
            };
            window.addEventListener('resize', onResize, { passive: true });
            this.destroyRef.onDestroy(() => window.removeEventListener('resize', onResize));
            // Avvio e pausa li decide l'effect qui sotto: nasce col canvas pronto.
            this.syncPause();
        });
        // Niente `@if` su reduced-motion (mismatch di idratazione con l'SSR): il canvas resta, il loop no.
        effect(() => { this.paused(); this.reducedMotion(); this.held(); this.syncPause(); });
    }

    /** Allinea il loop a pausa, reduced-motion e banner dei cookie: ferma e svuota, ferma su un fotogramma, o (ri)parte una
     *  volta sola. Prima del setup non fa niente. */
    private syncPause(): void {
        if (!this.ctx) return;
        const canvas = this.canvasRef().nativeElement;
        cancelAnimationFrame(this.animationId);
        this.animationId = 0;
        if (this.paused() || this.reducedMotion()) {
            this.ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }
        if (this.held()) {
            this.animate(canvas, this.ctx, false);
            return;
        }
        // Zoneless: requestAnimationFrame non innesca change detection, quindi il loop
        // di animazione non tiene mai l'app "instabile". Nessun wrapping NgZone necessario.
        this.animate(canvas, this.ctx);
    }

    private resizeCanvas(canvas: HTMLCanvasElement): void {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }

    private initParticles(canvas: HTMLCanvasElement): void {
        const cfg = this.config();
        this.particles = [];
        for (let i = 0; i < cfg.density; i++) {
            this.particles.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                vx: (Math.random() - 0.5) * cfg.maximumVelocity * 0.02,
                vy: (Math.random() - 0.5) * cfg.maximumVelocity * 0.02,
                radius: 1 + Math.random() * Math.max(0, cfg.particleRadius - 1),
            });
        }
    }

    /** Disegna un fotogramma; con `loop` prenota il successivo. */
    private animate(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, loop = true): void {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const { r, g, b } = this.rgb;
        const opacity = this.config().opacity;

        for (const p of this.particles) {
            p.x += p.vx;
            p.y += p.vy;

            if (p.x < -p.radius) p.x = canvas.width + p.radius;
            if (p.x > canvas.width + p.radius) p.x = -p.radius;
            if (p.y < -p.radius) p.y = canvas.height + p.radius;
            if (p.y > canvas.height + p.radius) p.y = -p.radius;

            const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius);
            gradient.addColorStop(0, `rgba(${r},${g},${b},${opacity})`);
            gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fillStyle = gradient;
            ctx.fill();
        }

        if (loop) this.animationId = requestAnimationFrame(() => this.animate(canvas, ctx));
    }

    /** Estrae r/g/b da una stringa hex ('#abc' o '#aabbcc'); corte/malformate: pad con '0', mai NaN. */
    private static parseHexColor(input: string): { r: number; g: number; b: number } {
        const hex = (input ?? '').replace('#', '').trim();
        const expanded = hex.length === 3
            ? hex.split('').map(c => c + c).join('')
            : hex.padEnd(6, '0').slice(0, 6);
        const r = parseInt(expanded.substring(0, 2), 16) || 0;
        const g = parseInt(expanded.substring(2, 4), 16) || 0;
        const b = parseInt(expanded.substring(4, 6), 16) || 0;
        return { r, g, b };
    }
}

interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
}
