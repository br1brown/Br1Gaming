
// Alias tipizzati sui contenuti CONDIVISI: la stessa scorciatoia usata dagli altri generatori
// (es. Locali). Servono a "inquinare" le previsioni coi contenuti condivisi, come gli altri.
using Nome = Backend.Generators.SharedContent.Nome;
using City = Backend.Generators.SharedContent.City;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Piatti = Backend.Generators.SharedContent.Piatti;
using Social = Backend.Generators.SharedContent.Social;
using Giorni = Backend.Generators.SharedContent.Giorni;
using DataOggi = Backend.Generators.SharedContent.Dinamici.DataOggi;
using Fornitore = Backend.Generators.SharedContent.Fornitore;
using Parente = Backend.Generators.SharedContent.Parente;
using Eta = Backend.Generators.SharedContent.Eta;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;
using Mesi = Backend.Generators.SharedContent.Mesi;
using AppIncontri = Backend.Generators.SharedContent.AppIncontri;

namespace Backend.Generators.Catalog;

/// <summary>
/// L'oroscopo demenziale: a differenza degli altri generatori, prima di generare si sceglie il
/// <b>segno</b> (la <see cref="Variant"/>). La scelta fissa la "cornice solare" con dati astrologici
/// VERI — segno, elemento, pianeta dominante, qualità (cardinale/fisso/mobile) — e pesca da POOL
/// caratteriali <b>del segno</b> (pregio/ombra/tema): tratti semanticamente in linea con la tradizione
/// (impianto alla Lisa Morpurgo), con qualche "ombra" volutamente discutibile. Il resto delle
/// previsioni è generico, pescato a caso e "inquinato" coi tag condivisi come gli altri generatori,
/// così due oroscopi non sono mai uguali. Il bersaglio satirico vero (<see cref="PrecisioneAssurda"/>)
/// è la pretesa dell'oroscopo stesso di sapere il futuro: l'astrologia finge vaghezza mistica, qui la
/// spingiamo all'estremo opposto — dettagli assurdamente esatti (un messaggio di 6 parole non 7, un
/// ritardo di 13 minuti non 14) detti con lo stesso tono dichiarativo e sicuro di sé di un vero
/// oroscopo (vena da "scienza esatta" alla Lisa Morpurgo, portata all'assurdo, non caricaturata). NIENTE
/// commento sulla propria precisione ("sospetta", "che nemmeno gli astri si aspettavano" ecc.): il
/// narratore non deve MAI strizzare l'occhio, altrimenti la battuta la fa lui al posto del lettore. Solo
/// su eventi VEROSIMILI — un incontro, un messaggio, una fila, un ritardo — mai su cifre disconnesse da
/// un evento reale (niente resto in contanti eccetera). Il contrasto tra verve realistica e contenuto
/// iper-specifico è tutta la battuta, e va lasciato muto.
/// <para>
/// Meccanismo: le opzioni della variante portano dei <c>Seeds</c> (segnaposto → pool). Il motore ne
/// pesca uno per chiave e lo pre-appunta come variabile condivisa; così i <c>{X.Fissato}</c> (→
/// <c>[$x]</c>) restano coerenti col segno per tutto il testo. Pool di un elemento = valore fisso
/// (elemento/pianeta/qualità); pool ampio = varietà "del segno" (i tratti). Le liste locali sotto
/// servono da fallback e da validazione al boot (ogni segnaposto dichiarato dev'essere citato).
/// </para>
/// </summary>
public sealed class OroscopoGenerator : GeneratorBase
{
    // ── Cornice SOLARE, fissata dal segno scelto (i Seeds la sovrascrivono a runtime) ─────────────
    // Devono esistere ed essere citate: il boot valida che ogni lista sia usata e ogni segnaposto noto.
    internal static readonly Tag Segno = new("segno")
    {
        "Ariete", "Toro", "Gemelli", "Cancro", "Leone", "Vergine",
        "Bilancia", "Scorpione", "Sagittario", "Capricorno", "Acquario", "Pesci",
    };
    internal static readonly Tag Elemento = new("elemento") { "Fuoco", "Terra", "Aria", "Acqua" };
    internal static readonly Tag Pianeta = new("pianeta")
    {
        "Marte", "Venere", "Mercurio", "la Luna", "il Sole",   // Sole e Luna vogliono l'articolo
        "Plutone", "Giove", "Saturno", "Urano", "Nettuno",
    };
    internal static readonly Tag Qualita = new("qualita") { "cardinale", "fisso", "mobile" };

    // ── L'ASCENDENTE, facoltativo: compare nel titolo e in una battuta, e mescola ai tratti del segno quelli
    // del suo elemento. Senza ascendente i due segnaposto restano vuoti (l'opzione «nessuno» li fissa a "").
    internal static readonly Tag ConAscendente = new("con-ascendente") { "" };
    internal static readonly Tag BattutaAscendente = new("battuta-ascendente") { "" };

    // ── Tratti "del segno" (fallback generico; a runtime li rimpiazza il pool del segno scelto) ────
    // pregio/ombra = aggettivi (maschile, come vuole la resa da oroscopo); tema = sintagma nominale.
    internal static readonly Tag Pregio = new("pregio") { "determinato", "sensibile", "brillante", "generoso" };
    internal static readonly Tag Ombra = new("ombra") { "permaloso", "testardo", "lunatico", "esagerato" };
    internal static readonly Tag Tema = new("tema") { "una scelta rimandata", "un vecchio rancore", "la voglia di cambiare aria" };

    // ── Contenuto GENERICO (pescato a caso, uguale per tutti): il lato demenziale + i tag condivisi ─
    // Iniziale MINUSCOLA: apre sempre una frase, la maiuscola la rimette l'armonizzatore dopo ". "
    // e a inizio testo; dopo "; " resta minuscola (corretto in italiano).
    internal static readonly Tag Ambito = new("ambito")
    {
        "in amore", "sul lavoro", "con i soldi", "in famiglia", "con gli amici",
        "in salute", "a letto", "con la dieta", "sui social", "con il capo",
        "con il partner", "in palestra", "con i parenti", "nel traffico",
        "con l'ex", "in vacanza", "con il vicino di casa", "alla riunione di condominio",
        "in ufficio", "al supermercato", new($"su {AppIncontri.Any}"),
    };

    // Ordinale FEMMINILE per "settimana" (sempre femminile → nessun problema di concordanza): i tempi
    // "del mese" si dicono come "{giorno} della {ordinale} settimana" — es. "giovedì della terza
    // settimana". Il giorno è nudo (mai "al"/"il"): il genere di "domenica" non crea attriti.
    internal static readonly Tag Ordinale = new("ordinale") { "prima", "seconda", "terza", "quarta" };

