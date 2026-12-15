using Backend.Models;
using Microsoft.Extensions.Caching.Memory;

namespace Backend.Engine;

/// <summary>Legge i file JSON di <c>data/</c> (es. <c>identity.json</c>) tenendone il testo in cache in memoria: un servizio con la cartella
/// e la cache già sue, così chi legge passa solo il nome. Lo usano l'identità dell'Engine e gli store di progetto.</summary>
public sealed class DataFileReader
{
    private static readonly TimeSpan DefaultCacheDuration = TimeSpan.FromHours(1);

    private readonly string _dataPath;
    private readonly IMemoryCache _cache;

    /// <summary>Legge da <c>data/</c> nella content root dell'host, con la cache condivisa.</summary>
    public DataFileReader(IWebHostEnvironment env, IMemoryCache cache)
    {
        _dataPath = Path.Combine(env.ContentRootPath, "data");
        _cache = cache;
    }

    /// <summary>
    /// Il testo di <c>data/{name}.json</c>, in cache (chiave <c>engine-data:{name}</c>) per un'ora. File o cartella assenti ⇒
    /// <see cref="NotFoundException"/>; anche l'assenza resta in cache, così non si torna sul disco a ogni richiesta.
    /// </summary>
    public Task<string> ReadAsync(string name, CancellationToken cancellationToken = default) =>
        ReadCachedAsync(name, _dataPath, _cache, DefaultCacheDuration, cancellationToken);

    /// <summary>Toglie dalla cache il file <paramref name="name"/>: la prossima lettura torna sul disco.</summary>
    public void Forget(string name) => _cache.Remove(CacheKey(name));

    private static string CacheKey(string name) => $"engine-data:{name}";

    internal static async Task<string> ReadCachedAsync(string name, string dataPath, IMemoryCache cache, TimeSpan cacheDuration, CancellationToken cancellationToken)
    {
        var key = CacheKey(name);
        var content = await cache.GetOrCreateAsync(key, async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = cacheDuration;

            var filePath = Path.Combine(dataPath, $"{name}.json");
            try
            {
                return await File.ReadAllTextAsync(filePath, cancellationToken);
            }
            // File assente ⇒ FileNotFoundException; se manca l'intera cartella dati (dato non
            // configurato affatto, caso legittimo) ⇒ DirectoryNotFoundException, che NON deriva da
            // FileNotFoundException. Entrambi sono "risorsa non trovata": null in cache, NotFoundException sotto.
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
            {
                return null;
            }
        });

        // Chi legge (es. l'identità) traduce NotFoundException in `null` invece di far filtrare un 500.
        return content ?? throw new NotFoundException(name);
    }
}
