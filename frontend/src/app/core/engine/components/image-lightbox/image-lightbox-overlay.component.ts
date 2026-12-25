import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { SafeUrl } from '@angular/platform-browser';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { AssetService } from '../../services/asset.service';
import { ALLOWED_WIDTHS } from '../../asset-config';

/** Sorgente dell'immagine ingrandita: un `[appAsset]` risolto dal backend, oppure un `Blob`
 *  generato client-side (canvas del builder immagini, QR code...). */
export type LightboxSource = { assetId: string } | { blob: Blob };

/** Un'immagine di una serie del lightbox: la sorgente e il suo testo alternativo. */
export interface LightboxItem { source: LightboxSource; alt: string }

/** Contenuto del lightbox, montato da `ImageLightboxService` in una modale di `NotificationService`
 *  (dialog ARIA, focus trap, Escape e backdrop a carico suo). */
@Component({
    selector: 'app-image-lightbox-overlay',
    // Sul documento: il focus della modale sta sul dialogo, fuori da questo componente, e da lì i tasti non passerebbero di qui.
    host: { '(document:keydown.arrowLeft)': 'step(-1, $event)', '(document:keydown.arrowRight)': 'step(1, $event)' },
    imports: [TranslatePipe],
    templateUrl: './image-lightbox-overlay.component.html',
    styleUrl: './image-lightbox-overlay.component.scss',
})
export class ImageLightboxOverlayComponent {
    private readonly asset = inject(AssetService);

    /** L'immagine aperta; in una serie, quella da cui si parte. */
    readonly source = input.required<LightboxSource>();
    readonly alt = input<string>('');
    /** Le immagini della serie (`appLightboxGroup`), nell'ordine della pagina: con più di una compaiono le frecce e il contatore. */
    readonly items = input<readonly LightboxItem[]>([]);
    /** La posizione di `source` in `items`. */
    readonly startIndex = input(0);
    readonly closeRequested = output<void>();
    /** La nuova posizione nella serie, a ogni passo. */
    readonly positionChange = output<number>();

    /** Posizione nella serie; `null` finché chi guarda non si è mosso (vale `startIndex`). */
    private readonly moved = signal<number | null>(null);
    protected readonly index = computed(() => this.moved() ?? this.startIndex());
    protected readonly total = computed(() => this.items().length);
    protected readonly current = computed<LightboxItem>(() =>
        this.total() > 1 ? this.items()[this.index()] ?? this.items()[0] : { source: this.source(), alt: this.alt() });

    /** Avanti o indietro nella serie, in tondo. Senza serie non fa niente (e lascia le frecce al browser). */
    protected step(delta: number, event?: Event): void {
        const n = this.total();
        if (n < 2) return;
        event?.preventDefault();
        this.broken.set(false);
        const next = (this.index() + delta + n) % n;
        this.moved.set(next);
        this.positionChange.emit(next);
    }

    /** Blob URL di una sorgente `blob`: lo crea e lo rilascia l'effect del costruttore. */
    private readonly blobSrc = signal<SafeUrl | null>(null);

    /** Sempre alla risoluzione massima della whitelist per un asset: qui l'immagine è il
     *  contenuto, non una thumbnail. Un Blob è già alla sua risoluzione, nessun resize da chiedere. */
    protected readonly src = computed(() => {
        const s = this.current().source;
        return 'blob' in s
            ? this.blobSrc()
            : this.asset.getUrl(s.assetId, ALLOWED_WIDTHS[ALLOWED_WIDTHS.length - 1]);
    });
    /** Il file non si è caricato: al suo posto un messaggio (vedi template). */
    protected readonly broken = signal(false);

    constructor() {
        // Crea il Blob URL della sorgente e lo rilascia quando la sorgente cambia e quando il lightbox si chiude.
        effect(onCleanup => {
            const s = this.current().source;
            if (!('blob' in s)) {
                this.blobSrc.set(null);
                return;
            }
            const { rawUrl, angularUrl } = untracked(() => this.asset.getUrlFromBlob(s.blob));
            this.blobSrc.set(angularUrl);
            onCleanup(() => this.asset.revoke(rawUrl));
        });
        // In una serie, la foto successiva e la precedente si scaricano mentre si guarda questa: la freccia non aspetta la rete.
        effect(() => {
            const n = this.total();
            if (n < 2) return;
            for (const i of new Set([(this.index() + 1) % n, (this.index() - 1 + n) % n])) {
                const s = this.items()[i]?.source;
                if (s && 'assetId' in s) new Image().src = this.asset.getUrl(s.assetId, ALLOWED_WIDTHS[ALLOWED_WIDTHS.length - 1]);
            }
        });
    }
}
