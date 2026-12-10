using static Backend.Generators.SharedContent;
using City = Backend.Generators.SharedContent.City;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Social = Backend.Generators.SharedContent.Social;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;

namespace Backend.Generators.Catalog;

/// <summary>
/// Generatore di complotti e cospirazioni su scala globale.
/// Integra le assurdità giganti direttamente nel core e massimizza l'uso
/// di Range numerici, TimeSlot e DateRangeSlot per una generazione fluida e iper-dettagliata.
/// </summary>
/// <remarks>
/// Le liste grandi (vettori, sostanze, luoghi, effetti, eventi, prove, scopi) sono composte da pezzi
/// piccoli che si ricombinano: l'apparecchio e la sua manomissione, l'ordigno e il principio fisico,
/// il documento e la sua provenienza, il verbo e il bersaglio. Le regole che tengono insieme gli
/// incastri: i complementi aggiunti in coda sono INVARIABILI (niente participi da accordare), gli
/// apparecchi, i sensori e le catastrofi sono tutti al PLURALE con l'articolo, i documenti tutti al
/// MASCHILE singolare (così "trapelato", "rubato", "recuperato" concordano sempre).
/// I tag sono dichiarati dal più piccolo al più grande: gli inizializzatori statici girano
/// nell'ordine del file, e un tag citato prima della sua dichiarazione sarebbe nullo.
/// </remarks>
public sealed class ComplottoGenerator : GeneratorBase
{
    // ── 1. I MANDANTI (CATTIVI) ──────────────────────────────────────────────────────
    internal static readonly Tag Aziende = new("aziende")
    {
        "BlackRock", "Vanguard", "Pfizer", "Moderna", "Monsanto", "Bayer",
        "Google", "Meta", "Amazon", "Nestlé", "Apple", "Microsoft", "Palantir",
        "Lockheed Martin", "OpenAI", "Neuralink", "Darpa", "Tencent", "Tinder"
    };

    internal static readonly Tag Personalita = new("personalita")
    {
        "Bill Gates", "Mark Zuckerberg", "Elon Musk", "Jeff Bezos", "Sam Altman",
        "George Soros", "Jacob Rothschild", "David Rockefeller", "Warren Buffett",
        "Christine Lagarde", "Anthony Fauci", "Mario Draghi", "Hillary Clinton",
        "il presidente francese", "Re Carlo", "il Papa", "Henry Kissinger",
        "J. K. Rowling", "Licio Gelli", "il Papa nero", "l’eminenza grigia",
        "Roberto da Crema",
        // I volti della TV vengono dalla lista condivisa: un burattinaio qualunque, scelto fra tanti.
        new($"{Vip.Any}", 3),
        "il clone di Elvis", "JFK Jr. (ancora vivo)", "Yuval Noah Harari",
        "Peter Thiel", "Marina Abramović"
    };

    internal static readonly Tag Istituzioni = new("istituzioni")
    {
        "l'OMS", "la NATO", "il WEF", "l'ONU", "la Banca Centrale Europea",
        "il Fondo Monetario Internazionale", "la NASA", "il CERN di Ginevra",
        "il Pentagono", "la CIA", "il KGB", "il Mossad", "l'Agenzia Spaziale Europea",
        "il Club Bilderberg", "il Deep State", "la Federal Reserve", "l'Area 51",
        "la Commissione Europea"
    };

    internal static readonly Tag Entita = new("entita")
    {
        "i Watchers", "i Nephilim", "gli Elohim", "gli Atlantidei", "i Lemuriani",
        "gli Antichi dell'Abisso", "i Primigeni", "i Naga", "gli Illuminati", "i Massoni",
        new($"i seguaci della Loggia P{1..4}"), "i Templari", "i Rosacroce",
        "i Cavalieri di Malta", "i Bavaresi", "la Mano Nera", "i Savi di Sion",
        "il Priorato di Sion", "i satanisti", "i Gesuiti", "i Rettiliani",
        new($"gli alieni Grigi alti {2..4} metri"), "le entità gnostiche", "i parassiti astrali",
        new($"i demoni di {3..6}ª densità"), "i vampiri psichici", "gli gnomi di Zurigo",
        "gli Uomini in Nero", "i transumanisti", "i cloni senza anima"
    };

