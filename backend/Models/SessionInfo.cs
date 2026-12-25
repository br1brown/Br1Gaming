using Backend.Security;

namespace Backend.Models;

/// <summary>
/// Payload di sessione nel claim "session" del JWT (leggibile via <c>User.GetSession&lt;SessionInfo&gt;()</c>).
/// Deve rispecchiare a mano <c>frontend/src/app/core/dto/session.dto.ts</c> (niente codegen). Solo dati pubblici
/// (il JWT è leggibile dal client in chiaro). Esempio del template — adatta i campi al progetto.
/// <see cref="ISessionSubject"/> dice alla revoca chi è l'utente (<see cref="UserId"/>): nome e ruoli possono cambiare fra un
/// login e l'altro, e una revoca copre comunque ogni token dello stesso utente. Toglierla riporta la chiave al payload intero.
/// </summary>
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
