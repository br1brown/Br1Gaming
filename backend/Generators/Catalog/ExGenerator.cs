using Nome = Backend.Generators.SharedContent.Nome;
using City = Backend.Generators.SharedContent.City;
using Social = Backend.Generators.SharedContent.Social;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;
using Giorni = Backend.Generators.SharedContent.Giorni;
using Fornitore = Backend.Generators.SharedContent.Fornitore;
using Parente = Backend.Generators.SharedContent.Parente;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using AppIncontri = Backend.Generators.SharedContent.AppIncontri;

namespace Backend.Generators.Catalog;

/// <summary>Il ritorno dell'ex: messaggi di un ex che si crede romantico.</summary>
public sealed class ExGenerator : GeneratorBase
{
    // ── I PEZZI DEI LUOGHI: il posto appartato, perché è "perfetto", la scusa per presentarsi sotto casa.
    // Il disagio sta nel motivo dichiarato con candore (le telecamere, il telefono che non prende), mai in
    // una minaccia: il non detto fa il resto.

    /// <summary>Un posto poco frequentato, con la preposizione dentro; segue sempre "di {City}".</summary>
    internal static readonly Tag PostoIsolato = new("posto_isolato_ex")
    {
        "su un sentiero del parco", "in un locale", "dietro la stazione", "nel parcheggio del centro commerciale",
        "in un'area di sosta della tangenziale", "sul lungofiume",
    };

    /// <summary>Perché quel posto è "ideale": invariabile, regge dopo qualunque posto.</summary>
    internal static readonly Tag Isolamento = new("isolamento_ex")
    {
        "senza telecamere, a me le telecamere mettono ansia",
        "che ho trovato su Google Maps cercando \"posti isolati\", odio il rumore",
        "dove non passa mai nessuno, così stiamo tranquilli",
        "dove non prende il telefono, così ci concentriamo su di noi",
        "lontano da occhi indiscreti, sai che sono una persona riservata",
    };

    /// <summary>Il pregio del bar, dopo "dove": la seconda voce porta il nome dell'amico-testimone.</summary>
    internal static readonly Tag PregioBar = new("pregio_bar_ex")
    {
        "non prende il telefono, così ci concentriamo su di noi",
        new($"lavora {Nome.M}, un mio amico, così ho già un testimone"),
        "il barista non fa domande",
        "il wi-fi non va, così non guardi il telefono",
        "abbassano le luci dopo le dieci",
        "c'è un tavolino in fondo che sembra fatto apposta per noi",
    };

    /// <summary>Cosa fingo di doverti restituire (dopo "la scusa di restituirti").</summary>
    internal static readonly Tag Restituzione = new("restituzione_ex")
    {
        "una felpa", "il caricabatterie", "lo spazzolino che hai lasciato da me", "un libro che non hai mai letto",
        "la tua tazza preferita", "una forcina trovata nel divano",
    };

    // Posti "appartati": ogni voce porta già la preposizione (come i Luoghi di ComplottoGenerator),
    // così {Luoghi} si usa nudo in posizione di complemento mai come soggetto di una frase.
    internal static readonly Tag Luoghi = new("luoghi_ex")
    {
        new($"in un bar chiamato «{Genera("locali")}» a {City.Any} dove {PregioBar}", 8),
        new($"nel parco giochi dove andavi da bambina, «ci sono i bambini, cosa vuoi che succeda»", 4),
        ("a casa mia, «tanto i vicini a quest'ora dormono, e c'è il divano nuovo»", 4),
        new($"{PostoIsolato} di {City.Any}, {Isolamento}", 10),
        new($"nel parcheggio del centro commerciale di {City.Any} dove ci siamo lasciati, ma stavolta alle {TimeSlot.Notte}", 4),
        ("in un posto \"neutro\" che ti dirò solo all'ultimo, per email di sicurezza", 3),
        ("nel retro del locale dove ci siamo conosciuti, chiuso apposta per noi", 4),
    };

    // Le formule di invito = la supplica + l'appuntamento + il luogo problematico, per variare la chiusura.
    // Il motore pesca le voci di una lista con la stessa probabilità (il numero accanto è il punteggio,
    // non il peso): l'attesa sotto casa è una delle tre formule di Inviti, quindi esce una volta su tre.

    /// <summary>La premessa dell'invito, senza punteggiatura finale (la virgola la mette l'invito).</summary>
    internal static readonly Tag Supplica = new("supplica_ex")
    {
        "Ti prego", "Dai", "Ho bisogno di guardarti negli occhi", "Non ce la faccio più a stare così",
        "Ti scongiuro", "Sto malissimo, ti prego", "Dimostrami che un po' ci tieni ancora",
        "Ho un nodo allo stomaco, ti prego", "Se mi vuoi ancora un minimo di bene",
        "Chiudiamo questa storia di persona", "Facciamolo per i vecchi tempi", "Ti chiedo solo questo",
        new($"Solo {10..20} minuti, non ti chiedo altro"), "L'unico modo per farmi stare meglio è vederti",
    };

    /// <summary>L'appuntamento, imperativo o presente: il luogo (con la sua preposizione) segue nudo.</summary>
    internal static readonly Tag Appuntamento = new("appuntamento_ex")
    {
        "vediamoci", "vieni", "ti aspetto", "raggiungimi", "ci vediamo", "fatti trovare", "passa",
    };

