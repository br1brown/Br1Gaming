using Nome = Backend.Generators.SharedContent.Nome;
using City = Backend.Generators.SharedContent.City;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Fornitore = Backend.Generators.SharedContent.Fornitore;
using Parente = Backend.Generators.SharedContent.Parente;
using Eta = Backend.Generators.SharedContent.Eta;
using Giorni = Backend.Generators.SharedContent.Giorni;
using Social = Backend.Generators.SharedContent.Social;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Mesi = Backend.Generators.SharedContent.Mesi;

namespace Backend.Generators.Catalog;

/// <summary>
/// Contenuti del Lombroso Scanner: i 36 archetipi come <see cref="GeneratorVariant"/> (uno stile,
/// non una vera analisi) più un Core combinatorio che li ricombina con le liste CONDIVISE (nomi,
/// città, professioni, parenti, età, giorni...) — le stesse di Oroscopo/Incel/Mbeb — così i 36
/// restano il PUNTO DI PARTENZA fisso (titolo + indizio, sempre gli stessi per lo stesso archetipo)
/// mentre il "corredo probatorio" intorno varia a ogni scatto.
/// </summary>
/// <remarks>
/// <see cref="IHiddenGenerator"/> di proposito: l'auto-discovery in <c>GeneratorRegistration</c> lo
/// esclude dal catalogo pubblico (<c>GET /generators</c>) — <see cref="Services.LombrosoScanner"/> lo
/// istanzia e compila a mano, sceglie L'ARCHETIPO dall'hash del client (non a caso, "stesso frame →
/// stesso archetipo" resta vero), e lascia che sia il Core a variare col normale RNG del motore.
/// </remarks>
public sealed class LombrosoGenerator : GeneratorBase, IHiddenGenerator
{
    /// <summary>Indizio pseudo-antropometrico originale dell'archetipo — fissato dalla <see cref="Variant"/>
    /// scelta (un valore per archetipo): il pool qui è solo fallback/validazione di boot, mai realmente
    /// pescato. Il TITOLO invece non passa dal motore: è <see cref="GeneratorVariantOption.Label"/>,
    /// letto direttamente da <see cref="Services.LombrosoScanner"/> — non serve interpolarlo in una
    /// Frase per usarlo (e infatti l'unica Frase che lo cita sarebbe l'Apertura, dove risulterebbe
    /// ridondante: il frontend mostra già il titolo separato dal testo generato).</summary>
    internal static readonly Tag Indizio = new("lombroso-indizio") { "Nessuna stigmata rilevata." };

    /// <summary>Strumenti (parodia) del gabinetto lombrosiano — alcuni veri (antropometro, estesiometro,
    /// ergografo, craniometro di Broca), altri assurdi per estensione. Tutti MASCHILI e con l'articolo:
    /// lo <see cref="StatoStrumento"/> che li segue ha i participi al maschile.</summary>
    internal static readonly Tag StrumentoBase = new("lombroso-strumento-base")
    {
        "l'antropometro di legno",
        "l'estesiometro per la soglia del dolore",
        "l'ergografo per la fatica muscolare",
        "il craniometro di Broca",
        "un calibro da falegname",
        "il dinamometro a molla",
        "il goniometro facciale",
        "un metro da sarta",
        "il compasso di spessore",
    };

    /// <summary>In che condizioni è lo strumento: segue il nome senza virgola, così regge anche come
    /// soggetto ("il dinamometro a molla tarato nel secolo scorso assegna…"). Participi al maschile.</summary>
    internal static readonly Tag StatoStrumento = new("lombroso-stato-strumento")
    {
        "requisito al museo",
        "riadattato alla meglio",
        "tarato l'ultima volta nel secolo scorso",
        "prestato dal reparto di ortopedia",
        "ancora col cartellino del prezzo",
        new($"comprato su {Marketplace.Any}"),
        "con le tacche ripassate a penna",
    };

    /// <summary>Lo strumento citato nel Core: nudo o con il suo stato, varietà a ogni generazione.</summary>
    internal static readonly Tag Strumento = new("lombroso-strumento")
    {
        new($"{StrumentoBase}", 3),
        new($"{StrumentoBase} {StatoStrumento}", 4),
    };

