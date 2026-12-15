using System.Security.Claims;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Backend.Engine;
using Backend.Models.Configuration;

namespace Backend.Blob;

/// <summary>Un file caricato che ha già passato l'involucro di sicurezza dell'Engine (<see cref="Backend.Controllers.EngineBlobController{TDetails}"/>):
/// dimensione entro il limite, estensione ammessa, firma d'immagine verificata e posizione tolta da JPEG, PNG e WebP. Il Dominio lo
/// salva come vuole, senza ricontrollarlo.</summary>
/// <typeparam name="TDetails">Le informazioni che il Dominio chiede insieme al file (una sezione, una descrizione…), già lette e validate.</typeparam>
/// <param name="Content">Il contenuto da salvare, già ripulito: uno stream all'inizio, da leggere una volta fino in fondo
/// (<c>CopyToAsync</c> verso il file o l'archivio). Vale fino al ritorno del metodo dello store, poi lo chiude l'Engine: lo store non
/// lo tiene e non lo chiude.</param>
/// <param name="Length">Quanti byte dà <paramref name="Content"/>.</param>
/// <param name="Extension">L'estensione, minuscola e senza punto (<c>jpg</c>, <c>pdf</c>): una di quelle ammesse dal controller.</param>
/// <param name="Details">Le informazioni del Dominio arrivate con il file.</param>
/// <param name="User">Chi carica: sempre loggato, con la sessione ancora valida dopo l'arrivo dell'ultimo byte.</param>
public sealed record BlobUpload<TDetails>(Stream Content, long Length, string Extension, TDetails Details, ClaimsPrincipal User);

/// <summary>Un file salvato, come il Dominio lo apre perché l'Engine lo serva.</summary>
/// <param name="Content">Il contenuto, uguale per sempre sotto lo stesso slug: uno stream aperto e non ancora letto (un
/// <c>FileStream</c>, la risposta di un object storage). L'Engine lo legge solo quando serve il corpo, non per una rivalidazione (304)
/// né per una variante <c>webopt</c> già in cache, e lo chiude a fine richiesta. Se si può riposizionare (<see cref="Stream.CanSeek"/>)
/// la risposta porta <c>Content-Length</c> e accetta le richieste <c>Range</c>; altrimenti il file va sempre intero.</param>
/// <param name="Length">La dimensione in byte, nota senza leggere il contenuto: entra nell'ETag.</param>
/// <param name="Extension">L'estensione con cui è stato salvato, senza punto: decide il content-type della risposta.</param>
/// <param name="LastModified">Quando è stato salvato (<c>Last-Modified</c> della risposta).</param>
public sealed record StoredBlob(Stream Content, long Length, string Extension, DateTimeOffset LastModified);

/// <summary>
/// Dove il Dominio tiene i file caricati, per un tipo di informazioni <typeparamref name="TDetails"/>: lo chiama
/// <see cref="Backend.Controllers.EngineBlobController{TDetails}"/>, e l'Engine non sa altro (disco, database, object storage, chi
/// è il proprietario). Lo slug lo conia il Dominio e non cambia mai contenuto: una sostituzione dà uno slug nuovo. Per l'og:image da
/// <c>blobGuid</c> lo slug ha la forma che il frontend si aspetta di serie, 32 cifre esadecimali e un'estensione facoltativa
/// (<c>Guid.NewGuid():N</c> più <c>.jpg</c>); un'altra forma vuole <c>backend.blobUrl</c> in <c>site.ts</c>.
/// </summary>
/// <remarks>Lo <c>slug</c> che arriva a <see cref="OpenAsync"/>, <see cref="ReplaceAsync"/> e <see cref="DeleteAsync"/> è testo scritto
/// da chi chiama, preso dall'indirizzo: <see cref="OpenAsync"/> lo riceve anche da un visitatore anonimo. L'Engine scarta solo ciò che
/// nessuno slug può essere (<see cref="BlobSlug.IsPlausible"/>: vuoto, troppo lungo, con separatori di percorso, <c>..</c> o caratteri
/// di controllo) e non ne conosce la forma: lo store lo confronta con gli slug che ha coniato (una chiave cercata nel suo registro, o
/// la forma esatta verificata) prima di farne un percorso o una chiave d'archivio.</remarks>
/// <typeparam name="TDetails">Il DTO del Dominio che arriva con ogni caricamento.</typeparam>
public interface IBlobStore<TDetails> where TDetails : class
{
    /// <summary>Salva un file nuovo e ne restituisce lo slug.</summary>
    Task<string> SaveAsync(BlobUpload<TDetails> upload, CancellationToken cancellationToken = default);

