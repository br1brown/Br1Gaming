using System.Collections.Concurrent;
using System.Security.Claims;
using Backend.Blob;
using Backend.Models;
using Backend.Security;
using Backend.Stories;

namespace Backend.Store;

/// <summary>
/// Dove il progetto tiene i file caricati (<see cref="IBlobStore{TDetails}"/> di <see cref="UploadDetails"/>). Nel template è una DEMO,
/// come le credenziali di <c>Services/AccountService.cs</c>: in Development tiene i file in memoria (la pagina di prova e l'og:image da
/// <c>blobGuid</c> funzionano, un riavvio li perde), in ogni altro ambiente risponde 501 con una nota su cosa implementare (l'Engine la
/// scrive nel log una volta). Un progetto che accetta file lo riscrive: dove salvarli (disco, database, object storage), chi ne è il
/// proprietario e chi può cancellarli, cosa resta quando un account si cancella. L'Engine gli passa uno stream già controllato e
/// ripulito, non lo rivede; uno store vero lo copia nel suo archivio e in lettura restituisce lo stream del file, senza caricarlo.
/// </summary>
public class AppBlobStore : IBlobStore<UploadDetails>
{
    /// <summary>Tetto della demo in memoria: oltre, un nuovo caricamento risponde 413. Un server di sviluppo non deve finire la memoria per una prova.</summary>
    private const long DemoMaxTotalBytes = 256L * 1024 * 1024;

    private readonly IHostEnvironment _env;
    private readonly TimeProvider _clock;
    private readonly StoryImages _storyImages;
    private readonly ConcurrentDictionary<string, DemoEntry> _files = new(StringComparer.Ordinal);

    /// <summary>Un file della demo: il contenuto, le informazioni arrivate con lui, chi lo ha caricato e quando.</summary>
    private sealed record DemoEntry(byte[] Content, string Extension, UploadDetails Details, string OwnerId, DateTimeOffset SavedAt);

    /// <summary>Inizializza con l'ambiente (la demo vale solo in Development), l'orologio dell'Engine e le immagini delle storie, servite in ogni ambiente.</summary>
    public AppBlobStore(IHostEnvironment env, TimeProvider clock, StoryImages storyImages)
    {
        _env = env;
        _clock = clock;
        _storyImages = storyImages;
    }

    /// <inheritdoc />
    public async Task<string> SaveAsync(BlobUpload<UploadDetails> upload, CancellationToken cancellationToken = default)
    {
        EnsureDemoAllowed();
        var ownerId = OwnerOf(upload.User);
        if (_files.Values.Sum(f => (long)f.Content.Length) + upload.Length > DemoMaxTotalBytes)
            throw new PayloadTooLargeException();
        // La demo tiene il file in memoria; uno store vero copia lo stream nel suo archivio (upload.Content.CopyToAsync).
        var content = new byte[upload.Length];
        await upload.Content.ReadExactlyAsync(content, cancellationToken);
        // La forma che il frontend si aspetta di serie per l'og:image da blobGuid: 32 cifre esadecimali e l'estensione.
        var slug = $"{Guid.NewGuid():N}.{upload.Extension}";
        _files[slug] = new DemoEntry(content, upload.Extension, upload.Details, ownerId, _clock.GetUtcNow());
        return slug;
    }

    /// <inheritdoc />
    public Task<StoredBlob?> OpenAsync(string slug, CancellationToken cancellationToken = default)
    {
        // Le immagini delle storie sono del sito, non caricamenti: valgono anche dove la demo è spenta.
        if (_storyImages.Find(slug) is { } image)
            return Task.FromResult<StoredBlob?>(new StoredBlob(image.OpenRead(), image.Length, "jpg", image.LastWriteTimeUtc));
        EnsureDemoAllowed();
        // Lo slug arriva dall'indirizzo: qui è solo la chiave cercata nel dizionario, mai un percorso.
        return Task.FromResult(_files.TryGetValue(slug, out var file)
            ? new StoredBlob(new MemoryStream(file.Content, writable: false), file.Content.Length, file.Extension, file.SavedAt)
            : null);
    }

