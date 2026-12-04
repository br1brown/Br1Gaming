using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Routing;

namespace Backend.Models.Configuration;

/// <summary>Indirizzo delle API visto dal browser (§ <c>Api</c> di global-settings.json). Il frontend compila lo stesso
/// valore: il Node SSR chiama il backend con quel prefisso, e il backend lo toglie con <c>UsePathBase</c>.</summary>
public static partial class ApiOptions
{
    /// <summary>Assente in global-settings.json: il valore di sempre.</summary>
    public const string DefaultPrefix = "/api";

    /// <summary>Stessa regola dello schema e di <c>scripts/config/api-prefix.ts</c>: un segmento, minuscolo, lettere, cifre e trattini.</summary>
    [GeneratedRegex("^/[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex Pattern();

    /// <summary><c>Api:Prefix</c>, o <see cref="DefaultPrefix"/> se assente. Lancia su un valore che il build del frontend
    /// avrebbe rifiutato: i due lati userebbero prefissi diversi.</summary>
    public static string ReadPrefix(IConfiguration configuration)
    {
        var prefix = configuration["Api:Prefix"];
        if (prefix is null)
            return DefaultPrefix;
        if (!Pattern().IsMatch(prefix))
            throw new InvalidOperationException(
                $"Api.Prefix \"{prefix}\" non è valido: un segmento solo che inizia con \"/\", minuscolo, lettere, cifre e trattini (es. \"/api\").");
        return prefix;
    }

    /// <summary>Lancia se una rotta del backend comincia col segmento del prefisso: <c>UsePathBase</c> lo toglierebbe anche
    /// alle chiamate dirette del Node SSR (sitemap, blob, security.txt), che arrivano senza prefisso.</summary>
    public static void EnsureNoRouteCollision(IEndpointRouteBuilder endpoints, string prefix)
    {
        var segment = prefix[1..];
        var colliding = endpoints.DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Select(endpoint => endpoint.RoutePattern)
            .Where(pattern => pattern.PathSegments.Count > 0
                && pattern.PathSegments[0].IsSimple
                && pattern.PathSegments[0].Parts[0] is Microsoft.AspNetCore.Routing.Patterns.RoutePatternLiteralPart literal
                && string.Equals(literal.Content, segment, StringComparison.OrdinalIgnoreCase))
            .Select(pattern => "/" + pattern.RawText?.TrimStart('/'))
            .Distinct()
            .ToList();
        if (colliding.Count > 0)
            throw new InvalidOperationException(
                $"Api.Prefix \"{prefix}\" coincide con le rotte del backend {string.Join(", ", colliding)}: scegline un altro in global-settings.json.");
    }
}
