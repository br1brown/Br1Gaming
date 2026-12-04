import { DestroyRef, Directive, effect, inject, input, output, signal } from '@angular/core';
import { SafeUrl } from '@angular/platform-browser';
import { QrCodeService, QrConfig } from '../services/qr-code.service';
import { AssetService } from '../services/asset.service';
import { injectIsBrowser } from '../utils/platform';

/** Trasforma un `<img>` nel render di un QR code, aggiornandone il `src` in automatico:
 *  `<img [appQrContent]="config" (blobChange)="..." (errorChange)="...">`. Su server o errore
 *  rimuove il `src` (ripiega sul testo `alt`); ignora i risultati di render asincroni resi
 *  obsoleti da nuovi input (`renderToken`). Il Blob URL del `src` è suo: lo rilascia quando lo
 *  sostituisce e alla distruzione. */
@Directive({
    selector: 'img[appQrContent]',
    host: { '[src]': 'src()' },
})
export class QrRenderDirective {
    private readonly qrCode = inject(QrCodeService);
    private readonly asset = inject(AssetService);
    private readonly isBrowser = injectIsBrowser();

    readonly appQrContent = input<QrConfig | null>(null);

    readonly blobChange = output<Blob | null>();
    readonly errorChange = output<string | null>();

    protected readonly src = signal<SafeUrl | null>(null);

    private renderToken = 0;
    /** Blob URL mostrato ora, da rilasciare quando cambia. */
    private blobUrl: string | null = null;

    constructor() {
        // Il render legge anche i colori del tema (QrCodeService.create): un cambio di tema ridisegna il QR.
        effect(() => {
            const cfg = this.appQrContent();
            if (!this.isBrowser || !cfg) {
                this.reset();
                return;
            }
            void this.render(cfg);
        });
        inject(DestroyRef).onDestroy(() => {
            this.renderToken++;   // un render ancora in corso non crea più un URL
            this.setBlobUrl(null);
        });
    }

    private async render(cfg: QrConfig): Promise<void> {
        const token = ++this.renderToken;
        const result = await this.qrCode.create(cfg);
        if (token !== this.renderToken) return;
        if (!result.success) {
            this.setBlobUrl(null);
            this.blobChange.emit(null);
            this.errorChange.emit(result.message);
            return;
        }
        this.errorChange.emit(null);
        this.blobChange.emit(result.blob);
        this.setBlobUrl(result.blob);
    }

    private reset(): void {
        this.setBlobUrl(null);
        this.blobChange.emit(null);
        this.errorChange.emit(null);
    }

    /** Mostra `blob` (o niente) e rilascia l'URL che c'era prima. */
    private setBlobUrl(blob: Blob | null): void {
        const previous = this.blobUrl;
        if (blob) {
            const { rawUrl, angularUrl } = this.asset.getUrlFromBlob(blob);
            this.blobUrl = rawUrl || null;
            this.src.set(angularUrl);
        } else {
            this.blobUrl = null;
            this.src.set(null);
        }
        if (previous) this.asset.revoke(previous);
    }
}
