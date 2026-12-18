
namespace Backend.Generators;

/// <summary>Informazioni di catalogo e identità di un generatore.</summary>
public record GeneratorInfo
{
    /// <summary>Nome visualizzato del generatore.</summary>
    public string? Name { get; init; }

    /// <summary>Descrizione breve per catalogo e SEO.</summary>
    public string? Description { get; init; }

    /// <summary>Posizione nel catalogo (crescente; assente = in coda).</summary>
    public int? Order { get; init; }
}

/// <summary>
/// Una "variante" del generatore: una dimensione di scelta offerta all'utente PRIMA di generare
/// (es. il segno zodiacale dell'oroscopo). A differenza degli altri generatori — un bottone e via —
/// un generatore con variante fa scegliere un'opzione, che il motore usa per FISSARE alcuni segnaposto
/// (<c>[$chiave]</c>) del testo. <c>null</c> = generatore senza scelta (il caso normale).
/// </summary>
/// <param name="Key">Chiave della dimensione (es. <c>"segno"</c>): identifica la variante lato API/UI.</param>
/// <param name="Label">Etichetta mostrata all'utente (es. <c>"Segno zodiacale"</c>).</param>
/// <param name="Options">Le opzioni selezionabili (es. i 12 segni), nell'ordine in cui si mostrano.</param>
/// <param name="Cursore">Le opzioni sono una SCALA ordinata (dal meno al più: un tono, un'intensità):
/// la UI le mostra come un cursore invece che come scelte sparse.</param>
/// <param name="Predefinita">Chiave dell'opzione da cui parte la UI, o <c>null</c> per la prima. Non
/// cambia l'API: una richiesta senza la dimensione pesca comunque un'opzione a caso.</param>
public sealed record GeneratorVariant(string Key, string Label, IReadOnlyList<GeneratorVariantOption> Options,
    bool Cursore = false, string? Predefinita = null);

/// <summary>
/// Seeds che valgono solo per una COMBINAZIONE di opzioni di varianti diverse (es. tono «super
/// informale» + rapporto «romantico» → i saluti «amo», «teso»). Si applica quando ogni voce di
/// <see cref="Quando"/> (chiave della variante → chiave dell'opzione) è quella scelta, e per le chiavi
/// che nomina SOSTITUISCE il pool messo insieme dalle opzioni; le combinazioni si applicano nell'ordine
/// in cui sono dichiarate, l'ultima vince. Validate al boot: varianti e opzioni devono esistere.
/// </summary>
/// <param name="Quando">Le opzioni che devono essere scelte insieme: chiave variante → chiave opzione.</param>
/// <param name="Seeds">Segnaposto → pool di valori, come in <see cref="GeneratorVariantOption.Seeds"/>.</param>
public sealed record GeneratorSeedCombo(IReadOnlyDictionary<string, string> Quando, IReadOnlyDictionary<string, IReadOnlyList<Frase>> Seeds);