    // ── Pezzi piccoli delle previsioni: chi, perché, dove, cosa. Si ricompongono nelle voci di
    // Previsione/Sventura/TipoMolesto, così la stessa battuta esce ogni volta con un dettaglio diverso.
    // Tutti minuscoli e senza punteggiatura finale, come le previsioni che li ospitano. ──

    /// <summary>Qualcuno che non senti da anni (soggetto: il verbo che segue non si accorda).</summary>
    internal static readonly Tag VecchiaConoscenza = new("vecchia-conoscenza")
    {
        "un vecchio amico", "un compagno delle medie", "una ex collega", "il tuo ex",
        "una compagna di classe del liceo", new($"un {Parente.Pari.M} che non senti da anni"),
        new($"{Nome.Any}, con cui non parli dal {2009..2019}"),
    };

    /// <summary>Il secondo fine, dopo "solo per".</summary>
    internal static readonly Tag SecondoFine = new("secondo-fine")
    {
        "venderti qualcosa", "chiederti un voto", "proporti un'opportunità di business",
        new($"invitarti a un matrimonio a {City.Any}"), "chiederti in prestito il trapano",
        "chiederti il numero di qualcun altro", "farti firmare una petizione",
    };

    /// <summary>L'attesa che mette alla prova la pazienza (dopo "da": la preposizione la articola il motore).</summary>
    internal static readonly Tag Attesa = new("attesa")
    {
        "una fila alle poste", "la coda in farmacia", "l'attesa al CUP", "un call center con la musichetta",
        new($"il servizio clienti di {Marketplace.Any}"), "un numero verde che ti richiama alle 13",
    };

    /// <summary>Per cosa la giornata è "ideale" (dopo "giornata ideale per").</summary>
    internal static readonly Tag GiornataIdeale = new("giornata-ideale")
    {
        new($"litigare su un gruppo {Social.Chat}"), "disdire un abbonamento", "fare il cambio di stagione",
        "rispondere alle mail di tre settimane fa", "dire di no", "smontare un mobile e non rimontarlo",
        new($"lasciare un commento polemico su {Social.Pubblici}"),
    };

    /// <summary>Una cosa tua che qualcuno userà senza ringraziare.</summary>
    internal static readonly Tag CosaTua = new("cosa-tua")
    {
        "la tua password del Wi-Fi", "il tuo account Netflix", "il tuo caricabatterie", "il tuo posto auto",
        "la tua penna buona", "il tuo nome per prenotare un tavolo", "la tua tazza in ufficio",
    };

    /// <summary>Dove sei quando la vita bussa (dopo "tu" / "mentre"): verbo in seconda persona, non si accorda.</summary>
    internal static readonly Tag Irreperibile = new("irreperibile")
    {
        "sei sotto la doccia", "hai le cuffie", "fingi di non essere in casa",
        "sei in call col microfono spento", "stai passando l'aspirapolvere", "sei in ascensore senza campo",
    };

    /// <summary>Dove hai conosciuto qualcuno (dopo "conosciuto/conosciuta"): la preposizione è dentro.</summary>
    internal static readonly Tag DoveConosciuto = new("dove-conosciuto")
    {
        new($"su {Social.Any}", 4), new($"su {AppIncontri.Any}", 3), "in palestra", "a un matrimonio",
        "in coda alle poste", "a una cena tra amici di amici", "al corso di bachata",
    };

    // Previsioni: predicati (minuscoli) che seguono un'apertura d'ambito. La LUNGHEZZA è mista di
    // proposito (corte secche, medie, lunghe): così i paragrafi dell'oroscopo non hanno tutti lo
    // stesso ritmo. I riferimenti temporali usano "{giorno} della {ordinale} settimana" (mai "al {giorno}").
    // Previsioni GENERICHE: reggono dietro qualunque {Ambito} ("in amore, …", "con la dieta, …").
    internal static readonly Tag PrevisioneGenerica = new("previsione-generica")
    {
        ("andrà così così, ma con un certo stile", 2),
        ("poco da segnalare, e per una volta ci sta", 2),
        ("meglio soprassedere", 2),
        ("tutto tace, sospettosamente", 2),
        ("nulla di irreparabile, per ora", 2),
        ("le stelle consigliano di restare a letto e fingersi irreperibile", 2),
        ("arriva una svolta, o forse una conferma: dipende da come la leggi", 2),
        ("qualcuno ti deluderà con la puntualità di un orologio svizzero", 2),
        ("meglio non prendere decisioni, e nemmeno alzarsi", 2),
        ("l'universo cospira, ma con scarsa organizzazione", 3),
        ("qualcosa andrà un filo storto, ma nessuno se ne accorgerà", 2),
        ("troverai la forza di rimandare tutto a domani", 2),
        new($"il destino bussa, ma tu {Irreperibile}", 3),
        ("scoprirai di aver ragione, ma con giorni di ritardo", 3),
        ("ti verrà voglia di cambiare vita, poi passerà entro pranzo", 3),
        ("qualcuno di solito affidabile oggi si prende un giorno di ferie dall'esserlo", 4),
        ("accadrà un non-evento di cui, giustamente, non ti accorgerai", 3),
        ("succederà qualcosa, oppure no", 3),
        ("qualcosa andrà inaspettatamente bene: approfittane prima che se ne accorgano", 3),
        ("una piccola vittoria è in arrivo, festeggiala prima che arrivi la fattura", 3),
        ("il buonumore ti coglie di sorpresa a metà giornata: non fartelo scappare", 3),
        ("oggi hai un certo magnetismo, sprecalo in cose meravigliosamente inutili", 3),
        ("ti capiterà una coincidenza fortunata: fai finta di essertela meritata", 3),
    };

