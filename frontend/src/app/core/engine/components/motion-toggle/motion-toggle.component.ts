import { Component, inject, input } from '@angular/core';
import { AppearanceService } from '../../services/appearance.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { injectUniqueId } from '../../services/unique-id.service';
import { injectSmokeControllable } from './smoke-control';

/** Interruttore «Animazione di sfondo» (WCAG 2.2.2): ferma o riprende l'effetto smoke e ricorda la scelta sul dispositivo. **Non compare da solo
 *  se il design system non accende lo smoke**, né con le preferenze che lo tolgono («riduci movimento», contrasto elevato, colori forzati, meno trasparenze): si mette dove serve (impostazioni, footer) senza `@if`, e un sito senza effetto non ha un
 *  controllo che non fa niente. `[hint]="false"` toglie il testo d'aiuto sotto. */
@Component({
    selector: 'app-motion-toggle',
    imports: [TranslatePipe],
    template: `
        @if (visible()) {
            <div class="form-check form-switch">
                <input class="form-check-input" type="checkbox" role="switch" [id]="id"
                       [checked]="!appearance.smokePaused()" (change)="onChange($event)"
                       [attr.aria-describedby]="hint() ? id + '-hint' : null">
                <label class="form-check-label" [for]="id">{{ 'motionToggleLabel' | translate }}</label>
                @if (hint()) { <div [id]="id + '-hint'" class="form-text">{{ 'motionToggleAiuto' | translate }}</div> }
            </div>
        }
    `,
})
export class MotionToggleComponent {
    protected readonly appearance = inject(AppearanceService);
    readonly hint = input(true);
    /** Lo smoke c'è e chi legge non ha preferenze che lo tolgono: la stessa regola di `app-motion-pause`. */
    protected readonly visible = injectSmokeControllable();
    /** Id unico per ogni copia: il footer e una pagina di impostazioni possono mostrarlo insieme. */
    protected readonly id = injectUniqueId('motion-toggle');

    protected onChange(event: Event): void {
        this.appearance.setSmokePaused(!(event.target as HTMLInputElement).checked);
    }
}
