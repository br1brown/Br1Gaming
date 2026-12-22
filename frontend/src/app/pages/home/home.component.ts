import { Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { SITE_CONFIG } from '../../core/engine/siteBuilder';
import { PageType } from '../../site';
import { GIOCHI, STRUMENTI } from '../app.pages';
import { CampanelliComponent } from './campanelli/campanelli.component';
import { StradaComponent, type Edificio } from './strada/strada.component';

/** Gli edifici delle storie, per slug: una storia nuova, finché non ne ha uno, mostra la copertina. */
const EDIFICI_STORIE: Readonly<Record<string, string>> = {
    'poveri-maschi': 'strada.poveri-maschi',
    'magrogamer09': 'strada.magrogamer',
    'sopravvivi-agli-usa': 'strada.usa',
};

/**
 * Home: la strada di Br1Gaming, divisa in quattro sezioni che si distinguono al volo per titolo, colore
 * e formato. Giochi (registro GIOCHI) e strumenti (STRUMENTI) vengono da `app.pages.ts`, storie e
 * generatori dal backend: una voce nuova compare da sola nella sua sezione.
 */
@Component({
    selector: 'app-home',
    imports: [TranslatePipe, StradaComponent, CampanelliComponent],
    templateUrl: './home.component.html',
})
export class HomeComponent extends PageBaseComponent<unknown> {
    /** Nome del sito dalla config (niente stringhe hardcoded nel titolo). */
    protected readonly appName = inject(SITE_CONFIG).appName;

    protected readonly giochi: readonly Edificio[] = GIOCHI.map(g => ({
        id: g.pageType, pageType: g.pageType, nome: g.nome, immagine: g.edificio,
    }));

    protected readonly strumenti: readonly Edificio[] = STRUMENTI.map(s => ({
        id: s.pageType, pageType: s.pageType, nome: s.nomeMenu ?? s.nome, descrizione: s.slogan, immagine: s.edificio,
    }));

    private readonly catalogo = this.api.storiesResource();
    protected readonly storie = computed<Edificio[]>(() => (this.catalogo.value() ?? []).map(s => ({
        id: s.slug,
        pageType: PageType.Storia,
        params: { slug: s.slug },
        nome: s.title.split(' - ')[0],   // sulla targa il sottotitolo non ci sta
        descrizione: s.description ?? undefined,
        immagine: EDIFICI_STORIE[s.slug],
        copertina: s.cover ? this.api.getBlobUrl(s.cover, true, 640) : undefined,
    })));
}