    // Previsioni SITUATE: portano già il loro contesto (il capo, una notifica, un ritardo), quindi
    // non vanno mai dietro un {Ambito}: "con la dieta, il tuo capo fingerà…" non regge.
    internal static readonly Tag PrevisioneSituata = new("previsione-situata")
    {
        ("una spesa imprevista si farà viva col suo solito tempismo impeccabile", 2),
        ("riceverai un messaggio che leggerai senza mai rispondere", 2),
        ("il tuo capo fingerà di apprezzarti fino alle 18:00", 3),
        new($"giornata ideale per {GiornataIdeale}", 2),
        new($"{VecchiaConoscenza} ti scriverà solo per {SecondoFine}", 4),
        ("un imprevisto ti salverà da un impegno che detestavi", 3),
        new($"la pazienza verrà messa alla prova da {Attesa}", 2),
        new($"un impegno ti aspetta {Giorni.Any} della {Ordinale} settimana: previsione sicura, ogni settimana ne ha uno", 3),
        new($"dovrai dare una risposta entro {Giorni.Any} della {Ordinale} settimana, ma continuerai a rimandare", 3),
        ("una serie di piccoli imprevisti cospirerà per farti arrivare tardi dove non volevi andare", 5),
        new($"qualcuno userà {CosaTua} senza nemmeno ringraziare", 6),
        new($"rimpiangerai un carrello abbandonato su {Marketplace.Any} tre mesi fa", 6),
        new($"una notifica ti rovinerà l'unica giornata perfetta del mese: {Giorni.Any} della {Ordinale} settimana", 7),
    };

    internal static readonly Tag Previsione = Tag.Unione("previsione", PrevisioneGenerica, PrevisioneSituata);

    // Consigli delle stelle: imperativi che vanno a chiudere la frase; iniziale minuscola e niente
    // punto finale (li mette il motore). Punteggio = rarità: i più scontati pesano 1, i più arguti/
    // meta pesano di più (compaiono meno e alzano il ★).
    internal static readonly Tag Consiglio = new("consiglio")
    {
        "evita le decisioni importanti, e pure quelle stupide",
        "non fidarti di chi ti offre da bere",
        new($"rimanda tutto a {Giorni.Any}, tanto peggiora comunque"),
        ("metti giù il telefono e affronta la vita. O almeno il telefono", 3),
        "sorridi: confonde i nemici e i creditori",
        ("respira. Poi respira ancora. Poi torna a letto", 3),
        "fidati dell'istinto, ma anche del suo contrario: le stelle coprono entrambi i casi",
        "investi in pazienza: rende poco ma è gratis",
        ("occhio a chi ti dà ragione troppo in fretta", 2),
        ("bevi acqua: le stelle non sanno cos'altro dirti", 5),
        "se ti chiedono un favore, ricordati di essere impegnatissimo",
        ("non rispondere a freddo: rispondi proprio male", 3),
        ("fai finta di niente, funziona nel sessanta per cento dei casi", 4),
        "rimanda la palestra: c'è tempo fino al prossimo lunedì",
        ("non prendere impegni che superino le ventiquattro ore", 2),
        ("conta fino a dieci, poi manda comunque quel messaggio", 3),
        ("diffida degli entusiasmi, soprattutto i tuoi", 4),
        ("spegni le notifiche e accendi il cervello. O viceversa", 3),
        // Accattivanti: complici e affettuosi, con un filo d'ironia.
        ("concediti qualcosa di buono: in fondo te lo sei quasi meritato", 3),
        ("fatti un complimento: gli oroscopi ne prevedono uno a fine giornata, per tutti i segni", 3),
        ("fidati di te, una volta ogni tanto: che male vuoi che faccia", 3),
        // Corte, secche.
        "lascia stare",
        "rimanda",
        ("fidati poco", 2),
        // Lunga.
        ("prima di rispondere rileggi e rimanda di un'ora, poi sbaglia comunque: sarà almeno una scelta tua", 4),
    };

    // ── Vena "MBEB/incel" dell'oroscopo: più mordente e specifica del generico, MA senza nomi reali
    // (resta oroscopo) e senza volgarità. Tre registri: la sfiga precisa, lo scocciatore-archetipo,
    // la fuffa astrologica sgonfiata dall'ironia. ──

    // Sfighe puntuali e moderne del giorno: predicati che seguono "oggi …". Ognuna porta un tag condiviso
    // (nome/città/marketplace/giorno/range): dove c'è un riferimento per cui abbiamo un tag, lo usiamo.
    internal static readonly Tag Sventura = new("sventura")
    {
        new($"il POS non funzionerà proprio quando tocca a te, e dietro in fila {Nome.M} sbuffa", 2),
        new($"a {City.Any} troverai parcheggio solo cinque minuti prima di ripartire", 2),
        new($"ti si spegnerà il telefono all'1% proprio mentre stai chiamando {Nome.F}", 2),
        new($"la fila che lascerai diventerà la più veloce, e ci sfilerà davanti {Nome.M}", 3),
        new($"a {City.Any} un monopattino ti taglierà la strada sulle strisce", 2),
        new($"il pacco da {Marketplace.Any} arriverà proprio mentre {Irreperibile}", 3),
        new($"l'autovelox sulla strada per {City.Any} ti beccherà per {2..6} chilometri orari di troppo", 3),
        new($"{Nome.M}, il tuo {Fornitore.Bottega.M}, ti darà tutto il resto in monetine", 2),
        new($"un {Professioni.M} ti rifilerà l'ennesimo ‘ci pensiamo e ti facciamo sapere’", 3),
        new($"il collega {Nome.M} rimetterà in discussione una cosa decisa da settimane", 2),
        new($"a {City.Any} ti toccherà il carrello con la ruota impazzita", 2),
        new($"il gruppo {Social.Chat} del condominio si accenderà proprio di {Giorni.Any}", 3),
        new($"scoprirai una spesa ricorrente su {Marketplace.Any} che giuravi di aver disdetto", 3),
        new($"prenderai tutti i semafori rossi verso {City.Any}, ma solo quando hai fretta", 2),
        new($"l'ombrello si romperà al primo colpo di vento, puntuale come ogni {Giorni.Any}", 2),
    };

    /// <summary>La domanda del parente al pranzo della domenica (dopo "ti chiede").</summary>
    internal static readonly Tag DomandaParente = new("domanda-parente")
    {
        "quando ti sposi", "quando fai un figlio", "se hai trovato un lavoro vero", "quanto prendi al mese",
        "perché non mangi niente", "se sei ancora single", "quando ti decidi a comprare casa",
    };

    /// <summary>La frase fatta da riunione, tra virgolette alte nelle voci che la citano.</summary>
    internal static readonly Tag FraseFatta = new("frase-fatta")
    {
        "buttiamo giù due righe", "facciamo un punto veloce", "è un attimo", "ci allineiamo dopo",
        "lo mettiamo in parcheggio", "sentiamoci per una call di cinque minuti", "facciamo brainstorming",
    };

    /// <summary>Il rumore molesto del vicino (verbo alla terza persona, dopo "che").</summary>
    internal static readonly Tag Rumore = new("rumore")
    {
        "trapana", "suona la batteria", "sposta i mobili", "fa partire la lavatrice", "tosa il prato",
        "batte i tappeti dal balcone",
    };

