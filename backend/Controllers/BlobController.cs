using Backend.Blob;
using Backend.Models;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

/// <summary>
/// I caricamenti del progetto: <c>POST blob/up</c>, <c>GET/PUT/DELETE blob/{slug}</c>, con <see cref="UploadDetails"/> come DTO.
/// L'involucro di sicurezza (login, dimensione, estensioni, firma delle immagini, intestazioni della risposta) è della base
/// dell'Engine; dove finiscono i file lo decide <c>IBlobStore&lt;UploadDetails&gt;</c> (<c>Store/AppBlobStore.cs</c>). Un altro tipo
/// di file con altre regole è un altro controller con il suo DTO, la sua rotta e il suo store; limite e estensioni si cambiano qui
/// sovrascrivendo <c>MaxUploadSizeBytes</c> e <c>AllowedExtensions</c>.
/// </summary>
[Route("blob")]
public sealed class BlobController : EngineBlobController<UploadDetails>
{
    /// <summary>Inietta lo store dei caricamenti del progetto.</summary>
    public BlobController(IBlobStore<UploadDetails> store, ILogger<BlobController> logger)
        : base(store, logger)
    {
    }
}
