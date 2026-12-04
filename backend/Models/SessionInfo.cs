namespace Backend.Models;

/// <summary>
/// Payload di sessione nel claim "session" del JWT (leggibile via <c>User.GetSession&lt;SessionInfo&gt;()</c>).
/// Deve rispecchiare a mano <c>frontend/src/app/core/dto/session.dto.ts</c> (niente codegen). Solo dati pubblici
/// (il JWT è leggibile dal client in chiaro). Esempio del template — adatta i campi al progetto.
/// Il JSON serializzato è anche la chiave della revoca di default (<c>SessionRevocation.SessionKey</c>): deve restare
/// uguale per lo stesso utente fra un login e l'altro. Un campo che cambia (nome visualizzato, ruoli) crea una chiave
/// nuova, e revocare la sessione col payload nuovo non respinge i token emessi col vecchio fino alla loro scadenza.
/// Qui <see cref="DisplayName"/> e <see cref="Roles"/> sono comodi alla demo ma non identificativi: con account i cui nomi
/// o ruoli cambiano, la revoca va fatta per account (<c>CachedSessionRevocation</c>, chiave l'id dell'account).
/// </summary>
public record SessionInfo
{
    /// <summary>Identificativo del principale autenticato.</summary>
    public string UserId { get; init; } = "";

    /// <summary>Nome visualizzato dell'utente.</summary>
    public string DisplayName { get; init; } = "";

    /// <summary>Ruoli applicativi (di dominio, distinti dal ruolo JWT "Authenticated").</summary>
    public string[] Roles { get; init; } = [];
}
