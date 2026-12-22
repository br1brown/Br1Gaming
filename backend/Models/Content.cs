namespace Backend.Models;

// ── Snapshot (stateless — nessuna sessione lato server) ──────────────

/// <summary>Scelta proposta al giocatore in uno snapshot di scena.</summary>
/// <param name="Id">Identificatore univoco della scelta nella scena.</param>
/// <param name="Text">Testo mostrato al giocatore.</param>
public record ChoiceSnapshot(string Id, string Text);

/// <summary>
/// Fotografia completa di un passo di gioco: scena corrente, scelte visibili e stato.
/// È l'unica risposta del play — il client la persiste e la rimanda, il server non tiene sessioni.
/// </summary>
/// <param name="StorySlug">Slug della storia a cui appartiene lo snapshot.</param>
/// <param name="StoryTitle">Titolo della storia.</param>
/// <param name="SceneId">Identificatore della scena corrente.</param>
/// <param name="SceneText">Testo della scena, già calcolato per lo stato corrente.</param>
/// <param name="EndingTitle">Titolo del finale, valorizzato solo se <paramref name="IsEnding"/> è true.</param>
/// <param name="Image">Slug del blob con l'immagine della scena (<c>GET blob/{slug}</c>), o null.</param>
/// <param name="Choices">Scelte visibili per lo stato corrente.</param>
/// <param name="IsEnding">True se la scena è un finale (nessuna scelta).</param>
/// <param name="Consequences">Testo della conseguenza dell'ultima scelta, o null.</param>
/// <param name="ChosenChoiceText">Testo della scelta appena fatta, o null all'avvio/resume.</param>
/// <param name="Stats">Stato di gioco esportato, da rimandare al play successivo.</param>
public record StorySnapshot(
    string StorySlug,
    string StoryTitle,
    string SceneId,
    string SceneText,
    string? EndingTitle,
    string? Image,
    List<ChoiceSnapshot> Choices,
    bool IsEnding,
    string? Consequences,
    string? ChosenChoiceText,
    Dictionary<string, object> Stats);

// ── DTO esposti dall'API ──────────────────────────────────────────────

/// <summary>Voce di catalogo di una storia.</summary>
/// <param name="Slug">Slug univoco della storia.</param>
/// <param name="Title">Titolo della storia.</param>
/// <param name="Description">Descrizione breve, o null.</param>
/// <param name="Cover">Slug del blob con la copertina (<c>GET blob/{slug}</c>), o null.</param>
/// <param name="Endings">Finali della storia, nell'ordine in cui sono scritti.</param>
public sealed record StorySummaryDto(string Slug, string Title, string? Description, string? Cover, IReadOnlyList<StoryEndingDto> Endings);

/// <summary>Un finale di una storia: il client lo segna come visto quando ci arriva.</summary>
/// <param name="Id">ID della scena finale (lo stesso <c>sceneId</c> dello snapshot).</param>
/// <param name="Title">Titolo del finale.</param>
public sealed record StoryEndingDto(string Id, string Title);

/// <summary>
/// Body del play: tutti i campi opzionali — nessuno = start, solo SceneId = resume,
/// SceneId + ChoiceId = scelta del giocatore.
/// </summary>
/// <param name="SceneId">Scena corrente del client, o null per iniziare da capo.</param>
/// <param name="ChoiceId">Scelta fatta nella scena corrente, o null.</param>
/// <param name="Stats">Stato di gioco salvato dal client (dall'ultimo <see cref="StorySnapshot.Stats"/>).</param>
public sealed record StoryPlayRequestDto(string? SceneId, string? ChoiceId, Dictionary<string, object>? Stats);

/// <summary>Voce di catalogo di un generatore.</summary>
/// <param name="Slug">Slug univoco del generatore.</param>
/// <param name="Name">Nome visualizzato (fallback: lo slug).</param>
/// <param name="Description">Descrizione breve, o null.</param>
/// <param name="Variants">Le dimensioni di scelta prima di generare (es. il segno; tono e rapporto), o
/// null se il generatore non ne ha. Solo Key/Label delle opzioni: i binding interni restano lato server.</param>
/// <param name="TextFields">I campi di testo libero offerti prima di generare (vuoto per i più).</param>
public sealed record GeneratorInfoDto(string Slug, string Name, string? Description, IReadOnlyList<GeneratorVariantDto>? Variants = null,
    IReadOnlyList<GeneratorTextFieldDto>? TextFields = null);

/// <summary>Un campo di testo libero lato client: la chiave da passare all'API e ciò che serve alla UI
/// (il tag che fissa resta lato server).</summary>
/// <param name="Key">Chiave passata all'API alla generazione (es. <c>"evento"</c>).</param>
/// <param name="Label">Etichetta del campo.</param>
/// <param name="Placeholder">Esempio nel campo vuoto, o null.</param>
/// <param name="MaxLength">Lunghezza massima del testo.</param>
/// <param name="Examples">Valori pronti da offrire come bottoni, o null.</param>
public sealed record GeneratorTextFieldDto(string Key, string Label, string? Placeholder, int MaxLength, IReadOnlyList<string>? Examples);

/// <summary>Variante esposta al client: dimensione di scelta + opzioni selezionabili.</summary>
/// <param name="Key">Chiave della dimensione (es. <c>"segno"</c>).</param>
/// <param name="Label">Etichetta mostrata (es. <c>"Segno zodiacale"</c>).</param>
/// <param name="Options">Le opzioni selezionabili, in ordine.</param>
/// <param name="Slider">Le opzioni sono una scala ordinata: la UI le mostra come un cursore.</param>
/// <param name="Default">Chiave dell'opzione da cui parte la UI, o null per la prima.</param>
public sealed record GeneratorVariantDto(string Key, string Label, IReadOnlyList<GeneratorVariantOptionDto> Options,
    bool Slider = false, string? Default = null);

/// <summary>Un'opzione di variante lato client (nessun binding: solo ciò che serve alla UI/API).</summary>
/// <param name="Key">Chiave passata all'API alla generazione (es. <c>"ariete"</c>).</param>
/// <param name="Label">Etichetta mostrata all'utente (es. <c>"Ariete"</c>).</param>
public sealed record GeneratorVariantOptionDto(string Key, string Label);

/// <summary>
/// Prodotto finale di un ciclo di generazione. Il client renderizza il Markdown
/// col pipe `markdown` dell'engine (sanificato): nessuna resa HTML lato server.
/// </summary>
/// <param name="Text">Testo piano, senza formattazione (per speech e condivisione).</param>
/// <param name="Markdown">Testo in Markdown.</param>
/// <param name="Score">
/// Peso del testo (rarità/notabilità): somma, su ogni frase, del punteggio base della frase
/// più il prodotto dei valori degli elementi che ne hanno riempito i segnaposto. Il significato
/// dipende dal generatore (per incel/mbeb quanto è estremo; per i locali quanto è raro un nome).
/// </param>
/// <param name="Scelte">Le scelte con cui è nato il testo (variante → opzione, campo → testo scritto), o
/// <c>null</c> per un generatore senza scelte.</param>
public sealed record GenerationResult(string Text, string Markdown, double Score,
    IReadOnlyDictionary<string, string>? Scelte = null);
