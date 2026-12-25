import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { parseLooseCoordinate, parseLooseDecimal, parseLooseInteger } from '../../utils/input-parsers';
import { isCodiceFiscale, isEmail, isIban, isIsoDate, isPartitaIva, isPhone } from '../../utils/validation';

/** Validatori per i reactive forms, con codici d'errore che `app-field-error` spiega da sé. Un campo vuoto è valido per tutti
 *  tranne `requiredTrimmed`; i numeri si leggono come li scrive la gente (`input-parsers.ts`), `min`/`max` come `Validators.min`/`max`. */

const isEmpty = (value: unknown): boolean => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

/** Obbligatorio senza contare gli spazi: un nome di soli spazi è vuoto (`Validators.required` lo lascia passare). */
export const requiredTrimmed: ValidatorFn = (c: AbstractControl): ValidationErrors | null => isEmpty(c.value) ? { required: true } : null;

interface Bounds { min?: number; max?: number }

/** `{ min }` o `{ max }` se `n` è fuori dai limiti, con la forma di `Validators.min`/`max`; altrimenti `null`. */
function outOfBounds(n: number, { min, max }: Bounds): ValidationErrors | null {
    if (min !== undefined && n < min) return { min: { min, actual: n } };
    if (max !== undefined && n > max) return { max: { max, actual: n } };
    return null;
}

/** Un intero **non negativo** scritto come lo scrive la gente («40 letti», «circa 40», «1.000»; fino a 9 cifre, come `parseLooseInteger`): `integer` se non lo è (un «-5» non è un intero qui), `min`/`max` se fuori limiti. Per numeri negativi o con decimali `decimal`. Vuoto = ok. */
export function integer(options: Bounds & { locale?: string } = {}): ValidatorFn {
    return (c: AbstractControl): ValidationErrors | null => {
        if (isEmpty(c.value)) return null;
        const n = parseLooseInteger(c.value, { locale: options.locale });
        if (n === null || Number.isNaN(n)) return { integer: true };
        return outOfBounds(n, options);
    };
}

/** Un numero con decimali («6 €», «1.200,50»): `decimal` se non lo è, `min`/`max` se fuori limiti. `thousands: false` per misure e coordinate. Vuoto = ok. */
export function decimal(options: Bounds & { locale?: string; thousands?: boolean } = {}): ValidatorFn {
    return (c: AbstractControl): ValidationErrors | null => {
        if (isEmpty(c.value)) return null;
        const n = parseLooseDecimal(c.value, { locale: options.locale, thousands: options.thousands });
        if (n === null || Number.isNaN(n)) return { decimal: true };
        return outOfBounds(n, options);
    };
}

/** Una coordinata scritta come la copia la gente («44,5», «44.5°», «44.5 N», «3.2 W») dentro `min`-`max`; l'errore ha il codice `code`. Vuoto = ok. */
export function coordinate(min: number, max: number, code: string = 'coordinate'): ValidatorFn {
    return (c: AbstractControl): ValidationErrors | null => {
        if (isEmpty(c.value)) return null;
        const n = parseLooseCoordinate(c.value);
        return n === null || Number.isNaN(n) || n < min || n > max ? { [code]: true } : null;
    };
}

/** Latitudine in gradi, da -90 a 90 (errore `latitude`). */
export const latitude: ValidatorFn = coordinate(-90, 90, 'latitude');
/** Longitudine in gradi, da -180 a 180 (errore `longitude`). */
export const longitude: ValidatorFn = coordinate(-180, 180, 'longitude');

/** Un indirizzo email plausibile: `qualcosa@dominio.estensione` (estensione di almeno due lettere), senza spazi. Più severo di `Validators.email`, che accetta `a@b`. Errore `email`. Vuoto = ok. */
export const emailPlausible: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
    if (isEmpty(c.value)) return null;
    return isEmail(String(c.value)) ? null : { email: true };
};

/** Un solo numero di telefono nel formato che l'Engine accetta (`isPhone` di `utils/validation.ts`: cifre e separatori, 6-15 cifre, niente lettere). Errore `phone`. Vuoto = ok. */
export const phone: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
    isEmpty(c.value) || isPhone(String(c.value)) ? null : { phone: true };

/** Un codice fiscale italiano scritto bene (16 caratteri col carattere di controllo; con `anchePersonaGiuridica` anche le 11 cifre
 *  di un ente o una società). Errore `codiceFiscale`. Vuoto = ok. */
