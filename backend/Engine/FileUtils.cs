using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Backend.Models;
using Microsoft.Extensions.Caching.Memory;

namespace Backend.Engine;

/// <summary>Utilità per la lettura/deserializzazione dei file JSON in <c>data/</c>: <see cref="ReadStaticFileAsync"/> (cache) e <see cref="LocalizedJsonDeserializer"/> (risoluzione i18n).</summary>
public static class FileUtils
{
    /// <summary>
    /// Legge il contenuto testuale di <c>{dataPath}/{name}.json</c>, in cache in memoria (chiave <c>engine-data:{name}</c>) per
    /// <paramref name="cacheDuration"/>, un'ora se assente; <paramref name="forceReload"/> la svuota e rilegge dal disco.
    /// File o cartella assenti ⇒ <see cref="NotFoundException"/>; anche l'assenza resta in cache, così non si torna sul disco a ogni richiesta.
    /// </summary>
    public static async Task<string> ReadStaticFileAsync(string name, string dataPath, IMemoryCache cache, TimeSpan? cacheDuration = null, bool forceReload = false, CancellationToken cancellationToken = default)
    {
        var key = $"engine-data:{name}";
        if (forceReload)
            cache.Remove(key);

        var content = await cache.GetOrCreateAsync(key, async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = cacheDuration ?? TimeSpan.FromHours(1);

            var filePath = Path.Combine(dataPath, $"{name}.json");
            try
            {
                return await File.ReadAllTextAsync(filePath, cancellationToken);
            }
            // File assente ⇒ FileNotFoundException; se manca l'intera cartella dati (dato non
            // configurato affatto, caso legittimo) ⇒ DirectoryNotFoundException, che NON deriva da
            // FileNotFoundException. Entrambi sono "risorsa non trovata": null in cache, NotFoundException sotto.
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
            {
                return null;
            }
        });

        // Chi legge (es. l'identità) traduce NotFoundException in `null` invece di far filtrare un 500.
        return content ?? throw new NotFoundException(name);
    }
    /// <summary>Risolve ricorsivamente blocchi JSON localizzati (<c>{ "it": ..., "en": ... }</c>) nella lingua richiesta. Un oggetto è i18n solo se TUTTE le chiavi sono tag lingua noti; una sola chiave di dominio lo esclude, attraversato ricorsivamente senza collassarlo. Valori vuoti rimossi.</summary>
    public class LocalizedJsonDeserializer
    {
        private readonly string _defaultLanguage;

        /// <param name="defaultLanguage">
        /// Tag lingua a due lettere (BCP-47) da usare come fallback quando la lingua
        /// richiesta non è disponibile nell'oggetto JSON.
        /// </param>
        public LocalizedJsonDeserializer(string defaultLanguage)
        {
            _defaultLanguage = defaultLanguage;
        }

        /// <summary>
        /// Converte un JSON localizzato in un modello .NET gia' risolto nella lingua effettiva.
        /// </summary>
        public T Deserialize<T>(string json, string language, HashSet<string> supportedLanguages)
            where T : class
        {
            var root = JsonNode.Parse(json) ?? throw new DecodingException();
            var resolved = ResolveNode(root, NormalizeLanguage(language), supportedLanguages);

            return resolved?.Deserialize<T>(EngineJson.Web) ?? throw new DecodingException();
        }

        private string NormalizeLanguage(string? language)
        {
            if (string.IsNullOrWhiteSpace(language))
                return _defaultLanguage;

            var first = language.Split(',')[0].Trim().Split(';')[0].Trim();

            try
            {
                return CultureInfo.GetCultureInfo(first).TwoLetterISOLanguageName;
            }
            catch (CultureNotFoundException)
            {
                return _defaultLanguage;
            }
        }

        private JsonNode? ResolveNode(JsonNode? node, string language, HashSet<string> supportedLanguages)
        {
            return node switch
            {
                null => null,
                JsonObject obj => ResolveObject(obj, language, supportedLanguages),
                JsonArray array => ResolveArray(array, language, supportedLanguages),
                JsonValue value => IsEmptyValue(value) ? null : value.DeepClone(),
                _ => node.DeepClone()
            };
        }

        private JsonNode? ResolveObject(JsonObject obj, string language, HashSet<string> supportedLanguages)
        {
            if (TryResolveLocalizedObject(obj, language, supportedLanguages, out var localizedValue))
                return ResolveNode(localizedValue, language, supportedLanguages);

            var resolvedObject = new JsonObject();

            foreach (var (key, value) in obj)
            {
                if (key == "$schema") continue;   // indica lo schema all'editor, non è un dato
                var resolvedValue = ResolveNode(value, language, supportedLanguages);

                if (IsEmptyNode(resolvedValue))
                    continue;

                resolvedObject[key] = resolvedValue;
            }

            return resolvedObject.Count == 0 ? null : resolvedObject;
        }

        private JsonNode? ResolveArray(JsonArray array, string language, HashSet<string> supportedLanguages)
        {
            var resolvedArray = new JsonArray();

            foreach (var item in array)
            {
                var resolvedItem = ResolveNode(item, language, supportedLanguages);
                if (IsEmptyNode(resolvedItem))
                    continue;

                resolvedArray.Add(resolvedItem);
            }

            return resolvedArray.Count == 0 ? null : resolvedArray;
        }

        private bool TryResolveLocalizedObject(
            JsonObject obj,
            string language,
            HashSet<string> supportedLanguages,
            out JsonNode? localizedValue)
        {
            localizedValue = null;

            if (obj.Count == 0 || obj.Any(property => !IsLanguageKey(property.Key, supportedLanguages)))
                return false;

            // Una voce vuota ("") conta come assente: si passa alla lingua di default, poi alla prima non vuota.
            localizedValue =
                NonEmpty(obj[language])
                ?? NonEmpty(obj[_defaultLanguage])
                ?? obj.FirstOrDefault(property => !IsEmptyNode(property.Value)).Value;

            return true;
        }

        private static bool IsLanguageKey(string key, HashSet<string> supportedLanguages)
        {
            // Prima la forma (lingua di 2-3 lettere, poi sottotag alfanumerici): le chiavi dei dati ("sedeLegale",
            // "social") non arrivano a GetCultureInfo, che per ognuna lancerebbe un'eccezione a ogni richiesta.
            if (!HasLanguageTagShape(key))
                return false;

            try
            {
                var baseLang = CultureInfo.GetCultureInfo(key).TwoLetterISOLanguageName;
                return supportedLanguages.Contains(baseLang);
            }
            catch (CultureNotFoundException)
            {
                return false;
            }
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
}
