import { Component, DOCUMENT, REQUEST, computed, inject, input } from '@angular/core';
import { BaseActionComponent } from '../base/base-action.component';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { ShareService } from '../../services/share.service';
import { isSafeLinkUrl } from '../../utils/url-safety';
import { tryParseUrl } from '../../utils/url-parse';
import { injectIsBrowser } from '../../utils/platform';
import { SSR_FRONTEND_ORIGIN } from '../../services/page-meta.service';

export interface PdfActionConfig {
    url: string;
    openInTab: boolean;
}

/** PDF ibrida: `openInTab=true` apre in scheda; `false` scarica il file come Blob via ShareService se è dello stesso sito.
 *  Un PDF di un altro sito si apre in scheda anche con `false`: `<a download>` lì è ignorato, e una scheda aperta dopo il fetch
 *  (CORS mancante) arriverebbe fuori dal gesto dell'utente e il browser la bloccherebbe come popup. */
@Component({
    selector: 'app-pdf-action',
    imports: [BusyIconComponent],
    templateUrl: '../base/base-action.component.html',
})
export class PdfActionComponent extends BaseActionComponent {
    private readonly share = inject(ShareService);
    private readonly document = inject(DOCUMENT);
    private readonly isBrowser = injectIsBrowser();
    private readonly ssrOrigin = inject(SSR_FRONTEND_ORIGIN, { optional: true });
    private readonly request = inject(REQUEST, { optional: true });

    readonly config = input.required<PdfActionConfig>();

    protected readonly defaultLabelKey = 'apriPdfAzione';
    /** Glifo del bottone (template comune `base-action.component.html`). */
    protected readonly glyph = 'fa-solid fa-file-pdf';

    /** Il file si apre in scheda: per scelta (`openInTab`) o perché è di un altro sito, dove scaricarlo non si può. */
    private readonly opensInTab = computed(() => {
        const { url, openInTab } = this.config();
        if (openInTab) return true;
        // Un indirizzo relativo è sempre di questo sito; uno assoluto si confronta con l'origine della pagina (sul server quella configurata o della richiesta).
        const absolute = tryParseUrl(url);
        if (!absolute) return false;
        const siteOrigin = this.isBrowser
            ? this.document.location?.origin
            : tryParseUrl(this.ssrOrigin)?.origin ?? tryParseUrl(this.request?.url)?.origin;
        return absolute.origin !== siteOrigin;
    });

    override readonly displayLabel = computed(() =>
        this.translate.translate(
            this.label() ?? (this.opensInTab() ? 'apriPdfAzione' : 'scaricaPdfAzione')
        )
    );

    protected onClick(): void {
        const { url } = this.config();
        // L'indirizzo può arrivare da un contenuto: `javascript:`, `data:` e `//altro-host` non si aprono né si scaricano.
        if (!isSafeLinkUrl(url)) return;
        // Si decide prima di ogni attesa: `window.open` funziona solo dentro il clic.
        if (this.opensInTab()) {
            window.open(url, '_blank', 'noopener,noreferrer');
            return;
        }
        // Un errore (rete, risposta non 2xx) mostra quello di serie di `run`.
        void this.run(async () => {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            this.share.downloadBlob(await res.blob(), this.fileName(url));
        });
    }

    /** Il nome del file salvato: l'ultimo segmento del percorso, decodificato (`Rapporto%20annuale.pdf` → con lo spazio),
     *  con `.pdf` se non ha estensione (`/api/documenti/scarica?id=5` → `scarica.pdf`). */
    private fileName(url: string): string {
        const segment = url.split(/[?#]/)[0].split('/').pop() ?? '';
        let name = segment;
        try { name = decodeURIComponent(segment); } catch { /* una % storta: il segmento com'è */ }
        name = name.replace(/[\\/]/g, '-').trim();
        if (!name) return 'document.pdf';
        return /\.[a-z0-9]{1,5}$/i.test(name) ? name : `${name}.pdf`;
    }
}
