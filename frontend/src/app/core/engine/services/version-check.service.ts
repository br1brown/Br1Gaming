import { Injectable, inject, DOCUMENT, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate, type VersionReadyEvent } from '@angular/service-worker';
import { filter, interval } from 'rxjs';
import { ContestoSito } from '../../../site';
import { NotificationService } from './notification.service';
import { TranslateService } from './translate.service';
import { injectIsBrowser } from '../utils/platform';

/** Intervallo di controllo di default: 10 minuti — override con `aggiornamento.intervalloMs` in `site.ts`. */
const DEFAULT_CHECK_INTERVAL_MS = 10 * 60 * 1000;

/** Monitora gli aggiornamenti dell'app: SwUpdate (PWA/Service Worker attivo) + polling del meta `app-version` in index.html (fallback o `isWebApp:false`). Propone il reload se rileva una nuova versione. */
@Injectable({ providedIn: 'root' })
export class VersionCheckService {
    private readonly document = inject(DOCUMENT);
    private readonly translate = inject(TranslateService);
    private readonly notify = inject(NotificationService);
    private readonly swUpdate = inject(SwUpdate);
    private readonly destroyRef = inject(DestroyRef);
    private readonly isBrowser = injectIsBrowser();

    private currentVersion: string | null = null;
    private updateShown = false;
    /** Versione che l'utente ha rimandato: non la si ripropone, una successiva sì. */
    private postponed: string | null = null;

    /**
     * Inizializza il monitoraggio.
     * Deve essere chiamato nel costruttore di app.component o tramite un initializer.
     */
    init(): void {
        // SSR: un timer periodico creerebbe una macrotask che impedirebbe ad Angular Universal di
        // terminare il rendering (timeout server); il controllo versione ha senso solo nel client.
        if (!this.isBrowser) return;

        // Il polling parte sempre, anche quando la PWA aspetta il consenso TechnicalOptional: senza consenso
        // il Service Worker non è registrato e il polling è l'unica strada per sapere di una nuova versione.

        // Recupera la versione attuale iniettata nel meta tag dell'index.html
        this.currentVersion = this.document
            .querySelector('meta[name="app-version"]')
            ?.getAttribute('content') ?? null;

        if (!this.currentVersion) return;

        // Zoneless: l'observable non innesca change detection da solo (check() aggiorna i signal,
        // che la innescano da soli). takeUntilDestroyed pulisce le due sottoscrizioni.
        interval(ContestoSito.config.aggiornamento.intervalloMs ?? DEFAULT_CHECK_INTERVAL_MS)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => void this.check());