    /// <summary>Sotto casa sua ci si aspetta, non ci si dà appuntamento: «vieni sotto casa tua» non regge,
    /// quindi questi luoghi hanno i loro verbi.</summary>
    internal static readonly Tag SottoCasaTua = new("sotto_casa_tua_ex")
    {
        ("in macchina con le luci spente «così risparmio la batteria»", 4),
        new($"con la scusa di restituirti {Restituzione}", 5),
        ("con la colazione che ti piaceva, ancora calda", 4),
        ("con il cane, che ti riconosce ancora anche se tu fai finta di no", 4),
        new($"da {2..5} ore, ma tranquilla, ho il termos", 5),
        ("con la playlist del nostro primo viaggio a tutto volume", 4),
    };

    internal static readonly Tag AttesaSottoCasa = new("attesa_sotto_casa_ex")
    {
        "ti aspetto sotto casa tua", "scendi, sono sotto casa tua", "affacciati, sono sotto casa tua",
        "sono qui sotto, al solito lampione", "scendi, sono davanti al portone", "affacciati, sono quello col mazzo di fiori",
    };

    /// <summary>Si va insieme verso uno dei luoghi: regge davanti a qualunque voce di Luoghi (in, nel, a, dietro…).</summary>
    internal static readonly Tag Accompagno = new("accompagno_ex")
    {
        "ti passo a prendere e andiamo", "ti porto", "facciamo un salto", "ti rapisco per una sera e andiamo",
        "ho già fatto il pieno, andiamo", "andiamo insieme, come una volta,",
    };

    internal static readonly Tag Inviti = new("inviti_ex")
    {
        new($"{Supplica}, {Appuntamento} {Luoghi}", 5),
        new($"{Supplica}, {AttesaSottoCasa}, {SottoCasaTua}", 2),
        new($"{Supplica}, {Accompagno} {Luoghi}", 5),
    };

    // I "torti" e le loro "scusanti": due tag che si combinano in {Scuse} ("torto, ma scusante"), il cuore
    // del messaggio. Un torto è quello che ho fatto, senza giustificazione e senza punto finale: tossico e
    // verosimile ma mai violento, mai una voce alzata o un gesto fisico (il detto non deve poter triggerare
    // chi ci è passato: qui si ridicolizza il PATTERN, non la situazione; il non detto fa il resto). La
    // scusante è il motivo egoista, sempre al passato in prima persona e senza "quel giorno" (i torti
    // durano anche più giorni), così regge dopo un connettivo, dopo "solo perché" e dopo i due punti.
    // I tradimenti restano voci intere in {Scuse}, dove la parte stupida è già dentro.
    // Vanno dichiarati PRIMA di {Scuse}: gli inizializzatori statici girano nell'ordine del file.
    // ── I PEZZI DEI TORTI: le tue cose, il pubblico, le occasioni. Oggetti, mai animali (un animale
    // "buttato via" sarebbe violenza): il gatto resta una voce intera.

    /// <summary>Cose tue, con l'articolo e il possessivo (dopo "ho buttato via", "mi sono tenuto").</summary>
    internal static readonly Tag TueCose = new("tue_cose_ex")
    {
        "le tue piante", "i tuoi vinili", "la tua collezione di tazze", "le tue lettere", "il tuo cuscino preferito",
        "la tua bici", "i tuoi trucchi", "il tuo diario delle medie",
    };

    /// <summary>Davanti a chi, con la preposizione dentro.</summary>
    internal static readonly Tag Davanti = new("davanti_ex")
    {
        "davanti ai tuoi amici", "davanti ai tuoi genitori", "davanti al tuo capo", "davanti a tutto il ristorante",
        new($"al matrimonio di tua {Parente.PariDiSangue.F}"), "in fila alle Poste",
    };

    /// <summary>A chi l'ho detto, con la preposizione articolata già composta.</summary>
    internal static readonly Tag Confidenti = new("confidenti_ex")
    {
        "ai tuoi amici", "ai tuoi colleghi", "al tuo capo", "a tutto il condominio", new($"al tuo {Fornitore.M}"), new($"alla tua {Fornitore.F}"),
    };

    /// <summary>Perché ti ho svegliata di notte (all'infinito, dopo "per").</summary>
    internal static readonly Tag MotivoSveglia = new("motivo_sveglia_ex")
    {
        ("litigare", 2), "chiederti se mi amavi ancora", "chiederti se eri sveglia", "farti ascoltare una canzone triste",
        "discutere di una cosa che avevi detto tre anni prima",
    };

    /// <summary>Dove ti ho lasciata sola, con la preposizione dentro.</summary>
    internal static readonly Tag Occasione = new("occasione_ex")
    {
        "alla cena dei tuoi", new($"al matrimonio di tua {Parente.PariDiSangue.F}"), "alla tua festa di laurea", "in autogrill",
        "all'IKEA, con il carrello pieno", "a metà di un concerto",
    };

    /// <summary>Un momento lungo e condiviso (dopo "per tutto").</summary>
    internal static readonly Tag Tragitto = new("tragitto_ex")
    {
        "il viaggio in macchina", "il pranzo di Natale", "il weekend al mare", "il volo per Londra",
        new($"il weekend a {City.Any}"),
    };

