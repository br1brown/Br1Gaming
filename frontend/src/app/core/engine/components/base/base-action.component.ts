import { Directive, computed, inject, input, isSignal, signal, type Signal } from '@angular/core';
import { TranslateService } from '../../services/translate.service';
import { NotificationService } from '../../services/notification.service';
import { FullWidthHostDirective } from './full-width-host.directive';

/** Base dei componenti azione (copy, share, speech, download, pdf, print, like, favorite): centralizza input,
 *  traduzione label, loading ed esecuzione protetta del lavoro asincrono (errori + notifica). Il
 *  concreto dichiara solo `defaultLabelKey` e `run()`; il consumer non inietta mai il servizio. I bottoni
 *  (copy, download, pdf, share, print, speech) condividono `base-action.component.html` e dichiarano il proprio `glyph`,
 *  una stringa o un signal (un glifo che cambia con lo stato, come quello della lettura). */
@Directive({
    hostDirectives: [{ directive: FullWidthHostDirective, inputs: ['fullWidth'] }],
})
export abstract class BaseActionComponent {
    protected readonly translate = inject(TranslateService);
    protected readonly notify = inject(NotificationService);

    /** Chiave i18n (o stringa letterale) per label e aria-label. */
    readonly label = input<string>();
    /** Mostra la label testuale accanto all'icona. */
    readonly showLabel = input(false);
    /** Occupa tutta la larghezza del contenitore (nessun padre deve bucare il CSS). */
    readonly fullWidth = input(false);

    /** Stato di caricamento per le azioni asincrone. */
    readonly loading = signal(false);

    /** Il bottone è "premuto" (un lavoro che dura, come la lettura ad alta voce): classe `active` e pulsazione. Di serie no. */
    protected readonly pressed: Signal<boolean> = signal(false);

    /** Chiave i18n di default, fornita da ogni componente concreto. */
    protected abstract readonly defaultLabelKey: string;

    /** Label tradotta da mostrare/annunciare. Sovrascrivibile per stati dinamici. */
    readonly displayLabel = computed(() =>
        this.translate.translate(this.label() ?? this.defaultLabelKey)
    );

    /** Il glifo del bottone, dal `glyph` del concreto. Letto per nome e non dichiarato qui: i concreti, anche quelli di progetto,
     *  lo scrivono senza `override`, e con `noImplicitOverride` una dichiarazione nella base li farebbe smettere di compilare. */
    protected currentGlyph(): string {
        const glyph = (this as unknown as { glyph?: string | Signal<string> }).glyph;
        return isSignal(glyph) ? glyph() : glyph ?? '';
    }

    /**
     * Esegue il lavoro del componente in modo protetto: gestisce loading, previene la doppia
     * esecuzione e notifica l'errore. Il concreto passa solo la logica (la chiamata al servizio).
     */
    protected async run(work: () => void | Promise<void>): Promise<void> {
        if (this.loading()) return;
        this.loading.set(true);
        try {
            await work();
        } catch {
            this.notify.toast(this.translate.translate('erroreImprevisto'), 'error');
        } finally {
            this.loading.set(false);
        }
    }
}
