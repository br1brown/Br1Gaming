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
    /// Registra i validatori. Un valore fuori dai limiti (una finestra di rate limit a 0, un heartbeat a 0, una qualità
    /// WebP a 200) ferma l'avvio con il nome del campo quando <see cref="ValidateEngineOptions"/> li esegue.
    /// </summary>
    public static IServiceCollection AddEngineOptionsValidation(this IServiceCollection services)
    {
        services.AddSingleton<IValidateOptions<SecurityOptions>, SecurityOptionsValidator>();
        services.AddSingleton<IValidateOptions<MailOptions>, MailOptionsValidator>();
        services.AddSingleton<IValidateOptions<MediaOptions>, MediaOptionsValidator>();
        services.AddSingleton<IValidateOptions<NotificationsOptions>, NotificationsOptionsValidator>();
        return services;
    }

    /// <summary>Valida subito le opzioni registrate da <see cref="AddEngineOptionsValidation"/>, prima del lavoro di avvio
    /// del progetto (es. le sue migrazioni): <c>ValidateOnStart</c> arriverebbe solo all'avvio dell'host, dopo quel lavoro.</summary>
    public static void ValidateEngineOptions(this IServiceProvider services)
    {
        // Leggere Value esegue i validatori registrati: un valore fuori limite lancia OptionsValidationException.
        _ = services.GetRequiredService<IOptions<SecurityOptions>>().Value;
        _ = services.GetRequiredService<IOptions<MailOptions>>().Value;
        _ = services.GetRequiredService<IOptions<MediaOptions>>().Value;
        _ = services.GetRequiredService<IOptions<NotificationsOptions>>().Value;
    }
}
