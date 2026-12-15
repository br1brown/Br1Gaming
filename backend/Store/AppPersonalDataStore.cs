using System.Security.Claims;
using Backend.Models;
using Backend.Privacy;
using Backend.Security;
using Backend.Services;

namespace Backend.Store;

/// <summary>
/// Sorgente dei dati personali di proprietà del progetto, dietro <c>GET /me/data</c>, <c>DELETE /me/data</c> e
/// <c>POST /me/data/erase</c> (vince sul default vuoto <c>NullPersonalDataStore</c>). Unico punto di aggregazione: export e oblio
/// degli store di dominio passano da qui; la parte account è delegata ad <see cref="AccountService"/>, i file caricati ad
/// <see cref="AppBlobStore"/>. L'Engine non sa cosa c'è dentro: passa l'utente e la <see cref="DataErasureRequest"/>.
/// </summary>
public class AppPersonalDataStore : IPersonalDataStore<DataErasureRequest>
{
    private readonly AccountService _accounts;
    private readonly AppBlobStore _blobs;

    /// <inheritdoc cref="AppPersonalDataStore"/>
    public AppPersonalDataStore(AccountService accounts, AppBlobStore blobs)
    {
        _accounts = accounts;
        _blobs = blobs;
    }

    /// <inheritdoc />
    public async Task<object?> ExportAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        var session = user.GetSession<SessionInfo>();
        if (session is null)
            return null;
        // Sempre un oggetto per chi ha una sessione: l'account (identificativo, nome, ruoli) è già un dato personale (art. 15.3 e 20
        // GDPR), anche senza un caricamento. Poi i file caricati ancora presenti, con l'indirizzo di download relativo alle API
        // (GET blob/{slug}): sono dati forniti dall'interessato, che deve poterli riprendere (art. 20). Con store di dominio reali si
        // aggregano qui (profilo, ordini...).
        var account = await _accounts.ExportAccountAsync(session, cancellationToken);
        var uploads = _blobs.OwnedBy(session.UserId)
            .Select(f => new { slug = f.Slug, url = $"blob/{Uri.EscapeDataString(f.Slug)}", description = f.Description, uploadedAt = f.SavedAt })
            .ToList();
        return new { account, uploads };
    }

    /// <inheritdoc />
    public async Task EraseAsync(ClaimsPrincipal user, DataErasureRequest request, CancellationToken cancellationToken = default)
    {
        var session = user.GetSession<SessionInfo>();
        if (session is null)
            return; // token senza payload di sessione: nessun dato a cui risalire

        // Il template cancella tutto: prima i dati di dominio (i file caricati), l'account per ultimo, così se una cancellazione a
        // monte fallisce l'utente esiste ancora e può riprovare. Un progetto che lascia qualcosa (contenuti pubblicati resi anonimi,
        // dati con obbligo di conservazione) lo decide qui, con le scelte che mette in DataErasureRequest, e lo scrive nella Privacy
        // Policy. La sessione l'ha già revocata l'Engine prima di chiamare questo metodo: un caricamento con lo stesso token il cui
        // file finisce di arrivare adesso è respinto (401) prima di arrivare allo store.
        _blobs.DeleteAllOwnedBy(session.UserId);
        await _accounts.DeleteAccountAsync(session, cancellationToken);
    }
}
