using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using Backend.Blob;
using Backend.Engine;
using Backend.Models;
using Backend.Models.Configuration;
using Backend.Security;

namespace Backend.Controllers;

/// <summary>Larghezze della variante web-ottimizzata (<c>?webopt=true&amp;size=N</c>) di ogni controller dei caricamenti.</summary>
internal static class WebOptSizes
{
    /// <summary>
    /// Whitelist FISSA (Engine, non per-progetto) delle dimensioni richiedibili, in ordine crescente. Deve restare identica a
    /// <c>ALLOWED_WIDTHS</c> in <c>frontend/src/app/core/engine/asset-config.ts</c> (fonte "vera", anche literal type <c>AssetWidth</c>):
    /// nessuna generazione cross-linguaggio, la coppia la controlla in CI <c>scripts/test/webopt-sizes-check.sh</c>.
    /// </summary>
    public static readonly int[] AllowedWebOptSizes = [125, 320, 480, 512, 640, 768, 1024, 1080, 1366, 1600, 1920];

    /// <summary>Dimensione per un <c>size</c> assente o fuori whitelist: la MEDIANA di <see cref="AllowedWebOptSizes"/> (non la più
    /// grande, non un 400: un client con valori a caso non deve trovare sistematicamente l'immagine più pesante né un errore da gestire).</summary>
    public const int DefaultWebOptSize = 768;

    /// <summary>Decodifiche <c>webopt</c> in corso al massimo: una per core, per tutti i controller dei caricamenti insieme (un campo
    /// statico della base generica sarebbe uno per tipo di DTO).</summary>
    public static readonly SemaphoreSlim ResizeSlots = new(Math.Max(1, Environment.ProcessorCount));
}

/// <summary>
/// Base dei controller dei caricamenti: <c>POST up</c>, <c>GET/PUT/DELETE {slug}</c> sotto la rotta del controller concreto del
/// Dominio, che sceglie il proprio DTO <typeparamref name="TDetails"/>. Qui vive l'involucro di sicurezza, uguale per ogni sito: login
/// per scrivere, limite di dimensione, estensioni ammesse, firma delle immagini e posizione tolta, sessione ricontrollata a corpo
/// arrivato; in lettura content-type sicuri, <c>Content-Security-Policy: default-src 'none'; sandbox</c>, ETag, <c>Range</c> e
/// ridimensionamento <c>?webopt=true</c>; uno slug che non può esistere (<see cref="BlobSlug.IsPlausible"/>) è un 404 senza passare
/// dallo store. Il file non sta mai tutto in memoria per essere servito: lo store dà uno stream. Il resto (dove si salva, chi è il proprietario, chi può cancellare) è di <see cref="IBlobStore{TDetails}"/>.
/// </summary>
/// <remarks>
/// La richiesta di scrittura è <c>multipart/form-data</c> con la parte <c>file</c> e, facoltativa, la parte <c>details</c>: il DTO in
/// JSON, letto con le regole di ogni corpo dell'Engine (camelCase, enum come stringa). Una parte sola in JSON e non un campo del form per
/// proprietà: il DTO può avere oggetti ed elenchi, e il client lo serializza come ogni altra chiamata. Assente vale <c>{}</c>. Se il
/// progetto registra un <c>IValidator&lt;TDetails&gt;</c> (FluentValidation, cartella <c>Validation/</c>), un DTO che non passa
/// risponde 400 con gli errori per campo, prima di toccare lo store.
/// </remarks>
/// <typeparam name="TDetails">Il DTO del Dominio che arriva con ogni caricamento.</typeparam>
public abstract class EngineBlobController<TDetails> : EngineApiController where TDetails : class
{
    /// <summary>Nome della parte del form col file.</summary>
    public const string FilePart = "file";

    /// <summary>Nome della parte del form col DTO in JSON.</summary>
    public const string DetailsPart = "details";

