namespace Backend.Models;

/// <summary>
/// I ruoli applicativi del progetto, scritti una volta: <c>SessionInfo.Roles</c> (emessi da <c>AccountService</c>),
/// <c>[Authorize(Roles = Ruoli.Admin)]</c>, i controlli nei servizi. Il confronto è esatto, maiuscole comprese
/// (<c>Admin</c> e <c>admin</c> sono due ruoli diversi): un nome scritto a mano altrove rischia di non coincidere mai.
/// Specchio lato client: <c>Ruoli</c> in <c>frontend/src/app/core/dto/session.dto.ts</c>, da tenere allineato a mano.
/// </summary>
public static class Ruoli
{
    /// <summary>Amministratore: tocca anche i file caricati da altri (<c>AppBlobStore</c>).</summary>
    public const string Admin = "admin";
}