    internal static readonly Tag Cattivi = Tag.Unione("cattivi",
        Aziende, Personalita, Istituzioni, Entita);

    /// <summary>Il ruolo del mandante nell'ombra, dopo "con {Cattivi}": invariabile, regge con tutti.</summary>
    internal static readonly Tag Ombra = new("ombra_complotto")
    {
        ("alla regia", 3), ("dietro le quinte", 3), ("ai comandi", 2), ("in cabina di regia", 2),
        ("a muovere i fili", 3), ("a tirare le fila", 2), ("a firmare i bonifici", 2),
        ("a dettare i tempi", 2), ("a coprire tutto", 2),
    };

    /// <summary>"con la CIA dietro le quinte": il mandante e il suo ruolo, la coda più ripetuta del Core.</summary>
    internal static readonly Tag Regia = new("cattivi_regia")
    {
        new($"con {Cattivi} {Ombra}"),
    };

    // ── 2. IL MEZZO (VETTORI) ────────────────────────────────────────────────────────

    /// <summary>Apparecchi di casa: tutti al PLURALE con l'articolo ("trasmettono", "sono").</summary>
    internal static readonly Tag Apparecchio = new("apparecchio_complotto")
    {
        "i router domestici", "le telecamere ZTL", "i bancomat contactless", "i termostati intelligenti",
        "le lampadine a LED", "i contatori smart", "le smart TV", "gli assistenti vocali",
        "le casse Bluetooth", "gli spazzolini elettrici", "le friggitrici ad aria",
        "i frigoriferi connessi", "i monopattini a noleggio", "le cuffiette wireless",
    };

    /// <summary>Cosa c'è di storto nell'apparecchio: complemento INVARIABILE, regge con ogni genere.</summary>
    internal static readonly Tag Manomissione = new("manomissione_complotto")
    {
        new($"in ascolto sulle frequenze di {Aziende}", 3), "con un firmware aggiornato di notte",
        "con un chip in più che nessuno ha chiesto", "con un secondo microfono nel retro",
        "con la lucina che lampeggia senza motivo", new($"con un aggiornamento firmato {Aziende}"),
        "a frequenza modulata segreta", new($"con la spia che si accende alle {TimeSlot.Notte}"),
    };

    /// <summary>L'ordigno, al plurale con l'articolo: il principio fisico lo segue.</summary>
    internal static readonly Tag Ordigno = new("ordigno_complotto")
    {
        "le armi", "i cannoni", "i trasmettitori", "le antenne", "i droni", "i proiettori",
        "i ripetitori", "le piattaforme sottomarine", "i satelliti militari", "i radar Doppler",
    };

    /// <summary>Il principio pseudoscientifico dell'ordigno: "a ...", invariabile.</summary>
    internal static readonly Tag Principio = new("principio_complotto")
    {
        "a impulsi elettromagnetici", "a onde scalari", "a risonanza acustica", "a bassa frequenza ELF",
        "a ultrasuoni", "a plasma freddo", "a microonde direzionali", "a energia orgonica",
        "a dispersione nanometrica", "a frequenza Schumann invertita",
    };

    /// <summary>Il sensore spia, al plurale con l'articolo.</summary>
    internal static readonly Tag Sensore = new("sensore_complotto")
    {
        "i microfoni ambientali", "i sensori biometrici", "i tracciatori GPS microscopici",
        "gli scanner a raggi X", "i lettori di onde cerebrali", "i nanochip", "le microcamere",
    };

    /// <summary>Dove è nascosto il sensore, con la preposizione dentro.</summary>
    internal static readonly Tag Nascondiglio = new("nascondiglio_complotto")
    {
        "nelle otturazioni dei denti", "nei tappi delle bottiglie", "sotto la pelle",
        "nelle bustine di zucchero del bar", "nei bottoni delle giacche", "nel collare del cane",
        "nelle gomme da masticare", "nelle etichette dei vestiti", "nei pannolini",
    };

