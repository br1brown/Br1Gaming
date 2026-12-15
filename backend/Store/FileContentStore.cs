using System.Text.Json;
using Backend.Models;
using Backend.Engine;

namespace Backend.Store;

/// <summary>
/// Implementa <see cref="IContentStore"/> leggendo i contenuti da file JSON in <c>data/</c>, con
/// cache: centralizza la lettura fisica, i servizi restano indipendenti dal formato di persistenza.
/// </summary>
public class FileContentStore : IContentStore
{
    private readonly DataFileReader _files;

    /// <summary>Inizializza lo store sul lettore dei file di <c>data/</c> dell'Engine (con cache condivisa).</summary>
    public FileContentStore(DataFileReader files)
    {
        _files = files;
    }

    /// <summary>Recupera i social da <c>social.json</c>: mappa nome→URL, pronta per filtro/esposizione.</summary>
    public async Task<Dictionary<string, string>> GetSocialAsync(CancellationToken cancellationToken = default)
    {
        var json = await _files.ReadAsync("social", cancellationToken);
        return JsonSerializer.Deserialize<Dictionary<string, string>>(json, EngineJson.Web)
            ?? throw new DecodingException();
    }
}
