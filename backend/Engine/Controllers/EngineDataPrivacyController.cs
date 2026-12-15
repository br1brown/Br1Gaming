using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Backend.Engine;
using Backend.Models;
using Backend.Privacy;
using Backend.Security;

namespace Backend.Controllers;

/// <summary>Endpoint dell'engine per export/cancellazione dei dati personali: <c>GET /me/data</c>, <c>DELETE /me/data</c> e
/// <c>POST /me/data/erase</c>. Un progetto implementa <see cref="IPersonalDataStore{TErasure}"/> e scrive le sue scelte di
/// cancellazione in <see cref="DataErasureRequest"/> (Dominio, a contratto fisso: <c>backend/Models/DataErasureRequest.cs</c>, quel
/// nome di tipo, contenuto libero), non scrive controller.</summary>
[Route("me/data")]
public sealed class EngineDataPrivacyController : EngineProtectedController
{
    /// <summary>Le opzioni di <see cref="EngineJson.Web"/> senza omettere i <c>null</c>: nell'export un campo vuoto è un dato anche lui
    /// (chi chiede i suoi dati vede che il campo esiste e non ha valore), e <c>{ "data": null }</c> resta tale.</summary>
    private static readonly JsonSerializerOptions ExportJson = new(EngineJson.Web) { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never };

    private readonly IPersonalDataStore<DataErasureRequest> _store;
    private readonly ISessionRevocation _revocation;

    /// <inheritdoc cref="EngineDataPrivacyController"/>
    public EngineDataPrivacyController(IPersonalDataStore<DataErasureRequest> store, ISessionRevocation revocation, ILogger<EngineDataPrivacyController> logger)
        : base(logger)
    {
        _store = store;
        _revocation = revocation;
    }

    /// <summary>Esporta i dati personali come JSON in chiaro (artt. 15.3 e 20 GDPR: formato leggibile dall'interessato); la riservatezza la danno HTTPS e l'autenticazione. Risposta: <c>{ "data": … }</c> col valore di <see cref="IPersonalDataStore{TErasure}.ExportAsync"/> (la forma la decide lo store del progetto), <c>{ "data": null }</c> se non c'è nulla.</summary>
    [HttpGet]
    public async Task<IActionResult> Export(CancellationToken cancellationToken)
    {
        var data = await _store.ExportAsync(User, cancellationToken);
        // Dati personali: né il browser né un proxy ne tengono una copia.
        Response.Headers.CacheControl = "no-store";
        return new JsonResult(new { data }, ExportJson);
    }

    /// <summary>Cancella con le regole di serie: la <see cref="DataErasureRequest"/> vuota (<c>new()</c>). Senza corpo apposta: un
    /// <c>DELETE</c> con un corpo non ha significato definito (RFC 9110 §9.3.5) e proxy e client possono scartarlo, quindi le scelte di
    /// chi cancella passano da <see cref="EraseWithRequest"/>.</summary>
    [HttpDelete]
    public Task<IActionResult> Erase(CancellationToken cancellationToken) => EraseAsync(new DataErasureRequest());

    /// <summary>Cancella secondo la <see cref="DataErasureRequest"/> del corpo (JSON; corpo vuoto = la richiesta di serie), validata col
    /// validator del progetto se c'è. Stesso effetto di <see cref="Erase"/> per tutto il resto.</summary>
    [HttpPost("erase")]
    public async Task<IActionResult> EraseWithRequest(CancellationToken cancellationToken)
    {
        // Il corpo lo legge l'azione e non il model binding: un errore esce dall'handler centrale (localizzato) come ogni altro, e un
        // corpo vuoto vale la richiesta di serie invece di un 400.
        // Una richiesta di cancellazione è qualche scelta, non un documento: oltre 64 KB è rifiutata prima di leggerla tutta.
        const int maxBodyBytes = 64 * 1024;
        if (Request.ContentLength > maxBodyBytes)
            throw new PayloadTooLargeException();
        using var body = new MemoryStream();
        var chunk = new byte[8 * 1024];
        int read;
        while ((read = await Request.Body.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (body.Length + read > maxBodyBytes)
                throw new PayloadTooLargeException();
            body.Write(chunk, 0, read);
        }

        var json = body.ToArray();
        DataErasureRequest? request;
        try
        {
            request = json.AsSpan().Trim(" \t\r\n"u8).IsEmpty
                ? new DataErasureRequest()
                : JsonSerializer.Deserialize<DataErasureRequest>(json, EngineJson.Web);
        }
        catch (JsonException)
        {
            throw new DecodingException();
        }
        if (request is null)
            throw new InvalidParametersException();
        if (HttpContext.RequestServices.GetService<IValidator<DataErasureRequest>>() is { } validator)
            await validator.EnsureValidAsync(request, cancellationToken);
        return await EraseAsync(request);
    }

    /// <summary>Revoca la sessione, poi cancella/anonimizza i dati, account incluso (vedi <see cref="IPersonalDataStore{TErasure}.EraseAsync"/>):
    /// ogni token emesso fino a questo istante per questa sessione è respinto con 401 al prossimo uso (<see cref="ISessionRevocation"/>).
    /// Revocare prima chiude la finestra in cui una richiesta parallela con lo stesso token potrebbe registrare di nuovo l'id
    /// dell'utente mentre i dati si cancellano; se la cancellazione fallisce, si rientra col login e una nuova richiesta la ripete.
    /// Il cookie della sessione sparisce con la risposta 204.</summary>
    private async Task<IActionResult> EraseAsync(DataErasureRequest request)
    {
        await _revocation.RevokeAsync(User, HttpContext.RequestAborted);
        // Sessione già revocata: la cancellazione va portata a termine anche se il client si è disconnesso nel frattempo.
        await _store.EraseAsync(User, request, CancellationToken.None);
        SessionCookie.Delete(Response);
        return NoContent();
    }
}