    /// <summary>Gergo misto: i termini VERI di Lombroso (indice cefalico, angolo facciale, bernoccolo
    /// dell'onestà — vedi MEASURING_STEPS nel frontend) accanto a quelli altrettanto pseudo-scientifici
    /// del looksmaxxing da forum (canthal tilt, gonial angle, midface ratio, hunter eyes): la stessa
    /// ossessione di misurare il volto per dedurne un giudizio assoluto, un secolo e mezzo dopo.</summary>
    internal static readonly Tag Gergo = new("lombroso-gergo")
    {
        "l'indice cefalico", "l'angolo facciale", "il bernoccolo dell'onestà",
        "il canthal tilt (l'inclinazione degli occhi)", "il gonial angle (l'angolo della mandibola)",
        "il midface ratio (le proporzioni del viso)", "lo sguardo da predatore (le «hunter eyes» dei forum)",
        // Il gergo inglese dei forum porta sempre la sua traduzione fra parentesi: senza, chi non conosce
        // il looksmaxxing legge rumore. Nelle descrizioni dei profili si usa direttamente l'italiano.
        // aggiunte: sempre MASCHILI, il Core li accorda al maschile ("viene ricontrollato")
        "il prognatismo", "l'indice nasale", "il punteggio della mascella", "lo zigomo sinistro",
    };

    /// <summary>Come si chiude (per ora) il fascicolo — varietà sull'esito, mai una vera conseguenza:
    /// il bersaglio resta la pseudoscienza stessa, non un destino a cui credere davvero.</summary>
    internal static readonly Tag Esito = new("lombroso-esito")
    {
        "il fascicolo resta aperto a tempo indeterminato",
        "il caso passa al collega del turno successivo, che lo riaprirà identico",
        "la pratica viene archiviata per stanchezza del funzionario, salvo essere riaperta per abitudine",
        "il verdetto finisce affisso in bacheca, giusto per la cronaca",
        "la commissione si riserva di misurare di nuovo, finché il risultato coincide col verdetto",
        "il ricorso è ammesso, purché presentato in triplice copia e a mano",
        new($"il fascicolo viene spedito a {City.Any} per un secondo parere, identico al primo"),
    };

    /// <summary>Chi è stato scansionato: «il soggetto», o il nome scritto da chi si scansiona (lo fissa
    /// <see cref="Services.LombrosoScanner"/>). Il genere non si conosce: le frasi che lo citano non
    /// accordano niente con lui («ha visto Giulia aggirarsi», mai «l'ha visto»).</summary>
    internal static readonly Tag Soggetto = new("lombroso-soggetto") { "il soggetto" };

    /// <summary>Chi testimonia: soggetto senza virgole interne, il verbo che segue non si accorda.</summary>
    internal static readonly Tag Testimone = new("lombroso-testimone")
    {
        new($"un testimone di nome {Nome.Any} residente a {City.Any}", 3),
        new($"la portinaia {Nome.F}", 2),
        new($"un passante di {City.Any}", 2),
        new($"{Nome.M}, compagno di banco alle elementari,", 1),
        new($"{Nome.F}, compagna di banco alle elementari,", 1),
        new($"il suo {Fornitore.Bottega.M} sotto casa"),
        new($"la sua {Fornitore.Bottega.F} sotto casa"),
        "una vicina che preferisce restare anonima",
    };

    /// <summary>Il verbo della testimonianza: terza persona, invariabile.</summary>
    internal static readonly Tag Giura = new("lombroso-giura")
    {
        "giura", "sostiene", "dichiara a verbale", "afferma sotto giuramento", "ricorda",
    };

    /// <summary>Cosa dichiara (dopo il verbo, con il "di" dentro): chi è stato scansionato per nome, mai "lo".</summary>
    internal static readonly Tag Dichiarazione = new("lombroso-dichiarazione")
    {
        new($"di aver riconosciuto {Soggetto.Fissato} sul luogo dei fatti, da una foto vista una sola volta"),
        new($"di aver visto {Soggetto.Fissato} aggirarsi con fare sospetto, al buio e senza occhiali"),
        new($"di aver sempre avuto dei dubbi su {Soggetto.Fissato}, fin dall'asilo"),
        new($"di aver riconosciuto {Soggetto.Fissato} dalla nuca, a cinquanta metri"),
        new($"di aver incrociato {Soggetto.Fissato} {Giorni.Any} al mercato, proprio il giorno del ricovero"),
        "di aver notato qualcosa nello sguardo, senza saper dire cosa",
    };

