import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { MotionToggleComponent } from '../../core/engine/components/motion-toggle/motion-toggle.component';
import { AuthService } from '../../core/services/auth.service';
import { ContestoSito, PageType } from '../../site';

/** Pagina riservata della demo (`requiresAuth`, voce di menu `authOnly`): i dati della sessione, le preferenze e l'uscita. */
@Component({
    selector: 'app-impostazioni',
    imports: [TranslatePipe, MotionToggleComponent],
    templateUrl: './impostazioni.component.html',
})
export class ImpostazioniComponent extends PageBaseComponent<void> {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);

    /** Il payload di sessione del token (`SessionInfo`), `null` se non si è entrati. */
    protected readonly session = this.auth.session;

    /** Esce e torna alla home: questa pagina, riservata, non si può più vedere. */
    protected async logout(): Promise<void> {
        this.auth.logout();
        await this.router.navigateByUrl(ContestoSito.getPath(PageType.Home, this.translate.currentLang()) ?? '/');
    }
}
