namespace Backend.Services;

/// <summary>Body JSON della richiesta di login.</summary>
/// <param name="Username">Nome utente fornito dal client.</param>
/// <param name="Pwd">Password in chiaro inviata dal client.</param>
public record LoginRequest(string? Username, string? Pwd);