/// <summary>
/// Un'opzione di una <see cref="GeneratorVariant"/>. <see cref="Seeds"/> sono i segnaposto che
/// l'opzione inietta nella generazione: chiave del segnaposto → POOL di candidati. A ogni generazione
/// il motore ne pesca UNO per chiave e lo appunta come variabile condivisa (così i relativi
/// <c>[$chiave]</c> restano coerenti in tutto il testo). Un pool di un solo elemento è un valore
/// FISSO (es. l'elemento del segno è sempre quello); un pool più ampio dà varietà pur restando "del
/// segno" (es. i tratti caratteriali, che cambiano a ogni oroscopo). Es. per l'Ariete:
/// <c>{"segno":["Ariete"], "elemento":["Fuoco"], "pregio":["coraggioso","diretto"], …}</c>.
/// Ogni valore è una <see cref="Frase"/>: testo semplice (<c>"Fuoco"</c>) o con segnaposto tipizzati
/// (<c>new($"il battesimo di {Parente.Giovane.M}")</c>), risolti alla generazione come ogni altra voce
/// e validati al boot. I <see cref="Seeds"/> NON sono esposti al client: la UI vede solo Key/Label. Con più varianti, i pool
/// che opzioni di varianti diverse danno alla STESSA chiave si sommano (vedi <see cref="GeneratorSeedCombo"/>
/// per sostituirli su una combinazione).
/// <para>
/// Un seed fissa UN valore per tutto il testo. Quando l'opzione deve invece cambiare il tono di una
/// lista che ricorre più volte (le chiose di uno sfogo, i cattivi di un complotto), si usano le
/// <see cref="Liste"/>: ogni occorrenza della lista di partenza pesca dalla lista d'arrivo, ognuna per
/// conto suo, con l'unicità di sempre. <see cref="Separatori"/> sostituisce i separatori fra le frasi
/// del generatore (la punteggiatura di uno sfogo che urla di più).
/// </para>
/// </summary>
/// <param name="Key">Chiave dell'opzione, passata all'API (es. <c>"ariete"</c>).</param>
/// <param name="Label">Etichetta mostrata all'utente (es. <c>"Ariete"</c>).</param>
/// <param name="Seeds">Segnaposto → pool di valori; se ne pesca uno per generazione.</param>
/// <param name="Liste">Lista di partenza → lista da cui pescare al suo posto, a ogni occorrenza. Validate
/// al boot: tutte e due devono esistere nel runtime. Con più varianti che sostituiscono la stessa lista,
/// vince l'ultima dichiarata.</param>
/// <param name="Separatori">I separatori fra le frasi al posto di quelli del generatore, o <c>null</c>.</param>
public sealed record GeneratorVariantOption(string Key, string Label, IReadOnlyDictionary<string, IReadOnlyList<Frase>> Seeds,
    IReadOnlyDictionary<Tag, Tag>? Liste = null, IReadOnlyList<string>? Separatori = null);

/// <summary>
/// Un campo di testo libero offerto prima di generare, accanto alla <see cref="GeneratorVariant"/>
/// (es. «Che cosa salti?» per le buche). Quello che l'utente scrive FISSA il segnaposto
/// <see cref="SeedKey"/> (un tag usato come <c>.Fissato</c>), al posto del valore pescato dalla lista o
/// dall'opzione della variante; campo vuoto = si pesca come sempre. Il testo arriva ripulito
/// (vedi <c>GeneratorService</c>): niente Markdown, niente link, al più <see cref="MaxLength"/> caratteri.
/// </summary>
/// <param name="Key">Chiave del campo, passata all'API come query param (es. <c>"evento"</c>).</param>
/// <param name="Label">Etichetta mostrata all'utente.</param>
/// <param name="SeedKey">Chiave del tag che il testo fissa: verificata al boot, un refuso non parte.</param>
/// <param name="Placeholder">Esempio mostrato nel campo vuoto, che dice anche la forma attesa.</param>
/// <param name="MaxLength">Lunghezza massima del testo, tagliata anche lato server.</param>
/// <param name="Esempi">Valori pronti offerti come bottoni sotto il campo: un tocco li scrive nel campo.</param>
public sealed record GeneratorTextField(string Key, string Label, string SeedKey, string? Placeholder = null, int MaxLength = 40,
    IReadOnlyList<string>? Esempi = null);

/// <summary>Regole di composizione del testo.</summary>
public record GenerationSettings
{
    /// <summary>Numero minimo di frasi del testo generato.</summary>
    public int? MinPhrases { get; init; }

    /// <summary>Numero massimo di frasi del testo generato.</summary>
    public int? MaxPhrases { get; init; }

    /// <summary>Separatori estratti a caso tra una frase e l'altra.</summary>
    public List<string>? Separators { get; init; }

    /// <summary>
    /// Soglia minima di peso/rarità per orchestrare le generazioni: se il testo non raggiunge
    /// questo punteggio viene rigenerato, fino a un tetto di tentativi (poi si tiene il migliore).
    /// Assente o 0 = nessuna soglia. In una composizione vince la soglia più alta tra i generatori.
    /// </summary>
    public double? MinScore { get; init; }

