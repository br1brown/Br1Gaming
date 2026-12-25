using Backend.Security;

namespace Backend.Models;

/// <summary>Payload di sessione nel claim "session" del JWT (<c>User.GetSession&lt;SessionInfo&gt;()</c>), da adattare al progetto. Solo dati
/// pubblici (il client lo legge in chiaro) e gli stessi campi, a mano, di <c>frontend/src/app/core/dto/session.dto.ts</c>.
/// <see cref="ISessionSubject"/> dice alla revoca chi è l'utente: toglierla riporta la chiave al payload intero.</summary>
public record SessionInfo : ISessionSubject
{
    string ISessionSubject.SessionSubject => UserId;

    /// <summary>Identificativo del principale autenticato.</summary>
    public string UserId { get; init; } = "";

    /// <summary>Nome visualizzato dell'utente.</summary>
    public string DisplayName { get; init; } = "";

    /// <summary>Ruoli applicativi (di dominio, distinti dal ruolo JWT "Authenticated").</summary>
    public string[] Roles { get; init; } = [];
}