    internal static readonly Tag TipoMolesto = new("tipo-molesto")
    {
        new($"un {Professioni.M} che ti spiega cose che sai già", 2),
        new($"{Nome.M}, quello che risponde ‘a tutti’ alle mail aziendali", 3),
        new($"una {Parente.Anziano.F} che ti chiede di nuovo {DomandaParente}", 2),
        new($"un {Parente.Anziano.M} che ti chiede davanti a tutti {DomandaParente}", 2),
        new($"{Nome.M}, che non perde occasione per parlarti di criptovalute a cena", 2),
        new($"il collega {Nome.M} che dice ‘{FraseFatta}’", 3),
        new($"la collega {Nome.F} che risponde ‘{FraseFatta}’ a ogni domanda", 3),
        new($"la {Parente.Anziano.F} {Nome.F} che ti manda un vocale di {3..8} minuti per dire ‘ok’", 3),
        new($"{Nome.Any} che ti aggiunge a un gruppo senza chiedere", 2),
        new($"una {Professioni.F} che spiega il tuo lavoro a te", 3),
        new($"{Nome.M}, che mette le quattro frecce e parcheggia dove gli pare", 3),
        new($"il vicino {Nome.M} che {Rumore} la domenica alle otto di mattina", 2),
        new($"un tale conosciuto {DoveConosciuto} che scrive ‘ciao come va?’ e poi sparisce", 4),
        new($"{Nome.Any} che ti dice ‘te l'avevo detto’ senza avertelo mai detto", 3),
        new($"un {Professioni.M} che risponde alla domanda che non hai fatto", 2),
    };

    // NB: qui viveva "PseudoMistico" — la fuffa astrologica ammessa come tale ("guarda caso", "non
    // significa niente, ma suona bene"): un narratore che sgonfia l'astrologia ammiccando al lettore.
    // Rimosso perché in contrasto diretto con {PrecisioneAssurda}, che funziona SOLO se il narratore
    // non ammette mai che sta esagerando. {Surreale} sotto resta: è assurdo ma mai auto-ironico — non
    // smaschera l'astrologia, la prende sul serio anche quando descrive un piccione o un frigorifero.
    internal static readonly Tag Surreale = new("surreale")
    {
        ("le stelle oggi non parlano: fissano il muro", 4),
        ("Mercurio non è retrogrado, è solo uscito a comprare le sigarette e non è più tornato", 4),
        ("il tuo ascendente odierno è una sedia di plastica dimenticata sotto la pioggia", 4),
        ("oggi raggiungi l'apice del successo, ma soltanto agli occhi di un piccione", 5),
        ("l'universo ha rifatto i conti sul tuo futuro e il risultato non è un numero, è un rumore", 5),
        ("qualcosa di rotondo e cosmico rotola verso di te da tre giorni, e oggi ti raggiunge", 5),
        ("il frigorifero ti osserva e, come sempre, non approva", 4),
        ("le tue finanze oggi scendono, ma con grande eleganza", 4),
        ("qualcosa che vive nel tuo armadio ha espresso un parere: ignoralo con affetto", 4),
        ("oggi annuisci a tutto senza capire niente, e va benissimo così", 3),
        ("gli astri hanno scritto un'equazione sul tuo mese, ma mancano metà dei simboli", 4),
        ("qualcosa di gassato ti solleverà il morale, ma solo per dieci minuti", 4),
        ("qualcuno in una vecchia fotografia veglia su di te: non chiedergli aiuto", 5),
        ("il destino ti aveva preparato una sorpresa, poi se ne è dimenticato", 4),
    };

    // Entità assurde ma QUOTIDIANE, usate come SOGGETTO (o dopo i due punti): niente articoli da
    // articolare a runtime, così la concordanza non si rompe mai. Riconoscibili da chiunque (oggetti e
    // animali di tutti i giorni portati nell'assurdo), non riferimenti di nicchia. Iniziale MINUSCOLA:
    // a metà frase ("c'è {Entita}", "è {Entita}") resta minuscola; a inizio frase la maiuscola la mette
    // l'armonizzatore — così non escono più "C'è La bolletta…" a metà periodo.
    /// <summary>La cosa di tutti i giorni, con l'articolo: diventa entità con un'<see cref="Intenzione"/>.</summary>
    internal static readonly Tag Cosa = new("cosa-quotidiana")
    {
        "un piccione", "una zanzara", "un lampione", "il tostapane di casa tua", "la tua sveglia",
        "una pianta da appartamento", "un gatto randagio", "il tuo router", "la lavatrice condominiale",
        "un monopattino in sharing", "la stampante dell'ufficio",
    };

    /// <summary>Cosa la rende inquietante: relativa o complemento, invariabile (regge con "un" e "una").</summary>
    internal static readonly Tag Intenzione = new("intenzione")
    {
        "che conosce il tuo PIN", "con un piano preciso", "che ti segue con lo sguardo", "con intenzioni proprie",
        "che sa più cose di te", "che ti giudica in silenzio", "con un conto in sospeso",
        "che ha letto i tuoi messaggi",
    };

    internal static readonly Tag Entita = new("entita")
    {
        new($"{Cosa} {Intenzione}", 8),
        // voci intere: il dettaglio È la battuta, o l'aggettivo si accorda solo con quel nome
        "una sedia da giardino sotto la pioggia", "il tuo io delle tre di notte",
        "la bolletta del gas ormai senziente", "un gatto che non è il tuo",
        new($"il calzino che ti manca da {Mesi.Any}"), "il vicino che non hai mai visto in faccia",
        "un carrello della spesa con la ruota impazzita", new($"la spia della benzina accesa da {2..9} giorni"),
        "un ascensore che si ferma sempre al piano sbagliato",
        "il pensiero che avevi dieci minuti fa", "una raccomandata che non ritirerai mai",
    };

    internal static readonly Tag Fenomeno = new("fenomeno")
    {
        "sparisce un calzino in lavatrice", "hai un déjà-vu", "il pane cade dal lato imburrato",
        "i semafori diventano rossi appena hai fretta", "la fila che lasci diventa la più veloce",
        "ti svegli un minuto prima della sveglia", "le chiavi non sono dove le avevi lasciate",
        "una parola ti resta sulla punta della lingua", "il Wi-Fi cade sul più bello",
        "il telecomando sparisce tra i cuscini del divano", "entri in una stanza e dimentichi perché",
        "gli auricolari si annodano da soli in tasca", "guardi l'orologio esattamente alle 11:11",
        "pensi a qualcuno e ti arriva un suo messaggio", "il carrello va per conto suo",
        "perdi il segnale proprio in ascensore",
    };

