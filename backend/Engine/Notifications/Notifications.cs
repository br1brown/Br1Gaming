using System.Security.Claims;
using System.Collections.Concurrent;
using System.Threading.Channels;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Backend.Notifications;

// Sottosistema Notifiche realtime (un solo file): target, messaggio, subscriber, lo stream SSE
// (contratto + implementazione in memoria), il seam del group resolver e la registrazione DI.
// Tutto il concetto "push server→client" in un posto solo (l'endpoint HTTP SSE vive nel controller).

/// <summary>Criterio di selezione dei destinatari di una <see cref="NotificationMessage"/>.</summary>
public enum NotificationTargetKind
{
    /// <summary>Tutti i client connessi.</summary>
    All,

    /// <summary>Una singola connessione, identificata dal suo <c>connectionId</c>.</summary>
    Connection,

    /// <summary>Tutte le connessioni che condividono una chiave di gruppo (semantica decisa dal progetto).</summary>
    Group
}

/// <summary>Destinatario di un push, scelto in modo programmatico dal codice di dominio.</summary>
public readonly record struct NotificationTarget(NotificationTargetKind Kind, string? Value)
{
    /// <summary>Broadcast a tutti i client connessi.</summary>
    public static NotificationTarget All => new(NotificationTargetKind.All, null);

    /// <summary>Solo la connessione indicata.</summary>
    public static NotificationTarget Connection(string connectionId) =>
        new(NotificationTargetKind.Connection, connectionId);

    /// <summary>Tutte le connessioni della chiave di gruppo indicata.</summary>
    public static NotificationTarget Group(string groupKey) =>
        new(NotificationTargetKind.Group, groupKey);
}

/// <summary>Tipi di notifica che il client dell'Engine sa già mostrare.</summary>
public static class NotificationTypes
{
    /// <summary>Il toast di serie: payload <c>{ messageKey, messageParams?, icon? }</c> o <c>{ message, icon? }</c>.</summary>
    public const string Toast = "toast";
}

/// <summary>Icona di un toast, gemella di <c>ToastIcon</c> del frontend. Un valore, non un enum: chi passava
/// già una stringa (<c>Icon = "success"</c>) continua a compilare, e nel JSON resta la stringa.</summary>
[System.Text.Json.Serialization.JsonConverter(typeof(ToastIconJsonConverter))]
public readonly record struct ToastIcon(string Value)
{
    /// <summary>Esito riuscito.</summary>
    public static ToastIcon Success { get; } = new("success");
    /// <summary>Errore.</summary>
    public static ToastIcon Error { get; } = new("error");
    /// <summary>Informazione (il default).</summary>
    public static ToastIcon Info { get; } = new("info");
    /// <summary>Avviso.</summary>
    public static ToastIcon Warning { get; } = new("warning");

    /// <summary>Accetta la stringa di prima (<c>"success"</c>, <c>"info"</c>…).</summary>
    public static implicit operator ToastIcon(string value) => new(value);
    /// <summary>Il valore che arriva al client.</summary>
    public static implicit operator string(ToastIcon icon) => icon.Value;
    /// <inheritdoc />
    public override string ToString() => Value;
}

/// <summary>Scrive <see cref="ToastIcon"/> come la sua stringa.</summary>
internal sealed class ToastIconJsonConverter : System.Text.Json.Serialization.JsonConverter<ToastIcon>
{
    public override ToastIcon Read(ref System.Text.Json.Utf8JsonReader reader, Type typeToConvert, System.Text.Json.JsonSerializerOptions options)
        => new(reader.GetString() ?? "info");

    public override void Write(System.Text.Json.Utf8JsonWriter writer, ToastIcon value, System.Text.Json.JsonSerializerOptions options)
        => writer.WriteStringValue(value.Value);
}

/// <summary>Messaggio realtime spinto dal server: l'engine fornisce solo il contenitore, la forma del <see cref="Payload"/> la decide il chiamante.</summary>
public sealed record NotificationMessage
{
    /// <summary>Tipo logico che guida il dispatch lato client (default <see cref="NotificationTypes.Toast"/>, o un tipo custom con handler registrato).</summary>
    public string Type { get; init; } = NotificationTypes.Toast;

