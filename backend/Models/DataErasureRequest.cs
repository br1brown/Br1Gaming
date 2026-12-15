namespace Backend.Models;

/// <summary>
/// Le scelte di chi cancella l'account, corpo JSON di <c>POST /me/data/erase</c> (<c>DELETE /me/data</c> vale questa richiesta
/// vuota). A contratto fisso con l'Engine (<c>EngineDataPrivacyController</c>): file, nome del tipo e costruttore senza argomenti
/// restano questi, il contenuto è del progetto. La riceve <c>AppPersonalDataStore.EraseAsync</c>, che decide cosa cancellare.
/// Il template non chiede nulla: si cancella tutto (account e file caricati). Un progetto ci aggiunge, per esempio, la scelta di
/// lasciare i contenuti pubblicati in forma anonima, e un validator in <c>Validation/</c> se servono regole.
/// </summary>
public sealed record DataErasureRequest;
