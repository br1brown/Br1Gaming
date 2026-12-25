using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;
using Backend.Models;
using Backend.Models.Configuration;
using Backend.Services;

namespace Backend.Security;

/// <summary>
/// Estensioni che registrano e applicano la sicurezza del template (defense in depth).
/// L'ordine di registrazione e applicazione è fisso.
/// </summary>
public static class SecurityExtensions
{
    /// <summary>Registra autenticazione, autorizzazione, CORS, rate limiting e gestione errori. <paramref name="configureRateLimiting"/> è un hook opzionale invocato dopo il default, per policy/soglie aggiuntive di progetto.</summary>
    public static IServiceCollection AddTemplateSecurity(
        this IServiceCollection services,
        SecurityOptions security,
        Action<RateLimiterOptions>? configureRateLimiting = null)
    {
        // ── OROLOGIO ── Emissione, scadenza e revoca dei token leggono questo TimeProvider; uno registrato dal progetto vince (TryAdd).
        services.TryAddSingleton(TimeProvider.System);

        // ── AUTENTICAZIONE ── Schema primario: API Key (header X-Api-Key).
        var authBuilder = services
            .AddAuthentication(options =>
            {
                // Default per [Authorize] senza policy: basta l'API key.
                // La verifica dell'header avviene in ApiKeyHandler.
                options.DefaultAuthenticateScheme = SecurityDefaults.ApiKeyAuthenticationScheme;
                options.DefaultChallengeScheme = SecurityDefaults.ApiKeyAuthenticationScheme;
            })
            .AddScheme<ApiKeySchemeOptions, ApiKeyHandler>(
                SecurityDefaults.ApiKeyAuthenticationScheme,
                options =>
                {
                    // Chiavi accettate, da Security.ApiConfig.Keys (configurate in global-settings.local.json).
                    // Confronto ORDINALE (case-sensitive): una API key è un segreto,
                    // ignorare il case ne dimezzerebbe l'entropia.
                    options.ValidKeys = new HashSet<string>(security.ApiConfig.Keys, StringComparer.Ordinal);
                });

        // ── JWT BEARER (condizionale) ── Registrato solo col login acceso (Features.Login/PublicLogin).
        if (security.LoginEnabled)
        {
            authBuilder.AddJwtBearer(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    // La firma deve corrispondere alla nostra SecretKey.
                    // Se qualcuno manipola il payload, la firma non torna e il token viene rifiutato.
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = security.Token.GetSigningKey(),
                    // Solo l'algoritmo con cui AuthService firma (RFC 8725 §3.1): nessun altro `alg` dall'header del token.
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256],

                    // Issuer e Audience non vincolati: il template non sa quale sara'
                    // il dominio finale. Attivali per architetture multi-tenant.
                    ValidateIssuer = false,
                    ValidateAudience = false,

                    // Scaduto e' scaduto, nessun margine di grazia.
                    ClockSkew = TimeSpan.Zero
                };
                // Un token firmato e non scaduto può essere stato revocato (account cancellato con
                // DELETE /me/data, logout, account disabilitato): dopo la firma si chiede a
                // LoginRevocation e a ISessionRevocation, e un token emesso prima della revoca è respinto come uno
                // scaduto (401), non resta valido fino a scadenza.
                options.Events = new JwtBearerEvents
                {
                    // Dal browser il token arriva nel cookie HttpOnly; un client che manda Authorization: Bearer usa quello.
                    // Un Authorization di un altro schema (il Basic di un reverse proxy che protegge lo staging) non è un
                    // token di sessione: senza il ripiego sul cookie, dietro quel proxy nessuno resterebbe loggato.
                    OnMessageReceived = context =>
                    {
                        var authorization = context.Request.Headers.Authorization.ToString();
                        if (!authorization.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                            context.Token = SessionCookie.Read(context.Request);
                        return Task.CompletedTask;
                    },
                    OnTokenValidated = async context =>
                    {
                        var services = context.HttpContext.RequestServices;
                        if (context.Principal is not null
                            && await SessionRevocation.IsRevokedAsync(services.GetRequiredService<LoginRevocation>(),
                                services.GetRequiredService<ISessionRevocation>(), context.Principal, context.HttpContext.RequestAborted))
                            context.Fail("Sessione revocata dopo l'emissione del token.");
                    }
                };
            });
            // Scadenza dei token col TimeProvider registrato invece di DateTime.UtcNow: stesse regole ed eccezioni del controllo di IdentityModel.
            services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
                .Configure<TimeProvider>((options, clock) => options.TokenValidationParameters.LifetimeValidator =
                    (notBefore, expires, _, parameters) => ValidateLifetime(clock.GetUtcNow().UtcDateTime, notBefore, expires, parameters.ClockSkew));
            // Registro delle revoche: default in memoria (IMemoryCache), usato qui e da EngineDataPrivacyController.
            // TryAdd: un progetto con più istanze registra la propria ISessionRevocation in Program.cs e vince.
            services.AddMemoryCache();
            services.TryAddSingleton<ISessionRevocation, MemorySessionRevocation>();
            // Logout da un dispositivo: un login solo, sempre in memoria.
            services.TryAddSingleton<LoginRevocation>();
            // Infrastruttura JWT: emissione, rinnovo e revoca dei token di login.
            services.TryAddSingleton<AuthService>();
        }

        // ── AUTORIZZAZIONE ── Policy "RequireLogin", usata via [Authorize(Policy = "RequireLogin")].
        services.AddAuthorization(options =>
        {
            var policyBuilder = new AuthorizationPolicyBuilder(
                // Schema di partenza: API key (serve sempre).
                // I controller con [Authorize] senza policy (la base EngineApiController)
                // si fermano qui: basta X-Api-Key valido.
                SecurityDefaults.ApiKeyAuthenticationScheme);

            if (security.LoginEnabled)
                // Se il login e' attivo, la policy richiede anche il JWT Bearer.
                policyBuilder.AddAuthenticationSchemes(JwtBearerDefaults.AuthenticationScheme);

            policyBuilder.RequireAuthenticatedUser();
            // API key E JWT, non uno dei due: ASP.NET fonde i principal degli schemi elencati e
            // RequireAuthenticatedUser passa appena uno riesce. Il claim lo emette solo ApiKeyHandler.
            policyBuilder.RequireClaim(SecurityDefaults.ApiKeyValidatedClaimType, "true");
            // Il token JWT deve avere il ruolo "Authenticated" (emesso da AuthService).
            // Se LoginEnabled e' false, nessun JWT handler esiste e questo requisito
            // non puo' mai essere soddisfatto: ogni EngineProtectedController resta inaccessibile.
            policyBuilder.RequireRole(SecurityDefaults.AuthenticatedRole);

            options.AddPolicy(SecurityDefaults.RequireLoginPolicy, policyBuilder.Build());
        });

        // RequireLoginPolicy combina due schemi (sopra): senza questo, una richiesta con API key
        // valida ma senza Bearer risulterebbe comunque "autenticata" per ASP.NET Core (basta che
        // UNO schema richiesto abbia successo) e il fallimento di RequireRole diventerebbe un 403
        // invece di un 401 — vedi la remark su LoginChallengeResultHandler.
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, LoginChallengeResultHandler>();

        // ── CORS ────────────────────────────────────────────────────────
        // CorsOrigins vuoto = AllowAnyOrigin deliberato: la protezione reale è l'API key.
        // Security.CorsOrigins restringe le origini che chiamano le API pubbliche con la chiave. Il login no: la sessione sta in un
        // cookie `__Host-` letto solo da richieste dello stesso sito (SessionCookie), quindi un'origine diversa non resta loggata.
        services.AddCors(options =>
        {
            options.AddDefaultPolicy(policy =>
            {
                if (security.CorsOrigins.Length == 0)
                    policy.AllowAnyOrigin();
                else
                    policy.WithOrigins(security.CorsOrigins);

                // Gli header consentiti sono quelli usati dal frontend.
                // Retry-After e' esposto esplicitamente perche' il browser non puo' leggerlo
                // senza WithExposedHeaders, anche se e' gia' presente nella risposta.
                policy.AllowAnyMethod()
                    .WithHeaders("Content-Type", "Authorization", SecurityDefaults.ApiKeyHeaderName, "Accept-Language", SecurityDefaults.ConnectionIdHeaderName)
                    .WithExposedHeaders("Retry-After");
            });
        });

        // ── RATE LIMITING ── Protezione da abuso, partizionata per IP. Soglie in
        // Security.ApiConfig.RateLimiting (nel .local, come il resto di Security), un progetto le cambia lì.
        var apiRateLimiting = security.ApiConfig.RateLimiting;
        services.AddRateLimiter(options =>
        {
            // OnRejected scrive lo stesso ProblemDetails 429 di TooManyRequestsException, con Retry-After. UseRequestLocalization non ha
            // ancora eseguito qui: la lingua la ricava ProblemResponses da Accept-Language.
            options.OnRejected = async (context, _) =>
            {
                // Arrotondato per eccesso: richiedere prima della fine della finestra prenderebbe un altro 429.
                int? retryAfter = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfterSpan)
                    ? (int)Math.Ceiling(retryAfterSpan.TotalSeconds)
                    : null;
                await ProblemResponses.WriteAsync(context.HttpContext, new TooManyRequestsException(retryAfter));
            };

            // Globale, partizionato per IP. Alto abbastanza per una SPA con prefetch, basso
            // abbastanza per bloccare script automatici e crawler — soglia in ApiConfig.RateLimiting.Global.
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
                FixedWindowByIp(context, apiRateLimiting, apiRateLimiting.Global));

            // Dedicata a POST /auth/login, applicata via [EnableRateLimiting("login")] su
            // AuthController.Login: soglia più stretta (ApiConfig.RateLimiting.Login) per rendere
            // impraticabile il brute force sulle credenziali.
            options.AddPolicy(SecurityDefaults.LoginRateLimitPolicy, context =>
                FixedWindowByIp(context, apiRateLimiting, apiRateLimiting.Login));

            // Dedicata a GET /notifications/stream: ogni stream tiene la connessione aperta per ore, quindi
            // conta quanti ne sono aperti insieme per IP (ApiConfig.RateLimiting.StreamConnections), non quanti al minuto.
            options.AddPolicy(SecurityDefaults.NotificationStreamRateLimitPolicy, context =>
                ByIp(context, apiRateLimiting, ip => RateLimitPartition.GetConcurrencyLimiter(ip, _ => new ConcurrencyLimiterOptions
                {
                    PermitLimit = apiRateLimiting.StreamConnections,
                    QueueLimit = 0
                })));

            // Dedicata a POST /diagnostics/ui-fault: anonima e raggiungibile da chiunque passi dal proxy, e ogni
            // segnalazione diventa un messaggio nel canale degli alert (ApiConfig.RateLimiting.ClientErrors, 10 al minuto di serie).
            options.AddPolicy(SecurityDefaults.ClientErrorRateLimitPolicy, context =>
                FixedWindowByIp(context, apiRateLimiting, apiRateLimiting.ClientErrors));

            // Punto di estensione: un progetto che vuole andare oltre le soglie sopra (partizionare
            // per utente, un algoritmo diverso, policy proprie) riceve le stesse options e può
            // aggiungervi o sovrascriverne membri — invocata per ultima, quindi vince lei.
            configureRateLimiting?.Invoke(options);
        });

        // ── GESTIONE ERRORI CENTRALIZZATA ── ApiException → ProblemDetails (RFC 9457).
        services.AddProblemDetails(options =>
        {
            options.CustomizeProblemDetails = context =>
                context.ProblemDetails.Extensions["requestId"] = context.HttpContext.TraceIdentifier;
        });
        services.AddExceptionHandler<ApiExceptionHandler>();

        return services;
    }

    /// <summary>Partizione per IP del client: <c>RemoteIpAddress</c> è già l'IP del visitatore (UseForwardedHeaders lo ha preso da
    /// X-Forwarded-For quando la richiesta arriva dal Node SSR o da un proxy locale). Con <c>RateLimiting.Enabled = false</c> nessun
    /// conteggio: le policy restano registrate (<c>[EnableRateLimiting("login")]</c> risolve comunque), solo senza effetto — un
    /// WAF/reverse proxy a monte può già occuparsene.</summary>
    private static RateLimitPartition<string> ByIp(HttpContext context, RateLimitingOptions limits, Func<string, RateLimitPartition<string>> limiter)
    {
        var ip = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return limits.Enabled ? limiter(ip) : RateLimitPartition.GetNoLimiter(ip);
    }

    /// <summary>Finestra fissa per IP con la soglia <paramref name="window"/>; oltre si rifiuta subito, senza accodare.</summary>
    private static RateLimitPartition<string> FixedWindowByIp(HttpContext context, RateLimitingOptions limits, FixedWindowLimitOptions window) =>
        ByIp(context, limits, ip => RateLimitPartition.GetFixedWindowLimiter(ip, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = window.PermitLimit,
            Window = TimeSpan.FromSeconds(window.WindowSeconds),
            QueueLimit = 0
        }));

    /// <summary>Aggiunge alla pipeline HTTP i middleware di sicurezza del template, nell'ordine fisso.</summary>
    public static WebApplication UseTemplateSecurity(
        this WebApplication app,
        SecurityOptions security)
    {
        // ── REQUEST ID ──────────────────────────────────────────────────
        // Correlazione end-to-end con l'SSR Node.
        app.Use(async (context, next) =>
        {
            var incoming = context.Request.Headers[SecurityDefaults.RequestIdHeaderName].ToString();
            if (!string.IsNullOrEmpty(incoming) && IsValidRequestId(incoming))
                context.TraceIdentifier = incoming;

            // In OnStarting: UseExceptionHandler svuota gli header prima di scrivere l'errore, e l'id serve proprio lì.
            context.Response.OnStarting(() =>
            {
                context.Response.Headers[SecurityDefaults.RequestIdHeaderName] = context.TraceIdentifier;
                return Task.CompletedTask;
            });
            await next();
        });

        // X-Forwarded-For/Proto: solo dalla rete del container (il Node SSR), dal gateway solo con BehindProxy. Vedi ForwardedHeadersSetup.
        app.UseTemplateForwardedHeaders(security);

        // CORS prima del rate limiter: i preflight OPTIONS che il browser
        // manda automaticamente prima di ogni richiesta cross-origin vengono
        // gestiti qui e non consumano il budget del rate limiter.
        app.UseCors();

        // Gestione centralizzata errori: deve precedere UseRateLimiter per catturare
        // eventuali eccezioni sollevate nell'elaborazione interna del limiter.
        // I 429 generati da OnRejected non passano per qui (non sono eccezioni),
        // ma qualsiasi altra eccezione inattesa del limiter arriva a questo handler.
        app.UseExceptionHandler();
        app.UseStatusCodePages();

        // Header di sicurezza da security-headers.json, condivisi col frontend SSR: applicati anche
        // qui, PRIMA del rate limiter così li porta anche il 429 di OnRejected, perché quando backend.public è attivo il backend diventa raggiungibile dal browser
        // a prescindere dal reverse proxy. CSP esclusa: il backend serve solo JSON, dove non ha effetto.
        // Strict-Transport-Security è la stessa del frontend, solo su HTTPS, mai per localhost né in Development: le risposte /api arrivano
        // al browser sullo stesso host delle pagine, e una policy diversa (quella di serie di UseHsts) indebolirebbe la sua.
        var hstsEnabled = !app.Environment.IsDevelopment(); // il browser lo ricorderebbe per l'host di sviluppo
        var hsts = security.Headers
            .FirstOrDefault(h => string.Equals(h.Key, "Strict-Transport-Security", StringComparison.OrdinalIgnoreCase)).Value;
        if (security.Headers.Count > 0)
        {
            var browserHeaders = security.Headers
                .Where(h => !string.Equals(h.Key, "Content-Security-Policy", StringComparison.OrdinalIgnoreCase)
                         && !string.Equals(h.Key, "Strict-Transport-Security", StringComparison.OrdinalIgnoreCase))
                .ToArray();

            app.Use(async (context, next) =>
            {
                context.Response.OnStarting(() =>
                {
                    foreach (var (name, value) in browserHeaders)
                        context.Response.Headers[name] = value;
                    if (hstsEnabled && !string.IsNullOrEmpty(hsts) && context.Request.IsHttps && !IsLoopbackHost(context.Request.Host.Host))
                        context.Response.Headers.StrictTransportSecurity = hsts;
                    return Task.CompletedTask;
                });
                await next();
            });
        }

        // Rate limiting per IP del client.
        // 500 req/min globali, 5 req/min su login, 20 stream di notifiche aperti per IP (default — configurabili in Security.ApiConfig.RateLimiting).
        // Sta subito dopo l'exception handler (fail fast): se un client sta abusando,
        // viene bloccato subito senza sprecare risorse sui middleware successivi.
        app.UseRateLimiter();

        // Senza Strict-Transport-Security in security-headers.json resta la policy di serie di ASP.NET Core (fuori da Development).
        if (hstsEnabled && string.IsNullOrEmpty(hsts))
            app.UseHsts();

        return app;
    }

    /// <summary>Gli host per cui HSTS non si emette, come le esclusioni di serie di <c>UseHsts</c>.</summary>
    private static bool IsLoopbackHost(string host) =>
        host is "localhost" or "127.0.0.1" or "[::1]";

    /// <summary>
    /// Un X-Request-Id in ingresso è accettato solo se alfanumerico (oltre a '.', '-', '_') e non più lungo di 128 caratteri.
    /// </summary>
    private static bool IsValidRequestId(string value) =>
        value.Length <= 128 && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '_');

    /// <summary>Il controllo di scadenza di IdentityModel con un'ora passata da fuori: scaduto se <c>exp</c> è prima di adesso, non ancora valido se
    /// <c>nbf</c> è dopo; senza <c>exp</c> il token non vale (il template li emette sempre con scadenza). Lancia le stesse eccezioni del controllo di serie.</summary>
    internal static bool ValidateLifetime(DateTime now, DateTime? notBefore, DateTime? expires, TimeSpan clockSkew)
    {
        if (expires is null)
            throw new SecurityTokenNoExpirationException("IDX10225: Lifetime validation failed. The token is missing an Expiration Time.");
        if (notBefore is { } nbf && nbf > expires)
            throw new SecurityTokenInvalidLifetimeException($"IDX10224: Lifetime validation failed. The NotBefore: '{nbf:O}' is after Expires: '{expires:O}'.") { NotBefore = nbf, Expires = expires.Value };
        if (notBefore is { } start && start > now.Add(clockSkew))
            throw new SecurityTokenNotYetValidException($"IDX10222: Lifetime validation failed. The token is not yet valid. ValidFrom (UTC): '{start:O}', Current time (UTC): '{now:O}'.") { NotBefore = start };
        if (expires < now.Add(-clockSkew))
            throw new SecurityTokenExpiredException($"IDX10223: Lifetime validation failed. The token is expired. ValidTo (UTC): '{expires:O}', Current time (UTC): '{now:O}'.") { Expires = expires.Value };
        return true;
    }
}