    /// <summary>Roba che si mangia, si beve o si usa ogni giorno, con l'articolo.</summary>
    internal static readonly Tag Consumo = new("consumo_complotto")
    {
        "l'acqua potabile", "la carne sintetica", "i farmaci da banco", "il dentifricio al fluoro",
        "l'aria condizionata dei centri commerciali", "i tessuti sintetici del fast fashion",
        "le sementi OGM", "i vaccini antinfluenzali", "il sale iodato", "le merendine confezionate",
        "il latte senza lattosio", "lo shampoo antiforfora",
    };

    internal static readonly Tag Vettori = new("vettori")
    {
        // le grandi infrastrutture: nomi propri e voci intere, stanno da sole
        "Starlink", new($"il {5..6}G"), new($"il Wi-Fi {6..7}E"), "PRISM", "HAARP", "la blockchain",
        "la geoingegneria", "i cavi sottomarini transatlantici", "i tralicci dell'alta tensione",
        new($"un network di {50..500} satelliti a specchi termici"), "i laser orbitali",
        "le nubi artificiali conduttive", "i proiettori di false realtà olografiche",
        new($"le scie chimiche rilasciate a bassa quota verso le {TimeSlot.Mattina}"),
        new($"il cloud seeding segreto sopra {City.Any}"),
        new($"i microfoni subdermici inalabili di {2..3} nanometri"),
        // composti: apparecchio + manomissione, ordigno + principio, sensore + nascondiglio, consumo + marchio
        new($"{Apparecchio}", 3),
        new($"{Apparecchio} {Manomissione}", 5),
        new($"{Ordigno} {Principio}", 6),
        new($"{Sensore} {Nascondiglio}", 4),
        new($"{Consumo}", 3),
        new($"{Consumo} col marchio di {Aziende}", 3),
    };

    // ── 3. L'AGENTE (SOSTANZE) ───────────────────────────────────────────────────────

    /// <summary>La sostanza nuda, senza articolo ("di grafene", "con squalene").</summary>
    internal static readonly Tag Materia = new("materia_complotto")
    {
        "grafene", "ossido di etilene", "fluoro", "adrenocromo", "spike protein persistente",
        "thimerosal", "squalene", "nanorobot magnetici", "mRNA auto-replicante", "cristalli di bario",
        "ioduro d'argento", "estrogeni sintetici", "metalli pesanti", "microplastiche", "idrogel",
        "microchip liquidi", "cristalli di luciferasi", "enzimi modificati", "farina di insetti",
        "sangue sintetico", "proteine prioniche", "polimeri militari",
    };

    /// <summary>La qualifica della sostanza: complemento INVARIABILE.</summary>
    internal static readonly Tag Qualifica = new("qualifica_complotto")
    {
        "di grado militare", "a rilascio prolungato", "di origine extraterrestre", "in forma colloidale",
        "ad alta concentrazione", "di nuova generazione", "in nanoparticelle", "di contrabbando",
        new($"col brevetto di {Aziende}"),
    };

    internal static readonly Tag Sostanze = new("sostanze")
    {
        new($"{Materia}", 6),
        new($"{Materia} {Qualifica}", 5),
        "cellule fetali aliene", new($"DNA ricombinante a {3..4} eliche"),
        new($"polimeri a memoria di forma attivati a {35..40} gradi"), "polimero chimico",
        "cellulosa sintetica", "neve chimica brevettata", "lattice sbriciolato", "residui di psicofarmaci",
        "inibitori del pensiero", "agenti sterilizzanti", "terapie geniche sperimentali",
    };

    // ── 4. I LUOGHI (preposizione già dentro: "sotto ...", "in ...", "nella ...") ──────

    /// <summary>Il posto sotto cui si scava, con l'articolo (dopo "sotto").</summary>
    internal static readonly Tag Monumento = new("monumento_complotto")
    {
        new($"{City.Any}", 3), "il Vaticano", "l'Antartide", "Ground Zero", "i ghiacci della Groenlandia",
        "la piramide del Louvre", "il castello di Wewelsburg", "Denver Airport", "il Cheyenne Mountain",
        "l'isola di Pasqua", "il Cremlino", new($"la sede centrale di {Aziende}"), "il Colosseo",
        "la Mole Antonelliana", "la Reggia di Caserta", new($"l'IKEA di {City.Any}"), "il Duomo di Milano",
    };

