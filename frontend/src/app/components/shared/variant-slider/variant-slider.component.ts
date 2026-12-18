import { Component, computed, input, signal } from '@angular/core';
import { GeneratorVariantOption } from '../../../core/dto/generator.dto';
import { injectUniqueId } from '../../../core/engine/services/unique-id.service';

/**
 * Selettore di una variante ORDINATA (una scala: il tono, il rapporto) come cursore: le opzioni sono
 * gradini da un estremo all'altro, e un cursore dice «di più / di meno» meglio di una fila di bottoni.
 * Stessa interfaccia di `app-variant-buttons` e della ruota (opzioni + chiave attiva + funzione da
 * chiamare). Trascinando cambia solo l'etichetta; la scelta vale al rilascio (evento `change`, anche
 * da tastiera), così non si rigenera a ogni gradino attraversato. Resta attivo durante la generazione:
 * disabilitarlo toglierebbe il focus a chi lo usa da tastiera.
 */
@Component({
    selector: 'app-variant-slider',
    standalone: true,
    templateUrl: './variant-slider.component.html',
    styles: [`
        :host { display: block; }
        .variant-slider-estremi { font-size: var(--fs-xs); }
    `],
})
export class VariantSliderComponent {
    /** I gradini, dal primo all'ultimo estremo. */
    readonly options = input.required<GeneratorVariantOption[]>();
    /** Chiave del gradino attivo. */
    readonly active = input<string | null>(null);
    /** Nome della scala (es. "Tono"): etichetta del cursore. */
    readonly label = input('');
    /** Chiamata con la chiave scelta, al rilascio. */
    readonly onPick = input.required<(key: string) => void>();

    protected readonly id = injectUniqueId('variant-slider');
    /** Gradino sotto il pollice mentre si trascina, prima del rilascio. */
    private readonly dragging = signal<number | null>(null);

    protected readonly index = computed(() => {
        const trascinato = this.dragging();
        if (trascinato !== null) return trascinato;
        const i = this.options().findIndex(o => o.key === this.active());
        return i < 0 ? 0 : i;
    });
    protected readonly current = computed(() => this.options()[this.index()]?.label ?? '');

    protected onInput(value: string): void {
        this.dragging.set(Number(value));
    }

    protected onChange(value: string): void {
        this.dragging.set(null);
        const opt = this.options()[Number(value)];
        if (opt && opt.key !== this.active()) this.onPick()(opt.key);
    }
}
