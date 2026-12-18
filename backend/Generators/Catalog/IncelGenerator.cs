
// Alias tipizzati per i contenuti condivisi: niente stringhe magiche nei segnaposto.
using AppIncontri = Backend.Generators.SharedContent.AppIncontri;
using City = Backend.Generators.SharedContent.City;
using Eta = Backend.Generators.SharedContent.Eta;
using Gruppi = Backend.Generators.SharedContent.Gruppi;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Nome = Backend.Generators.SharedContent.Nome;
using Parente = Backend.Generators.SharedContent.Parente;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Social = Backend.Generators.SharedContent.Social;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;
using DateRangeSlot = Backend.Generators.SharedContent.DateRangeSlot;

namespace Backend.Generators.Catalog;

/// <summary>Incel: estende il Maschio Basico, che fa da base (merge dichiarato in <see cref="ComposeWith"/>).</summary>
public sealed class IncelGenerator : GeneratorBase
{
    // Tag del MASTER (mbeb): stessi simboli, riferimenti compile-checked. La fusione dei contenuti
    // resta dichiarata in ComposeWith; qui si riusa solo l'identità dei segnaposto.
    internal static readonly Tag Donne = MbebGenerator.Donne;
    internal static readonly Tag Idoli = MbebGenerator.Idoli;
    internal static readonly Tag Ossessioni = MbebGenerator.Ossessioni;
    internal static readonly Tag Hating = MbebGenerator.Hating;
    internal static readonly Tag HatingConcetti = MbebGenerator.HatingConcetti;
    internal static readonly Tag HatingPersone = MbebGenerator.HatingPersone;
    internal static readonly Tag DifettiSociali = MbebGenerator.DifettiSociali;
    internal static readonly Tag Vibes = MbebGenerator.Vibes;
    internal static readonly Tag Percezione = MbebGenerator.Percezione;
    internal static readonly Tag UnaPercezione = MbebGenerator.UnaPercezione;
    internal static readonly Tag UnaPercezioneCitata = MbebGenerator.UnaPercezioneCitata;
    internal static readonly Tag FrasiTipiche = MbebGenerator.FrasiTipiche;
    internal static readonly Tag CommentiSprezzantiGenerici = MbebGenerator.CommentiSprezzantiGenerici;
    internal static readonly Tag TerroriQuotidiani = MbebGenerator.TerroriQuotidiani;
    // Segnaposto PROPRI dell'incel. Prima i pezzi piccoli (gli initializer statici corrono in ordine
    // di file), poi le liste che li ricompongono.

    /// <summary>Il capo, al plurale, con l'aggettivo già concordato dentro.</summary>
    internal static readonly Tag Capo = new("capo_incel")
    {
        "magliette", "felpe oversize", "camicie di raso", "t-shirt attillate", "canotte da palestra",
        "polo tarocche", "giubbotti di finta pelle", "bermuda cargo", "camicie hawaiane plasticose",
    };

    /// <summary>Il dettaglio che lo rende scadente: sempre "con …", invariabile, regge con ogni capo.</summary>
    internal static readonly Tag Dettaglio = new("dettaglio_incel")
    {
        "con grafiche cringe", "con scritte pseudo-filosofiche", "con loghi taroccati",
        "con il lupo che ulula alla luna", "con le tigri stampate",
        "con il teschio e la scritta gotica in inglese sbagliato",
        "con il coccodrillo che guarda dalla parte opposta", new($"con le citazioni di {Idoli}"),
        "con la scritta _‘Alpha Male’_ in glitter", "con la bandiera americana sbiadita",
    };

    /// <summary>Il cartone dei righelli dell'infanzia.</summary>
    internal static readonly Tag Cartone = new("cartone_incel")
    {
        "Spongebob", "i Power Rangers", "i Pokémon", "Dragon Ball", "Holly e Benji", "le Tartarughe Ninja",
    };

    /// <summary>Da dove scarica le app per misurarsi (dopo "da").</summary>
    internal static readonly Tag FonteLosca = new("fonte_losca_incel")
    {
        "siti russi", "un forum di looksmaxxing", "un canale Telegram", new($"un link nei commenti su {Social.Pubblici}"),
        "un sito con dodici pop-up",
    };

    internal static readonly Tag AbbigliamentoScadente = new("abbigliamento_scadente")
    {
        new($"{Capo} {Dettaglio}", 20),
        ("completi in poliestere scadente", 3),
        new($"t-shirt attillate comprate su {Marketplace.Any}", 3),
        ("giubbotti di finta pelle scamosciata", 3),
        ("pantaloni cargo pseudo-militari", 3),
        ("gilet tattici da finto operatore", 3),
        ("giacche di pelle ecologica che sanno di plastica bruciata", 4),
        ("infradito coi calzini bianchi tirati su", 3),
    };

