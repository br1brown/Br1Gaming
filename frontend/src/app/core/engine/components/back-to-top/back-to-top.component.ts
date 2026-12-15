import { afterNextRender, Component, DestroyRef, inject, signal } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ContestoSito } from '../../../../site';
import { BACK_TO_TOP_SOGLIA_PX } from '../../design-system-presets';
import { injectIsBrowser } from '../../utils/platform';
import { prefersReducedMotion } from '../../utils/breakpoints';

/** Bottone "torna su": visibile oltre la soglia di scroll decisa dal design system attivo
 *  (`DesignSystemPreset.fab.tornaSuSoglia`, default `'standard'` = 300px). Aspetto da utility globali
 *  (`.btn-floating` + `.surface-elevated`), si adatta light/dark senza variabili componente. */
@Component({
    selector: 'app-back-to-top',
    imports: [TranslatePipe],
    templateUrl: './back-to-top.component.html',
    styleUrl: './back-to-top.component.scss',
})
export class BackToTopComponent {
    private readonly isBrowser = injectIsBrowser();

    readonly isVisible = signal(false);
    private rafId: number | null = null;
    private readonly soglia = BACK_TO_TOP_SOGLIA_PX[ContestoSito.config.aspetto.fab.tornaSuSoglia];

    constructor() {
        const destroyRef = inject(DestroyRef);
        // Listener passivo fuori dai template: uno scroll non fa girare la change detection, solo il set() del frame.
        afterNextRender(() => {
            const onScroll = (): void => this.onScroll();
            window.addEventListener('scroll', onScroll, { passive: true });
            destroyRef.onDestroy(() => window.removeEventListener('scroll', onScroll));
        });
        // Annulla il frame in volo allo smontaggio: evita un set() su componente distrutto.
        destroyRef.onDestroy(() => {
            if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        });
    }

    private onScroll(): void {
        if (this.rafId !== null) return;
        this.rafId = requestAnimationFrame(() => {
            this.isVisible.set(window.scrollY > this.soglia);
            this.rafId = null;
        });
    }

    scrollToTop(button?: HTMLElement): void {
        if (!this.isBrowser) return;
        // In cima il bottone esce dal DOM: il focus che aveva passa all'inizio del contenuto, non al <body>.
        if (button && document.activeElement === button) document.getElementById('main-content')?.focus({ preventScroll: true });
        // prefers-reduced-motion: lo scroll resta immediato invece che animato.
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
}
