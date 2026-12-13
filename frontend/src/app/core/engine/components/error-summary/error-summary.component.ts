import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, ElementRef, afterRenderEffect, computed, effect, inject, input, untracked, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslateService } from '../../services/translate.service';
import { focusElement, type FieldErrorItem } from './form-errors';

/** Riepilogo degli errori in cima al form: nome e messaggio di ogni campo (`items`, il clic porta al campo) e messaggi senza campo (`general`).
 *  A ogni nuovo elenco prende il focus, e finché è visibile il titolo della pagina inizia con «Errore: ».
 *  Oltre `maxItems` campi l'elenco non si mostra (su un telefono coprirebbe il form) e il focus va al primo campo da correggere;
 *  se c'è anche un messaggio `general`, il riquadro resta con quello e una riga che conta i campi e porta al primo. */
@Component({
    selector: 'app-error-summary',
    imports: [TranslatePipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @if (visible()) {
            <div #box class="alert alert-danger error-summary" tabindex="-1" data-error-summary>
                <div role="alert">
                    <h2 class="h5 alert-heading">{{ heading() | translate }}</h2>
                    <ul class="mb-0 ps-3">
                        @for (item of listed(); track item.id) {
                            <li>
                                <button type="button" class="btn btn-link p-0 text-start align-top text-reset text-decoration-underline fw-semibold" (click)="go(item)">{{ item.label }}@if (item.message) {: {{ item.message }}}</button>
                            </li>
                        }
                        @if (unlisted(); as count) {
                            <li>
                                <button type="button" class="btn btn-link p-0 text-start align-top text-reset text-decoration-underline fw-semibold" (click)="go(items()[0])">{{ 'errorSummaryCampiNonElencati' | translate: count }}</button>
                            </li>
                        }
                        @for (message of general(); track $index) { <li>{{ message }}</li> }
                    </ul>
                </div>
            </div>
        }
    `,
})
export class ErrorSummaryComponent {
    private readonly document = inject(DOCUMENT);
    private readonly title = inject(Title);
    private readonly translate = inject(TranslateService);

    /** I campi da correggere (`collectFieldErrors` / `showFormErrors`). */
    readonly items = input<readonly FieldErrorItem[]>([]);
    /** I messaggi che non appartengono a un campo. */
    readonly general = input<readonly string[]>([]);
    /** Chiave i18n (o testo) del titolo. */
    readonly heading = input('errorSummaryTitolo');

    /** Quanti campi al massimo si elencano: oltre, nessun elenco e focus sul primo campo. `null` = sempre l'elenco. */
    readonly maxItems = input<number | null>(5);

    private readonly box = viewChild<ElementRef<HTMLElement>>('box');
    protected readonly listed = computed(() => {
        const max = this.maxItems();
        return max !== null && this.items().length > max ? [] : this.items();
    });
    /** Quanti campi restano fuori dall'elenco: con un messaggio `general` il riquadro si mostra comunque, e una riga li conta e porta al primo. */
    protected readonly unlisted = computed(() => this.items().length - this.listed().length);
    protected readonly visible = computed(() => this.listed().length > 0 || this.general().length > 0);

    constructor() {
        // Un nuovo elenco non vuoto: il focus al riepilogo, dopo che è stato disegnato; a elenco troppo lungo, al primo campo.
        afterRenderEffect(() => {
            const items = this.items(); this.general();
            untracked(() => {
                if (this.visible()) this.box()?.nativeElement.focus({ preventScroll: false });
                else if (items.length > 0) this.go(items[0]);
            });
        });
        // «Errore: » davanti al titolo finché il riepilogo si vede.
        effect(() => {
            const prefix = this.translate.translate('errorSummaryTitlePrefix');
            if (this.visible()) { if (!this.title.getTitle().startsWith(prefix)) this.title.setTitle(prefix + this.title.getTitle()); }
            else this.removePrefix(prefix);
        });
        inject(DestroyRef).onDestroy(() => this.removePrefix(this.translate.translate('errorSummaryTitlePrefix')));
    }

    private removePrefix(prefix: string): void {
        const current = this.title.getTitle();
        if (current.startsWith(prefix)) this.title.setTitle(current.slice(prefix.length));
    }

    /** Il clic su una voce: il focus (e la vista) sul campo. Un campo sparito dal DOM nel frattempo non fa niente. */
    protected go(item: FieldErrorItem): void {
        const el = this.document.getElementById(item.id);
        if (el) focusElement(el);
    }
}