    /// <summary>Dati applicativi serializzati come JSON; per il toast di default il client si aspetta <c>{ messageKey, messageParams?, icon? }</c> o <c>{ message, icon? }</c>.</summary>
    public object? Payload { get; init; }

    /// <summary>Identificativo univoco del messaggio (utile per dedup/lista lato client).</summary>
    public string Id { get; init; } = Guid.NewGuid().ToString("N");

    /// <summary>Istante di emissione (UTC).</summary>
    public DateTimeOffset Timestamp { get; init; } = DateTimeOffset.UtcNow;
}

/// <summary>Una connessione SSE in ascolto: <see cref="ConnectionId"/>, <see cref="GroupKey"/> e il canale (buffer per-connessione) da cui l'endpoint legge.</summary>
public sealed class NotificationSubscriber
{
    // Concorrente: Publish legge mentre la connessione entra in un altro gruppo.
    private readonly ConcurrentDictionary<string, byte> _groups = new(StringComparer.Ordinal);

    internal NotificationSubscriber(string connectionId, string? groupKey, Channel<NotificationMessage> channel)
    {
        ConnectionId = connectionId;
        GroupKey = groupKey;
        Channel = channel;
        if (groupKey is not null) Join(groupKey);
    }

    /// <summary>Identificativo univoco della connessione, comunicato al client al primo frame SSE.</summary>
    public string ConnectionId { get; }

    /// <summary>Il gruppo con cui la connessione è stata aperta, o <c>null</c>. Per sapere se sta in un gruppo: <see cref="IsIn"/>.</summary>
    public string? GroupKey { get; }

    /// <summary>Se la connessione sta nel gruppo, quello di apertura o uno aggiunto dopo.</summary>
    public bool IsIn(string? groupKey) => groupKey is not null && _groups.ContainsKey(groupKey);

    internal void Join(string groupKey) => _groups.TryAdd(groupKey, 0);

    /// <summary>Canale interno: il publisher ci scrive i messaggi destinati a questa connessione.</summary>
    internal Channel<NotificationMessage> Channel { get; }

    /// <summary>Lato lettura del canale, consumato dall'endpoint SSE.</summary>
    public ChannelReader<NotificationMessage> Reader => Channel.Reader;
}

/// <summary>Canale di notifiche realtime server → client (SSE), singleton: registro connessioni + pubblicazione mirata.</summary>
public interface INotificationStream
{
    /// <summary>Registra una nuova connessione e restituisce il relativo <see cref="NotificationSubscriber"/>.</summary>
    /// <param name="groupKey">Chiave di gruppo (dal resolver) o <c>null</c> se la connessione non è raggruppata.</param>
    NotificationSubscriber Subscribe(string? groupKey);

    /// <summary>Aggiunge una connessione aperta a un altro gruppo, uno per volta. Senza effetto se la connessione non c'è più.</summary>
    void Join(string connectionId, string groupKey);

    /// <summary>Rimuove una connessione e ne chiude il canale.</summary>
    void Unsubscribe(string connectionId);

    /// <summary>Pubblica verso i destinatari del target. Ritorna true se almeno una connessione viva l'ha ricevuto (senza finestra TOCTOU rispetto a un IsReachable chiamato prima).</summary>
    bool Publish(NotificationTarget target, NotificationMessage message);

    /// <summary>Storico recuperabile (broadcast + eventuale gruppo, mai le notifiche per-connessione). Con <paramref name="afterId"/> restituisce solo i messaggi successivi (replay da Last-Event-ID).</summary>
    IReadOnlyList<NotificationMessage> GetHistory(string? groupKey, string? afterId = null);

    /// <summary>Se esiste almeno una connessione viva che il target raggiungerebbe. Per pubblicare e sapere se è arrivato basta <see cref="Publish"/>.</summary>
    bool IsReachable(NotificationTarget target);

    /// <summary>Numero di connessioni attualmente attive.</summary>
    int ConnectionCount { get; }
}

/// <summary>Implementazione in memoria di <see cref="INotificationStream"/>: per singola istanza backend, sostituibile con un backplane (es. Redis) per lo scale-out.</summary>
public sealed class NotificationStream : INotificationStream
{
    // Buffer per-connessione: se un client è lento, scartiamo i messaggi più vecchi invece di
    // accumulare memoria all'infinito. Una notifica persa è preferibile a un leak.
    private const int PerConnectionBuffer = 100;

