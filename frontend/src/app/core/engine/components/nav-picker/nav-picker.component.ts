import { Component, computed, ElementRef, input, output, viewChild } from '@angular/core';
import { injectUniqueId } from '../../services/unique-id.service';

/** Una voce del selettore: `label` è già il testo da mostrare; `lang` la lingua in cui è scritto (il nome nativo di una lingua). */
export interface NavPickerOption {
    value: string;
    label: string;
    /** Classe del glifo Font Awesome accanto al nome (e sul bottone, senza `toggleIcon`). */
    icon?: string;
    lang?: string;
}

/** Selettore a tendina della navbar (lingua, tema): bottone col valore corrente, menu delle voci, la corrente non cliccabile
 *  (`aria-current`). Apertura e chiusura le decide la navbar, che tiene un dropdown aperto alla volta: qui solo il disegno. */
@Component({
    selector: 'app-nav-picker',
    templateUrl: './nav-picker.component.html',
    styleUrl: './nav-picker.component.scss',
})
export class NavPickerComponent {
    readonly options = input.required<readonly NavPickerOption[]>();
    readonly value = input.required<string>();
    /** Il nome della scelta («Seleziona la lingua»), già tradotto: nome del menu e, col valore corrente, del bottone. */
    readonly label = input.required<string>();
    readonly open = input(false);
    /** Glifo fisso del bottone, seguito dal nome del valore corrente; senza, il bottone mostra il solo glifo della voce corrente. */
    readonly toggleIcon = input<string | null>(null);

    readonly toggle = output<void>();
    readonly selected = output<string>();

    protected readonly menuId = injectUniqueId('nav-picker');
    private readonly toggleEl = viewChild.required<ElementRef<HTMLElement>>('toggleEl');

    protected readonly current = computed(() => this.options().find(o => o.value === this.value()) ?? null);
    /** Il codice della lingua corrente («IT»), al posto del nome su uno schermo stretto: il nome resta nell'`aria-label`. */
    protected readonly codice = computed(() => this.current()?.lang?.split('-')[0].toUpperCase() ?? null);

    /** Il focus torna sul bottone: dopo una scelta che non naviga (il tema), che altrimenti lo perderebbe con la voce che sparisce. */
    focusToggle(): void {
        this.toggleEl().nativeElement.focus();
    }
}
