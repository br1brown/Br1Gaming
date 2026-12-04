using System.Buffers.Binary;

namespace Backend.Blob;

/// <summary>Controlla che un file con estensione d'immagine cominci davvero con la firma di quel formato: le immagini si servono
/// inline col loro content-type, e un file d'altro tipo rinominato in <c>.png</c> non deve arrivarci.</summary>
public static class ImageSignature
{
    /// <summary>Byte iniziali che bastano a <see cref="Matches"/>: l'intestazione e il box <c>ftyp</c> di un AVIF.</summary>
    public const int HeaderLength = 64;

    /// <summary>True se l'estensione (con o senza punto) è di un formato immagine di cui si controlla la firma.</summary>
    public static bool IsImageExtension(string extension) => Normalize(extension) is
        "jpg" or "jpeg" or "png" or "gif" or "webp" or "avif" or "bmp";

    /// <summary>True se <paramref name="header"/> (i primi <see cref="HeaderLength"/> byte, o tutto il file se più corto) ha la firma
    /// del formato dell'estensione; true anche per un'estensione che non è un'immagine, dove non c'è firma da controllare.</summary>
    public static bool Matches(ReadOnlySpan<byte> header, string extension) => Normalize(extension) switch
    {
        "jpg" or "jpeg" => header.Length >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF,
        "png" => header.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
        "gif" => header.StartsWith("GIF87a"u8) || header.StartsWith("GIF89a"u8),
        "webp" => header.Length >= 12 && header[..4].SequenceEqual("RIFF"u8) && header.Slice(8, 4).SequenceEqual("WEBP"u8),
        "bmp" => header.StartsWith("BM"u8),
        "avif" => IsAvif(header),
        _ => true,
    };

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

    private static string Normalize(string extension) => extension.TrimStart('.').ToLowerInvariant();
}
