import { Injectable } from '@angular/core';
import { BaseApiService } from './base-api.service';

/** Logout con effetto sul server (`POST /session/logout`): il login di questo dispositivo smette di valere anche lì, gli altri restano. */
@Injectable({ providedIn: 'root' })
export class SessionLogoutService extends BaseApiService {
    /** Avvisa il server e toglie subito il token, senza aspettare la risposta: si esce anche offline. */
    logout(): void {
        if (this.tokenService.isLoggedIn()) {
            // Fuori dall'interceptor degli errori: un 401 qui (token già respinto) non è un avviso di sessione scaduta.
            this.http.post(this.resolveUrl('session/logout'), {}, { headers: this.build_api_Headers() }).subscribe({ error: () => undefined });
        }
        this.tokenService.clear();
    }
}
