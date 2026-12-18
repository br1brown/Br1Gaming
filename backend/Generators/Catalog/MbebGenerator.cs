
// Alias tipizzati per i contenuti condivisi: niente stringhe magiche nei segnaposto.
using AppIncontri = Backend.Generators.SharedContent.AppIncontri;
using City = Backend.Generators.SharedContent.City;
using Cognome = Backend.Generators.SharedContent.Cognome;
using Eta = Backend.Generators.SharedContent.Eta;
using Gruppi = Backend.Generators.SharedContent.Gruppi;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Nome = Backend.Generators.SharedContent.Nome;
using Fornitore = Backend.Generators.SharedContent.Fornitore;
using Parente = Backend.Generators.SharedContent.Parente;
using Piatti = Backend.Generators.SharedContent.Piatti;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Social = Backend.Generators.SharedContent.Social;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;
using Vip = Backend.Generators.SharedContent.Vip;
using DateRangeSlot = Backend.Generators.SharedContent.DateRangeSlot;

namespace Backend.Generators.Catalog;

/// <summary>Maschio Bianco Etero Basico (MBEB). Fa da base per l'Incel, che lo dichiara in <c>ComposeWith</c>.</summary>
public sealed class MbebGenerator : GeneratorBase
{
    // Segnaposto del generatore, tipizzati. INTERNAL (non private) quelli che l'Incel — che compone
    // con questo master via ComposeWith — riusa per estendere le liste e citarle nelle sue frasi.
    // ── PEZZI PICCOLI: dichiarati per primi (gli initializer statici corrono in ordine di file, e un tag
    // citato prima della sua dichiarazione sarebbe nullo). Si ricompongono nelle liste grandi e nel Core.
    // INTERNAL quelli che l'Incel estende o cita. ──

    /// <summary>Il ruolo della donna nella sua vita, dopo "sua" (femminile singolare, senza articolo).</summary>
    internal static readonly Tag RuoloDonna = new("ruolo_donna_mbeb")
    {
        ("ex moglie", 3), ("ragazza", 2), ("ex-collega idealizzata", 3), ("prima compagna", 2),
        ("ultima fidanzata", 2), ("ex-fidanzata", 2), ("insegnante delle medie", 2),
        ("compagna di banco delle medie", 2), ("istruttrice di zumba", 2), ("ex del liceo", 2),
    };

    /// <summary>Le figure che portano anche il nome di battesimo ("sua amica Giulia").</summary>
    internal static readonly Tag ConoscenteDonna = new("conoscente_donna_mbeb")
    {
        "amica", "vicina di casa", "collega", "ex", "compagna di classe",
    };

    /// <summary>Come lei lo ha respinto: invariabile, dopo "che". L'Incel estende la lista con la sua vena.</summary>
    internal static readonly Tag Rifiuto = new("rifiuto_mbeb")
    {
        ("lo ha ignorato", 3), ("non lo ha mai calcolato", 3), ("gli ha dato buca", 3),
        ("gli ha lasciato il visualizzato", 3), ("ha finto di non conoscerlo", 2),
        ("gli ha dato un numero di telefono falso", 3), ("lo ha bloccato ovunque", 2),
    };

    /// <summary>Gli argomenti dei video che guarda (con l'articolo: "i video sulle monete d'argento").</summary>
    internal static readonly Tag TemaVideo = new("tema_video_mbeb")
    {
        "le monete d'argento", "i motori", "le criptovalute", "il testosterone", "la dieta carnivora",
        "il mattone come investimento", "le auto d'epoca", "la pesca alla carpa", "i trattori d'epoca",
        "le docce fredde alle cinque del mattino",
    };

    /// <summary>Su cosa investe "come bene rifugio" (con l'articolo).</summary>
    internal static readonly Tag BeneRifugio = new("bene_rifugio_mbeb")
    {
        "le monete d'argento", "i lingotti d'oro", "le figurine Panini", "i Lego ancora nella scatola",
        "il vino in damigiana", "i Rolex", "le schede telefoniche della Sip", "i francobolli del Vaticano",
    };

    /// <summary>L'attrezzo del maschio basico: tutti maschili singolari, così reggono "usato", "comprato".</summary>
    internal static readonly Tag Attrezzo = new("attrezzo_mbeb")
    {
        "il barbecue a gas", "il trapano avvitatore", "il tosaerba robot", "il drone con la telecamera",
        "il gommone", "il compressore", "il kayak gonfiabile", "il saldatore a filo", "il generatore a benzina",
    };

    /// <summary>Dove l'ha comprato (con la preposizione dentro).</summary>
    internal static readonly Tag Negozio = new("negozio_mbeb")
    {
        "al Brico", "da Lidl il giovedì", new($"su {Marketplace.Any}"), "alla fiera di Verona",
        "al mercatino dell'usato", "in televendita",
    };

    /// <summary>Chi gli tiene il muso: singolare, con l'articolo ("è convinto che … ce l'abbia con lui").</summary>
    internal static readonly Tag Persecutore = new("persecutore_mbeb")
    {
        new($"l'autovelox sulla strada per {City.Any}", 3), ("il meteo", 2), ("il navigatore satellitare", 2),
        ("la macchinetta del caffè dell'ufficio", 2), ("il semaforo sotto casa", 2),
        ("la sbarra del parcheggio dell'ospedale", 2), ("il correttore automatico", 2),
        ("il contatore della luce", 2),
    };

    /// <summary>Cosa spiega, non richiesto, a pranzo o al bar (dopo "spiegando").</summary>
    internal static readonly Tag Comizio = new("comizio_mbeb")
    {
        ("come andrebbe governato il paese", 3), ("come si aggiusterebbe il paese", 3),
        ("come allenerebbe lui la Nazionale", 2), ("come si sistemano le pensioni in una settimana", 2),
        ("perché l'euro è stato una fregatura", 2), ("come si risolve la crisi in Medio Oriente", 2),
        ("che ai suoi tempi il servizio militare raddrizzava tutti", 2),
    };

    /// <summary>La macchina (complemento oggetto di "guida").</summary>
    internal static readonly Tag Auto = new("auto_mbeb")
    {
        "la sua utilitaria a rate", "la Panda del 2004", "il SUV in leasing", "la Golf col subwoofer nel bagagliaio",
        new($"la Multipla del {Parente.AnzianoDiSangue.M}"), "la Punto con l'alettone", "l'Audi presa a chilometro zero (nel 2011)",
    };

    /// <summary>Cosa tiene a palla in macchina (dopo "con").</summary>
    internal static readonly Tag Musica = new("musica_mbeb")
    {
        "il reggaeton", "la techno anni Novanta", "Radio Deejay", "Vasco", "la radio del traffico",
        "il liscio romagnolo", "la compilation dell'autogrill",
    };

