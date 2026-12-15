import { computed, Injectable } from '@angular/core';
import { Identity } from '../dto/identity.dto';
import { ApiClient } from './base-api.service';

/** Sorgente condivisa dell'identità del sito (`GET /identity`): una sola `httpResource` per tutta
 *  l'app, ri-fetchata al cambio lingua. Arrivata, ha sempre una mail del titolare (il backend risponde
 *  503 senza); `identity()` è `null` mentre si carica o se il backend non la dà — footer e JSON-LD
 *  nascondono da sé le sezioni relative, le pagine legali rispondono 503 (`ContentResolver`). */
@Injectable({ providedIn: 'root' })
export class IdentityService extends ApiClient {
    private readonly resource = this.api_resource<Identity>('identity', undefined, { auth: false });

    /**
     * Identità corrente, o `null` se non ancora caricata / in errore.
     * `hasValue()` è `false` in stato d'errore: leggere `value()` lì lancerebbe, quindi si ricade su null.
     */
    readonly identity = computed<Identity | null>(() =>
        this.resource.hasValue() ? this.resource.value() ?? null : null);

    /** `true` mentre la risorsa è in caricamento (per eventuali placeholder). */
    readonly loading = this.resource.isLoading;

    /** L'identità chiesta una volta, per chi non può uscire senza (le pagine legali, `ContentResolver`): `ApiError` se il backend non
     *  la dà, e senza nome o mail del titolare un 503 col `type` `IDENTITY_CONTACT_MISSING_TYPE`. Silenziosa: l'errore è del chiamante. */
    fetchOnce(): Promise<Identity> {
        return this.api_get<Identity>('identity', undefined, { silent: true });
    }
}
