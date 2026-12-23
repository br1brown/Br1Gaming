using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Backend.Shares;
using Backend.Generators;
using Backend.Models;
using Backend.Services;

namespace Backend.Controllers;

/// <summary>
/// Controller concreto del progetto per gli endpoint pubblici (API key).
/// </summary>
/// <remarks>
/// Eredita sicurezza e logger da <see cref="EngineApiController"/>. Resta "magro": lo slug
/// arriva dall'URL e l'unico lavoro è lo switch verso il wrapper tipizzato del servizio
/// (slug sconosciuto → 404). Come i generatori si compongano è affare di GeneratorService.
/// </remarks>
[Route("")]
public class BaseController : EngineApiController
{
    private readonly StoryService _stories;
    private readonly GeneratorService _generators;
    private readonly IShareStore _shares;
    private readonly ShareSigner _signer;
    private readonly IValidator<StoryPlayRequestDto> _playValidator;
    private readonly FintoSpagnoloTranslator _translator;
    private readonly LombrosoScanner _lombroso;
    private readonly LandingService _landing;
    private readonly ModulisticaFeed _modulistica;

    /// <summary>Inizializza il controller con i servizi di dominio, il validator del play e il logger.</summary>
    public BaseController(
        StoryService stories,
        GeneratorService generators,
        IShareStore shares,
        ShareSigner signer,
        IValidator<StoryPlayRequestDto> playValidator,
        FintoSpagnoloTranslator translator,
        LombrosoScanner lombroso,
        LandingService landing,
        ModulisticaFeed modulistica,
        ILogger<BaseController> logger)
        : base(logger)
    {
        _stories = stories;
        _generators = generators;
        _shares = shares;
        _signer = signer;
        _playValidator = playValidator;
        _translator = translator;
        _lombroso = lombroso;
        _landing = landing;
        _modulistica = modulistica;
    }

    // ── Storie ───────────────────────────────────────────────────────

    /// <summary>Catalogo delle storie disponibili.</summary>
    [HttpGet("stories")]
    public IActionResult GetStoriesCatalog()
    {
        var dtos = _stories.GetCatalog()
            .Select(s => _stories.Summarize(s))
            .ToList();
        return Ok(dtos);
    }

    /// <summary>Info di una singola storia per slug (slug sconosciuto → 404).</summary>
    [HttpGet("stories/{slug}")]
    public IActionResult GetStory(string slug)
    {
        var story = _stories.Get(slug);
        return Ok(_stories.Summarize(story));
    }

    /// <summary>Passo di gioco: start, resume o scelta a seconda dei campi del body (slug sconosciuto → 404).</summary>
    [HttpPost("stories/{slug}/play")]
    public async Task<IActionResult> PlayStory(string slug, [FromBody] StoryPlayRequestDto body)
    {
        var validation = await _playValidator.ValidateAsync(body);
        if (!validation.IsValid)
        {
            foreach (var error in validation.Errors)
                ModelState.AddModelError(error.PropertyName, error.ErrorMessage);
            return ValidationProblem();
        }

        return Ok(_stories.Play(slug, body.SceneId, body.ChoiceId, body.Stats));
    }

    // ── Generatori ───────────────────────────────────────────────────

    /// <summary>Catalogo dei generatori disponibili.</summary>
    [HttpGet("generators")]
    public IActionResult GetGeneratorsCatalog()
    {
        var items = _generators.GetCatalog();
        return Ok(items.Select(ToInfoDto));
    }

    /// <summary>Info di un singolo generatore per slug (slug sconosciuto → 404).</summary>
    [HttpGet("generators/{slug}")]
    public IActionResult GetGenerator(string slug)
        => Ok(ToInfoDto(_generators.Get(slug)));

    /// <summary>
    /// Genera un nuovo testo per il generatore richiesto (slug sconosciuto → 404).
    /// La risposta include una firma HMAC: serve a condividere la generazione.
    /// </summary>
    [HttpPost("generators/{slug}/generate")]
    public IActionResult Generate(string slug)
    {
        // Tutti i query param diventano il "dizionario d'ingresso" del generatore: oggi lo usa la
        // variante (es. ?segno=ariete), domani qualunque dato senza toccare la firma dell'endpoint.
        var inputs = Request.Query.ToDictionary(q => q.Key, q => q.Value.ToString(), StringComparer.OrdinalIgnoreCase);
        var result = _generators.Generate(slug, inputs);
        return Ok(new GenerationResultDto(result.Text, result.Markdown, result.Score,
            _signer.Sign(slug, result.Markdown, result.Scelte), result.Scelte));
    }

    // ── Translator (finto spagnolo) ────────────────────────────────────

