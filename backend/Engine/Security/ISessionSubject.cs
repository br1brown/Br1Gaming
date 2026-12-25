namespace Backend.Security;

/// <summary>Un payload di sessione che sa dire chi è l'utente, con un identificativo che non cambia fra un login e l'altro (l'id
/// dell'account, non il nome né l'email se si possono cambiare). <c>AuthService.SignIn</c> lo scrive nel token
/// (<see cref="SessionClaims.Subject"/>) e la revoca usa quello come chiave: i campi del payload che cambiano (nome visualizzato,
/// ruoli) non creano più una sessione a sé, e una revoca copre anche i token emessi col payload di prima.
/// Va implementata in modo esplicito (<c>string ISessionSubject.SessionSubject => UserId;</c>), così la proprietà non entra
/// nel JSON del payload. Senza, la chiave resta il payload intero, che deve allora essere uguale a ogni login dello stesso utente.</summary>
public interface ISessionSubject
{
    /// <summary>Identificativo stabile dell'utente. Vuoto = come se l'interfaccia non ci fosse.</summary>
    string SessionSubject { get; }
}
