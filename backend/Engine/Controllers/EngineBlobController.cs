using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using SkiaSharp;
using Backend.Blob;
using Backend.Engine;
using Backend.Models;
using Backend.Models.Configuration;
using Backend.Security;

namespace Backend.Controllers;

/// <summary>
/// Espone i file caricati (<see cref="FileBlobStore"/>): <c>GET/POST up/PUT/DELETE blob/{slug}</c>.
/// Qui vive tutto ciò che è HTTP/generico (verbo, ETag, resize on-demand, difesa XSS, limite di
/// dimensione) — nessun controller di dominio, nessuna sottoclasse: l'unico punto di contatto
/// col dominio è <see cref="FileBlobStore"/>, sostituibile senza toccare questa classe.
/// </summary>
[Route("blob")]
public sealed class EngineBlobController : EngineApiController
{
    // image/gif escluso: SkiaSharp decodifica solo il primo frame e produrrebbe un WebP statico,
    // perdendo l'animazione senza errore. image/svg+xml escluso: vettoriale, va servito com'è e
    // tenuto fuori dal serve-inline per la difesa XSS. Le immagini fuori da questo set sono
    // servite/forzate a download invariate.
    private static readonly HashSet<string> _imageContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/png", "image/webp", "image/bmp", "image/avif"
    };

    /// <summary>Le immagini che <c>webopt</c> ridimensiona. Senza AVIF: le librerie native di SkiaSharp non hanno il decoder,
    /// e un AVIF con <c>webopt</c> si serve originale.</summary>
    private static readonly HashSet<string> _resizableContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/png", "image/webp", "image/bmp"
    };

    /// <summary>Tetto sui megapixel totali dell'immagine da decodificare (~40 MP: copre 8K e oltre).</summary>
    private const long MaxDecodePixels = 40_000_000;

    /// <summary>
    /// Whitelist FISSA (Engine, non per-progetto) delle dimensioni richiedibili per
    /// <c>?webopt=true&amp;size=N</c>. Deve restare identica a <c>ALLOWED_WIDTHS</c> in
    /// <c>frontend/src/app/core/engine/asset-config.ts</c> (fonte "vera", anche literal type
    /// <c>AssetWidth</c>) — nessuna generazione cross-linguaggio, va aggiornata a mano in coppia.
    /// </summary>
    private static readonly int[] AllowedWebOptSizes = [125, 320, 480, 512, 640, 768, 1024, 1080, 1366, 1600, 1920];

    private readonly FileBlobStore _blobs;
    private readonly BoundedByteCache _weboptCache;
    private readonly MediaOptions _media;

    /// <summary>Inizializza una nuova istanza di <see cref="EngineBlobController"/>.</summary>
    public EngineBlobController(FileBlobStore blobs, BoundedByteCache weboptCache, IOptions<MediaOptions> media, ILogger<EngineBlobController> logger)
        : base(logger)
    {
        _blobs = blobs;
        _weboptCache = weboptCache;
        _media = media.Value;
    }

    /// <summary>
    /// Dimensione da usare per il resize: <paramref name="requested"/> se in whitelist, altrimenti
    /// la MEDIANA (non la più grande, non un 400: un client con valori a caso non deve trovare
    /// sistematicamente l'immagine più pesante né un errore da gestire).
    /// </summary>
    private int ResolveWebOptSize(int? requested)
    {
        var sizes = AllowedWebOptSizes;
        if (requested.HasValue && Array.IndexOf(sizes, requested.Value) >= 0)
            return requested.Value;

        var sorted = sizes.OrderBy(x => x).ToArray();
        var middle = sorted[sorted.Length / 2];

        if (requested.HasValue)
        {
            Logger.LogWarning("Richiesto webopt size {Requested} fuori whitelist. Fallback alla dimensione intermedia: {Fallback}.", requested.Value, middle);
        }

        return middle;
    }

    /// <summary>
    /// Restituisce il file dello <c>slug</c> (con estensione). <c>webopt</c>: chiede la versione
    /// web-ottimizzata (resize immagini→WebP; altri tipi invariati). <c>size</c> (opzionale, solo
    /// con <c>webopt</c>): una delle dimensioni di <see cref="AllowedWebOptSizes"/> — assente o
    /// fuori whitelist ricade sulla dimensione mediana della lista (vedi <see cref="ResolveWebOptSize"/>).
    /// </summary>
    [HttpGet("{slug}")]
    public async Task<IActionResult> Get(string slug, [FromQuery] bool webopt, [FromQuery] int? size, CancellationToken ct)
    {
        var info = await _blobs.GetInfoAsync(slug, ct) ?? throw new NotFoundException("blob");
        var isImage = _imageContentTypes.Contains(info.ContentType);
        // webopt vale solo per le immagini che si sanno ridimensionare; per il resto il corpo è l'originale.
        var resize = webopt && _resizableContentTypes.Contains(info.ContentType);
        // La dimensione conta solo con webopt: senza, `size` è ignorato (e non produce avvisi nel log).
        var resolvedSize = webopt ? ResolveWebOptSize(size) : 0;

        Logger.LogDebug("Blob richiesto: {Slug}", slug);

        // Cache HTTP: lo slug non cambia mai contenuto (ogni upload conia un GUID nuovo), ma può sparire: niente
        // `immutable`, il client rivalida a ogni vista e un blob cancellato risponde 404 anche a chi l'aveva già.
        // Il costo è un 304 senza corpo. L'ETag (mtime+size+variante) copre le cache condivise; la variante r/w distingue
        // l'originale dalla versione ottimizzata (corpo diverso), e per "w" include la dimensione
        // risolta — dimensioni diverse sono corpi diversi, un client che passa da un size all'altro
        // non deve mai ricevere un 304 sul body sbagliato. Il suffisso "o" marca le versioni con
        // l'orientamento EXIF applicato: le cache che tengono quelle di prima, non raddrizzate, le riscaricano.
        var variant = resize ? $"w{resolvedSize}o" : "r";
        var etag = $"\"{info.LastModified.ToUnixTimeSeconds():x}-{info.Length:x}-{variant}\"";
        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "no-cache";
        // Aperto come documento (una scheda sul link del blob) il file non carica nulla e non esegue script: un'immagine
        // si vede comunque, un contenuto attivo sfuggito ai controlli dell'upload resta inerte. Anche sul 304, che
        // aggiorna gli header della copia in cache.
        Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";

        // If-None-Match → 304 senza riaprire né ridecodificare nulla: evita il resize SkiaSharp
        // su ogni re-hit.
        if (RequestMatchesETag(etag))
            return StatusCode(StatusCodes.Status304NotModified);

        // webopt + immagine raster gestita: resize al volo (lato lungo → WebP), con cache in-memory
        // sullo slug+dimensione (dimensioni diverse dello stesso slug sono varianti distinte, non si
        // sovrascrivono a vicenda). GetOrCreateAsync fa anche da coalescing: richieste concorrenti
        // sullo stesso slug+size non ancora in cache condividono un solo resize invece di rifarlo ciascuna.
        if (resize)
        {
            // CancellationToken.None apposta, non ct: il lavoro è condiviso (coalescing) fra richieste
            // concorrenti sullo stesso slug, quindi non deve essere annullabile dalla disconnessione di
            // UNA sola di esse — altrimenti chi si disconnette per primo annullerebbe il resize anche
            // per gli altri richiedenti ancora connessi in attesa dello stesso Task.
            var content = await _weboptCache.GetOrCreateAsync($"{slug}:{resolvedSize}", async () =>
            {
                // Il tetto di 40 MP vale per la singola decodifica; questo per la somma: ogni decodifica
                // alloca ~4 byte/pixel e N slug × 11 size richiesti in parallelo da chiunque passi dal
                // proxy SSR farebbero cadere il container. Le eccedenti aspettano il loro turno.
                await ResizeSlots.WaitAsync(CancellationToken.None);
                try
                {
                    using var imageStream = await _blobs.OpenReadAsync(slug, CancellationToken.None) ?? throw new NotFoundException("blob");
                    return ResizeImageForWeb(imageStream, resolvedSize, _media.WebOptQuality).FileContents;
                }
                finally
                {
                    ResizeSlots.Release();
                }
            });
            SetInlineFileName(Path.ChangeExtension(slug, ".webp"));
            return File(content, "image/webp", info.LastModified, EntityTagHeaderValue.Parse(etag));
        }

        var stream = await _blobs.OpenReadAsync(slug, ct) ?? throw new NotFoundException("blob");

        // Difesa XSS stored: solo le immagini raster note vanno servite inline col loro content-type (all'upload la
        // firma deve corrispondere all'estensione). Il resto, compreso un .html/.svg/.xml caricato prima della lista
        // delle estensioni ammesse o ammesso da un progetto, è forzato a download (attachment, octet-stream).
        // ETag e Last-Modified passati al risultato: senza, un If-Range non combacerebbe mai e ogni ripresa riscaricherebbe tutto.
        var entityTag = EntityTagHeaderValue.Parse(etag);
        if (isImage)
        {
            SetInlineFileName(slug);
            return File(stream, info.ContentType, info.LastModified, entityTag, enableRangeProcessing: true);
        }

        return File(stream, "application/octet-stream", slug, info.LastModified, entityTag, enableRangeProcessing: true);
    }

    /// <summary><c>Content-Disposition: inline</c> col nome del file (RFC 6266), così chi apre il blob in una scheda e lo salva
    /// ha un nome con l'estensione del formato servito. Il nome originale del file non è conservato: il nome è lo slug.</summary>
    private void SetInlineFileName(string fileName)
    {
        var disposition = new Microsoft.Net.Http.Headers.ContentDispositionHeaderValue("inline");
        disposition.SetHttpFileName(fileName);
        Response.Headers.ContentDisposition = disposition.ToString();
    }

    /// <summary>
    /// Verifica se l'header <c>If-None-Match</c> della richiesta corrisponde all'<paramref name="etag"/> corrente.
    /// </summary>
    private bool RequestMatchesETag(string etag)
    {
        var ifNoneMatch = Request.Headers.IfNoneMatch;
        if (ifNoneMatch.Count == 0)
            return false;

        foreach (var value in ifNoneMatch)
        {
            if (string.IsNullOrEmpty(value))
                continue;
            // "*" = qualunque rappresentazione; altrimenti il client rimanda l'ETag che gli abbiamo dato.
            if (value == "*" || value.Contains(etag, StringComparison.Ordinal))
                return true;
        }
        return false;
    }

    /// <summary>
    /// Carica un file e restituisce lo slug univoco (con estensione, serve alla GET per il
    /// content-type). Richiede API key + JWT.
    /// </summary>
    [HttpPost("up")]
    [Authorize(Policy = SecurityDefaults.RequireLoginPolicy)]
    [ServiceFilter(typeof(DynamicUploadSizeLimitFilter))]
    public async Task<IActionResult> Upload(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            throw new InvalidParametersException();
        // Il tetto del server (Kestrel/IIS) è già stato alzato a MaxUploadSizeBytes da
        // DynamicUploadSizeLimitFilter (gira prima del model binding, quindi prima che questo IFormFile
        // esista); qui la ricontrolliamo comunque per restituire un errore strutturato (413 con chiave
        // localizzata) invece del reset di connessione generico del server sul superamento del tetto.
        if (file.Length > _blobs.MaxUploadSizeBytes)
            throw new PayloadTooLargeException();

        var extension = Path.GetExtension(file.FileName);
        await using var source = await OpenScrubbedAsync(file, extension, ct);
        var slug = await _blobs.SaveAsync(source, extension, ct);

        Logger.LogInformation("Blob caricato: {Slug}", slug);
        return Ok(new { slug });
    }

    /// <summary>
    /// Sostituisce il contenuto dello <c>slug</c> e restituisce il NUOVO slug univoco. Lo slug
    /// originale non cambia mai contenuto (un client che ne ha l'ETag non riceve mai un corpo diverso
    /// sotto lo stesso slug): questo non sovrascrive il file, salva il rimpiazzo come blob a sé e
    /// cancella il vecchio — <see cref="FileBlobStore.ReplaceAsync"/>. Richiede API key + JWT.
    /// </summary>
    [HttpPut("{slug}")]
    [Authorize(Policy = SecurityDefaults.RequireLoginPolicy)]
    [ServiceFilter(typeof(DynamicUploadSizeLimitFilter))]
    public async Task<IActionResult> Replace(string slug, IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            throw new InvalidParametersException();
        if (file.Length > _blobs.MaxUploadSizeBytes)
            throw new PayloadTooLargeException();

        var extension = Path.GetExtension(file.FileName);
        await using var source = await OpenScrubbedAsync(file, extension, ct);
        var newSlug = await _blobs.ReplaceAsync(slug, source, extension, ct);

        Logger.LogInformation("Blob sostituito: {OldSlug} → {NewSlug}", slug, newSlug);
        return Ok(new { slug = newSlug });
    }

    /// <summary>Il contenuto da salvare: JPEG/PNG/WebP letti in memoria e ripuliti dalla posizione (<see cref="ImageLocationScrubber"/>),
    /// ogni altro file lo stream dell'upload così com'è. Un JPEG/PNG/WebP illeggibile è rifiutato, mai salvato, e così un file
    /// con estensione d'immagine che non ne ha la firma (<see cref="ImageSignature"/>): verrebbe servito inline come immagine.</summary>
    private static async Task<Stream> OpenScrubbedAsync(IFormFile file, string extension, CancellationToken ct)
    {
        var header = new byte[Math.Max(ImageLocationScrubber.HeaderLength, ImageSignature.HeaderLength)];
        int read;
        await using (var probe = file.OpenReadStream())
            read = await probe.ReadAtLeastAsync(header, header.Length, throwOnEndOfStream: false, ct);
        if (!ImageSignature.Matches(header.AsSpan(0, read), extension))
            throw new InvalidImageException();
        if (!ImageLocationScrubber.IsSupported(header.AsSpan(0, read)))
            return file.OpenReadStream();

        // Oltre Array.MaxLength (~2 GB) un array .NET non si alloca: un'immagine così è rifiutata come troppo grande.
        if (file.Length > Array.MaxLength)
            throw new PayloadTooLargeException();
        var buffer = new byte[file.Length];
        await using (var input = file.OpenReadStream())
            await input.ReadExactlyAsync(buffer, ct);
        var scrubbed = ImageLocationScrubber.Scrub(buffer); // InvalidImageException (400) se la struttura non si legge
        return new MemoryStream(scrubbed.Array!, scrubbed.Offset, scrubbed.Count, writable: false);
    }

    /// <summary>Cancella il blob dello <c>slug</c>. Richiede API key + JWT.</summary>
    [HttpDelete("{slug}")]
    [Authorize(Policy = SecurityDefaults.RequireLoginPolicy)]
    public async Task<IActionResult> Delete(string slug, CancellationToken ct)
    {
        if (!await _blobs.DeleteAsync(slug, ct))
            throw new NotFoundException("blob");

        Logger.LogInformation("Blob cancellato: {Slug}", slug);
        return NoContent();
    }

    /// <summary>Decodifiche <c>webopt</c> in corso al massimo: una per core. Statico: vale per tutte le istanze del controller.</summary>
    private static readonly SemaphoreSlim ResizeSlots = new(Math.Max(1, Environment.ProcessorCount));

    /// <summary>
    /// Dato uno stream immagine, restituisce un <see cref="FileContentResult"/> con il lato più lungo
    /// ridimensionato a <paramref name="maxSide"/> pixel mantenendo le proporzioni originali e
    /// convertito in WebP alla <paramref name="quality"/> indicata. Se l'immagine è già entro i
    /// limiti non viene riscalata (ma resta ricodificata in WebP alla qualità data).
    /// </summary>
    /// <param name="imageStream">Stream del file immagine da elaborare.</param>
    /// <param name="maxSide">Dimensione massima in pixel del lato più lungo — da <see cref="AllowedWebOptSizes"/>.</param>
    /// <param name="quality">Qualità WebP (1-100) — da <see cref="MediaOptions.WebOptQuality"/>.</param>
    private static FileContentResult ResizeImageForWeb(Stream imageStream, int maxSide, int quality)
    {
        // Guardia "decompression bomb": leggiamo le dimensioni dall'HEADER (SKCodec, senza decodificare
        // il raster) e rifiutiamo PRIMA di allocare. `SKBitmap.Decode` allocherebbe width*height*4 byte
        // in RAM prima di qualsiasi controllo: un file di pochi KB che dichiara dimensioni enormi (es.
        // 30000×30000) forzerebbe ~GB per richiesta → OOM. Il limite sui byte in upload non protegge il
        // decodificato, solo l'header lo fa.
        using var codec = SKCodec.Create(imageStream);
        // Codec null = byte non decodificabili come immagine (estensione valida ma contenuto corrotto/falso).
        if (codec is null)
            throw new DecodingException();
        if ((long)codec.Info.Width * codec.Info.Height > MaxDecodePixels)
            throw new UnprocessableEntityException();

        using var original = SKBitmap.Decode(codec);
        if (original is null)
            throw new DecodingException();

        // Il lato lungo non cambia con la rotazione: si ridimensiona sul raster com'è salvato e si raddrizza
        // dopo, sul bitmap già piccolo.
        int newWidth, newHeight;
        if (original.Width <= maxSide && original.Height <= maxSide)
        {
            newWidth = original.Width;
            newHeight = original.Height;
        }
        else
        {
            var ratio = Math.Min((double)maxSide / original.Width, (double)maxSide / original.Height);
            newWidth = (int)(original.Width * ratio);
            newHeight = (int)(original.Height * ratio);
        }

        using var resized = original.Resize(new SKImageInfo(newWidth, newHeight), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        // Resize/Encode possono restituire null (memoria insufficiente, formato non codificabile):
        // senza guardia sarebbe una NRE → 500 generico invece di un errore strutturato.
        if (resized is null)
            throw new UnprocessableEntityException();
        using var oriented = ApplyEncodedOrigin(resized, codec.EncodedOrigin);
        using var skImage = SKImage.FromBitmap(oriented ?? resized);
        using var data = skImage.Encode(SKEncodedImageFormat.Webp, quality);
        if (data is null)
            throw new UnprocessableEntityException();
        return new FileContentResult(data.ToArray(), "image/webp");
    }

    /// <summary>Raddrizza il bitmap secondo l'orientamento EXIF (le foto da telefono sono salvate ruotate o
    /// specchiate e lo dichiarano lì); null se è già dritto. Per 90° e 270° larghezza e altezza si scambiano.</summary>
    private static SKBitmap? ApplyEncodedOrigin(SKBitmap source, SKEncodedOrigin origin)
    {
        float w = source.Width, h = source.Height;
        // Matrici dal raster salvato a quello da mostrare: x' = ScaleX·x + SkewX·y + TransX, y' = SkewY·x + ScaleY·y + TransY.
        SKMatrix? matrix = origin switch
        {
            SKEncodedOrigin.TopRight => new SKMatrix { ScaleX = -1, TransX = w, ScaleY = 1, Persp2 = 1 },
            SKEncodedOrigin.BottomRight => new SKMatrix { ScaleX = -1, TransX = w, ScaleY = -1, TransY = h, Persp2 = 1 },
            SKEncodedOrigin.BottomLeft => new SKMatrix { ScaleX = 1, ScaleY = -1, TransY = h, Persp2 = 1 },
            SKEncodedOrigin.LeftTop => new SKMatrix { SkewX = 1, SkewY = 1, Persp2 = 1 },
            SKEncodedOrigin.RightTop => new SKMatrix { SkewX = -1, TransX = h, SkewY = 1, Persp2 = 1 },
            SKEncodedOrigin.RightBottom => new SKMatrix { SkewX = -1, TransX = h, SkewY = -1, TransY = w, Persp2 = 1 },
            SKEncodedOrigin.LeftBottom => new SKMatrix { SkewX = 1, SkewY = -1, TransY = w, Persp2 = 1 },
            _ => null,
        };
        if (matrix is null)
            return null;

        var swap = origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
        var oriented = new SKBitmap(new SKImageInfo(
            swap ? source.Height : source.Width,
            swap ? source.Width : source.Height,
            source.ColorType,
            source.AlphaType));
        using var canvas = new SKCanvas(oriented);
        canvas.SetMatrix(matrix.Value);
        canvas.DrawBitmap(source, 0, 0, new SKSamplingOptions(SKFilterMode.Nearest)); // solo rotazioni e specchi di pixel interi: niente da interpolare
        return oriented;
    }
}