    /// <summary>Margine oltre il limite per boundary e intestazioni multipart: senza, un file esattamente al limite verrebbe rifiutato
    /// dal server invece che dal controllo applicativo.</summary>
    private const long MultipartOverheadMargin = 64 * 1024;

    /// <summary>Dove il Dominio tiene i file.</summary>
    protected readonly IBlobStore<TDetails> Store;

    /// <summary>Inietta lo store del Dominio e il logger; cache e opzioni del ridimensionamento le prende dalla richiesta.</summary>
    protected EngineBlobController(IBlobStore<TDetails> store, ILogger logger)
        : base(logger)
    {
        Store = store;
    }

    /// <summary>Dimensione massima di un file in byte, 10 MB di serie. Codice e non configurazione apposta: il controller del Dominio
    /// la cambia con un numero o con una logica (per ruolo, da <see cref="ControllerBase.User"/>), e controller diversi hanno limiti diversi.</summary>
    protected virtual long MaxUploadSizeBytes => 10 * 1024 * 1024;

    /// <summary>Estensioni ammesse, minuscole e senza punto: di serie <see cref="DefaultAllowedExtensions"/>. Il controller del Dominio
    /// la stringe o la allarga sovrascrivendola (un controller per gli avatar: solo immagini).</summary>
    protected virtual IReadOnlySet<string> AllowedExtensions => DefaultAllowedExtensions;

    /// <summary>Le estensioni di serie: immagini raster, documenti, archivi zip e audio/video, niente che il browser esegua o interpreti
    /// come pagina (html, svg, xml, js). Fra le immagini solo quelle <see cref="ImageFormat.AllowedByDefault"/> (posizione tolta da
    /// <see cref="ImageLocationScrubber"/>, o assente: gif, bmp); HEIC, AVIF e TIFF restano fuori, la foto di un telefono arriverebbe col
    /// GPS. Eccezione consapevole: audio e video (mp4, mov, m4a in particolare) restano ammessi anche se i loro metadati, che da telefono
    /// possono portare la posizione di ripresa, NON vengono ripuliti: toglierli vorrebbe dire riscrivere il contenitore.</summary>
    protected static readonly IReadOnlySet<string> DefaultAllowedExtensions = new HashSet<string>(
        ImageFormats.All.Where(f => f.AllowedByDefault).SelectMany(f => f.Extensions), StringComparer.OrdinalIgnoreCase)
    {
        "pdf", "txt", "csv", "md",
        "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf",
        "zip", "7z", "rar",
        "mp3", "mp4", "webm", "ogg", "wav", "m4a", "mov", "flac", "aac", "mkv", "avi",
    };

    /// <summary>Dimensione da usare per il resize: <paramref name="requested"/> se in whitelist, altrimenti <see cref="WebOptSizes.DefaultWebOptSize"/>.</summary>
    private int ResolveWebOptSize(int? requested)
    {
        if (requested.HasValue && Array.IndexOf(WebOptSizes.AllowedWebOptSizes, requested.Value) >= 0)
            return requested.Value;

        if (requested.HasValue)
            Logger.LogWarning("Richiesto webopt size {Requested} fuori whitelist. Fallback alla dimensione intermedia: {Fallback}.", requested.Value, WebOptSizes.DefaultWebOptSize);

        return WebOptSizes.DefaultWebOptSize;
    }