        // PWA: aggancia SwUpdate. Quando il SW finisce di scaricare una nuova
        // versione, emette VERSION_READY.
        if (this.swUpdate.isEnabled) {
            this.swUpdate.versionUpdates
                .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'), takeUntilDestroyed(this.destroyRef))
                .subscribe(e => void this.showUpdateDialog('sw', `sw:${e.latestVersion.hash}`));
            // Stato irrecuperabile (la versione in cache non ha più i suoi file sul server, di norma perché ne è uscita
            // una nuova): solo un reload la sistema. Stesso dialogo, `poll` = ricarica senza attivare niente.
            this.swUpdate.unrecoverable
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe(() => void this.showUpdateDialog('poll', 'sw:unrecoverable'));
        }
    }

    /** Polling: confronta la versione servita (chiesta al server, scavalcando il SW) con quella in memoria. Unica strada senza SW (sempre con `isWebApp:false`); con un SW attivo affianca SwUpdate. */
    private async check(): Promise<void> {
        if (this.updateShown) return;

        try {
            // La shell statica è la sorgente di versione sempre presente (a differenza del manifest, 404
            // con isWebApp:false): nel build SSR è `index.csr.html`, servito come file statico; `/index.html`
            // resta il ripiego per lo sviluppo. 'cache: no-store' forza il browser a chiedere al server
            // l'ultima versione invece di leggere dalla cache locale; `ngsw-bypass` fa lo stesso col Service Worker,
            // che altrimenti risponderebbe con la shell in cache (la stessa versione già in memoria).
            const init: RequestInit = { cache: 'no-store', headers: { 'ngsw-bypass': 'true' } };
            let response = await fetch('/index.csr.html', init);
            if (response.status === 404) response = await fetch('/index.html', init);
            if (!response.ok) return;

            const html = await response.text();
            const latestVersion = /<meta\s+name="app-version"\s+content="([^"]*)"/i.exec(html)?.[1];

            // Versione servita diversa da quella in memoria, e non già rimandata dall'utente.
            if (latestVersion && latestVersion !== this.currentVersion && latestVersion !== this.postponed) {
                void this.showUpdateDialog('poll', latestVersion);
            }
        } catch {
            // Silenzioso in caso di errori di rete (es. utente offline)
        }
    }

    /** Notifica l'aggiornamento: dialog di default, o `aggiornamento.quandoDisponibile` di `site.ts` se dichiarato. `source: 'sw'` fa attivare da `apply()` la nuova versione prima del reload (altrimenti il SW servirebbe ancora la cache), incapsulato: chi riceve `apply` non deve saperlo. */
    private async showUpdateDialog(source: 'sw' | 'poll', version: string): Promise<void> {
        if (this.updateShown || version === this.postponed) return;
        this.updateShown = true;

        const apply = (): void => {
            void (async () => {
                try {
                    if (source === 'sw') await this.swUpdate.activateUpdate();
                    // Versione vista dal polling con un SW attivo: senza scaricarla e attivarla, il reload servirebbe la cache.
                    else if (this.swUpdate.isEnabled && await this.swUpdate.checkForUpdate()) await this.swUpdate.activateUpdate();
                } catch { /* fallback al reload */ }
                // Hard-reload per portare la nuova versione attiva
                window.location.reload();
            })();
        };

        const override = ContestoSito.config.aggiornamento.quandoDisponibile;
        if (override) {
            // Cattura sia un throw sincrono sia un reject async (override può essere una funzione
            // async): senza il .catch sotto, un reject async passerebbe come unhandled rejection e
            // updateShown resterebbe bloccato a true per sempre.
            try {
                const result: unknown = override(apply);
                if (result instanceof Promise) {
                    result.catch((err: unknown) => {
                        console.error('[VersionCheckService] aggiornamento.quandoDisponibile (async) ha lanciato, ricado sul dialog di default:', err);
                        void this.showDefaultUpdateDialog(apply, version);
                    });
                }
                return;
            } catch (err) {
                console.error('[VersionCheckService] aggiornamento.quandoDisponibile ha lanciato, ricado sul dialog di default:', err);
            }
        }

        await this.showDefaultUpdateDialog(apply, version);
    }

    /** Dialog bloccante di default (Rifiuta/Accetta, `allowOutsideClick: false`): estratto a parte
     *  perché va invocato sia dal percorso sincrono di `showUpdateDialog` sia dal `.catch` asincrono
     *  di un `quandoDisponibile` che ha già superato il `try/catch` sincrono (vedi sopra). */
    private async showDefaultUpdateDialog(apply: () => void, version: string): Promise<void> {
        const confirmed = await this.notify.confirm(
            this.translate.translate('nuovaVersioneTitoloStato'),
            this.translate.translate('nuovaVersioneDescrizioneStato'),
            {
                icon: 'info',
                confirmText: this.translate.translate('aggiornaAppAzione'),
                allowOutsideClick: false, // Forza l'interazione per garantire che l'app si aggiorni
            }
        );

        if (confirmed) {
            apply();
        } else {
            // L'utente ha rimandato: questa versione non si ripropone (né dal polling a ogni intervallo,
            // né da SwUpdate); una successiva sì, da qualunque delle due strade arrivi.
            this.postponed = version;
            this.updateShown = false;
        }
    }
}