    /// <summary>La struttura segreta, con la preposizione ("in un ..."): la segue un luogo.</summary>
    internal static readonly Tag Struttura = new("struttura_complotto")
    {
        "in un bunker segreto", "in un caveau climatizzato", "in un laboratorio sotterraneo",
        "in un hangar senza finestre", "in una base militare che esiste solo sulla carta",
        new($"in un parcheggio multipiano chiuso dal {1978..1999}"),
        "in un capannone con l'insegna di un mobilificio", "in un archivio senza indirizzo",
    };

    /// <summary>Un posto remoto, con la preposizione dentro: sta da solo o dopo una struttura.</summary>
    internal static readonly Tag Remoto = new("remoto_complotto")
    {
        new($"a {City.Any}", 2), "sulle Alpi svizzere", "in Antartide", "nel deserto del Nevada",
        "nel deserto del Gobi", "nel Triangolo delle Bermuda", "sull'isola di Epstein",
        "dentro il Monte Kailash", "nelle catacombe di Parigi", "nella fossa delle Marianne",
        "nella base sotterranea di Dulce", "in una città sottomarina", "in una stazione orbitante invisibile",
        "sulla faccia nascosta della Luna", new($"nella vera Area {51..54}"),
    };

    internal static readonly Tag Luoghi = new("luoghi")
    {
        new($"sotto {Monumento}", 6),
        new($"{Struttura} sotto {Monumento}", 3),
        new($"{Remoto}", 5),
        new($"{Struttura} {Remoto}", 4),
        "nei server off-shore", "in un cloud non tracciabile",
        // Sorvegliato, non "con X di guardia": il luogo apre anche la frase, e lì la virgola la spezzerebbe.
        new($"in un bunker profondo {10..50} km sorvegliato da contractor senza mostrine"),
        new($"in un archivio crittografato sorvegliato da {Istituzioni}")
    };

    // ── 5. I DANNI E GLI EVENTI ──────────────────────────────────────────────────────

    /// <summary>Il sintomo, con l'articolo: la portata (facoltativa) lo segue.</summary>
    internal static readonly Tag Sintomo = new("sintomo_complotto")
    {
        "la nevralgia cronica", "la spossatezza improvvisa", "la nebbia cerebrale",
        "la perdita di memoria a breve termine", "la percezione di presenze non-umane", "la sterilità",
        "le mutazioni genetiche", "il magnetismo cutaneo", "la sindrome da morte improvvisa",
        "la miocardite", "l'immunodeficienza acquisita", "il prurito alla nuca",
        new($"il bisogno compulsivo di comprare su {Marketplace.Any}"),
        "la voglia irresistibile di votare chi dicono loro", new($"la fame nervosa alle {TimeSlot.Notte}"),
        "la dimenticanza cronica della password dello SPID",
    };

    /// <summary>Su chi e quanto colpisce: complemento INVARIABILE.</summary>
    internal static readonly Tag Portata = new("portata_complotto")
    {
        "su scala globale", "di massa", new($"in {60..95} casi su cento"),
        new($"nei soggetti sopra i {40..60} anni"), new($"entro {3..10} giorni"), "nei soli mancini",
        "a partire dal terzo utilizzo", "soprattutto di domenica", "nei residenti delle zone ZTL",
    };

    internal static readonly Tag Effetti = new("effetti")
    {
        new($"{Sintomo}", 4),
        new($"{Sintomo} {Portata}", 6),
        new($"il fischio magnetico alle orecchie calibrato a {15..25} Hz"),
        new($"l'invecchiamento accelerato dei tessuti del {30..50}%"),
        new($"la riduzione del {20..60}% della fertilità maschile"),
        "la calcificazione della ghiandola pineale", "l'inversione sessuale di anfibi e fauna acquatica",
        "la riscrittura del codice genetico", "la castrazione chimica selettiva",
        "la soppressione dei centri spirituali cerebrali", "lo stato di sottomissione biochimica"
    };

