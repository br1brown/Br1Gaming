import { Injectable, inject } from '@angular/core';
import { NotificationService, type ModalRef } from './notification.service';
import { TranslateService } from './translate.service';
import { ImageLightboxOverlayComponent, type LightboxItem, type LightboxSource } from '../components/image-lightbox/image-lightbox-overlay.component';

/** Lightbox immagine: una modale di `NotificationService` con contenuto "nudo", una alla volta.
 *  Condiviso da chi lo attiva (`AssetDirective`, `LightboxDirective`). */
@Injectable({ providedIn: 'root' })
export class ImageLightboxService {
    private readonly notify = inject(NotificationService);
    private readonly translate = inject(TranslateService);
    private current: ModalRef<ImageLightboxOverlayComponent> | null = null;

    /** `series`: le immagini dello stesso gruppo e la posizione di questa, per le frecce avanti e indietro.
     *  La promessa si chiude col lightbox e dà la posizione a cui si è arrivati nella serie (quella di partenza, senza serie):
     *  chi mostra la stessa serie in pagina (una presentazione) la riprende da lì. */
    open(source: LightboxSource, alt: string, returnFocusTo: HTMLElement, series?: { items: readonly LightboxItem[]; index: number }): Promise<number> {
        this.close();
        let position = series?.index ?? 0;
        const ref = this.notify.modal(ImageLightboxOverlayComponent, {
            returnFocusTo,
            inputs: { source, alt, ...(series && series.items.length > 1 ? { items: series.items, startIndex: series.index } : {}) },
            bare: true,
            dialogClass: 'modal-dialog-centered modal-dialog-fit',
            ariaLabel: alt || this.translate.translate('immagineIngranditaNav'),
        });
        ref.instance?.closeRequested.subscribe(() => void ref.close());
        ref.instance?.positionChange.subscribe(i => { position = i; });
        this.current = ref;
        return ref.afterClosed.then(() => {
            if (this.current === ref) this.current = null;
            return position;
        });
    }

    close(): void {
        void this.current?.close();
    }
}
