import { Component, DestroyRef, computed, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ApiService } from '../../../core/services/api.service';
import { NotificationService } from '../../../core/engine/services/notification.service';
import { TranslateService } from '../../../core/engine/services/translate.service';
import { AssetDirective } from '../../../core/engine/directives/asset.directive';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { applyPathParams } from '../../../core/engine/siteBuilder';
import { GeneratorInfo } from '../../../core/dto/generator.dto';
import { ContestoSito, PageType } from '../../../site';
import { GeneratorPlayComponent } from '../../../components/shared/generator-play/generator-play.component';

/**
 * Il citofono della home: un campanello per generatore, dall'alto (il più caustico) in basso (il
 * più innocuo), nell'ordine del catalogo (`Info.Order` nel backend). Suonare apre una modale con il
 * riquadro del generatore (`app-generator-play` in modalità anteprima): un testo generato in quel
 * momento, mi piace e condividi, e il link alla pagina per generarne altri. Ogni volta che si
 * suona risponde un inquilino diverso: il testo si genera all'apertura.
 */
@Component({
    selector: 'app-citofono',
    imports: [AssetDirective, TranslatePipe],
    templateUrl: './citofono.component.html',
})
export class CitofonoComponent {
    private readonly api = inject(ApiService);
    private readonly notify = inject(NotificationService);
    private readonly translate = inject(TranslateService);
    private readonly document = inject(DOCUMENT);
    private readonly destroyRef = inject(DestroyRef);

    private readonly resource = this.api.generatorsResource();
    readonly loading = this.resource.isLoading;
    readonly generatori = computed<GeneratorInfo[]>(() => this.resource.value() ?? []);
    /** Le due colonne della pulsantiera, da leggere dall'alto in basso: la prima metà a sinistra, il
     *  resto a destra. Ogni campanello porta il suo numero di piano (la posizione nel catalogo). */
    protected readonly colonne = computed(() => {
        const tutti = this.generatori().map((gen, i) => ({ gen, piano: String(i + 1).padStart(2, '0') }));
        const meta = Math.ceil(tutti.length / 2);
        return [tutti.slice(0, meta), tutti.slice(meta)].filter(c => c.length > 0);
    });
    /** Campanelli finti durante il caricamento, per colonna: la placca ha già la sua altezza. */
    protected readonly segnaposto = Array.from({ length: 5 }, (_, i) => i);

    protected suona(gen: GeneratorInfo, bottone: HTMLElement): void {
        this.notify.modal(GeneratorPlayComponent, {
            title: gen.name,
            dialogClass: 'modal-dialog-centered',
            inputs: { generator: gen, pageUrl: this.urlPagina(gen.slug), mode: 'anteprima' },
            returnFocusTo: bottone,
            key: 'citofono',
            owner: this.destroyRef,
        });
    }

    /** Indirizzo assoluto della pagina del generatore: base del link di un «mi piace» dato nella modale. */
    private urlPagina(slug: string): string {
        const path = ContestoSito.getPageInfo(PageType.Generatore, this.translate.currentLang())?.path ?? 'generatori/:slug';
        const relativo = applyPathParams(path, { slug }, 'citofono');
        return new URL(relativo.startsWith('/') ? relativo : `/${relativo}`, this.document.location.origin).toString();
    }
}
