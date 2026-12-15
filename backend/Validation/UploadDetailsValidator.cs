using FluentValidation;
using Backend.Models;

namespace Backend.Validation;

/// <summary>Validator di <see cref="UploadDetails"/>: lo esegue l'Engine prima di passare il file allo store, e un DTO che non passa
/// risponde 400 con gli errori per campo.</summary>
public class UploadDetailsValidator : AbstractValidator<UploadDetails>
{
    /// <summary>La descrizione resta una riga di testo, non un documento.</summary>
    public UploadDetailsValidator()
    {
        RuleFor(x => x.Description).MaximumLength(500);
    }
}
