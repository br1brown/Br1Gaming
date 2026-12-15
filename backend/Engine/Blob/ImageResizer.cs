using SkiaSharp;
using Backend.Models;

namespace Backend.Blob;

/// <summary>Ridimensionamento delle immagini per <c>webopt</c> (SkiaSharp): decodifica protetta dalle decompression bomb, resize sul lato
/// lungo, orientamento EXIF applicato, ricodifica in WebP. Nessuna nozione HTTP: quella è di <c>EngineBlobController</c>.</summary>
public static class ImageResizer
{
    /// <summary>Tetto sui megapixel totali dell'immagine da decodificare (~40 MP: copre 8K e oltre).</summary>
    public const long MaxDecodePixels = 40_000_000;

    /// <summary>
    /// Il WebP dell'immagine di <paramref name="imageStream"/>, col lato più lungo ridimensionato a <paramref name="maxSide"/> pixel
    /// mantenendo le proporzioni e raddrizzato secondo l'orientamento EXIF, alla <paramref name="quality"/> indicata. Se l'immagine è già
    /// entro i limiti non viene riscalata (ma resta ricodificata in WebP alla qualità data).
    /// </summary>
    /// <param name="imageStream">Stream del file immagine da elaborare.</param>
    /// <param name="maxSide">Dimensione massima in pixel del lato più lungo.</param>
    /// <param name="quality">Qualità WebP (1-100).</param>
    public static byte[] ToWebp(Stream imageStream, int maxSide, int quality)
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
            // Almeno 1 px: un'immagine molto stretta (un filo di 4000×3) darebbe 0 e un 422 invece della miniatura.
            newWidth = Math.Max(1, (int)Math.Round(original.Width * ratio));
            newHeight = Math.Max(1, (int)Math.Round(original.Height * ratio));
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
        return data.ToArray();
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
