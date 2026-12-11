import { Injectable } from '@angular/core';
import { EngineAuthService } from '../engine/services/auth.service';
import type { SessionInfo } from '../dto/session.dto';

/**
 * Autenticazione del progetto: quella dell'Engine (login, logout, ruoli), con la sessione tipizzata sul
 * `SessionInfo` di progetto (`auth.session()?.displayName`). Nessun metodo da riscrivere: l'Engine chiama da sé
 * `POST auth/login`. Le chiamate di account del progetto (un cambio password) si aggiungono qui, e lo stato di sessione
 * che restituiscono si salva con `this.sessionState.store(stato)` (ricetta «Cambio password» in AGENTS.md). L'Engine non importa
 * questo file: è `app.config.ts` a dare questa classe a chi chiede `EngineAuthService`, quindi l'istanza è una sola
 * e un `logout()` ridefinito qui vale anche per `appLogout`.
 * ⚙️ Contratto: path, nome della classe e `extends EngineAuthService` restano.
 */
@Injectable({ providedIn: 'root' })
export class AuthService extends EngineAuthService<SessionInfo> { }
