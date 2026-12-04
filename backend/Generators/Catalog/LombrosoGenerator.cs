using Nome = Backend.Generators.SharedContent.Nome;
using City = Backend.Generators.SharedContent.City;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Parente = Backend.Generators.SharedContent.Parente;
using Eta = Backend.Generators.SharedContent.Eta;
using Giorni = Backend.Generators.SharedContent.Giorni;
using Social = Backend.Generators.SharedContent.Social;
using Marketplace = Backend.Generators.SharedContent.Marketplace;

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
    /// ergografo, craniometro di Broca), altri assurdi per estensione: prima era un solo strumento
    /// fisso citato sempre uguale nel Core, ora un Tag come gli altri, varietà a ogni generazione.</summary>
    internal static readonly Tag Strumento = new("lombroso-strumento")
    {
        "l'antropometro di legno",
        "l'estesiometro per la soglia del dolore",
        "l'ergografo per la fatica muscolare",
        "il craniometro di Broca, requisito al museo",
        "un calibro da falegname riadattato",
        "il dinamometro a molla, tarato l'ultima volta nel secolo scorso",
    };

    /// <summary>Gergo misto: i termini VERI di Lombroso (indice cefalico, angolo facciale, bernoccolo
    /// dell'onestà — vedi MEASURING_STEPS nel frontend) accanto a quelli altrettanto pseudo-scientifici
    /// del looksmaxxing da forum (canthal tilt, gonial angle, midface ratio, hunter eyes): la stessa
    /// ossessione di misurare il volto per dedurne un giudizio assoluto, un secolo e mezzo dopo.</summary>
    internal static readonly Tag Gergo = new("lombroso-gergo")
    {
        "l'indice cefalico", "l'angolo facciale", "il bernoccolo dell'onestà",
        "il canthal tilt", "il gonial angle", "il midface ratio", "lo sguardo da hunter eyes",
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
    };

    /// <summary>
    /// Prova debole, COMBINATA: nome + città + professione in un'unica frase riusabile — stesso
    /// principio di annidamento di Incel/Complotto (una voce di Tag che è essa stessa un'interpolazione
    /// con altri Tag dentro, non solo testo fisso). Va dichiarata DOPO i Tag che cita (Nome/City/
    /// Professioni sono condivisi, sempre pronti; l'ordine conta solo per i campi di QUESTA classe).
    /// </summary>
    internal static readonly Tag ProvaDebole = new("lombroso-prova-debole")
    {
        new($"un testimone di nome {Nome.Any}, residente a {City.Any}, giura di aver riconosciuto il soggetto sul luogo dei fatti, dopo averlo visto in foto una sola volta", 2),
        new($"il fascicolo cita un {Professioni.M} di {City.Any} come consulente, pagato ma mai interpellato", 2),
        new($"un {Professioni.M} anonimo ha segnalato tutto da {City.Any}, salvo ritrattare {Giorni.Any}", 2),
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
        // ── Prova debole (nome+città+professione annidati, vedi ProvaDebole) ──────────────
        new($"{ProvaDebole}", 2),
        new($"{ProvaDebole}, ma tutto crolla appena arriva {Strumento}", 3),

        // ── Strumentazione e gergo, variabili a ogni scatto ───────────────────────────────
        new($"{Strumento} assegna un indice di sospettosità di {60..99} su 100", 2),
        new($"Secondo {Strumento}, {Gergo} è fuori norma di almeno {2..15} punti", 3),
        new($"{Gergo} risulta borderline: né innocente né colpevole, ma lo scanner non contempla vie di mezzo", 2),
        new($"{Gergo} viene ricontrollato tre volte: il valore cambia ogni volta, il verdetto no", 3),

        // ── Il metodo che si conferma da solo ─────────────────────────────────────────────
        new($"La correlazione fra {Gergo} e il capo d'accusa è stata stabilita su un campione di {5..12} persone, tutte già sospettate in partenza", 3),
        new($"Il rapporto tecnico definisce {Gergo} \"indicativo\", e precisa che \"indicativo\" è un termine tecnico", 3),
        new($"{Strumento} è stato calibrato sul verdetto atteso, per ridurre gli errori di misura", 3),

        // ── Precedenti e statistiche pseudo-scientifiche ──────────────────────────────────
        new($"Secondo l'atlante, chi presenta questa stigmata ha in media {18..70} precedenti, sempre per lo stesso episodio", 2),
        new($"Età presunta secondo l'ergografo: {Eta.Adulto} anni, ma nelle foto segnaletiche dimostra di meno", 2),
        new($"Il fascicolo digitale segna {2..9} procedimenti pendenti, tutti aperti di {Giorni.Any}", 2),

        // ── Parente/testimoni di famiglia (Parente.M per l'accordo, vedi sopra) ───────────
        new($"Un {Parente.M} del soggetto conferma di aver sempre avuto dei dubbi, ma solo dopo aver letto il verdetto", 3),
        new($"Un {Parente.M} del soggetto produce come prova una foto di {2..15} anni fa, comunque ammissibile", 2),

        // ── Giudiziario/burocratico, con città (ExclusiveGroups la limita a una sola comparsa) ──
        new($"Prossima udienza fissata a {City.Any}, ma nessuno ha ancora trovato l'aula", 2),
        new($"Il verbale, redatto a {City.Any}, riporta {Gergo} sbagliato per errore di trascrizione: il verdetto non cambia", 2),

        // ── Eco social/commerciale del verdetto ───────────────────────────────────────────
        new($"Un annuncio su {Marketplace.Any} venderebbe già la \"vera storia\" del soggetto per {5..40} euro, spese di spedizione escluse", 2),
        new($"Su {Social.Any} circola già uno screenshot del verdetto, con didascalia \"chiamate un {Professioni.M}\"", 2),
        new($"Su {Social.Any}, {Nome.Any} ha già commentato \"lo sapevo\" senza aver letto il fascicolo", 2),

        // ── Esito e prossimi passi ─────────────────────────────────────────────────────────
        new($"Prossimo controllo di routine: {Giorni.Any}, salvo imprevisti, e ce ne saranno", 2),
        new($"Per ora {Esito}", 2),
        new($"Il collega di turno propone una seconda misurazione con {Strumento}; {Esito}", 3),
    ];

    /// <summary>
    /// I 36 archetipi originali (titolo + indizio), portati 1:1 dalla versione precedente
    /// (<c>lombroso.component.ts</c>/prima <c>LombrosoScanner.Verdicts</c>): stesso testo, ora
    /// come punto di partenza combinabile invece che verdetto fisso e isolato.
    /// </summary>
    public override GeneratorVariant? Variant { get; } = new("archetipo", "Archetipo Lombroso",
    [
        Opt("polli", "Ladro di polli seriale", "Zigomi sporgenti, gonial angle acuto e canthal tilt positivo da manuale: profilo da pollaio conforme in ogni misura."),
        Opt("innocente", "Innocente ma sospetto", "Midface ratio nella norma, canthal tilt neutro: nessuna stigmata rilevata — ed è proprio questo, secondo lo scanner, a insospettire."),
        Opt("doppiafila", "Recidivo da parcheggio in doppia fila", "Lieve prognatismo e gonial angle da bulldog: mascella di chi non arretra di un centimetro, tanto meno in retromarcia."),
        Opt("barsport", "Sovversivo da bar sport", "Seni frontali pronunciati e arcata sopraccigliare a tenda: la fronte grida \"arbitro venduto\" da sola."),
        Opt("distributori", "Manomettitore di distributori automatici", "Mani grandi rispetto al busto, ergografo compatibile con lo scuotimento energico."),
        Opt("poste", "Evasore della fila alle Poste", "Mandibola sviluppata e gonial angle da looksmaxxing riuscito, tipica di chi si intrufola senza chiedere permesso."),
        Opt("code", "Tagliatore di code al supermercato", "Orecchie a manico d'ansa e lieve asimmetria del padiglione: nell'atlante del 1876 era già un classico."),
        Opt("whatsapp", "Sabotatore di gruppi WhatsApp", "Asimmetria cranica lieve, compatibile con il \"rispondo dopo\"."),
        Opt("ombrellone", "Occupante abusivo di ombrellone", "Zigomi larghi, sguardo da hunter eyes e indice cranico da mattiniero seriale: primo in spiaggia, primo ovunque."),
        Opt("disabili", "Falso invalido nel parcheggio disabili", "Fronte sfuggente e canthal tilt negativo: il Museo di Torino non avrebbe avuto dubbi."),
        Opt("parmigiano", "Rosicatore di parmigiano altrui dal frigo condiviso", "Narici dilatate, compatibili con l'intenditore furtivo."),
        Opt("rispondiatutti", "Molestatore seriale del pulsante \"rispondi a tutti\"", "Mandibola pronunciata e midface ratio da manuale, tipica del reply-all recidivo."),
        Opt("chad30", "Guru del corso \"Diventa Chad in 30 giorni\"", "Gonial angle da miniatura di YouTube, canthal tilt corretto in post-produzione: l'antropometro non mente, il pacchetto Premium sì."),
        Opt("integratori", "Rivenditore di integratori per il gonial angle", "Scorta di flaconi \"BoneBroth Maxxer\" nel bagagliaio, mandibola pubblicizzata come \"chirurgicamente naturale\"."),
        Opt("piramide", "Fondatore di una piramide di affiliazioni in criptovalute", "Zigomi da webinar, sorriso da landing page: promette il 10x a chi entra prima delle 23:59."),
        Opt("redpillimm", "Life coach della \"red pill\" immobiliare", "Fronte ampia da stratega, portafoglio da esordiente: il vero investimento resta il suo corso da 997€."),
        Opt("seduzione", "Truffatore di corsi di seduzione via videochiamata", "Canthal tilt disegnato col trucco, voce da podcast motivazionale: \"hunter eyes\" garantite o rimborso (mai)."),
        Opt("calibri", "Rivenditore di calibri e gadget da looksmaxxing sul Marketplace", "Un calibro di plastica e un \"mewing trainer\" di gomma: l'antropometro certifica solo la truffa, non la mascella."),
        Opt("nft", "Promotore di NFT del \"volto perfetto\"", "Midface ratio calcolato su un'immagine generata, portafoglio crypto vuoto da tre cicli di mercato consecutivi."),
        Opt("multilivello", "Ambasciatore non retribuito di un multilivello di proteine", "Zigomi enfatizzati dal filtro, scorta di barrette invendute in garage: indice cranico da chi ci crede ancora."),
        Opt("mewing", "Fondatore della setta del \"mewing estremo\"", "Mandibola serrata H24 nonostante il dentista lo sconsigli da anni, seguaci convinti comunque."),
        Opt("coachforum", "Coach di looksmaxxing certificato da un forum", "Diploma auto-rilasciato, gonial angle misurato con un righello dell'IKEA: stessa serietà del calibro, zero credenziali in più."),
        Opt("affiliato3", "Affiliato di terzo livello in una piramide di corsi motivazionali", "Presentazione da quaranta slide, unico guadagno reale quello di chi gliel'ha venduta."),
        Opt("cryptoidolo", "Investitore nella criptovaluta lanciata dal suo idolo da \"red pill\"", "Convinto sia \"la prossima Bitcoin\": portafoglio già a -97%, canthal tilt inalterato."),
        Opt("bootcamp", "Ex allievo del bootcamp \"Alpha Transformation Weekend\"", "Certificato plastificato in tasca, prognatismo da chi sostiene ancora sia valso i 1.500€."),
        Opt("scout", "Sostenitore instancabile degli scout", "Nodo Savoia già pronto nel taschino, mandibola quadrata da capo-reparto: fedeltà al giglio rilevata anche a quarant'anni suonati."),
        Opt("postonlibero", "Occupante di un parcheggio non ancora libero", "Piedi piantati sulla striscia bianca: gonial angle da guardiano non retribuito, il posto è già suo."),
        Opt("incontinente", "Incontinente verbale cronico", "Midface iperattivo, nessuna pausa articolatoria rilevata dallo scanner: il flusso prosegue anche in assenza di ascoltatori."),
        Opt("sovrapponitore", "Sovrapponitore seriale di conversazioni altrui", "Mandibola già in movimento mentre l'interlocutore è a metà frase: ha sempre \"giusto una cosa veloce\" da aggiungere."),
        Opt("sminuitore", "Sminuitore professionista dei problemi altrui", "Sopracciglio sollevato in automatico a ogni lamentela ricevuta, seguito immancabilmente da \"eh ma io ho avuto di peggio\"."),
        Opt("pedante", "Pedante correttore compulsivo", "Indice cranico da enciclopedia vivente, mandibola pronta a intervenire su ogni congiuntivo sbagliato altrui — richiesto o meno."),
        Opt("telefonoauto", "Automobilista con lo sguardo fisso sul telefono", "Canthal tilt rivolto verso il basso, verso lo schermo, non verso la strada: priorità alterate secondo ogni misurazione."),
        Opt("telefonoparla", "Interlocutore che guarda il telefono mentre gli parli", "Hunter eyes puntati altrove, sul telefono, mentre annuisce a un discorso che non sta ascoltando."),
        Opt("lamentoso", "Lamentoso cronico", "Rughe di espressione già scavate in assetto permanente \"poteva andare peggio, e infatti\"."),
        Opt("glaciale", "Rispondente perennemente glaciale", "Temperatura del tono costantemente sotto zero indipendentemente dalla domanda ricevuta: un \"ok\" è già un'apertura generosa."),
        Opt("mansplainer", "Mansplainer seriale", "Sopracciglio inarcato in modalità \"lascia che ti spieghi\": midface ratio di chi crede di aver capito tutto per primo."),
    ]);

    private static GeneratorVariantOption Opt(string key, string titolo, string indizio) =>
        new(key, titolo, new Dictionary<string, IReadOnlyList<string>>
        {
            [Indizio.Key] = [indizio],
        });
}
