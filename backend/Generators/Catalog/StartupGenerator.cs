
// Alias tipizzati per i contenuti condivisi: niente stringhe magiche nei segnaposto.
using static Backend.Generators.SharedContent;
using City = Backend.Generators.SharedContent.City;
using Giorni = Backend.Generators.SharedContent.Giorni;
using Mesi = Backend.Generators.SharedContent.Mesi;
using Nome = Backend.Generators.SharedContent.Nome;
using Parente = Backend.Generators.SharedContent.Parente;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Social = Backend.Generators.SharedContent.Social;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;

namespace Backend.Generators.Catalog;

/// <summary>
/// Generatore di IDEE "da terza birra": NON un imprenditore, ma il tizio qualunque a cui è capitata
/// ‘un'idea incredibile’ per un'app — una roba banale o che esiste già, raccontata senza saperlo.
/// Bersaglio: non la persona (nessun giudizio su di lei), ma la CONVINZIONE di innovare copiando
/// innovazioni altrui senza accorgersene — quindi mai un nome di prodotto/concorrente reale, mai il
/// narratore che dice "è inutile": la si riconosce da sola dalla specificità di <c>[funzione]</c>, non
/// da un verdetto. Niente pitch/round/business plan, niente gergo da soli addetti ai lavori. Ordine:
/// <list type="bullet">
///   <item><b>l'IDEA</b> (<see cref="Apertura"/>, prima di tutto): il titolo — <c>[piattaforma]</c> per
///         una <c>[funzione]</c> raccontata nei minimi dettagli, con un twist <c>[dettaglio_specifico]</c>
///         opzionale;</item>
///   <item><b>il TIPO</b> (sotto, in corsivo): chi l'ha avuta — <c>[nome-m]</c>, <c>[professioni]</c> — e
///         la <c>[genesi]</c>: un momento passivo e qualunque (mai "ci ha lavorato sopra");</item>
///   <item><b>la DESCRIZIONE</b> (<see cref="Core"/>): sottovaluta la difficoltà (‘la fa il cugino’), poi
///         elabora solo l'idea — a chi servirebbe, come "funziona", come ci guadagna. Mai una scena sulla
///         persona: il bersaglio è sempre l'idea.</item>
/// </list>
/// Gruppi esclusivi (anche locali multi-tag): un solo tema per testo, niente ripetizioni.
/// </summary>
public sealed class StartupGenerator : GeneratorBase
{
    // Segnaposto LOCALI tipizzati: la chiave vive qui, liste e frasi referenziano il simbolo.
    // ══ TESTA ══ (nell'apertura: non concorrono al punteggio)
    internal static readonly Tag Piattaforma = new("piattaforma")
    {
        "Un'app", "Un sito", "Un'applicazione desktop", "Un gestionale", "Un portale", "Un social", "Un marketplace", "Una piattaforma",
        "Un bot di Telegram", "Un'estensione del browser", "Un tool con l'IA", "Un aggregatore", "Un chatbot", "Un'app in realtà aumentata",
        "Un canale WhatsApp", "Un widget da mettere sul telefono", "Un abbonamento in stile Netflix", "Un NFT (non ha capito cosa sia)",
    };

    // Pezzi VARIABILI che alcune voci pescano (come i "dove" della genesi): più combinazioni, meno noia.
    // L'articolo sta nella voce, così l'incastro concorda sempre ("per {la cappa}", "se {lo yogurt} è buono").
    internal static readonly Tag Mestiere = new("mestiere")
    {
        "l'elettricista", "l'idraulico", "il fabbro", "il tecnico della caldaia",
        "il tuttofare", "l'antennista", "il vetraio", "il giardiniere",
        "il muratore", "l'imbianchino", "il piastrellista", "il condizionatorista",
        "lo spazzacamino", "il gommista", "il corniciaio", "il tappezziere",
    };
    internal static readonly Tag Attrezzo = new("attrezzo")
    {
        "il trapano", "la scala", "il tagliaerba", "l'idropulitrice",
        "l'avvitatore", "il decespugliatore", "la levigatrice", "il carrello",
        "il flessibile", "la betoniera", "il tagliasiepi", "la sega circolare",
        "la chiave inglese", "il martello pneumatico", "la pistola termica", "il saldatore",
    };
    internal static readonly Tag Elettrodomestico = new("elettrodomestico")
    {
        "la cappa", "la lavatrice", "l'aspirapolvere", "il condizionatore",
        "l'addolcitore", "la caldaia", "il depuratore dell'acqua", "la lavastoviglie",
        "il forno", "il congelatore", "l'asciugatrice", "il boiler",
        "la friggitrice ad aria", "il robot da cucina", "lo scaldabagno", "il tritarifiuti",
    };
    internal static readonly Tag Alimento = new("alimento")
    {
        "il latte", "lo yogurt", "la panna", "il sugo aperto",
        "la maionese", "il pesto", "quel formaggio", "l'affettato",
        "il tonno in scatola aperto", "la ricotta", "il mascarpone", "quel würstel",
        "il ragù di domenica scorsa", "la mozzarella nel siero", "quello yogurt greco", "il burro dimenticato fuori",
    };

    /// <summary>Le IA che "fanno tutto loro": brand reali. Prima di Percepito, che le cita.</summary>
    internal static readonly Tag Ai = new("ai")
    {
        "ChatGPT", "un'IA", "l'intelligenza artificiale", "Gemini", "Copilot", "Claude",
        "Grok", "Perplexity", "DeepSeek", "Mistral", "un modello open source", "un'AI cinese",
        "un'IA che ha visto in un reel", "Alexa", "quel robot di ChatGPT",
    };