    /// <summary>Un rinforzo invariabile del difetto (il soggetto è sempre lui, maschile).</summary>
    internal static readonly Tag Rincaro = new("rincaro_mbeb")
    {
        "all'estremo", "fino al midollo", "senza precedenti", "al punto giusto", "senza vergogna",
        "come non mai", "a tempo pieno", "con orgoglio", "certificato ISO 9001", "con tanto di attestato",
        "fino all'ultimo capello",
    };

    /// <summary>Chi lo giudica (con l'articolo o il possessivo: regge "da …" e "anche … dice").</summary>
    internal static readonly Tag Testimone = new("testimone_mbeb")
    {
        ("il suo migliore amico", 3), ("il suo psicologo", 2), new($"il suo {Fornitore.M}", 3),
        new($"suo {Parente.Pari.M}", 2), new($"sua {Parente.Anziano.F}", 2), ("il prete che lo ha cresimato", 2),
        ("l'amministratore di condominio", 2),
    };

    /// <summary>Una faccenda banale, all'infinito: la fa solo se c'è lei (o non la fa). L'Incel la cita.</summary>
    internal static readonly Tag Faccenda = new("faccenda_mbeb")
    {
        "avviare la lavatrice", "restituire un capo in negozio", "comprarsi un paio di jeans",
        "scegliere il regalo per sua madre", new($"prenotare dal suo {Fornitore.Studio.M}"), "comprare il detersivo giusto",
        "fare il cambio dell'armadio", "accendere il forno",
    };

    /// <summary>Chi gli rivolge la parola nei posti pubblici (con l'articolo).</summary>
    internal static readonly Tag Interlocutore = new("interlocutore_mbeb")
    {
        ("il cameriere", 3), new($"la cassiera del supermercato di {City.Any}", 3), ("il commesso", 2),
        new($"il suo {Fornitore.M}", 4), new($"la sua {Fornitore.F}", 2), new($"la segretaria del suo {Fornitore.Studio.M}", 2),
        new($"il vicino {Nome.M} {Cognome.Any}", 2),
    };

    /// <summary>La domanda che lo manda nel pallone (dopo "che gli chiede").</summary>
    internal static readonly Tag Domanda = new("domanda_mbeb")
    {
        "se l'acqua la vuole liscia o gassata", "se vuole il sacchetto", "se ha la tessera punti",
        "_‘ha bisogno di aiuto?’_", "come vuole i capelli", "se vuole lo scontrino", "se è tutto a posto",
    };

    /// <summary>Le richieste al locale (all'infinito, prima di "al ‘…’").</summary>
    internal static readonly Tag RichiestaLocale = new("richiesta_locale_mbeb")
    {
        "chiedere lo scontrino", "chiedere il conto", "chiedere la password del Wi-Fi",
        "chiedere dov'è il bagno", "chiedere un bicchiere d'acqua del rubinetto", "chiedere di spostare il tavolo",
    };

    /// <summary>Dove si fa la fila (con la preposizione dentro).</summary>
    internal static readonly Tag Sportello = new("sportello_mbeb")
    {
        new($"alle poste di {City.Any}", 3), ("all'anagrafe", 2), ("in banca", 2), ("alla motorizzazione", 2),
        ("al CUP dell'ospedale", 2),
    };

    /// <summary>A chi non sa dire di no (dopo "a").</summary>
    internal static readonly Tag Questuante = new("questuante_mbeb")
    {
        new($"chi gli porge un volantino in centro a {City.Any}", 3), ("chi gli offre un assaggio al supermercato", 2),
        ("il ragazzo delle associazioni con la pettorina", 2), ("il venditore di rose al ristorante", 2),
        ("il promoter della fibra ottica", 2),
    };

    /// <summary>Dove lo scrive o lo ripete (con la preposizione dentro).</summary>
    internal static readonly Tag Chat = new("chat_mbeb")
    {
        ("nel gruppo di famiglia su WhatsApp", 3), ("nella chat del calcetto", 2), ("nel gruppo del condominio", 2),
        ("nel gruppo Facebook del paese", 2), ("nella chat degli ex compagni di classe", 2),
    };

    /// <summary>A chi lo ripete (dopo "a").</summary>
    internal static readonly Tag Pubblico = new("pubblico_mbeb")
    {
        ("chiunque si sieda accanto a lui", 3), ("chiunque incroci in ascensore", 2), ("ogni cameriere che gli capita", 2),
        new($"suo {Parente.Pari.M}, che non ne può più", 2), ("il tizio del distributore automatico", 2),
    };

    /// <summary>Marche d'orologio, senza articolo (lo mette la voce: "un Rolex").</summary>
    internal static readonly Tag MarcaOrologio = new("marca_orologio_mbeb")
    {
        "Rolex", "Patek Philippe", "Audemars Piguet", "Omega", "Cartier", "Hublot", "Breitling", "Tag Heuer",
        "Panerai", "Richard Mille", "Festina", "Casio d'oro",
    };

    /// <summary>Da dove arriva l'orologio: participio maschile, regge con ogni marca.</summary>
    internal static readonly Tag ProvenienzaOrologio = new("provenienza_orologio_mbeb")
    {
        "preso all'autogrill", new($"comprato su {Marketplace.Any}"), "comprato dal marocchino in spiaggia",
        "vinto alla pesca di beneficenza", new($"ereditato da suo {Parente.Anziano.M}"),
        "comprato a rate in dodici mesi",
    };

    /// <summary>Il "quando" della nostalgia, in apertura di frase.</summary>
    internal static readonly Tag TempiAndati = new("tempi_andati_mbeb")
    {
        "una volta", "ai miei tempi", "quando c'era la lira,", "negli anni Ottanta", "quando c'era il militare,",
    };

    /// <summary>Com'era il mondo una volta (all'imperfetto, regge dopo ogni "quando").</summary>
    internal static readonly Tag Nostalgia = new("nostalgia_mbeb")
    {
        ("le donne erano più femminili", 3), ("si scherzava senza che nessuno si offendesse", 3),
        ("i bambini giocavano in strada e nessuno chiamava gli assistenti sociali", 3),
        ("si lasciava la macchina aperta", 2), ("con mille lire facevi la spesa", 2),
        ("il calcio era un'altra cosa", 2), ("un uomo si riconosceva dalla stretta di mano", 2),
        ("si fumava in ospedale e si stava benissimo", 2),
    };

    /// <summary>La figura in cui si riconosce (maschile singolare, senza articolo). L'Incel la estende.</summary>
    internal static readonly Tag Figura = new("figura_mbeb")
    {
        "lupo", "guerriero", "viandante", "cavaliere", "navigatore", "eremita", "samurai", "falco", "orso",
    };

