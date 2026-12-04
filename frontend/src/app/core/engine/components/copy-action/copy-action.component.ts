import { Component, input, inject } from '@angular/core';
import { BaseActionComponent } from '../base/base-action.component';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { ShareService } from '../../services/share.service';

@Component({
    selector: 'app-copy-action',
    imports: [BusyIconComponent],
    templateUrl: '../base/base-action.component.html',
})
export class CopyActionComponent extends BaseActionComponent {
    private readonly share = inject(ShareService);

    protected readonly defaultLabelKey = 'copiaAzione';
    /** Glifo del bottone (template comune `base-action.component.html`). */
    protected readonly glyph = 'fa-solid fa-copy';

    /** Funzione che restituisce il testo da copiare (sync o async). */
    readonly action = input.required<() => string | Promise<string>>();

    protected onClick(): void {
        void this.run(async () => {
            const text = await this.action()();
            const ok = await this.share.copyText(text);
            // La notifica è del bottone, non del servizio: il servizio copia e basta.
            this.notify.toast(
                this.translate.translate(ok ? 'clipboardCopied' : 'clipboardError'),
                ok ? 'success' : 'error',
            );
        });
    }
}
