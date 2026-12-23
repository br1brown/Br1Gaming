using Parente = Backend.Generators.SharedContent.Parente;

namespace Backend.Generators.Catalog;

/// <summary>
/// La modulistica del gioco Burocrazia: il permesso che si va a chiedere e il modulo che ogni ufficio pretende.
/// Produce SOLO i nomi: uffici, percorso, tempi e «ti manca questo modulo» sono regole del gioco e stanno nel suo
/// motore. Nascosto (<see cref="IHiddenGenerator"/>): lo usa <see cref="Services.ModulisticaFeed"/>.
/// </summary>
/// <remarks>
/// Ogni voce comincia con l'articolo («il modulo 312/ter»), perché il gioco la mette in mezzo a una frase. I
/// complementi in coda non hanno participi da accordare, così reggono con qualunque nome. «di il» e «di la» davanti ai
/// parenti li contrae la rifinitura del testo («dello zio», «dell'ex cognata»).
/// La regola comica: una sola crepa per frase. La maggior parte dei documenti è credibile e basta, così gli altri spiazzano; e il
/// resto della frase con la crepa deve poter stare su un modulo vero («il certificato di esistenza in vita del canarino»).
/// </remarks>
public sealed class ModulisticaGenerator : GeneratorBase, IHiddenGenerator
{
    /// <summary>Che cosa si vuole: il permesso della partita.</summary>
    public const string Permesso = "permesso";

    /// <summary>Gli uffici, nell'ordine in cui il gioco li numera (<c>buroOffice0</c>…<c>buroOffice8</c>).</summary>
    public static readonly IReadOnlyList<string> Uffici =
        [Protocollo, Moduli, Archivio, Verifica, Standard, Prevenzione, Valutazione, Commissione, Vidimazione];

    private const string Protocollo = "protocollo", Moduli = "moduli", Archivio = "archivio", Verifica = "verifica",
        Standard = "standardizzazione", Prevenzione = "prevenzione", Valutazione = "valutazione",
        Commissione = "commissione", Vidimazione = "vidimazione";

    /// <summary>L'opzione coi documenti di un ufficio che hanno una crepa; il nome dell'ufficio da solo dà quelli credibili.</summary>
    public static string Crepa(string ufficio) => $"{ufficio}-crepa";

    private static string[] ConCrepa(params string[] uffici) => [.. uffici.Select(Crepa)];

    // ── I MODULI DEGLI UFFICI ─────────────────────────────────────────────

    /// <summary>L'aggiunta al numero del modulo.</summary>
    internal static readonly Tag Sub = new("modulistica-sub")
    {
        "bis", "ter", "quater", "quinquies", "sexies", "septies", "octies", "novies", "decies",
    };

    /// <summary>La sigla intera: numero e aggiunta.</summary>
    internal static readonly Tag Sigla = new("modulistica-sigla")
    {
        new($"{112..999}/{Sub}"), new($"{112..999}-{Sub}"),
    };

    /// <summary>I nomi che portano una sigla.</summary>
    internal static readonly Tag Tipo = new("modulistica-tipo")
    {
        "il modulo", "il formulario", "il prospetto", "l'allegato", "il questionario", "la scheda", "la distinta",
    };

    // ── I DOCUMENTI CREDIBILI ─────────────────────────────────────────────

    /// <summary>I documenti che attestano qualcosa: vogliono dietro un «di…».</summary>
    internal static readonly Tag Attestato = new("modulistica-attestato")
    {
        "il certificato", "la copia del certificato", "l'autocertificazione", "la dichiarazione",
    };

    /// <summary>Che cosa si attesta di una persona, per davvero.</summary>
    internal static readonly Tag Stato = new("modulistica-stato")
    {
        "di esistenza in vita", "di residenza", "di stato libero", "di stato di famiglia", "di cittadinanza", "di nascita",
        "di godimento dei diritti politici", "di buona condotta", "di sana e robusta costituzione",
    };

    /// <summary>I documenti che ti hanno chiesto almeno una volta.</summary>
    internal static readonly Tag Classico = new("modulistica-classico")
    {
        "la fotocopia fronte e retro del codice fiscale", "il documento d'identità in corso di validità", "la marca da bollo da 16 euro",
        "la dichiarazione sostitutiva di atto notorio", "il bollettino postale già pagato",
        "il certificato contestuale di residenza ed esistenza in vita",
    };

    /// <summary>La pignoleria in coda.</summary>
    internal static readonly Tag Pignoleria = new("modulistica-pignoleria")
    {
        "in triplice copia", "in originale e fotocopia", "in busta chiusa", "in carta da bollo", "con foto recente",
        "con timbro a secco", "su carta intestata", "con doppia firma",
    };

