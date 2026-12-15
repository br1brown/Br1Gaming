using System.Security.Cryptography;
using System.Text;
using Backend.Engine;
using Backend.Models;
using Backend.Models.Configuration;
using Backend.Security;
using Backend.Services;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace Backend.Controllers;

/// <summary>
/// Controller concreto del progetto per l'autenticazione.
/// </summary>
[Route("auth")]
public class AuthController : EngineAuthController
{
    private readonly IValidator<LoginRequest> _validator;
    private readonly AccountService _accounts;
    private readonly byte[] _fingerprintKey;

    /// <summary>
    /// Inizializza il controller con il servizio JWT, il logger, il validator FluentValidation, il servizio account del
    /// progetto, che custodisce la verifica delle credenziali, e la configurazione di sicurezza (per l'impronta nei log).
    /// </summary>
    public AuthController(AuthService auth, ILogger<AuthController> logger, IValidator<LoginRequest> validator, AccountService accounts,
        IOptions<SecurityOptions> security)
        : base(auth, logger)
    {
        _validator = validator;
        _accounts = accounts;
        // Chiave derivata, non la SecretKey stessa: la chiave che firma i JWT non fa da chiave ad altro.
        _fingerprintKey = HKDF.DeriveKey(HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(security.Value.Token.SecretKey), 32,
            info: "br1-login-log-fingerprint"u8.ToArray());
    }

    /// <summary>
    /// Endpoint di login. Valida l'input, delega la verifica delle credenziali ad
    /// <see cref="AccountService"/>, mette il token JWT nel cookie HttpOnly e restituisce lo stato della sessione.
    /// </summary>
    [HttpPost("login")]
    [EnableRateLimiting(SecurityDefaults.LoginRateLimitPolicy)]
    public async Task<ActionResult<SessionState>> Login([FromBody] LoginRequest request)
    {
        // Corpo non valido: 400 con gli errori per campo, scritto dall'handler centrale come ogni altro errore.
        await _validator.EnsureValidAsync(request, HttpContext.RequestAborted);

        // La verifica vive in AccountService (Dominio), non qui: il controller resta il punto
        // HTTP — input, esito, emissione del token — e non sa da dove vengono gli account.
        var session = await _accounts.ValidateCredentialsAsync(request.Username, request.Pwd, HttpContext.RequestAborted);

        if (session is null)
        {
            // Mai il nome digitato: chi sbaglia campo vi scrive la password, e il log la terrebbe in chiaro. L'impronta
            // (HMAC con una chiave del server, irreversibile senza) basta a vedere più tentativi sullo stesso nome.
            Logger.LogWarning("Tentativo di login fallito (impronta del nome utente {Fingerprint}).", UsernameFingerprint(request.Username));
            // Chiave generica: non riveliamo se a sbagliare e' username o password. L'handler la localizza.
            throw new UnauthorizedException("error_invalid_credentials");
        }

        // L'identificativo dell'account, non il nome digitato: basta a sapere chi è entrato, e il log non tiene un dato in più.
        Logger.LogInformation("Login riuscito per l'account {UserId}.", session.UserId);

        // Nel token: il payload di sessione e un ruolo per ogni ruolo di dominio, scritti dall'Engine. Così
        // [Authorize(Roles = Ruoli.Admin)] e le policy native li vedono (session.Roles da solo è invisibile).
        return Ok(SignIn(session, session.Roles));
    }

    /// <summary>Primi 8 caratteri esadecimali dell'HMAC-SHA256 del nome utente in minuscolo: uguali per lo stesso nome, senza
    /// dire quale (né, se è una password scritta nel campo sbagliato, la password).</summary>
    private string UsernameFingerprint(string? username) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(_fingerprintKey, Encoding.UTF8.GetBytes((username ?? "").ToLowerInvariant())))[..8];
}