    // ── I PEZZI DELLA FUNZIONE ── (dichiarati prima di {Funzione}, che li ricompone)
    // Cosa si cerca "in zona": oggetto di "trovare", articolo (o niente, per i plurali) già dentro.
    internal static readonly Tag Cercato = new("cercato")
    {
        "persone con le tue stesse passioni", "lavoro", "chi porta a spasso il cane", "babysitter disponibili",
        "chi può dare ripetizioni", new($"qualcuno che ti presta {Attrezzo}"), "compagni per andare in palestra",
        "persone con cui studiare la stessa materia", "persone con cui condividere un ufficio",
        "campi sportivi liberi da prenotare", "gente per il calcetto del giovedì", "il quarto per il burraco",
        "chi ti aiuta a montare un armadio", "qualcuno che ti annaffi le piante",
    };

    // Dove si cerca: la preposizione sta nella voce.
    internal static readonly Tag Zona = new("zona")
    {
        new($"nella zona di {City.Any}"), new($"a {City.Any} e dintorni"), "sotto casa", "nel tuo quartiere",
        "nel tuo condominio", "a dieci minuti a piedi da te",
    };

    // Cosa si è perso, dopo "dove hai": participio + oggetto.
    internal static readonly Tag Smarrito = new("smarrito")
    {
        "parcheggiato", new($"parcheggiato la bici nella zona di {City.Any}"), "nascosto i regali di Natale",
        "lasciato l'ombrello l'ultima volta", "salvato quel PDF importantissimo", new($"messo {Attrezzo}"),
        "messo la garanzia della lavatrice", "lasciato le chiavi della cantina", "infilato il libretto della caldaia",
        "messo il telecomando del condizionatore",
    };

    // Cosa gira in prestito, dopo "chi ti ha prestato" / "a chi hai prestato".
    internal static readonly Tag Prestito = new("prestito")
    {
        "quel libro", new($"{Attrezzo}"), "la tenda da campeggio", "il Tupperware buono", "i DVD di Fantozzi",
        "la teglia delle lasagne", "il caricabatterie del portatile",
    };

    // Le cose già fatte (o no), dopo "se hai già": participio + complemento.
    internal static readonly Tag GiaFatto = new("gia_fatto")
    {
        "visto quel film", new($"chiamato tua {Parente.F} questa settimana"), new($"chiamato tuo {Parente.M} questo mese"),
        new($"annaffiato la pianta {Giorni.Any}"), "pagato il bollo della macchina", "preso la pastiglia stamattina",
        "risposto a quella mail", "spento il gas", "letto quel libro",
    };

    // Dove c'è fila, dopo "quanta fila c'è".
    internal static readonly Tag Fila = new("fila")
    {
        "al supermercato", "al pronto soccorso", "alla posta", "all'anagrafe", "dal medico di base",
        "in quel locale", "al casello",
    };

    // Il momento dell'avviso, dopo "quando": una clausola col suo verbo.
    internal static readonly Tag Avviso = new("avviso")
    {
        "un prodotto torna disponibile", "piove dove sei", "un volo scende sotto il tuo budget",
        "il bucato è asciutto", "passa il camion della differenziata", "scade il parcheggio",
        "il vicino parcheggia davanti al tuo passo carrabile",
    };

