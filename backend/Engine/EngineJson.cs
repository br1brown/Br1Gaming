using System.Text.Json;
using System.Text.Json.Serialization;

namespace Backend.Engine;

/// <summary>Le opzioni JSON del backend, una sola istanza: risposte MVC (<see cref="ApplyTo"/>), stream SSE, payload di sessione, export
/// dei dati personali e lettura dei file di <c>data/</c> seguono le stesse regole, e i metadata dei tipi non si ricostruiscono a ogni consumatore.</summary>
public static class EngineJson
{
    /// <summary>Convenzioni web (camelCase, case-insensitive in lettura), enum come stringhe, campi <c>null</c> omessi in scrittura
    /// (risposte più leggere; in lettura non cambia nulla).</summary>
    public static readonly JsonSerializerOptions Web = ApplyTo(new JsonSerializerOptions(JsonSerializerDefaults.Web));

    /// <summary>Porta su <paramref name="options"/> le regole di <see cref="Web"/> che non sono già quelle web di serie: serve alle opzioni
    /// che il framework crea da sé (MVC), che non si possono sostituire con <see cref="Web"/>.</summary>
    public static JsonSerializerOptions ApplyTo(JsonSerializerOptions options)
    {
        options.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
        options.Converters.Add(new JsonStringEnumConverter());
        return options;
    }
}