    internal static readonly Tag StrumentiMisura = new("strumenti_misura")
    {
        new($"un righello di plastica di {Cartone} delle elementari", 4),
        new($"un calibro digitale comprato su {Marketplace.Any}", 3),
        new($"un'app per lo smartphone scaricata da {FonteLosca}", 4),
        new($"un metro da sarto rubato a sua {Parente.Anziano.F}", 3),
        ("un compasso arrugginito trovato in cantina", 3),
        new($"il righello scolastico di {Cartone}", 3),
        ("un calibro stampato in 3D storto", 3),
        ("un metro a nastro dell'IKEA", 3),
        new($"un'app chiamata _‘AlphaMeasure Pro’_ scaricata da {FonteLosca}", 3),
        new($"il regolo calcolatore di suo {Parente.Anziano.M}", 3),
        ("un metro pieghevole da geometra preso all'Obi", 3),
        ("il calibro del corso di disegno tecnico delle superiori", 4),
        ("una stecca da biliardo usata come riferimento", 3),
        ("il righello flessibile con la tabellina dietro", 3),
        ("un livello a bolla dell'IKEA tenuto in orizzontale", 4),
    };

    internal static readonly Tag CommentiSprezzantiPene = new("commenti_sprezzanti_pene")
    {
        new($"misura che ha calcolato usando {StrumentiMisura}", 3),
        ("misura presa partendo rigorosamente dalla spina dorsale", 3),
        ("un'evidente sovrastima dovuta a un uso improprio del righello", 3),
        new($"o almeno così scrive nel suo profilo di {Social.Profili} per compensare", 3),
        new($"anche se la {Donne} avrebbe molto da ridire in proposito", 3),
        ("misura ovviamente arrotondata per eccesso", 3),
        ("record raggiunto una volta sola e mai più replicato", 3),
        ("in erezione, al freddo e con il vento a favore", 3),
        ("un numero che cambia ogni volta che lo racconta", 3),
        ("certificata da nessuno tranne lui", 3),
        new($"e a smentirlo ci sono pure quelli che ha su {Social.Profili}", 3),
        ("misurata subito dopo una doccia bollente e in condizioni climatiche ottimali", 4),
        ("dato che include anche i due centimetri di margine di sicurezza", 4),
        new($"un primato omologato solo dalla giuria di suo {Parente.Pari.M}", 4),
        ("calcolata col metodo scientifico del _‘fidati’_", 3),
    };

    internal static readonly Tag OggettiStatus = new("oggetti_status")
    {
        ("il suo orologio in acciaio", 3),
        ("il suo G-Shock enorme", 3),
        ("il suo bracciale in finta pelle", 3),
        ("il suo braccialetto di perline energetiche", 3),
        ("il suo Apple Watch di seconda mano", 3),
        ("il suo cinturino militare in nylon", 3),
        ("il suo bracciale magnetico anti-stress", 3),
        ("il suo smartband cinese", 3),
        ("il suo braccialetto in paracord", 3),
        ("il suo portachiavi dell'Audi (ma la macchina è di sua madre)", 4),
        ("la sua penna Montblanc taroccata comprata a Napoli", 4),
        ("i suoi occhiali da sole specchiati indossati anche al chiuso", 4),
        ("il suo accendino Zippo che non ha mai acceso una sigaretta", 4),
        ("il suo powerbank da 30000 mAh grande come un mattone", 4),
        ("la sua catenina d'oro col cornetto portafortuna", 4),
    };

    // Etichette uniche: quelle in comune col mbeb sono gli STESSI simboli; le altre sono proprie
    // ("fetic" era dichiarata per errore nel mbeb: il contenuto feticista è qui).
    private static readonly Etichetta Vanta = MbebGenerator.Vanta;
    private static readonly Etichetta Definisce = MbebGenerator.Definisce;
    private static readonly Etichetta FaCommenti = new("fa commenti");
    private static readonly Etichetta Fetic = new("fetic");

    /// <inheritdoc />
    public override string Slug => "incel";

    /// <inheritdoc />
    public override IReadOnlyList<string> ComposeWith => ["mbeb"];

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new() { Order = 1, Name = "Incel di fiducia", Description = "Che incel incontrerai nel feed oggi?" };

    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new() { MinPhrases = 3, MaxPhrases = 4, MinScore = 36, Separators = [". ", "; ", ".\n"] };

    /// <inheritdoc />
    public override Frase? Apertura => new($"## {Nome.M},\n");

    /// <inheritdoc />
    public override List<Etichetta>? UniqueLabels { get; } = [Definisce, FaCommenti, Vanta, Fetic, FrasiTipiche, MbebGenerator.EtaDichiarata, MbebGenerator.MestiereInApertura, MbebGenerator.DonnaNominata];

