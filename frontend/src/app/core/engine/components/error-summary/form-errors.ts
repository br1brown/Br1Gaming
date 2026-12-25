import { isDevMode } from '@angular/core';
import type { AbstractControl } from '@angular/forms';
import { nextPaint } from '../../utils/scroll';
import { prefersReducedMotion } from '../../utils/breakpoints';

/** Un campo da correggere, come lo legge il riepilogo: l'`id` a cui puntare, il nome che l'utente gli vede e il messaggio che ha sotto. */
export interface FieldErrorItem {
    id: string;
    label: string;
    message: string;
}

const INVALID = '[aria-invalid="true"], input.is-invalid, select.is-invalid, textarea.is-invalid';
let nextId = 1;

const spaces = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();
/** Il nome del campo senza l'asterisco dell'obbligatorio né i due punti dell'etichetta («Nome *:» → «Nome»). */
const clean = (text: string | null | undefined): string => spaces((text ?? '').replace(/[*:]/g, ' '));
const textOfIds = (root: Document, ids: string | null): string => (ids ?? '').split(/\s+/).filter(Boolean).map(id => root.getElementById(id)?.textContent ?? '').join(' ');

/** Il nome del campo come lo vede chi lo compila: `aria-labelledby`, poi `label[for]`, poi la `label` che lo contiene, poi `aria-label`. */
function labelOf(el: HTMLElement, doc: Document): string {
    const labelledBy = clean(textOfIds(doc, el.getAttribute('aria-labelledby')));
    if (labelledBy) return labelledBy;
    if (el.id) {
        // Confronto sull'attributo, non un selettore `label[for="…"]`: un `id` con virgolette o parentesi non lo romperebbe, e non serve `CSS.escape`.
        const forLabel = Array.from(doc.querySelectorAll('label[for]')).find(l => l.getAttribute('for') === el.id);
        if (forLabel?.textContent && clean(forLabel.textContent)) return clean(forLabel.textContent);
    }
    const wrapping = el.closest('label');
    if (wrapping?.textContent && clean(wrapping.textContent)) return clean(wrapping.textContent);
    return clean(el.getAttribute('aria-label'));
}

/** Il messaggio sotto il campo: fra gli elementi di `aria-describedby`, quello `.invalid-feedback`, altrimenti l'ultimo (il testo d'aiuto, se c'è, viene prima). */
function messageOf(el: HTMLElement, doc: Document): string {
    const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    const nodes = ids.map(id => doc.getElementById(id)).filter((n): n is HTMLElement => n !== null);
    const target = nodes.find(n => n.classList.contains('invalid-feedback')) ?? nodes.at(-1);
    return spaces(target?.textContent);
}

/** Ciò che prende il focus da tastiera: per trovare, dentro un campo composto, il controllo a cui portare il link del riepilogo. */
const FOCUSABLE = 'input:not([type="hidden"]), select, textarea, button, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
/** Il campo dove si scrive, da preferire a un bottone che gli sta davanti (la barra di un editor). */
const CAMPO = 'input:not([type="hidden"]), select, textarea, [contenteditable="true"]';

/** I campi non validi dentro `root` (`aria-invalid="true"` o `.is-invalid`), in ordine di pagina, con id, nome e messaggio letti dal DOM.
 *  Salta campi disabilitati o nascosti e i radio dello stesso gruppo dopo il primo; un campo senza `id` ne riceve uno. */
export function collectFieldErrors(root: ParentNode): FieldErrorItem[] {
    const doc = (root as Node).ownerDocument ?? (root as Document);
    const items: FieldErrorItem[] = [];
    const radioGroups = new Set<string>();
    const visti = new Set<string>();
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(INVALID))) {
        if ((el as HTMLInputElement).disabled || el.hidden || el.closest('[hidden], [aria-hidden="true"]')) continue;
        // Nascosto dal CSS (`.d-none`, un passo chiuso): non prende il focus, e un link del riepilogo non porterebbe da nessuna parte.
        if (el.getClientRects().length === 0) continue;
        if (el instanceof HTMLInputElement && el.type === 'radio' && el.name) {
            if (radioGroups.has(el.name)) continue;
            radioGroups.add(el.name);
        }
        // Un campo composto (`app-segmented-control`, `app-markdown-editor`: l'errore sta sull'host, che non prende il focus):
        // il link del riepilogo porta al primo controllo dentro, e il nome si cerca anche lì e sul gruppo che lo contiene.
        const target = el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(CAMPO) ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el;
        if (!target.id) target.id = `fe-${nextId++}`;
        if (visti.has(target.id)) continue;
        visti.add(target.id);
        const gruppo = target === el ? null : el.querySelector<HTMLElement>('[aria-labelledby], [aria-label]');
        const label = labelOf(el, doc) || (target === el ? '' : labelOf(target, doc) || (gruppo ? labelOf(gruppo, doc) : ''));
        items.push({ id: target.id, label: label || target.id, message: messageOf(el, doc) || (target === el ? '' : messageOf(target, doc)) });
    }
    return items;
}

/** Porta il focus (e la vista) su un elemento: scorrimento morbido salvo `prefers-reduced-motion`. */
export function focusElement(el: HTMLElement): void {
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

/** Il focus sul primo campo da correggere dentro `root`; rende il campo, o `null` se non ce n'è. */
export function focusFirstInvalid(root: ParentNode): HTMLElement | null {
    const first = collectFieldErrors(root)[0];
    const el = first ? (root as Node).ownerDocument?.getElementById(first.id) ?? (root as Document).getElementById?.(first.id) ?? null : null;
    if (el) focusElement(el);
    return el;
}

/** All'invio di un form non valido: tocca ogni campo, aspetta che i messaggi siano disegnati e rende l'elenco per `<app-error-summary>`.
 *  Con il form valido rende `[]`. Lo rende anche con un errore del solo gruppo (`form.errors`): quel messaggio va in `[general]`. */
export async function showFormErrors(form: AbstractControl, root: HTMLElement): Promise<FieldErrorItem[]> {
    if (form.valid) return [];
    form.markAllAsTouched();
    await nextPaint();
    const items = collectFieldErrors(root);
    // Form non valido e nessun campo che lo mostra: l'errore è del gruppo (`form.errors`, un validatore su due campi insieme) o di
    // un campo senza `appFieldError`. Il riepilogo resterebbe vuoto e chi compila non saprebbe perché l'invio non parte.
    if (items.length === 0 && isDevMode()) {
        console.warn('[showFormErrors] Il form non è valido ma nessun campo mostra un errore. Un errore del gruppo va detto con ' +
            '<app-error-summary [general]="[messaggio]">; un campo va collegato con appFieldError.', form.errors);
    }
    return items;
}