    /// <summary>Come va compilato, per chi standardizza.</summary>
    internal static readonly Tag Formato = new("modulistica-formato")
    {
        "in stampatello maiuscolo", "a inchiostro blu", "senza correzioni", "in formato A4", "su un solo lato", "senza graffette", "in corpo dodici",
    };

    /// <summary>La prova che hai pagato.</summary>
    internal static readonly Tag Pagamento = new("modulistica-pagamento")
    {
        "la marca da bollo da 16 euro", new($"la ricevuta del bollettino da {12..98} euro"), new($"la quietanza del versamento da {12..98} euro"),
        new($"la ricevuta dei diritti di segreteria da {12..98} euro"),
    };

    /// <summary>I registri dell'archivio.</summary>
    internal static readonly Tag Registro = new("modulistica-registro")
    {
        "delle nascite", "dei matrimoni", "delle deleghe", "dei ricorsi", "delle proroghe", "degli arretrati", "dei reclami", "delle firme",
    };

    /// <summary>I rischi da prevenire.</summary>
    internal static readonly Tag Rischio = new("modulistica-rischio")
    {
        "antincendio", "antisismico", "antiscivolo", "antinfortunistico", "antintrusione", "antiallagamento",
    };

    /// <summary>I luoghi da valutare o mettere in sicurezza.</summary>
    internal static readonly Tag Bene = new("modulistica-bene")
    {
        "dell'immobile", "del magazzino", "della scala interna", "del seminterrato", "dell'archivio", "della sala d'attesa", "dell'ascensore", "del parcheggio",
    };

    /// <summary>Chi deve dare un parere.</summary>
    internal static readonly Tag Ente = new("modulistica-ente")
    {
        "del consiglio di quartiere", "della commissione esterna", "dell'ufficio legale", "del revisore", "del comitato tecnico", "dell'amministratore", "della segreteria", "del garante",
    };

    // ── LE CREPE: una per frase, dentro un documento per il resto normale ──

    /// <summary>Che cosa si attesta di una persona, quando la carta ha perso il contatto con la realtà.</summary>
    internal static readonly Tag StatoCrepa = new("modulistica-stato-crepa")
    {
        "di pazienza residua", "di erroneo decesso", "di mancata risposta", "di omonimia", "di irreperibilità",
    };

    /// <summary>Un parente anziano, di quelli a cui tocca firmare.</summary>
    internal static readonly Tag Anziano = new("modulistica-anziano")
    {
        new($"di il {Parente.Anziano.M}"), new($"di la {Parente.Anziano.F}"),
    };

    /// <summary>Un titolare che non può firmare.</summary>
    internal static readonly Tag Bestia = new("modulistica-bestia") { "del canarino", "del pesce rosso" };

    /// <summary>Di chi è il documento, quando non è il tuo: gli animali stanno in una voce sola, così escono una volta su cinque.</summary>
    internal static readonly Tag DiChi = new("modulistica-di-chi")
    {
        new($"di il {Parente.Anziano.M}"), new($"di la {Parente.Anziano.F}"), new($"di il {Parente.Pari.M}"), new($"di la {Parente.Pari.F}"), new($"{Bestia}"),
    };

    /// <summary>Come va compilato, per chi standardizza troppo.</summary>
    internal static readonly Tag FormatoCrepa = new("modulistica-formato-crepa")
    {
        new($"con margini da {2..6} centimetri"), new($"su carta da {70..120} grammi"), "con la piega al centro", "senza aloni di caffè",
    };

    /// <summary>Le cose che nessuno evacua.</summary>
    internal static readonly Tag BeneCrepa = new("modulistica-bene-crepa")
    {
        "della boccia del pesce rosso", "della gabbia del canarino", "dell'uscita di emergenza", "della cassetta dei reclami",
    };

    /// <summary>I registri che nessuno ammette di tenere.</summary>
    internal static readonly Tag RegistroCrepa = new("modulistica-registro-crepa")
    {
        "dei protocolli smarriti", "delle assenze ingiustificate", "dei pesci rossi", "dei registri mancanti",
    };

    // ── IL PERMESSO (maiuscole da intestazione): una cosa piccola e concreta, presa molto sul serio ──

    /// <summary>Che cosa si fa a una cosa che si sposta.</summary>
    internal static readonly Tag AttoMobile = new("modulistica-atto-mobile")
    {
        "la Sosta", "il Transito", "lo Spostamento", "il Deposito Temporaneo",
    };

    /// <summary>La cosa che si sposta.</summary>
    internal static readonly Tag Mobile = new("modulistica-mobile")
    {
        "un Armadio", "una Bicicletta", "una Sedia Pieghevole", "una Scala", "un Carrello della Spesa", "un Pianoforte", "un Frigorifero",
        "una Fotocopiatrice", "un Manichino", "un Nano da Giardino", "una Carriola",
    };