    /// <inheritdoc />
    public override List<string>? ExclusiveGroups { get; } = [Gruppi.Identita, FrasiTipiche.Key];

    /// <inheritdoc />
    // Ciò che del Maschio Basico contraddice un incel: le età da adulto e da anziano (un incel di 70
    // anni), la moglie o ex moglie, i divorzi e i figli. Le età giovani e "cresciuto" restano.
    public override List<Etichetta>? VociEscluse { get; } =
        [Eta.Adulto.Tag, Eta.Anziano.Tag, "ex moglie", "divorzi", "suo figlio"];

    /// <inheritdoc />
    // Quota propria: senza, da ospite del Maschio Basico riceveva 2 frasi qualsiasi dal suo Core, e il
    // resto dal Core globale, dove le frasi del mbeb sono il doppio: sembrava un mbeb più giovane. Ora
    // 2 frasi per testo vengono sempre dalla manosfera; il resto (incel + mbeb) resta il sapore di fondo.
    public override RequiredInjectData? CoreRequired => new(2, 2, Manosfera);

    // ── ESTENSIONI: tag costruiti sul segnaposto del master (o condiviso) con voci proprie.
    // Il RuntimeBuilder fonde per chiave: la vena incel si AGGIUNGE alle voci del mbeb, non le
    // sostituisce. Il suffisso "Incel" distingue l'estensione dall'alias nudo in testa al file. ──

    internal static readonly Tag IdoliIncel = new(Idoli)
    {
        ("Andrew Tate", 2),
        ("Rollo Tomassi", 2),
        ("Joe Rogan", 2),
        ("Jordan Peterson", 2),
        ("Ben Shapiro", 2),
        ("Tucker Carlson", 2),
        ("Marco Crepaldi", 2),
        ("Alex Jones", 2),
        ("Elliot Rodger", 2),
        ("Nick Fuentes", 2),
        ("Tommy Robinson", 2),
    };

    internal static readonly Tag OssessioniIncel = new(Ossessioni)
    {
        ("aspetto fisico", 2),
        ("ipergamia femminile", 2),
        ("status", 2),
        ("inutili dating app", 3),
        ("looksmaxxing", 2),
        ("declino dell'Occidente", 2),
    };

    // Bersagli dell'incel, CATEGORIZZATI: estendono i sottogruppi del mbeb, così finiscono sia nella
    // categoria giusta (per i retarget: ‘A Morte [concetto]’ ecc.) sia nell'unione {Hating} — che il
    // RuntimeBuilder ricompone dopo il merge. L'incel non nomina persone reali → niente "hating-persone".
    internal static readonly Tag HatingGruppiIncel = new(MbebGenerator.HatingGruppi)
    {
        ("le femministe", 2),
        ("le ragazze _‘che la danno a tutti’_", 3),
        ("le femmine di oggi", 3),
        ("tutte le donne", 3),
        new($"le _‘tipe di {AppIncontri.Etero}’_", 3),
        ("le donne che cercano solo soldi", 3),
        ("i chad", 2),
        ("i simp", 2),
        ("i normie", 2),
        ("quelli che vanno in palestra", 3),
        ("le coppie felici", 3),
        ("i maschi alfa", 3),
        ("gli uomini che hanno successo con le donne", 3),
        ("i cuck", 2),
        ("gli uomini che difendono le donne", 3),
        ("i maschi che piacciono alle ragazze", 3),
        ("quelli che non capiscono la Red Pill", 3),
        ("i white pillati", 3),
        ("chi non ha sofferto come lui", 3),
    };

    internal static readonly Tag HatingConcettiIncel = new(MbebGenerator.HatingConcetti)
    {
        ("OnlyFans", 2),
        ("le relazioni moderne", 3),
        ("il femminismo", 2),
        ("la società moderna", 3),
    };

    // Il rifiuto del mbeb, con la vena incel: rifluisce sia in "ragazza che …" sia nelle donne con un
    // mestiere del master ("la barista che lo friendzona").
    internal static readonly Tag RifiutoIncel = new(MbebGenerator.Rifiuto)
    {
        ("lo friendzona", 3), ("lo ha rifiutato", 3), ("non gli risponde ai messaggi", 3), ("lo ha ghostato", 3),
        ("_‘va con i chad’_", 3), ("lo respinge", 2), ("gli ha scritto _‘sei come un fratello’_", 3),
    };

    internal static readonly Tag DonneIncel = new(Donne)
    {
        new($"ragazza che {MbebGenerator.Rifiuto}", 18),
        ("sua crush che sta con un altro", 3),
        new($"sua crush di {AppIncontri.Etero}", 2),
    };

