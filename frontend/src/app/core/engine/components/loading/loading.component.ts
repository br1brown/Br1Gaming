import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
    selector: 'app-loading',
    imports: [TranslatePipe],
    // La regione `role="status"` resta nel DOM anche a caricamento finito: un lettore di schermo annuncia un testo che
    // cambia dentro una regione che c'era già, non una regione che nasce col testo dentro.
    template: `
        <span class="visually-hidden" role="status">{{ loading() ? ('caricamentoStato' | translate) : '' }}</span>
        @if (loading()) {
            <div class="d-flex justify-content-center align-items-center py-4">
                <div class="spinner-border" aria-hidden="true"></div>
            </div>
        } @else {
            <ng-content />
        }
    `
})
export class LoadingComponent {
    readonly loading = input.required<boolean>();
}
