using System.Text;
using Backend.Generators;
using Backend.Generators.Grammar;
using Backend.Models;
using System.Text.RegularExpressions;

namespace Backend.Services;

/// <summary>
/// Servizio principale per la generazione dinamica di testo: catalogo, info e generazione.
/// </summary>
/// <remarks>
/// I generatori sono istanze di classi (<see cref="IGenerator"/> in <c>Backend.Generators.Catalog</c>),
/// iniettate dal container DI. Al boot ognuno viene <b>compilato</b> in un <see cref="Runtime"/>
/// (<see cref="RuntimeBuilder"/>): le frasi-template diventano un AST tipato e i riferimenti tra liste
/// sono validati come grafo aciclico — quindi un tag sconosciuto o un ciclo fanno fallire l'avvio,
/// non l'output. La generazione (<see cref="Composer"/>) valuta l'AST tipato, senza regex a runtime.
/// Le composizioni (es. l'Incel che estende il Maschio Basico) sono dato esplicito via
/// <see cref="IGenerator.ComposeWith"/>. La superficie pubblica resta indicizzata per slug
/// (<see cref="Get"/>, <see cref="Generate(string, IReadOnlyDictionary{string, string})"/>) e l'armonizzazione del testo resta qui.
/// </remarks>
public class GeneratorService
{
    private readonly IReadOnlyList<IGenerator> _catalog;
    private readonly Dictionary<string, IGenerator> _bySlug;
    private readonly Dictionary<string, Runtime> _runtimes;