    /// <summary>Apre il file dello <paramref name="slug"/>, o <c>null</c> se non c'è (risposta 404). Chiamato a ogni <c>GET</c>, anche
    /// per una rivalidazione che finisce in 304, e all'inizio di un <c>PUT</c> per sapere se il file esiste prima di ricevere il corpo:
    /// apre senza leggere il contenuto.</summary>
    Task<StoredBlob?> OpenAsync(string slug, CancellationToken cancellationToken = default);

    /// <summary>Sostituisce il file di <paramref name="slug"/> con <paramref name="upload"/>: salva il nuovo, toglie il vecchio e
    /// restituisce il nuovo slug; <c>null</c> se <paramref name="slug"/> non c'è (risposta 404). Chi può farlo lo decide il Dominio
    /// (<c>ForbiddenException</c> per un 403), prima di salvare.</summary>
    Task<string?> ReplaceAsync(string slug, BlobUpload<TDetails> upload, CancellationToken cancellationToken = default);

    /// <summary>Cancella il file di <paramref name="slug"/> per conto di <paramref name="user"/> (sempre loggato): <c>false</c> se non
    /// c'è (risposta 404). Chi può farlo lo decide il Dominio (<c>ForbiddenException</c> per un 403).</summary>
    Task<bool> DeleteAsync(string slug, ClaimsPrincipal user, CancellationToken cancellationToken = default);
}

/// <summary>Il controllo che l'Engine fa su uno slug arrivato dall'indirizzo, prima di passarlo allo store.</summary>
public static class BlobSlug
{
    /// <summary>Lunghezza massima di uno slug: quella di un nome di file.</summary>
    public const int MaxLength = 255;

    /// <summary>False per ciò che nessuno store può aver coniato come slug: vuoto, oltre <see cref="MaxLength"/>, con <c>/</c>,
    /// <c>\</c>, <c>..</c> o un carattere di controllo. Non dice che lo slug esiste né che ha la forma di quelli dello store.</summary>
    public static bool IsPlausible(string? slug)
    {
        if (slug is not { Length: > 0 and <= MaxLength } || slug.Contains("..", StringComparison.Ordinal))
            return false;
        foreach (var c in slug)
            if (c is '/' or '\\' || char.IsControl(c))
                return false;
        return true;
    }
}

/// <summary>Il content-type di un file dalla sua estensione: le immagini di <see cref="ImageFormats"/> (che
/// <see cref="FileExtensionContentTypeProvider"/> di serie non conosce tutte, come <c>.avif</c>), poi l'elenco di ASP.NET.</summary>
internal static class BlobContentTypes
{
    private static readonly FileExtensionContentTypeProvider Provider = Create();

    private static FileExtensionContentTypeProvider Create()
    {
        var provider = new FileExtensionContentTypeProvider();
        foreach (var format in ImageFormats.All)
            foreach (var extension in format.Extensions)
                provider.Mappings["." + extension] = format.ContentType;
        return provider;
    }

    /// <summary>Content-type dell'estensione (con o senza punto), <c>application/octet-stream</c> se sconosciuta.</summary>
    public static string For(string extension) =>
        Provider.TryGetContentType("f." + extension.TrimStart('.'), out var contentType) ? contentType : "application/octet-stream";
}

/// <summary>Registrazione DI del sottosistema blob del template.</summary>
public static class BlobExtensions
{
    /// <summary>Registra la cache dei blob ridimensionati al volo (<c>GET /blob/{slug}?webopt=true</c>): dedicata, con un tetto in MB
    /// (<see cref="MediaOptions.WebOptCacheMaxMb"/>) che la <c>IMemoryCache</c> condivisa non ha. Dove stanno i file lo decide il
    /// Dominio, registrando il proprio <see cref="IBlobStore{TDetails}"/> per ogni controller dei caricamenti.</summary>
    public static IServiceCollection AddTemplateBlob(this IServiceCollection services)
    {
        services.TryAddSingleton(sp => new BoundedByteCache(sp.GetRequiredService<IOptions<MediaOptions>>().Value.WebOptCacheMaxMb));
        return services;
    }
}
