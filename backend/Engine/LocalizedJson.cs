using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Backend.Models;

namespace Backend.Engine;

/// <summary>Risolve ricorsivamente blocchi JSON localizzati (<c>{ "it": ..., "en": ... }</c>) nella lingua richiesta. Un oggetto è i18n solo
/// se TUTTE le chiavi sono tag lingua veri e almeno una è una lingua del sito; una sola chiave di dominio lo esclude, attraversato
/// ricorsivamente senza collassarlo. Valori vuoti rimossi.</summary>
public static class LocalizedJson
{
    /// <summary>Lingua richiesta, lingua di ripiego e lingue del sito, passate insieme lungo la ricorsione.</summary>
    private readonly record struct Context(string Language, string DefaultLanguage, IReadOnlySet<string> Supported);

    /// <summary>Converte un JSON localizzato in un modello .NET già risolto in <paramref name="language"/> (codice a due lettere, come
    /// <c>CurrentLanguage</c>; un codice regionale vale per la sua lingua), ripiegando su <paramref name="defaultLanguage"/> dove
    /// quella manca. <paramref name="supportedLanguages"/>: le lingue del sito, a due lettere. Lancia <see cref="DecodingException"/> su un
    /// JSON senza valori.</summary>
    public static T Resolve<T>(string json, string language, string defaultLanguage, IReadOnlySet<string> supportedLanguages)
        where T : class
    {
        var root = JsonNode.Parse(json) ?? throw new DecodingException();
        var resolved = ResolveNode(root, new Context(NormalizeLanguage(language, defaultLanguage), defaultLanguage, supportedLanguages));
        return resolved?.Deserialize<T>(EngineJson.Web) ?? throw new DecodingException();
    }

    /// <summary>La lingua ridotta al codice a due lettere (<c>pt-BR</c> → <c>pt</c>); vuota o non valida, quella di default.</summary>
    private static string NormalizeLanguage(string? language, string defaultLanguage)
    {
        if (string.IsNullOrWhiteSpace(language))
            return defaultLanguage;
        try
        {
            return CultureInfo.GetCultureInfo(language.Trim()).TwoLetterISOLanguageName;
        }
        catch (CultureNotFoundException)
        {
            return defaultLanguage;
        }
    }

    private static JsonNode? ResolveNode(JsonNode? node, in Context ctx)
    {
        return node switch
        {
            null => null,
            JsonObject obj => ResolveObject(obj, ctx),
            JsonArray array => ResolveArray(array, ctx),
            JsonValue value => IsEmptyValue(value) ? null : value.DeepClone(),
            _ => node.DeepClone()
        };
    }

    private static JsonNode? ResolveObject(JsonObject obj, in Context ctx)
    {
        if (TryResolveLocalizedObject(obj, ctx, out var localizedValue))
            return ResolveNode(localizedValue, ctx);

        var resolvedObject = new JsonObject();

        foreach (var (key, value) in obj)
        {
            if (key == "$schema") continue;   // indica lo schema all'editor, non è un dato
            var resolvedValue = ResolveNode(value, ctx);

            if (IsEmptyNode(resolvedValue))
                continue;

            resolvedObject[key] = resolvedValue;
        }

        return resolvedObject.Count == 0 ? null : resolvedObject;
    }

    private static JsonNode? ResolveArray(JsonArray array, in Context ctx)
    {
        var resolvedArray = new JsonArray();

        foreach (var item in array)
        {
            var resolvedItem = ResolveNode(item, ctx);
            if (IsEmptyNode(resolvedItem))
                continue;

            resolvedArray.Add(resolvedItem);
        }

        return resolvedArray.Count == 0 ? null : resolvedArray;
    }

    private static bool TryResolveLocalizedObject(JsonObject obj, in Context ctx, out JsonNode? localizedValue)
    {
        localizedValue = null;

        // Blocco i18n: tutte le chiavi sono tag lingua veri e almeno una è una lingua del sito (o quella di
        // default). Le altre lingue non servono a decidere: un identity.json scritto in it/en su un sito solo
        // italiano resta un blocco i18n e si risolve, invece di arrivare intero a una proprietà string (500).
        // La seconda condizione tiene fuori un oggetto di dominio con un'unica chiave che è anche una lingua
        // ("id", indonesiano).
        if (obj.Count == 0
            || obj.Any(property => !IsLanguageKey(property.Key))
            || !HasSiteLanguage(obj, ctx))
            return false;

        // Una voce vuota ("") conta come assente: si passa alla lingua di default, poi alla prima non vuota.
        localizedValue =
            NonEmpty(obj[ctx.Language])
            ?? NonEmpty(obj[ctx.DefaultLanguage])
            ?? obj.FirstOrDefault(property => !IsEmptyNode(property.Value)).Value;

        return true;
    }

    /// <summary>Tag lingua vero nella sua forma canonica (<c>it</c>, <c>pt-BR</c>): un alias che .NET riconduce
    /// a un'altra lingua (<c>tel</c> → <c>te</c>) non conta, così una chiave di dati come quella resta un dato.</summary>
    private static bool IsLanguageKey(string key)
    {
        // Prima la forma (lingua di 2-3 lettere, poi sottotag alfanumerici): le chiavi dei dati ("sedeLegale",
        // "social") non arrivano a GetCultureInfo, che per ognuna lancerebbe un'eccezione a ogni richiesta.
        if (!HasLanguageTagShape(key))
            return false;

        try
        {
            var culture = CultureInfo.GetCultureInfo(key, predefinedOnly: true);
            return string.Equals(culture.Name, key, StringComparison.OrdinalIgnoreCase);
        }
        catch (CultureNotFoundException)
        {
            return false;
        }
    }

    /// <summary>Almeno una chiave è una lingua del sito o quella di default (ridotta alla lingua: <c>pt-BR</c> → <c>pt</c>).</summary>
    private static bool HasSiteLanguage(JsonObject obj, in Context ctx)
    {
        foreach (var property in obj)
        {
            var baseLang = CultureInfo.GetCultureInfo(property.Key).TwoLetterISOLanguageName;
            if (ctx.Supported.Contains(baseLang) || baseLang == ctx.DefaultLanguage)
                return true;
        }
        return false;
    }

    /// <summary>Forma di un tag BCP-47 (<c>it</c>, <c>pt-BR</c>, <c>zh-Hant-TW</c>), senza verificare che la lingua esista.</summary>
    private static bool HasLanguageTagShape(string key)
    {
        var parts = key.Split('-');
        return parts[0].Length is 2 or 3 && parts[0].All(char.IsAsciiLetter)
            && parts.Skip(1).All(part => part.Length is >= 1 and <= 8 && part.All(char.IsAsciiLetterOrDigit));
    }

    private static JsonNode? NonEmpty(JsonNode? node) => IsEmptyNode(node) ? null : node;

    private static bool IsEmptyNode(JsonNode? node)
    {
        return node switch
        {
            null => true,
            JsonObject obj => obj.Count == 0,
            JsonArray array => array.Count == 0,
            JsonValue value => IsEmptyValue(value),
            _ => false
        };
    }

    private static bool IsEmptyValue(JsonValue value)
    {
        return value.TryGetValue<string>(out var text) && string.IsNullOrWhiteSpace(text);
    }
}