    /// <summary>Una ricorrenza tua o nostra, al maschile (dopo "ho dimenticato").</summary>
    internal static readonly Tag Ricorrenza = new("ricorrenza_ex")
    {
        ("il tuo compleanno", 3), "il nostro anniversario", "San Valentino", "il tuo onomastico",
    };

    /// <summary>Un progetto insieme, rimandato (con articolo e possessivo).</summary>
    internal static readonly Tag Rimandato = new("rimandato_ex")
    {
        "la nostra vacanza", "la cena con i tuoi", "il trasloco insieme", "il nostro weekend romantico",
        "la presentazione ai miei",
    };

    internal static readonly Tag Torti = new("torti_ex")
    {
        new($"Ti ho bloccata ovunque per {3..9} mesi"),
        "Ti ho lasciata fuori di casa",
        new($"Ti ho tolto la parola per {3..9} giorni"),
        "Ho controllato i tuoi messaggi mentre dormivi",
        new($"Mi sono arrabbiato con te {Davanti}"),
        new($"Ti ho svegliata alle {TimeSlot.Notte} per {MotivoSveglia}"),
        new($"Ho detto {Confidenti} che eri instabile"),
        new($"Ho buttato via {TueCose}"),
        new($"Ho messo in vendita {TueCose} su {Marketplace.Any}"),
        "Ti ho fatto la cacca sul letto",
        "Ho cambiato la password del Wi-Fi mentre eri fuori",
        "Ti ho fatto sentire in colpa per aver visto la tua amica",
        new($"Non ti ho parlato per tutto {Tragitto}"),
        new($"Ho dimenticato {Ricorrenza} {2..4} anni di fila"),
        "Ti ho ghostata il giorno dopo averti chiesto di trasferirti per me",
        "Mi sono tenuto il tuo gatto dopo la rottura",
        new($"Mi sono tenuto {TueCose} dopo la rottura"),
        "Ti ho chiamata con il nome della mia ex",
        new($"Ti ho lasciata sola {Occasione}"),
        new($"Ho rimandato {Rimandato} {2..4} volte"),
        "Ti ho tradita, ma in una fase di riflessione che sapevo solo io",
        "Ti ho fatto pagare metà dell'anello di fidanzamento",
        "Ho chiesto a tua madre se eri sempre stata così pesante",
        new($"Ho messo una tua foto di quando dormivi su {Social.Profili.Fissato} con scritto «la mia croce»"),
        "Ho tenuto il tuo spazzolino: non è una minaccia, è un promemoria",
    };

    /// <summary>Uno stato d'animo al maschile (dopo "ero"): il soggetto è sempre l'ex.</summary>
    internal static readonly Tag Stato = new("stato_ex")
    {
        ("stanco morto", 2), ("arrabbiato", 2), "nervoso per il fantacalcio", "a dieta da due giorni",
        "sotto antibiotico", "in ansia per il colloquio",
    };

    /// <summary>Un videogioco (dopo "a"): nomi propri, nessun articolo.</summary>
    internal static readonly Tag Videogioco = new("videogioco_ex")
    {
        "FIFA", "Fortnite", "Call of Duty", "Clash Royale", "Elden Ring", "Mario Kart",
    };

    /// <summary>L'evento sacro in tv (dopo "c'era").</summary>
    internal static readonly Tag Partita = new("partita_ex")
    {
        ("la partita", 3), "il derby", "la Champions", "il Gran Premio", "la finale di MasterChef",
    };

    /// <summary>Il dettaglio con cui mi hai "provocato" (dopo "con"), col dimostrativo già accordato.</summary>
    internal static readonly Tag Tono = new("tono_ex")
    {
        "quel tono", "quella faccia", "quel \"va bene\" secco", "quel messaggio senza emoji", "quel sospiro",
    };

    internal static readonly Tag Scusanti = new("scusanti_ex")
    {
        new($"ero {Stato}", 3),
        new($"stavo giocando a {Videogioco} e non potevo mettere in pausa"),
        "avevo una scadenza al lavoro",
        "avevo dormito poco",
        new($"c'era {Partita} e lo sai come sono fatto"),
        new($"mi avevi messo ansia con {Tono}"),
        "pensavo avessi capito da sola",
        new($"stavo finendo una partita a {Videogioco}, mancava pochissimo"),
        "non pensavo ci tenessi così tanto",
        "ero nel mezzo di una cosa importante",
        "mi avevi provocato",
        "lo facevo per il tuo bene",
        "mi sembrava la cosa giusta in quel momento",
        "nessuno mi ascolta mai come vorrei",
        "mi hai fatto perdere la pazienza",
        "ci tenevo troppo a te",
        "tu mi rendi così",
        "con le altre non mi era mai successo, quindi il problema sei tu",
        "mio padre faceva uguale e mia madre non si è mai lamentata",
        "eri tu che mi avevi chiesto di essere sincero",
    };

    // Il connettivo avversativo: solo quelli che reggono qualunque scusante (niente "anche se", "tuttavia").
    internal static readonly Tag Ma = new("ma_ex") { "ma", "però", "solo che", "ma la verità è che" };