    /// <summary>La catastrofe naturale (in apparenza), al plurale con l'articolo.</summary>
    internal static readonly Tag Catastrofe = new("catastrofe_complotto")
    {
        "gli incendi boschivi", new($"gli uragani di categoria {4..5}"),
        new($"i terremoti di magnitudo {6..9}"), "i tornado multi-vortice", "gli tsunami anomali",
        "gli sciami sismici", "le inondazioni lampo", "le eruzioni vulcaniche", "le bombe d'acqua",
        "le grandinate a chicchi quadrati", "le ondate di calore", "le nevicate di aprile",
    };

    /// <summary>Come sono innescate: complemento INVARIABILE (niente "pilotati/pilotate").</summary>
    internal static readonly Tag Innesco = new("innesco_complotto")
    {
        "a comando remoto", "su ordinazione", "a nucleo sintetico", "da laboratorio",
        "di origine artificiale", "a orari d'ufficio", "fuori stagione", "solo nei giorni feriali",
        "a combustione chimica", "a ipocentro superficiale",
    };

    internal static readonly Tag Eventi = new("eventi")
    {
        new($"{Catastrofe} {Innesco}", 7),
        new($"{Catastrofe}", 2),
        new($"i blackout climatici pianificati in segreto {DateRangeSlot.Feste}"),
        new($"le siccità prolungate {DateRangeSlot.Estate} per assetare le colture"),
        "gli episodi di déjà-vu su scala di massa", "le discrepanze documentate nei ricordi storici comuni",
        "le anomalie temporali nei supporti analogici d'archivio",
        "le soppressioni retroattive di testate giornalistiche",
        "le modifiche sincronizzate di citazioni letterarie storiche",
        "i loop temporali registrati su scala regionale",
        "le variazioni cartografiche retroattive dei confini terrestri"
    };

    // ── 6. LE PROVE E I PRECEDENTI STORICI ───────────────────────────────────────────
    internal static readonly Tag Precedente = new("precedente")
    {
        "l’esperimento Tuskegee", "l’operazione COINTELPRO", "l’Operation Mockingbird",
        "il Project Paperclip", "la rete Stay-Behind", "la rete Gladio",
        "l’incidente del Golfo del Tonchino", "l’operazione Northwoods",
        "lo scandalo Iran-Contra", "il programma PRISM", "il protocollo Blue Beam",
        "l’esperimento Montauk", "il piano Paperclip II", "il progetto MKUltra",
        "il Phoenix Program", "il progetto HAARP", "il progetto Mockingbird 2.0",
        "la rete Stay-Behind europea", "l’operazione LAMPEDUSA","il programma XKeyscore",
        "il progetto Looking Glass", "l’esperimento di Philadelphia"
    };

    /// <summary>Il documento: tutto MASCHILE singolare, così la provenienza ("trapelato", "rubato") concorda.</summary>
    internal static readonly Tag Documento = new("documento_complotto")
    {
        "un PDF", "un documento declassificato", "un dossier cifrato", "un bollettino desecretato",
        "un filmato ad alta risoluzione", "un nastro registrato", "un dataset riservato",
        new($"un video documentale di {2..10} ore"), new($"un vocale WhatsApp di {5..40} minuti"),
        "uno screenshot sgranato", "un fascicolo di brevetti mai resi pubblici",
        new($"un archivio crittografato da {12..250} terabyte"),
        new($"un archivio dei log di sistema degli ultimi {5..15} anni"),
    };

    /// <summary>Da dove viene il documento: participi al maschile singolare.</summary>
    internal static readonly Tag Provenienza = new("provenienza_complotto")
    {
        new($"che chiama in causa {Istituzioni}", 2), new($"che nomina {Aziende}", 2),
        new($"trapelato da chi lavorava per {Istituzioni}", 2), new($"rubato a {Aziende}", 2),
        new($"recuperato {Luoghi}", 2), new($"occultato {Luoghi}", 2),
        new($"sfuggito alla censura, con {Istituzioni} alle calcagna"),
        new($"rimasto online {2..9} minuti prima della rimozione"),
        new($"girato da mio cugino, che lavora per {Aziende}"),
    };

    /// <summary>Chi parla: una persona, con l'articolo indeterminativo maschile.</summary>
    internal static readonly Tag Testimone = new("testimone_complotto")
    {
        "un ex insider", "un funzionario pentito", "un analista informatico", "un pilota militare in pensione",
        "un ex dipendente", new($"un {Professioni.Neutre} in pensione"), "un ingegnere senza nome",
    };

