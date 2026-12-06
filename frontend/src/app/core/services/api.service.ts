import { Injectable } from '@angular/core';
// <DEMO_BLOCK_START>
import { HttpParams } from '@angular/common/http';
// <DEMO_BLOCK_END>
import { BaseApiService } from '../engine/services/base-api.service';

/** Endpoint backend. Aggiungere il path qui, poi il metodo pubblico sotto. */
const API = {
// <DEMO_BLOCK_START>
    social: 'social',
// <DEMO_BLOCK_END>
} as const;

/**
 * Client HTTP: un metodo pubblico per ogni endpoint del progetto. Errori gestiti dall'apiErrorInterceptor;
 * `{ silent: true }` li lascia al chiamante (UI d'errore propria). Gli endpoint dell'Engine (blob, health,
 * login in `EngineAuthService`) arrivano già dall'Engine: non vanno ridichiarati qui.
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

}