    /// <summary>La qualità della figura: maschile o invariabile. L'Incel la estende.</summary>
    internal static readonly Tag Qualita = new("qualita_mbeb")
    {
        "solitario", "silenzioso", "errante", "moderno", "senza armatura", "in acque turbolente", "taciturno",
        "senza padroni", "della notte", "di provincia",
    };

    /// <summary>La base del suo carattere (maschile singolare): si combina col <see cref="Rinforzo"/>.</summary>
    internal static readonly Tag VibeBase = new("vibe_base_mbeb")
    {
        "pessimista", "insicuro", "frustrato", "permaloso", "musone", "boomer", "rosicone", "lamentoso",
        "geloso", "saccente",
    };

    /// <summary>Il rinforzo del carattere: invariabile.</summary>
    internal static readonly Tag Rinforzo = new("rinforzo_mbeb")
    {
        "cronico", "rabbioso", "rancoroso", "nell'anima", "di professione", "patentato", "col clacson facile",
        "a tempo pieno", "da bar",
    };

    internal static readonly Tag Donne = new("donne")
    {
        ("mogl… cioè, ex moglie", 4),
        // Niente parenti da soli: le frasi la mettono dove sta una partner («mollato dalla…», «geloso
        // della…»), e «la prozia» o «la madre» lì diventano un'altra storia. Il parente resta solo come
        // legame col miglior amico, più sotto.
        new($"sua {RuoloDonna}", 12),
        new($"sua {ConoscenteDonna} {Nome.F}", 9),
        ("_‘sua donna’_", 2),
        new($"ex-moglie del suo miglior amico", 4),
        new($"{Parente.Pari.F} del suo miglior amico", 4),
        // Mestieri al femminile (Professioni.F): la donna-oggetto ha anche un lavoro, usata come i mestieri
        // maschili del soggetto. Forme profession-neutre (nessun "del bar…") così concordano con qualunque
        // mestiere pescato; l'articolo lo mette il template ("la/dalla {Donne}", elisione dall'armonizzatore).
        new($"{Professioni.F} che {Rifiuto}", 9),
        new($"{Professioni.F} conosciuta su {Social.Any}", 3),
        new($"{Professioni.F} conosciuta su {AppIncontri.Etero}", 2),
    };

    internal static readonly Tag Idoli = new("idoli")
    {
        ("Elon Musk", 2),
        ("Sgarbi", 2),
        ("big Luca", 2),
        ("Marco Travaglio", 2),
        ("Povia", 2),
        ("Mario Giordano", 2),
        ("Diego Fusaro", 2),
        ("Gianluigi Paragone", 2),
        ("Vittorio Feltri", 2),
        ("il generale Vannacci", 3),
        new($"{Vip.Any}", 6),
        new($"quel tizio che fa i video su {TemaVideo}", 4),
        new($"quel tizio di {City.Any} che fa i video su {TemaVideo}", 2),
        new($"il {Professioni.Neutre} del quartiere", 2),
    };

    internal static readonly Tag Ossessioni = new("ossessioni")
    {
        // Tutte con l'articolo: le frasi le citano come oggetto ("è in fissa con una cosa: …",
        // "specialità: …", "ai miei tempi bastava …"), e un nome nudo accanto a uno con l'articolo stonava.
        ("il padel", 2),
        ("il fantacalcio", 2),
        ("la grigliata della domenica", 3),
        ("le automobili fighissime", 2),
        ("i bei vecchi tempi", 3),
        ("il calcetto con i colleghi", 3),
        ("la birra artigianale", 2),
        new($"i video di {Social.Profili} su {TemaVideo}", 4),
        ("il fai-da-te", 2),
        ("i discorsi motivazionali", 2),
        new($"{Attrezzo} da {300..900} euro usato {2..4} volte l'anno", 4),
        new($"{BeneRifugio} come bene rifugio", 4),
        new($"{Attrezzo} comprato {Negozio}", 4),
        ("il navigatore satellitare montato di traverso", 3),
        ("le previsioni del meteo dell'aeronautica", 3),
    };

    // Il "hating" è diviso per NATURA del bersaglio, così ogni frase pesca il tipo giusto e non crea
    // cortocircuiti: ‘A Morte [concetto]’ non deve mai uscire su una persona reale (diffamazione), e
    // "non è mica come [persona]" vuole un individuo, non una ZTL. {Hating} resta l'unione (l'"Any")
    // per le frasi generiche di sempre.
    // Persone REALI nominate: usare solo in contesti miti, MAI su liste nere / "a morte".
    internal static readonly Tag HatingPersone = new("hating-persone")
    {
        ("Fedez", 2),
        ("Chiara Ferragni", 2),
        ("Selvaggia Lucarelli", 2),
        ("Saviano", 2),
        ("Luciana Littizzetto", 2),
        ("Achille Lauro", 2),
        ("Alessandro Zan", 2),
        ("Elly Schlein", 2),
        ("Roberto Saviano", 2),
        ("Michela Murgia", 2),
        ("quello dei Måneskin con lo smalto", 3),
        ("Damiano dei Måneskin", 2),
        ("Greta Thunberg", 2),
        ("Chef Rubio", 2),
        ("il sindaco che ha messo la ZTL", 3),
    };

    // Categorie di persone (plurali): bersaglio collettivo, non un individuo.
    internal static readonly Tag HatingGruppi = new("hating-gruppi")
    {
        ("i ciclisti in mezzo alla strada", 3),
        ("i vegani", 2),
        ("chi paga il caffè col POS", 3),
        ("i giovani che non hanno voglia di lavorare", 3),
        ("quelli del reddito di cittadinanza", 3),
        ("i runner che corrono sul marciapiede", 3),
        ("i turisti che si fermano in cima alle scale mobili", 4),
        ("quelli che parcheggiano il SUV sulle strisce pedonali", 4),
        ("i camerieri che portano il conto col QR code", 4),
        ("quelli della raccolta differenziata coi sette bidoni", 4),
        ("i condòmini che si lamentano del barbecue sul balcone", 4),
        ("gli automobilisti della corsia di sinistra che vanno piano", 4),
        ("chi mette le stories con la musica in inglese", 4),
        ("quelli che ordinano la pizza con l'ananas", 3),
        ("i vigili che multano solo lui", 3),
    };

    // Concetti / cose / fenomeni: il bersaglio "sicuro" per i contesti aggressivi.
    internal static readonly Tag HatingConcetti = new("hating-concetti")
    {
        ("i monopattini elettrici", 3),
        ("il politicamente corretto", 3),
        ("la farina di insetti", 3),
        ("le auto elettriche", 3),
        ("la musica trap", 3),
        ("le ZTL", 2),
        ("le manifestazioni per il clima", 3),
        ("gli autovelox nascosti dietro i cespugli", 4),
        ("il bollo auto", 2),
        ("le rotonde messe a caso", 3),
        ("i pagamenti col POS sotto i cinque euro", 4),
        ("le piste ciclabili disegnate sui parcheggi", 4),
        ("la carne sintetica coltivata in laboratorio", 4),
        ("le etichette col semaforo sui cibi", 4),
        ("i corsi di formazione obbligatori sul lavoro", 4),
    };

