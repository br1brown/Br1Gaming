import { inject, Injectable, OnDestroy } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { type AssetWidth } from '../asset-config';
import { injectIsBrowser } from '../utils/platform';

/** Endpoint CDN CGI esposti dal server. Aggiungere qui nuovi path, poi il metodo statico sotto. */
export const CdnCgi = {
    asset: '/cdn-cgi/asset',
    preview: '/cdn-cgi/preview',
} as const;

/**
 * ASSET SERVICE
 * Gestisce la generazione e la pulizia degli URL per le risorse multimediali.
 * Supporta sia URL virtuali del backend che URL temporanei generati da file (Blob).
 */
@Injectable({ providedIn: 'root' })
export class AssetService implements OnDestroy {
    private readonly sanitizer = inject(DomSanitizer);
    private readonly isBrowser = injectIsBrowser();

    public static _UrlvirtualPathAsset = (id: string): string => {
        return `${CdnCgi.asset}?id=${id}`;
    };

    // Blob URL creati e non ancora revocati: occupano memoria finché chi li ha creati non li rilascia con `revoke`.
    private readonly blobUrls = new Set<string>();

    /** Costruisce l'URL per una risorsa remota gestita dal server, con eventuale ridimensionamento on-the-fly. */
    getUrl(id: string, width?: AssetWidth): string {

        let url = AssetService._UrlvirtualPathAsset(id);

        // Aggiunge la larghezza per il ridimensionamento dinamico lato server (Image Resizing)
        if (width) url += `&w=${width}`;

        return url;
    }

    /** Crea un URL temporaneo per un Blob/File: anteprime di immagini caricate dall'utente o file scaricati via API.
     *  L'URL è di chi lo crea: lo rilascia con `revoke` quando lo sostituisce e quando viene distrutto. */
    getUrlFromBlob(blob: Blob): { rawUrl: string, angularUrl: SafeUrl } {
        // I Blob URL esistono solo nel browser, non in SSR
        if (!this.isBrowser) {
            return { rawUrl: '', angularUrl: this.sanitizer.bypassSecurityTrustUrl('') };
        }

        // Il try-catch gestisce il caso in cui createObjectURL fallisca (es. memoria esaurita):
        // restituisce URL vuoti invece di propagare un'eccezione bloccante.
        try {
            const rawUrl = URL.createObjectURL(blob);
            this.blobUrls.add(rawUrl);
            return {
                rawUrl,
                angularUrl: this.sanitizer.bypassSecurityTrustUrl(rawUrl)
            };
        } catch {
            return { rawUrl: '', angularUrl: this.sanitizer.bypassSecurityTrustUrl('') };
        }
    }

    /** Rilascia un Blob URL creato da `getUrlFromBlob` (il `rawUrl`); un URL vuoto o già rilasciato non fa niente. */
    revoke(rawUrl: string): void {
        if (!this.blobUrls.delete(rawUrl)) return;
        URL.revokeObjectURL(rawUrl);
    }

    /** Rilascia tutti i Blob URL ancora aperti, anche quelli di altri: le immagini che li usano non si ricaricano più. */
    revokeAll(): void {
        this.blobUrls.forEach(url => {
            URL.revokeObjectURL(url); // Rilascia la risorsa nel browser
        });
        this.blobUrls.clear();
    }

    /** Revoca i Blob URL residui quando il servizio viene rimosso. */
    ngOnDestroy(): void {
        this.revokeAll();
    }
}