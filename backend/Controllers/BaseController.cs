using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Backend.Delivery;
using Backend.Models;
using Backend.Notifications;
using Backend.Services;

namespace Backend.Controllers;

/// <summary>
/// Controller del progetto per gli endpoint pubblici (sola API key), eredita sicurezza e logger da
/// <see cref="EngineApiController"/>. Aggiungi qui gli endpoint senza auth utente; <see cref="GetSocial"/> è demo.
/// </summary>
[Route("")]
public class BaseController : EngineApiController
{
    private readonly SiteService _service;

    /// <summary>Inizializza col servizio di dominio e il logger. Notifiche/coda/delivery sono ambient da <see cref="EngineApiController"/>, non si iniettano.</summary>
    public BaseController(SiteService service, ILogger<BaseController> logger)
        : base(logger)
    {
        _service = service;
    }

    /// <summary>
    /// Restituisce i social network configurati, con filtro opzionale per nome. Endpoint dimostrativo:
    /// mostra come aggiungere funzionalità al controller ereditato dall'Engine (con notifica realtime
    /// d'esempio, vedi corpo).
    /// </summary>
    [HttpGet("social")]
    public async Task<IActionResult> GetSocial([FromQuery] string[]? nomi, CancellationToken cancellationToken)
    {
        var data = await _service.GetSocialAsync(nomi, cancellationToken);

        // Demo: se il chiamante ha lo stream aperto (X-Connection-Id), gli consegniamo un esito via
        // IDeliveryService col canale DI DEFAULT (Realtime) — pattern "azione di dominio → notifica
        // realtime". Col default l'email NON parte se il client è offline (opt-in con Auto/Email).
        var cid = ConnectionId;
        if (!string.IsNullOrEmpty(cid))
            await Delivery.DeliverAsync(new DeliveryMessage
            {
                Target = NotificationTarget.Connection(cid),
                Body = "Elenco social aggiornato.",
                MessageKey = "socialAggiornati",
                Icon = ToastIcon.Info
            }, cancellationToken: cancellationToken);

        return Ok(data);
    }

    /// <summary>
    /// Endpoint dimostrativo: pubblica una notifica realtime sul client che la chiede, via SSE. Il client è quello
    /// dell'header <c>X-Connection-Id</c> (aggiunto in automatico dal frontend con lo stream aperto); senza, non parte
    /// niente. Testo fisso (chiave i18n) e mai broadcast: chiunque abbia la API key passa da qui, e non deve poter
    /// scrivere un toast a tutti i visitatori.
    /// </summary>
    [HttpPost("notifications/demo/ping")]
    public IActionResult PingNotification()
    {
        var cid = ConnectionId;
        if (string.IsNullOrEmpty(cid))
            return Ok(new { delivered = false, recipients = 0 });

        // Contratto i18n: si manda una CHIAVE di traduzione, il client la traduce nella lingua corrente.
        var delivered = Notifications.Publish(NotificationTarget.Connection(cid), new NotificationMessage
        {
            Type = NotificationTypes.Toast,
            Payload = new { messageKey = "notificaDemoPing", icon = ToastIcon.Info.Value }
        });

        return Ok(new { delivered, recipients = delivered ? 1 : 0 });
    }

    /// <summary>
    /// Demo del pattern "task lungo": accoda un import simulato e risponde subito <c>202 Accepted</c>;
    /// a fine task notifica l'esito via <see cref="IDeliveryService"/> al client che l'ha avviato (header
    /// <c>X-Connection-Id</c>; senza, l'esito non va a nessuno). Nessun indirizzo email dalla richiesta: il
    /// ripiego email di <see cref="DeliveryChannel.Auto"/> va all'indirizzo dell'utente in sessione, che il
    /// <see cref="SessionInfo"/> d'esempio non ha, quindi qui resta solo nel log.
    /// </summary>
    [HttpPost("tasks/demo/import")]
    public IActionResult StartDemoImport()
    {
        var cid = ConnectionId;

        var enqueued = BackgroundQueue.TryEnqueue(async (services, ct) =>
        {
            // Qui useresti uno store risolto da `services` (scoped) per l'import vero dei record.
            await Task.Delay(TimeSpan.FromSeconds(3), ct); // simula l'elaborazione di 12.000 record
            if (string.IsNullOrEmpty(cid))
                return;

            var delivery = services.GetRequiredService<IDeliveryService>();
            await delivery.DeliverAsync(new DeliveryMessage
            {
                Target = NotificationTarget.Connection(cid),
                Title = "Import completato",
                Body = "Import di 12.000 record completato.",   // l'email: il server non ha le traduzioni del frontend
                MessageKey = "importDemoCompletato",
                Icon = ToastIcon.Success
            }, DeliveryChannel.Auto, ct);
        });

        // 503 se la coda è satura (backpressure): si lancia, come ogni errore, per avere il ProblemDetails localizzato.
        if (!enqueued)
            throw new ServiceUnavailableException();
        // 202: accettato ed in elaborazione.
        return Accepted();
    }
}
