import { Pipe, PipeTransform, inject } from '@angular/core';
import { LocalizationService } from '../services/localization.service';

/** Una data da ciò che arriva di solito da un'API: `Date`, stringa ISO o millisecondi. `null` se non è una data. */
function toDate(value: Date | string | number | null | undefined): Date | null {
    if (value === null || value === undefined || value === '') return null;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** `{{ articolo.data | localDate }}` → «25 dicembre 2026», nella lingua della pagina; opzioni di `Intl.DateTimeFormat` come argomento.
 *  Legge in UTC, giusto per una data senza ora: per un istante si dichiara il `timeZone`. Valore assente o non valido = stringa vuota.
 *  `pure: false`: segue il cambio di lingua. */
@Pipe({ name: 'localDate', pure: false })
export class LocalDatePipe implements PipeTransform {
    private readonly localization = inject(LocalizationService);

    transform(value: Date | string | number | null | undefined, options?: Intl.DateTimeFormatOptions): string {
        const d = toDate(value);
        return d ? this.localization.formatter.date(d, options) : '';
    }
}

/** `{{ 12345.6 | localNumber }}` → «12.345,6» / «12,345.6», nella lingua della pagina. Opzioni di `Intl.NumberFormat`:
 *  `| localNumber: { maximumFractionDigits: 0 }`, `{ style: 'percent' }`, `{ style: 'unit', unit: 'kilometer' }`.
 *  Valore assente o non numerico = stringa vuota. */
@Pipe({ name: 'localNumber', pure: false })
export class LocalNumberPipe implements PipeTransform {
    private readonly localization = inject(LocalizationService);

    transform(value: number | null | undefined, options?: Intl.NumberFormatOptions): string {
        return typeof value === 'number' && Number.isFinite(value) ? this.localization.formatter.number(value, options) : '';
    }
}

/** `{{ prezzo | localCurrency: 'EUR' }}` → «12,50 €» / «€12.50», nella lingua della pagina; la valuta è il codice ISO 4217.
 *  Valore assente, non numerico o valuta non valida = stringa vuota (un prezzo sbagliato non si mostra). */
@Pipe({ name: 'localCurrency', pure: false })
export class LocalCurrencyPipe implements PipeTransform {
    private readonly localization = inject(LocalizationService);

    transform(value: number | null | undefined, currency: string, options?: Intl.NumberFormatOptions): string {
        if (typeof value !== 'number' || !Number.isFinite(value)) return '';
        try {
            return this.localization.formatter.currency(value, currency, options);
        } catch {
            return '';
        }
    }
}
