namespace Backend.Security;

/// <summary>Un payload di sessione che dice chi è l'utente con un identificativo stabile (l'id dell'account): è la chiave della revoca,
/// che così copre anche i token emessi con un altro nome o altri ruoli. Senza, la chiave è il payload intero. Va implementata in modo
/// esplicito (<c>string ISessionSubject.SessionSubject => UserId;</c>), così non entra nel JSON del payload.</summary>
public interface ISessionSubject
{
    /// <summary>Identificativo stabile dell'utente. Vuoto = come se l'interfaccia non ci fosse.</summary>
    string SessionSubject { get; }
}