    /// <summary>L'esperto citato in fascicolo: tutti MASCHILI (segue "pagato", "interpellato").</summary>
    internal static readonly Tag Esperto = new("lombroso-esperto")
    {
        new($"un {Professioni.M} di {City.Any}", 3),
        new($"un luminare di {City.Any}", 2),
        "un frenologo in pensione",
        new($"un esperto conosciuto su {Social.Any}", 2),
        new($"il {Parente.PariDiSangue.M} del magistrato"),
    };

    /// <summary>Il trattamento del consulente, al maschile come l'<see cref="Esperto"/>.</summary>
    internal static readonly Tag Parcella = new("lombroso-parcella")
    {
        "pagato ma mai interpellato", "interpellato ma mai pagato", "mai visto di persona",
        "pagato in buoni pasto", "ascoltato solo quando era d'accordo",
    };

    /// <summary>Chi ha segnalato il soggetto, in anonimo.</summary>
    internal static readonly Tag Segnalatore = new("lombroso-segnalatore")
    {
        new($"un {Professioni.M} anonimo", 2), "un vicino di casa anonimo",
        new($"un account anonimo su {Social.Pubblici}"), "il corvo del quartiere",
    };

    /// <summary>
    /// Prova debole, COMBINATA: testimone + verbo + dichiarazione, esperto + parcella, segnalatore — stesso
    /// principio di annidamento di Incel/Complotto (una voce di Tag che è essa stessa un'interpolazione
    /// con altri Tag dentro, non solo testo fisso). Va dichiarata DOPO i Tag che cita (Nome/City/
    /// Professioni sono condivisi, sempre pronti; l'ordine conta solo per i campi di QUESTA classe).
    /// </summary>
    internal static readonly Tag ProvaDebole = new("lombroso-prova-debole")
    {
        new($"{Testimone} {Giura} {Dichiarazione}", 3),
        new($"il fascicolo cita {Esperto} come consulente, {Parcella}", 2),
        new($"{Segnalatore} ha segnalato tutto da {City.Any}, salvo ritrattare {Giorni.Any}", 2),
    };

    /// <summary>Su chi è stata "validata" la correlazione (dopo "un campione di N").</summary>
    internal static readonly Tag Campione = new("lombroso-campione")
    {
        "persone, tutte già sospettate in partenza", "detenuti dello stesso carcere", "cugini del ricercatore",
        "volontari pagati in caffè", "soldati di leva del 1876", "crani senza nome di provenienza ignota",
    };

    /// <summary>Il commento social a caldo, tra virgolette.</summary>
    internal static readonly Tag Commento = new("lombroso-commento")
    {
        "lo sapevo", "si vedeva", "eppure salutava sempre", "condivido", "ma infatti", "l'ho sempre detto",
    };

    /// <summary>Una data precisa e inutile: giorno, numero, mese (la coerenza col calendario non interessa a nessuno).</summary>
    internal static readonly Tag Data = new("lombroso-data")
    {
        // Niente giorno della settimana: pescato a parte da giorno e mese, dava date impossibili
        // («giovedì 8 settembre» in un anno in cui è martedì).
        new($"{1..28} {Mesi.Any}"),
    };

    /// <inheritdoc />
    public override string Slug => "lombroso";

    // Niente Description: è per catalogo/SEO (vedi GeneratorInfo), ma Lombroso è IHiddenGenerator —
    // fuori dal catalogo pubblico, quella descrizione non verrebbe mai letta da nessuno. Name resta:
    // identifica il generatore nei log/errori di boot anche se nascosto.
    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new() { Name = "Lombroso Scanner" };

    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new()
    {
        // 1-2, non 3-4 come Incel/Complotto: la versione precedente (36 verdetti fissi in TS, un
        // paragrafo corto) era breve e proporzionata — con Apertura (indizio) già presente, 3-4 frasi
        // di Core sopra rendevano il verdetto lungo e sopra le righe. Niente MinScore: con solo 1-2
        // frasi scelte da un Core già curato, ogni combinazione è di per sé sostanziosa — il filtro
        // "scarta le combinazioni troppo scarne" (utile con 3-4 frasi) qui non aggiunge nulla.
        MinPhrases = 1,
        MaxPhrases = 2,
        Separators = [". ", "; ", ".\n"],
    };

    /// <summary>
    /// Come Incel/Complotto: le liste condivise più "affollate" da questo generatore (città,
    /// professione, parente) contano UNA sola volta per generazione, anche se citate da più frasi
    /// diverse del Core (direttamente o via <see cref="ProvaDebole"/>) — evita il "due testimoni
    /// diversi nella stessa città" o "due professionisti citati" nello stesso verdetto.
    /// </summary>
    public override List<string>? ExclusiveGroups { get; } =
        [City.Any.Key, Professioni.M.Key, Parente.M.Key];

