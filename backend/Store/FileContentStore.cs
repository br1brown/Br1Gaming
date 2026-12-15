using Backend.Engine;

namespace Backend.Store;

/// <summary>
/// Implementa <see cref="IContentStore"/> leggendo i contenuti da file JSON in <c>data/</c>, con
/// cache: centralizza la lettura fisica, i servizi restano indipendenti dal formato di persistenza.
/// L'identità del sito non passa di qui: vive nel sottosistema Engine <c>IIdentityStore</c>.
/// </summary>
public class FileContentStore : IContentStore
{
    private readonly DataFileReader _files;

    /// <summary>Inizializza lo store sul lettore dei file di <c>data/</c> dell'Engine (con cache condivisa).</summary>
    public FileContentStore(DataFileReader files)
    {
        _files = files;
    }
}