    /// <summary>
    /// Override (0..1) del tasso STANDARD di "conio" Markov (<see cref="Grammar.MarkovChain.DefaultChaos"/>):
    /// probabilità che un segnaposto venga inventato da una catena di Markov invece di pescato — parole
    /// nuove ma plausibili, stesso sapore ortografico. Assente = usa il default standard (spento); 0 = disattiva.
    /// Vale comunque solo per le liste dichiarate coniabili (<c>le chiavi coniabili, private del motore</c>: nomi e cognomi).
    /// In una composizione, tra i generatori che lo impostano vince la probabilità più alta.
    /// </summary>
    public double? MarkovChaos { get; init; }

    /// <summary>Ordine (in caratteri) del modello di Markov per il conio. Default 2 (più alto = più vicino agli originali).</summary>
    public int? MarkovOrder { get; init; }
}

/// <summary>Quota di frasi "identitarie" da garantire quando il generatore è ospite di un altro.</summary>
public record RequiredInjectData
{
    /// <summary>Numero minimo di frasi da iniettare.</summary>
    public int Min { get; init; }

    /// <summary>Numero massimo di frasi da iniettare.</summary>
    public int Max { get; init; }

    /// <summary>Frasi candidate all'iniezione (con punteggio opzionale).</summary>
    public List<Frase> Phrases { get; init; } = [];

    /// <summary>Costruttore vuoto.</summary>
    public RequiredInjectData() { }

    /// <summary>Costruttore diretto per le quote calcolate a runtime.</summary>
    /// <param name="min">Numero minimo di frasi da iniettare.</param>
    /// <param name="max">Numero massimo di frasi da iniettare.</param>
    /// <param name="phrases">Frasi candidate all'iniezione.</param>
    public RequiredInjectData(int min, int max, List<Frase> phrases)
    {
        Min = min;
        Max = max;
        Phrases = phrases;
    }
}

/// <summary>
/// Contratto di un generatore di testo. Ogni generatore è un'istanza di classe, non un file JSON:
/// espone identità, regole di composizione e i propri contenuti (frasi del core e dizionari di parole).
/// </summary>
/// <remarks>
/// Le composizioni tra generatori (es. l'Incel che "estende" il Maschio Basico) si esprimono come
/// <b>dato esplicito</b>: <see cref="ComposeWith"/> elenca gli slug dei master da fondere prima di
/// questo generatore (vedi <c>GeneratorService</c>). Ogni classe espone solo i <i>propri</i> contenuti:
/// la fusione è responsabilità del servizio. La direzione è a senso unico — l'ospite accede ai
/// comportamenti del master, non viceversa — e un generatore può dichiarare più master.
/// </remarks>
public interface IGenerator
{
    /// <summary>Slug univoco del generatore (usato nell'URL e nel registro).</summary>
    string Slug { get; }

    /// <summary>Informazioni di catalogo e identità.</summary>
    GeneratorInfo? Info { get; }

    /// <summary>La dimensione di scelta offerta prima di generare (es. il segno zodiacale), o
    /// <c>null</c> se il generatore non ne ha (il caso normale). Le sue opzioni fissano segnaposto
    /// <c>[$chiave]</c> del testo tramite i loro binding.</summary>
    GeneratorVariant? Variant { get; }

    /// <summary>Tutte le dimensioni di scelta offerte prima di generare, nell'ordine in cui si mostrano
    /// (es. tono e rapporto delle buche). Di serie è la sola <see cref="Variant"/>, se c'è: un generatore
    /// con più dimensioni ridefinisce questa e lascia <see cref="Variant"/> a <c>null</c>.</summary>
    IReadOnlyList<GeneratorVariant> Variants { get; }

    /// <summary>I seeds che valgono solo per una combinazione di opzioni (vuoto = nessuna, il caso normale).</summary>
    IReadOnlyList<GeneratorSeedCombo> Combinazioni { get; }

    /// <summary>I campi di testo libero offerti prima di generare (vuoto = nessuno, il caso normale).
    /// Ognuno fissa un segnaposto del testo con quello che scrive l'utente.</summary>
    IReadOnlyList<GeneratorTextField> TextFields { get; }

