import { Component, computed, inject } from '@angular/core';
import { MarkdownLitePipe } from '../../pipes/markdown-lite.pipe';
import { FooterNavComponent } from '../footer-nav/footer-nav.component';
import { FooterLinkRowComponent } from '../footer-link-row/footer-link-row.component';
import { ContestoSito } from '../../../../site';
import { pickLocaleText } from '../../siteBuilder';
import { filterFooterByAuth, filterNavByAuth } from '../../shell-nav';
import { ShellNavService } from '../../services/shell-nav.service';
import { TranslateService } from '../../services/translate.service';
import { SessionStateService } from '../../services/session-state.service';
import { sessionRoles } from '../../utils/session-roles';

@Component({
    selector: 'app-footer',
    imports: [MarkdownLitePipe, FooterNavComponent, FooterLinkRowComponent],
    templateUrl: './footer.component.html',
    host: { class: 'd-block mt-auto' }
})
export class FooterComponent {
    private readonly translate = inject(TranslateService);
    private readonly sessionState = inject(SessionStateService);
    private readonly shellNav = inject(ShellNavService);

    /** Marchio acceso (`footer.marchio`): la descrizione passa nel suo mattoncino. */
    readonly marchio = ContestoSito.config.aspetto.footer.marchio !== null;
    /** Descrizione del sito risolta sulla lingua corrente (reattiva al cambio lingua). */
    readonly description = computed(() => pickLocaleText(ContestoSito.config.description, this.translate.currentLang()));
    /** Riga "small print" (default `© {anno} **{appName}** | {dirittiRiservatiAzienda}`, markdownLite
     *  nel template): vedi `ShellNavResolver.footerCopyright`/`defaultFooterCopyright` per l'override. */
    readonly footerCopyright = this.shellNav.footerCopyright;
    /** Toglie le voci che la sessione non può aprire (login e ruoli): stessa regola della navbar (`navItemVisible`). */
    readonly footerNavLinks = computed(() =>
        filterFooterByAuth(this.shellNav.footer(), this.sessionState.isLoggedIn(), sessionRoles(this.sessionState.session<unknown>())));
    /** La fascia accanto al copyright (`ShellNavResolver.legalStrip`, di serie Mappa del sito e pagine legali): una riga a
     *  sé invece di un'altra colonna, vedi `FooterLinkRowComponent`. Stesso filtro della sessione dei mattoncini. */
    readonly legalFooterLinks = computed(() =>
        filterNavByAuth(this.shellNav.legalStrip(), this.sessionState.isLoggedIn(), sessionRoles(this.sessionState.session<unknown>())));
}