    /// <summary>Sempre presente: il verdetto originale dell'archetipo, testo piano (niente Markdown —
    /// il frontend lo mostra come semplice `desc`, non lo passa per il pipe `markdown`). Spazio finale
    /// esplicito: Composer non inserisce da sé un separatore tra Apertura e il Core (a differenza che
    /// tra una frase del Core e l'altra), quindi senza andrebbero a incollarsi senza soluzione.</summary>
    public override Frase? Apertura { get; } = new($"{Indizio.Fissato} ");

    // Niente Chiusura (default null, vedi GeneratorBase): una firma istituzionale fissa a ogni
    // verdetto (prima: "Fascicolo aggiornato a oggi, Museo di Antropologia Criminale di Torino...")
    // era l'UNICA riga davvero identica ogni volta, in un generatore pensato apposta per essere il
    // più combinatorio possibile — meglio lasciare l'ultima parola al Core (variabile) che chiudere
    // sempre con lo stesso timbro.

    /// <summary>
    /// "Corredo probatorio" generico: si combina con QUALUNQUE archetipo (nessun <c>SoloOpzione</c>),
    /// pescando dalle liste condivise — stesso principio delle frasi di Oroscopo/Incel, tono coerente
    /// con la parodia pseudo-scientifica (mai un tratto reale, sempre il metodo/l'assurdo del verdetto).
    /// </summary>
    public override List<Frase> Core { get; } =
    [
        // Le frasi iniziano in minuscolo: la maiuscola la mette il servizio dopo ". ", mentre dopo "; " resta
        // minuscola, come vuole l'italiano.

        // ── Prova debole (nome+città+professione annidati, vedi ProvaDebole) ──────────────
        new($"{ProvaDebole}", 2),
        new($"{ProvaDebole}, ma tutto crolla appena arriva {Strumento}", 3),

        // ── Strumentazione e gergo, variabili a ogni scatto ───────────────────────────────
        new($"{Strumento} assegna un indice di sospettosità di {60..99} su 100", 2),
        new($"secondo {Strumento}, {Gergo} è fuori norma di almeno {2..15} punti", 3),
        new($"{Gergo} risulta borderline: né innocente né colpevole, ma lo scanner non contempla vie di mezzo", 2),
        new($"{Gergo} viene ricontrollato tre volte: il valore cambia ogni volta, il verdetto no", 3),

        // ── Il metodo che si conferma da solo ─────────────────────────────────────────────
        new($"la correlazione fra {Gergo} e il capo d'accusa è stata stabilita su un campione di {5..12} {Campione}", 3),
        new($"il rapporto tecnico definisce {Gergo} \"indicativo\", e precisa che \"indicativo\" è un termine tecnico", 3),
        new($"{Strumento} è stato calibrato sul verdetto atteso, per ridurre gli errori di misura", 3),

        // ── Precedenti e statistiche pseudo-scientifiche ──────────────────────────────────
        new($"secondo l'atlante, chi presenta questa stigmata ha in media {18..70} precedenti, sempre per lo stesso episodio", 2),
        new($"età presunta secondo {Strumento}: {Eta.Adulto} anni, ma nelle foto segnaletiche dimostra di meno", 2),
        new($"il fascicolo digitale segna {2..9} procedimenti pendenti, tutti aperti di {Giorni.Any}", 2),

        // ── Parente/testimoni di famiglia (Parente.M per l'accordo, vedi sopra) ───────────
        new($"un {Parente.M} di {Soggetto.Fissato} conferma che «si vedeva», ma solo dopo aver letto il verdetto", 3),
        new($"un {Parente.M} di {Soggetto.Fissato} produce come prova una foto di {2..15} anni fa, comunque ammissibile", 2),

        // ── Giudiziario/burocratico, con città (ExclusiveGroups la limita a una sola comparsa) ──
        new($"prossima udienza fissata a {City.Any} per il giorno {Data}, ma nessuno ha ancora trovato l'aula", 2),
        new($"il verbale, redatto a {City.Any}, riporta {Gergo} sbagliato per errore di trascrizione: il verdetto non cambia", 2),

        // ── Eco social/commerciale del verdetto ───────────────────────────────────────────
        new($"un annuncio su {Marketplace.Any} venderebbe già la \"vera storia\" di {Soggetto.Fissato} per {5..40} euro, spese di spedizione escluse", 2),
        new($"su {Social.Any} circola già uno screenshot del verdetto, con didascalia \"chiamate un {Professioni.Neutre}\"", 2),
        new($"su {Social.Pubblici}, {Nome.Any} ha già commentato \"{Commento}\" senza aver letto il fascicolo", 2),

        // ── Esito e prossimi passi ─────────────────────────────────────────────────────────
        new($"prossimo controllo di routine: {Data}, salvo imprevisti, e ce ne saranno", 2),
        new($"per ora {Esito}", 2),
        new($"il collega di turno propone una seconda misurazione con {Strumento}; {Esito}", 3),
    ];