    // Funzioni generiche: versioni "da bar" di app che esistono già a bizzeffe. Nessun nome di brand.
    // Due registri: (1) plausibili-ma-esistono-già; (2) iper-banali mono-scopo (l'app per la cosa
    // talmente minima che non ti serve un'app). Più voci = meno ripetizione, quindi meno noia. Le
    // famiglie che si ripetevano ("trovare … nella zona di", "ricordarti dove hai …", "dirti se hai già …")
    // sono smontate nei pezzi qui sopra; le voci che fanno ridere per il dettaglio intero restano intere.
    internal static readonly Tag Funzione = new("funzione")
    {
        // ── Composte dai pezzi ──
        new($"trovare {Cercato} {Zona}"),
        new($"trovare al volo {Cercato} {Zona}"),
        new($"trovare in due minuti {Cercato} {Zona}"),
        new($"trovare {Mestiere} disponibile entro un'ora"),
        new($"ricordarti dove hai {Smarrito}"),
        new($"farti ricordare dove hai {Smarrito}"),
        new($"ricordarti chi ti ha prestato {Prestito}"),
        new($"ricordarti a chi hai prestato {Prestito}"),
        new($"dirti se hai già {GiaFatto}"),
        new($"capire se hai già {GiaFatto}"),
        new($"sapere quanta fila c'è {Fila}"),
        new($"ricevere un avviso quando {Avviso}"),
        new($"farti suonare il telefono quando {Avviso}"),
        // ── Intere ──
        "dirti cosa cucinare con quello che hai nel frigo",
        "riconoscere una pianta da una foto",
        "dirti se un prodotto del supermercato fa male",
        "dividere le spese tra amici",
        "prenotare dal barbiere senza telefonare",
        new($"trovare un parcheggio libero vicino a _‘{Genera("locali")}’_"),
        "sapere a che ora passa davvero l'autobus",
        "vendere le cose che non usi più",
        "condividere la macchina con chi fa la tua strada",
        "ricordarti di bere l'acqua",
        "organizzarti le vacanze col budget che hai",
        "farti portare la spesa a casa",
        // ── Plausibili, ma esistono già a bizzeffe ──
        "ricordarti quando scadono documenti e bollette",
        "confrontare automaticamente i prezzi dei supermercati vicini",
        "sapere se un negozio è davvero aperto in questo momento",
        new($"scoprire gli eventi gratuiti nella zona di {City.Any} questo weekend"),
        "condividere gli avanzi di cibo invece di buttarli",
        "calcolare quanto spendi davvero ogni mese",
        "trovare il distributore di benzina più conveniente lungo il percorso",
        "organizzare automaticamente i turni di una squadra",
        "sapere quanto vale un oggetto fotografandolo",
        "trovare un tavolo libero nei locali senza telefonare",
        "condividere l'abbonamento della palestra con un amico",
        "trovare il percorso più sicuro per tornare a casa",
        "sapere se una recensione online è probabilmente falsa",
        "ricordarti tutte le garanzie dei prodotti acquistati",
        "ricevere offerte solo sui prodotti che compri davvero",
        "organizzare automaticamente una lista della spesa per la settimana",
        "riconoscere automaticamente un problema dell'auto dal rumore",
        "conservare tutti gli scontrini in automatico",
        "trovare il regalo perfetto in base alla persona e al budget",
        "sapere se una casa è un buon affare prima di visitarla",
        "calcolare il momento migliore per partire evitando il traffico",
        "ricordarti quando cambiare pneumatici, filtri e manutenzione",
        "sapere se un prezzo è davvero conveniente rispetto allo storico",
        "organizzare automaticamente i documenti importanti",
        "trovare fotografi, musicisti o professionisti disponibili per un evento",
        "trasformare automaticamente appunti scritti a mano in testo ordinato",
        // ── Iper-banali ma PLAUSIBILI: la cosa minima, ma è l'idea che qualcuno la pensa davvero ──
        "sapere quale telecomando controlla quel dispositivo",
        // "si può ancora mangiare" e non "è ancora buono": regge anche con gli alimenti femminili.
        new($"dirti se {Alimento} si può ancora mangiare, senza nemmeno aprire il frigo"),
        "capire quale chiave apre quella serratura",
        "calcolare se hai abbastanza avanzi per evitare di cucinare",
        "ricordarti l'ultima volta che hai cambiato le lenzuola",
        "scegliere quale maglietta mettere in base a quelle che non usi da tempo",
        "ricordarti quale vino era quello che ti era piaciuto",
        new($"capire se hai già trovato il {Piatti.M} al supermercato"),
        new($"capire se hai già trovato la {Piatti.F} al supermercato"),
        new($"ricordarti quale filtro comprare per {Elettrodomestico}"),
        "dirti quale vite serve per quel mobile IKEA",
        new($"ricordarti in quale scatolone hai messo {Elettrodomestico} durante il trasloco"),
        "ricordarti quale password hai cambiato sul televisore",
        "dirti quale finestra hai lasciato aperta",
        "calcolare se hai abbastanza batteria per arrivare a casa",
        new($"trovare un kebab ancora aperto a {City.Any} alle {TimeSlot.Notte}"),
        "sapere se conviene aspettare i saldi o comprarlo adesso",
        new($"dirti se tuo {Parente.M} ti sta chiamando per soldi prima ancora di rispondere"),
    };

    // ── I PEZZI DEL TWIST ──
    // Cosa fa l'IA del twist, dopo "che": terza persona, sempre rivolta a "te".
    internal static readonly Tag AiFa = new("ai_fa")
    {
        "ti capisce l'umore", "ti dà del lei", "ti fa i complimenti", "ti risponde in rima",
        "ti sgrida se sparisci per un giorno", "ti augura il buongiorno", "ti chiama per nome",
    };

    // La restrizione, dopo "ma solo".
    internal static readonly Tag Restrizione = new("restrizione")
    {
        new($"per gente di {City.Any}"), new($"in dialetto stretto di {City.Any}"), "il martedì",
        "su invito", "per chi ha il telefono nuovo", "nei giorni feriali",
    };

    // Il twist iper-specifico: qui ogni tanto spunta la città. Tutte le voci sono invariabili (nessun
    // aggettivo da accordare), così reggono dopo qualunque {Piattaforma}, maschile o femminile.
    // Niente parentesi dentro le voci: {Dettaglio} a volte le mette già intorno, e uscirebbero annidate.
    internal static readonly Tag DettaglioSpecifico = new("dettaglio_specifico")
    {
        new($"con {Ai} che {AiFa}"),
        new($"nel range di {2..8} km da {City.Any}"),
        new($"ma solo {Restrizione}"),
        "con le notifiche push",
        new($"nel dialetto di {City.Any}"),
        "ma senza pubblicità, quindi gratis per sempre",
        "con un sistema di punti che non serve a niente",
        "con la blockchain, e non sa spiegare perché",
        "con un avatar 3D che ti fa l'occhiolino",
        "con un abbonamento premium a 99 centesimi al mese",
        new($"con la voce di sua {Parente.F} come assistente"),
        "che funziona anche offline, ma serve internet",
        "con un badge da sbloccare tipo Duolingo",
        "in versione gamificata, con le monetine finte",
    };

    // Il twist NON è vincolato alla parentesi: spesso il titolo resta pulito, quando c'è di solito scorre
    // INLINE come parte della funzione (dopo una virgola) e solo ogni tanto tra parentesi. Selezione
    // uniforme + chiavi locali che non deduplicano → il rapporto lo dà la molteplicità delle voci: qui
    // ~metà titoli puliti, un quarto inline, un quarto tra parentesi.
    internal static readonly Tag Dettaglio = new("dettaglio")
    {
        "",
        "",
        "",
        "",
        new($", {DettaglioSpecifico}"),
        new($" _({DettaglioSpecifico})_"),
    };

