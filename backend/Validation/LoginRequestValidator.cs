using FluentValidation;
using Microsoft.Extensions.Localization;
using Backend.Services;

namespace Backend.Validation;

/// <summary>
/// Validator per <see cref="LoginRequest"/>: al login basta che i campi ci siano. La lunghezza minima
/// della password è una regola di chi la sceglie (registrazione, cambio password), non di chi accede.
/// </summary>
public class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    /// <summary>Regole di validazione del login, con messaggi localizzati via resx.</summary>
    public LoginRequestValidator(IStringLocalizer<SharedResource> localizer)
    {
        RuleFor(x => x.Username)
            .NotEmpty().WithMessage(_ => localizer["username_required"].Value);

        RuleFor(x => x.Pwd)
            .NotEmpty().WithMessage(_ => localizer["pwd_required"].Value);
    }
}
