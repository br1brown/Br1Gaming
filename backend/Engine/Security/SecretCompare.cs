using System.Security.Cryptography;
using System.Text;

namespace Backend.Security;

/// <summary>Confronto di segreti (chiavi API, nomi utente) che non rivela col tempo di risposta dove due stringhe differiscono.</summary>
public static class SecretCompare
{
    /// <summary>True se le due stringhe sono uguali byte per byte in UTF-8, in tempo che dipende solo dalla lunghezza.</summary>
    public static bool FixedTimeEquals(string presented, string expected) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(presented), Encoding.UTF8.GetBytes(expected));
}
