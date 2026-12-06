/** Payload di `POST /auth/login`: i nomi dei campi sono quelli del record C# `LoginRequest` del backend. */
export interface LoginRequest {
    username: string;
    pwd: string;
}

/** Risposta di `POST /auth/login`. Gli errori arrivano come HTTP (ProblemDetails), tradotti per stato da `EngineAuthService.login`. */
export interface LoginResult {
    valid: boolean;
    token?: string;
}

