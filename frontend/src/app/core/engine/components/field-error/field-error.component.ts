import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type { AbstractControl, ValidationErrors } from '@angular/forms';
import { EMPTY, scan, switchMap } from 'rxjs';
import { TranslateService } from '../../services/translate.service';

/** Una data `AAAA-MM-GG` come si legge nella lingua della pagina («25 dicembre 2026»); ciò che non è una data resta com'è. */
function dataLeggibile(iso: unknown, lang: string): unknown {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    try {
        return new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
    } catch { return iso; }
}

/** Chiave i18n di serie per ogni errore dei validatori di Angular e dell'Engine; `arg` dà il parametro `{0}` del testo. */
const DEFAULT_KEYS: Readonly<Record<string, { key: string; arg?: (e: unknown, lang: string) => unknown }>> = {
    required: { key: 'campoObbligatorioErrore' },
    email: { key: 'fieldErrorEmail' },
    maxlength: { key: 'fieldErrorMaxLength', arg: e => (e as { requiredLength?: number } | null)?.requiredLength },
    minlength: { key: 'fieldErrorMinLength', arg: e => (e as { requiredLength?: number } | null)?.requiredLength },
    min: { key: 'fieldErrorMin', arg: e => (e as { min?: number } | null)?.min },
    max: { key: 'fieldErrorMax', arg: e => (e as { max?: number } | null)?.max },
    pattern: { key: 'fieldErrorPattern' },
    // I codici dei validatori dell'Engine (`form-validators.ts`).
    integer: { key: 'fieldErrorInteger' },
    decimal: { key: 'fieldErrorDecimal' },
    phone: { key: 'fieldErrorPhone' },
    sameAs: { key: 'fieldErrorSameAs' },
    latitude: { key: 'fieldErrorLatitude' },
    longitude: { key: 'fieldErrorLongitude' },
    coordinate: { key: 'fieldErrorCoordinate' },
    codiceFiscale: { key: 'fieldErrorCodiceFiscale' },
    partitaIva: { key: 'fieldErrorPartitaIva' },
    iban: { key: 'fieldErrorIban' },
    date: { key: 'fieldErrorDate' },
    dateMin: { key: 'fieldErrorDateMin', arg: (e, lang) => dataLeggibile((e as { min?: string } | null)?.min, lang) },
    dateMax: { key: 'fieldErrorDateMax', arg: (e, lang) => dataLeggibile((e as { max?: string } | null)?.max, lang) },
};

/** Messaggio d'errore sotto un campo toccato e non valido; l'`id` è quello di `aria-describedby` (direttiva `appFieldError`).
 *  I validatori di Angular e dell'Engine hanno un testo di serie, `messages` traduce i codici del progetto, un errore `server` stringa si mostra com'è. */
@Component({
    selector: 'app-field-error',
    // `id="..."` sull'elemento ospite è l'INPUT `id`, ma Angular lascia anche l'attributo sul DOM: due elementi con lo stesso id (l'ospite e il div del messaggio),
    // e `aria-describedby` punterebbe al primo. L'id vero è quello del div.
    host: { '[attr.id]': 'null' },
    template: `@if (message(); as m) { <div class="invalid-feedback d-block" [id]="id()">{{ m }}</div> }`,
})
export class FieldErrorComponent {
    private readonly translate = inject(TranslateService);

    readonly control = input.required<AbstractControl | null>();
    /** L'id del messaggio: quello che il campo dichiara in `appFieldError`. */
    readonly id = input.required<string>();
    /** Codice di un errore del progetto → chiave i18n del testo (il parametro `{0}` è `requiredLength`/`min`/`max` se c'è). Vince sui testi di serie. */
    readonly messages = input<Readonly<Record<string, string>>>({});

    /** Cambia a ogni evento del controllo (stato, touched, valore), anche fuori da un evento del template
     *  (validatore asincrono, `setErrors` dopo un await, `markAllAsTouched` da un timer); segue il cambio di `control`. */
    private readonly controlTick = toSignal(
        toObservable(this.control).pipe(switchMap(c => c?.events ?? EMPTY), scan(n => n + 1, 0)),
        { initialValue: 0 },
    );

    protected readonly message = computed<string | null>(() => {
        this.controlTick();
        const c = this.control();
        if (!c || !c.invalid || !c.touched) return null;

        const errors: ValidationErrors = c.errors ?? {};
        if (typeof errors['server'] === 'string') return errors['server'];

        const custom = this.messages();
        for (const code of Object.keys(errors)) {
            // hasOwn: un codice come `constructor` o `__proto__` non deve pescare dal prototipo di `{}`.
            if (Object.hasOwn(custom, code) && typeof custom[code] === 'string') return this.translate.translate(custom[code], errors[code] === true ? '' : this.argOf(errors[code]));
        }
        for (const [code, def] of Object.entries(DEFAULT_KEYS)) {
            if (errors[code] !== undefined) return this.translate.translate(def.key, def.arg?.(errors[code], this.translate.currentLang()) ?? '');
        }
        return this.translate.translate('fieldErrorInvalid');
    });

    private argOf(error: unknown): unknown {
        const e = error as { requiredLength?: number; min?: number; max?: number } | null;
        return e?.requiredLength ?? e?.min ?? e?.max ?? '';
    }
}