    /// <summary>Il soggetto delle sue generalizzazioni: sempre femminile plurale.</summary>
    internal static readonly Tag SoggettoF = new("soggetto_f_incel")
    {
        ("le donne", 4), ("le donne moderne", 2), ("le ragazze di oggi", 2), new($"le tipe di {AppIncontri.Etero}", 2),
        ("tutte le ragazze", 2), ("le femmine", 2), ("le femministe", 1),
    };

    /// <summary>L'accusa, al presente plurale: regge con ogni <see cref="SoggettoF"/>.</summary>
    internal static readonly Tag Accusa = new("accusa_incel")
    {
        "amano solo i bastardi", "fanno solo drammi inutili", "fingono interesse solo per usarti",
        "non sanno cosa sia la vera fedeltà", "sono attratte solo dai soldi e dal potere", "usano gli uomini come atm",
        "si offendono per niente, ormai", "non sanno cosa vogliono", "vogliono solo i chad", "vogliono solo attenzione",
        "cercano sempre il più cattivo", "hanno distrutto la mia vita", "guardano solo l'altezza",
    };

    /// <summary>La profezia, al futuro plurale.</summary>
    internal static readonly Tag Profezia = new("profezia_incel")
    {
        "diventeranno gattare", "resteranno da sole e pentite", "si pentiranno di avermi rifiutato",
        "tradiranno tutti, come hanno fatto con me", "finiranno sole", "capiranno il loro errore",
        new($"finiranno con {2..15} gatti e zero rimpianti"),
    };

    /// <summary>Il requisito che non ha, dopo "se non".</summary>
    internal static readonly Tag Requisito = new("requisito_incel")
    {
        new($"sei alto 1.{80..95}", 3), ("hai i muscoli", 2), ("sei un alfa", 2), ("hai la mascella squadrata", 2),
        ("guadagni cinquemila euro al mese", 2), ("hai la macchina tedesca", 2), ("sei un modello", 2),
    };

    /// <summary>La condanna che ne segue.</summary>
    internal static readonly Tag Condanna = new("condanna_incel")
    {
        "non hai speranza", "non esisti per loro", "sei invisibile per loro", "sei solo un bancomat con le gambe",
        "ti mettono in friendzone", "sei solo un amico",
    };

    /// <summary>Il pregio di cui è vittima, dopo "sono troppo".</summary>
    internal static readonly Tag Pregio = new("pregio_incel")
    {
        "buono", "intelligente", "profondo", "sensibile", "complesso", "puro", "onesto",
    };

    internal static readonly Tag FrasiTipicheIncel = new(FrasiTipiche)
    {
        new($"{SoggettoF} {Accusa}", 30),
        new($"{SoggettoF} {Profezia}", 8),
        new($"prima o poi {Profezia}", 4),
        new($"tutte quelle che mi rifiutano {Profezia}", 4),
        new($"se non {Requisito}, {Condanna}", 12),
        new($"sono troppo {Pregio} per loro", 6),
        ("non sono sessista, è biologia", 3),
        new($"io sono {UnaPercezione} e il mondo mi ha ridotto a un guscio vuoto", 4),
        new($"quando morirò sarà colpa sai di chi? dico solo una cosa: {Hating}", 4),
        ("diventeranno vecchie, rugose e inutili, mentre io riderò dalla mia tomba sapendo che le ho superate tutte", 3),
        new($"l'unica cosa che mi tiene vivo è l'idea di vederle tutte infelici, grasse e abbandonate a {40..80} anni", 4),
        new($"sai cosa ha creato una generazione di gente senza valore che merita solo sofferenza eterna? {Hating}!", 4),
        new($"mi hanno trasformato in {UnaPercezione}", 4),
        new($"Diventeranno tutte zitelle depressive con {2..15} gatti e zero rimpianti... toh", 4),
        new($"Mi hanno rifiutato solo perché non sono un maschio alfa e dico quello che penso su {Hating}", 4),
        new($"L'amore vero non esiste più, è stato ucciso da una cosa: {HatingConcetti}", 4),
        ("essere gentile non serve a niente con le donne", 3),
        ("essere un bravo ragazzo non paga mai", 3),
        ("il femminismo ha distrutto la società", 3),
        ("il loro amore è solo un'illusione", 3),
        ("il loro rifiuto mi ha reso più forte", 3),
        ("il romanticismo è morto grazie alle donne", 3),
        ("l'amore è una bugia inventata dalle femministe", 3),
        ("l'unica cosa che le donne vogliono è attenzione", 3),
        ("la società favorisce solo le donne, non gli uomini", 3),
        ("la società è contro gli uomini come me", 3),
        ("loro non possono capire il mio dolore", 3),
        ("mi rifiutano solo perché non sono un modello", 3),
        ("mi sono arreso, non ci proverò più", 3),
        ("nessuna donna merita il mio tempo o la mia attenzione", 3),
        ("non c'è speranza per gli uomini come me", 3),
        ("non ci sono più vere donne oggi", 3),
        ("non ho bisogno di nessuna di loro per essere felice", 3),
        ("non ho bisogno di nessuna, loro hanno bisogno di me", 3),
        ("non sarò mai abbastanza per loro", 3),
        ("non sprecherò più energie per loro", 3),
        ("non vedono l'uomo dietro i miei difetti", 3),
        ("non voglio essere un simp, preferisco stare solo", 3),
        ("ogni volta che sono gentile, mi trattano come uno zerbino", 3),
        ("perché dovrei rispettare chi non mi rispetta?", 3),
        ("se non mi avessero rifiutato, non sarei così", 3),
        ("se solo avessi i soldi, tutte le donne mi vorrebbero", 3),
        ("sono loro che hanno perso, non io", 3),
        ("sono stufo delle loro bugie e dei loro giochi mentali", 3),
        ("sono troppo intelligente per essere capito dalle donne", 3),
        ("sono tutte troie", 3),
        ("tanto finiscono per essere infelici con quel chad", 3),
        ("è finita, è tutto genetica", 4),
        ("la palestra è una consolazione per illusi, la mascella no", 4),
        new($"sotto l'1.{80..85} per loro sei un personaggio di sfondo", 4),
        ("l'80% delle donne si contende il 20% degli uomini, e io sono nell'altro 80", 4),
        ("sono un 3 su 10, e almeno io lo ammetto", 4),
        ("l'unica è sdraiarsi a letto e marcire", 4),
        new($"sono diventato così per colpa di una sola cosa: {HatingConcetti}", 4),
        new($"essere {UnaPercezione} non lo scegli, ti capita e basta", 4),
        new($"tutto quello che provo per {Hating} è solo colpa di quello che mi hanno fatto", 4),
        new($"alle {TimeSlot.Notte} capisco il mondo meglio di chiunque altro", 4),
        new($"nessuno mi ha mai davvero visto, a parte forse {Idoli}", 4),
    };