    /// <summary>
    /// I 36 archetipi originali (titolo + indizio), portati 1:1 dalla versione precedente
    /// (<c>lombroso.component.ts</c>/prima <c>LombrosoScanner.Verdicts</c>): stesso testo, ora
    /// come punto di partenza combinabile invece che verdetto fisso e isolato. Il titolo è il capo
    /// d'accusa, non la persona («Furto seriale di polli», non «Ladro di polli seriale»): chi si
    /// scansiona può essere chiunque, e un titolo al maschile sbaglierebbe una volta su due. Le chiavi
    /// non cambiano: l'hash del frame le sceglie per posizione.
    /// </summary>
    public override GeneratorVariant? Variant { get; } = new("archetipo", "Archetipo Lombroso",
    [
        Opt("polli", "Furto seriale di polli", "Zigomi sporgenti, mandibola ad angolo acuto e occhi all'insù da manuale: profilo da pollaio conforme in ogni misura."),
        Opt("innocente", "Innocenza sospetta", "Proporzioni del viso nella norma, occhi né all'insù né all'ingiù: nessuna stigmata rilevata — ed è proprio questo, secondo lo scanner, a insospettire."),
        Opt("doppiafila", "Recidiva da parcheggio in doppia fila", "Lieve prognatismo e angolo della mandibola da bulldog: mascella di chi non arretra di un centimetro, tanto meno in retromarcia."),
        Opt("barsport", "Sovversione da bar sport", "Seni frontali pronunciati e arcata sopraccigliare a tenda: la fronte grida \"arbitro venduto\" da sola."),
        Opt("distributori", "Manomissione di distributori automatici", "Mani grandi rispetto al busto, ergografo compatibile con lo scuotimento energico."),
        Opt("poste", "Evasione della fila alle Poste", "Mandibola sviluppata e squadrata, da corso di bellezza maschile riuscito, tipica di chi si intrufola senza chiedere permesso."),
        Opt("code", "Taglio sistematico delle code al supermercato", "Orecchie a manico d'ansa e lieve asimmetria del padiglione: nell'atlante del 1876 era già un classico."),
        Opt("whatsapp", "Sabotaggio di gruppi WhatsApp", "Asimmetria cranica lieve, compatibile con il \"rispondo dopo\"."),
        Opt("ombrellone", "Occupazione abusiva di ombrellone", "Zigomi larghi, sguardo da predatore e indice cranico da mattiniero seriale: primo in spiaggia, primo ovunque."),
        Opt("disabili", "Falsa invalidità nel parcheggio disabili", "Fronte sfuggente e occhi che cadono verso l'esterno: il Museo di Torino non avrebbe avuto dubbi."),
        Opt("parmigiano", "Rosicchiamento di parmigiano altrui dal frigo condiviso", "Narici dilatate, compatibili con un fiuto da stagionatura abusiva."),
        Opt("rispondiatutti", "Molestie seriali col pulsante \"rispondi a tutti\"", "Mandibola pronunciata e proporzioni del viso da manuale, tipica di chi ricade sempre nel reply-all."),
        Opt("chad30", "Docenza del corso \"Diventa Chad in 30 giorni\"", "Mascella da miniatura di YouTube, occhi all'insù corretti in post-produzione: l'antropometro non mente, il pacchetto Premium sì."),
        Opt("integratori", "Spaccio di integratori per la mascella", "Scorta di flaconi \"BoneBroth Maxxer\" nel bagagliaio, mandibola pubblicizzata come \"chirurgicamente naturale\"."),
        Opt("piramide", "Fondazione di una piramide di affiliazioni in criptovalute", "Zigomi da webinar, sorriso da landing page: promette il 10x a chi entra prima delle 23:59."),
        Opt("redpillimm", "Coaching della \"red pill\" immobiliare", "Fronte ampia da stratega, portafoglio da principiante: il vero investimento resta il suo corso da 997€."),
        Opt("seduzione", "Truffa di corsi di seduzione via videochiamata", "Occhi all'insù disegnati col trucco, voce da podcast motivazionale: \"sguardo da predatore\" garantito o rimborso (mai)."),
        Opt("calibri", "Rivendita di calibri e gadget da looksmaxxing sul Marketplace", "Un calibro di plastica e un \"mewing trainer\" di gomma: l'antropometro certifica solo la truffa, non la mascella."),
        Opt("nft", "Promozione di NFT del \"volto perfetto\"", "Midface ratio calcolato su un'immagine generata, portafoglio crypto vuoto da tre cicli di mercato consecutivi."),
        Opt("multilivello", "Militanza non retribuita in un multilivello di proteine", "Zigomi enfatizzati dal filtro, scorta di barrette invendute in garage: indice cranico da chi ci crede ancora."),
        Opt("mewing", "Fondazione della setta del \"mewing estremo\"", "Mandibola serrata H24 nonostante il parere contrario del dentista da anni, seguaci convinti comunque."),
        Opt("coachforum", "Coaching di looksmaxxing certificato da un forum", "Diploma auto-rilasciato, angolo della mascella misurato con un righello dell'IKEA: stessa serietà del calibro, zero credenziali in più."),
        Opt("affiliato3", "Affiliazione di terzo livello in una piramide di corsi motivazionali", "Presentazione da quaranta slide, unico guadagno reale quello di chi gliel'ha venduta."),
        Opt("cryptoidolo", "Investimento nella criptovaluta lanciata da un idolo della \"red pill\"", "Certezza incrollabile che sia \"la prossima Bitcoin\": portafoglio già a -97%, mascella inalterata."),
        Opt("bootcamp", "Reduce del bootcamp \"Alpha Transformation Weekend\"", "Felpa del corso ancora addosso, prognatismo da chi sostiene ancora che valesse i 1.500€."),
        Opt("scout", "Sostegno instancabile agli scout", "Nodo Savoia già pronto nel taschino, mandibola quadrata da capo-reparto: fedeltà al giglio rilevata anche a quarant'anni suonati."),
        Opt("postonlibero", "Occupazione di un parcheggio non ancora libero", "Piedi piantati sulla striscia bianca: mascella da guardia giurata non retribuita, il posto è già suo."),
        Opt("incontinente", "Incontinenza verbale cronica", "Midface iperattivo, nessuna pausa articolatoria rilevata dallo scanner: il flusso prosegue anche in assenza di ascoltatori."),
        Opt("sovrapponitore", "Sovrapposizione seriale alle conversazioni altrui", "Mandibola già in movimento mentre l'interlocutore è a metà frase: ha sempre \"giusto una cosa veloce\" da aggiungere."),
        Opt("sminuitore", "Sminuimento professionale dei problemi altrui", "Sopracciglio sollevato in automatico a ogni lamentela ricevuta, seguito immancabilmente da \"eh ma io ho avuto di peggio\"."),
        Opt("pedante", "Correzione compulsiva e pedante", "Indice cranico da enciclopedia vivente, mandibola pronta a intervenire su ogni congiuntivo sbagliato altrui — richiesto o meno."),
        Opt("telefonoauto", "Guida con lo sguardo fisso sul telefono", "Canthal tilt rivolto verso il basso, verso lo schermo, non verso la strada: priorità alterate secondo ogni misurazione."),
        Opt("telefonoparla", "Telefono in mano mentre gli altri parlano", "Sguardo da predatore puntato altrove, sul telefono, mentre annuisce a un discorso che non sta ascoltando."),
        Opt("lamentoso", "Lamentela cronica", "Rughe di espressione già scavate in assetto permanente \"poteva andare peggio, e infatti\"."),
        Opt("glaciale", "Risposte perennemente glaciali", "Temperatura del tono costantemente sotto zero indipendentemente dalla domanda ricevuta: un \"ok\" è già un'apertura generosa."),
        Opt("mansplainer", "Mansplaining seriale", "Sopracciglio inarcato in modalità \"lascia che ti spieghi\": proporzioni del viso di chi crede di aver capito tutto per primo."),
    ]);

    private static GeneratorVariantOption Opt(string key, string titolo, string indizio) =>
        new(key, titolo, new Dictionary<string, IReadOnlyList<Frase>>
        {
            [Indizio.Key] = [indizio],
        });
}