    /// <summary>Il difetto imperdonabile di un'amica tua, al presente (dopo "una di loro").</summary>
    internal static readonly Tag Difetto = new("difetto_ex")
    {
        "non si toglie la giacca a tavola", "mette il parmigiano sul pesce", "applaude quando atterra l'aereo",
        "dice \"piuttosto che\" per dire \"oppure\"", "risponde ai vocali con altri vocali", "spoilera i finali delle serie",
    };

    // Le "scuse": sproporzionate per costruzione, mai un motivo plausibile e basta. Due registri: l'assurdo
    // che un manipolatore potrebbe comunque giustificare (il gatto, il compleanno) e i meccanismi
    // riconoscibili (minimizzare, rovesciare la colpa, sorvegliare "per preoccupazione", isolare). Frasi complete in
    // prima persona: si usano SOLE, mai spezzate a metà da un predicato che segue.
    internal static readonly Tag Scuse = new("scuse_ex")
    {
        ("Ti ho tradita mentre eri in ospedale, ma ero stressato: la palestra aveva cambiato gli orari", 6),
        ("Ho detto a tutti gli amici comuni che la pazza eri tu, solo perché avevi messo il latte prima dei cereali", 5),
        new($"Ho messo like alla proposta di matrimonio di {Nome.F}, la mia nuova storia, mentre ti scrivevo di notte", 5),
        new($"Ho venduto il nostro gatto senza dirtelo e per {2..4} anni ho detto che era scappato", 5),
        new($"Ho dimenticato {Ricorrenza} {2..4} anni di fila e ora me ne pento su {Social.Profili.Fissato}, con {5..9} slide", 4),
        new($"Ho raccontato agli amici comuni che la vittima sono io, per {6..14} mesi", 5),
        new($"Ho controllato i tuoi movimenti su {Social.Profili.Fissato} da un profilo falso, dicendoti di essermi \"fatto una vita\"", 6),
        ("Ho chiesto scusa alla ex prima di te, e a quella prima ancora, con lo stesso messaggio", 6),
        ("Sì, ti ho urlato contro, ma solo perché sei entrata in un negozio senza di me", 6),
        new($"Se ti sei sentita soffocata è come l'hai vissuta tu: ti chiamavo solo {4..9} volte al giorno, per amore", 6),
        ("Ho controllato il tuo telefono solo perché temevo che ti si scaricasse la batteria", 6),
        new($"Quelle amiche non ti vogliono bene come me, e una di loro {Difetto}", 5),
        // Torto + scusante: le forme si alternano, i due tag danno le combinazioni.
        new($"{Torti}, {Ma} {Scusanti}", 6),
        new($"{Torti} solo perché {Scusanti}", 6),
        new($"{Torti}, ma non è colpa mia: {Scusanti}", 6),
        new($"{Torti}, ma {Scusanti}, quindi tecnicamente siamo pari", 6),
        new($"{Torti}: {Scusanti}, e non mi sembra una cosa così grave", 6),
        new($"{Torti}. Sì, lo so, {Ma} {Scusanti}", 6),
        new($"{Torti}, {Ma} {Scusanti}, e comunque ne abbiamo già parlato", 6),
        new($"{Torti}, {Ma} {Scusanti}, e mi hai pure fatto sentire in colpa", 6),
        new($"{Torti}. Lo so, {Ma} {Scusanti}", 6),
    };

    // ── I PEZZI DELLA PREGHIERA: il fioretto, il santo, il "gesto estremo" che si sgonfia nel ridicolo
    // (mai un'allusione vera a farsi del male: il ricatto emotivo si smonta da solo).

    /// <summary>Il voto in cambio di una risposta (dopo "se rispondi"), al presente in prima persona.</summary>
    internal static readonly Tag Fioretto = new("fioretto_ex")
    {
        ("cambio vita da domani", 2), new($"smetto di giocare a {Videogioco}"), "vendo la PlayStation",
        "mi taglio il codino", "vado a messa tutte le domeniche, anche quella di Ferragosto",
    };

    /// <summary>Su cosa si giura (dopo "Giuro su"), con l'articolo dove serve.</summary>
    internal static readonly Tag Sacro = new("sacro_ex")
    {
        ("la Madonna", 3), "San Gennaro", "padre Pio", "la mia PlayStation", "la maglia autografata di Totti",
    };

    /// <summary>Il "gesto estremo" dopo una rottura: un passato prossimo innocuo e ridicolo.</summary>
    internal static readonly Tag GestoEstremo = new("gesto_estremo_ex")
    {
        ("ho comprato un canotto", 2), "mi sono fatto la permanente", "ho adottato un furetto",
        "mi sono iscritto a un corso di salsa", "ho scritto un romanzo di ottocento pagine, tutto su di te",
        "mi sono tatuato la data sbagliata del nostro anniversario",
    };

    /// <summary>Il minimo segno di vita che mi basta (prima di "anche per insultarmi").</summary>
    internal static readonly Tag Segnale = new("segnale_ex")
    {
        ("un tuo vocale, anche di dieci secondi", 2), "un messaggio, anche solo \"ok\"", "una tua email, anche dal lavoro",
        "un pollice in su", "una tua chiamata persa",
    };

