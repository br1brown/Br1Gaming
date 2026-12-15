using FluentValidation;
using Backend.Models;

namespace Backend.Engine;

/// <summary>Validazione esplicita dei corpi delle richieste con i validator FluentValidation del progetto.</summary>
public static class ValidatorExtensions
{
    /// <summary>Valida <paramref name="instance"/> e lancia <see cref="ValidationFailedException"/> (400, errori per campo) se non passa:
    /// un controller la chiama in una riga e l'errore esce come ogni altro, dall'handler centrale e localizzato.</summary>
    public static async Task EnsureValidAsync<T>(this IValidator<T> validator, T instance, CancellationToken cancellationToken = default)
    {
        var result = await validator.ValidateAsync(instance, cancellationToken);
        if (result.IsValid)
            return;
        throw new ValidationFailedException(result.Errors
            .GroupBy(error => error.PropertyName)
            .ToDictionary(group => group.Key, group => group.Select(error => error.ErrorMessage).ToArray()));
    }
}
