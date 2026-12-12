/** Payload di `POST /auth/login`: i nomi dei campi sono quelli del record C# `LoginRequest` del backend. */
export interface LoginRequest {
    username: string;
    pwd: string;
}

/** Risposta di `POST /auth/login` e `POST /session/refresh` (record C# `SessionState`): il payload di sessione del progetto e la scadenza
 *  in ms. Il token resta nel cookie HttpOnly. Gli errori del login arrivano come HTTP (ProblemDetails), tradotti per stato da `EngineAuthService.login`. */
export interface SessionState {
    session: object;
    expiresAt: number;
}

