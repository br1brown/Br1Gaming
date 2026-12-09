import { afterRenderEffect, booleanAttribute, Directive, ElementRef, inject, input, Renderer2 } from '@angular/core';
import { TranslateService } from '../services/translate.service';

/** Avviso nascosto «(apre in una nuova scheda)» in coda al link host, finché `enabled()` è vero. In un injection context.
 *  Aggiunto dopo il render, fuori dall'idratazione: il nodo in più non è del template e Angular non lo tocca. */
export function injectNewTabHint(enabled: () => boolean): void {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const renderer = inject(Renderer2);
    const translate = inject(TranslateService);
    let hint: HTMLElement | null = null;

    afterRenderEffect({
        write: () => {
            if (!enabled()) {
                if (hint) renderer.removeChild(host, hint);
                hint = null;
                return;
            }
            if (!hint) {
                hint = renderer.createElement('span') as HTMLElement;
                renderer.addClass(hint, 'visually-hidden');
                renderer.appendChild(host, hint);
            }
            renderer.setProperty(hint, 'textContent', ` (${translate.translate('apreNuovaSchedaNav')})`);
        },
    });
}

/** Un link verso fuori che apre una nuova scheda: `target="_blank"`, `rel="noopener noreferrer"` e l'avviso nascosto
 *  per chi usa uno screen reader. `<a href="…" appNuovaScheda>`; `[appNuovaScheda]="cond"` per deciderlo link per link. */
@Directive({
    selector: 'a[appNuovaScheda]',
    host: {
        '[attr.target]': 'appNuovaScheda() ? "_blank" : null',
        '[attr.rel]': 'appNuovaScheda() ? "noopener noreferrer" : null',
    },
})
export class NuovaSchedaDirective {
    readonly appNuovaScheda = input(true, { transform: booleanAttribute });

    constructor() {
        injectNewTabHint(() => this.appNuovaScheda());
    }
}