    // ══ CENTRO ══ (pesati: entrano nel punteggio)
    // ── I PEZZI DEL PIANO ── (non pesati: il punteggio lo porta la voce di {Percepito} che li compone)
    // Chi si prende il lavoro: i parenti condivisi tipizzati, col possessivo concordato.
    internal static readonly Tag Aiutante = new("aiutante")
    {
        new($"mio {Parente.Pari.M}"), new($"mia {Parente.Pari.F}"),
        new($"mio {Parente.Giovane.M}"), new($"mia {Parente.Giovane.F}"),
    };

    // Il verbo della delega, prima dell'aiutante.
    internal static readonly Tag Delega = new("delega") { "ci pensa", "se ne occupa", "me lo fa", "me lo sistema", "lo programma" };

    // Il titolo che lo qualifica: relativa invariabile, regge con ogni parente (niente età).
    internal static readonly Tag Credenziale = new("credenziale")
    {
        "che smanetta, due sere", "che studia informatica", "che ha fatto un corso online",
        "che ha già fatto il sito della pizzeria, sarà uguale", "che si è montato il computer da solo",
        "che ripara i telefoni al mercato", "che passa le giornate al computer", "che ha fatto il volantino della sagra",
    };

    // Il fai-da-te con l'IA: cosa ne fa, e in quanto (tempo o soldi).
    internal static readonly Tag FareAi = new("fare_ai") { "lo faccio", "lo genero tutto", "lo scrivo", "lo metto in piedi", "lo tiro su" };
    internal static readonly Tag Quanto = new("quanto")
    {
        "in un weekend", "in una sera", "tra un caffè e l'altro", "in pausa pranzo", "senza spendere un euro",
        "a costo zero",
    };

    // Il fai-da-te col codice altrui: dove lo prende, e il ritocco ("e" dentro, così regge "e via").
    internal static readonly Tag Recupero = new("recupero")
    {
        new($"copio il codice da un tutorial su {Social.Any.Fissato}"), "scarico un template", "prendo un tema di WordPress",
        "scarico il codice da un forum", "copio due righe da un video", "parto da un modello già fatto",
    };
    internal static readonly Tag Ritocco = new("ritocco")
    {
        "e cambio il logo", "e poi lo adatto", "e via", "e ci metto i miei colori", "e cambio due scritte", "e cambio solo il nome",
    };

    // Come lo liquida ("il sito del cugino"): pesca i parenti condivisi tipizzati.
    internal static readonly Tag Percepito = new("percepito")
    {
        new($"{Delega} {Aiutante} {Credenziale}", 2),
        new($"{Aiutante} ci mette due click", 2),
        new($"ci smanetta {Aiutante} nel weekend", 2),
        new($"{FareAi} con {Ai} {Quanto}", 2),
        new($"{Ai} ormai fa tutto, io ci metto l'idea", 2),
        new($"tanto mi ha detto mio {Parente.Anziano.M} che è una figata", 2),
        ("ci vuole niente, è solo questione di mettersi lì", 2),
        ("basta un programmatore e siamo a posto", 2),
        new($"{Recupero} {Ritocco}", 2),
        new($"ci pensa mio {Parente.Giovane.M}, ha tredici anni ma se la cava col computer", 2),
        ("faccio prima un MVP e poi, se funziona, assumo qualcuno", 2),
        ("il difficile è l'idea, il resto è manovalanza", 2),
        new($"il logo e la parte tecnica li ordino su {Marketplace.Any.Fissato}, costa poco", 2),
    };

    // A CHI SERVIREBBE: iper-specifico apposta, ma abbastanza generico da valere per qualunque idea
    // (mai legato al dominio della {Funzione} pescata in apertura). Voce del narratore, non sua.
    // Participio femminile: il soggetto sottinteso è l'IDEA ("È pensata per chi…").
    internal static readonly Tag Pensata = new("pensata") { "pensata", "fatta", "fatta apposta", "studiata", "nata" };
    // L'abitudine, dopo "per chi": terza persona singolare.
    internal static readonly Tag Abitudine = new("abitudine")
    {
        "si scorda sempre l'ombrello quando piove", "arriva sempre tardi agli appuntamenti",
        "non trova mai le chiavi la mattina", "rimanda la spesa fino all'ultimo momento",
        "si addormenta con la TV accesa", "cambia idea sul da farsi ogni due minuti",
        "ha sempre il telefono scarico al momento sbagliato", "non ricorda mai le password",
        "rimanda le cose importanti a domani", "controlla le notifiche in continuazione",
        "non chiede mai indicazioni a nessuno", "si lamenta sempre ma non cambia mai abitudini",
        "perde sempre lo scontrino", "non legge mai le istruzioni", "ha sempre da ridire ma non cambia mai nulla",
        "non risponde mai ai vocali", "apre il frigo ogni dieci minuti", new($"tiene {40..300} schede aperte nel browser"),
        "dice sempre che da lunedì cambia tutto", "si perde anche col navigatore",
    };
    internal static readonly Tag Pubblico = new("pubblico")
    {
        new($"{Pensata} per chi {Abitudine}", 3),
    };

