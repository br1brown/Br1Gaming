import { Component, input, inject } from '@angular/core';
import { BaseActionComponent } from '../base/base-action.component';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { ShareService } from '../../services/share.service';

@Component({
    selector: 'app-download-action',
    imports: [BusyIconComponent],
    templateUrl: '../base/base-action.component.html',
})
export class DownloadActionComponent extends BaseActionComponent {
    private readonly share = inject(ShareService);

    protected readonly defaultLabelKey = 'scaricaAzione';
    /** Glifo del bottone (template comune `base-action.component.html`). */
    protected readonly glyph = 'fa-solid fa-download';

    /** Funzione che restituisce il Blob da scaricare (sync o async). */
    readonly action = input.required<() => Blob | Promise<Blob>>();

    /** Nome del file scaricato. */
    readonly filename = input.required<string>();

    protected onClick(): void {
        void this.run(async () => {
            const blob = await this.action()();
            this.share.downloadBlob(blob, this.filename());
        });
    }
}