    /// <summary>Le conseguenze del troppo ascolto, frase al passato prossimo.</summary>
    internal static readonly Tag Reazione = new("reazione_ex")
    {
        ("i vicini hanno protestato", 2), "Spotify mi ha chiesto se sto bene", "il cane è uscito dalla stanza",
        "le casse hanno smesso di funzionare", "pure il mio coinquilino adesso piange",
    };

    // Escalation da disperato: la preghiera, l'esclusività ("nessuno ti capirà come me") e il ricatto emotivo. Frasi complete in prima persona.
    internal static readonly Tag Preghiera = new("preghiera_ex")
    {
        ("Ti prego in ginocchio, non ti chiedo altro", 5),
        ("Ti prego in ginocchio, ho pure acceso una candela in chiesa stamattina", 5),
        new($"Ho chiesto la benedizione di don {Nome.M} apposta per questo messaggio", 5),
        new($"Ti scongiuro sulla tomba di mio {Parente.Anziano.M} (che sta benissimo, l'ho sentito ieri)", 3),
        new($"Ti scongiuro sulla tomba di mia {Parente.Anziano.F} (che sta benissimo, l'ho sentita ieri)", 3),
        ("Ho fatto una novena intera solo per trovare il coraggio di scriverti", 4),
        ("Ho acceso un cero per ogni mese di silenzio, ormai in chiesa mi conoscono di vista", 4),
        new($"Ho giurato a Dio che se rispondi {Fioretto}", 4),
        new($"Giuro su {Sacro} che stavolta è diverso, come le altre {3..6} volte", 5),
        new($"Ho giurato al prete di smettere di controllarti su {Social.Profili.Fissato}, appena mi rispondi", 5),
        new($"Nessuno ti capirà mai come ti capisco io, nemmeno il tuo {Fornitore.M}", 3),
        new($"Nessuno ti capirà mai come ti capisco io, nemmeno la tua {Fornitore.F}", 3),
        ("Da quando te ne sei andata non riesco più a lavorare, ho dimenticato come si usa la stampante", 5),
        new($"Non so cosa faccio se anche tu mi lasci, l'ultima volta {GestoEstremo}", 5),
        ("Non ti chiedo di rispondere subito, ti chiedo solo di guardare i tre puntini che scrivo da un'ora", 5),
        ("Se non vuoi parlarmi metti almeno un cuore, così stanotte dormo", 5),
        new($"Mi basta {Segnale}, anche per insultarmi", 5),
        ("Ho già scritto la risposta che vorrei da te: devi solo copiarla e mandarla", 5),
        ("Senza di te il mio oroscopo non ha più senso, e io all'oroscopo credo", 4),
        new($"Ho riascoltato la nostra canzone {5..20} volte di fila, {Reazione}", 5),
        ("Se mi rispondi ti prometto che non ti scrivo più, a parte domani", 5),
        ("Ho detto alla mia nuova ragazza che sei pazza, ma a te lo dico con affetto", 5),
        ("Sono disposto a perdonarti per tutto quello che ti ho fatto io", 6),
    };

    /// <summary>Un libro di crescita personale, mai finito (con articolo o titolo).</summary>
    internal static readonly Tag Libro = new("libro_ex")
    {
        ("un libro sull'amore consapevole", 2), "un manuale di intelligenza emotiva", "\"L'arte di amare\" di Fromm",
        "un libro intitolato \"Smettere di essere tossici in 30 giorni\"",
    };

    /// <summary>Una pratica di benessere (dopo "Ho iniziato"), con la preposizione "a".</summary>
    internal static readonly Tag Pratica = new("pratica_ex")
    {
        ("a meditare", 2), "a fare yoga", "a scrivere un diario della gratitudine", "a fare respirazione profonda",
    };

    /// <summary>Il vizio (dopo "Ho smesso di"), all'infinito.</summary>
    internal static readonly Tag Vizio = new("vizio_ex")
    {
        ("bere", 2), "fumare", "giocare alle scommesse", "comprare sneakers", "ordinare sushi a mezzanotte",
    };

    // Buoni propositi che durano il tempo di scriverli: il "sono cambiato" smontato dal dettaglio.
    // Frasi complete in prima persona.
    internal static readonly Tag Promesse = new("promesse_ex")
    {
        ("Giuro che mi sono iscritto in terapia (una seduta finora, ma conta)", 5),
        new($"Mi sono iscritto in palestra per diventare l'uomo che meriti: ci sono andato {2..3} volte, l'abbonamento dura {6..12} mesi", 4),
        ("Ho cancellato il numero di tutte le altre (tranne quelle nel cloud, quelle non contano)", 6),
        new($"Prometto che stavolta ti ascolto davvero, come le altre {2..5} volte", 5),
        ("Ho buttato la felpa \"non sono tossico\" per dimostrarti che sono cambiato", 5),
        new($"Ho iniziato {Libro}: sono a pagina {3..12}", 4),
        new($"Ho smesso di controllarti su {Social.Profili.Fissato}, te lo scrivo tre minuti dopo aver guardato il tuo ultimo post", 6),
        ("Ho fatto una lista dei miei difetti e l'ho postata con #crescitapersonale", 5),
        ("Ho disinstallato l'app di incontri (l'ho reinstallata dopo un'ora, per vedere se funzionava ancora)", 5),
        new($"Ho iniziato {Pratica}: {10..40} secondi, poi ho riguardato i tuoi post", 5),
        new($"Ho smesso di {Vizio}, tranne nei weekend, alle feste e quando penso a te", 5),
        ("Ho scritto sul frigo \"sii una persona migliore\" e mi sono ricordato di leggerlo una volta", 5),
        new($"Ho preso una pianta per imparare a prendermi cura di qualcuno: dopo {2..6} giorni era già secca", 5),
        ("Ho tolto il tuo nome dal mio nickname, ora c'è solo la tua iniziale", 4),
        ("Ho iniziato a lavorare su me stesso: per ora ho capito che il problema eri tu", 5),
        ("Sono cambiato: adesso quando urlo abbasso prima la musica", 5),
        ("Ho letto un post sulle red flag e non mi ci sono riconosciuto in nessuna, quindi ci siamo", 5),
        new($"Ho rinnovato l'abbonamento in palestra, ma per farti vedere che non ho bisogno di te: {2..3} volte in tutto", 4),
    };