    // Storico recuperabile via API, anch'esso bounded e in memoria (per singola istanza).
    private const int HistoryCapacity = 100;

    private readonly ConcurrentDictionary<string, NotificationSubscriber> _subscribers = new();

    private readonly Lock _historyLock = new();
    private readonly List<HistoryEntry> _history = new();

    private readonly record struct HistoryEntry(NotificationTarget Target, NotificationMessage Message);

    /// <inheritdoc />
    public int ConnectionCount => _subscribers.Count;

    /// <inheritdoc />
    public NotificationSubscriber Subscribe(string? groupKey)
    {
        var channel = Channel.CreateBounded<NotificationMessage>(new BoundedChannelOptions(PerConnectionBuffer)
        {
            FullMode = BoundedChannelFullMode.DropOldest,
            SingleReader = true,
            SingleWriter = false
        });

        var subscriber = new NotificationSubscriber(Guid.NewGuid().ToString("N"), groupKey, channel);
        _subscribers[subscriber.ConnectionId] = subscriber;
        return subscriber;
    }

    /// <inheritdoc />
    public void Join(string connectionId, string groupKey)
    {
        if (_subscribers.TryGetValue(connectionId, out var subscriber))
            subscriber.Join(groupKey);
    }

    /// <inheritdoc />
    public void Unsubscribe(string connectionId)
    {
        if (_subscribers.TryRemove(connectionId, out var subscriber))
            subscriber.Channel.Writer.TryComplete();
    }

    /// <inheritdoc />
    public bool Publish(NotificationTarget target, NotificationMessage message)
    {
        var delivered = false;
        foreach (var subscriber in _subscribers.Values)
        {
            // TryWrite fallisce solo se il canale è già completato (connessione in chiusura): così
            // `delivered` riflette le connessioni davvero vive al momento del push — niente TOCTOU
            // rispetto a un IsReachable chiamato prima.
            if (Matches(target, subscriber) && subscriber.Channel.Writer.TryWrite(message))
                delivered = true;
        }

        // Le notifiche mirate a una connessione sono effimere: niente storico (non recuperabili
        // dopo un reload). Broadcast e gruppo invece restano, per il campanellino.
        if (target.Kind != NotificationTargetKind.Connection)
        {
            lock (_historyLock)
            {
                _history.Add(new HistoryEntry(target, message));
                while (_history.Count > HistoryCapacity)
                    _history.RemoveAt(0);
            }
        }

        return delivered;
    }

    /// <inheritdoc />
    public IReadOnlyList<NotificationMessage> GetHistory(string? groupKey, string? afterId = null)
    {
        lock (_historyLock)
        {
            // Il punto si cerca in tutto lo storico, non solo nella parte del gruppo: l'ultimo messaggio visto può essere di un altro
            // gruppo della stessa connessione. Id sconosciuto o già troncato: si restituisce tutto, il client toglie i doppi per id.
            var seen = string.IsNullOrEmpty(afterId) ? -1 : _history.FindIndex(entry => entry.Message.Id == afterId);
            return _history
                .Skip(seen + 1)
                .Where(entry => entry.Target.Kind == NotificationTargetKind.All
                             || (entry.Target.Kind == NotificationTargetKind.Group && groupKey is not null && entry.Target.Value == groupKey))
                .Select(entry => entry.Message)
                .ToList();
        }
    }

    /// <inheritdoc />
    public bool IsReachable(NotificationTarget target) => _subscribers.Values.Any(s => Matches(target, s));

    private static bool Matches(NotificationTarget target, NotificationSubscriber subscriber) => target.Kind switch
    {
        NotificationTargetKind.All => true,
        NotificationTargetKind.Connection => subscriber.ConnectionId == target.Value,
        NotificationTargetKind.Group => subscriber.IsIn(target.Value),
        _ => false
    };
}

/// <summary>Una connessione in più gruppi: ogni operazione è la sua versione a gruppo singolo, ripetuta. Vale quindi per qualunque
/// <see cref="INotificationStream"/>, anche per quello di un progetto.</summary>
public static class NotificationStreamExtensions
{
    /// <summary>Apre una connessione e la fa entrare in ogni gruppo; un elenco vuoto è una connessione senza gruppo.</summary>
    public static NotificationSubscriber Subscribe(this INotificationStream stream, IReadOnlyList<string> groupKeys)
    {
        var keys = Valid(groupKeys);
        var subscriber = stream.Subscribe(keys.FirstOrDefault());
        foreach (var groupKey in keys.Skip(1))
            stream.Join(subscriber.ConnectionId, groupKey);
        return subscriber;
    }

