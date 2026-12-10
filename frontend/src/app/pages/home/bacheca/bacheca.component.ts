import { Component, computed, inject } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { NotificationService } from '../../../core/engine/services/notification.service';
import { TranslateService } from '../../../core/engine/services/translate.service';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { PageDirective } from '../../../core/engine/directives/page.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { PageType } from '../../../site';
import { TranslatorWidgetComponent } from '../../../components/shared/translator-widget/translator-widget.component';

/** Inclinazioni dei foglietti, in gradi: a giro, così due vicini non pendono mai uguali. */
const INCLINAZIONI = [-2, 1.5, -1, 2, -1.5, 1, -2.5, 0.5];

/**
 * La bacheca del condominio, sotto il citofono: ogni gioco, l'app, gli strumenti e le storie sono un
 * avviso appeso con la puntina. Tutto Bootstrap (card, griglia, utility) e direttive dell'Engine:
 * l'unico tocco proprio è l'inclinazione dei foglietti, uno stile in linea. Il traduttore si prova
 * qui, in una modale (come i generatori del citofono); il resto porta alla sua pagina.
 */
@Component({
    selector: 'app-bacheca',
    imports: [AssetDirective, PageDirective, TranslatePipe],
    templateUrl: './bacheca.component.html',
})
export class BachecaComponent {
    private readonly api = inject(ApiService);
    private readonly notify = inject(NotificationService);
    private readonly translate = inject(TranslateService);
    protected readonly PageType = PageType;

    private readonly storieResource = this.api.storiesResource();
    protected readonly storie = computed(() => (this.storieResource.value() ?? []).map(s => ({
        slug: s.slug,
        title: s.title,
        description: s.description ?? null,
        imageId: `story.${s.slug}`,
    })));

    /** Inclinazione del foglietto n-esimo (gli avvisi fissi prima, poi le storie). */
    protected inclinazione(n: number): string {
        return `${INCLINAZIONI[n % INCLINAZIONI.length]}deg`;
    }

    protected provaTraduttore(bottone: HTMLElement): void {
        this.notify.modal(TranslatorWidgetComponent, {
            // Il widget ha già il suo titolo: qui solo la X e il nome per gli screen reader.
            closeButton: true,
            ariaLabel: this.translate.translate('translator'),
            dialogClass: 'modal-dialog-centered',
            returnFocusTo: bottone,
            key: 'bacheca-traduttore',
        });
    }
}