    // Chi gli fa da megafono: la manipolazione funziona meglio con un pubblico che la convalida.
    // Descrizioni della persona (soggetto), non frasi complete: usate come soggetto di un piccolo
    // complemento ("parlane con {Testimoni}"): mai con "a", le preposizioni articolate non si compongono.
    // Ogni voce finisce con un inciso, quindi quando {Testimoni} è soggetto il verbo va dopo una virgola
    // ("{Testimoni}, ha messo like"), che chiude l'inciso.
    internal static readonly Tag Testimoni = new("testimoni_ex")
    {
        ("mia madre, già pronta a sostenere che sei stata tu a rovinare tutto", 5),
        ("il mio migliore amico, pronto a confermare qualunque cosa io dica", 5),
        new($"mia {Parente.PariDiSangue.F}, che nel gruppo di famiglia ti ha già definita \"quella difficile\"", 5),
        new($"un {Professioni.Neutre} conosciuto da {2..4} settimane, ma già aggiornato su tutta la nostra storia", 4),
        new($"{Nome.M} del calcetto, che ha sentito solo la mia versione ed è convintissimo", 4),
        new($"il mio {Fornitore.Bottega.M} sotto casa, che mi consola ogni sera con la stessa identica versione", 4),
        new($"mio {Parente.Anziano.M}, che va in terapia da anni e mi ha dato un \"parere spassionato\"", 5),
        ("il gruppo di chat dei miei amici, che vota se devo scriverti o no", 5),
        new($"il terapeuta di mio {Parente.Pari.M}, sentito una volta per un \"parere spassionato\"", 4),
    };

    // ── I PEZZI DEI SEGNALI DI CONTROLLO: le fonti, i regalini, i criteri della cartella. Sempre
    // patetici, mai un metodo che funzioni davvero.

    /// <summary>A chi ho chiesto, con la preposizione dentro (dopo "Ho chiesto").</summary>
    internal static readonly Tag TuoiInformatori = new("tuoi_informatori_ex")
    {
        ("a tua madre", 2), new($"a tua {Parente.PariDiSangue.F}"), "al tuo portinaio", "al tuo ex coinquilino", new($"al tuo {Fornitore.M}"), new($"alla tua {Fornitore.F}"),
    };

    /// <summary>Il pensierino "innocente" (con l'articolo indeterminativo).</summary>
    internal static readonly Tag Regalino = new("regalino_ex")
    {
        ("un fiore", 2), "una cartolina", "un barattolo della mia marmellata", "una lettera scritta a mano",
        "un mazzo di rose, una per ogni mese di silenzio",
    };

    /// <summary>Da dove so che esci (dopo "ho visto").</summary>
    internal static readonly Tag Fonte = new("fonte_ex")
    {
        ("il commento dell'amica di un'amica", 2), new($"la storia di tua {Parente.PariDiSangue.F}"), "il meteo nella tua zona",
        new($"il check-in di tuo {Parente.PariDiSangue.M} al ristorante"),
    };

    /// <summary>Come è ordinata la cartella "ricordi" (dopo "ordinata per").</summary>
    internal static readonly Tag Criterio = new("criterio_ex")
    {
        ("data", 2), "luce", "colore del maglione", "quanto sembravi felice con me", "taglio di capelli",
    };

    /// <summary>Cosa ho scritto su una foto (con l'articolo indeterminativo).</summary>
    internal static readonly Tag Opera = new("opera_ex")
    {
        ("una poesia", 2), "una canzone", "un sonetto in rima baciata", "un haiku", "un monologo di venti minuti",
    };

    // Le ammissioni di controllo: mai un metodo vero, solo il dettaglio patetico che si autodenuncia.
    // Frasi complete in prima persona.
    internal static readonly Tag SegnaliControllo = new("segnali_controllo_ex")
    {
        new($"Ho chiesto {TuoiInformatori} il tuo nuovo indirizzo, solo per mandarti {Regalino}", 6),
        new($"So che {Giorni.Any.Fissato} esci: ho visto {Fonte}", 5),
        new($"Ho salvato le tue foto in una cartella \"ricordi\", ordinata per {Criterio}", 5),
        new($"Ho controllato il tuo ultimo accesso {4..14} volte al giorno, è solo curiosità", 5),
        new($"Ho visto la tua nuova foto profilo su {Social.Profili.Fissato} e ci ho scritto {Opera}", 5),
        new($"So a che ora esci dal lavoro: me l'hai detto tu, {2..3} anni fa", 5),
        ("Ho un promemoria per ogni nostro anniversario, anche quelli festeggiati da solo", 4),
    };