    /// <summary>
    /// Slug dei generatori "master" che fanno da base e vengono fusi PRIMA di questo (master-first),
    /// o vuoto se il generatore è autonomo. Esprime la composizione come dato esplicito: es. l'Incel
    /// dichiara <c>["mbeb"]</c> perché estende il Maschio Basico (accesso a senso unico: l'ospite
    /// attinge ai contenuti del master, non viceversa).
    /// </summary>
    IReadOnlyList<string> ComposeWith { get; }

    /// <summary>Regole di composizione del testo, o <c>null</c> per usare i default.</summary>
    GenerationSettings? PhraseSettings { get; }

    /// <summary>Quota di frasi identitarie quando questo generatore è iniettato in un altro, o <c>null</c>.</summary>
    RequiredInjectData? CoreRequired { get; }

    /// <summary>Frase di apertura del testo (tipizzata o template legacy), o <c>null</c>.</summary>
    Frase? Apertura { get; }

    /// <summary>Frase di chiusura del testo (tipizzata o template legacy), o <c>null</c>.</summary>
    Frase? Chiusura { get; }

    /// <summary>Frasi centrali del generatore (tipizzate o template legacy, con punteggio opzionale).</summary>
    List<Frase> Core { get; }

    /// <summary>
    /// I tag CON VOCI del generatore: le sue liste locali ed eventuali estensioni di liste altrui
    /// (<c>new(AltroTag) { ... }</c>), fusi per chiave con i condivisi e con la catena dei master.
    /// L'implementazione di default (<see cref="GeneratorBase"/>) li scopre dai campi statici della
    /// classe: dichiarare il campo è dichiarare la lista.
    /// </summary>
    IReadOnlyList<Tag> Liste { get; }

    /// <summary>
    /// I tag UNIONE del generatore (creati con <see cref="Tag.Unione"/>): non hanno voci proprie, le loro
    /// voci sono l'unione — composta al boot, DOPO il merge della catena — dei sotto-tag indicati. Così le
    /// estensioni ai sotto-tag (anche di altri generatori via <see cref="ComposeWith"/>) rifluiscono
    /// nell'unione. Scoperti come le <see cref="Liste"/> dai campi statici della classe.
    /// </summary>
    IReadOnlyList<Tag> Composte { get; }

    /// <summary>Etichette che possono comparire una sola volta nel testo generato, o <c>null</c>.
    /// Validate al boot: ognuna deve comparire in almeno una frase della catena.</summary>
    List<Etichetta>? UniqueLabels { get; }

    /// <summary>Voci da TOGLIERE nel runtime di questo generatore, o <c>null</c>: ogni frase del Core e
    /// ogni voce di lista (sue o ereditate dai master) il cui template contiene una di queste etichette
    /// sparisce. Serve a un ospite per scartare ciò che del master lo contraddice (un'età, una moglie).
    /// Il confronto ignora le maiuscole. Validate al boot: ognuna deve togliere almeno una voce, nessuna
    /// può essere vuota, e nessuna lista può restare senza voci.</summary>
    List<Etichetta>? VociEscluse { get; }

    /// <summary>Nomi di gruppi di esclusione reciproca da attivare, o <c>null</c>. Un nome si risolve (in
    /// quest'ordine) in: un <see cref="PolicyGroups"/> LOCALE, un PolicyGroup CONDIVISO, o — se è la chiave
    /// di una flatlist — un gruppo-singoletto su quel solo tag.</summary>
    List<string>? ExclusiveGroups { get; }

    /// <summary>Gruppi di esclusione reciproca LOCALI: nome → chiavi dei tag che, comparendo in frasi
    /// diverse dello stesso testo, si escludono a vicenda (al massimo una frase per gruppo). Come i
    /// PolicyGroups condivisi ma definiti dal generatore; si ATTIVANO elencandone il nome in
    /// <see cref="ExclusiveGroups"/>. Servono a evitare che due frasi ripetano lo stesso TEMA quando
    /// più tag sono concettualmente equivalenti. <c>null</c> se il generatore non ne ha.</summary>
    IReadOnlyDictionary<string, IReadOnlyList<string>>? PolicyGroups { get; }
}