    // Meccanismo = sintagma nominale che regge dopo "è …" (mai dopo preposizione, così non si articola a
    // runtime). Un concetto per voce. Tono "generalista": cause assurde ma capibili da chiunque, niente
    // gergo tecnico da iniziati — solo un pizzico di sapore cosmico pop.
    /// <summary>Il guasto cosmico, con l'articolo: seguito da <see cref="DiChi"/> fa un meccanismo.</summary>
    internal static readonly Tag Svista = new("svista")
    {
        "un piccolo scherzo", "una giornata storta", "un errore di battitura", "una svista",
        "un déjà-vu", "il solito dispetto", "un aggiornamento non richiesto", "un problema di connessione",
        "una distrazione", "un ritardo nelle consegne",
    };

    /// <summary>Di chi è il guasto: preposizione articolata già dentro.</summary>
    internal static readonly Tag DiChi = new("di-chi")
    {
        "dell'universo", "delle stelle", "del cosmo", "degli astri", "del destino", "del karma",
    };

    internal static readonly Tag Meccanismo = new("meccanismo")
    {
        new($"{Svista} {DiChi}", 8),
        "colpa di Mercurio, come al solito", "l'universo che fa un po' di manutenzione",
        "un aggiornamento scaricato di notte", "la fisica che oggi ha chiuso prima",
        "il karma che si riorganizza", "il caso che si diverte alle tue spalle",
        "la solita legge di Murphy in azione", "il cosmo che sta ancora caricando",
        new($"{Pianeta} in modalità risparmio energetico"), "il pilota automatico che si è disinserito",
        "la realtà che si è distratta un attimo", "un reset della matrice quantica",
    };

    // ── La finta precisione: il bersaglio VERO dell'oroscopo. L'astrologia finge vaghezza mistica
    // ("le stelle ti guidano"); qui la spingiamo all'estremo opposto — dettagli assurdamente esatti
    // su cose del tutto irrilevanti (il resto al centesimo, il messaggio contato parola per parola,
    // l'incontro calcolato al minuto). La battuta è tutta nella specificità, mai dichiarata: nessuna
    // riga dice "è ridicolo essere così precisi" — lo sente da solo chi legge. ──
    internal static readonly Tag PrecisioneAssurda = new("precisione-assurda")
    {
        new($"{Giorni.Any} {Nome.M} ti scriverà esattamente {3..9} parole, non una di più", 5),
        new($"{Nome.F}, {Eta.Cresciuto} anni, {Professioni.F}, ti dirà una frase di esattamente {4..11} parole che ricorderai per vent'anni", 6),
        new($"alle {TimeSlot.Notte} il telefono vibrerà per esattamente {2..5} notifiche, tutte inutili", 5),
        new($"tra esattamente {3..21} giorni un {Professioni.M} di {Eta.Giovane} anni dirà una parola che ti farà pensare per {2..4} ore", 6),
        new($"a {City.Any} farai la fila per esattamente {2..12} minuti", 5),
        new($"a {City.Any} incrocerai {Nome.M} in una finestra di {5..15} minuti", 6),
        new($"il tuo umore seguirà una curva esatta: alto alle {TimeSlot.Mattina}, basso alle {TimeSlot.Pomeriggio}, piatto per il resto della giornata", 5),
        new($"un {Parente.M} arriverà con esattamente {5..20} minuti di ritardo", 5),
        new($"oggi risparmierai esattamente {2..40} minuti evitando una conversazione che non sapevi di dover fare", 5),
        new($"su {Marketplace.Any} troverai un'offerta scontata del {5..40}%, valida ancora per {2..6} minuti esatti", 5),
        new($"un {Parente.M} ti chiamerà per una cosa che durerà esattamente {2..7} minuti", 5),
    };

    // Il meccanismo Barnum: affermazioni che chiunque riconosce come proprie, al presente o al futuro,
    // sempre in seconda persona e con iniziale minuscola (reggono dopo ", " e dopo "con X in questa
    // posizione, "). La comicità sta nel fatto che vanno bene per ogni segno, non in chi le legge.
    internal static readonly Tag Barnum = new("barnum")
    {
        "a volte hai bisogno che gli altri ti apprezzino, e a volte preferisci non ammetterlo",
        "hai un grande potenziale che non hai ancora usato del tutto",
        "tendi a essere più severo con te stesso di quanto meriti",
        "c'è qualcosa che vorresti cambiare, ma non oggi",
        "sei socievole e riservato in proporzioni che variano a seconda dell'ora",
        "una decisione ti aspetta, e sarà giusta o sbagliata a seconda di come andrà",
        "un cambiamento è in arrivo, oppure si conferma che non arriva",
        "hai idee chiare su quasi tutto, tranne su quello che conta",
    };

    // La stessa cosa detta in più modi: chiusure che ribadiscono la frase precedente senza aggiungere nulla.
    internal static readonly Tag Riformulazione = new("riformulazione")
    {
        "detto in altre parole, dipende",
        "in sostanza: un po' sì e un po' no, come per tutti i segni",
        "ripeto, con parole diverse, così qualcuno ci si riconosce",
        "insomma, quello che avevi già capito da solo",
    };

    /// <inheritdoc />
    public override string Slug => "oroscopo";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new()
    {
        Order = 10,
        Name = "Oroscopo del Giorno",
        Description = "Scopri che giornata meravigliosa sarà oggi!",
    };

    /// <inheritdoc />
    // 3-5 previsioni cucite in un unico paragrafo con ". " / "; " (come gli altri due generatori
    // "grandi", non una frase per riga). La punteggiatura tra le frasi la mette il motore, per
    // questo le frasi NON portano il punto finale e hanno l'iniziale minuscola (tranne i nomi propri):
    // l'armonizzatore rimette la maiuscola dopo ". " e a inizio testo, ma NON dopo "; ".
    // MinScore = pavimento di rarità: se una composizione pesa meno, il motore la ri-rolla (tenendo
    // la migliore, fino a un tetto di tentativi) — così un oroscopo non esce mai "piatto". Il tetto
    // resta libero: le previsioni "gemma" fanno comunque schizzare in alto il ★.
    public override GenerationSettings? PhraseSettings { get; } = new()
    {
        MinPhrases = 3,
        MaxPhrases = 5,
        Separators = [". ", "; "],
        MinScore = 14,
    };