    // Unione ("Any"): {Hating} = persone ∪ gruppi ∪ concetti. Il RuntimeBuilder la compone DOPO il merge
    // della catena, così le estensioni ai sottogruppi (anche dell'incel) rifluiscono qui automaticamente.
    internal static readonly Tag Hating = Tag.Unione("hating", HatingPersone, HatingGruppi, HatingConcetti);

    // I difetti sono divisi per come reggono un bersaglio: un pregiudizio ne ha già uno suo («omofobo»,
    // «razzista»), e accanto a un {Hating} qualunque diventa un controsenso («transfobico contro i runner»).
    // Le frasi che nominano anche un bersaglio pescano solo il carattere; le altre, l'unione.
    internal static readonly Tag DifettiPregiudizio = new("difetti_pregiudizio_mbeb")
    {
        ("anti vegano", 2),
        ("omofobo", 2),
        ("transfobico", 2),
        ("razzista", 2),
        ("sessista", 2),
    };

    /// <summary>I difetti di carattere: stanno dopo «è», dopo «da» e accanto a qualunque bersaglio.</summary>
    internal static readonly Tag DifettiCarattere = new("difetti_carattere_mbeb")
    {
        ("complottista", 2),
        ("retrogrado", 2),
        ("bigotto", 2),
        ("indelicato", 2),
        ("cinico", 2),
        ("intollerante", 2),
        ("egoista", 2),
        ("aggressivo", 2),
        ("prepotente", 2),
        ("autoritario", 2),
        ("possessivo", 2),
    };

    internal static readonly Tag DifettiSociali = Tag.Unione("difetti_sociali", DifettiPregiudizio, DifettiCarattere);

    internal static readonly Tag Vibes = new("vibes")
    {
        ("stronzo", 2),
        new($"{VibeBase} {Rinforzo}", 12),
        ("frustrato", 2),
        ("antipatico", 2),
        ("geloso", 2),
        ("permaloso", 2),
        ("rosicone", 2),
        ("saccente", 2),
        ("borioso", 2),
        ("lamentoso", 2),
        ("perennemente incazzato", 3),
    };

    // Come si vede lui, diviso per come si comporta in frase: chi scrive l'articolo lo prende da
    // UnaPercezione (un/una accordato alla voce), chi cita senza articolo pesca dall'unione.
    internal static readonly Tag PercezioneM = new("percezione_m")
    {
        ("divorziato attempato", 2),
        ("spaccafighe", 2),
        new($"{Figura} {Qualita}", 12),
        ("eremita moderno", 2),
        ("mistero insondabile", 2),
        ("astro nascente celato", 3),
        ("lupo che non ha bisogno del branco", 3),
    };

    internal static readonly Tag PercezioneF = new("percezione_f")
    {
        ("fenice taciturna", 2),
        ("ombra errante", 2),
        ("fortezza inespugnabile", 2),
        ("anima antica", 2),
        ("leggenda vivente", 3),
        ("mente libera", 2),
        ("roccia nella tempesta", 3),
        ("volpe solitaria", 2),
        ("aquila che vola da sola", 3),
    };

    /// <summary>Aggettivi e frasi: senza articolo («si professa ‘VIRILE’»), mai dopo «un».</summary>
    internal static readonly Tag PercezioneAgg = new("percezione_agg")
    {
        ("VIRILE (così dice lui… vabbé)", 4),
        ("gentile con tutti (ci tiene a rimarcarlo ogni volta quindi lo dico: sì gentile anche con i neri)", 4),
        ("solitario come un'isola deserta", 3),
    };

    internal static readonly Tag Percezione = Tag.Unione("percezione", PercezioneM, PercezioneF, PercezioneAgg);

    /// <summary>La percezione con l'articolo già accordato: «un eremita moderno», «una fenice taciturna».</summary>
    internal static readonly Tag UnaPercezione = new("una_percezione")
    {
        new($"un {PercezioneM}", 3),
        new($"una {PercezioneF}", 3),
    };

    /// <summary>Come <see cref="UnaPercezione"/>, con la sola etichetta fra virgolette: «un _‘lupo solitario’_».</summary>
    internal static readonly Tag UnaPercezioneCitata = new("una_percezione_citata")
    {
        new($"un _‘{PercezioneM}’_", 3),
        new($"una _‘{PercezioneF}’_", 3),
    };

    internal static readonly Tag FrasiTipiche = new("frasi_tipiche")
    {
        ("le femministe esagerano, ci vuole il compromesso!", 3),
        ("vuoi la parità? allora paga anche tu al ristorante", 3),
        new($"{TempiAndati} {Nostalgia}", 9),
        new($"non si può più dire niente senza offendere {HatingGruppi}", 4),
        ("stavo scherzando! non hai senso dell'umorismo", 3),
        ("la famiglia tradizionale funzionava meglio", 3),
        new($"se è ancora single a {34..45} anni, qualcosa non va", 4),
        ("uomo vero non piange", 3),
        ("io non ho nulla contro i gay, ma certe cose non le voglio vedere in giro", 3),
        ("io sono così, prendere o lasciare", 3),
        new($"la {Donne} era una vera donna, non come quelle di adesso", 4),
        new($"la {Donne} è come tutte le femmine: vogliono tutto ma poi non sanno cosa vogliono", 4),
        ("non è razzismo, è statistiche", 3),
        ("il problema è che oggi tutti si sentono vittime", 3),
        new($"guardati un video con {Idoli} e poi ne riparliamo", 4),
        new($"io non ho niente contro {HatingGruppi}, basta che restino al loro posto", 4),
        new($"ai miei tempi bastava poco: {Ossessioni}, altro che ste storie", 4),
        new($"{TempiAndati} {Nostalgia}, altro che {HatingConcetti}", 4),
        new($"a {City.Any} certe cose non si potevano nemmeno pensare, altro che adesso", 4),
        new($"altro che {HatingConcetti}, si stava meglio quando si stava peggio", 4),
    };

    // Commenti per le frasi di VANTO ("si vanta…", "si autodefinisce…"): "per compensare qualcosa"
    // regge solo dopo un vanto; fra i generici finiva dopo frasi che non c'entravano ("suo figlio ha
    // osato chiamarlo…").
    internal static readonly Tag CommentiVanto = new("commenti_vanto")
    {
        ("ed è palesemente per compensare qualcosa", 3),
        ("e ci crede solo lui", 3),
        ("e nessuno gliel'ha mai chiesto", 3),
        ("ma i fatti, purtroppo, dicono altro", 3),
    };

