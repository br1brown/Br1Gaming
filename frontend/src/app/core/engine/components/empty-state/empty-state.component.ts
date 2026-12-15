import { Component, computed, inject, input } from '@angular/core';
import { TranslateService } from '../../services/translate.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { injectHydrated } from '../../utils/platform';

/** Stato vuoto (lista, ricerca o filtro senza risultati): icona, messaggio e azione proiettata
 *  opzionale, al posto di un'area bianca che sembra un errore. Annunciato quando compare dopo un'azione
 *  dell'utente (es. un filtro che svuota la lista): la regione `role="status"` nasce vuota e il messaggio ci entra dopo il
 *  primo disegno, perché un lettore di schermo annuncia un cambio dentro una regione che c'è già, non una regione nuova. */
@Component({
    selector: 'app-empty-state',
    imports: [TranslatePipe],
    template: `
        <span class="visually-hidden" role="status">{{ announcement() }}</span>
        <div class="empty-state" [class.empty-state--compact]="compact()">
            @if (icon()) {
                <i class="empty-state__icon" [class]="icon()" aria-hidden="true"></i>
            }
            <p class="empty-state__title">{{ titleKey() | translate }}</p>
            @if (descriptionKey(); as description) {
                <p class="empty-state__text">{{ description | translate }}</p>
            }
            <div class="empty-state__actions"><ng-content /></div>
        </div>
    `,
    host: { class: 'd-block' },
})
export class EmptyStateComponent {
    /** Chiave i18n (o testo) del messaggio principale. */
    readonly titleKey = input('nessunElementoStato');
    /** Chiave i18n (o testo) di una riga di spiegazione o suggerimento. */
    readonly descriptionKey = input<string | null>(null);
    /** Classi Font Awesome dell'icona; vuoto = nessuna icona. */
    readonly icon = input('fa-solid fa-folder-open');
    /** Variante compatta, senza icona grande: dentro un dropdown o una card piccola. */
    readonly compact = input(false);

    private readonly translate = inject(TranslateService);
    private readonly ready = injectHydrated();
    /** Il testo letto: vuoto fino al primo disegno, poi messaggio e spiegazione. */
    protected readonly announcement = computed(() => {
        if (!this.ready()) return '';
        const description = this.descriptionKey();
        return [this.titleKey(), description].filter(Boolean).map(k => this.translate.translate(k as string)).join('. ');
    });
}