    // La cornice solare (elemento + pianeta, sempre gli stessi per lo stesso segno) era incollata a una
    // SOLA frase fissa in apertura: generando lo stesso segno più volte usciva la riga identica ogni
    // volta. Un pool di formulazioni la rende "generata" anche se i due fatti astrologici restano fissi.
    internal static readonly Tag ColoreSegno = new("colore-segno")
    {
        new($"{Elemento.Fissato}, con {Pianeta.Fissato} a fare il bello e il cattivo tempo"),
        new($"Nel segno di {Elemento.Fissato}, oggi comanda {Pianeta.Fissato}"),
        new($"{Elemento.Fissato}, con {Pianeta.Fissato} che tira le fila"),
        new($"A governare la giornata è {Pianeta.Fissato}, in perfetto stile {Elemento.Fissato}"),
        new($"Oggi si respira {Elemento.Fissato}, e a comandare è {Pianeta.Fissato}"),
        new($"Giornata di {Elemento.Fissato}, con {Pianeta.Fissato} al volante"),
        new($"{Pianeta.Fissato} in cabina di regia, {Elemento.Fissato} in sottofondo"),
        new($"Segno di {Elemento.Fissato}, pianeta {Pianeta.Fissato}: la combinazione è questa, e non si cambia"),
        new($"C'è {Pianeta.Fissato} che detta legge, e tutto sa di {Elemento.Fissato}"),
        new($"{Elemento.Fissato} nell'aria e {Pianeta.Fissato} che decide per tutti"),
    };

    // Il congedo dell'intestazione, prima delle previsioni: ogni testo ne ha uno, quindi più voci.
    internal static readonly Tag Avvio = new("avvio-oroscopo")
    {
        "Allora, vediamo un po'…", "Vediamo cosa dicono le stelle…", "Mettiti comodo…", "Allacciati le cinture…",
        "Prendila con filosofia…", "Non dire che non ti avevamo avvisato…",
        "Ecco cosa ti aspetta…", "Respira, e leggi…", "Le stelle hanno parlato…",
    };

    /// <inheritdoc />
    // Intestazione con la data di oggi (seed dinamico condiviso) e la cornice solare AUTENTICA del segno
    // (fissata dai Seeds). Non concorre al punteggio (è apertura).
    public override Frase? Apertura { get; } =
        new($"**Oroscopo del {DataOggi.Any.Fissato} per il segno {Segno.Fissato}{ConAscendente.Fissato}**\n\n_{ColoreSegno}.{BattutaAscendente.Fissato} {Avvio}_\n\n");

    /// <inheritdoc />
    // Niente più "Qualità: cardinale/fisso/mobile" in chiusura: è un'etichetta tecnica (la modalità
    // astrologica) che fuori dal giro non dice niente a nessuno, ed essendo fissa per segno non era
    // nemmeno "generata" — si ripeteva identica ogni volta. La qualità resta viva dentro CoreRequired
    // ("in fondo sei un {Qualita.Fissato}…"), dove almeno è incorniciata in una frase leggibile.
    public override Frase? Chiusura { get; } = ".";