    /// <summary>
    /// Restituisce il file dello <c>slug</c>. <c>webopt</c>: chiede la versione web-ottimizzata (resize immagini→WebP; altri tipi
    /// invariati). <c>size</c> (opzionale, solo con <c>webopt</c>): una delle dimensioni di <see cref="WebOptSizes.AllowedWebOptSizes"/>,
    /// assente o fuori whitelist ricade sulla mediana (<see cref="WebOptSizes.DefaultWebOptSize"/>).
    /// </summary>
    [HttpGet("{slug}")]
    public async Task<IActionResult> Get(string slug, [FromQuery] bool webopt, [FromQuery] int? size, CancellationToken ct)
    {
        var blob = await OpenOrNotFoundAsync(slug, ct);
        // Chiuso a fine richiesta qualunque sia l'esito (304, variante già in cache, errore): aperto dallo store, non ancora letto.
        Response.RegisterForDisposeAsync(blob.Content);
        var contentType = BlobContentTypes.For(blob.Extension);
        var image = ImageFormats.ByContentType(contentType);
        // webopt vale solo per le immagini che si sanno ridimensionare; per il resto il corpo è l'originale.
        var resize = webopt && image is { Resizable: true };
        // La dimensione conta solo con webopt: senza, `size` è ignorato (e non produce avvisi nel log).
        var resolvedSize = webopt ? ResolveWebOptSize(size) : 0;

        Logger.LogDebug("Blob richiesto: {Slug}", slug);

        // Cache HTTP: lo slug non cambia mai contenuto (contratto di IBlobStore), ma può sparire: niente `immutable`, il client
        // rivalida a ogni vista e un blob cancellato risponde 404 anche a chi l'aveva già. L'ETag (impronta dello slug, lunghezza,
        // variante) copre le cache condivise; la variante r/w distingue l'originale dalla versione ottimizzata, e per "w" include la
        // dimensione risolta: un client che passa da un size all'altro non deve mai ricevere un 304 sul corpo sbagliato. Il suffisso
        // "o" marca le versioni con l'orientamento EXIF applicato.
        var variant = resize ? $"w{resolvedSize}o" : "r";
        var slugHash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(slug)))[..16];
        var etag = $"\"{slugHash}-{blob.Length:x}-{variant}\"";
        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "no-cache";
        // Aperto come documento (una scheda sul link del blob) il file non carica nulla e non esegue script: un'immagine si vede
        // comunque, un contenuto attivo sfuggito ai controlli dell'upload resta inerte. Anche sul 304, che aggiorna gli header della copia in cache.
        Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";

        // If-None-Match → 304 senza leggere il contenuto né ridecodificare nulla.
        if (RequestMatchesETag(etag))
            return StatusCode(StatusCodes.Status304NotModified);

        var entityTag = EntityTagHeaderValue.Parse(etag);

        // webopt + immagine raster gestita: resize al volo (lato lungo → WebP), con cache in-memory sul controller+slug+dimensione
        // (controller diversi sono store diversi, dimensioni diverse dello stesso slug sono varianti distinte). GetOrCreateAsync fa
        // anche da coalescing: richieste concorrenti sulla stessa chiave non ancora in cache condividono un solo resize. L'originale si
        // legge solo qui dentro, cioè quando la variante in cache non c'è.
        if (resize)
        {
            var services = HttpContext.RequestServices;
            var cache = services.GetRequiredService<BoundedByteCache>();
            var quality = services.GetRequiredService<IOptions<MediaOptions>>().Value.WebOptQuality;
            var content = await cache.GetOrCreateAsync($"{GetType().FullName}:{slug}:{resolvedSize}", async () =>
            {
                // Il tetto di 40 MP vale per la singola decodifica; questo per la somma: ogni decodifica alloca ~4 byte/pixel e N slug ×
                // 11 size richiesti in parallelo farebbero cadere il container. Le eccedenti aspettano il loro turno. CancellationToken.None
                // apposta: il lavoro è condiviso fra richieste concorrenti, la disconnessione di una non lo annulla per le altre.
                await WebOptSizes.ResizeSlots.WaitAsync(CancellationToken.None);
                try
                {
                    return ImageResizer.ToWebp(blob.Content, resolvedSize, quality);
                }
                finally
                {
                    WebOptSizes.ResizeSlots.Release();
                }
            });
            SetInlineFileName(Path.ChangeExtension(slug, ".webp"));
            return File(content, "image/webp", blob.LastModified, entityTag);
        }

        // Difesa XSS stored: solo le immagini raster note (ImageFormats) vanno servite inline col loro content-type (all'upload la firma
        // deve corrispondere all'estensione). Il resto, compreso un .html/.svg/.xml ammesso da un progetto, è forzato a download
        // (attachment, octet-stream). ETag e Last-Modified passati al risultato: senza, un If-Range non combacerebbe mai. Il risultato
        // legge dallo stream solo l'intervallo chiesto (Range, se lo stream si riposiziona) e lo copia nella risposta a blocchi.
        if (image is not null)
        {
            SetInlineFileName(slug);
            return File(blob.Content, contentType, blob.LastModified, entityTag, enableRangeProcessing: true);
        }

        return File(blob.Content, "application/octet-stream", slug, blob.LastModified, entityTag, enableRangeProcessing: true);
    }

    /// <summary>Apre il file dello <paramref name="slug"/> dallo store; 404 se lo slug non può esistere o lo store non lo ha.</summary>
    private async Task<StoredBlob> OpenOrNotFoundAsync(string slug, CancellationToken ct)
    {
        if (!BlobSlug.IsPlausible(slug))
            throw new NotFoundException("blob");
        return await Store.OpenAsync(slug, ct) ?? throw new NotFoundException("blob");
    }

    /// <summary><c>Content-Disposition: inline</c> col nome del file (RFC 6266), così chi apre il blob in una scheda e lo salva ha un
    /// nome con l'estensione del formato servito. Il nome originale del file non arriva allo store: il nome è lo slug.</summary>
    private void SetInlineFileName(string fileName)
    {
        var disposition = new ContentDispositionHeaderValue("inline");
        disposition.SetHttpFileName(fileName);
        Response.Headers.ContentDisposition = disposition.ToString();
    }

    /// <summary>Verifica se l'header <c>If-None-Match</c> della richiesta corrisponde all'<paramref name="etag"/> corrente.</summary>
    private bool RequestMatchesETag(string etag)
    {
        foreach (var value in Request.Headers.IfNoneMatch)
        {
            if (string.IsNullOrEmpty(value))
                continue;
            // "*" = qualunque rappresentazione; altrimenti il client rimanda l'ETag che gli abbiamo dato.
            if (value == "*" || value.Contains(etag, StringComparison.Ordinal))
                return true;
        }
        return false;
    }

    /// <summary>Carica un file (parte <c>file</c>) con il suo DTO (parte <c>details</c>) e restituisce lo slug coniato dallo store.
    /// Richiede API key + JWT.</summary>
    [HttpPost("up")]
    [Authorize(Policy = SecurityDefaults.RequireLoginPolicy)]
    public async Task<IActionResult> Upload(CancellationToken ct)
    {
        var upload = await ReadUploadAsync(ct);
        var slug = await Store.SaveAsync(upload, ct);

        Logger.LogInformation("Blob caricato: {Slug}", slug);
        return Ok(new { slug });
    }

    /// <summary>Sostituisce il file dello <c>slug</c> e restituisce il NUOVO slug: lo slug originale non cambia mai contenuto (un client
    /// che ne ha l'ETag non riceve mai un corpo diverso sotto lo stesso slug). Stessa richiesta di <c>POST up</c>. Richiede API key + JWT.</summary>
    [HttpPut("{slug}")]
    [Authorize(Policy = SecurityDefaults.RequireLoginPolicy)]
    public async Task<IActionResult> Replace(string slug, CancellationToken ct)
    {
        // Prima di ricevere il corpo: uno slug che non c'è risponde 404 senza trasferire il file. Il permesso lo controlla lo store
        // in ReplaceAsync, a corpo arrivato.
        await (await OpenOrNotFoundAsync(slug, ct)).Content.DisposeAsync();

        var upload = await ReadUploadAsync(ct);
        var newSlug = await Store.ReplaceAsync(slug, upload, ct) ?? throw new NotFoundException("blob");

        Logger.LogInformation("Blob sostituito: {OldSlug} → {NewSlug}", slug, newSlug);
        return Ok(new { slug = newSlug });
    }

    /// <summary>Cancella il file dello <c>slug</c>. Richiede API key + JWT.</summary>
    [HttpDelete("{slug}")]
    [Authorize(Policy = SecurityDefaults.RequireLoginPolicy)]
    public async Task<IActionResult> Delete(string slug, CancellationToken ct)
    {
        if (!BlobSlug.IsPlausible(slug) || !await Store.DeleteAsync(slug, User, ct))
            throw new NotFoundException("blob");

        Logger.LogInformation("Blob cancellato: {Slug}", slug);
        return NoContent();
    }

    /// <summary>
    /// Legge la richiesta multipart e la porta allo store già controllata: file presente, non vuoto, entro
    /// <see cref="MaxUploadSizeBytes"/>, con un'estensione di <see cref="AllowedExtensions"/>, immagine con la firma giusta e ripulita
    /// dalla posizione; DTO valido; sessione non revocata mentre il corpo arrivava. Il contenuto è uno stream che si chiude a fine richiesta.
    /// </summary>
    /// <remarks>Il form lo legge l'azione, non il model binding: così il limite di dimensione, che è del controller e può dipendere
    /// dall'utente, si applica al corpo (Kestrel e parser multipart) prima che sia letto, senza un filtro che non vedrebbe il controller.</remarks>
    private async Task<BlobUpload<TDetails>> ReadUploadAsync(CancellationToken ct)
    {
        var limit = MaxUploadSizeBytes;
        // Content-Length dichiarato già oltre il limite: 413 subito, invece di trasferire byte che verrebbero rifiutati.
        if (Request.ContentLength is { } declaredLength && declaredLength > limit + MultipartOverheadMargin)
            throw new PayloadTooLargeException();
        // Il tetto del server (Kestrel/IIS, ~30 MB di serie) portato al limite del controller: modificabile finché il corpo non è letto.
        if (HttpContext.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } bodySize)
            bodySize.MaxRequestBodySize = limit + MultipartOverheadMargin;
        if (!Request.HasFormContentType)
            throw new InvalidParametersException();

        IFormCollection form;
        try
        {
            // Secondo tetto, quello del parser multipart (128 MB di serie), oltre quello del server: è il server a tagliare per primo
            // (413 dall'handler centrale), questo resta una rete per il form di un corpo senza limite del server.
            var formOptions = HttpContext.RequestServices.GetService<IOptions<FormOptions>>()?.Value ?? new FormOptions();
            var multipartLimit = Math.Max(formOptions.MultipartBodyLengthLimit, limit + 2 * MultipartOverheadMargin);
            form = await Request.ReadFormAsync(new FormOptions
            {
                BufferBody = formOptions.BufferBody,
                BufferBodyLengthLimit = Math.Max(formOptions.BufferBodyLengthLimit, multipartLimit),
                MemoryBufferThreshold = formOptions.MemoryBufferThreshold,
                KeyLengthLimit = formOptions.KeyLengthLimit,
                ValueCountLimit = formOptions.ValueCountLimit,
                ValueLengthLimit = formOptions.ValueLengthLimit,
                MultipartBoundaryLengthLimit = formOptions.MultipartBoundaryLengthLimit,
                MultipartHeadersCountLimit = formOptions.MultipartHeadersCountLimit,
                MultipartHeadersLengthLimit = formOptions.MultipartHeadersLengthLimit,
                MultipartBodyLengthLimit = multipartLimit,
            }, ct);
        }
        catch (InvalidDataException)
        {
            // Multipart malformato (boundary, intestazioni, parti oltre i limiti del parser): errore del client, non un bug.
            throw new InvalidParametersException();
        }

        var file = form.Files.GetFile(FilePart);
        if (file is null || file.Length == 0)
            throw new InvalidParametersException();
        if (file.Length > limit)
            throw new PayloadTooLargeException();

        var extension = ReadExtension(file.FileName);
        var details = await ReadDetailsAsync(form, ct);
        var content = await OpenScrubbedAsync(file, extension, ct);
        Response.RegisterForDisposeAsync(content);

        // L'autenticazione ha guardato il token all'inizio della richiesta, il corpo è arrivato dopo: una revoca scritta nel frattempo
        // (la cancellazione dell'account, un logout) non deve lasciar salvare un file con l'id dell'utente. Login spento: non c'è revoca.
        var services = HttpContext.RequestServices;
        if (await SessionRevocation.IsRevokedAsync(services.GetService<LoginRevocation>(), services.GetService<ISessionRevocation>(), User, ct))
            throw new UnauthorizedException();

        return new BlobUpload<TDetails>(content, content.Length, extension, details, User);
    }

    /// <summary>L'estensione del nome del file, minuscola e senza punto: solo lettere e cifre, corta, fra quelle ammesse. Arriva dal client
    /// e finisce nello slug e nel content-type: niente backslash, virgolette o nomi lunghi.</summary>
    private string ReadExtension(string fileName)
    {
        var extension = Path.GetExtension(fileName).TrimStart('.').ToLowerInvariant();
        if (extension.Length is 0 or > 16 || !extension.All(char.IsAsciiLetterOrDigit))
            throw new InvalidParametersException();
        if (!AllowedExtensions.Contains(extension))
            throw new FileTypeNotAllowedException();
        return extension;
    }

    /// <summary>Il DTO dalla parte <see cref="DetailsPart"/> in JSON (<c>{}</c> se assente), validato col validator del progetto se c'è.</summary>
    private async Task<TDetails> ReadDetailsAsync(IFormCollection form, CancellationToken ct)
    {
        var parts = form[DetailsPart];
        if (parts.Count > 1)
            throw new InvalidParametersException();
        var json = parts.Count == 1 && !string.IsNullOrWhiteSpace(parts[0]) ? parts[0]! : "{}";

        TDetails? details;
        try
        {
            details = JsonSerializer.Deserialize<TDetails>(json, EngineJson.Web);
        }
        catch (JsonException)
        {
            throw new DecodingException();
        }
        if (details is null)
            throw new InvalidParametersException();

        if (HttpContext.RequestServices.GetService<IValidator<TDetails>>() is { } validator)
            await validator.EnsureValidAsync(details, ct);
        return details;
    }

    /// <summary>Il contenuto da salvare, come stream all'inizio: JPEG/PNG/WebP ripuliti dalla posizione (<see cref="ImageLocationScrubber"/>),
    /// ogni altro file così com'è. Un JPEG/PNG/WebP illeggibile è rifiutato, e così un file con estensione d'immagine che non ne ha la
    /// firma (<see cref="ImageSignature"/>): verrebbe servito inline come immagine.</summary>
    private static async Task<Stream> OpenScrubbedAsync(IFormFile file, string extension, CancellationToken ct)
    {
        // Il corpo della parte, già ricevuto dal parser del form (in memoria se piccolo, altrimenti su un file temporaneo).
        var input = file.OpenReadStream();
        try
        {
            var header = new byte[(int)Math.Min(file.Length, Math.Max(ImageLocationScrubber.HeaderLength, ImageSignature.HeaderLength))];
            await input.ReadExactlyAsync(header, ct);
            if (!ImageSignature.Matches(header, extension))
                throw new InvalidImageException();
            input.Position = 0;
            // Niente da ripulire: allo store va lo stream del form, senza copiarlo in memoria.
            if (!ImageLocationScrubber.IsSupported(header))
                return input;

            // JPEG, PNG e WebP si ripuliscono in memoria. Oltre Array.MaxLength (~2 GB) un array .NET non si alloca: un file così è
            // rifiutato come troppo grande.
            if (file.Length > Array.MaxLength)
                throw new PayloadTooLargeException();
            var buffer = new byte[file.Length];
            await input.ReadExactlyAsync(buffer, ct);
            var scrubbed = ImageLocationScrubber.Scrub(buffer); // InvalidImageException (400) se la struttura non si legge
            await input.DisposeAsync();
            return new MemoryStream(scrubbed.Array!, scrubbed.Offset, scrubbed.Count, writable: false);
        }
        catch
        {
            await input.DisposeAsync();
            throw;
        }
    }
}
