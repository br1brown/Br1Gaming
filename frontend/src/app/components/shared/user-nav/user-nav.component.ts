import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '../../../core/engine/pipes/translate.pipe';
import { LoginLinkDirective } from '../../../core/engine/directives/login-link.directive';
import { LogoutDirective } from '../../../core/engine/directives/logout.directive';
import { injectHasRole } from '../../../core/engine/services/auth.service';
import { TranslateService } from '../../../core/engine/services/translate.service';
import { injectUniqueId } from '../../../core/engine/services/unique-id.service';
import { injectDismiss } from '../../../core/engine/utils/dismiss';
import { AuthService } from '../../../core/services/auth.service';
import { Ruoli } from '../../../core/dto/session.dto';
import { ContestoSito } from '../../../site';

/**
 * Il menu utente del sito (`shell.menuUtente` in site.ts): «Accedi» da visitatore, da loggato un menu a tendina col nome e il
 * ruolo ed «Esci». Markup e voci sono del progetto (una pagina «Account», un cambio password: endpoint e modale tuoi); le
 * azioni vengono dall'Engine (`appLoginLink`, `appLogout`). La navbar lo carica nel browser dopo il primo disegno, quindi la
 * sessione si legge direttamente da `AuthService`: non c'è una versione del server da idratare.
 */
@Component({
    selector: 'app-user-nav',
    imports: [TranslatePipe, LoginLinkDirective, LogoutDirective],
    templateUrl: './user-nav.component.html',
    styleUrl: './user-nav.component.scss',
    host: { class: 'contents' }
})
export class UserNavComponent {
    protected readonly auth = inject(AuthService);
    private readonly translate = inject(TranslateService);

    /** Il nome della sessione, o `null` (allora il bottone dice «Account»). */
    protected readonly nome = computed(() => this.auth.session()?.displayName?.trim() || null);
    /** Il badge accanto al nome. */
    protected readonly isAdmin = injectHasRole(Ruoli.Admin);
    /** Il titolo della pagina di login per la voce «Accedi»; `null` con login riservato (nessun link in navbar). */
    protected readonly voceAccedi = computed(() => {
        const login = ContestoSito.config.loginPage;
        if (!ContestoSito.config.showLoginInHeader || !login) return null;
        return ContestoSito.getPageInfo(login, this.translate.currentLang())?.title ?? null;
    });

    /** Menu a tendina: Escape e click fuori lo chiudono, il focus torna al bottone. */
    protected readonly open = signal(false);
    protected readonly menuId = injectUniqueId('user-nav-menu');
    private readonly toggleEl = viewChild<ElementRef<HTMLElement>>('toggleEl');

    constructor() {
        injectDismiss({ open: this.open, close: () => this.open.set(false), returnFocus: () => this.toggleEl()?.nativeElement });
    }
}
