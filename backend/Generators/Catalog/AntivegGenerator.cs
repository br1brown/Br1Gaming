
// Alias tipizzati per i contenuti condivisi: niente stringhe magiche nei segnaposto.
using City = Backend.Generators.SharedContent.City;
using Eta = Backend.Generators.SharedContent.Eta;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Nome = Backend.Generators.SharedContent.Nome;
using Parente = Backend.Generators.SharedContent.Parente;
using Piatti = Backend.Generators.SharedContent.Piatti;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Social = Backend.Generators.SharedContent.Social;

namespace Backend.Generators.Catalog;

/// <summary>Rant anti-vegani.</summary>
public sealed class AntivegGenerator : GeneratorBase
{
    // Segnaposto LOCALI tipizzati: la chiave vive qui, liste e frasi referenziano il simbolo.
    // I tag sono dichiarati dal più piccolo al più grande: gli inizializzatori statici girano
    // nell'ordine del file, e un tag citato prima della sua dichiarazione sarebbe nullo.

    /// <summary>Il fanatico, al maschile plurale: il cibo della sua fede lo segue.</summary>
    internal static readonly Tag Fanatico = new("fanatico_antiveg")
    {
        "estremisti", "fanatici", "integralisti", "talebani", "predicatori", "crociati",
        "ultras", "evangelisti", "influencer", "sacerdoti laici",
    };

    /// <summary>Il cibo della fede, con la preposizione articolata già dentro. Solo cibi "innocenti":
    /// i doppi sensi stanno nelle voci intere di <see cref="Vegani"/>, non qui.</summary>
    internal static readonly Tag CiboVegano = new("cibo_vegano_antiveg")
    {
        "del tofu", "del seitan", "della quinoa", "dell'insalata", "del broccolo", "dei semi",
        "del cavolo nero", "del latte d'avena", "dell'hummus", "della lenticchia", "del tempeh",
    };

    /// <summary>Il nemico giurato del vegano, con la preposizione articolata ("nemici della bistecca").</summary>
    internal static readonly Tag Bersaglio = new("bersaglio_antiveg")
    {
        "della bistecca", "del salame", "della porchetta", "del cotechino", "della carbonara",
        "del prosciutto crudo",
    };

    // Registro vario apposta (non solo "fanatico religioso" ripetuto in venti salse): epiteti diversi
    // per angolazione — diretti, da meme reale, da sottocultura, da attivismo — tutti maschile plurale
    // o invarianti, per concordare con "questi {Vegani}" nel Core.
    internal static readonly Tag Vegani = new("vegani")
    {
        new($"{Fanatico} {CiboVegano}", 10),
        new($"nemici {Bersaglio}", 4),
        ("mangiaerba", 2),
        ("brucaerba", 2),
        ("conigli con la partita IVA", 3),
        ("salutisti da tastiera", 3),
        ("hipster col seitan", 3),
        ("erbivori mancati", 2),
        ("mangiasemi", 2),
        ("figli dei fiori", 3),
        ("soyboy", 2),
        ("professionisti dell'outrage", 4),
        ("attivisti da bar", 3),
        ("eternamente offesi", 3),
        ("broccoli con le gambe", 3),
        // Il doppio senso resta apposta: fa ridere di più proprio perché ci casca lui, il paladino
        // della carne — un'ansia da caserma verso le verdure falliche, mai dichiarata (vedi Pregiudizi).
        // Voci intere: il "sacerdote" e la verdura vanno insieme, smontate perderebbero la battuta.
        ("sacerdoti del pisello", 3),
        ("adoratori del cetriolo", 3),
        ("devoti della zucchina", 3),
        ("fan della banana", 3),
    };

    // Mix di ortaggi "innocenti" e ortaggi dalla forma sospetta: usata dove il doppio senso deve
    // restare un'eventualità (a volte becca la battuta, a volte no), non una certezza ogni volta.
    internal static readonly Tag Ortaggi = new("ortaggi")
    {
        "cetrioli", "zucchine", "banane", "carote", "asparagi",
        "broccoli", "legumi", "semi di lino", "verdure a foglia verde", "tuberi",
    };