    // Solo commenti DAVVERO generici: appendibili a qualsiasi frase. I parentetici legati a un
    // contesto preciso (cucina/viaggi/palestra/frequenza post) vivono inline nella loro frase d'origine.
    internal static readonly Tag CommentiSprezzantiGenerici = new("commenti_sprezzanti_generici")
    {
        ("e lo hanno capito tutti", 3),
        ("pace all'anima sua", 3),
        new($"non è mica come {HatingPersone}", 3),
        ("come volevasi dimostrare", 3),
        ("e ci crede pure", 3),
        ("roba da chiamare un esorcista", 3),
        new($"e intanto se la prende con {Hating}", 3),
        new($"e lo scrive pure {Chat}", 3),
        new($"e ancora si chiede perché la {Donne} non gli risponda più", 3),
        new($"e lo ripete a {Pubblico}", 3),
        new($"e nemmeno il suo {Professioni.Neutre} lo prende più sul serio", 3),
        ("e pretende pure gli si dia ragione", 3),
        ("e nessuno ha mai avuto il coraggio di dirglielo", 3),
        ("e anche il suo terapeuta ha mollato", 3),
        ("e sua madre gli prepara ancora la merenda", 3),
    };

    // Il grosso arriva dai piatti CONDIVISI (concordanza per genere garantita dalle liste);
    // i letterali coprono i casi che il template non può fare (elisioni, nomi fuori lista).
    internal static readonly Tag PiattiPerfetti = new("piatti_perfetti")
    {
        new($"il {Piatti.M} perfetto", 3),
        new($"la {Piatti.F} perfetta", 3),
        ("l'amatriciana perfetta", 3),
        ("la cacio e pepe perfetta", 3),
        ("il tiramisù perfetto", 3),
        ("la carbonara con la panna (che secondo lui è più cremosa)", 4),
        ("la grigliata cotta rigorosamente al sangue", 3),
        ("il ragù che deve sobbollire otto ore", 3),
        ("la pizza fatta in casa col forno di casa a 250 gradi", 4),
        new($"il {Piatti.M} come lo faceva sua {Parente.Anziano.F}", 3),
        new($"la {Piatti.F} come la faceva sua {Parente.Anziano.F}", 3),
        ("la bistecca fiorentina da tre dita", 3),
        ("le lasagne con la besciamella comprata al supermercato", 4),
        new($"gli spaghetti aglio olio e peperoncino delle {TimeSlot.Notte}", 4),
    };

    // Cose banalissime del vivere quotidiano che lo mandano nel panico: lo stereotipo del basico
    // incapace di gestire da solo le interazioni più ordinarie. Voci in infinito così entrano in
    // qualsiasi template ("terrorizzato all'idea di...", "la sua più grande paura è...").
    internal static readonly Tag TerroriQuotidiani = new("terrori_quotidiani")
    {
        new($"rispondere a {Interlocutore} che gli chiede {Domanda}", 8),
        new($"interagire con {Interlocutore}", 3),
        ("andare a fare la spesa senza le cuffie", 3),
        new($"rispondere a una telefonata da un numero sconosciuto (e se poi è la {Donne}?)", 3),
        new($"ordinare al _‘{Genera("locali").Fissato}’_ dopo aver ripetuto la frase {2..5} volte nella sua testa", 3),
        new($"{RichiestaLocale} al _‘{Genera("locali").Fissato}’_", 6),
        new($"prenotare una visita dalla dottoressa {Nome.F} {Cognome.Any} al telefono", 3),
        new($"{Faccenda} senza sua {Parente.Anziano.F} che parla per lui", 4),
        new($"{Faccenda} senza chiedere alla {Donne}", 4),
        new($"salutare {Interlocutore} in ascensore", 3),
        ("dire al barbiere come vuole i capelli (finisce sempre con _‘faccia lei’_)", 3),
        new($"attraversare il _‘{Genera("locali").Fissato}’_ pieno di gente per andare in bagno", 3),
        ("farsi servire al banco della gastronomia e dover dire i grammi", 3),
        new($"dire _‘no, grazie’_ a {Questuante}", 4),
        new($"fare la fila {Sportello} e arrivare davvero allo sportello", 4),
        new($"mandare indietro un piatto al _‘{Genera("locali").Fissato}’_ perché non è come {PiattiPerfetti}", 3),
    };

    internal static readonly Tag MarcheOrologi = new("marche_orologi")
    {
        new($"un {MarcaOrologio}", 12),
        new($"un {MarcaOrologio} {ProvenienzaOrologio}", 14),
        new($"un Daytona con la lista d'attesa di {3..9} anni", 4),
        ("un Casio d'oro (come Fantozzi)", 3),
        ("uno Swatch che spaccia per svizzero di lusso", 4),
    };

    /// <summary>Scarpe di marca riconoscibili: concordano tutte con "una … usata".</summary>
    internal static readonly Tag Scarpe = new("scarpe")
    {
        "DrMartin", "Nike", "Converse", "Vans", "Superga", "Timberland", "New Balance", "Adidas",
        "Hogan", "Puma", "Reebok", "Geox che respira", "Lotto degli anni Novanta", "Diadora",
        "Nike taroccata comprata al mercato", new($"Adidas a quattro strisce comprata su {Marketplace.Any}"),
    };


    // Etichette uniche, stessa regola dei Tag: INTERNAL quelle che l'Incel dichiara a sua volta.
    // ("fetic" stava qui per errore: il contenuto feticista è dell'incel — l'ha scovato il boot-linter.)
    internal static readonly Etichetta Vanta = new("vanta");
    internal static readonly Etichetta Definisce = new("definisce");
    private static readonly Etichetta Dice = new("dice");
    // L'età si dichiara una volta sola: due frasi con una fascia d'età (es. "receptionist di 67 anni, …"
    // e "receptionist di 67 anni, …") ripeterebbero la stessa presentazione. Il prefisso del token
    // `[eta-…]` copre tutte le fasce, fissate o no.
    internal static readonly Etichetta EtaDichiarata = new("[eta-");
    // Il mestiere apre una frase sola: «poliziotto di 26 anni…; poliziotto che ce l'ha con…» sono due
    // presentazioni. Ripeterlo a metà frase («il lavoro da poliziotto l'ha perso…») resta permesso.
    internal static readonly Etichetta MestiereInApertura = Etichetta.InApertura(Professioni.M);
    // La donna si nomina una volta sola: «tirannico con la commessa conosciuta su Bumble…; ha rotto
    // con la commessa conosciuta su Bumble…» ripete la stessa presentazione per intero.
    internal static readonly Etichetta DonnaNominata = Donne;

    /// <inheritdoc />
    public override string Slug => "mbeb";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new() { Order = 2, Name = "Maschio Bianco Etero Basico", Description = "Che uomo incontrerai sotto casa?" };

    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new() { MinPhrases = 2, MaxPhrases = 4, MinScore = 24, Separators = [". ", "; "] };

