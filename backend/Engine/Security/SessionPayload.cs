using System.Security.Claims;
using System.Text.Json;

namespace Backend.Security;

/// <summary>Trasporta un payload di sessione tipizzato dal progetto dentro il JWT come unico claim JSON ("session"); la FORMA (es. <c>SessionInfo</c>) va rispecchiata a mano in <c>session.dto.ts</c>. Il payload torna in chiaro al browser (stato della sessione): solo dati pubblici/identificativi.</summary>
public static class SessionPayload
{
    /// <summary>Le regole JSON di ogni risposta (camelCase, idiomatico TypeScript): il payload torna tale e quale al browser.</summary>
    private static readonly JsonSerializerOptions Json = Backend.Engine.EngineJson.Web;

    /// <summary>Crea il claim "session"; da passare ad <c>AuthService.SignIn</c> (o <c>GenerateToken</c>) fra i claim.</summary>
    public static Claim Claim<T>(T value) =>
        new(SessionClaims.Session, JsonSerializer.Serialize(value, Json));

    /// <summary>Rilegge il payload dal token corrente, o <c>default</c> se assente o non deserializzabile.</summary>
    public static T? GetSession<T>(this ClaimsPrincipal user)
    {
        var raw = user.FindFirst(SessionClaims.Session)?.Value;
        if (string.IsNullOrEmpty(raw)) return default;
        try { return JsonSerializer.Deserialize<T>(raw, Json); }
        catch (JsonException) { return default; }
    }
}
