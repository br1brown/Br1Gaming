import { Component } from '@angular/core';
import { BaseActionComponent } from '../base/base-action.component';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { injectIsBrowser } from '../../utils/platform';

@Component({
    selector: 'app-print-action',
    imports: [BusyIconComponent],
    templateUrl: '../base/base-action.component.html',
    // d-print-none: un bottone "stampa" non ha senso nel proprio stesso risultato stampato.
    host: { class: 'd-print-none' },
})
export class PrintActionComponent extends BaseActionComponent {
    private readonly isBrowser = injectIsBrowser();

    protected readonly defaultLabelKey = 'stampaAzione';
    /** Glifo del bottone (template comune `base-action.component.html`). */
    protected readonly glyph = 'fa-solid fa-print';

    protected onClick(): void {
        if (this.isBrowser) window.print();
    }
}
