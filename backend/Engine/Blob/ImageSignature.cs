namespace Backend.Blob;

/// <summary>Controlla che un file con estensione d'immagine cominci davvero con la firma di quel formato: le immagini si servono
/// inline col loro content-type, e un file d'altro tipo rinominato in <c>.png</c> non deve arrivarci. Le firme sono in <see cref="ImageFormats"/>.</summary>
public static class ImageSignature
{
    /// <summary>Byte iniziali che bastano a <see cref="Matches"/>: l'intestazione e il box <c>ftyp</c> di un AVIF.</summary>
    public const int HeaderLength = ImageFormats.HeaderLength;

    /// <summary>True se <paramref name="header"/> (i primi <see cref="HeaderLength"/> byte, o tutto il file se più corto) ha la firma
    /// del formato dell'estensione; true anche per un'estensione che non è un'immagine, dove non c'è firma da controllare.</summary>
    public static bool Matches(ReadOnlySpan<byte> header, string extension) =>
        ImageFormats.ByExtension(extension) is not { } format || format.Matches(header);
}