    /// <inheritdoc />
    // Frase "di carattere" del segno GARANTITA: una per oroscopo (Min=Max=1), iniettata prima del
    // riempimento generico, così ogni oroscopo aggancia sempre pregio/ombra/tema/qualità del segno e
    // "sa di oroscopo" invece di ridursi a previsioni assurde buone per qualunque segno. Vivono QUI e
    // non nel Core apposta: nel Core (scelta uniforme) potrebbero non uscire mai, o uscirne due insieme.
    public override RequiredInjectData? CoreRequired { get; } = new(1, 1,
    [
        new($"da {Segno.Fissato} sei {Pregio.Fissato}, su questo non si discute; il problema è quel lato {Ombra.Fissato} che oggi salta fuori", 4),
        new($"roba da {Elemento.Fissato}, la tua: il tratto {Pregio.Fissato} oggi viene naturale, ma quello {Ombra.Fissato} resta lì, in agguato", 4),
        new($"{Pianeta.Fissato} oggi ti rema contro, punto; e quando succede, si vede subito quanto sei {Ombra.Fissato}", 4),
        new($"{Pianeta.Fissato}, per una volta, gioca dalla tua parte: il tuo lato {Pregio.Fissato} oggi lavora per te", 3),
        new($"il nodo di oggi, per te {Segno.Fissato}, è tutto lì: {Tema.Fissato}", 3),
        new($"in fondo sei un {Qualita.Fissato}, e certe cose un {Qualita.Fissato} le sente arrivare: oggi ti tira dritto verso {Tema.Fissato}", 3),
        new($"da bravo {Segno.Fissato}, oggi sei {Pregio.Fissato} e {Ombra.Fissato} nel giro di mezz'ora — e va bene così", 4),
        new($"sotto sotto sei di {Elemento.Fissato}, e si vede: oggi un po' {Pregio.Fissato}, un po' {Ombra.Fissato}, come al solito", 3),
        new($"{Pianeta.Fissato} ti spinge verso {Tema.Fissato}, e tu, {Pregio.Fissato} come sempre, ci vai di corsa", 3),
        new($"oggi esci allo scoperto da vero {Segno.Fissato}: {Pregio.Fissato} al mattino, {Ombra.Fissato} dopo pranzo", 4),
        new($"chi ti conosce lo sa: sei {Pregio.Fissato}, ma guai a toccarti sul lato {Ombra.Fissato}", 3),
        new($"il cielo di {Elemento.Fissato} oggi ti porta dritto a {Tema.Fissato}, che tu lo voglia o no", 3),
    ]);

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"{Ambito}, {PrevisioneGenerica}", 2),
        new($"{Ambito}, {PrevisioneGenerica}. Le stelle aggiungono un consiglio — {Consiglio}", 3),
        new($"{Ambito}, {PrevisioneGenerica}", 2),
        new($"{Previsione}. Nient'altro", 2),                                      // corta, secca
        new($"{Ambito}, {PrevisioneGenerica}", 3),                                          // ex "doppia previsione", spezzata:
        new($"{Previsione}", 3),                                                     // ogni Core ha un solo tag Previsione
        new($"in ufficio, una collega di nome {Nome.F} ti metterà in difficoltà, senza accorgersene", 3),
        new($"occhio a un {Professioni.M} conosciuto {DoveConosciuto}. {Previsione}", 3),
        new($"occhio a una {Professioni.F} conosciuta {DoveConosciuto}. {Previsione}", 3),
        new($"ti verrà voglia di una gita verso {City.Any}, ma la rimanderai come tutto il resto", 3),
        new($"{Giorni.Any} è il giorno giusto per lasciare {Nome.M} senza risposta", 3),
        new($"le stelle vedono un {Piatti.M} e un rimorso lungo la strada per {City.Any}", 3),
        new($"lungo la strada per {City.Any} ti aspettano una {Piatti.F} e un rimorso, come da previsione", 3),
        new($"tua {Parente.F} ti chiederà notizie che non hai voglia di dare", 2),
        new($"un {Parente.M} ti darà una lezione di vita che non avevi chiesto", 2),
        new($"un {Professioni.M} di {Eta.Cresciuto} anni ti darà un consiglio valido per chiunque: seguilo pure, vale anche per te", 4),
        new($"l'unico consiglio utile di oggi lo darà una {Professioni.F} di {Eta.Cresciuto} anni: vale per chiunque, quindi anche per te", 4),

        // ── Barnum: frasi buone per tutti i segni, dette con la stessa sicurezza di quelle su misura ──
        new($"{Ambito}, {Barnum}", 3),
        new($"{Barnum}. {Riformulazione}", 3),
        new($"{Barnum}. Vale per oggi, per domani e per {Giorni.Any} della {Ordinale} settimana", 3),
        new($"con {Pianeta.Fissato} in questa posizione, {Barnum}", 3),
        new($"{Barnum}: {Pianeta.Fissato} lo ripete a tutti i segni, ma a te con particolare convinzione", 4),
        new($"numeri fortunati: {1..90} e {1..90}. Non ci prenderai comunque", 2),
        new($"attenzione agli acquisti d'impulso su {Marketplace.Any}: {Nome.M} lo scoprirà", 3),
        new($"le stelle prevedono una sfiga precisa: oggi {Sventura}", 4),
        new($"sarà una giornata storta: {Sventura}", 3),
        new($"occhio, perché {Sventura}", 4),
        new($"oggi incrocerai {TipoMolesto}: sorridi e sopravvivi", 4),
        new($"attenzione: oggi c'è {TipoMolesto}. Gli astri tifano per te, ma distrattamente", 4),
        new($"{Surreale}", 3),
        new($"{Surreale}. Il consiglio, a questo punto — {Consiglio}", 4),
        new($"da {Segno.Fissato} le cose prendono una piega strana. {Surreale}", 4),
        new($"presenza astrale del giorno: {Entita}. Diffida a prescindere", 3),
        new($"{Entita} veglia su di te e, come da tradizione, non muoverà un dito", 3),
        new($"oggi il tuo spirito guida è {Entita}: buona fortuna con questo", 3),
        new($"attenzione: {Entita} ha lasciato una recensione a una stella sul tuo mese", 3),
        new($"{Entita} ti ha inserito nei suoi piani, ed è questa la parte preoccupante", 3),
        new($"un ruolo chiave, nelle prossime ore, lo gioca {Entita}. Non chiedere come", 3),
        new($"le stelle oggi ti affidano a una guida speciale: {Entita}", 3),
        new($"{Entita} compare due volte nel tuo tema astrale, e nessuno sa spiegare perché", 3),
        new($"c'è {Entita} tra te e una giornata tranquilla", 3),
        new($"se oggi {Fenomeno}, non è colpa tua: è {Meccanismo}", 3),
        new($"non allarmarti se {Fenomeno}: è soltanto {Meccanismo}", 3),
        new($"{Fenomeno}? Nessun mistero: è {Meccanismo}", 3),

        // ── La finta precisione: {PrecisioneAssurda} è già una frase completa e autosufficiente ──
        new($"{PrecisioneAssurda}", 5),
        new($"questo è certo: {PrecisioneAssurda}", 4),

        // ── Chiusure-consiglio ──
        new($"il consiglio degli astri — {Consiglio}", 2),
        new($"{Previsione}. Come rimedio, le stelle suggeriscono — {Consiglio}", 2),
    ];

    /// <inheritdoc />
    // La scelta offerta prima di generare: i 12 segni. Ognuno = una COMBINAZIONE di due liste che si
    // sovrappongono tra segni: i tratti dell'ELEMENTO (Fuoco/Terra/Aria/Acqua) + quelli della QUALITÀ
    // (cardinale/fisso/mobile). Così due segni di Fuoco condividono i pregi "di fuoco", due cardinali i
    // temi "cardinali": niente 12 etichette rigide, ma pool che si intrecciano (come la tradizione per
    // triplicità/quadruplicità), con una punta di satira nelle ombre. La cornice solare (elemento/
    // pianeta/qualità) resta comunque REALE e coerente col segno.
    public override IReadOnlyList<GeneratorVariant> Variants { get; } =
    [
        new("segno", "Segno zodiacale", Segni.Select(z => Opt(z.Key, z.Nome, z.Elemento, z.Pianeta, z.Qualita)).ToList()),
        // L'ascendente: facoltativo, si parte da «nessuno». I suoi seeds si sommano a quelli del segno
        // (stesse chiavi pregio/ombra/tema): i tratti del suo elemento entrano nel pool del segno.
        new("ascendente", "Ascendente",
            [new("nessuno", "Nessuno", new Dictionary<string, IReadOnlyList<Frase>>
            {
                [ConAscendente.Key] = [""],
                [BattutaAscendente.Key] = [""],
            }),
            .. Segni.Select(z => OptAscendente(z.Key, z.Nome, z.Elemento))],
            Predefinita: "nessuno"),
    ];

    /// <summary>I dodici segni con i loro dati veri: segno e ascendente li leggono da qui.</summary>
    private static readonly (string Key, string Nome, string Elemento, string Pianeta, string Qualita)[] Segni =
    [
        ("ariete", "Ariete", "Fuoco", "Marte", "cardinale"),
        ("toro", "Toro", "Terra", "Venere", "fisso"),
        ("gemelli", "Gemelli", "Aria", "Mercurio", "mobile"),
        ("cancro", "Cancro", "Acqua", "la Luna", "cardinale"),
        ("leone", "Leone", "Fuoco", "il Sole", "fisso"),
        ("vergine", "Vergine", "Terra", "Mercurio", "mobile"),
        ("bilancia", "Bilancia", "Aria", "Venere", "cardinale"),
        ("scorpione", "Scorpione", "Acqua", "Plutone", "fisso"),
        ("sagittario", "Sagittario", "Fuoco", "Giove", "mobile"),
        ("capricorno", "Capricorno", "Terra", "Saturno", "cardinale"),
        ("acquario", "Acquario", "Aria", "Urano", "fisso"),
        ("pesci", "Pesci", "Acqua", "Nettuno", "mobile"),
    ];

    // ── Vocabolari CONDIVISI dei tratti: ogni segno pesca dalla COMBINAZIONE elemento + qualità, così i
    // pool si sovrappongono tra segni invece di essere 12 insiemi separati. Nessuna parola compare sia
    // nella lista-elemento sia nella lista-qualità che si accoppiano in uno stesso segno (niente doppioni
    // interni). Pregi/ombre = aggettivi maschili (resa da oroscopo); temi = sintagmi nominali.
    private static readonly Dictionary<string, string[]> PregiElemento = new()
    {
        ["Fuoco"] = ["coraggioso", "passionale", "energico", "intraprendente", "generoso", "magnetico"],
        ["Terra"] = ["concreto", "affidabile", "paziente", "pratico", "leale", "sensato"],
        ["Aria"] = ["brillante", "socievole", "curioso", "arguto", "versatile", "comunicativo"],
        ["Acqua"] = ["empatico", "sensibile", "intuitivo", "profondo", "premuroso", "creativo"],
    };
    private static readonly Dictionary<string, string[]> PregiQualita = new()
    {
        ["cardinale"] = ["deciso", "trascinante", "ambizioso", "pieno di iniziativa"],
        ["fisso"] = ["costante", "fedele", "tenace", "incrollabile"],
        ["mobile"] = ["adattabile", "flessibile", "poliedrico", "elastico"],
    };
    private static readonly Dictionary<string, string[]> OmbreElemento = new()
    {
        ["Fuoco"] = ["impulsivo", "egocentrico", "permaloso", "irascibile", "esagerato", "prepotente"],
        ["Terra"] = ["testardo", "abitudinario", "pigro", "materialista", "diffidente", "tirchio"],
        ["Aria"] = ["distratto", "incostante", "chiacchierone", "indeciso", "sbadato", "polemico"],
        ["Acqua"] = ["lunatico", "permaloso", "vittimista", "apprensivo", "ombroso", "malinconico"],
    };
    private static readonly Dictionary<string, string[]> OmbreQualita = new()
    {
        ["cardinale"] = ["impaziente", "autoritario", "invadente", "dominante"],
        ["fisso"] = ["cocciuto", "possessivo", "inflessibile", "ostinato"],
        ["mobile"] = ["volubile", "dispersivo", "imprevedibile", "sfuggente"],
    };
    private static readonly Dictionary<string, string[]> TemiElemento = new()
    {
        ["Fuoco"] = ["una sfida da vincere a tutti i costi", "la voglia di primeggiare", "un entusiasmo da tenere a bada", "un applauso che aspetti da giorni"],
        ["Terra"] = ["la ricerca di un po' di sicurezza", "il piacere delle cose concrete", "un conto da far quadrare", "la comoda abitudine di sempre"],
        ["Aria"] = ["mille idee lasciate a metà", "una conversazione da chiudere", "la curiosità che ti distrae", "un contatto da riallacciare"],
        ["Acqua"] = ["un'emozione che ti travolge", "un affetto da coltivare", "un ricordo che riaffiora", "il bisogno di sentirti al sicuro"],
    };
    private static readonly Dictionary<string, string[]> TemiQualita = new()
    {
        ["cardinale"] = ["qualcosa da iniziare proprio oggi", "una decisione da prendere per primo", "un progetto da lanciare"],
        ["fisso"] = ["qualcosa a cui non vuoi rinunciare", "una posizione da difendere", "un'abitudine da proteggere"],
        ["mobile"] = ["un piano che cambia all'ultimo", "una via di fuga da tenere pronta", "un doppio impegno da incastrare"],
    };

    /// <summary>Costruisce l'opzione di un segno COMBINANDO le liste condivise di elemento e qualità: il
    /// pregio/ombra/tema del segno è l'unione dei due pool, così i tratti si sovrappongono tra segni (due
    /// segni di Fuoco condividono i pregi "di fuoco", due cardinali i temi "cardinali", …). Il nome porta
    /// già il simbolo zodiacale ("♈ Ariete") e, essendo il valore del seed <c>segno</c>, compare
    /// direttamente nel testo finale ovunque c'è il segno.</summary>
    /// <summary>Le battute sull'ascendente, con {0} al posto del nome: una per testo, quindi tante.</summary>
    private static readonly string[] Battute =
    [
        " Con l'ascendente {0}, poi, si spiegano tante cose.",
        " L'ascendente {0} non aiuta, ma nemmeno guasta.",
        " E con l'ascendente {0}, figuriamoci.",
        " L'ascendente {0} ci mette del suo, come sempre.",
        " L'ascendente {0} prova a metterci una pezza.",
        " Per fortuna c'è l'ascendente {0} a fare da cuscinetto.",
        " L'ascendente {0}, come al solito, rema in un'altra direzione.",
        " Con l'ascendente {0} il quadro si complica, ma di poco.",
        " L'ascendente {0} osserva da lontano, e prende appunti.",
        " E l'ascendente {0}? Fa finta di niente.",
    ];

    /// <summary>L'opzione di un ascendente: il nome nel titolo e in una battuta, e i tratti del suo
    /// ELEMENTO (non della qualità: basta un tocco) aggiunti ai pool del segno.</summary>
    private static GeneratorVariantOption OptAscendente(string key, string nome, string elemento)
        => new(key, nome, new Dictionary<string, IReadOnlyList<Frase>>
        {
            [ConAscendente.Key] = [$", ascendente {nome}"],
            [BattutaAscendente.Key] = [.. Battute.Select(b => (Frase)string.Format(b, nome))],
            ["pregio"] = [.. PregiElemento[elemento]],
            ["ombra"] = [.. OmbreElemento[elemento]],
            ["tema"] = [.. TemiElemento[elemento]],
        });

    private static GeneratorVariantOption Opt(string key, string nome, string elemento, string pianeta, string qualita)
        => new(key, nome, new Dictionary<string, IReadOnlyList<Frase>>
        {
            ["segno"] = [nome],
            ["elemento"] = [elemento],
            ["pianeta"] = [pianeta],
            ["qualita"] = [qualita],
            ["pregio"] = [.. PregiElemento[elemento], .. PregiQualita[qualita]],
            ["ombra"] = [.. OmbreElemento[elemento], .. OmbreQualita[qualita]],
            ["tema"] = [.. TemiElemento[elemento], .. TemiQualita[qualita]],
        });
}