    /// <summary>Dove la si vuole portare.</summary>
    internal static readonly Tag Luogo = new("modulistica-luogo")
    {
        "in Zona Pedonale", "in Sala d'Attesa", "in Doppia Fila", "in Ascensore", "in Corridoio", "sul Marciapiede", "sulle Strisce Pedonali",
    };

    /// <summary>Che cosa si fa a una cosa che resta ferma.</summary>
    internal static readonly Tag AttoFisso = new("modulistica-atto-fisso")
    {
        "l'Installazione", "la Rimozione", "la Sostituzione",
    };

    /// <summary>La cosa che resta ferma.</summary>
    internal static readonly Tag Fisso = new("modulistica-fisso")
    {
        "un'Insegna", "un'Antenna", "una Tenda da Sole", "un Ponteggio", "una Cassetta delle Lettere", "un Distributore Automatico", "una Panchina", "un Citofono",
    };

    /// <summary>Per quanto, e a che titolo.</summary>
    internal static readonly Tag Durata = new("modulistica-durata")
    {
        "in Via Provvisoria", "fino a Nuovo Avviso", "in Deroga al Regolamento", "con Effetto Retroattivo",
    };

    /// <summary>Che cosa si fa a un animale.</summary>
    internal static readonly Tag AttoAnimale = new("modulistica-atto-animale")
    {
        "la Detenzione", "la Custodia", "il Passeggio", "il Trasporto a Mano", "il Pernottamento", "il Cambio di Residenza",
    };

    /// <summary>L'animale: piccolo e innocuo, così la burocrazia che gli sta attorno è sproporzionata.</summary>
    internal static readonly Tag Animale = new("modulistica-animale")
    {
        "un Canarino", "un Pesce Rosso", "un Criceto", "un Porcellino d'India", "un Pappagallo", "un Coniglio Nano", "una Tartaruga", "una Gallina",
    };

    /// <summary>Con quale aggravante.</summary>
    internal static readonly Tag Aggravante = new("modulistica-aggravante")
    {
        "in Ufficio", "in Assenza del Titolare", "in Orario di Chiusura", "nei Giorni Festivi", "per Conto Terzi",
    };

    /// <summary>Le poche pratiche che parlano solo di altre pratiche: intere, perché a combinarle a caso non significano nulla.</summary>
    internal static readonly Tag PraticaSuPratica = new("modulistica-pratica-su-pratica")
    {
        "la Proroga di un Silenzio Assenso", "l'Annullamento di una Domanda Mai Presentata", "la Convalida di una Firma Illeggibile",
        "la Rettifica di una Delega Verbale", "il Trasferimento di un Turno di Attesa", "la Riapertura di un Reclamo Anonimo", "il Ripensamento fuori Orario",
    };

    /// <summary>Che cosa vende un chiosco.</summary>
    internal static readonly Tag Merce = new("modulistica-merce")
    {
        "Limonata", "Fotocopie", "Moduli in Bianco", "Marche da Bollo", "Penne Blu", "Caldarroste",
    };

    /// <summary>Che cosa fa ombra sul marciapiede: chi la proietta occupa suolo pubblico, e in Italia è successo davvero.</summary>
    internal static readonly Tag Ombra = new("modulistica-ombra")
    {
        "una Tenda da Sole", "un'Insegna", "un Ponteggio", "un Cartellone", "un Ombrellone",
    };

    /// <summary>Cose per cui il permesso o la marca da bollo esistono, o sono esistiti, sul serio.</summary>
    internal static readonly Tag CasoVero = new("modulistica-caso-vero")
    {
        "la Raccolta di Funghi", "la Detenzione di una Macchina Frigorifera", "l'Esposizione del Tricolore", "la Ricomparsa dopo Erroneo Decesso",
    };

    /// <summary>L'avviso scritto sul cartello.</summary>
    internal static readonly Tag Avviso = new("modulistica-avviso")
    {
        "Torno Subito", "Citofono Guasto", "Suonare Due Volte", "Vietato Sostare", "Chiuso per Ferie", "Rivolgersi Altrove", "Attenti alla Nonna", "Attenti al Canarino",
    };

    /// <inheritdoc />
    public override string Slug => "modulistica";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new() { Name = "Modulistica di Burocrazia" };

    /// <inheritdoc />
    public override GeneratorVariant? Variant { get; } = new("cosa", "Che cosa serve",
        [.. new[] { Permesso }.Concat(Uffici).Concat(Uffici.Select(Crepa)).Select(chiave => new GeneratorVariantOption(chiave, chiave, new Dictionary<string, IReadOnlyList<Frase>>()))]);

