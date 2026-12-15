import { Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** Quante pagine servono per `total` elementi, `pageSize` per pagina: almeno una, anche per un elenco vuoto. */
export function pageCount(total: number, pageSize: number): number {
    return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * Paginazione «precedente / pagina X di Y / successiva»: due bottoni da almeno 44 px e il testo, uguale su telefono e computer.
 * Non compare con una pagina sola. Al bordo un bottone è `aria-disabled`, non `disabled`: chi l'ha appena premuto da
 * tastiera resta lì invece di perdere il focus sul `<body>`. Dentro `app-paged-list` è già incluso; da solo serve a chi gestisce da sé il caricamento.
 */
@Component({
    selector: 'app-pagination',
    imports: [TranslatePipe],
    template: `
        @if (pages() > 1) {
            <!-- Sotto sm i bottoni restano a sola freccia (il nome è nell'aria-label): «Precedente», «Pagina 1 di 3» e «Successiva»
                 su una riga non entravano a 320px col testo ingrandito. -->
            <nav class="d-flex align-items-center justify-content-between gap-2" [attr.aria-label]="'paginationNav' | translate">
                <button type="button" class="btn btn-outline-primary btn-touch" [class.disabled]="page() <= 1"
                        [attr.aria-disabled]="page() <= 1 || null" [attr.aria-label]="'paginationPrev' | translate" (click)="go(page() - 1)">
                    <i class="fa-solid fa-chevron-left" aria-hidden="true"></i>
                    <span class="d-none d-sm-inline">{{ 'paginationPrev' | translate }}</span>
                </button>
                <span class="text-center small" aria-live="polite">{{ 'paginationPageOf' | translate: page() : pages() }}</span>
                <button type="button" class="btn btn-outline-primary btn-touch" [class.disabled]="page() >= pages()"
                        [attr.aria-disabled]="page() >= pages() || null" [attr.aria-label]="'paginationNext' | translate" (click)="go(page() + 1)">
                    <span class="d-none d-sm-inline">{{ 'paginationNext' | translate }}</span>
                    <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
                </button>
            </nav>
        }
    `,
})
export class PaginationComponent {
    /** La pagina corrente, da 1. */
    readonly page = input.required<number>();
    /** Quanti elementi in tutto (non in questa pagina). */
    readonly total = input.required<number>();
    readonly pageSize = input.required<number>();
    readonly pageChange = output<number>();

    protected readonly pages = computed(() => pageCount(this.total(), this.pageSize()));

    protected go(page: number): void {
        if (page >= 1 && page <= this.pages()) this.pageChange.emit(page);
    }
}