    internal static readonly Tag DifettiSocialiIncel = new(DifettiSociali)
    {
        ("misogino", 2),
        ("nichilista", 2),
        ("violento", 2),
        ("pervertito", 2),
        ("incontenibile", 2),
        ("indisponente", 2),
        ("manipolatore", 2),
        ("narcisista", 2),
        ("passivo-aggressivo", 2),
        ("scontroso", 2),
        ("vendicativo", 2),
        ("feticista dei piedi", 3),
    };

    internal static readonly Tag VibesIncel = new(Vibes)
    {
        ("arrabbiato", 2),
        ("deluso", 2),
        ("disilluso", 2),
        ("disperato", 2),
        ("insicuro", 2),
        ("invidioso", 2),
        ("paranoico", 2),
        ("rancoroso", 2),
        ("scontento", 2),
        ("scoraggiato", 2),
        ("triste", 2),
        ("autocommiserante", 2),
        ("vittimista", 2),
        ("autodistruttivo", 2),
        ("rassegnato", 2),
    };

    // Figura e qualità del mbeb, allargate: "eroe tragico", "paladino perduto", ma anche "lupo blackpillato".
    internal static readonly Tag FiguraIncel = new(MbebGenerator.Figura)
    {
        "eroe", "paladino", "giustiziere", "combattente", "mentore", "saggio", "genio", "ribelle",
    };

    internal static readonly Tag QualitaIncel = new(MbebGenerator.Qualita)
    {
        "tragico", "perduto", "tormentato", "incompreso", "sofferente", "redpillato", "blackpillato",
        "fuori dal coro", "contro il sistema", "by choice",
    };

    // Estendono i tre gruppi della percezione dell'mbeb (stessa chiave, il RuntimeBuilder concatena):
    // l'unione {Percezione} e l'articolo di {UnaPercezione} le seguono da sé.
    internal static readonly Tag PercezioneIncelM = new(MbebGenerator.PercezioneM)
    {
        ("emarginato dalla società", 3),
        ("unico uomo vero rimasto", 3),
        ("vero uomo", 2),
        ("elemento superiore", 2),
        ("solitario estremo", 2),
        ("disperato perenne", 2),
        ("nemico del sistema", 3),
        ("individuo fuori dal coro", 3),
        ("martire del femminismo", 3),
        ("poveraccio vittima del sistema", 3),
        ("paladino della verità", 3),
        ("ribelle", 2),
    };

    internal static readonly Tag PercezioneIncelF = new(MbebGenerator.PercezioneF)
    {
        ("anima tormentata", 2),
        ("vittima del matriarcato", 3),
        ("mente superiore incompresa", 3),
        ("specie in via d'estinzione", 3),
    };

