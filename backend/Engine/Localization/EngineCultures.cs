using System.Globalization;
using Backend.Models.Configuration;

namespace Backend.Engine.Localization;

/// <summary>Arricchisce i codici lingua dichiarati in <c>Localization.SupportedLanguages</c> nelle <see cref="CultureInfo"/> tipizzate che alimentano <c>UseRequestLocalization</c>.</summary>
public static class EngineCultures
{
    /// <summary>Cultura dal codice lingua (es. <c>"it"</c>). Lancia solo su un codice malformato: con ICU un codice ben
    /// formato ma sconosciuto diventa una cultura senza dati propri, non un errore.</summary>
    public static CultureInfo Parse(string code) => CultureInfo.GetCultureInfo(code);

    /// <summary>Culture supportate, ridotte alla lingua (<c>pt-BR</c> → <c>pt</c>) e senza doppioni: il frontend manda
    /// <c>Accept-Language</c> col solo codice di lingua, e una cultura regionale non lo accoglierebbe.</summary>
    public static IReadOnlyList<CultureInfo> Supported(LocalizationOptions options) =>
        options.SupportedLanguages
            .Select(code => Parse(Parse(code).TwoLetterISOLanguageName))
            .DistinctBy(culture => culture.Name, StringComparer.OrdinalIgnoreCase)
            .ToArray();

    /// <summary>Cultura di default, ridotta alla lingua come <see cref="Supported"/>. Lancia se non è fra le supportate:
    /// le richieste senza una lingua riconosciuta risponderebbero in una lingua che il sito non ha.</summary>
    public static CultureInfo Default(LocalizationOptions options)
    {
        var culture = Parse(Parse(options.DefaultLanguage).TwoLetterISOLanguageName);
        if (!Supported(options).Any(c => string.Equals(c.Name, culture.Name, StringComparison.OrdinalIgnoreCase)))
            throw new InvalidOperationException(
                $"Localization.DefaultLanguage '{options.DefaultLanguage}' non è fra Localization.SupportedLanguages ({string.Join(", ", options.SupportedLanguages)}).");
        return culture;
    }
}