    // Concetti che ricorrono in liste diverse (Scuse, Preghiera, Promesse, SegnaliControllo, Testimoni):
    // se due pezzi del messaggio dicono la stessa cosa con parole appena diverse, il testo suona come un
    // elenco generato e non come uno sfogo vero. Ognuno può comparire una volta sola nel testo finale.
    // Le voci dello stesso concetto condividono apposta la radice, così l'etichetta le prende tutte:
    // "controll" (sorvegliare: controllarti / ho controllato), "terapia", "iur" (giuro / giurato),
    // "amic". Scrivendo una voce nuova su uno di questi temi, riusa la stessa parola.
    // I social: {Social.Any.Fissato} tiene la stessa piattaforma in tutto il testo, e i nomi dei brand come
    // etichette fanno sì che venga citata una volta sola (l'etichetta sul solo tag non regge dentro un Tag annidato).
    /// <inheritdoc />
    public override List<Etichetta>? UniqueLabels { get; } =
        ["Instagram", "TikTok", "Facebook", "Twitter", "LinkedIn", "YouTube", "WhatsApp", "Telegram", "Snapchat",
         "Reddit", "Twitch", "Pinterest", "controll", "storia", "amic", "madre", "profilo", "foto",
         "terapia", "iur", "ma conta", "chiesto", "in colpa"];

    // APERTURE DELLE FRASI CORE: prima erano frasi fisse dentro il template, quindi ogni volta che il template
    // usciva (1 testo su 7) usciva identica anche lei (fino a 140 volte su 800). Ora sono tag con più
    // formulazioni dello stesso gesto: cambia la riga, non l'intenzione. Frasi complete in prima persona,
    // senza punto finale (lo mette il template). Niente radici delle UniqueLabels (controll, amic, iur…).
    internal static readonly Tag Rassicurazione = new("rassicurazione_ex")
    {
        ("Tranquilla, non ti preoccupare", 5),
        ("Non devi avere paura, sono calmissimo", 5),
        ("Sono tranquillo, non è una scenata", 5),
        ("Respira, non è niente di grave", 5),
    };

    internal static readonly Tag Rilettura = new("rilettura_ex")
    {
        ("Ho riletto tutte le nostre chat, dalla prima", 5),
        new($"Alle {TimeSlot.Notte} mi sono riletto le nostre chat, una per una", 5),
        ("Mi sono riletto tutto quello che ci siamo scritti, senza saltare niente", 5),
        ("Ho scorso le nostre chat fino al primo messaggio, quello col \"ciao\"", 5),
    };

    internal static readonly Tag Merito = new("merito_ex")
    {
        ("Per questo credo di meritare una seconda possibilità", 5),
        ("Per questo penso di meritare un'altra occasione", 5),
        ("Dopo tutto questo direi che una seconda possibilità me la sono guadagnata", 5),
    };

    internal static readonly Tag NonChiedo = new("non_chiedo_ex")
    {
        ("Non ti chiedo di tornare insieme", 5),
        ("Non pretendo che torniamo insieme", 5),
        ("Non è per rimetterci insieme, è solo per parlare", 5),
        ("Non voglio tornare con te, sia chiaro: voglio solo vederti", 5),
    };

    internal static readonly Tag Eccezione = new("eccezione_ex")
    {
        ("Non è da me chiedere scusa, ma per te faccio un'eccezione", 5),
        ("Io non chiedo mai scusa, ma con te faccio uno strappo", 5),
        ("Di solito non mi scuso, ma tu sei un caso a parte", 5),
        ("Scusarmi non è nel mio stile, però stavolta lo faccio", 5),
    };

    internal static readonly Tag Riparare = new("riparare_ex")
    {
        ("Voglio solo riparare", 5),
        ("Voglio solo sistemare le cose", 5),
        ("Voglio solo rimettere a posto quello che ho rotto", 5),
        ("Voglio solo rimediare", 5),
    };

    /// <summary>Lei, quella a cui ho scritto (dopo "quella": solo voci che iniziano per consonante).</summary>
    internal static readonly Tag Collega = new("collega_ex")
    {
        ("collega", 2), "barista della palestra", new($"tipa conosciuta su {AppIncontri.Etero}"), "vicina del terzo piano", "personal trainer",
    };

    /// <summary>L'attesa insopportabile (dopo "per").</summary>
    internal static readonly Tag Attesa = new("attesa_ex")
    {
        ("un'ora intera", 2), "venti minuti", "tutta la pausa pranzo", "il tempo di una doccia", "un intero episodio di una serie",
    };

    internal static readonly Tag Colpa = new("colpa_ex")
    {
        ("È colpa tua se sono uscito con la tua migliore amica: mi hai abbandonato tu, sparendo senza avvisarmi", 5),
        new($"Se ho scritto a quella {Collega} è perché tu non mi hai risposto per {Attesa}", 5),
        ("Non è colpa mia se mi sono presentato al tuo corso di yoga: mi hai bloccato ovunque, cos'altro potevo fare", 5),
        ("Se ho pianto in pubblico è perché mi hai lasciato senza un vero motivo, cioè il mio", 5),
    };

