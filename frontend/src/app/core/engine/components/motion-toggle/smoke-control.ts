import { computed, inject, type Signal } from '@angular/core';
import { AppearanceService } from '../../services/appearance.service';
import { injectMediaQuery, injectPrefersReducedMotion } from '../../utils/breakpoints';
import { injectHydrated } from '../../utils/platform';
import { SMOKE_SPENTO_QUERY } from '../../smoke';

/** C'è uno smoke da fermare o riprendere: il design system lo accende e si muove, e chi legge non ha preferenze che lo tolgono
 *  («riduci movimento», contrasto elevato, colori forzati, meno trasparenze: `SMOKE_SPENTO_QUERY`). Le preferenze si sanno solo nel
 *  browser e contano dopo l'idratazione, così il primo disegno è quello del server. La stessa regola per `app-motion-pause` e
 *  `app-motion-toggle`: un controllo che non fa niente non compare. In un injection context. */
export function injectSmokeControllable(): Signal<boolean> {
    const available = inject(AppearanceService).smokeAvailable;
    const hydrated = injectHydrated();
    const reducedMotion = injectPrefersReducedMotion();
    const offByPreference = injectMediaQuery(SMOKE_SPENTO_QUERY);
    return computed(() => available && !(hydrated() && (reducedMotion() || offByPreference())));
}
