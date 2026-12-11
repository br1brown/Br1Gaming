import { DestroyRef, Injectable, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ContestoSito, type PageType } from '../../../site';
import { environment } from '../../../../environments/environment';
import { SessionStateService } from './session-state.service';
import { SessionRefreshService } from './session-refresh.service';
import { returnUrlParam } from '../login-return';
import { NotificationService } from './notification.service';
import { TranslateService } from './translate.service';
import { injectIsBrowser } from '../utils/platform';

/** Quanto prima della scadenza avvisare. Sotto questa durata di vita residua l'avviso non ha senso
 *  (token brevi di sviluppo, o sessione ripristinata all'ultimo): si passa direttamente alla scadenza. */
const AVVISO_PRIMA_MS = 2 * 60 * 1000;

/** Toast due minuti prima della scadenza della sessione, con «Resta connesso» (`POST /session/refresh`), e uno alla scadenza che da una pagina
 *  riservata porta al login col ritorno; lo stesso quando il server respinge la sessione (revocata). Un logout voluto
 *  (sessione tolta prima della scadenza) non mostra niente. */
@Injectable({ providedIn: 'root' })
export class SessionExpiryNoticeService {
    private readonly isBrowser = injectIsBrowser();
    private readonly token = inject(SessionStateService);
    private readonly notify = inject(NotificationService);
    private readonly translate = inject(TranslateService);
    private readonly router = inject(Router);
    private readonly refresher = inject(SessionRefreshService);
    private avvisoTimer: ReturnType<typeof setTimeout> | null = null;
    /** Ultima scadenza vista: distingue "scaduto" (arrivata) da "logout" (tolto prima). */
    private ultimaScadenza: number | null = null;

    constructor() {
        if (!this.isBrowser) return;
        effect(() => {
            const expiresAt = this.token.expiresAt();
            untracked(() => this.onScadenzaCambiata(expiresAt));
        });
        inject(DestroyRef).onDestroy(() => this.clearTimer());
    }

    private onScadenzaCambiata(expiresAt: number | null): void {
        this.clearTimer();
        if (expiresAt === null) {
            // Finita per scadenza, o perché il server ha respinto il token: per l'utente è lo stesso caso.
            const finita = this.ultimaScadenza !== null
                && (Date.now() >= this.ultimaScadenza - 1000 || this.token.rejected);
            this.ultimaScadenza = null;
            if (finita) this.onScaduta();
            return;
        }
        this.ultimaScadenza = expiresAt;
        const traQuanto = expiresAt - Date.now() - AVVISO_PRIMA_MS;
        // Vita residua troppo corta per un avviso sensato: niente, si va diretti alla scadenza.
        if (traQuanto < 5000) return;
        this.avvisoTimer = setTimeout(() => {
            if (this.token.expiresAt() !== expiresAt) return;   // sessione cambiata nel frattempo
            this.notify.toast(this.translate.translate('sessioneScadeTraAvviso', Math.round(AVVISO_PRIMA_MS / 60000)), 'warning', {
                durationMs: null,   // resta finché l'utente non sceglie: alla scadenza lo sostituisce l'avviso di scadenza
                action: { text: this.translate.translate('sessioneProlunga'), keepOpen: true, run: () => this.prolunga() },
            });
        }, Math.min(traQuanto, 2147483647));
    }

    /** `true` chiude l'avviso; un messaggio lo aggiorna lasciandolo aperto per consentire un nuovo tentativo. */
    private async prolunga(): Promise<boolean | string> {
        const esito = await this.refresher.refresh();
        if (esito === 'ok') {
            this.notify.toast(this.translate.translate('sessioneProlungata'), 'success');
            return true;
        }
        if (esito === 'limit') {
            this.notify.toast(this.translate.translate('sessioneNonProlungabile'), 'warning', { durationMs: 8000 });
            return true;
        }
        return this.translate.translate('sessioneProlungaErrore');
    }

    private onScaduta(): void {
        this.notify.toast(this.translate.translate('sessioneScadutaAvviso'), 'warning');
        // Pagina riservata (lei o un contenitore sopra di lei, come li marca routing.ts): lo stesso redirect del guard,
        // così il login riporta qui.
        let route = this.router.routerState.snapshot.root;
        while (route.firstChild) route = route.firstChild;
        if (!route.pathFromRoot.some(r => r.data['requiresAuth'] === true)) return;
        const pageType = route.data['pageType'] as PageType | undefined;
        const loginPage = ContestoSito.config.loginPage;
        if (loginPage == null) return;
        const lang = (route.data['lang'] as string | undefined) ?? environment.defaultLang;
        const path = ContestoSito.getPath(loginPage, lang);
        if (path) void this.router.navigate([path], { queryParams: { returnUrl: returnUrlParam(this.router.url, lang), returnPageType: pageType, reason: 'auth' } });
    }

    private clearTimer(): void {
        if (this.avvisoTimer !== null) clearTimeout(this.avvisoTimer);
        this.avvisoTimer = null;
    }
}