    // COME "FUNZIONA": spiegazione semplicistica e generica, mai gergo tecnico — deve restare chiara
    // anche a chi non programma. Frasi complete (soggetto sottinteso: l'idea), smontate in tre formule.
    // "funziona con {Trovata}, {CodaMecc}"
    internal static readonly Tag Trovata = new("trovata")
    {
        "un pulsante", "un sistema di voti tra gli utenti", "la geolocalizzazione", "un questionario di due minuti",
        "un codice QR", "il Bluetooth", "una mappa con le puntine colorate", "un calendario condiviso",
    };
    internal static readonly Tag CodaMecc = new("coda_meccanismo")
    {
        "tanto basta quello", "anche se non se ne capisce il motivo", "dice", "e il resto vien da sé",
        "come tutte le cose geniali", "almeno sulla carta",
    };
    // "ci pensa {Automatismo}"
    internal static readonly Tag Automatismo = new("automatismo")
    {
        "un algoritmo, anche se lui non sa spiegare come funzioni", "una chat automatica, sempre sveglia",
        "una lista che si aggiorna da sola", "una community di persone che si aiutano tra loro",
        "un sistema che impara da solo, dice",
    };
    // "basta {Gesto} e {Esito}"
    internal static readonly Tag Gesto = new("gesto")
    {
        "una notifica", "una foto", "un abbonamento", "fare una domanda", "un click", "scuotere il telefono", "un vocale",
    };
    internal static readonly Tag Esito = new("esito")
    {
        "si sa già tutto", "il resto lo fa l'app", "si sblocca tutto", "la risposta arriva subito",
        "il problema sparisce", "si sistema tutto da sé",
    };
    internal static readonly Tag Meccanismo = new("meccanismo")
    {
        new($"funziona con {Trovata}, {CodaMecc}", 3),
        new($"ci pensa {Automatismo}", 3),
        new($"basta {Gesto} e {Esito}", 3),
        ("funziona da sola una volta aperta, dice", 3),
        ("funziona semplicemente mettendo in contatto le persone", 3),
        ("funziona mandando un avviso al momento giusto", 3),
    };

    // IL MODELLO DI GUADAGNO: ingenuo e sicuro di sé quanto il resto. Frasi complete, smontate in formule.
    internal static readonly Tag Prezzo = new("prezzo")
    {
        "due euro al mese", "99 centesimi a settimana", new($"{2..9} euro l'anno"), "un caffè al mese",
    };
    // Dopo "è gratis,".
    internal static readonly Tag GratisCoda = new("gratis_coda")
    {
        "poi si vedrà", "tanto poi si ripaga in altro modo", "ma solo per i primi mille iscritti",
        "per sempre, poi si vedrà", "il guadagno arriva dopo, da qualche parte",
    };
    // Dopo "ha già pensato al tasto".
    internal static readonly Tag Tasto = new("tasto")
    {
        "per togliere la pubblicità, ovviamente a pagamento", "dona, per chi proprio ci tiene",
        "«offrimi un caffè»", "premium dorato, che non fa niente ma è dorato",
    };
    // Dopo "guadagna con".
    internal static readonly Tag Fonte = new("fonte")
    {
        "la pubblicità di un'attività del quartiere", "una piccola commissione che, dice, nessuno noterà",
        "gli sponsor della sagra del paese", "i volantini del negozio sotto casa, ma in digitale",
    };
    internal static readonly Tag Modello = new("modello")
    {
        new($"guadagna con {Fonte}", 3),
        new($"ci mette un abbonamento a {Prezzo}, tanto lo pagano tutti", 3),
        new($"ha in mente un abbonamento premium a {Prezzo} per chi ha davvero fretta", 3),
        new($"è gratis, {GratisCoda}", 3),
        new($"ha già pensato al tasto {Tasto}", 3),
        ("ci mette una versione a pagamento con più opzioni", 3),
        ("guadagna vendendo lo spazio pubblicitario, non i dati, giura", 3),
        ("ha pensato a un abbonamento annuale scontato del 20%", 3),
        ("ci mette un abbonamento che si disdice solo con raccomandata a/r", 3),
        ("guadagna sui dati degli utenti, ma con rispetto, dice", 3),
        ("prevede una prova gratuita di sette giorni che si rinnova da sola per sempre", 3),
    };

    // LA SQUADRA: chi la farà davvero, e a che condizioni (sfruttamento detto come un'opportunità).
    internal static readonly Tag Squadra = new("squadra")
    {
        "Il team lo trova con uno stage gratuito, ripagato in visibilità",
        new($"Cerca un socio tecnico che faccia tutto, in cambio del {1..5}% e di tanta passione"),
        "Il welfare aziendale c'è già: un ficus e la parola «resilienza»",
        "Promette un ambiente giovane e dinamico, cioè si urla ma con le felpe",
        "Gli sviluppatori li prende freelance, così se va male non era un dipendente",
        "Lo stipendio arriverà con il primo round di investimento, che arriverà con il prodotto, che arriverà con il team",
        new($"Ha già un dipendente: suo {Parente.Giovane.M}, pagato in pizze"),
        "In ufficio ci sarà il calcio balilla, al posto degli straordinari pagati",
        "Il socio che la sa fare lo pagherà in quote e visibilità",
        "Chi ci lavorerà lo scoprirà al momento di chiedere lo stipendio",
    };