    internal static readonly Tag Conoscenza = new("conoscenza_ex")
    {
        ("Tu mi conosci meglio di chiunque altro", 5),
        ("Nessuno mi capisce come mi capisci tu", 5),
        ("Con te non ho mai dovuto fingere, lo sai", 5),
        ("Tu sai chi sono davvero, meglio di tutti", 5),
    };

    /// <summary>Il saluto d'attacco, prima del nome: sempre una scusa che non è una scusa.</summary>
    internal static readonly Tag Attacco = new("attacco_ex")
    {
        ("Scusa se ti scrivo", 4), "So che non dovrei scriverti", "Scusa l'ora", "Lo so che è passato un po'",
        "Ti scrivo da un numero nuovo", "Non ti spaventare", "Prima di bloccarmi, leggi fino in fondo",
        "Non cancellare subito", "Ciao, sono io", "Lo so, lo so", "Ci ho messo tre giorni a scriverlo",
        "Ho cancellato e riscritto questo messaggio venti volte",
    };

    /// <summary>Il rimando al testimone, prima di {Testimoni}: più formule, perché due frasi del Core lo usano.</summary>
    internal static readonly Tag Conferma = new("conferma_ex")
    {
        "Se non mi credi, parlane con", "Se non mi credi, chiedi pure a", "Se hai dubbi, senti",
        "Te lo può confermare anche", "Chiedilo pure a", "Se pensi che esageri, domandalo a",
    };

    /// <inheritdoc />
    public override string Slug => "ex";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new()
    {
        Order = 4,
        Name = "Il ritorno dell'ex",
        Description = "Messaggi degli ex che ti vogliono rivedere.",
    };

    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new()
    {
        // Impostiamo il minimo (e massimo) a 2 frasi: il motore pescherà due comportamenti tossici distinti dal Core.
        MinPhrases = 2,
        MaxPhrases = 2,
        Separators = [". ", ".\n", ".\n\n"],
        MinScore = 10,
    };

    /// <inheritdoc />
    public override Frase? Apertura => new($"{Attacco}, {Nome.F}\n");

    /// <inheritdoc />
    public override Frase? Chiusura =>
        // Spostiamo la richiesta di incontro qui, rendendola strutturalmente OBBLIGATORIA e variabile.
        new($"\n\n{Inviti}.");

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        // Il Core ora si concentra solo su giustificazioni e manipolazioni. 
        // Con MinPhrases=2, verranno combinate due di queste frasi, creando il classico "muro di testo" delirante,
        // per poi chiudersi sempre con l'invito obbligatorio della Chiusura.
        new($"{Scuse}. {Promesse}", 6),
        new($"{Rassicurazione}. {Scuse}. {Conferma} {Testimoni}", 6),
        new($"{SegnaliControllo}. {Riparare}. {Scuse}", 6),
        new($"{Promesse}. {Scuse}. {Preghiera}", 6),
        new($"{Rilettura}. {Scuse}. {Promesse}. {Merito}", 5),
        new($"{Scuse}. {NonChiedo}. {Testimoni}, sa che sarà l'ultima volta", 6),
        new($"{SegnaliControllo}. {Scuse}. {Conferma} {Testimoni}", 6),
        new($"{Scuse}. {Preghiera}. Ho tempo {Giorni.Any.Fissato}", 5),
        new($"{Eccezione}. {Scuse}. {Promesse}", 6),
        new($"Su {Social.Profili.Fissato} ho visto che {Giorni.Any.Fissato} sei uscita con delle amiche. {Scuse}. Ti ho scritto una lettera di {2..4} pagine che voglio leggerti di persona", 6),
        new($"{Conoscenza}. {Scuse}, lo ammetto. {Promesse}", 5),
        new($"Non dormo da {3..10} giorni pensando a noi. {SegnaliControllo}. {Scuse}", 5),
        new($"Se stasera resti zitta, vuol dire che {2..7} anni insieme non ti importano più. {Scuse}. {Preghiera}", 5),
        new($"Se non rispondi capirò che non ti importa più niente di quello che abbiamo passato insieme per {2..7} anni. L'ho scritto anche sotto al tuo ultimo post su {Social.Profili.Fissato}, tanto per sicurezza, e {Testimoni}, ha messo like", 5),
        new($"Ho parlato con uno psicologo (una volta, ma conta): dice che soffrire così tanto è normale. {Scuse}. {Promesse}, e {Testimoni}, era in sala d'attesa e conferma", 6),
        new($"Per dopodomani ho già prenotato {Luoghi}, e ho pure avvisato {Testimoni}, nel caso ti serva un secondo parere. {Promesse}", 6),
        new($"A {City.Any} c'è un posticino che mi hai detto ti piaceva: {Testimoni}, dice che dovrei portarti lì. {Preghiera}", 5),
        new($"{Colpa}. {Scuse}. {Promesse}", 5),
        new($"{Promesse}. {Conferma} {Testimoni}", 6),
        new($"{Preghiera}. {Promesse}. {Testimoni}, può confermartelo", 5),
        new($"{Rassicurazione}. {SegnaliControllo}. {Preghiera}", 5),
    ];
}
