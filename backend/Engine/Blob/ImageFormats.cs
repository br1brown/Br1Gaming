using System.Buffers.Binary;

namespace Backend.Blob;

/// <summary>Un formato immagine raster che il sottosistema blob conosce: cosa se ne fa all'upload e al download.</summary>
/// <param name="ContentType">Content-type con cui si serve.</param>
/// <param name="Extensions">Estensioni del formato, minuscole e senza punto.</param>
/// <param name="AllowedByDefault">Fra le estensioni ammesse di serie all'upload: solo i formati a cui <see cref="ImageLocationScrubber"/>
/// toglie la posizione (<paramref name="LocationScrubbed"/>) o che non la portano (gif, bmp). AVIF resta fuori: la foto di un telefono
/// arriverebbe col GPS.</param>
/// <param name="Resizable">Ridimensionato da <c>webopt</c>. Non AVIF (le librerie native di SkiaSharp non hanno il decoder) né GIF
/// (SkiaSharp ne decodifica solo il primo frame: perderebbe l'animazione senza errore); quelli con <c>webopt</c> si servono originali.</param>
/// <param name="LocationScrubbed">All'upload <see cref="ImageLocationScrubber"/> ne toglie i metadati di posizione.</param>
/// <param name="Matches">True se i primi byte del file hanno la firma del formato.</param>
public sealed record ImageFormat(
    string ContentType,
    IReadOnlyList<string> Extensions,
    bool AllowedByDefault,
    bool Resizable,
    bool LocationScrubbed,
    ImageFormat.SignatureCheck Matches)
{
    /// <summary>Controllo della firma sui primi byte del file (al più <see cref="ImageFormats.HeaderLength"/>).</summary>
    public delegate bool SignatureCheck(ReadOnlySpan<byte> header);
}

/// <summary>I formati immagine raster serviti inline, in una tabella sola: firma, content-type, resize, rimozione della posizione e
/// ammissione di serie all'upload si leggono da qui (<see cref="ImageSignature"/>, <see cref="ImageLocationScrubber"/>,
/// <c>EngineBlobController</c>: estensioni di serie e content-type). Aggiungere un formato è una riga.
/// <c>image/svg+xml</c> non c'è apposta: vettoriale, resta fuori dal serve-inline per la difesa XSS.</summary>
public static class ImageFormats
{
    /// <summary>Byte iniziali che bastano a ogni controllo di firma: l'intestazione e il box <c>ftyp</c> di un AVIF.</summary>
    public const int HeaderLength = 64;

    /// <summary>Firma di un PNG (8 byte).</summary>
    internal static ReadOnlySpan<byte> PngSignature => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>JPEG.</summary>
    public static readonly ImageFormat Jpeg = new("image/jpeg", ["jpg", "jpeg"], AllowedByDefault: true, Resizable: true, LocationScrubbed: true,
        h => h.Length >= 3 && h[0] == 0xFF && h[1] == 0xD8 && h[2] == 0xFF);

    /// <summary>PNG.</summary>
    public static readonly ImageFormat Png = new("image/png", ["png"], AllowedByDefault: true, Resizable: true, LocationScrubbed: true,
        h => h.StartsWith(PngSignature));

    /// <summary>WebP.</summary>
    public static readonly ImageFormat Webp = new("image/webp", ["webp"], AllowedByDefault: true, Resizable: true, LocationScrubbed: true,
        h => h.Length >= 12 && h[..4].SequenceEqual("RIFF"u8) && h.Slice(8, 4).SequenceEqual("WEBP"u8));

    /// <summary>GIF.</summary>
    public static readonly ImageFormat Gif = new("image/gif", ["gif"], AllowedByDefault: true, Resizable: false, LocationScrubbed: false,
        h => h.StartsWith("GIF87a"u8) || h.StartsWith("GIF89a"u8));

    /// <summary>BMP.</summary>
    public static readonly ImageFormat Bmp = new("image/bmp", ["bmp"], AllowedByDefault: true, Resizable: true, LocationScrubbed: false,
        h => h.StartsWith("BM"u8));

    /// <summary>AVIF.</summary>
    public static readonly ImageFormat Avif = new("image/avif", ["avif"], AllowedByDefault: false, Resizable: false, LocationScrubbed: false,
        IsAvif);

    /// <summary>Tutti i formati della tabella.</summary>
    public static readonly IReadOnlyList<ImageFormat> All = [Jpeg, Png, Webp, Gif, Bmp, Avif];

    private static readonly Dictionary<string, ImageFormat> ByExtensionMap =
        All.SelectMany(f => f.Extensions.Select(e => (e, f))).ToDictionary(x => x.e, x => x.f, StringComparer.OrdinalIgnoreCase);

    private static readonly Dictionary<string, ImageFormat> ByContentTypeMap =
        All.ToDictionary(f => f.ContentType, StringComparer.OrdinalIgnoreCase);

    /// <summary>Il formato dell'estensione (con o senza punto), o <c>null</c> se non è un'immagine della tabella.</summary>
    public static ImageFormat? ByExtension(string extension) => ByExtensionMap.GetValueOrDefault(extension.TrimStart('.'));

    /// <summary>Il formato del content-type, o <c>null</c> se non è un'immagine della tabella (quindi non si serve inline).</summary>
    public static ImageFormat? ByContentType(string contentType) => ByContentTypeMap.GetValueOrDefault(contentType);

    /// <summary>Box <c>ftyp</c> in testa con <c>avif</c> o <c>avis</c> come brand principale o fra i compatibili (ISO/IEC 23008-12).</summary>
    private static bool IsAvif(ReadOnlySpan<byte> h)
    {
        if (h.Length < 12 || !h.Slice(4, 4).SequenceEqual("ftyp"u8))
            return false;
        var boxEnd = (int)Math.Min(BinaryPrimitives.ReadUInt32BigEndian(h), (uint)h.Length);
        // Brand principale a 8, versione a 12, poi i compatibili a passi di 4 fino a fine box.
        for (var at = 8; at + 4 <= boxEnd; at += at == 8 ? 8 : 4)
        {
            var brand = h.Slice(at, 4);
            if (brand.SequenceEqual("avif"u8) || brand.SequenceEqual("avis"u8))
                return true;
        }
        return false;
    }
}