    /// <inheritdoc />
    public async Task<string?> ReplaceAsync(string slug, BlobUpload<UploadDetails> upload, CancellationToken cancellationToken = default)
    {
        EnsureDemoAllowed();
        if (!_files.TryGetValue(slug, out var old))
            return null;
        // Il permesso si controlla prima di salvare: un tentativo non autorizzato non lascia un file nuovo senza nessuno che lo cancelli.
        EnsureCanModify(old, upload.User);
        var newSlug = await SaveAsync(upload, cancellationToken);
        _files.TryRemove(slug, out _);
        return newSlug;
    }

    /// <inheritdoc />
    public Task<bool> DeleteAsync(string slug, ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        EnsureDemoAllowed();
        if (!_files.TryGetValue(slug, out var file))
            return Task.FromResult(false);
        EnsureCanModify(file, user);
        return Task.FromResult(_files.TryRemove(slug, out _));
    }

    /// <summary>I file ancora presenti caricati da <paramref name="userId"/>, per l'export dei dati personali (<c>AppPersonalDataStore</c>).
    /// Fuori da Development la demo non ha file: l'elenco è vuoto, non un 501, così l'export resta utilizzabile.</summary>
    public IReadOnlyList<(string Slug, string? Description, DateTimeOffset SavedAt)> OwnedBy(string userId) =>
        _files.Where(f => f.Value.OwnerId == userId)
            .OrderBy(f => f.Value.SavedAt)
            .Select(f => (f.Key, f.Value.Details.Description, f.Value.SavedAt))
            .ToList();

    /// <summary>Cancella ogni file di <paramref name="userId"/>, per la cancellazione dell'account (<c>AppPersonalDataStore</c>).
    /// Ritorna quanti ne ha tolti.</summary>
    public int DeleteAllOwnedBy(string userId)
    {
        var removed = 0;
        foreach (var slug in _files.Where(f => f.Value.OwnerId == userId).Select(f => f.Key).ToList())
            if (_files.TryRemove(slug, out _))
                removed++;
        return removed;
    }

    /// <summary>Modifica e cancella chi ha caricato il file, o un admin.</summary>
    private static void EnsureCanModify(DemoEntry file, ClaimsPrincipal user)
    {
        var session = user.GetSession<SessionInfo>();
        var isOwner = session is not null && session.UserId == file.OwnerId;
        var isAdmin = session?.Roles.Contains(Ruoli.Admin) ?? false;
        if (!isOwner && !isAdmin)
            throw new ForbiddenException();
    }

    /// <summary>L'id dell'utente che carica: senza un payload di sessione leggibile non si sa di chi è il file, e non si salva.</summary>
    private static string OwnerOf(ClaimsPrincipal user) =>
        user.GetSession<SessionInfo>()?.UserId is { Length: > 0 } id ? id : throw new UnauthorizedException();

    /// <summary>Fail-closed come le credenziali demo: fuori da Development la demo in memoria non deve passare per un archivio vero
    /// (i file sparirebbero al primo riavvio). Il 501 dice al client che la funzione non c'è; la nota, che l'Engine scrive nel log alla
    /// prima richiesta, dice al progetto cosa scrivere.</summary>
    private void EnsureDemoAllowed()
    {
        if (_env.IsDevelopment()) return;
        const string note = "Caricamenti: Store/AppBlobStore.cs è la demo del template (file in memoria, solo in Development). " +
            "Implementa IBlobStore<UploadDetails> con il tuo archivio (disco, database, object storage) e chi può modificare o cancellare, " +
            "e registralo in Program.cs al posto della demo; se il sito non accetta file, togli Controllers/BlobController.cs.";
        throw new NotImplementedEndpointException(note);
    }
}
