import {
    afterNextRender,
    Component,
    ElementRef,
    Injector,
    computed,
    inject,
    input,
    output,
    viewChildren,
} from '@angular/core';
import { FocusKeyManager, FocusableOption } from '@angular/cdk/a11y';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ContextMenuOption } from './context-menu.models';

/** UI del menu contestuale, creata dentro un overlay CDK dalla `ContextMenuDirective` — non va
 *  usata direttamente nei template. Posizionamento e dismiss-on-outside-click li fa CDK Overlay;
 *  qui resta il rendering della lista e la navigazione da tastiera con CDK `FocusKeyManager`. */
@Component({
    selector: 'app-context-menu-overlay',
    imports: [TranslatePipe],
    templateUrl: './context-menu-overlay.component.html',
    styleUrl: './context-menu-overlay.component.scss',
    host: { '(keydown)': 'onKeydown($event)' }
})
export class ContextMenuOverlayComponent {
    readonly options = input<ContextMenuOption[]>([]);
    readonly presentation = input<'popover' | 'sheet'>('popover');
    readonly optionSelected = output<ContextMenuOption>();
    /** Emesso quando il menu va chiuso senza selezione (es. Tab). */
    readonly menuDismissed = output<void>();

    // In ordine DOM: solo i bottoni menuitem hanno #itemEl (i separatori no), quindi coincide
    // già con l'ordine di navigazione voluto senza dover escludere altro. Le voci disabilitate
    // (aria-disabled) restano nel giro delle frecce: si leggono, ma non si attivano (onSelect).
    private readonly itemEls = viewChildren<ElementRef<HTMLButtonElement>>('itemEl');
    private readonly items = computed<FocusableOption[]>(() =>
        this.itemEls().map(el => ({ focus: () => el.nativeElement.focus() }))
    );
    // Signal-based: si ricostruisce da sola quando `items` cambia (es. opzioni async), nessun
    // ri-query manuale del DOM. withWrap/withHomeAndEnd riproducono lo stesso comportamento
    // di prima (frecce con giro, Home/End al primo/ultimo); l'orientamento verticale è il default.
    private readonly injector = inject(Injector);
    private readonly keyManager = new FocusKeyManager(this.items, this.injector)
        .withWrap()
        .withHomeAndEnd();

    /** Sposta il focus al primo menuitem (anche se disabilitato: le voci disabilitate restano nel giro, vedi `itemEls`), dopo che le voci sono state disegnate. */
    focusFirst(): void {
        afterNextRender(() => this.keyManager.setFirstItemActive(), { injector: this.injector });
    }

    onSelect(option: ContextMenuOption): void {
        if (!option.disabled) {
            this.optionSelected.emit(option);
        }
    }

    onKeydown(event: KeyboardEvent): void {
        // Tab: il menu si chiude e il focus torna al trigger (ContextMenuDirective.close) prima
        // dell'azione di default, quindi Tab/Maiusc+Tab proseguono da lì verso l'elemento successivo.
        if (event.key === 'Tab') {
            this.menuDismissed.emit();
            return;
        }
        this.keyManager.onKeydown(event);
    }
}
