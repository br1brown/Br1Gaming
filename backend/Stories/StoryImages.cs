using System.Security.Cryptography;

namespace Backend.Stories;

/// <summary>
/// Le immagini delle storie: <c>data/stories/&lt;storia&gt;/&lt;sceneId&gt;.jpg</c>, più <c>og.jpg</c> per la copertina. Fanno parte del sito,
/// non sono caricamenti: <c>AppBlobStore</c> le serve in sola lettura da <c>GET blob/{guid}</c>, in ogni ambiente. Il guid viene dal contenuto
/// del file: un'immagine sostituita cambia indirizzo e nessuna cache mostra la vecchia. Lette una volta all'avvio: dopo averne aggiunta una
/// si riavvia il backend.
/// </summary>
public class StoryImages
{
    private const string Cover = "og";
    private readonly Dictionary<string, string> _slugs = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, FileInfo> _files = new(StringComparer.Ordinal);

    /// <summary>Legge la cartella delle immagini e ne calcola gli indirizzi.</summary>
    public StoryImages(IHostEnvironment env)
    {
        var root = new DirectoryInfo(Path.Combine(env.ContentRootPath, "data", "stories"));
        if (!root.Exists) return;
        foreach (var file in root.EnumerateFiles("*.jpg", SearchOption.AllDirectories))
        {
            using var content = file.OpenRead();
            var slug = $"{new Guid(SHA256.HashData(content).AsSpan(0, 16)):N}.jpg";
            _slugs[Key(file.Directory!.Name, Path.GetFileNameWithoutExtension(file.Name))] = slug;
            _files[slug] = file;
        }
    }

    /// <summary>Slug del blob con l'immagine della scena, o <c>null</c> se la scena non ne ha.</summary>
    public string? OfScene(string storySlug, string sceneId) => _slugs.GetValueOrDefault(Key(storySlug, sceneId));

    /// <summary>Slug del blob con la copertina della storia, o <c>null</c>.</summary>
    public string? CoverOf(string storySlug) => OfScene(storySlug, Cover);

    /// <summary>Il file di uno slug coniato qui, o <c>null</c>: lo slug arriva dall'indirizzo ed è solo una chiave, mai un percorso.</summary>
    public FileInfo? Find(string slug) => _files.GetValueOrDefault(slug);

    private static string Key(string storySlug, string sceneId) => $"{storySlug}/{sceneId}";
}