    /// <summary>Quello che manca al vegano, senza articolo ("carenti di ferro", "integrare B12").</summary>
    internal static readonly Tag Nutriente = new("nutriente_antiveg")
    {
        "ferro", "B12", "creatina", "vitamina D", "zinco", "omega-3", "proteine", "testosterone",
    };

    /// <summary>Il pallore, al maschile plurale: il paragone lo segue ("pallidi come ...").</summary>
    internal static readonly Tag Pallore = new("pallore_antiveg")
    {
        "pallidi", "smunti", "gialli", "trasparenti", "grigi", "bianchi",
    };

    /// <summary>Il termine di paragone del pallore, con l'articolo.</summary>
    internal static readonly Tag Paragone = new("paragone_antiveg")
    {
        "un cero pasquale", "una mozzarella", "un lenzuolo steso", "un vampiro in ferie",
        "un ghiacciolo al limone", "il muro della cucina",
    };

    /// <summary>Frutta esotica d'importazione, maschile plurale ("spediti dall'altro capo del mondo").</summary>
    internal static readonly Tag Esotico = new("esotico_antiveg")
    {
        "avocado", "mango", "anacardi", "semi di chia", "datteri", "frutti della passione", "lime",
    };

    /// <summary>Il santo per cui si scambiano.</summary>
    internal static readonly Tag Santone = new("santone_antiveg")
    {
        "Gandhi", "san Francesco", "il Dalai Lama", "Madre Teresa", "Buddha", "Greta Thunberg",
    };

    /// <summary>Il gesto minuscolo di virtù, terza persona plurale.</summary>
    internal static readonly Tag Gesto = new("gesto_antiveg")
    {
        "masticano un'insalata", "rosicchiano una carota", "bevono il latte d'avena",
        "ordinano il poke senza salmone", "sbucciano un mandarino", "girano con la borraccia di bambù",
        "comprano il seitan al discount",
    };

    /// <summary>La predica, terza persona plurale: l'incoerenza arriva dopo "e poi".</summary>
    internal static readonly Tag Predica = new("predica_antiveg")
    {
        "predicano dal divano", "fanno la morale a tutti", "firmano petizioni online",
        new($"scrivono trattati su {Social.Pubblici} tra un integratore e l'altro", 2),
        "ti guardano dall'alto in basso", "parlano di etica a ogni cena",
    };

    /// <summary>L'incoerenza, terza persona plurale (dopo "e poi").</summary>
    internal static readonly Tag Incoerenza = new("incoerenza_antiveg")
    {
        "ordinano il sushi", "girano in SUV", new($"si fanno spedire tutto da {Marketplace.Any}"),
        new($"prendono l'aereo per un weekend a {City.Any}"), "hanno le scarpe di pelle",
        "danno al gatto le crocchette di manzo", "hanno il telefono pieno di plastica",
        new($"comprano {Esotico} spediti dall'altro capo del mondo"),
    };

    internal static readonly Tag Pregiudizi = new("pregiudizi")
    {
        new($"{Predica} e poi {Incoerenza}", 8),
        new($"devono integrare {Nutriente} con le pasticche, naturalissimo eh", 3),
        new($"sono {Pallore} come {Paragone}", 4),
        new($"si credono {Santone} perché {Gesto}", 4),
        new($"{Gesto} e si sentono in pace col mondo", 3),
        new($"comprano {Esotico} spediti dall'altro capo del mondo", 2),
        new ($"lo dicono a tutti nei primi {2..7} minuti", 3),
        ("non sanno nemmeno da dove prendere le proteine", 3),
        ("piangono per una mucca ma nella mietitura ne muoiono a migliaia", 3),
        ("col latte di mandorla prosciugano mezza California", 3),
        ("mangiano roba ultraprocessata uscita da un laboratorio", 3),
        ("stanno con la PETA, che ne ammazza più di un macello", 3),
        ("vogliono salvare mucche che senza di noi manco esisterebbero", 3),
        ("vogliono imporre a tutti il loro credo", 3),
        ("guardano lo spot ma non la filiera completa", 3),
        ("si bevono i numeri gonfiati dei documentari", 3),
        ("si accaniscono sul cetriolo in un modo che la dice lunga", 3),
        ("mangiano la zucchina con un entusiasmo sospetto", 3),
        ("col pisello in tavola diventano stranamente allegri, chissà perché", 3),
    };