    internal static readonly Tag PercezioneIncelAgg = new(MbebGenerator.PercezioneAgg)
    {
        ("troppo puro per questo mondo", 3),
        ("redpillato", 2),
        ("blackpillato", 2),
        ("isolato", 2),
        ("abbandonato", 2),
        ("non convenzionale", 2),
        ("immortale", 2),
        ("intoccabile", 2),
        ("eccentrico", 2),
        ("eternamente giovane", 2),
        ("invisibile", 2),
        ("infallibile", 2),
    };

    // Estende la lista CONDIVISA sotto la stessa chiave (RuntimeBuilder concatena): la vena
    // cripto dell'incel si aggiunge alle professioni comuni, non le sostituisce.
    internal static readonly Tag ProfessioniIncel = new(Professioni.M)
    {
        ("esperto in criptovalute", 3),
        ("web developer", 2),
        ("programmatore", 2),
        ("programmatore di videogiochi", 3),
        ("analista di dati", 3),
        ("analista di marketing", 3),
        ("imprenditore", 2),
        ("ingegnere del software", 3),
        ("trader di criptovalute", 3),
        ("sviluppatore di smart contract", 3),
        ("analista di mercato cripto", 3),
        ("consulente per investimenti in criptovalute", 3),
        ("amministratore di piattaforme di scambio cripto", 3),
        ("consulente per la tokenizzazione di asset", 3),
    };

    internal static readonly Tag CommentiSprezzantiGenericiIncel = new(CommentiSprezzantiGenerici)
    {
        new($"peccato non abbia ancora imparato a {MbebGenerator.Faccenda} da solo", 3),
        new($"alle {TimeSlot.Notte}, illuminato solo dal monitor mentre mangia merendine sottomarca al buio", 3),
        new($"nella sua testa c'è {Idoli}", 3),
        new($"ma in realtà è palesemente {Vibes}", 3),
        new($"la sua ultima interazione umana risale al {2019..2025}", 3),
        ("la madre gli prepara la merenda tutti i giorni", 3),
        ("e lo hanno capito tutti tranne lui", 3),
    };


    // Piccola lista per dare una variante a una frase altrimenti fissa (senza cambiarne il senso).
    internal static readonly Tag Dispositivo = new("dispositivo")
    {
        "sul pc", "sul telefono", "su un hard disk esterno", "nel cloud",
        "su una chiavetta USB", "sul PC dell'ufficio", "su un vecchio Nokia",
        "in una cartella chiamata 'documenti fiscali'", "su un floppy disk", "in un account Mega",
        "su un NAS in cantina", "dietro una password di quaranta caratteri", "su un Raspberry Pi nascosto",
        "in una nota di iCloud", "su un disco esterno in soffitta",
    };

