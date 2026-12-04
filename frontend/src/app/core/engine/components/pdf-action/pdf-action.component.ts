import { Component, computed, inject, input } from '@angular/core';
import { BaseActionComponent } from '../base/base-action.component';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { ShareService } from '../../services/share.service';
import { isSafeLinkUrl } from '../../utils/url-safety';

export interface PdfActionConfig {
    url: string;
    openInTab: boolean;
}

/** PDF ibrida: `openInTab=true` apre in scheda; `false` forza il download come Blob via ShareService
 *  (`<a download>` non basta, i browser lo ignorano cross-origin). */
@Component({
    selector: 'app-pdf-action',
    imports: [BusyIconComponent],
    templateUrl: '../base/base-action.component.html',
})
export class PdfActionComponent extends BaseActionComponent {
    private readonly share = inject(ShareService);

    readonly config = input.required<PdfActionConfig>();

    protected readonly defaultLabelKey = 'apriPdfAzione';
    /** Glifo del bottone (template comune `base-action.component.html`). */
    protected readonly glyph = 'fa-solid fa-file-pdf';

    override readonly displayLabel = computed(() =>
        this.translate.translate(
            this.label() ?? (this.config().openInTab ? 'apriPdfAzione' : 'scaricaPdfAzione')
        )
    );

    protected onClick(): void {
        const { url, openInTab } = this.config();
        // L'indirizzo può arrivare da un contenuto: `javascript:`, `data:` e `//altro-host` non si aprono né si scaricano.
        if (!isSafeLinkUrl(url)) return;
        if (openInTab) {
            window.open(url, '_blank', 'noopener,noreferrer');
            return;
        }
        void this.run(async () => {
            try {
                const res = await fetch(url);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                this.share.downloadBlob(await res.blob(), this.fileName(url));
            } catch {
                // Cross-origin senza CORS (o rete KO): degrada aprendo il file,
                // così l'utente lo ottiene comunque. Nessun errore: è un fallback riuscito.
                window.open(url, '_blank', 'noopener,noreferrer');
            }
        });
    }

    private fileName(url: string): string {
        return url.split('/').pop()?.split(/[?#]/)[0] || 'document.pdf';
    }
}