export function codiceFiscale(options: { anchePersonaGiuridica?: boolean } = {}): ValidatorFn {
    return (c: AbstractControl): ValidationErrors | null =>
        isEmpty(c.value) || isCodiceFiscale(String(c.value), options) ? null : { codiceFiscale: true };
}

/** Una partita IVA italiana scritta bene (11 cifre con la cifra di controllo, `IT` davanti facoltativo). Errore `partitaIva`. Vuoto = ok. */
export const partitaIva: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
    isEmpty(c.value) || isPartitaIva(String(c.value)) ? null : { partitaIva: true };

/** Un IBAN con le cifre di controllo giuste, spazi ammessi. Errore `iban`. Vuoto = ok. */
export const iban: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
    isEmpty(c.value) || isIban(String(c.value)) ? null : { iban: true };

/** Oggi come `AAAA-MM-GG`, nel fuso di chi compila: è il giorno che vede sul suo calendario. */
function oggi(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Una data `AAAA-MM-GG` che esiste (il valore di un `<input type="date">`), entro `min` e `max` compresi: una data `AAAA-MM-GG`
 *  o `'today'` (una data di nascita: `{ max: 'today' }`; una prenotazione: `{ min: 'today' }`). Errori `date`, `dateMin`, `dateMax`
 *  (col limite, per il messaggio). Vuoto = ok. */
export function date(options: { min?: string; max?: string } = {}): ValidatorFn {
    const limite = (v: string | undefined): string | undefined => v === 'today' ? oggi() : v;
    return (c: AbstractControl): ValidationErrors | null => {
        if (isEmpty(c.value)) return null;
        const v = String(c.value).trim();
        if (!isIsoDate(v)) return { date: true };
        const min = limite(options.min), max = limite(options.max);
        // Due date `AAAA-MM-GG` si confrontano come testo.
        if (min !== undefined && v < min) return { dateMin: { min, actual: v } };
        if (max !== undefined && v > max) return { dateMax: { max, actual: v } };
        return null;
    };
}

// I controlli già collegati: un `sameAs` si ricalcola da solo quando cambia l'altro campo, ma si collega una volta sola per controllo.
const linked = new WeakSet<AbstractControl>();
// I controlli costruiti fuori da un gruppo che aspettano il giro di validazione a gruppo fatto.
const pending = new WeakSet<AbstractControl>();
// I controlli che un `sameAs` sta ricontrollando adesso.
const inRecheck = new WeakSet<AbstractControl>();

/** Errore `sameAs` se il valore differisce da quello del campo `otherName` dello stesso gruppo (`ignoreCase` per le email).
 *  Quando cambia l'altro campo la conferma si ricontrolla da sé (con i suoi eventi: il messaggio d'errore si aggiorna); fuori da un gruppo non confronta niente. */
export function sameAs(otherName: string, options: { ignoreCase?: boolean } = {}): ValidatorFn {
    return (c: AbstractControl): ValidationErrors | null => {
        const other = c.parent?.get(otherName);
        if (!other) {
            // La prima validazione gira alla costruzione del controllo, prima che il gruppo esista, e il gruppo non rilancia
            // i validatori dei figli: senza un secondo giro un form precompilato resterebbe valido con due valori diversi
            // finché qualcuno non tocca la conferma. Un giro solo, a gruppo costruito.
            if (!c.parent && !pending.has(c)) {
                pending.add(c);
                queueMicrotask(() => {
                    pending.delete(c);
                    if (c.parent?.get(otherName)) c.updateValueAndValidity();
                });
            }
            return null;
        }
        if (!linked.has(c)) {
            linked.add(c);
            // Con gli eventi: il messaggio sotto il campo e `aria-invalid` seguono `control.events`, e senza resterebbero quelli
            // di prima. La guardia ferma l'anello di due campi che si confermano a vicenda.
            other.valueChanges.subscribe(() => {
                if (inRecheck.has(c)) return;
                inRecheck.add(c);
                try { c.updateValueAndValidity({ onlySelf: true }); } finally { inRecheck.delete(c); }
            });
        }
        const norm = (v: unknown): string => {
            const s = v === null || v === undefined ? '' : String(v);
            return options.ignoreCase ? s.toLowerCase() : s;
        };
        // Vuoto = valido, come ogni validatore tranne `requiredTrimmed`: una conferma obbligatoria li ha entrambi.
        if (isEmpty(c.value)) return null;
        return norm(c.value) === norm(other.value) ? null : { sameAs: true };
    };
}