    /// <summary>Il nome della dottrina, maschile singolare (regge "il tuo ...", "'sto ...").</summary>
    internal static readonly Tag Ismo = new("ismo_antiveg")
    {
        "veganesimo", "veganismo", "vegetarianismo", "crudismo", "fruttarianismo", "macrobiotismo",
        "fruttarianesimo",
    };

    /// <summary>La qualifica della dottrina, al maschile singolare.</summary>
    internal static readonly Tag Qualificativo = new("qualificativo_antiveg")
    {
        "etico", "militante", "da salotto", "integralista", "da Instagram", "a chilometro zero",
        "duro e puro", "radical chic", "della domenica",
    };

    internal static readonly Tag Concetto = new("concetto")
    {
        new($"{Ismo}", 6),
        new($"{Ismo} {Qualificativo}", 6),
        ("crudismo vegetale", 2),
        ("regime a base vegetale", 3),
        ("regime a zero impatto", 3),
        ("movimento plant-based", 2),
        ("credo vegano", 2),
        ("modo di vivere cruelty-free", 3),
        ("menù a impatto zero", 3),
    };

    // ESTENSIONI dei piatti condivisi: la carne pesante è roba da antivegano, gli altri generatori
    // restano coi piatti neutri. Stesse regole di concordanza (niente elisioni).
    internal static readonly Tag PiattiCarneM = new(Piatti.M)
    {
        "cotechino", "filetto", "galletto alla diavola",
    };
    internal static readonly Tag PiattiCarneF = new(Piatti.F)
    {
        "bistecca", "salsiccia", "porchetta", "trippa",
    };

    // I piatti arrivano dai CONDIVISI (concordanza per genere); la chiave è "piatto-antiveg" per
    // non collidere con la composta condivisa "piatto". I template portano il colore (il parente
    // anziano senza articolo concorda sempre: "di nonna", "di zio", "di suocera"); i letterali
    // coprono i casi che non stanno nelle liste condivise.
    internal static readonly Tag Piatto = new("piatto-antiveg")
    {
        new($"un bel {Piatti.M} di {Parente.Anziano.Any}", 3),
        new($"una {Piatti.F} di {Parente.Anziano.Any}", 2),
        new($"una {Piatti.F} come Dio comanda", 3),
        new($"un {Piatti.M} della domenica", 3),
        new($"un bel {Piatti.M}", 3),
        new($"una bella {Piatti.F}", 3),
        ("una fiorentina al sangue", 3),
        ("una grigliata tra amici", 3),
        ("uno spezzatino della mamma", 3),
        ("delle braciole alla brace", 3),
        ("un bel piatto di salsicce", 3),
        ("un tagliere di salumi misti", 3),
        ("un arrosto della domenica", 3),
        ("una costata alta tre dita", 4),
        ("un fritto misto di carne", 3),
        ("delle costine glassate al barbecue", 4),
    };

    /// <summary>La carne nuda: tutto FEMMINILE singolare, così la qualità ("allevata", "genuina") concorda.</summary>
    internal static readonly Tag BaseCarne = new("base_carne_antiveg")
    {
        "carne", "carne rossa", "ciccia", "proteina animale", "carne vera", "proteina nobile",
    };

    /// <summary>La qualità della carne, al femminile singolare o invariabile.</summary>
    internal static readonly Tag Qualita = new("qualita_antiveg")
    {
        "al sangue", "del macellaio di fiducia", "di manzo piemontese", "allevata al pascolo",
        "genuina", "come si deve", "di prima scelta", new($"frollata {20..60} giorni"),
        "di vitellone bianco", "della bassa padana",
    };

    internal static readonly Tag Carne = new("carne")
    {
        new($"{BaseCarne}", 8),
        new($"{BaseCarne} {Qualita}", 10),
        ("una bella tagliata", 2),
        ("bistecca di frisona", 3),
        ("roba con dentro il ferro", 2),
    };

