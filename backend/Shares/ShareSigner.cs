using System.Security.Cryptography;
using System.Text;

namespace Backend.Shares;

/// <summary>
/// Firma HMAC delle generazioni: il backend firma ogni testo che produce, e la condivisione accetta
/// solo testi con firma valida. Così nella lista pubblica finiscono unicamente output genuini del
/// generatore, non testo arbitrario inviato a mano.
/// </summary>
/// <remarks>
/// La chiave si legge da <c>Custom:ShareSignKey</c> (config di progetto). Se assente si genera una
/// chiave casuale per-processo: basta perché generazione e condivisione avvengono nello stesso ciclo
/// di vita del server. Valorizzare la chiave in config rende le firme stabili tra riavvii/istanze.
/// </remarks>
public sealed class ShareSigner
{
    private readonly byte[] _key;

    /// <summary>Inizializza il firmatario con la chiave da config (o una casuale per-processo).</summary>
    /// <param name="config">Configurazione applicativa (sezione <c>Custom</c>).</param>
    public ShareSigner(IConfiguration config)
    {
        var configured = config["Custom:ShareSignKey"];
        _key = !string.IsNullOrWhiteSpace(configured)
            ? Encoding.UTF8.GetBytes(configured)
            : RandomNumberGenerator.GetBytes(32);
    }

    /// <summary>Firma slug, markdown e scelte e restituisce la firma in base64url. Le scelte entrano
    /// ordinate per chiave, una riga <c>chiave=valore</c> ciascuna: l'ordine del dizionario non conta.</summary>
    public string Sign(string slug, string markdown, IReadOnlyDictionary<string, string>? scelte = null)
    {
        var testo = new StringBuilder(slug).Append('\n').Append(markdown);
        if (scelte is { Count: > 0 })
            foreach (var (k, v) in scelte.OrderBy(s => s.Key.ToLowerInvariant(), StringComparer.Ordinal))
                testo.Append('\n').Append(k.ToLowerInvariant()).Append('=').Append(v);
        using var hmac = new HMACSHA256(_key);
        var mac = hmac.ComputeHash(Encoding.UTF8.GetBytes(testo.ToString()));
        return Convert.ToBase64String(mac).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    /// <summary>Verifica una firma in tempo costante.</summary>
    public bool Verify(string slug, string markdown, string? sig, IReadOnlyDictionary<string, string>? scelte = null)
    {
        var expected = Encoding.UTF8.GetBytes(Sign(slug, markdown, scelte));
        var actual = Encoding.UTF8.GetBytes(sig ?? string.Empty);
        return expected.Length == actual.Length && CryptographicOperations.FixedTimeEquals(expected, actual);
    }
}