    /// <summary>Traduce un testo italiano nel "finto spagnolo" (parodia). Testo vuoto → risposta vuota.</summary>
    [HttpPost("translate")]
    public IActionResult Translate([FromBody] TranslateRequestDto? body)
        => Ok(new TranslateResultDto(_translator.Translate(body?.Text)));

    // ── Lombroso Scanner (parodia fisiognomica) ─────────────────────────
    // Non tra i generatori di proposito: LombrosoGenerator implementa IHiddenGenerator, quindi
    // GeneratorRegistration.AddGenerators() lo esclude dall'auto-scoperta — non compare mai in
    // "generators". LombrosoScanner lo compila e genera a mano (vedi lì per il perché).

    /// <summary>
    /// Verdetto Lombroso per l'hash del frame. La foto non arriva mai qui: il client la scatta,
    /// ne calcola l'hash dei pixel e scarta subito il canvas — solo il numero viaggia fin qui.
    /// </summary>
    [HttpGet("lombroso/verdict")]
    public IActionResult GetLombrosoVerdict([FromQuery] long hash, [FromQuery] string? nome = null)
    {
        var verdict = _lombroso.VerdictFor(hash, nome);
        return Ok(new LombrosoVerdictDto(verdict.Title, verdict.Desc));
    }

    // ── Landing EteroInAffitto (parodia) ──────────────────────────────

    /// <summary>
    /// Intera pagina "EteroInAffitto" in un colpo solo: titolo, descrizione e sezioni tipizzate, nella
    /// lingua della richiesta (<c>Accept-Language</c>), dal JSON localizzato in <c>data/</c>.
    /// </summary>
    [HttpGet("landing/etero-in-affitto")]
    public async Task<IActionResult> GetEteroInAffitto(CancellationToken ct)
        => Ok(await _landing.GetEteroInAffittoAsync(CurrentLanguage, ct));

    // ── Burocrazia (gioco) ────────────────────────────────────────────

    /// <summary>I nomi per una partita nuova: i permessi fra cui scegliere e il modulo di ogni ufficio.</summary>
    [HttpGet("burocrazia/modulistica")]
    public IActionResult GetModulistica() => Ok(_modulistica.PerUnaPartita());

    // ── Condivisi (raccolta pubblica) ──────────────────────────────────

    /// <summary>
    /// Condivide una generazione (la salva nella raccolta pubblica) e restituisce l'id con cui
    /// recuperarla. Accetta solo testi con firma HMAC valida (output genuini del generatore); l'id è
    /// content-addressed, quindi condividere due volte la stessa generazione non crea doppioni.
    /// </summary>
    [HttpPost("generators/{slug}/save")]
    public IActionResult SaveGeneration(string slug, [FromBody] ShareSaveRequest body)
    {
        _generators.Get(slug); // valida lo slug (404 se non esiste)
        if (body is null || string.IsNullOrWhiteSpace(body.Markdown) || !_signer.Verify(slug, body.Markdown, body.Sig, body.Scelte))
            throw new InvalidParametersException();

        // Il testo plain è ricostruito server-side dal Markdown firmato (non si fida del client).
        var text = GeneratorService.MarkdownToPlain(body.Markdown);
        var entry = _shares.Save(slug, text, body.Markdown, body.Score, body.Scelte);
        return Ok(new ShareSaveResult(entry.Id));
    }

    /// <summary>Recupera una generazione condivisa per id (id sconosciuto → 404).</summary>
    [HttpGet("g/{id}")]
    public IActionResult GetGeneration(string id)
        => Ok(_shares.Get(id) ?? throw new NotFoundException(id));

    /// <summary>
    /// Le generazioni condivise più recenti (lista pubblica), al massimo 200 per richiesta.
    /// Con <paramref name="slug"/> valorizzato restringe a un solo generatore (condivisi per generatore).
    /// </summary>
    [HttpGet("shares")]
    public IActionResult GetShares([FromQuery] int limit = 50, [FromQuery] string? slug = null)
        => Ok(_shares.GetRecent(Math.Clamp(limit, 1, 200), slug));

    private static GeneratorInfoDto ToInfoDto(IGenerator item)
        => new(item.Slug, item.Info?.Name ?? item.Slug, item.Info?.Description,
               item.Variants.Count > 0 ? item.Variants.Select(ToVariantDto).ToList() : null,
               item.TextFields.Count > 0
                   ? item.TextFields.Select(f => new GeneratorTextFieldDto(f.Key, f.Label, f.Placeholder, f.MaxLength, f.Esempi)).ToList()
                   : null);

    private static GeneratorVariantDto ToVariantDto(GeneratorVariant variant)
        => new(variant.Key, variant.Label,
               variant.Options.Select(o => new GeneratorVariantOptionDto(o.Key, o.Label)).ToList(),
               variant.Cursore, variant.Predefinita);
}