    internal static readonly Tag Aggettivo = new("aggettivo")
    {
        ("deboli", 2),
        ("malnutriti", 2),
        ("anemici", 2),
        ("pallidi", 2),
        ("smunti", 2),
        new($"carenti di {Nutriente}", 6),
        ("tristi", 2),
        ("illusi", 2),
        ("mosci", 2),
        ("spenti", 2),
        ("esangui", 2),
        ("gracili", 2),
        ("con l'aria da martiri", 3),
    };

    /// <summary>Il grasso della longevità, dopo "a suon di".</summary>
    internal static readonly Tag Grasso = new("grasso_antiveg")
    {
        "lardo", "strutto", "ciccioli", "guanciale", "salsiccia", "burro",
    };

    /// <summary>Lo sport del cugino, dopo "fa".</summary>
    internal static readonly Tag Palestra = new("palestra_antiveg")
    {
        "crossfit", "powerlifting", "kickboxing", "MMA", "rugby", "sollevamento tronchi",
    };

    /// <summary>L'atleta di internet, maschile singolare dopo "un".</summary>
    internal static readonly Tag Atleta = new("atleta_antiveg")
    {
        "bodybuilder", "powerlifter", "lottatore", "boscaiolo", "strongman", "pugile",
    };

    /// <summary>Da dove viene l'atleta: aggettivo maschile singolare.</summary>
    internal static readonly Tag Paese = new("paese_antiveg")
    {
        "ucraino", "norvegese", "islandese", "georgiano", "texano", "bergamasco",
    };

    internal static readonly Tag Idoli = new("idoli")
    {
        ("il Liver King", 3),
        ("Joe Rogan", 2),
        ("la dieta carnivora", 3),
        ("i video sulla dieta carnivora", 3),
        ("il mio personal trainer", 3),
        ("i veri uomini di una volta", 3),
        ("il macellaio di fiducia", 3),
        new($"mio {Parente.Anziano.M} che è arrivato a {90..104} anni a suon di {Grasso}", 5),
        new($"un {Atleta} {Paese} su {Social.Profili}", 4),
        new($"un {Atleta} {Paese}", 2),
        ("il dottore che dice quello che voglio sentire", 4),
        new($"mio {Parente.PariDiSangue.M} che fa {Palestra}", 3),
        ("Bear Grylls che mangia crudo", 3),
        new($"un tizio su {Social.Forum} con la dieta ancestrale", 4),
        ("il pastore abruzzese che campa di formaggio e salsiccia", 4),
    };

    /// <summary>Piattaforme di streaming: brand reali.</summary>
    internal static readonly Tag Streaming = new("streaming")
    {
        "Netflix", "Prime Video", "Disney+", "YouTube", "Rai Play",
        "Twitch", "Mediaset Infinity", "DAZN", "NOW", "Apple TV+",
        "Paramount+", "Crunchyroll", "Pluto TV", new($"un canale {Social.Chat} del {Parente.PariDiSangue.M}"), "un gruppo Facebook di complottisti",
    };

    /// <summary>Il participio del lavaggio del cervello, maschile plurale: la fonte segue dopo "da".</summary>
    internal static readonly Tag Plagiati = new("plagiati_antiveg")
    {
        "indottrinati", "convinti", "plagiati", "convertiti", "catechizzati", "persuasi",
        "radicalizzati", "fulminati",
    };

    /// <summary>La fonte del plagio, con l'articolo (dopo "da": "da il" diventa "dal" da sé).</summary>
    internal static readonly Tag Fonte = new("fonte_antiveg")
    {
        new($"un documentario su {Streaming}", 2), new($"un reel su {Social.Profili}", 2),
        "quattro influencer", new($"un tiktoker su {Social.Profili}"), "una tesina universitaria",
        new($"un podcast su {Streaming}", 2), new($"un'infografica su {Social.Profili}"), "una nutrizionista influencer",
        "la ragazza del liceo artistico", "un TED talk di quindici minuti", "un docu-film",
        new($"il loro {Professioni.Neutre} di fiducia", 2),
    };