    // LA CULTURA AZIENDALE: la pagina «Lavora con noi» scritta in burocratese HR. Il benefit è un diritto
    // (o meno), la clausola lo svuota (invariabile: regge benefit di ogni genere e numero); il motto è tossico ma detto con l'entusiasmo di un poster.
    internal static readonly Tag Benefit = new("benefit")
    {
        "accesso ai servizi igienici mantenuti puliti", "una postazione condivisa con quattro colleghi",
        "il riscaldamento", "la pausa pranzo, da 15 a 45 minuti", "i giorni di malattia",
        "lo stipendio puntuale nella valuta corrente", "la macchinetta del caffè gratuita, cialde escluse",
        "un PC aziendale con Windows XP", "internet fino a 500 MB al giorno", "lo smart working",
        "i buoni pasto, esclusi i giorni in smart working", "una sedia con tutte e cinque le rotelle",
        "le ferie, da concordare con il founder", "la luce naturale, dalla finestra del bagno",
    };
    internal static readonly Tag Clausola = new("clausola")
    {
        "compatibilmente con le esigenze di presidio", "previo allineamento ai KPI",
        "secondo cadenza amministrativa prevista", "in conformità ai requisiti di decoro",
        "previa concessione del founder", "nel perimetro operativo di riferimento",
        "a fronte di compliance comportamentale e assenza di segnalazioni", "su base volontaria obbligatoria",
        "entro finestra autorizzata", "salvo picchi di lavoro, cioè sempre",
    };
    internal static readonly Tag Motto = new("motto")
    {
        "siamo una grande famiglia", "qui nessuno guarda l'orologio", "il weekend è uno stato mentale",
        "non cerchiamo dipendenti, cerchiamo persone che vivono il progetto",
        "la flessibilità è il nostro valore (la tua)", "da noi ogni errore è un'occasione di straordinario",
        "lavoriamo per obiettivi, e l'obiettivo è tutto", "il lunedì lo amiamo, anche di domenica",
        "pretendiamo il massimo perché crediamo in te", "le persone sono il nostro asset più rinnovabile",
    };
    internal static readonly Tag Orario = new("orario")
    {
        "Orario di lavoro contenuto entro un massimo di 12 ore, con un minimo di 10, quale baseline di presidio",
        "Orario flessibile: si entra quando si vuole, purché alle 8, e si esce quando si è finito",
        "Turni equamente distribuiti: tutti fanno la notte, a rotazione, tutte le notti",
    };
    internal static readonly Tag Cultura = new("cultura")
    {
        new($"Sulla pagina «Lavora con noi» c'è già scritto _‘{Motto}’_", 4),
        new($"Nel pacchetto benefit ha messo {Benefit}, {Clausola}", 4),
        new($"Il pacchetto benefit è pronto: {Benefit}, {Clausola}; e {Benefit}, {Clausola}", 3),
        new($"Ha già scritto la cultura aziendale: _‘{Motto}’_; tra i benefit, {Benefit}, {Clausola}", 3),
        new($"Il bonus «Bisestile» è già previsto: un giorno di paga in più ogni quattro anni, {Clausola}", 2),
        new($"{Orario}", 2),
    };

    // ══ IL NODO TECNICO ══ due tag che si combinano in {Nodo} ("dà per scontato X, ma poi ammette Y"), come
    // Torti+Scusanti dell'Ex. {Presupposto} è la cosa tecnica che dà per scontata (una clausola che parte
    // da "che", così regge dopo qualunque verbo); {Intoppo} è il dettaglio che la smonta, detto da lui senza
    // accorgersene: sempre una clausola finita in terza persona, così regge dopo "ma", "però" e "ammette che".
    // Il bersaglio è la facilità con cui si tratta un tema tecnico senza conoscerlo, non chi lo fa.
    // Vanno dichiarati PRIMA di {Nodo}: gli inizializzatori statici girano nell'ordine del file.
    internal static readonly Tag Presupposto = new("presupposto")
    {
        "che i dati arrivino da soli dai negozi della zona",
        "che basti collegarsi ai sistemi del Comune",
        "che le altre app si colleghino da sole alla sua",
        "che gli utenti inseriscano tutto a mano, ogni giorno, per sempre",
        new($"che {Ai} sappia sempre la risposta giusta"),
        "che basti una foto perché il telefono capisca tutto",
        "che la posizione sia sempre precisa al metro",
        "che tutti abbiano già l'ultimo modello di telefono",
        "che la connessione ci sia ovunque, anche in cantina",
        "che le notifiche arrivino sempre, a tutti, subito",
        "che un solo server regga qualsiasi numero di utenti",
        "che basti aggiungere la blockchain perché nessuno possa barare",
        "che l'accesso con SPID si aggiunga come un pulsante",
        new($"che {Marketplace.Any.Fissato} lasci usare i suoi prezzi, tanto sono pubblici"),
        "che i negozi vogliano caricare da soli i loro prezzi",
        "che l'utente lasci sempre attiva la posizione, per comodità",
    };

    internal static readonly Tag Intoppo = new("intoppo")
    {
        "non ha ancora capito da dove arriverebbero i dati",
        "sulla privacy pensa di informarsi a lancio avvenuto",
        "quella parte la sistemerà dopo il lancio",
        new($"per quel punto si è segnato di chiedere a suo {Parente.Pari.M}"),
        "ne ha sentito parlare in un podcast e non ricorda quale",
        "nessuno gli ha ancora detto se si può fare",
        "conta di scoprirlo strada facendo",
        "non ha ancora guardato quanto costerebbe tenerlo acceso",
        "non ha ancora deciso chi lo dovrà aggiornare",
        "ha già scelto il nome e il logo, quindi il resto viene",
        new($"l'ha letto in un post su {Social.Any.Fissato} e da lì non ha più approfondito"),
        "la parte più difficile l'ha già assegnata a qualcuno che ancora non lo sa",
        new($"per il resto si affida a {Ai}, che secondo lui saprà come fare"),
        "le regole degli store le guarderà quando l'app sarà già pronta",
    };