    internal static readonly Tag Prove = new("prove")
    {
        new($"{Documento} {Provenienza}", 8),
        new($"{Documento}", 1),
        new($"la testimonianza di {Testimone} che lavorava per {Aziende}", 3),
        new($"{Testimone} che lavorava per {Istituzioni}", 2),
        new($"un thread archiviato su {Social.Profili}"),
        new($"un rapporto degli analisti informatici che seguivano {Personalita}"),
        "una deposizione dei piloti civili e militari coinvolti",
        new($"una fonte interna {Luoghi}"),
    };

    // ── 7. GLI SCOPI (PERCHÉ LO FANNO) ───────────────────────────────────────────────

    /// <summary>Verbi del controllo: all'infinito, l'oggetto è il {Bersaglio}.</summary>
    internal static readonly Tag Controllare = new("controllare_complotto")
    {
        "manipolare", "controllare", "orientare", "plasmare", "neutralizzare", "addomesticare",
        "sincronizzare", "spegnere", "riprogrammare", "anestetizzare",
    };

    /// <summary>Cosa si controlla, con l'articolo.</summary>
    internal static readonly Tag Bersaglio = new("bersaglio_complotto")
    {
        "i consensi di massa", "le opinioni pubbliche", "il voto elettorale", "i modelli di consumo",
        "il dissenso civile", "le barriere immunitarie della popolazione", "la memoria collettiva",
        "i sogni della popolazione", "i gusti musicali dei giovani", "la libido nazionale",
        "la ghiandola pineale", "la struttura familiare tradizionale",
    };

    /// <summary>Verbi dell'imposizione: all'infinito, l'oggetto è l'{Agenda}.</summary>
    internal static readonly Tag Imporre = new("imporre_complotto")
    {
        "imporre", "accelerare", "completare", "normalizzare", "testare su scala nazionale",
        "introdurre di nascosto", "preparare in gran segreto", "anticipare",
    };

    /// <summary>Il piano, con l'articolo: regge dopo un verbo ("imporre ...") e da solo ("il fine è ...").</summary>
    internal static readonly Tag Agenda = new("agenda_complotto")
    {
        "l'accettazione del microchip", "il pensiero unico globalista", "la moneta digitale CBDC",
        "il digital ID", "i pass digitali permanenti", new($"il credito sociale fornito da {Aziende}"),
        "il riconoscimento facciale globale", "l'abolizione del contante",
        "il Grande Reset, deciso a porte chiuse a Davos", new($"un nuovo lockdown {DateRangeSlot.Feste}"),
        new($"la città a cupola dei {9..15} minuti"), "la schedatura biometrica della popolazione civile",
        "la distruzione programmata della classe media", "il controllo mentale universale",
        "l'indottrinamento sistematico nelle scuole", "la riscrittura dei manuali di storia contemporanea",
        "la carne coltivata obbligatoria", new($"la settimana lavorativa di {6..7} giorni"),
    };

