import { Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AssetDirective } from '../../directives/asset.directive';
import { ShellNavService } from '../../services/shell-nav.service';
import { TranslateService } from '../../services/translate.service';
import { injectIsPathActive } from '../../utils/route-active';
import { toKebabCaseLabel } from '../../design-system-presets';
import { ContestoSito } from '../../../../site';

/** Prima colonna del footer con `footer.marchio`: icona e nome del sito come nella navbar (`navbar.marchio` del design
 *  system: icona, nome, font), link alla home, e sotto la descrizione del sito. Sulla home il marchio non è un link. */
@Component({
    selector: 'app-footer-marchio',
    imports: [NgTemplateOutlet, RouterLink, AssetDirective],
    templateUrl: './footer-marchio.component.html',
})
export class FooterMarchioComponent {
    private readonly shellNav = inject(ShellNavService);
    private readonly translate = inject(TranslateService);
    protected readonly isActive = injectIsPathActive();

    /** Descrizione del sito nella lingua corrente; vuota = niente paragrafo. */
    readonly description = input<string | null | undefined>(null);

    private readonly marchio = ContestoSito.config.aspetto.navbar.marchio;
    readonly appName = ContestoSito.config.appName;
    readonly nameClass = this.marchio.font ? `font-${toKebabCaseLabel(this.marchio.font)}` : '';
    /** Icona e nome spenti nella navbar: la colonna tiene la sola descrizione, senza link. */
    readonly brandVisible = this.marchio.icona || this.marchio.nome;
    readonly homePath = computed<string | null>(() => ContestoSito.config.homePage != null
        ? ContestoSito.getPath(ContestoSito.config.homePage, this.translate.currentLang())
        : null);

    private readonly iconFailed = signal<string | null>(null);
    /** Icona di brand (`ShellNavService.brandIcon`), se il marchio la mostra e si è caricata. */
    readonly icon = computed<string | null>(() => {
        const icon = this.marchio.icona ? this.shellNav.brandIcon() : null;
        return icon && this.iconFailed() !== icon ? icon : null;
    });
    /** Il nome si vede se il marchio lo mostra o se manca l'icona; altrimenti resta per gli screen reader. */
    readonly nameVisible = computed(() => this.marchio.nome || !this.icon());

    onIconError(): void {
        const icon = this.icon();
        if (icon) this.iconFailed.set(icon);
    }
}
