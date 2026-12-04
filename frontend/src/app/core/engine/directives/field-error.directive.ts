import { computed, DestroyRef, Directive, DoCheck, inject, input, signal } from '@angular/core';
import { AbstractControl, NgControl } from '@angular/forms';
import { Subscription } from 'rxjs';

/** Collega la validazione di un campo al suo messaggio d'errore (`.is-invalid`, `aria-invalid`,
 *  `aria-describedby`), mostrato solo quando il campo è touched o il form è stato inviato — mai a
 *  form appena aperto (WCAG 3.3.1/4.1.2). */
@Directive({
    selector: '[appFieldError]',
    host: {
        '[class.is-invalid]': 'showError()',
        '[attr.aria-invalid]': 'showError() ? "true" : null',
        '[attr.aria-describedby]': 'describedBy()',
    },
})
export class FieldErrorDirective implements DoCheck {
    private readonly ngControl = inject(NgControl, { self: true });

    /** Id dell'elemento col messaggio d'errore. */
    readonly errorId = input.required<string>({ alias: 'appFieldError' });
    /** Id di un testo d'aiuto sempre presente, letto anche senza errore. */
    readonly appFieldHint = input<string | null>(null);

    /** Cambia a ogni evento del controllo (stato, touched, valore): i binding si aggiornano anche quando
     *  lo stato cambia fuori da un evento del template (validatore asincrono, `setErrors` dopo un await,
     *  `markAllAsTouched` da un timer). */
    private readonly controlTick = signal(0);
    private subscribed: AbstractControl | null = null;
    private subscription: Subscription | null = null;

    readonly showError = computed(() => {
        this.controlTick();
        const c = this.ngControl;
        return c.invalid === true && c.touched === true;
    });

    readonly describedBy = computed(() => {
        const ids = [this.appFieldHint(), this.showError() ? this.errorId() : null].filter(Boolean);
        return ids.length > 0 ? ids.join(' ') : null;
    });

    constructor() {
        inject(DestroyRef).onDestroy(() => this.subscription?.unsubscribe());
    }

    /** Con `formControlName` il controllo arriva solo dopo i suoi `ngOnChanges` (e cambia col nome):
     *  ci si riaggancia appena è disponibile o diverso. */
    ngDoCheck(): void {
        const control = this.ngControl.control ?? null;
        if (control === this.subscribed) return;
        this.subscription?.unsubscribe();
        this.subscribed = control;
        this.subscription = control?.events.subscribe(() => this.controlTick.update(n => n + 1)) ?? null;
        this.controlTick.update(n => n + 1);
    }
}