    internal static readonly Tag Scopi = new("scopi")
    {
        new($"{Controllare} {Bersaglio}", 8),
        new($"{Imporre} {Agenda}", 8),
        new($"{Agenda}", 4),
        "mantenere la popolazione in stato di acquiescenza",
        "cancellare l'identità biologica e culturale",
        new($"creare dipendenza cronica dai farmaci proprietari di {Aziende}"),
        "isolare l'individuo dal campo vitale naturale",
        "la depopolazione selettiva", "la sterilità indotta",
        new($"la fusione forzata tra uomo e intelligenza artificiale sviluppata da {Aziende}"),
        "la creazione dell’Anticristo digitale",
        "l’apertura dei portali dimensionali",
        "la Grande Sostituzione", "il rincoglionimento totale globale",
        new($"l'aggiunta di {Sostanze} nelle mense scolastiche"),
        new($"diffondere ultrasuoni nascosti nei jingle pubblicitari di {Aziende}"),
        "l'abolizione forzata dei concetti di famiglia nei test d'ingresso",
        "imporre psicodrammi obbligatori mascherati da assemblee d'istituto",
        "sincronizzare i telegiornali su un'unica scaletta, dettata da una sola redazione",
        "usare gli scambi culturali per il ricondizionamento ideologico",
        new($"completare il piano entro il {2027..2042}"),
        "preparare l'avvicinamento di Nibiru all'orbita visibile",
        "sfruttare il prossimo allineamento planetario",
        new($"l’attivazione del sistema di riconoscimento facciale globale a partire dalle {TimeSlot.Mattina}"),
        "chiudere i giochi prima dell'inversione programmata dei poli magnetici",
        new($"la sostituzione totale del contante tramite {Vettori}"),
        new($"preparare il rilascio di una nuova variante sintetica nei condotti di ventilazione delle scuole"),
        new($"sfruttare il blackout elettrico coordinato di {5..13} giorni"),
        new($"attendere che {Precedente} proietti il falso Messia nei cieli"),
        new($"la transizione alimentare obbligatoria a {Sostanze}"),
        "l'abbattimento programmato dell'ultimo satellite civile",
        "anticipare l'entrata in vigore del Trattato Pandemico Vincolante"
    };

    // ── CONFIGURAZIONE GENERATORE ───────────────────────────────────────────────────
    /// <inheritdoc />
    public override string Slug => "complotto";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new()
    {
        Order = 6,
        Name = "Le verità che non ti dicono",
        Description = "Le cose vere che nessuno ti dice che però trovi qui."
    };

    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new()
    {
        MinPhrases = 3,
        MaxPhrases = 4,
        Separators = ["! ", "... ", ". E guarda caso, ", ". Coincidenze? Non credo. ", ". Oltretutto ", ". E tutto torna, perché ", ".\n"],
        MinScore = 10,
        MarkovChaos = 0
    };

    /// <inheritdoc />
    public override List<Etichetta>? UniqueLabels { get; } =
    // Mezzo e scopo restano fissati (gruppi esclusivi) ma compaiono in UNA frase sola: sono lunghi,
    // e ripetuti per intero nello stesso testo suonavano come un copia-incolla. A tenere unita la trama
    // bastano il mandante (fissato, ricorre ovunque) e la sostanza, che è breve e può tornare.
    // Il mandante si nomina in UNA frase sola (più la chiusa, che lo svela): ripetuto in ogni frase,
    // il colpo di scena finale non c'era più. Il prefisso "[cattivi" copre {Cattivi} e {Regia}; le
    // liste annidate (luoghi, prove, agende, scopi) non lo nominano mai, perché l'etichetta non le vede.
    [Personalita, Istituzioni, Aziende, Precedente, Vettori, Scopi, MandanteNominato];

    private static readonly Etichetta MandanteNominato = new("[cattivi");

    /// <inheritdoc />
    public override List<string>? ExclusiveGroups { get; } =
        [Social.Profili.Key, Cattivi.Key, Scopi.Key, Effetti.Key, Sostanze.Key, Vettori.Key];

    /// <inheritdoc />
    public override Frase? Chiusura => new($". {Filo}");

    /// <summary>La chiusa che riannoda il testo: il mandante è fissato (gruppo esclusivo), quindi è lo stesso di ogni frase.</summary>
    internal static readonly Tag Filo = new("filo_complotto")
    {
        new($"Il filo che lega tutto? Sempre lo stesso: {Cattivi}."),
        new($"Chi c'è dietro a tutto questo? Indovinate: {Cattivi}."),
        new($"Unite i puntini e il nome è uno solo: {Cattivi}."),
        new($"Seguite i soldi e arrivate sempre lì: {Cattivi}."),
    };

