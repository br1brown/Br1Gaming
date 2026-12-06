import { Directive, ElementRef, inject } from '@angular/core';
import { Router } from '@angular/router';
import { EngineAuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { TranslateService } from '../services/translate.service';
import { LeaveGuardService } from '../services/leave-guard.service';
import { NavMenuState } from '../nav-menu-state';
import { captureFocusReturn } from '../utils/dismiss';

/**
 * Su un bottone o una voce di menu: «Esci» con la conferma dell'Engine e la domanda sulle modifiche non salvate, poi il logout (anche sul server, solo per questo
 * dispositivo) e la rotta ricaricata, così i guard la rivalutano e una pagina riservata porta al login.
 *
 * ```html
 * <button type="button" class="dropdown-item" appLogout>Esci</button>
 * ```
 */
@Directive({
    selector: '[appLogout]',
    host: { '(click)': 'logout()' },
})
export class LogoutDirective {
    private readonly router = inject(Router);
    private readonly auth = inject(EngineAuthService);
    private readonly notification = inject(NotificationService);
    private readonly translate = inject(TranslateService);
    private readonly leaveGuard = inject(LeaveGuardService);
    private readonly menuState = inject(NavMenuState, { optional: true });
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    protected async logout(): Promise<void> {
        const restoreFocus = captureFocusReturn(this.host.nativeElement);
        this.menuState?.requestClose();
        const confirmed = await this.notification.confirm(
            this.translate.translate('logoutConfermaTitolo'),
            this.translate.translate('logoutConfermaTesto'),
            { icon: 'warning' }
        );
        if (!confirmed) {
            restoreFocus();   // la voce che l'ha aperta è sparita col menu: il focus non resta sul `body`
            return;
        }

        // Le modifiche non salvate si chiedono adesso, a sessione ancora valida: dopo il logout «Salva» risponderebbe 401.
        if (!(await this.leaveGuard.canLeave())) {
            restoreFocus();
            return;
        }

        this.auth.logout();
        const currentUrl = this.router.url;
        await this.leaveGuard.withoutAsking(async () => {
            await this.router.navigateByUrl('/', { skipLocationChange: true });
            await this.router.navigateByUrl(currentUrl);
        });
    }
}
