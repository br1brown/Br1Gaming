namespace Backend.Models;

/// <summary>
/// Le informazioni che il template chiede insieme a un file caricato (<c>POST /blob/up</c>, <c>PUT /blob/{slug}</c>): la parte
/// <c>details</c> del form, in JSON. È il DTO di <c>BlobController</c>; un progetto lo cambia o ne aggiunge altri, uno per controller
/// dei caricamenti (gli avatar, i documenti di una pratica…). Le regole stanno in <c>Validation/UploadDetailsValidator.cs</c>.
/// </summary>
public sealed record UploadDetails
{
    /// <summary>Descrizione facoltativa del file (un testo alternativo, una didascalia).</summary>
    public string? Description { get; init; }
}