    // Una voce sola per volta: la lunghezza la decide la frase scelta.
    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new() { MinPhrases = 1, MaxPhrases = 1, Separators = [" "] };

    // Le frasi di un gruppo escono tutte con la stessa probabilità: il punteggio non è una frequenza. Quanto spesso capita
    // una crepa lo decide ModulisticaFeed scegliendo il gruppo.
    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        // Il permesso della partita.
        new($"{AttoMobile} di {Mobile} {Luogo}", 1, Permesso),
        new($"{AttoFisso} di {Fisso}", 1, Permesso),
        new($"{AttoFisso} di {Fisso} {Durata}", 1, Permesso),
        new($"{AttoMobile} di {Mobile}", 1, Permesso),
        new($"{AttoAnimale} di {Animale} {Aggravante}", 1, Permesso),
        new($"{PraticaSuPratica}", 1, Permesso),
        new($"l'Apertura di un Chiosco di {Merce}", 1, Permesso),
        new($"l'Affissione di un Cartello «{Avviso}»", 1, Permesso),
        new($"l'Occupazione di Suolo Pubblico con l'Ombra di {Ombra}", 1, Permesso),
        new($"{CasoVero}", 1, Permesso),

        // Credibili, comuni a più uffici.
        new($"{Tipo} {Sigla} {Pignoleria}", 1, Moduli, Verifica, Vidimazione),
        new($"{Attestato} {Stato} {Pignoleria}", 1, Protocollo, Moduli, Verifica, Commissione),
        new($"{Attestato} {Stato}", 1, Protocollo, Archivio, Verifica),
        new($"{Classico}", 1, Protocollo, Moduli, Archivio, Verifica, Commissione, Vidimazione),

        // Credibili, di quell'ufficio.
        new($"la ricevuta di protocollo numero {112..999}/{Sub}", 1, Protocollo),
        new($"la domanda {Sigla} {Pignoleria}", 1, Protocollo),
        new($"l'estratto del registro {Registro} del {1931..1989}", 1, Archivio),
        new($"{Tipo} {Sigla} del {1931..1989}", 1, Archivio),
        new($"{Tipo} {Sigla} {Formato}", 1, Standard),
        new($"il certificato {Rischio} {Bene}", 1, Prevenzione),
        new($"il piano di evacuazione {Bene}", 1, Prevenzione),
        new($"{Pagamento}", 1, Valutazione),
        new($"la perizia giurata {Bene} {Pignoleria}", 1, Valutazione),
        new($"il parere favorevole {Ente} {Pignoleria}", 1, Commissione),
        new($"il nulla osta {Ente}", 1, Commissione),
        new($"la richiesta di vidimazione {Sigla}", 1, Vidimazione),

        // Con la crepa, comuni a più uffici. Lo Stato ti dà per morto: devi dimostrare il contrario.
        new($"{Attestato} {Stato} {DiChi}", 1, ConCrepa(Protocollo, Moduli, Archivio, Verifica, Commissione)),
        new($"{Attestato} {StatoCrepa}", 1, ConCrepa(Protocollo, Moduli, Archivio, Verifica)),
        new($"la dichiarazione di non essere l'omonimo deceduto {Pignoleria}", 1, ConCrepa(Protocollo, Commissione)),
        new($"{Tipo} {Sigla} con la firma {Anziano}", 1, ConCrepa(Moduli, Vidimazione)),

        // Con la crepa, di quell'ufficio.
        new($"l'estratto del registro {RegistroCrepa} del {1931..1989}", 1, ConCrepa(Archivio)),
        new($"la delega {DiChi} {Pignoleria}", 1, ConCrepa(Verifica)),
        new($"{Tipo} {Sigla} {FormatoCrepa}", 1, ConCrepa(Standard)),
        new($"la fototessera {DiChi} in formato standard", 1, ConCrepa(Standard)),
        new($"l'attestato di non pericolosità {DiChi}", 1, ConCrepa(Prevenzione)),
        new($"il piano di evacuazione {BeneCrepa}", 1, ConCrepa(Prevenzione)),
        new($"la ricevuta della tassa sull'ombra {Bene}", 1, ConCrepa(Valutazione)),
        new($"la stima del valore affettivo {Bene}", 1, ConCrepa(Valutazione)),
        new($"il parere favorevole {Anziano} {Pignoleria}", 1, ConCrepa(Commissione)),
        new($"la prova del timbro sul modulo {Sigla}", 1, ConCrepa(Vidimazione)),
        new($"la copia autentica della fotocopia {Pignoleria}", 1, ConCrepa(Vidimazione)),
    ];
}