    // Il connettivo avversativo: solo quelli che reggono qualunque intoppo (clausola finita in terza persona).
    internal static readonly Tag Ma = new("ma_startup") { "ma", "però", "solo che", "ma poi ammette che" };

    // Il verbo che introduce il presupposto (regge "che …").
    internal static readonly Tag DaPerScontato = new("da_per_scontato")
    {
        "Dà per scontato", "Parte dal presupposto", "Per lui è ovvio", "Assicura", "Scommette", "È convinto",
    };

    // La chiusa facoltativa: tre volte su quattro niente (vuote ripetute apposta, come in {Dettaglio}).
    internal static readonly Tag ChiusaNodo = new("chiusa_nodo") { "", "", "", ", e per lui la questione è chiusa" };

    internal static readonly Tag Nodo = new("nodo")
    {
        new($"{DaPerScontato} {Presupposto}, {Ma} {Intoppo}{ChiusaNodo}"),
    };

    // COMPETENZE DICHIARATE contro quelle reali: predicati in terza persona ("ha ..."), il dettaglio che
    // fa il resto è sempre piccolo e vero. Niente giudizio del narratore.
    // "ha {Studio} su {Materia}"
    internal static readonly Tag Studio = new("studio")
    {
        new($"fatto un corso online da {2..6} ore"), new($"visto {3..9} video"), "letto mezzo libro",
        "seguito una diretta di due ore", "salvato una ventina di reel",
    };
    internal static readonly Tag Materia = new("materia")
    {
        "come si programma", "come si fa un'app", "Python", "come si diventa sviluppatori in trenta giorni",
        "come si lancia un'app senza saper programmare",
    };
    internal static readonly Tag Competenza = new("competenza")
    {
        new($"ha {Studio} su {Materia}"),
        "ha installato WordPress una volta",
        "sa usare bene Excel",
        "ha una laurea in tutt'altro, ma è portato",
        "ha aggiornato il telefono da solo, senza chiedere aiuto",
        "ha il computer più veloce del gruppo di amici",
        "ha fatto una volta il sito per un matrimonio",
        "ha scritto una macro su Excel, che funziona ancora",
        "ha sistemato il Wi-Fi a metà condominio",
        new($"ha un canale su {Social.Any.Fissato} con {2..9} iscritti"),
    };

    // I TEMPI: il "MVP in un weekend" e i suoi cugini. Frasi complete, terza persona.
    // "Vuole {Traguardo} pronto entro {Scadenza}, {CodaTempi}": traguardi tutti maschili, per "pronto".
    internal static readonly Tag Traguardo = new("traguardo") { "il primo prototipo", "l'MVP", "il sito", "il prototipo", "tutto quanto" };
    internal static readonly Tag Scadenza = new("scadenza") { new($"{Giorni.Any}"), "fine mese", new($"{Mesi.Any}"), "Natale", "la settimana prossima" };
    internal static readonly Tag CodaTempi = new("coda_tempi")
    {
        "poi si vede", "il logo l'ha già fatto fare", "manca solo il codice", "i test li farà chi lo scarica", "tanto il nome ce l'ha già",
    };
    internal static readonly Tag Tempi = new("tempi")
    {
        new($"Vuole {Traguardo} pronto entro {Scadenza}, {CodaTempi}"),
        "Il primo prototipo lo vuole pronto in un weekend",
        new($"Per la versione completa ha previsto {2..5} giorni, i test li farà chi la scarica"),
        new($"Il lancio è fissato tra {3..6} settimane, il logo è già pronto"),
        "Ha già il nome, il dominio e la data di uscita: manca solo il codice",
        "La versione beta esce appena ha finito di scegliere i colori",
    };

    // Il QUANDO/DOVE: frammenti (scorrono in "…{nome}, {professione}, {genesi}."). Il "dove" pesca il
    // social condiviso. Momenti passivi/qualunque apposta: chi ha l'idea non ci ha "lavorato sopra",
    // gli è capitata — non prendiamoci gioco della persona, solo dell'idea (vedi Funzione).
    // Smontati in {Momento} (quando/dove era) + {Attivita} (cosa stava facendo, senza fare niente).
    internal static readonly Tag Momento = new("momento")
    {
        "una sera sul divano", new($"alle {TimeSlot.Notte}"), "in pausa pranzo", "in bagno", "in coda alla posta",
        "in sala d'attesa dal dentista", "in treno", "in tangenziale, imbottigliato nel traffico",
    };
    internal static readonly Tag Attivita = new("attivita")
    {
        new($"scrollando {Social.Any.Fissato}"), new($"leggendo i commenti di un video su {Social.Any.Fissato}"),
        new($"sotto il reel di un motivatore su {Social.Any.Fissato}"), "fissando il vuoto",
        "col telefono in mano da mezz'ora", "davanti all'ennesimo tutorial per diventare ricchi",
        "guardando un documentario sui miliardari",
    };
    internal static readonly Tag Genesi = new("genesi")
    {
        new($"{Momento}, {Attivita}"),
        new($"{Attivita}, {Momento}"),
        "al terzo spritz",
        new($"dopo l'ennesima ora su {Social.Any.Fissato}"),
        new($"al _‘{Genera("locali")}’_, verso il terzo giro"),
        "tornando a casa dall'aperitivo",
        new($"alle {TimeSlot.Notte}, aspettando il sonno"),
        new($"al matrimonio di suo {Parente.Pari.M}, annoiato a morte", 2),
    };