    // ── LA MANOSFERA: quello che lo distingue dal maschio basico (voti, altezza, mascella, forum, il
    // gergo delle "pillole"). Ogni termine porta con sé la spiegazione, o il contesto che la rende ovvia:
    // chi legge non deve conoscere i forum per ridere. Due frasi per testo vengono sempre da qui
    // (CoreRequired), il resto dal Core globale (incel + mbeb). ──
    internal static readonly List<Frase> Manosfera =
    [
        new($"dice che le donne vogliono solo i chad, poi passa {3..9} ore al giorno a fissare chad su {Social.Profili}", 7),
        new($"ha speso più in corsi di seduzione che in bollette, e non ha mai visto né una ragazza né un bonifico", 6),
        new($"misura i polsi ogni mattina per controllare di non aver perso circonferenza ossea, con {OggettiStatus} sempre in mostra", 25),
        new($"ha calcolato l'angolo della sua mandibola con un goniometro cinese e lo paragona a quello dei modelli su {Social.Profili}", 35),
        new($"conserva una cartella criptata {Dispositivo} con le foto delle mani di altri uomini per fare confronti", 35),
        new($"ha comprato delle solette rialzanti da {2..5} cm su {Marketplace.Any} per sembrare più alto", 15),
        new($"ha calcolato su un foglio Excel il suo _‘valore sul mercato’_: {2..4},{1..9} su 10, arrotondato per eccesso", 25),
        new($"dà a ogni ragazza un voto da 1 a 10, e a se stesso un {6..7} _‘con il giusto taglio di capelli’_", 20),
        new($"liquida ogni consiglio, dalla palestra alla doccia, con una parola sola: _‘cope’_, cioè _‘consolazione per illusi’_", 20),
        new($"dice _‘è finita’_ ogni volta che incrocia un uomo più alto di lui, cioè {4..12} volte al giorno", 20),
        new($"passa le serate su un forum dove si chiamano tutti _‘fratello’_ e si danno i voti a vicenda dalle foto", 10),
        new($"si sente _‘oscurato’_ da chiunque gli stia accanto in foto, compreso suo {Parente.Pari.M}", 15),
        new($"fa ginnastica facciale davanti allo specchio, la lingua premuta sul palato, convinto che la mascella si scolpisca da sola", 22),
        new($"è passato dalla pillola rossa alla pillola nera: prima voleva cambiare, ora ha deciso che è tutto genetica e non serve neanche provarci", 20),
        new($"il suo piano B è trasferirsi in un paese dove _‘le donne sono ancora tradizionali’_, ma non ha il passaporto", 18),
        new($"si definisce celibe per scelta: la stessa cosa di prima, ma con più dignità", 15),
        new($"ha misurato al millimetro l'altezza di tutti i fidanzati delle sue ex compagne di classe, dalle foto su {Social.Profili}", 22),
        new($"ha {Eta.Giovane} anni e già un nome per quello che fa ogni domenica: _‘marcire a letto’_, come insegna il forum", 15),
        new($"ha pagato {20..90} euro a un sito che dà un voto al viso da una foto, e ha rifatto la foto finché il voto non è salito", 20),
        new($"chiama _‘normie’_ chiunque abbia una vita sociale, cioè tutti quelli che conosce, suo {Parente.Pari.M} compreso", 18),
        new($"ha un quaderno dove segna ogni volta che una ragazza non lo ha guardato, diviso per mese e per quartiere", 22),
        new($"sostiene che basterebbero {3..8} centimetri in più di altezza per sistemare tutto, compreso il carattere", 18),
        new($"ha cambiato {3..9} volte taglio di capelli seguendo i video su {Social.Profili}, e ogni volta ha dato la colpa al barbiere", 20),
        new($"si allena solo il collo, perché un video gli ha spiegato che _‘il collo è la prima cosa che guardano’_", 22),
        new($"risponde a ogni storia d'amore che gli raccontano con una statistica, presa da un grafico senza fonte", 18),
    ];

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"ha come guida spirituale {Idoli}, e forse ha pure pagato un suo corso", 8),
        new($"vuole una donna tradizionale che cucini, e intanto la sua cucina è un vasetto di Nutella e un cucchiaio", 7),
        new($"ha calcolato che è colpa delle donne se è single; la doccia, invece, non l'ha calcolata", 7),
        new($"si dice troppo intelligente per le ragazze della sua età, infatti {Eta.Giovane} anni e la maturità ancora da recuperare", 6),
        new($"si lamenta di essere invisibile, ma su {Social.Profili} lo hanno segnalato in {3..14}", 6),
        new($"{Professioni.M.Fissato} che odia {Hating}", 2),
        new($"odia solo {MbebGenerator.HatingGruppi}, per il resto ok, tranne {HatingPersone}", 4),
        new($"è convinto di non essere più giovane per la riproduzione, a soli {Eta.Minorenne} anni", 7),
        new($"{Professioni.M.Fissato} che non apprezza {Hating}", 3),
        new($"ha un tatuaggio _‘{Percezione}’_ fatto nello scantinato di un tizio di {City.Any}, con un errore di battitura", 25),
        new($"ha {Eta.Giovane} anni, malsopporta già {Hating} e lo dice con frasi tipo _‘{FrasiTipiche}’_", 7),
        new($"fa commenti da {DifettiSociali} su {Social.Profili}, sempre con frasi tipo _‘{FrasiTipiche}’_", 6),
        new($"fa commenti da {DifettiSociali} sul suo {Social.Profili}, da un profilo con l'avatar di un personaggio degli anime", 8),
        new($"cerca di emulare {Idoli}, comprando online {AbbigliamentoScadente} di {2..3} taglie più grandi", 25),
        new($"{MbebGenerator.DifettiCarattere} nei commenti sotto i post contro {Hating}", 3),
        new($"ha {Eta.Giovane} anni e si comporta sempre da {DifettiSociali}, dicendo cose tipo _‘{FrasiTipiche}’_", 7),
        new($"ha {Eta.Giovane} anni e una tendenza a essere {Vibes}", 4),
        new($"ha un modo distorto di vedere {Hating}: in realtà è solo {MbebGenerator.DifettiCarattere}", 4),
        new($"il perfetto ritratto di un {Eta.Giovane}enne {Vibes}", 3),
        new($"considera l'uso quotidiano del deodorante un'inutile imposizione, e secondo lui la colpa è tutta di {Hating}", 4),
        new($"la prima cosa sulla sua lista nera è: {HatingConcetti}", 4),
        new($"ha imparato da {Idoli} una cosa sola: _‘{FrasiTipiche}’_ ({CommentiSprezzantiGenerici})", 10),
        new($"non ha mai avuto successo con la {Donne}, e non sorprende: dice sempre _‘{FrasiTipiche}’_", 9),
        new($"non si è mai fidanzato: è {UnaPercezioneCitata}", 6),
        new($"nonostante i suoi {Eta.Giovane} anni è ancora {DifettiSociali}", 3),
        new($"nonostante i suoi {Eta.Giovane} anni è sempre {DifettiSociali}, e la sua frase distintiva è _‘{FrasiTipiche}’_", 10),
        new($"odia {Hating} oltre che se stesso", 3),
        new($"odia tutto ciò che riguarda {Hating} e lo dice su {Social.Profili} ({CommentiSprezzantiGenerici})", 10),
        new($"sempre e comunque {DifettiSociali}", 2),
        new($"si autodefinisce {UnaPercezioneCitata} su {Social.Profili} ({MbebGenerator.CommentiVanto})", 9),
        new($"si definisce {UnaPercezioneCitata} e su {Social.Profili} continua a dire cose tipo _‘{FrasiTipiche}’_", 6),
        new($"si definisce {UnaPercezioneCitata} ma è solo {Vibes}", 5),
        new($"si dimostra sempre {DifettiSociali} su {Social.Profili}", 4),
        new($"è {UnaPercezioneCitata} di {Eta.Giovane} anni ({CommentiSprezzantiGenerici})", 8),
        new($"si vanta su {Social.Profili} di essere {UnaPercezioneCitata} e ripete _‘{FrasiTipiche}’_", 7),
        new($"ripete a tutti _‘{FrasiTipiche}’_ con un tono da {Vibes}", 7),
        new($"si vanta su {Social.Profili} di essere {UnaPercezioneCitata} ({MbebGenerator.CommentiVanto})", 9),
        new($"{Vibes} di {Eta.Giovane} anni che su {Social.Profili} ripete sempre cose strane tipo _‘{FrasiTipiche}’_", 6),
        new($"{Vibes} di {Eta.Giovane} anni", 2),
        new($"{Professioni.M.Fissato} {DifettiSociali}", 2),
        new($"ascolta le OST dei videogiochi perché _‘la musica commerciale è in mano a chi? Esatto, {HatingPersone}!’_", 6),
        new($"ha complessi sulle dimensioni del suo pene ({CommentiSprezzantiPene})", 15),
        new($"{Eta.Giovane}enne {Vibes} che si lamenta spesso dicendo cose tipo _‘{FrasiTipiche}’_", 6),
        new($"{Eta.Giovane}enne {Vibes} che su {Social.Profili} dice _‘{FrasiTipiche}’_ ogni giorno", 6),
        new($"{Eta.Minorenne}enne che si definisce _‘{Percezione} che ha capito come gira il mondo: {FrasiTipiche}’_", 6),
        new($"su {Social.Profili} ha la bio _‘{Percezione} - {FrasiTipiche}’_", 6),
        new($"su {Social.Profili} ha la bio _‘{Percezione}’_, ed è proprio {DifettiSociali}", 6),
        new($"{Eta.Giovane}enne che su {Social.Profili} si lamenta con argomenti riassumibili in una frase: _‘{FrasiTipiche}’_", 6),
        new($"è contro {HatingConcetti}, {MbebGenerator.HatingGruppi} e, sorpresa sorpresa, {HatingPersone}!", 4),
        new($"{Vibes} di {Eta.Giovane} anni che ama dire _‘{FrasiTipiche}’_ su {Social.Profili}", 6),
        new($"si vanta di un pene lungo più di {6..12} cm ({CommentiSprezzantiPene})", 25),
        new($"ha fondato il fanclub _‘A Morte {HatingConcetti}’_, che conta {4..25} membri", 9),
        new($"ha uno strano feticcio per i piedi che peggiora quando pensa alla {Donne}, forse perché in fondo è {Vibes}", 8),
        new($"si atteggia a _‘{Percezione}’_ in pubblico, ma la sua più grande paura è {TerroriQuotidiani}", 12),
        new($"nella sua testa è un alfa intoccabile, nella realtà è terrorizzato da una cosa: {TerroriQuotidiani}", 12),
        new($"si definisce {UnaPercezioneCitata} su {Social.Profili}, eppure va nel panico al solo pensiero di {TerroriQuotidiani}", 9),
        // NB: DateRangeSlot rende già "dal … al …" per i range → il template NON premette "dal"/"durante".
        new($"ha preso un due di picche dalla {Donne} {DateRangeSlot.Estate}, giusto per rovinargli l'estate", 12),
        new($"alle {TimeSlot.Notte} controlla il cellulare ogni {2..5} minuti cercando messaggi che non arriveranno mai", 12),
        new($"un {Parente.M} l'ha disconosciuto {DateRangeSlot.Lavorativi}, troppo tardi per rimediare", 9),

        .. Manosfera,
    ];
}
