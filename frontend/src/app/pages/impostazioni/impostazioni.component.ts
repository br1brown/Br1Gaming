import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { MotionToggleComponent } from '../../core/engine/components/motion-toggle/motion-toggle.component';
import { LogoutDirective } from '../../core/engine/directives/logout.directive';
import { AuthService } from '../../core/services/auth.service';

/** Pagina riservata della demo (`requiresAuth`: in menu solo da loggati): i dati della sessione, le preferenze e l'uscita. */
@Component({
    selector: 'app-impostazioni',
    imports: [TranslatePipe, MotionToggleComponent, LogoutDirective],
    templateUrl: './impostazioni.component.html',
})
export class ImpostazioniComponent extends PageBaseComponent<void> {
    /** Il payload di sessione del token (`SessionInfo`), `null` se non si è entrati. */
    protected readonly session = inject(AuthService).session;
}
