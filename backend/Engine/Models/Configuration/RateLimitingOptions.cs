using Microsoft.Extensions.Options;
using System.ComponentModel.DataAnnotations;
namespace Backend.Models.Configuration;

/// <summary>
/// Configurazione del rate limiting delle API: soglia globale (partizionata per IP) e soglie
/// dedicate (login, segnalazioni d'errore dal browser, stream SSE). Letta da <c>Security.ApiConfig.RateLimiting</c>, nel <c>global-settings.local.json</c> come il resto di <c>Security</c>.
/// </summary>
public class RateLimitingOptions
{
    /// <summary>
    /// Attiva/disattiva l'enforcement dei limiti. Se <c>false</c>, ogni richiesta passa senza
    /// essere conteggiata (utile dietro un WAF/reverse proxy che applica già le proprie soglie).
    /// Le policy restano registrate (<c>[EnableRateLimiting("login")]</c> continua a risolvere),
    /// solo senza alcun effetto pratico.
    /// </summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Limite globale, partizionato per IP client.</summary>
    [ValidateObjectMembers]
    public FixedWindowLimitOptions Global { get; set; } = new() { PermitLimit = 500, WindowSeconds = 60 };

    /// <summary>Limite su <c>POST /auth/login</c>, partizionato per IP client.</summary>
    [ValidateObjectMembers]
    public FixedWindowLimitOptions Login { get; set; } = new() { PermitLimit = 5, WindowSeconds = 60 };

    /// <summary>Segnalazioni d'errore dal browser (<c>POST /diagnostics/ui-fault</c>), partizionate per IP client: anonime, e ognuna
    /// diventa un messaggio nel canale degli alert. 10 al minuto bastano a un browser con un bug vero.</summary>
    [ValidateObjectMembers]
    public FixedWindowLimitOptions ClientErrors { get; set; } = new() { PermitLimit = 10, WindowSeconds = 60 };

    /// <summary>Stream SSE (<c>GET /notifications/stream</c>) aperti insieme da uno stesso IP client: uno per scheda, il resto è risposto 429.</summary>
    [Range(1, int.MaxValue)]
    public int StreamConnections { get; set; } = 20;
}

/// <summary>Un limite a finestra fissa: al più <see cref="PermitLimit"/> richieste ogni <see cref="WindowSeconds"/> secondi.</summary>
public class FixedWindowLimitOptions
{
    /// <summary>Richieste ammesse per finestra.</summary>
    [Range(1, int.MaxValue)]
    public int PermitLimit { get; set; }

    /// <summary>Durata della finestra, in secondi.</summary>
    [Range(1, int.MaxValue)]
    public int WindowSeconds { get; set; }
}