    /// <inheritdoc />
    public override Frase? Apertura => new($"## {Nome.M},\n");

    /// <inheritdoc />
    public override List<Etichetta>? UniqueLabels { get; } = [Vanta, Definisce, Dice, FrasiTipiche, EtaDichiarata, MestiereInApertura, DonnaNominata];

    /// <inheritdoc />
    public override List<string>? ExclusiveGroups { get; } = [Gruppi.Identita, FrasiTipiche.Key, Donne.Key];

    // Piccole liste per dare una variante anche a due frasi altrimenti fisse (senza cambiarne il senso).
    internal static readonly Tag Sitcom = new("sitcom")
    {
        "Camera Café", "Zelig", "Colorado", "Boris", "Fantozzi",
        "Un Medico in Famiglia", "il Bagaglino", "Mai dire Gol", "Paperissima", "Striscia la Notizia",
        "il cinepanettone di Natale", "Vieni Avanti Cretino", "il TG satirico", "Don Matteo", "i Cesaroni",
    };
    internal static readonly Tag Sport = new("sport")
    {
        "le partite di calcio", "il fantacalcio", "la Serie A", "il calciomercato", "il derby",
        "il Fantacalcio dell'ufficio", "la moviola", "il VAR", "le partite di Champions", "la Nazionale",
        "il Motomondiale", "la Formula 1", "il ciclismo su pista", "la Serie B", "il calcetto del giovedì",
    };

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"{Vibes} di {Eta.Cresciuto} anni", 2),
        // L'ipocrisia, che fa più male delle fissazioni: la teoria detta forte e la pratica che la smonta.
        new($"ha {Eta.Adulto} anni e la madre gli fa ancora la lavatrice, ma secondo lui la colpa è del femminismo", 6),
        new($"paga l'abbonamento al corso da maschio alfa firmato {Idoli} con la carta di credito del padre", 6),
        new($"si definisce imprenditore di sé stesso: tradotto, disoccupato con un profilo LinkedIn", 6),
        new($"difende la famiglia tradizionale dal suo terzo divorzio", 6),
        new($"dice che le donne guardano solo i soldi, e infatti nessuna lo guarda", 6),
        new($"ha un'opinione su tutto e un diploma su niente", 5),
        new($"si sente un leader nato, ma a casa comanda il gatto", 5),
        new($"posta foto in palestra per mostrare il fisico: si vede soprattutto lo specchio sporco", 5),
        new($"si lamenta che nessuno lavora più, dal divano dove è dal {2015..2021}", 5),
        new($"scrive _‘{FrasiTipiche}’_ dall'account che gli ha aperto suo {Parente.Giovane.M}", 5),
        // Il boomer di chat e social, quello che chi ha uno zio così riconosce al primo messaggio.
        new($"ogni giorno alle {TimeSlot.PrimoMattino} manda il _‘buongiornissimo’_ {Chat}, con la foto di un caffè e una rosa glitterata", 6),
        new($"inoltra {Chat} ogni catena che porta sfortuna a chi non la condivide, _‘non si sa mai’_", 6),
        new($"nel gruppo Facebook _‘Sei di {City.Any} se…’_ ha scritto {80..300} commenti per dire che una volta era tutto meglio", 6),
        new($"condivide notizie false {Chat} e, quando glielo fanno notare, risponde _‘io l'ho solo girata’_", 6),
        ("scrive tutto in maiuscolo perché _‘così si legge meglio’_", 5),
        ("chiude ogni discorso con _‘non si può più dire niente’_, dopo averlo detto per venti minuti", 6),
        new($"il perfetto ritratto di un hater che ce l'ha con {Hating}, {Eta.Cresciuto}enne", 4),
        new($"si sveglia e manco si accorge di essere {DifettiSociali}, nemmeno su {Social.Profili}", 6),
        new($"l'hanno bannato da {Social.Pubblici} per hate speech: lui voleva solo dire _‘{FrasiTipiche}’_", 6),
        new($"cresciuto a pane e padre {DifettiSociali}", 3),
        new($"si fa sottomettere da un'estetista di {16..25} anni di nome {Nome.F} {Cognome.Any}, con la promessa di fargli leccare una {Scarpe} usata", 7),
        new($"{Eta.Anziano} anni e, diciamo, una certa tendenza a essere {DifettiSociali}", 4),
        new($"e si vanta pure, su {Social.Profili}, di essere {Vibes}", 4),
        new($"in cima alla lista nera: {HatingConcetti}", 4),
        new($"si vanta di essere alto 1.{65..84} m, misurato con la postura tattica", 7),
        new($"qualche amico l'ha perso per strada perché è {DifettiSociali}", 4),
        new($"su {Social.Profili} si è messo da solo l'etichetta _‘{Percezione}’_", 4),
        new($"cresciuto con un padre {DifettiSociali}", 3),
        new($"{Eta.Anziano}enne che, va beh, un pochino {DifettiSociali} lo è", 3),
        new($"a {City.Any} lo conoscono tutti per quant'è {DifettiSociali}", 5),
        new($"a {City.Any} non c'è uno che non sappia quant'è {DifettiSociali}", 5),
        new($"il suo buonumore? tutto lì: essere {DifettiSociali}", 4),
        new($"si dimostra {DifettiSociali} su {Social.Profili}, non solo con gli amici", 7),
        new($"a {Eta.Adulto} anni è il padre {DifettiSociali} che tutti temono", 3),
        new($"{Professioni.M.Fissato} di {Eta.Cresciuto} anni, decisamente {DifettiSociali}", 3),
        new($"{Professioni.M.Fissato} di {Eta.Anziano} anni, sempre e comunque {DifettiSociali} e {Vibes}", 7),
        new($"di {Eta.Anziano} anni, {Parente.Anziano.M} incredibilmente {DifettiSociali} e {Vibes}", 3),
        new($"{Professioni.M.Fissato} {DifettiSociali}, un classico", 2),
        new($"ragazzino di {Eta.Minorenne} anni, già {DifettiCarattere} nei commenti contro {Hating}", 4),
        // «CEO & Founder» e non «imprenditore»: il mestiere pescato può essere proprio imprenditore, e
        // «‘imprenditore’ (in realtà è un imprenditore)» si smentirebbe da solo.
        new($"_‘CEO & Founder’_ su LinkedIn (in realtà è un {Professioni.M.Fissato}), già con il mindset da {DifettiSociali}", 8),
        new($"{Professioni.M.Fissato} {DifettiSociali} che nessuno sopporta", 3),
        new($"{Professioni.M.Fissato} che passa le giornate in piazza, {DifettiSociali} {Rincaro}", 4),
        new($"{Professioni.M.Fissato} di {Eta.Anziano} anni, {DifettiSociali} {Rincaro}", 3),
        new($"il vicino di casa, un domani, agli inquirenti lo descriverà così: un {Vibes}", 5),
        new($"{Vibes} di {Eta.Minorenne} anni, già {DifettiSociali}, senza nemmeno provare a migliorarsi", 7),
        new($"{Professioni.M.Fissato}, {DifettiSociali} {Rincaro}", 3),
        new($"{Vibes} che frequenta le superiori (poco importa abbia {Eta.Giovane} anni)", 6),
        new($"{DifettiSociali} e {Vibes}", 2),
        new($"{Professioni.M.Fissato} di {Eta.Giovane} anni", 2),
        new($"e no, non ci prova neanche a limarlo un po', quel lato {DifettiSociali}", 3),
        new($"{Professioni.M.Fissato}, {DifettiSociali}, che guida {Auto} tutto il giorno con {Musica} a palla e il braccio fuori dal finestrino anche a dicembre, per mostrare il tatuaggio sbiadito con {Ossessioni}", 9),
        new($"{Professioni.M.Fissato} di {Eta.Anziano} anni", 2),
        new($"{Professioni.M.Fissato} che ce l'ha con {Hating} oltre ogni limite", 3),
        new($"{Professioni.M.Fissato}, {DifettiSociali} e cleptomane", 2),
        new($"{Vibes} di mezza età ({Eta.Adulto} anni), {DifettiSociali} {Rincaro}", 3),
        new($"{Professioni.M.Fissato} che manco se lo ammette, di essere {DifettiSociali}", 3),
        new($"{Vibes}, fastidiosamente {DifettiSociali}", 2),
        new($"{Professioni.M.Fissato} di {Eta.Anziano} anni, {DifettiSociali}", 3),
        new($"{Professioni.M.Fissato} davvero {DifettiSociali}, ma almeno fa quadrare i conti", 4),
        new($"{Professioni.M.Fissato} di {Eta.Giovane} anni, già {DifettiSociali} {Rincaro}", 3),
        new($"{Professioni.M.Fissato} di {Eta.Cresciuto} anni che guida {Auto}, {DifettiSociali} {Rincaro}", 4),
        new($"{Vibes} con un'attitudine da {DifettiSociali}", 3),
        new($"{DifettiSociali}, e con quel fare da {Vibes}", 3),
        new($"dà la colpa al mondo, ma il problema è lui: {Vibes}", 4),
        new($"appena sente nominare {Hating} comincia a sghignazzare, come solo un {Vibes} sa fare", 10),
        new($"apre {Social.Profili} alle {TimeSlot.Notte} e si ritrova a esaltare {Idoli} con tono da {DifettiSociali}, col telefono a {4..12} centimetri dal naso", 10),
        new($"la famiglia si è trasferita a {City.Any} pur di stargli lontano", 5),
        new($"costringe chiunque a guardare, sul suo telefono col vetro crepato, video con protagonista {Ossessioni}", 6),
        new($"è sempre d'accordo con {Idoli}", 4),
        new($"per lui {Sitcom} è la vera ironia", 20),
        new($"ha deciso di essere {DifettiSociali} perché, dice lui, gli dà carisma", 4),
        new($"sputa sul politicamente corretto, salvo poi offendersi a morte se qualcuno gli dà del {DifettiSociali}", 5),
        new($"ha una collezione di riviste Playboy nel seminterrato perché quelle cose lì lui non le fa mica ({CommentiVanto})", 7),
        new($"è convinto che la sua opinione da {DifettiSociali} sia l'unica valida, maturata ascoltando {Idoli}", 9),
        new($"suo figlio ha osato chiamarlo _‘{Vibes}’_ di fronte a tutta la famiglia a Natale ({CommentiSprezzantiGenerici})", 8),
        new($"è in fissa con una cosa: {Ossessioni}", 4),
        new($"quando si parla di {Ossessioni}, tutto preso bene ci deve cacciare qualche frase da {DifettiSociali}", 5),
        new($"le sue battute dal sottotesto {DifettiSociali} fanno sempre imbarazzare tutti", 4),
        new($"l'hanno sbattuto fuori dal _‘{Genera("locali").Fissato}’_, il suo locale preferito, perché è {DifettiSociali}", 4),
        new($"la {Donne} dice che è il più {DifettiSociali} che abbia mai conosciuto", 5),
        new($"il suo profilo {Social.Profili} è pieno di roba da {DifettiCarattere} contro {Hating}", 6),
        new($"è stato definito {Vibes} da {Testimone}", 4),
        new($"è stato definito {Vibes} dalla {Donne}", 3),
        new($"il lavoro da {Professioni.M.Fissato} l'ha perso perché è {DifettiSociali}", 4),
        new($"i suoi vecchi amici non lo invitano più perché è troppo {DifettiSociali}", 6),
        new($"la {Donne} dice che è {Vibes}, ma lui la ama lo stesso", 5),
        new($"{Professioni.M.Fissato} {Eta.Giovane}enne", 2),
        new($"il vicino ha alzato una recinzione solo per non avere a che fare con un tipo {DifettiSociali} così", 5),
        new($"al _‘{Genera("locali").Fissato}’_ l'hanno rimbalzato tutte, ma proprio tutte, perché è {DifettiSociali}", 5),
        new($"ragazzino di {Eta.Minorenne} anni", 2),
        new($"è l'uomo più {DifettiSociali} che si possa incontrare", 3),
        new($"lo si trova al _‘{Genera("locali").Fissato}’_ a inveire contro {Hating} in TV, e finisce sempre per tirare in mezzo {Idoli}", 6),
        new($"e si vanta pure di essere {DifettiSociali}, come se fosse un pregio", 4),
        new($"pensa che la {Donne} lo adori, ma in realtà lei ha capito che è solo {Vibes}", 6),
        new($"il suo {Fornitore.M} dice che è il cliente più {DifettiSociali} che abbia mai avuto", 4),
        new($"il suo {Fornitore.M} lo considera {Vibes} e per questo gli fa pagare il doppio", 10),
        new($"il suo ultimo appuntamento su {AppIncontri.Etero} lo ha definito _‘{Vibes}, {DifettiSociali}’_, ben diverso dalla bio: _‘{City.Any} - {Professioni.M.Fissato} :-) {Percezione}’_", 7),
        new($"a nessuno piace che faccia il {Professioni.M.Fissato}, e lui se ne vanta", 4),
        new($"nonostante sia {Vibes}, si crede ancora un Don Giovanni e su {Social.Profili} si definisce _‘{Percezione} - {City.Any}’_", 7),
        new($"e non stupisce sapere che è {DifettiSociali}", 3),
        new($"risponde sempre con GIF inappropriate su {Social.Profili}", 4),
        new($"i colleghi lo scansano perché è {DifettiSociali}", 4),
        new($"che sia {DifettiSociali} si vede lontano un miglio", 4),
        new($"anche {Testimone} dice che è {Vibes}", 3),
        new($"se si nomina {Hating} diventa improvvisamente {DifettiCarattere} e borbotta cose da {Vibes}", 4),
        new($"è l'unico nella sua famiglia a essere {DifettiSociali}", 3),
        new($"pensa che sia divertente essere {DifettiSociali}", 3),
        new($"al _‘{Genera("locali").Fissato}’_, il suo bar preferito, non lo servono più perché è {DifettiSociali}", 4),
        // Il bar è GENERATO dal generatore dei bar: innesto di una generazione nell'altra.
        new($"tiene banco ogni sera al _‘{Genera("locali").Fissato}’_, il bar sotto casa, spiegando {Comizio}", 8),
        new($"ogni giorno alle {TimeSlot.Serata} in punto è già al bancone del _‘{Genera("locali").Fissato}’_ per l'aperitivo, e guai a chi glielo sposta", 8),
        new($"ha rotto con la {Donne} perché lei lo ha definito {Vibes}", 5),
        new($"quel fare da {Vibes} gli è costato un sacco di amici, ma ormai è diventato {DifettiSociali}", 5),
        new($"nonostante la sua età, è ancora {DifettiSociali}", 3),
        new($"su {Social.Profili} idolatra {Idoli}, convinto di essere suo pari", 5),
        new($"dal vivo ha un'età matura ({Eta.Anziano} anni), ma su {Social.Profili} un'immaturità che sorprende tutti", 8),
        new($"passa le giornate a sparare contro {Hating} su {Social.Profili}, e manco si ricorda di essere {DifettiCarattere}", 6),
        new($"si autodefinisce _‘esperto, specialità: {Ossessioni}’_", 5),
        new($"si vanta di non seguire le mode, ma è solo un {Professioni.M.Fissato}", 4),
        new($"insegue sempre le ultime tendenze su {Social.Profili}, cercando disperatamente di rimanere giovane", 5),
        new($"{Professioni.M.Fissato} di {Eta.Anziano} anni che crede di sapere tutto, altro che {Hating}", 6),
        new($"si vanta di avere come idolo {Idoli}", 5),
        new($"di {Eta.Giovane} anni, ma con un'arroganza che ne dimostra il doppio", 4),
        new($"ha sempre da ridire su {Hating}, con commenti da {Vibes}", 4),
        new($"cerca sempre di impressionare con storie di viaggi esotici, ma non ha mai lasciato {City.Any}, tranne nel {2019..2025} a {City.Any}, dove gli hanno rubato il portafoglio", 10),
        new($"si considera un modello per i giovani (oltre che {UnaPercezione}), ma i suoi comportamenti dicono il contrario", 8),
        new($"si vanta delle sue _‘conquiste’_, ma in realtà se le inventa ({CommentiVanto})", 10),
        new($"a {Eta.Anziano} anni passa più tempo a denigrare {Hating} su {Social.Profili} che a vivere la vita che gli resta", 6),
        new($"si autodefinisce _‘{Percezione}: guru, specialità {Ossessioni}’_", 5),
        new($"dice di amare {Hating}, ma ovviamente non è vero ({CommentiSprezzantiGenerici})", 6),
        new($"si definisce {UnaPercezioneCitata}, ma ha solo paura del mondo: gli basta {TerroriQuotidiani} per andare nel pallone", 8),
        new($"è terrorizzato all'idea di dover prenotare al _‘{Genera("locali").Fissato}’_, il locale più in voga di {City.Any}", 6),
        new($"fa il duro contro {Hating}, ma la sua più grande paura è {TerroriQuotidiani}", 10),
        new($"predica _‘{FrasiTipiche}’_, poi però va nel panico al solo pensiero di {TerroriQuotidiani}", 9),
        new($"si professa _‘{Percezione}’_, ma non sa nemmeno {TerroriQuotidiani} da solo", 8),
        new($"il suo profilo {Social.Profili} è un santuario per {Idoli}, con {5..8} post al giorno", 9),
        new($"non si fida di nessuno e su {Social.Profili} ripete a pappagallo _‘{FrasiTipiche}’_", 6),
        new($"ha sempre una risposta pronta per tutto: _‘{FrasiTipiche}’_", 5),
        new($"si presenta agli sconosciuti con frasi tipo _‘{FrasiTipiche}’_", 5),
        new($"è andato in un negozio per farsi una maglia con scritto _‘{FrasiTipiche}’_", 6),
        new($"dice che non è {DifettiSociali}, poi apre bocca: _‘{FrasiTipiche}’_", 6),
        new($"sostiene di saper preparare {PiattiPerfetti} e si incazza se si sbagliano gli ingredienti, ma brucia sempre tutto in una padella scrostata", 20),
        new($"si vanta di avere {MarcheOrologi}, palesemente finto, e lo tiene in vista mentre guida {Auto}", 22),
        new($"parla di investimenti in criptovalute come se fosse il lupo di Wall Street, ma il portafoglio è in rosso del 90%", 20),
        new($"misura il suo successo in base al numero di bottiglie che ha ordinato in discoteca {2..5} anni fa", 18),
        new($"morbosamente geloso della {Donne}", 4),
        new($"tirannico con la {Donne}, altro che uomo di casa", 4),
        new($"vive per {Sport}, non che sia nulla di male, ma non quando diventa superstizione", 5),
        new($"tifoso sfegatato, con {Idoli} come squadra del cuore", 4),
        // Frasi a tema DATE (preset condivise): le feste e l'estate del maschio basico.
        new($"{DateRangeSlot.Feste} monopolizza ogni pranzo di famiglia spiegando {Comizio}, tra un rutto e l'altro", 10),
        new($"{DateRangeSlot.Estate} non stacca mai il condizionatore e poi litiga con mezzo condominio per la bolletta", 8),
        new($"è convinto che {Persecutore} ce l'abbia con lui personalmente", 6),
        new($"ogni tanto discute con {Persecutore}, che secondo lui gli tiene il muso", 7),
        new($"tiene in garage un barattolo di _‘aria buona del {1978..2001}’_ e guai a chi prova ad aprirlo", 8),
        new($"giura di aver visto il futuro in una pozzanghera, e di averci trovato dentro {HatingConcetti}", 7),
        new($"è sicuro che i piccioni della piazza di {City.Any} facciano rapporto su di lui", 7),
        new($"sostiene che {Persecutore} sbagli apposta, e solo con lui", 5),
        new($"parla a {Attrezzo} come a un vecchio commilitone, e giura che gli risponde", 8),
        new($"lo trovi {Chat} a spiegare {Comizio}", 5),
    ];
}
