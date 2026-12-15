import {
    Component,
    DOCUMENT,
    DestroyRef,
    ElementRef,
    afterRenderEffect,
    computed,
    effect,
    inject,
    input,
    viewChild,
} from '@angular/core';
import { SMOKE_SPENTO_QUERY, chiaveSmoke, chiaveVelo, type SmokeSettings } from '../../smoke';
import { AppearanceService } from '../../services/appearance.service';
import { CookieConsentService } from '../../services/cookie-consent.service';
import { injectMediaQuery, injectPrefersReducedMotion } from '../../utils/breakpoints';
import { injectIsBrowser } from '../../utils/platform';
import { observeHeight } from '../../utils/element-height';
import { DISSOLVENZA_S, SmokeEngine, parseColoreCss, type ColoreRgba } from './smoke-engine';

/** Come si comporta lo smoke adesso: niente (pausa, riduzione del movimento, preferenze di contrasto), un fotogramma
 *  immobile (banner dei cookie aperto, `movimento: 'fermo'`), o in movimento. */
type Mode = 'off' | 'still' | 'live';

/** L'effetto smoke dietro il contenuto, dall'atmosfera del design system (`config`, quella del ruolo della pagina se la
 *  cambia). Il disegno è di `SmokeEngine`; qui si collegano i segnali: il colore nel tono corrente, la pausa
 *  (`AppearanceService.setSmokePaused`, WCAG 2.2.2) e `prefers-reduced-motion` (canvas vuoto, alla ripresa si continua da
 *  dove si era), il banner dei cookie aperto (un fotogramma fermo: copre il pulsante di pausa), il cambio d'atmosfera fra
 *  una pagina e l'altra (dissolvenza), le preferenze che lo tolgono (`SMOKE_SPENTO_QUERY`). Finché si vede, scrive la chiave
 *  del velo (`chiaveVelo`) in `data-smoke` su `<html>`: `.velo-sfondo` prende la copertura calcolata per questo smoke (e,
 *  finché l'atmosfera di prima non è svanita, `data-smoke-prima`). */
@Component({
    selector: 'app-smoke-effect',
    template: '<canvas #canvas></canvas>',
    styleUrl: './smoke-effect.component.scss',
    host: {
        // Decorazione di sfondo: fuori dall'albero di accessibilità (niente regione "orfana" fuori dai landmark).
        'aria-hidden': 'true',
        // Il colore dell'atmosfera come proprietà CSS dell'host: il tema lo risolve nel tono corrente, il componente lo legge.
        '[style.color]': 'colorCss()',
    },
})
export class SmokeEffectComponent {
    readonly config = input.required<SmokeSettings>();

    private readonly host: HTMLElement = inject(ElementRef<HTMLElement>).nativeElement;
    private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
    private readonly appearance = inject(AppearanceService);
    private readonly reducedMotion = injectPrefersReducedMotion();
    private readonly smokeOffByPreference = injectMediaQuery(SMOKE_SPENTO_QUERY);
    private readonly cookie = inject(CookieConsentService);
    /** Banner dei cookie aperto: il pulsante di pausa (`app-motion-pause`) è nascosto, quindi niente movimento (WCAG 2.2.2). */
    private readonly held = computed(() => this.cookie.isNeeded() && !this.cookie.responded());

    /** Il colore dell'atmosfera nel tono corrente, già reso visibile sul fondo della pagina dal motore colore in build
     *  (`--tone-smoke-<chiave>`, `coloreSmoke` in `color-system.ts`): il browser lo legge e basta. Il ripiego (il colore
     *  com'è) vale solo se il tema compilato non ha la variabile, cioè un build fuori passo col design system. */
    protected readonly colorCss = computed(() => {
        const colore = this.config().colore;
        const fallback = colore.startsWith('#') ? colore : `var(--bs-${chiaveSmoke(colore === 'brand' ? 'primary' : colore)})`;
        return `var(--tone-smoke-${chiaveSmoke(colore)}, ${fallback})`;
    });

    private readonly mode = computed<Mode>(() => {
        if (this.appearance.smokePaused() || this.reducedMotion() || this.smokeOffByPreference()) return 'off';
        if (this.held() || !this.config().animato) return 'still';
        return 'live';
    });

    private engine: SmokeEngine | null = null;
    private lastConfig: SmokeSettings | null = null;
    private lastColor = '';
    private frame = 0;
    private lastTime = 0;
    /** Toglie `data-smoke-prima` (il velo dell'atmosfera di prima), se c'è. */
    private clearPrevious: () => void = () => undefined;
    private previousPending = false;