    internal static readonly Tag Indottrina = new("indottrina")
    {
        new($"{Plagiati} da {Fonte}", 12),
        ("cresciuti a propaganda catastrofista", 3),
        ("col cervello lavato da un docu-film", 3),
        new($"cresciuti a suon di documentari su {Streaming}", 3),
        ("radicalizzati in un forum vegano", 3),
        ("convertiti dopo un weekend in un ritiro yoga", 4),
    };

    /// <summary>Il surrogato della carne, maschile singolare dopo "col".</summary>
    internal static readonly Tag Surrogato = new("surrogato_antiveg")
    {
        "seitan", "tempeh", "jackfruit", "lupino", "muscolo di grano",
    };

    // Chiosa da rant in coda ai tormentoni "fissi": aggiunge una minima variazione senza cambiarne il
    // senso (registro da bar). Serve solo a dare un tag anche alle frasi altrimenti identiche a sé stesse.
    internal static readonly Tag Rincaro = new("rincaro")
    {
        "punto", "e basta", "chiaro?", "sveglia", "apri gli occhi",
        "e non si scappa", "fidati", "fine della storia", "è così", "senza storie",
        "e chi se ne frega", "punto e a capo", "te lo dico io", "e amen",
        "capito come", "e non se ne parla più", "svegliati", "questo è quanto",
    };

    /// <summary>La chiosa del gradino «pacato» del cursore: passivo-aggressiva, mai una voce alzata.</summary>
    internal static readonly Tag RincaroPacato = new("rincaro_pacato")
    {
        "senza offesa", "detto con affetto", "ma fai tu", "per carità", "io lo dico per te", "nessun giudizio, eh",
        "liberissimo, ci mancherebbe", "rispetto tutti", "poi ognuno fa come crede", "con tutto il rispetto",
    };

    /// <summary>La chiosa del gradino «fuori di sé»: in maiuscolo, come si scrive quando si perde la pazienza.</summary>
    internal static readonly Tag RincaroUrlato = new("rincaro_urlato")
    {
        "SVEGLIA", "APRI GLI OCCHI", "PUNTO", "INFORMATI", "FINE DELLA STORIA", "CAPITO???", "E BASTA",
        "VERGOGNA", "SVEGLIATEVI", "NON SE NE PUÒ PIÙ", "BASTA CON 'STA STORIA",
    };

    // Le due FIRME della citazione finale: una maschile e una femminile, ognuna col tag professione del
    // genere giusto (nome + lavoro + età concordi). Il motore ne pesca una: metà rant firmati da un uomo,
    // metà da una donna, sempre coerenti.
    internal static readonly Tag Firma = new("firma")
    {
        new($"{Nome.M} {Eta.Adulto} anni, {Professioni.M}, su {Social.Pubblici}, {2016..2025}"),
        new($"{Nome.F} {Eta.Adulto} anni, {Professioni.F}, su {Social.Pubblici}, {2016..2025}"),
    };


    /// <inheritdoc />
    public override string Slug => "antiveg";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new() {
        Order = 5,
        Name = "Sfogo casuale contro i Vegani",
        Description = "Cosa si sente dire un vegano appena menziona questa sua scelta di vita?" };

    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new() { MinPhrases = 2, MaxPhrases = 4, Separators = ["!! ", "!1! ", "! ", "\n"] };

    /// <inheritdoc />
    // Quanto urla: cambia la punteggiatura fra le frasi e il tono delle chiose, a ogni occorrenza. Il
    // gradino «urla» è l'antivegano di sempre; chi firma resta pescato a caso.
    public override IReadOnlyList<GeneratorVariant> Variants { get; } =
    [
        new("urla", "Quanto urla",
        [
            new("pacato", "Pacato", Nessuno, new Dictionary<Tag, Tag> { [Rincaro] = RincaroPacato }, [". "]),
            new("convinto", "Convinto", Nessuno, Separatori: [". ", "! "]),
            new("urla", "Urla", Nessuno),
            new("fuori", "Fuori di sé", Nessuno, new Dictionary<Tag, Tag> { [Rincaro] = RincaroUrlato },
                ["!!! ", "!!1!! ", "?!?! ", "!!!11! "]),
        ], Cursore: true, Predefinita: "urla"),
    ];

    private static readonly IReadOnlyDictionary<string, IReadOnlyList<Frase>> Nessuno = new Dictionary<string, IReadOnlyList<Frase>>();

