/**
 * Payload di sessione dal claim "session" del JWT. Rispecchia a mano il record C#
 * `backend/Models/SessionInfo.cs` (niente codegen); chiavi camelCase (serializzazione JSON "Web").
 * Esempio del template — adatta i campi di dominio insieme al record C#.
 */
export interface SessionInfo {
    userId: string;
    displayName: string;
    roles: string[];
}

/**
 * I ruoli applicativi, scritti una volta: `requiresRole` delle pagine, `injectHasRole`, le etichette del menu utente.
 * Specchio di `backend/Models/Ruoli.cs`, da tenere allineato a mano: il confronto è esatto, maiuscole comprese.
 */
export const Ruoli = {
    Admin: 'admin',
} as const;