    constructor() {
        const destroyRef = inject(DestroyRef);
        // Un fotogramma c'è solo nel browser: nel server (che non ha cancelAnimationFrame) `frame` resta 0 e non c'è niente da fermare.
        destroyRef.onDestroy(() => { if (this.frame !== 0) cancelAnimationFrame(this.frame); });

        // Il velo segue lo smoke che si vede: la sua chiave su `<html>` finché c'è, tolta quando si spegne o se ne va.
        // Anche in SSR, così la prima pagina ha già la copertura giusta. Cambiando atmosfera le particelle vecchie svaniscono:
        // finché non sono andate resta anche la chiave di prima (`data-smoke-prima`), e il velo copre quanto la più alta delle
        // due. La toglie il loop quando il motore è assestato (non un timer: in una scheda in sottofondo il tempo passa e le
        // particelle no), o subito se lo smoke non si muove.
        const root = inject(DOCUMENT).documentElement;
        const isBrowser = injectIsBrowser();
        let currentKey: string | null = null;
        let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
        this.clearPrevious = (): void => {
            clearTimeout(fallbackTimer);
            this.previousPending = false;
            root.removeAttribute('data-smoke-prima');
        };
        effect(() => {
            const key = this.mode() === 'off' ? null : chiaveVelo(this.config());
            if (key === currentKey) return;
            this.clearPrevious();
            if (isBrowser && key && currentKey) {
                root.setAttribute('data-smoke-prima', currentKey);
                this.previousPending = true;
                // Senza motore (nessun contesto 2D) nessuno la toglierebbe: lì basta la durata della dissolvenza.
                if (!this.engine) fallbackTimer = setTimeout(this.clearPrevious, DISSOLVENZA_S * 1000);
            }
            if (key) root.setAttribute('data-smoke', key);
            else root.removeAttribute('data-smoke');
            currentKey = key;
        });
        destroyRef.onDestroy(() => {
            this.clearPrevious();
            root.removeAttribute('data-smoke');
        });

        // Gira solo nel browser, dopo il disegno: lo stile dell'host è già applicato, il colore si legge risolto. Riparte a
        // ogni cambio d'atmosfera, di tono o di modo.
        afterRenderEffect(() => {
            const config = this.config();
            this.appearance.themeTone();
            this.colorCss();
            const mode = this.mode();
            const engine = this.engine ?? this.start(destroyRef);
            if (!engine) return;
            const color = this.readColor();
            const colorKey = `${color.r},${color.g},${color.b},${color.a}`;
            if (config !== this.lastConfig || colorKey !== this.lastColor) {
                // La prima atmosfera compare piano, come le altre; da ferma si vede subito com'è.
                engine.configura(config, color, mode === 'live');
                this.lastConfig = config;
                this.lastColor = colorKey;
            }
            this.apply(mode);
            // Fermo o spento non c'è dissolvenza da aspettare: il fotogramma è già quello nuovo.
            if (mode !== 'live' && this.previousPending) this.clearPrevious();
        });
    }

    /** Crea il motore sul canvas e segue la misura dell'host. `null` se il browser non dà un contesto 2D. */
    private start(destroyRef: DestroyRef): SmokeEngine | null {
        const canvas = this.canvasRef().nativeElement;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        const engine = new SmokeEngine(canvas, ctx);
        this.engine = engine;
        // L'host è alto quanto la vista più grande (`100lvh`): la barra dell'indirizzo che va e viene su un telefono non lo
        // cambia, e il canvas non si rialloca mentre si scorre. Si osserva l'host, non la finestra: quando una preferenza
        // lo nasconde e poi lo rimostra la finestra non cambia, l'host sì. La finestra resta per il devicePixelRatio
        // (lo zoom). Un ridimensionamento vero svuota il canvas: fermo si ridisegna.
        const onResize = (): void => {
            if (this.measure() && this.frame === 0) this.apply(this.mode());
        };
        const stopObserving = observeHeight(this.host, onResize);
        window.addEventListener('resize', onResize, { passive: true });
        destroyRef.onDestroy(() => {
            stopObserving();
            window.removeEventListener('resize', onResize);
        });
        return engine;
    }

    private measure(): boolean {
        const rect = this.host.getBoundingClientRect();
        return this.engine?.ridimensiona(Math.round(rect.width), Math.round(rect.height), window.devicePixelRatio || 1) ?? false;
    }

    /** Il colore dell'host come lo calcola il browser (la variabile del tema nel tono di `<html>`). */
    private readColor(): ColoreRgba {
        return parseColoreCss(getComputedStyle(this.host).color) ?? { r: 128, g: 128, b: 128, a: 1 };
    }

    /** Allinea il loop al modo: svuota, un fotogramma fermo, o (ri)parte una volta sola. */
    private apply(mode: Mode): void {
        const engine = this.engine;
        if (!engine) return;
        if (mode !== 'live') {
            cancelAnimationFrame(this.frame);
            this.frame = 0;
            if (mode === 'off') engine.svuota();
            else engine.disegna(true);
            return;
        }
        if (this.frame !== 0) return;
        // Zoneless: requestAnimationFrame non innesca change detection, e il loop non tiene l'app "instabile".
        const loop = (time: number): void => {
            engine.passo((time - this.lastTime) / 1000);
            this.lastTime = time;
            engine.disegna();
            if (this.previousPending && engine.assestato()) this.clearPrevious();
            this.frame = requestAnimationFrame(loop);
        };
        this.frame = requestAnimationFrame(time => {
            this.lastTime = time;
            loop(time);
        });
    }
}