    // ── CORE (FRASI DI PARTENZA) ─────────────────────────────────────────────────────
    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"il continente australiano non esiste: è una messa in scena di {100..500} mila attori pagati da {Aziende}", 5),
        new($"l’Impero Romano non è mai esistito, è un'invenzione inserita nei testi {3..5} secoli fa, {Regia}", 5),
        new($"{Luoghi} è conservato un piano di spartizione del mondo, redatto in segreto fin dal {1910..1945} con {Cattivi} al tavolo", 5),
        new($"{Personalita} ha un sosia che ne fa le veci dal {1965..1999}", 5),
        new($"la Terra è una struttura di detenzione interdimensionale, sotto la sorveglianza di {Cattivi}", 5),
        new($"attraverso {Entita} si aprono ogni giorno varchi stabili, verso le {TimeSlot.Notte}, per far entrare entità esterne", 5),
        new($"gli abitanti di {City.Any} sono vittime di {Eventi} almeno dal {18..19}° secolo", 5),
        new($"il caso di {City.Any.Fissato} è gestito da chi sta {Luoghi}", 5),
        new($"il settore polare antartico custodisce da {70..80} anni il corridoio d'accesso alla Terra Cava, con {Cattivi} di guardia", 5),
        new($"la fauna urbana consiste per il {60..79}% in unità robotiche brevettate da {Aziende} e collegate con {Vettori}", 5),
        new($"il satellite lunare è una proiezione olografica a {8..16}K, gestita da {Cattivi}", 5),
        new($"la Dead Internet Theory è un dato operativo: il {90..99}% del traffico di rete è generato per {Scopi}", 5),
        new($"i reperti fossili attribuiti ai dinosauri sono calchi in resina collocati negli anni '{2..8}0 per coprire {Precedente}, su ordine di {Cattivi}", 5),
        new($"{Luoghi} opera un laboratorio di livello {4..6} per ibridare DNA umano con {Sostanze}", 5),
        new($"una struttura con affreschi profetici, grande {2..5} volte il Pentagono, si trova {Luoghi}", 5),
        new($"il codice sorgente della simulazione percettiva da {10..50} petabyte è archiviato in segreto {Luoghi}", 5),
        new($"secondo {Prove}, {Eventi} sono una facciata", 5),
        new($"{Precedente} è la punta dell'iceberg: la verità resta nascosta usando di continuo {Vettori}, {Regia}", 5),
        new($"secondo {Prove}, il vero fine è {Scopi}, e si passa attraverso {Vettori}", 5),
        new($"{Eventi} non sono naturali, {Regia}", 5),
        new($"nei cieli di {City.Any.Fissato} è in corso, fin dalle {TimeSlot.Mattina}, l'erogazione di {Sostanze}", 5),
        new($"sopra {City.Any.Fissato} l'erogazione di {Sostanze} passa attraverso {Vettori}", 5),
        new($"verso le {TimeSlot.Notte} aumenta il rilascio di {Sostanze} tramite {Vettori}", 5),
        new($"usare {Vettori} per oltre {10..24} ore consecutive causa {Effetti}", 5),
        new($"la saturazione biologica di {Sostanze} nel corpo umano induce direttamente {Effetti}", 5),
        new($"il rilascio di {Sostanze} ha il supporto logistico di {Aziende}, {Regia}", 5),
        new($"le direttive su {Vettori} arrivano dall'alto, {Regia}", 4),
        new($"il coordinamento unisce {Personalita} e {Personalita} in un solo interesse occulto", 4),
        new($"{Aziende} si occupa della logistica globale di {Vettori}", 4),
        new($"i capitali operativi sono garantiti da fondazioni anonime, con {Personalita} tra i finanziatori", 4),
        new($"la finalità primaria di {Vettori} è {Scopi}", 6),
        new($"il network di {Vettori} è programmato per {Scopi}, {Regia}", 5),
        new($"la dispersione di {Sostanze} ha un unico scopo: {Scopi}", 5),
        new($"i protocolli di censura su {Social.Profili.Fissato} occultano ogni anomalia che riguarda {Vettori}", 4),
        new($"le anomalie rilevate nei dintorni di {City.Any.Fissato} sono coordinate in segreto da {Cattivi}", 5),
        new($"la rete che sfrutta {Vettori} resta attiva per {Scopi} all'insaputa di tutti", 5),
        // I pezzi piccoli in primo piano: l'apparecchio di casa che fa la spia, il sensore nascosto.
        new($"{Apparecchio} di casa tua trasmettono ogni parola a {Istituzioni}, {Regia}", 4),
        new($"{Sensore} {Nascondiglio} registrano tutto dal {2008..2019}, e i dati finiscono {Luoghi}", 4),
    ];
}