    /// <summary>Lo storico di ogni gruppo, unito: un messaggio una volta sola (i broadcast sono in tutti), dal più vecchio.</summary>
    public static IReadOnlyList<NotificationMessage> GetHistory(this INotificationStream stream, IReadOnlyList<string> groupKeys, string? afterId = null)
    {
        var keys = Valid(groupKeys);
        if (keys.Count <= 1) return stream.GetHistory(keys.FirstOrDefault(), afterId);
        return keys.SelectMany(groupKey => stream.GetHistory(groupKey, afterId))
            .DistinctBy(message => message.Id).OrderBy(message => message.Timestamp).ToList();
    }

    // Un resolver può dare una chiave vuota (un campo di sessione che manca): non è un gruppo.
    private static List<string> Valid(IReadOnlyList<string> groupKeys) => groupKeys.Where(key => !string.IsNullOrEmpty(key)).ToList();
}

/// <summary>Punto di estensione: decide a quale gruppo appartiene una connessione SSE, senza che l'engine conosca la forma della sessione del progetto (es. l'id utente della sessione).</summary>
/// <remarks>
/// Gli endpoint delle notifiche chiedono solo la chiave API: in <see cref="Resolve"/> <c>context.User</c> è anonimo e il cookie
/// del token non è stato validato. Un gruppo per utente NON si ricava decodificando lì il cookie o il JWT a mano (chiunque
/// potrebbe scriverne uno col payload di un altro e leggerne le notifiche): si sovrascrive <see cref="ResolveAsync"/>, che riceve
/// l'utente del token già validato (firma, scadenza, revoca), e da <see cref="Resolve"/> si restituisce <c>null</c>.
/// </remarks>
public interface INotificationGroupResolver
{
    /// <summary>Chiave di gruppo per la connessione, o <c>null</c> se non raggruppata. Solo per gruppi che non dipendono da chi è
    /// loggato (una lingua, un header): qui il token non è validato.</summary>
    string? Resolve(HttpContext context);

    /// <summary>Quella che l'Engine chiama. <paramref name="user"/> è l'utente del token valido (come <c>OptionalSessionAsync</c> dei
    /// controller: <c>user.GetSession&lt;SessionInfo&gt;()</c>), o <c>null</c> per un visitatore, un token scaduto o revocato, o il
    /// login spento. Di serie delega a <see cref="Resolve"/>.</summary>
    ValueTask<string?> ResolveAsync(HttpContext context, ClaimsPrincipal? user) => ValueTask.FromResult(Resolve(context));

    /// <summary>Quella che l'Engine chiama davvero: tutti i gruppi della connessione (l'utente, il suo ruolo, la sua sede). Di serie il
    /// solo gruppo di <see cref="ResolveAsync"/>. Un gruppo che dipende da chi è loggato va dato solo con <paramref name="user"/> non nullo.</summary>
    async ValueTask<IReadOnlyList<string>> ResolveGroupsAsync(HttpContext context, ClaimsPrincipal? user) =>
        await ResolveAsync(context, user) is { Length: > 0 } key ? [key] : [];
}

/// <summary>Default dell'engine: nessun raggruppamento (anonimo-safe), finché un progetto non registra il proprio resolver.</summary>
public sealed class NullNotificationGroupResolver : INotificationGroupResolver
{
    /// <inheritdoc />
    public string? Resolve(HttpContext context) => null;
}

/// <summary>Registrazione DI del meccanismo di notifiche realtime del template.</summary>
public static class NotificationExtensions
{
    /// <summary>Registra stream e resolver di gruppo (entrambi <c>TryAddSingleton</c>): un progetto può sostituire l'uno o l'altro.</summary>
    public static IServiceCollection AddTemplateNotifications(this IServiceCollection services)
    {
        services.TryAddSingleton<INotificationStream, NotificationStream>();
        services.TryAddSingleton<INotificationGroupResolver, NullNotificationGroupResolver>();
        return services;
    }
}
