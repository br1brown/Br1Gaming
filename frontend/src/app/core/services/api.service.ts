import { Injectable } from '@angular/core';
// <DEMO_BLOCK_START>
import { HttpParams } from '@angular/common/http';
// <DEMO_BLOCK_END>
import { LoginRequest, LoginResult } from '../dto/auth.dto';
import { BaseApiService } from '../engine/services/base-api.service';

/** Endpoint backend. Aggiungere il path qui, poi il metodo pubblico sotto. */
const API = {
// <DEMO_BLOCK_START>
    social: 'social',
// <DEMO_BLOCK_END>
    login: 'auth/login',
} as const;

/**
 * Client HTTP: un metodo pubblico per ogni endpoint del progetto. Errori gestiti dall'apiErrorInterceptor;
 * `{ silent: true }` li lascia al chiamante (UI d'errore propria). Gli endpoint dell'Engine (blob, health)
 * arrivano già da `BaseApiService`: non vanno ridichiarati qui.
 * ⚙️ Contratto Engine: `PageBaseComponent` la inietta come `this.api` — non rinominare la classe.
 */
@Injectable({ providedIn: 'root' })
export class ApiService extends BaseApiService {

    // <DEMO_BLOCK_START>
    /**
     * Recupera i link ai social. `nomi`: filtro opzionale — genera query a chiavi ripetute
     * (`?nomi=facebook&nomi=instagram`).
     */
    getSocial(nomi?: string[]): Promise<Record<string, string>> {
        let params = new HttpParams();
        if (nomi?.length) {
            nomi.forEach(n => params = params.append('nomi', n));
        }
        return this.api_get<Record<string, string>>(API.social, params);
    }
    // <DEMO_BLOCK_END>

    /**
     * Login: invia le credenziali. `silent: true` → niente notifica automatica, l'esito (anche
     * l'errore) lo gestisce inline il form di login via AuthService.
     */
    login(username: string, password: string): Promise<LoginResult> {
        const request: LoginRequest = { username, pwd: password };
        return this.api_post<LoginResult>(API.login, request, { silent: true });
    }

}
