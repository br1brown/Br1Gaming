using Microsoft.AspNetCore.Mvc;
using Backend.Identity;
using Backend.Models;
using Backend.Models.Identity;

namespace Backend.Controllers;

/// <summary>Endpoint dell'Engine che espone l'identità del sito localizzata: <c>GET /identity</c>. Solo API key, non login. L'identità ha
/// sempre il nome e una mail del titolare: senza uno dei due, 503 <see cref="IdentityContactMissingException"/>.</summary>
[Route("identity")]
public sealed class EngineIdentityController : EngineApiController
{
    private readonly IIdentityStore _store;

    /// <summary>Inietta lo store identità e il logger.</summary>
    public EngineIdentityController(IIdentityStore store, ILogger<EngineIdentityController> logger)
        : base(logger)
    {
        _store = store;
    }

    /// <summary>Identità del sito nella lingua della richiesta. L'unico controllo sull'identità composta (file, <c>ComposeIdentityAsync</c>
    /// o uno <see cref="IIdentityStore"/> del progetto): senza il nome del titolare o una sua mail valida lancia
    /// <see cref="IdentityContactMissingException"/>, mai all'avvio, perché un'identità dinamica può arrivare dopo.</summary>
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var identity = await _store.GetIdentityAsync(CurrentLanguage, cancellationToken);
        var mancanti = new List<string>(2);
        if (!HasOwnerName(identity)) mancanti.Add("il nome del titolare (ragioneSociale o titolareDelTrattamento.nome)");
        if (!IdentityContacts.HasEmail(identity)) mancanti.Add("una mail del titolare valida (contatti.email o contatti.pec)");
        if (mancanti.Count > 0)
        {
            Logger.LogError(
                "GET /identity: all'identità del sito manca {Mancanti}: il frontend non parte e le pagine legali rispondono 503. " +
                "Compila backend/data/identity.json, o l'identità composta in ComposeIdentityAsync / nello IIdentityStore del progetto.",
                string.Join(" e ", mancanti));
            throw new IdentityContactMissingException();
        }
        return Ok(identity);
    }

    /// <summary>Il nome del titolare è <c>ragioneSociale</c> (l'azienda, o la persona che gestisce il sito) o, quando è un altro,
    /// <c>titolareDelTrattamento.nome</c>: l'informativa deve dire chi è il titolare, oltre a come contattarlo (art. 13 GDPR).</summary>
    private static bool HasOwnerName(SiteIdentity? identity) =>
        !string.IsNullOrWhiteSpace(identity?.RagioneSociale) || !string.IsNullOrWhiteSpace(identity?.TitolareDelTrattamento?.Nome);
}
