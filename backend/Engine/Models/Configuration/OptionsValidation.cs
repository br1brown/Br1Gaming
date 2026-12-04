using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Backend.Models.Configuration;

// Validatori generati a build-time dagli attributi delle classi di opzioni ([Range], [ValidateObjectMembers]).
// I limiti sono quelli di global-settings.schema.json: lo schema li fa vedere all'editor, questi li fanno valere all'avvio.

[OptionsValidator] internal sealed partial class SecurityOptionsValidator : IValidateOptions<SecurityOptions> { }
[OptionsValidator] internal sealed partial class MailOptionsValidator : IValidateOptions<MailOptions> { }
[OptionsValidator] internal sealed partial class MediaOptionsValidator : IValidateOptions<MediaOptions> { }
[OptionsValidator] internal sealed partial class NotificationsOptionsValidator : IValidateOptions<NotificationsOptions> { }

/// <summary>Validazione all'avvio delle opzioni numeriche dell'Engine.</summary>
public static class OptionsValidationExtensions
{
    /// <summary>
    /// Un valore fuori dai limiti (una finestra di rate limit a 0, un heartbeat a 0, una qualità WebP a 200)
    /// ferma l'avvio con il nome del campo, invece di fallire alla prima richiesta che lo usa.
    /// </summary>
    public static IServiceCollection AddEngineOptionsValidation(this IServiceCollection services)
    {
        services.AddSingleton<IValidateOptions<SecurityOptions>, SecurityOptionsValidator>();
        services.AddSingleton<IValidateOptions<MailOptions>, MailOptionsValidator>();
        services.AddSingleton<IValidateOptions<MediaOptions>, MediaOptionsValidator>();
        services.AddSingleton<IValidateOptions<NotificationsOptions>, NotificationsOptionsValidator>();
        services.AddOptions<SecurityOptions>().ValidateOnStart();
        services.AddOptions<MailOptions>().ValidateOnStart();
        services.AddOptions<MediaOptions>().ValidateOnStart();
        services.AddOptions<NotificationsOptions>().ValidateOnStart();
        return services;
    }
}