    internal static readonly Etichetta LblDettaglio = new("dettagli");


    /// <inheritdoc />
    public override string Slug => "startup";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new() { Order = 7, Name = "Soluzioni tech incredibili", Description = "Hai una soluzione ma forse non c'è il problema! Ecco l'idea!" };

    /// <inheritdoc />
    // MarkovChaos = 0: niente conio dei nomi. Qui vogliamo realismo (nomi veri), non varianti inventate.
    public override GenerationSettings? PhraseSettings { get; } = new() { MinPhrases = 3, MaxPhrases = 4, MinScore = 12, Separators = [". ", ".\n"], MarkovChaos = 0 };

    /// <summary>Apertura = l'IDEA (titolo) + IL TIPO che l'ha avuta. Poi il Core fa la DESCRIZIONE.</summary>
    public override Frase? Apertura => new($"## {Piattaforma} per {Funzione}{Dettaglio}\n\n_L'ha avuta {Nome.M}, {Professioni.M}, {Genesi}._\n\n");

    // Oltre a "dettagli": parole di contenuto che ricorrono in gruppi Core/Tag diversi e che, se
    // duplicate nello stesso testo, si notano (brand, tecnicismi, il "weekend" onnipresente…). Scoperte
    // scansionando le liste per parole condivise tra bucket distinti — non le particelle generiche
    // ("cosa", "solo"…), che ricorrono ovunque e renderebbero la generazione quasi impossibile.
    /// <inheritdoc />
    public override List<Etichetta>? UniqueLabels { get; } =
        [LblDettaglio, "weekend", "gratis", "abbonamento", "pubblicit", "MVP", "dati", "blockchain", "notific",
         "foto", "server", "privacy", "lancio",
         // ricorrenti fra i pezzi smontati (piano, meccanismo, competenze, genesi, tempi)
         "WordPress", "click", "corso online", "reel", "tutorial", "vocal", "caffè", "Natale", "computer",
         "Instagram", "TikTok", "Facebook", "Twitter", "LinkedIn", "YouTube", "WhatsApp", "Telegram", "Snapchat",
         "Reddit", "Twitch", "Pinterest"];


    /// <inheritdoc />
    // Un tema per gruppo: mai due frasi che dicono la stessa cosa nello stesso testo.
    public override List<string>? ExclusiveGroups { get; } =
        [Pubblico.Key, Meccanismo.Key, Modello.Key, Nodo.Key, Competenza.Key, Tempi.Key, Squadra.Key, Cultura.Key];

    /// <inheritdoc />
    // LA DESCRIZIONE: elabora solo l'IDEA — come pensa di realizzarla ({Percepito}, la sua voce), a chi
    // servirebbe, come "funziona", come ci guadagna. Niente verdetto del narratore sull'inutilità
    // dell'idea (quella la ricava da solo il lettore dalla specificità di {Funzione} in apertura), niente
    // gergo da addetti ai lavori, e niente aggettivo del narratore sulla sua sicumera: quello giudica LUI,
    // non l'idea — {Percepito} mostra il piano (concreto, suo), non lo etichetta.
    public override List<Frase> Core { get; } =
    [
        // ── COME PENSA DI REALIZZARLA: {Percepito} è la sua voce, non un giudizio. UN SOLO template:
        // {Percepito} non è esclusivo (voluto: ogni voce è un dettaglio concreto, non un tema ripetibile),
        // quindi un secondo template qui pescherebbe un'ALTRA citazione — stesso concetto ("ci pensa
        // qualcun altro") ripetuto con parole diverse, ridondante quanto un vero stutter testuale ──
        new($"Il piano è semplice: _‘{Percepito}’_", 4),
        // ── COSA DÀ PER SCONTATO (tecnicamente) e il dettaglio che lo smonta: {Presupposto} + {Ma} + {Intoppo} ──
        new($"{Nodo}", 5),
        // ── COMPETENZE DICHIARATE contro quelle reali (gruppo "competenza"). Un tag di gruppo esclusivo si
        // fissa da solo (stesso valore in ogni frase), quindi due Core con {Competenza} finivano nello
        // stesso testo con la stessa competenza ripetuta. Le due formulazioni condividono la parola
        // "dettagli", che è una UniqueLabel: il compositore non le ammette mai insieme. ──
        new($"Sulla parte tecnica {Competenza}, e per lui i dettagli sono già coperti", 4),
        new($"Le competenze tecniche non sono un problema: {Competenza}, il resto sono dettagli", 4),
        // ── I TEMPI: l'MVP in un weekend (gruppo "tempi") ──
        new($"{Tempi}", 4),
        // ── A CHI SERVIREBBE (gruppo "pubblico") ──
        new($"È {Pubblico}", 4),
        // ── COME "FUNZIONA" (gruppo "meccanismo") ──
        new($"{Meccanismo}", 5),
        // ── COME CI GUADAGNA (gruppo "modello") ──
        new($"{Modello}", 5),
        // ── CHI LA FARÀ DAVVERO (gruppo "squadra") ──
        new($"{Squadra}", 4),
        // ── LA CULTURA AZIENDALE (gruppo "cultura") ──
        new($"{Cultura}", 4),
    ];
}