    /// <summary>
    /// Riceve i generatori dal container DI (auto-registrati dall'assembly in <c>Program.cs</c>) e ne
    /// costruisce gli indici (catalogo ordinato, lookup per slug). Inoltre <b>compila e valida</b> ogni
    /// generatore in un <see cref="Runtime"/>: un tag sconosciuto o un ciclo tra liste sollevano
    /// <see cref="GeneratorConfigException"/> qui, al boot — fail-fast invece che testo rotto a runtime.
    /// </summary>
    /// <param name="generators">Tutte le istanze di <see cref="IGenerator"/> registrate in DI.</param>
    public GeneratorService(IEnumerable<IGenerator> generators)
    {
        var all = generators.ToList();
        _bySlug = all.ToDictionary(generator => generator.Slug, StringComparer.OrdinalIgnoreCase);
        _catalog = all.OrderBy(generator => generator.Info?.Order ?? 999).ToList();
        // Il risolutore degli innesti legge _runtimes in differita: quando un innesto viene davvero
        // eseguito (a una generazione), il dizionario è completo da un pezzo.
        _runtimes = all.ToDictionary(generator => generator.Slug,
                                     generator => RuntimeBuilder.Build(generator, Get, slug => _runtimes![slug]),
                                     StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Ottiene il catalogo di tutti i generatori disponibili, già ordinato per <c>Info.Order</c>.
    /// </summary>
    /// <returns>Lista dei generatori configurati.</returns>
    public IReadOnlyList<IGenerator> GetCatalog() => _catalog;

    /// <summary>Recupera un generatore per slug.</summary>
    /// <param name="slug">Slug del generatore richiesto (es. <c>incel</c>, <c>mbeb</c>).</param>
    /// <returns>Il generatore corrispondente.</returns>
    /// <exception cref="NotFoundException">Se nessun generatore ha quello slug.</exception>
    public IGenerator Get(string slug) =>
        _bySlug.TryGetValue(slug, out var generator) ? generator : throw new NotFoundException(slug);

    /// <summary>
    /// Genera un nuovo testo per il generatore con lo slug indicato, valutando il suo
    /// <see cref="Runtime"/> compilato e applicando l'armonizzazione finale del testo.
    /// </summary>
    /// <param name="slug">Slug del generatore richiesto.</param>
    /// <param name="inputs">
    /// Il "dizionario d'ingresso" del generatore: dati passati dal chiamante (oggi i query param
    /// dell'endpoint) che influenzano la generazione. È volutamente generico — chiave→valore — così
    /// domani si può passare qualunque dato senza cambiare la firma. Oggi lo consuma la
    /// <see cref="IGenerator.Variants"/>: ognuna legge la propria dimensione (es. <c>inputs["segno"]</c>) per
    /// scegliere l'opzione. <c>null</c> o vuoto → i generatori con variante ne scelgono una a caso
    /// (output sempre coerente); i generatori senza variante lo ignorano.
    /// </param>
    /// <returns>Il risultato della generazione in triplice formato (Text, Markdown, Score).</returns>
    /// <exception cref="NotFoundException">Se nessun generatore ha quello slug.</exception>
    public GenerationResult Generate(string slug, IReadOnlyDictionary<string, string>? inputs = null)
    {
        var generator = Get(slug);
        var runtime = _runtimes[generator.Slug];
        var (seed, scritti, scelte) = ResolveVariantSeed(generator, inputs);
        var (rawText, score) = Composer.Generate(runtime, Random.Shared, seed,
            scelte.Opzioni.Count > 0 ? scelte.Opzioni : null, scritti,
            scelte.Seed.Count > 0 ? scelte.Seed : null, scelte.Liste, scelte.Separatori);
        var markdown = ArmonizzaTesto(rawText);

        // Le scelte con cui è nato il testo: le opzioni delle varianti (anche quelle pescate a caso) e i
        // campi scritti, già ripuliti. Servono a rifarlo uguale e a mostrarle accanto a un piaciuto.
        var usate = new Dictionary<string, string>(scelte.Scelte, StringComparer.OrdinalIgnoreCase);
        foreach (var campo in generator.TextFields)
            if (inputs is not null && inputs.TryGetValue(campo.Key, out var scritto)
                && PulisciTestoLibero(scritto, campo.MaxLength) is { Length: > 0 } pulito)
                usate[campo.Key] = pulito;

        return new GenerationResult(MarkdownToPlain(markdown), markdown, score, usate.Count > 0 ? usate : null);
    }

    /// <summary>
    /// Dal dizionario d'ingresso ricava i binding (segnaposto → valore) da pre-appuntare alla
    /// generazione: i seed CONDIVISI calcolati al momento (<see cref="SharedContent.Dinamici.Seed"/>, es.
    /// la data di oggi, disponibili a ogni generatore) più i seed delle <see cref="IGenerator.Variants"/>
    /// (le opzioni scelte, con le combinazioni) e dei campi di testo scritti a mano (che vincono sulla variante, e tornano
    /// anche come chiavi preferite), e le CHIAVI delle opzioni risolte (per <see cref="Frase.SoloOpzioni"/>: alcuni
    /// generatori usano la variante non solo per fissare segnaposto, ma anche per restringere quali
    /// frasi del Core sono in gioco). L'opzione si sceglie leggendo dal dizionario la dimensione della
    /// variante (es. <c>inputs["segno"]</c>); opzione assente o sconosciuta → una a caso, così l'oroscopo
    /// di un segno è sempre coerente, mai un mix di attributi di segni diversi. Nessun seed → <c>null</c>
    /// (comportamento normale).
    /// </summary>
    private static (IReadOnlyDictionary<string, string>? Seed, IReadOnlySet<string>? Scritti, VariantiRisolte Scelte)
        ResolveVariantSeed(IGenerator generator, IReadOnlyDictionary<string, string>? inputs)
    {
        var seed = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        // Seed DINAMICI condivisi (calcolati alla generazione, es. la data di oggi): pre-appuntati per
        // OGNI generatore, così i relativi [$chiave] escono col valore del momento ovunque siano usati.
        foreach (var (key, produttore) in SharedContent.Dinamici.Seed)
            seed[key] = produttore();

        // Seed delle VARIANTI: per ogni dimensione l'opzione chiesta (o una a caso), e per ogni chiave UN
        // valore dal suo pool — gli attributi fissi del segno hanno pool di un elemento, sempre quello; i
        // tratti hanno pool più ampi, così variano a ogni oroscopo pur restando "del segno".
        // Restano frasi: le risolve il Composer, così un segnaposto dentro un seed pesca come gli altri.
        var scelte = VariantResolver.Risolvi(generator.Variants, generator.Combinazioni, inputs, Random.Shared);

        // Campi di TESTO LIBERO: scritti dall'utente, fissano il loro segnaposto e vincono sulla
        // variante (l'evento scritto a mano batte quello pescato dall'opzione). Vuoti = si pesca.
        HashSet<string>? scritti = null;
        foreach (var campo in generator.TextFields)
            if (inputs is not null && inputs.TryGetValue(campo.Key, out var scritto)
                && PulisciTestoLibero(scritto, campo.MaxLength) is { Length: > 0 } pulito)
            {
                seed[campo.SeedKey] = pulito;
                (scritti ??= new(StringComparer.OrdinalIgnoreCase)).Add(campo.SeedKey);
            }

        return (seed.Count > 0 ? seed : null, scritti, scelte);
    }

    /// <summary>
    /// Il testo di un campo libero, come entra in una frase: solo lettere, cifre, spazi, apostrofi,
    /// virgole e trattini, spazi compattati, tagliato a <paramref name="max"/> caratteri. Fuori il
    /// resto: niente Markdown né link (il risultato si rende come Markdown: anche il punto resta fuori,
    /// o "www.sito.it" diventerebbe un link), niente a capo né caratteri di controllo.
    /// </summary>
    internal static string PulisciTestoLibero(string? testo, int max)
    {
        if (string.IsNullOrWhiteSpace(testo)) return "";
        var sb = new StringBuilder(Math.Min(testo.Length, max * 2));
        foreach (var c in testo)
            sb.Append(char.IsLetterOrDigit(c) || c is '\'' or '’' or ',' or '-' ? c : ' ');
        var pulito = Regex.Replace(sb.ToString(), @"\s+", " ").Trim();
        if (pulito.Length > max) pulito = pulito[..max].TrimEnd();
        return TogliPreposizioneIniziale(pulito.Trim(' ', ',', '.', '-'));
    }

    /// <summary>La preposizione la mette la frase ("per {evento}", "a {evento}"): se chi scrive ne mette
    /// una sua all'inizio ("alla cena di sabato", "per la cena"), resta solo l'articolo, e la
    /// normalizzazione la contrae con quella della frase. Le liste sono quelle del normalizzatore; una
    /// parola nuda resta com'è (l'articolo non si indovina).</summary>
    private static string TogliPreposizioneIniziale(string testo)
    {
        testo = RxPerIniziale.Replace(testo, "");
        testo = RxPrepArticolataIniziale.Replace(testo, m => m.Groups[1].Success ? ArticoloDi(m.Groups[1].Value) + " " : "l'");
        return RxPrepSempliceIniziale.Replace(testo, "");
    }

    /// <summary>
    /// Pulisce il Markdown per ricavarne testo normale (per speech e condivisione immagine).
    /// La resa HTML non si fa qui: il frontend renderizza il Markdown col pipe <c>markdown</c>
    /// dell'engine, che sanifica l'output. È pubblico perché i condivisi, che persistono solo il
    /// Markdown firmato, ricostruiscono server-side il testo plain alla condivisione (senza fidarsi del client).
    /// </summary>
    /// <param name="md">Testo in Markdown.</param>
    /// <returns>Il testo senza formattazione, già rifilato.</returns>
    public static string MarkdownToPlain(string md)
    {
        var res = md;
        res = Regex.Replace(res, @"\[([^\]]+)\]\([^\)]+\)", "$1"); // Rimuove link tenendo il testo
        res = Regex.Replace(res, @"#+\s+", "");                    // Rimuove i cancelletti dei titoli
        res = Regex.Replace(res, @"(\*\*|__|\*|_|`)", "");         // Rimuove formattazione e backtick
        return res.Trim();
    }

    // ══════════════════════════════════════════════════════════════════
    // ARMONIZZAZIONE DEL TESTO (passata finale, indipendente dalla grammatica)
    // ══════════════════════════════════════════════════════════════════

    /// <summary>
    /// Forza la maiuscola a inizio testo e dopo la punteggiatura FORTE (. ! ?), a inizio riga inclusa —
    /// così un testo tutto minuscolo esce con gli inizi-frase corretti e "sembra autentico". NON tocca il
    /// ";" (in italiano non apre una frase nuova) e NON abbassa mai una maiuscola già presente: aggiunge
    /// solo le maiuscole d'inizio frase mancanti, lasciando intatte quelle interne. Fonte unica: la usano
    /// sia l'armonizzazione dei generatori sia il <see cref="FintoSpagnoloTranslator"/>.
    /// </summary>
    public static string CapitalizzaFrasi(string text)
    {
        if (string.IsNullOrEmpty(text)) return text;

        // Prima lettera assoluta in maiuscolo (anche se preceduta da non-lettere: virgolette, ¿, ecc.).
        text = Regex.Replace(text, @"^([^\p{L}]*)(\p{Ll})",
            m => m.Groups[1].Value + m.Groups[2].Value.ToUpper());

        // Maiuscola dopo la punteggiatura FORTE (. ! ?) e a inizio riga, anche dietro una virgoletta
        // d'apertura (un messaggio citato che parte senza saluto). NON dopo ";": in italiano il
        // punto e virgola non apre una frase nuova, quindi ciò che segue resta minuscolo (le frasi-
        // template sono unite anche con "; ", e diversi template hanno ";" interni → "…; peccato" resta minuscolo).
        return Regex.Replace(text, @"(^|[.!?]\s+|^[ \t]*[""«“]?)(\p{Ll})",
            m => m.Groups[1].Value + m.Groups[2].Value.ToUpper(),
            RegexOptions.Multiline);
    }

    /// <summary>Stessa armonizzazione finale usata da <see cref="Generate"/> (punteggiatura, spazi,
    /// maiuscole, elisioni) — <c>internal</c> perché <c>LombrosoScanner</c> orchestra la propria
    /// generazione a mano (variante scelta dall'hash, non da <see cref="GeneratorService"/>) ma vuole
    /// lo stesso rifinimento del testo, non una copia duplicata della logica.</summary>
    /// <summary>Le parentesi annidate le scrive la composizione (una voce con "(o X)" dentro un commento
    /// fra parentesi), mai una persona: le interne diventano un inciso fra virgole, ", o X,", e la
    /// punteggiatura doppia che ne esce la sistema l'armonizzazione subito dopo. L'emoticon ":-)" non conta.</summary>
    private static string AppiattisciParentesi(string text)
    {
        if (text.IndexOf('(') < 0) return text;
        var sb = new StringBuilder(text.Length);
        var aperte = new Stack<bool>(); // true = parentesi interna, da appiattire
        for (int i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c == '(')
            {
                var interna = aperte.Count > 0;
                aperte.Push(interna);
                if (!interna) { sb.Append(c); continue; }
                while (sb.Length > 0 && sb[^1] == ' ') sb.Length--;
                sb.Append(", ");
            }
            else if (c == ')' && aperte.Count > 0 && !(i >= 2 && text[i - 1] == '-' && text[i - 2] == ':'))
            {
                if (aperte.Pop()) sb.Append(',');
                else sb.Append(c);
            }
            else sb.Append(c);
        }
        // ",)" e ",." residui: la virgola di chiusura dell'inciso non serve davanti a un'altra chiusura.
        return Regex.Replace(sb.ToString(), @",(?=\s*[).;:!?])", string.Empty);
    }

    internal static string ArmonizzaTesto(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return text;

        // Parentesi dentro parentesi ("(… su Twitter (o X))"): quelle interne diventano un inciso fra virgole.
        text = AppiattisciParentesi(text);

        // Armonizza la punteggiatura multipla tenendo i segni semanticamente più forti
        text = Regex.Replace(text, @"([.,:;!?](?:\s*[.,:;!?])+)", m =>
        {
            var cluster = new string(m.Value.Where(c => !char.IsWhiteSpace(c)).ToArray());
            if (cluster.Contains('!') || cluster.Contains('?'))
                return new string(cluster.Where(c => c == '!' || c == '?').ToArray());
            if (cluster.Contains('.'))
            {
                var dotsCount = cluster.Count(c => c == '.');
                return dotsCount > 1 ? "..." : ".";
            }
            if (cluster.Contains(';')) return ";";
            if (cluster.Contains(':')) return ":";
            return ",";
        });

        // Riduce spazi multipli (ma non i newline)
        text = Regex.Replace(text, @"[ \t]+", " ");

        // Rimuove spazi all'inizio e alla fine di ogni riga
        text = Regex.Replace(text, @"^[ \t]+|[ \t]+$", string.Empty, RegexOptions.Multiline);

        // Collassa 3 o più newline in massimo due (mantiene il concetto di paragrafo)
        text = Regex.Replace(text, @"(\r?\n){3,}", "\n\n");

        // Maiuscola a inizio testo/riga e dopo la punteggiatura forte (fonte unica, condivisa col traduttore).
        text = CapitalizzaFrasi(text);

        // Contrazioni/elisioni articolo-preposizione (vedi ContraiPreposizioni): ultimo passo,
        // dopo le maiuscole, così intercetta anche la preposizione a inizio frase.
        text = ContraiPreposizioni(text);

        return text.Trim();
    }

    // ── Normalizzazione articoli/preposizioni ─────────────────────────────
    // I segnaposto possono espandersi in elementi che iniziano con un articolo
    // (es. [hating] = "le auto elettriche") finendo subito dopo una preposizione nel template
    // ("ridire su [hating]" → "su le auto"). Qui si sistemano le contrazioni/elisioni mancanti
    // ("su le" → "sulle", "di i" → "dei", "il"+vocale → "l'", "i"+vocale → "gli"). L'articolo è
    // confrontato SOLO in minuscolo: i nomi propri che hanno l'articolo nel nome (L'Aquila, La
    // Spezia) sono maiuscoli e restano intatti. L'elisione "lo/la"+vocale → "l'" è sempre corretta
    // in italiano (vale sia per l'articolo sia per il pronome), quindi viene applicata.
    private static readonly Dictionary<string, string> PrepArtMap = new(StringComparer.Ordinal)
    {
        ["di il"] = "del", ["di lo"] = "dello", ["di la"] = "della", ["di i"] = "dei", ["di gli"] = "degli", ["di le"] = "delle",
        ["a il"] = "al", ["a lo"] = "allo", ["a la"] = "alla", ["a i"] = "ai", ["a gli"] = "agli", ["a le"] = "alle",
        ["da il"] = "dal", ["da lo"] = "dallo", ["da la"] = "dalla", ["da i"] = "dai", ["da gli"] = "dagli", ["da le"] = "dalle",
        ["in il"] = "nel", ["in lo"] = "nello", ["in la"] = "nella", ["in i"] = "nei", ["in gli"] = "negli", ["in le"] = "nelle",
        ["su il"] = "sul", ["su lo"] = "sullo", ["su la"] = "sulla", ["su i"] = "sui", ["su gli"] = "sugli", ["su le"] = "sulle",
    };
    // ── Liste chiuse: articoli e preposizioni ─────────────────────────────
    // Una sola fonte per riconoscere un articolo o una preposizione, usata dalle regole dei doppioni
    // qui sotto e dalla pulizia del campo libero. Fuori da ArticolataSenzaDi le forme con "di" (del,
    // della, dei…): sono anche partitivi, e "a delle braciole", "con dei rumori" sono italiano giusto.
    private const string Articoli = "il|lo|la|i|gli|le";
    private const string PreposizioniSemplici = "a|di|da|in|su|per|con|tra|fra";
    private static readonly Dictionary<string, string> ArticoloDiArticolata = new(StringComparer.OrdinalIgnoreCase)
    {
        ["al"] = "il", ["allo"] = "lo", ["alla"] = "la", ["ai"] = "i", ["agli"] = "gli", ["alle"] = "le", ["all'"] = "l'",
        ["dal"] = "il", ["dallo"] = "lo", ["dalla"] = "la", ["dai"] = "i", ["dagli"] = "gli", ["dalle"] = "le", ["dall'"] = "l'",
        ["nel"] = "il", ["nello"] = "lo", ["nella"] = "la", ["nei"] = "i", ["negli"] = "gli", ["nelle"] = "le", ["nell'"] = "l'",
        ["sul"] = "il", ["sullo"] = "lo", ["sulla"] = "la", ["sui"] = "i", ["sugli"] = "gli", ["sulle"] = "le", ["sull'"] = "l'",
        ["del"] = "il", ["dello"] = "lo", ["della"] = "la", ["dei"] = "i", ["degli"] = "gli", ["delle"] = "le", ["dell'"] = "l'",
    };
    private const string ArticolataSenzaDi = "al|allo|alla|ai|agli|alle|dal|dallo|dalla|dai|dagli|dalle|nel|nello|nella|nei|negli|nelle|sul|sullo|sulla|sui|sugli|sulle";
    private const string ArticolataElisa = "all|dall|nell|sull|dell";
    // La preposizione articolata come una parola sola: "alla " o "all'" attaccato alla parola dopo.
    private const string Articolata = "(?:(" + ArticolataSenzaDi + ")[ \\t]+|(all|dall|nell|sull)['’](?=\\p{L}))";

    private static string ArticoloDi(string articolata)
    {
        var chiave = articolata.ToLowerInvariant().Replace('’', '\'');
        return ArticoloDiArticolata.TryGetValue(chiave, out var art) ? art
            : ArticoloDiArticolata[chiave + "'"];
    }

    // Doppioni che nascono quando un segnaposto porta già quello che la frase ha scritto prima di lui
    // ("per {evento}" con "alla cena", "il {nome}" con "la cena"): nessun testo giusto li contiene.
    // Due preposizioni uguali di fila ("per per sabato") → una.
    private static readonly Regex RxPrepRipetuta = new(@"(?<![\p{L}'’])(" + PreposizioniSemplici + @")[ \t]+(?i:\1)(?![\p{L}'’])", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    // Preposizione + preposizione articolata ("per alla cena", "a all'aperitivo"): vince quella della
    // frase, la seconda lascia il suo articolo ("per la cena", "a l'aperitivo" → contratto dopo).
    private static readonly Regex RxPrepPiuArticolata = new(@"(?<![\p{L}'’])((?i:" + PreposizioniSemplici + @")[ \t]+)" + Articolata, RegexOptions.Compiled);
    // Articolo + preposizione articolata ("la alla cena"): resta l'articolo di quella più vicina al nome.
    private static readonly Regex RxArticoloPiuArticolata = new(@"(?<![\p{L}'’])((?i:" + Articoli + @"))[ \t]+" + Articolata, RegexOptions.Compiled);
    // Due articoli di fila ("la la cena", "il la cena"): resta il secondo, quello accordato col nome.
    // Il secondo elemento (qui e sopra) solo in minuscolo: "La Spezia", "Al Bano" sono nomi, non articoli.
    private static readonly Regex RxArticoloDoppio = new(@"(?<![\p{L}'’])(?i:" + Articoli + @")[ \t]+(?=(?:" + Articoli + @")[ \t]|l['’]\p{L})", RegexOptions.Compiled);

    // Per il campo libero: cosa può aprire il testo prima dell'evento vero e proprio. Seguita da una
    // maiuscola non è una preposizione ma un nome ("Al Bano", "Della Valle"), e resta.
    private static readonly Regex RxPerIniziale = new(@"^per[ \t]+", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex RxPrepArticolataIniziale = new(@"^(?:(" + ArticolataSenzaDi + "|del|dello|della|dei|degli|delle" + @")[ \t]+(?=(?-i:\p{Ll}))|(" + ArticolataElisa + @")['’](?=(?-i:\p{Ll})))", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly Regex RxPrepSempliceIniziale = new(@"^(?:a|di|da|in|su)[ \t]+(?=(?:" + Articoli + @")[ \t]|l['’]\p{L})", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static string RisolviDoppioni(string text)
    {
        text = RxPrepRipetuta.Replace(text, m => m.Groups[1].Value);
        text = RxPrepPiuArticolata.Replace(text, m =>
            m.Groups[1].Value + (m.Groups[2].Success ? ArticoloDi(m.Groups[2].Value) + " " : "l'"));
        text = RxArticoloPiuArticolata.Replace(text, m =>
        {
            var art = m.Groups[2].Success ? ArticoloDi(m.Groups[2].Value) + " " : "l'";
            return Cap(art, char.IsUpper(m.Groups[1].Value[0]));
        });
        // Il secondo articolo prende la maiuscola del primo, se apriva la frase.
        text = RxArticoloDoppio.Replace(text, m => char.IsUpper(m.Value[0]) ? "\u0001" : "");
        return Regex.Replace(text, "\u0001(\\p{L})", m => m.Groups[1].Value.ToUpperInvariant());
    }

    private static readonly Dictionary<string, string> PrepLMap = new(StringComparer.Ordinal)
    {
        ["di"] = "dell'", ["a"] = "all'", ["da"] = "dall'", ["in"] = "nell'", ["su"] = "sull'",
    };
    // Innesco dell'elisione: vocali + "h" muta (così "lo hanno" → "l'hanno", "i hotel" → "gli hotel").
    private const string Vocali = "aeiouàèéìòùAEIOUÀÈÉÌÒÙhH";
    private static readonly Regex RxIlVocale = new(@"(?<![\p{L}'’])(Il|il)[ \t]+(?=[" + Vocali + "])", RegexOptions.Compiled);
    // "lo"/"la" + vocale → "l'": in italiano si elide sempre, sia come articolo ("la ex-moglie" →
    // "l'ex-moglie") sia come pronome ("non lo invitano" → "non l'invitano"), quindi è sempre corretto.
    private static readonly Regex RxLoLaVocale = new(@"(?<![\p{L}'’])(Lo|lo|La|la)[ \t]+(?=[" + Vocali + "])", RegexOptions.Compiled);
    private static readonly Regex RxIVocale = new(@"(?<![\p{L}'’])(I|i)[ \t]+(?=[" + Vocali + "])", RegexOptions.Compiled);
    private static readonly Regex RxPrepL = new(@"(?<![\p{L}'’])(Di|di|A|a|Da|da|In|in|Su|su)[ \t]+l['’](?=\p{L})", RegexOptions.Compiled);
    private static readonly Regex RxPrepArt = new(@"(?<![\p{L}'’])(Di|di|A|a|Da|da|In|in|Su|su)[ \t]+(il|lo|la|gli|le|i)(?![\p{L}'’])", RegexOptions.Compiled);
    // Articolo davanti a z, x, y, gn, pn, ps e s+consonante: "un" → "uno", "il" → "lo", "i" → "gli"
    // (es. "un scemo" → "uno scemo", "il stronzo" → "lo stronzo", "i psicologi" → "gli psicologi").
    private const string ClusterCons = "z|x|y|gn|pn|ps|s[bcdfglmnpqrtv]";
    private static readonly Regex RxUnUno = new(@"(?<![\p{L}'’])(Un|un)([ \t]+)(?=(?i:" + ClusterCons + "))", RegexOptions.Compiled);
    private static readonly Regex RxIlLo = new(@"(?<![\p{L}'’])(Il|il)([ \t]+)(?=(?i:" + ClusterCons + "))", RegexOptions.Compiled);
    private static readonly Regex RxIGli = new(@"(?<![\p{L}'’])(I|i)([ \t]+)(?=(?i:" + ClusterCons + "))", RegexOptions.Compiled);
    // Preposizione articolata GIÀ contratta nei testi (es. "al [parolaccia]") seguita da parola che
    // inizia per vocale (o h muta): va elisa. "al/allo/alla incapace" → "all'incapace",
    // "della anima" → "dell'anima". Le forme plurali (ai/dei/...) restano invariate.
    private static readonly Dictionary<string, string> ContractedElideMap = new(StringComparer.Ordinal)
    {
        ["al"] = "all'", ["allo"] = "all'", ["alla"] = "all'",
        ["del"] = "dell'", ["dello"] = "dell'", ["della"] = "dell'",
        ["nel"] = "nell'", ["nello"] = "nell'", ["nella"] = "nell'",
        ["sul"] = "sull'", ["sullo"] = "sull'", ["sulla"] = "sull'",
        ["dal"] = "dall'", ["dallo"] = "dall'", ["dalla"] = "dall'",
    };
    private static readonly Regex RxContractedElide = new(@"(?<![\p{L}'’])(al|allo|alla|del|dello|della|nel|nello|nella|sul|sullo|sulla|dal|dallo|dalla)[ \t]+(?=[aeiouàèéìòùhAEIOUÀÈÉÌÒÙH])", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    // Articolo indeterminativo femminile "una" + vocale → "un'" (elisione obbligatoria: "una incapace" → "un'incapace").
    // Il maschile "un" davanti a vocale NON si elide ("un amico"), quindi non è toccato.
    private static readonly Regex RxUnaElide = new(@"(?<![\p{L}'’])(Una|una)[ \t]+(?=_?[‘«""]?[aeiouàèéìòùhAEIOUÀÈÉÌÒÙH])", RegexOptions.Compiled); // anche davanti a una citazione: «un'‘anima antica’»

    // "a" + parola che inizia per "a" → "ad" ("a Assisi" → "ad Assisi", "a Adrano" → "ad Adrano"). Solo la "a"
    // davanti a "a": con le altre vocali "a" resta corretta ("a Ivrea", "a Ozieri"), quindi la regola sta qui,
    // una volta per tutti i generatori, invece che in ogni voce che scrive "a {City}".
    private static readonly Regex RxAdA = new(@"(?<![\p{L}'’])(A|a)([ \t]+)(?=[Aa]\p{L})", RegexOptions.Compiled);

    // Articolo (o preposizione articolata) davanti a un NOME tra virgolette, tipicamente un locale
    // innestato ("al _‘{locali}’_"): la frase non sa che nome uscirà, quindi l'articolo si accorda qui
    // con la prima parola del nome. Vocale o h → forma elisa ("all'_‘Osteria…’_"); parola in -a →
    // femminile ("alla _‘Salumeria Eulalia’_"), salvo prefissi stranieri invariabili (Mega, Extra…);
    // tutto il resto → maschile. Le regole sopra non lo vedono: tra articolo e nome c'è la virgoletta.
    private static readonly Dictionary<string, string> RadiceArticolata = new(StringComparer.Ordinal)
    {
        ["il"] = "", ["lo"] = "", ["la"] = "", ["l'"] = "", ["l’"] = "",
        ["al"] = "a", ["allo"] = "a", ["alla"] = "a", ["all'"] = "a", ["all’"] = "a",
        ["del"] = "de", ["dello"] = "de", ["della"] = "de", ["dell'"] = "de", ["dell’"] = "de",
        ["nel"] = "ne", ["nello"] = "ne", ["nella"] = "ne", ["nell'"] = "ne", ["nell’"] = "ne",
        ["sul"] = "su", ["sullo"] = "su", ["sulla"] = "su", ["sull'"] = "su", ["sull’"] = "su",
        ["dal"] = "da", ["dallo"] = "da", ["dalla"] = "da", ["dall'"] = "da", ["dall’"] = "da",
    };
    private static readonly HashSet<string> PrefissiInvariabili = new(StringComparer.OrdinalIgnoreCase) { "mega", "extra", "ultra", "maxi" };
    private static readonly Regex RxArticoloNome = new(
        @"(?<![\p{L}'’])(il|lo|la|l['’]|al|allo|alla|all['’]|del|dello|della|dell['’]|nel|nello|nella|nell['’]|sul|sullo|sulla|sull['’]|dal|dallo|dalla|dall['’])[ \t]*(?=_?[‘«""]\p{L})(_?[‘«""])(\p{L}+)",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static string AccordaArticoloNome(Match m)
    {
        var art = m.Groups[1].Value;
        var radice = RadiceArticolata[art.ToLowerInvariant()];
        var parola = m.Groups[3].Value;
        var iniziale = char.ToLowerInvariant(parola[0]);
        string forma;
        // Nome che comincia già con un articolo («Il Padrone»): si accorda a quello, non alla vocale.
        var lower = parola.ToLowerInvariant();
        if (lower is "il" or "lo" or "i" or "gli") forma = radice == "" ? "il " : radice + "l ";
        else if (lower is "la" or "le") forma = radice == "" ? "la " : radice + "lla ";
        else if (Vocali.Contains(iniziale)) forma = radice == "" ? "l'" : radice + "ll'";
        else if (parola.EndsWith('a') && !PrefissiInvariabili.Contains(parola)) forma = radice == "" ? "la " : radice + "lla ";
        else forma = radice == "" ? "il " : radice + "l ";
        return Cap(forma, char.IsUpper(art[0])) + m.Groups[2].Value + parola;
    }

    private static string Cap(string s, bool upper) => upper ? char.ToUpperInvariant(s[0]) + s[1..] : s;

    private static string ContraiPreposizioni(string text)
    {
        // Prima i doppioni (due articoli, preposizione su preposizione), così le contrazioni sotto
        // lavorano su una preposizione e un articolo soli.
        text = RisolviDoppioni(text);
        // Articolo davanti ai gruppi consonantici che lo richiedono: un→uno, il→lo, i→gli.
        text = RxUnUno.Replace(text, m => m.Groups[1].Value + "o" + m.Groups[2].Value);
        text = RxIlLo.Replace(text, m => Cap("lo", char.IsUpper(m.Groups[1].Value[0])) + m.Groups[2].Value);
        text = RxIGli.Replace(text, m => Cap("gli", char.IsUpper(m.Groups[1].Value[0])) + m.Groups[2].Value);
        // Prima le elisioni davanti a vocale (così "di i uomini" → "di gli uomini" → "degli uomini").
        text = RxIlVocale.Replace(text, m => Cap("l'", char.IsUpper(m.Groups[1].Value[0])));
        text = RxLoLaVocale.Replace(text, m => Cap("l'", char.IsUpper(m.Groups[1].Value[0])));
        text = RxIVocale.Replace(text, m => Cap("gli ", char.IsUpper(m.Groups[1].Value[0])));
        text = RxPrepL.Replace(text, m => Cap(PrepLMap[m.Groups[1].Value.ToLowerInvariant()], char.IsUpper(m.Groups[1].Value[0])));
        text = RxPrepArt.Replace(text, m => Cap(PrepArtMap[m.Groups[1].Value.ToLowerInvariant() + " " + m.Groups[2].Value], char.IsUpper(m.Groups[1].Value[0])));
        // Preposizioni articolate già contratte + vocale → elisione (es. "al incapace" → "all'incapace").
        text = RxContractedElide.Replace(text, m => Cap(ContractedElideMap[m.Groups[1].Value.ToLowerInvariant()], char.IsUpper(m.Groups[1].Value[0])));
        // Articolo femminile "una" + vocale → "un'".
        text = RxUnaElide.Replace(text, m => Cap("un'", char.IsUpper(m.Groups[1].Value[0])));
        // Articolo davanti a un nome tra virgolette: si accorda con la prima parola del nome.
        text = RxArticoloNome.Replace(text, AccordaArticoloNome);
        // "a" davanti a "a" → "ad".
        text = RxAdA.Replace(text, m => m.Groups[1].Value + "d" + m.Groups[2].Value);
        return text;
    }
}