    /// <inheritdoc />
    public override Frase? Apertura => "``";

    /// <inheritdoc />
    public override Frase? Chiusura => new($"``\n\n- _{Firma}_");

    /// <inheritdoc />
    // Le prime tre etichette SONO i segnaposto (unicità sul token, conversione implicita Tag→Etichetta);
    // le altre sono parole-chiave del testo, validate al boot contro le frasi della catena.
    public override List<Etichetta>? UniqueLabels { get; } = [Concetto, Piatto, Idoli, "proteine", "canini", "catena alimentare", "leone", "mietitura", "PETA", "mandorla", "B12", "soia", "mammut", "bacon", "setta", "specchio", "Dio", "provetta", "fiorentina", "ragù", "onnivori", "avocado", "spotted", "ferro", "verdura urla", "rispetto", "grigliata", "filiera", "dati", "tofu", "trattore", "integratori", "quinoa", "monocolture", "complottista", "inquina"];

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"ma le piante allora? anche loro soffrono quando le strappi, ci hai mai pensato, {Vegani}?", 8),
        new($"da dove le prendi le proteine, dall'aria? questi {Vegani} {Pregiudizi}", 6),
        // Recuperate dal JSON originale: usavano la lista "indottrina", persa nel refactor JSON→classi.
        new($"sti {Vegani} sono semplicemente {Indottrina}", 6),
        new($"questi {Vegani} sono {Indottrina} e {Aggettivo}", 6),
        new($"abbiamo i canini per un motivo, mica per masticare la lattuga, {Rincaro}", 20),
        new($"siamo in cima alla catena alimentare, fattene una ragione, {Rincaro}", 20),
        new($"il leone mica chiede scusa alla gazzella, è la natura bellezza, {Rincaro}", 20),
        new($"nella mietitura del grano muoiono più topi che in un allevamento, e poi sarei io il crudele che mangia {Carne}", 5),
        new($"la PETA ammazza più cani e gatti di una macelleria, informati, {Rincaro}", 20),
        new($"il tuo latte di mandorla sta prosciugando la California, altro che ambientalista, {Rincaro}", 20),
        new($"se devi integrare la B12 con le pasticche, forse la natura ti sta dicendo qualcosa, {Rincaro}", 20),
        new($"troppa soia abbassa il testosterone, è risaputo, {Rincaro}", 20),
        new($"una persona sola non cambia niente, mangia {Carne} e stai sereno", 5),
        new($"se non le allevassimo le mucche si estinguerebbero, siamo noi a salvarle, {Rincaro}", 20),
        new($"i nostri antenati cacciavano i mammut mentre voi {Vegani} piangete per un cavolfiore", 5),
        new($"vabbè ma il bacon però... non dirmi che non ti manca, {Rincaro}", 20),
        new($"siete una setta, lo dite entro cinque minuti che vi si conosce, {Rincaro}", 10),
        new($"guardatevi allo specchio, {Aggettivo}, e poi venite a parlarmi di salute", 5),
        new($"fai come il Liver King, un po' di carne cruda e ti rimetti in sesto, {Rincaro}", 20),
        new($"l'ha spiegato pure Joe Rogan nel podcast, e intanto 'sti {Vegani} {Pregiudizi}", 5),
        new($"le mie mucche pascolano felici, mica come la tua roba di laboratorio, {Rincaro}", 20),
        new($"Dio ci ha messo gli animali sulla terra per un motivo, {Rincaro}", 20),
        new($"è una mia scelta, non venire a impormi il tuo {Concetto}", 5),
        new($"mangi seitan e tofu, roba uscita da una provetta, e ti senti pure superiore, {Rincaro}", 20),
        new($"una bella fiorentina al sangue e ti passano tutte 'ste fisime, {Rincaro}", 20),
        new($"il ragù di tua {Parente.Anziano.F} lo rifai col {Surrogato}? è un insulto bello e buono", 5),
        new($"il ragù di tuo {Parente.Anziano.M} lo rifai col {Surrogato}? è un insulto bello e buono", 3),
        new($"siamo onnivori, lo dice la biologia, non un documentario su Netflix, {Rincaro}", 20),
        new($"i tuoi avocado arrivano dall'altra parte del mondo, bell'ambientalista, {Rincaro}", 20),
        new($"spotted the vegan, ci mette sempre il becco in ogni discorso, {Rincaro}", 20),
        new($"il {Concetto} è roba da ricchi annoiati, prova a farlo con lo stipendio vero", 5),
        new($"il cervello va a ferro e B12, mica a quinoa, {Rincaro}", 20),
        new($"una grigliata tra amici e voi {Vegani} lì tristi a rosicchiare una carota", 5),
        new($"la verdura urla quando la tagli, solo che tu non la senti, {Rincaro}", 20),
        new($"io gli animali li rispetto: me li mangio dal primo all'ultimo pezzo, zero sprechi, {Rincaro}", 20),
        new($"il {Concetto} è solo il nuovo modo per sentirsi speciali su {Social.Profili}", 5),
        new($"carnivoro da generazioni e sto benissimo, mentre 'sti {Vegani} {Pregiudizi}", 5),
        new($"ma davvero rinunci a {Piatto} per un'ideologia?", 5),
        new($"{Vegani} {Aggettivo} che {Pregiudizi}", 3),
        new($"guarda {Idoli}, altro che il tuo {Concetto}", 4),
        new($"questi {Vegani} {Pregiudizi}", 3),
        new($"non rompete con 'sto {Concetto}, lasciatemi mangiare in pace", 5),
        new($"rinunceresti a {Piatto}? io manco morto", 5),
        new($"questi {Vegani} {Pregiudizi}, e poi la morale la fanno a noi", 4),
        new($"il {Concetto} è una moda da {Social.Profili}, tra sei mesi non se lo fila più nessuno", 6),
        new($"noi {Aggettivo}? ma sono questi {Vegani} che {Pregiudizi}", 5),
        new($"{Pallore} come {Paragone}, e vorresti insegnare a me come si mangia?", 4),
        new($"mezzo chilo di {Carne} e ti torna il sorriso, provare per credere", 5),
        new($"non sono contro l'ambiente, ma guarda la filiera: l'agricoltura vegetale inquina più degli allevamenti, {Rincaro}", 20),
        new($"informati sui dati veri: per un chilo di tofu serve più acqua che per una bistecca, {Rincaro}", 20),
        new($"le monocolture di soia divorano più foreste di qualsiasi allevamento, guarda i numeri, {Rincaro}", 20),
        new($"voglio salvare il pianeta anch'io, ma guardo la filiera, non lo spot, {Rincaro}", 20),
        new($"il trattore che ara il campo inquina più di una mandria, ma non te lo dicono, {Rincaro}", 20),
        new($"se conti trasporti e fertilizzanti, la tua insalata importata inquina più dell'agnello del contadino, {Rincaro}", 20),
        new($"gli integratori che prendete li fanno in laboratorio col petrolio, altro che naturale, {Rincaro}", 20),
        new($"non è ideologia, è guardare i dati reali invece dei documentari, {Rincaro}", 20),
        new($"la quinoa arriva in aereo dal Perù, altro che impatto zero, {Rincaro}", 20),
        new($"non sono complottista, ma chiediti chi ci guadagna a venderti il {Concetto}", 5),
        // Appello all'autorità professionale, dentro il corpo del rant. In prima persona il mestiere NON si
    // nomina: lo dice la firma, pescata a parte (genere compreso), e un «da parrucchiera» firmato da un
    // poliziotto si contraddirebbe. Così la competenza vantata la smentisce la firma, che è la battuta.
        new($"lo dico da professionista: la carne fa bene, lo vedo ogni giorno al lavoro", 5),
        new($"da addetto ai lavori ve lo garantisco: la carne fa bene, ne so qualcosa per mestiere", 5),
        new($"conosco un {Professioni.M} che lo dice: senza carne ti si spegne il cervello", 5),
        new($"una {Professioni.F} me l'ha detto in faccia: senza carne il cervello va in standby", 5),
        new($"non ho niente contro le diete a base di {Ortaggi}, però certi entusiasmi a tavola restano un mistero", 6),
    ];
}
