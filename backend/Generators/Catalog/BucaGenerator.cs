using AppIncontri = Backend.Generators.SharedContent.AppIncontri;
using City = Backend.Generators.SharedContent.City;
using Giorni = Backend.Generators.SharedContent.Giorni;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Mesi = Backend.Generators.SharedContent.Mesi;
using Nome = Backend.Generators.SharedContent.Nome;
using Fornitore = Backend.Generators.SharedContent.Fornitore;
using Artigiano = Backend.Generators.SharedContent.Artigiano;
using Parente = Backend.Generators.SharedContent.Parente;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Social = Backend.Generators.SharedContent.Social;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;
using Vip = Backend.Generators.SharedContent.Vip;

namespace Backend.Generators.Catalog;

/// <summary>
/// Scuse per dare buca: un messaggio corto, da mandare così com'è. Saluto, «non riesco» e UNA scusa
/// sola, specifica fino all'inutile (accompagnare lo zio a Cuneo a ritirare una macchina per il
/// ghiaccio comprata da un convento), più l'intoppo che rende indispensabile proprio te. Accanto alla
/// missione restano il colpevole + disgrazia del generatore di scuse da libro, e la verità nuda.
/// Ogni tanto il messaggio esce dentro la risposta dell'AI incollata per intero, virgolette comprese:
/// la finta chat, composta anche lei da pezzi diversi.
/// Due cursori fanno la cornice: il TONO (da «bomber» a «cordiali saluti») decide saluto, attacco,
/// emoji e firma; il RAPPORTO (da nemico a romantico) decide l'evento, il rinvio e un'altra firma.
/// Dove i due insieme cambiano il saluto (super informale + romantico = «amo») c'è una combinazione.
/// </summary>
/// <remarks>
/// La regola che tiene insieme le combinazioni: chi agisce è sempre il SOGGETTO e i verbi non si
/// accordano col genere ("ha rubato", "che ha comprato", "pare che pesi"), così un parente maschile o
/// femminile regge con ogni pezzo e non serve sdoppiare le liste.
/// I tag sono dichiarati dal più piccolo al più grande: gli inizializzatori statici girano
/// nell'ordine del file, e un tag citato prima della sua dichiarazione sarebbe nullo.
/// </remarks>
public sealed class BucaGenerator : GeneratorBase
{
    // ══ 0. LA CORNICE: i pezzi che fissano i cursori «Tono» e «Rapporto» ═══════════════════════
    // Le voci qui sotto sono solo il ripiego per la validazione al boot: a runtime le sovrascrivono i
    // Seeds delle opzioni scelte (vedi Variants in fondo), e si usano sempre .Fissato, così saluto,
    // evento e firma restano gli stessi in tutto il messaggio. Ogni pezzo porta con sé la sua
    // punteggiatura d'attacco («Bomber, », «.\n\nCordiali saluti»), così può anche essere vuoto: un
    // messaggio neutro a volte parte senza saluto, uno formale non chiude con un'emoji. Tutti si danno
    // del tu, anche nel registro formale: il «tu» con «cordiali saluti» è parte del gioco.

    internal static readonly Tag Saluto = new("saluto_buca") { "Ciao, " };
    /// <summary>Come si entra nel discorso dopo il saluto, minuscolo e con lo spazio: «con la presente ti
    /// comunico che », o niente.</summary>
    internal static readonly Tag Avvio = new("avvio_buca") { "" };
    internal static readonly Tag Evento = new("evento_buca") { "stasera" };
    /// <summary>Come finisce la riga: un'emoji con lo spazio davanti, un punto, o niente.</summary>
    internal static readonly Tag Chiusa = new("chiusa_buca") { "" };
    /// <summary>La firma, punteggiatura d'attacco compresa (". Un abbraccio", ".\n\nCordiali saluti").</summary>
    internal static readonly Tag Firma = new("firma_buca") { ". Un abbraccio" };
    /// <summary>Il rinvio su misura del rapporto, in coda a una delle forme del messaggio.</summary>
    internal static readonly Tag RinvioMirato = new("rinvio_mirato_buca") { "Recuperiamo presto" };
    /// <summary>Le ricorrenze dell'infanzia, con l'articolo: «la comunione» (di mia nipotina): vanno coi
    /// parenti bambini, mai con un genero.</summary>
    internal static readonly Tag RicorrenzaInfanzia = new("ricorrenza_infanzia_buca")
    {
        "il battesimo", "la comunione", "la cresima", "il saggio di danza", "la recita di Natale", "la festa di compleanno",
    };
    /// <summary>Le ricorrenze di un parente giovane, adulto o quasi: «la laurea» (di mio figliastro).</summary>
    internal static readonly Tag RicorrenzaGiovane = new("ricorrenza_giovane_buca")
    {
        "la laurea", "la festa per il ritorno dall'Erasmus", "la discussione della tesi", "la festa per il primo stipendio",
    };
    /// <summary>Le ricorrenze di un parente anziano: «gli ottant'anni» (di mio zio).</summary>
    internal static readonly Tag RicorrenzaAnziano = new("ricorrenza_anziano_buca")
    {
        "il compleanno", "gli ottant'anni", "la festa per la pensione", "le nozze d'oro", "l'onomastico",
    };
    /// <summary>L'inciso del rapporto dopo il «non riesco», virgola compresa («, e mi si spezza il
    /// cuore» per il romantico, «, e un po' ci godo» per il nemico), o niente.</summary>
    internal static readonly Tag Inciso = new("inciso_buca") { "" };
    /// <summary>La verità nuda su misura del rapporto, accanto a quelle che valgono per tutti.</summary>
    internal static readonly Tag VeritaMirata = new("verita_mirata_buca") { "ho detto sì solo per educazione" };

    // ══ 2. IL COLPEVOLE = possessivo + ruolo, animale + tratto, fantasma + defunto, … ═════════

    /// <summary>Gente che si ha "di proprio" (dopo "il mio").</summary>
    internal static readonly Tag ConoscenteM = new("conoscente_m_buca")
    {
        "ex", "coinquilino", "padrone di casa", "vicino di casa", "migliore amico", "compagno di calcetto",
        "personal trainer", "parrucchiere", "capo", "amico immaginario",
    };

    /// <summary>Gente che si ha "di propria" (dopo "la mia").</summary>
    internal static readonly Tag ConoscenteF = new("conoscente_f_buca")
    {
        "ex", "coinquilina", "padrona di casa", "vicina di casa", "migliore amica", "capa",
        "estetista", "amica immaginaria", "maestra delle elementari",
    };

    /// <summary>Un animale, con l'articolo indeterminativo.</summary>
    internal static readonly Tag Animale = new("animale_buca")
    {
        "un piccione", "un gabbiano", "una nutria", "un cinghiale", "un procione", "una capra",
        "un pavone", "un criceto", "il gatto del vicino", "il cane della portinaia",
    };

    /// <summary>Il tratto che rende l'animale un colpevole: invariabile, regge con maschile e femminile.</summary>
    internal static readonly Tag Tratto = new("tratto_buca")
    {
        "con chiari problemi personali", "con lo sguardo di chi ha visto cose", "in piena crisi di mezza età",
        "senza fissa dimora", "con un passato da chiarire", "che ce l'ha con me da anni",
    };

    /// <summary>Di chi è il fantasma.</summary>
    internal static readonly Tag Defunto = new("defunto_buca")
    {
        "Mussolini", "Garibaldi", "Napoleone", "Giulio Cesare", "Dante Alighieri",
        new($"mio {Parente.Anziano.M}, buonanima"),
        new($"mia {Parente.Anziano.F}, buonanima"),
    };

    /// <summary>Uno sport da "squadra nazionale" improbabile.</summary>
    internal static readonly Tag Sport = new("sport_buca")
    {
        "curling", "bocce", "biliardino", "tiro alla fune", "nuoto sincronizzato", "pallamano", "cricket",
    };

    /// <summary>Dove abita lo sconosciuto con nome ("Gino {Vicinato}").</summary>
    internal static readonly Tag Vicinato = new("vicinato_buca")
    {
        "del piano di sopra", "del terzo piano", "della palazzina di fronte", "del bar sotto casa",
        "della bocciofila", new($"del gruppo {Social.Chat} del condominio"),
    };

    internal static readonly Tag Colpevole = new("colpevole_buca")
    {
        // parenti e mestieri: dalle liste condivise
        new($"mio {Parente.Giovane.M}", 2),
        new($"mia {Parente.Giovane.F}", 2),
        new($"mio {Parente.Anziano.M}", 2),
        new($"mia {Parente.Anziano.F}", 2),
        new($"il mio {Professioni.Neutre}", 2),
        new($"la mia {Professioni.Neutre}", 2),
        new($"un {Professioni.Neutre} di {City.Any}", 2),
        // composti locali
        new($"il mio {ConoscenteM}", 3),
        new($"la mia {ConoscenteF}", 3),
        new($"{Animale} {Tratto}", 3),
        new($"il fantasma di {Defunto}", 2),
        new($"la nazionale italiana di {Sport}", 1),
        new($"la squadra di {Sport} di {City.Any}", 1),
        new($"{Nome.Any} {Vicinato}", 3),
        new($"{Vip.Any}", 3),
        new($"il corriere di {Marketplace.Any}", 2),
        // voci intere, senza un pezzo da far variare
        "il Papa", "la banda musicale del paese", "un clown triste", "l'amministratore di condominio",
        "un testimone di Geova", "il prete della mia parrocchia", "mia madre",
        "il mio terapeuta", "il mio istinto di sopravvivenza", "la mia dignità", "il mio divano",
    };

    // ══ 3. LA DISGRAZIA = verbo + oggetto (+ dove / + dove l'ha messo) ════════════════════════

    /// <summary>Cosa si rovescia.</summary>
    internal static readonly Tag Liquido = new("liquido_buca")
    {
        "della limonata", "il ragù della domenica", "un litro di candeggina", "del Campari",
        "dell'acqua santa", "il brodo di gallina", "la sua pipì (dice per sbaglio)",
        "un'intera moka di caffè", "l'olio della friggitrice", "il sugo delle cozze",
    };

    /// <summary>Verbi del rovesciare.</summary>
    internal static readonly Tag Versare = new("versare_buca")
    {
        "ha versato", "ha rovesciato", "ha svuotato", "ha spruzzato",
    };

    /// <summary>Il posto, con la preposizione dentro.</summary>
    internal static readonly Tag Dove = new("dove_buca")
    {
        "nel serbatoio della mia macchina", "nel mio letto", "nella lavatrice", "sulla tastiera del mio PC",
        "nelle mie scarpe buone", "nell'acquario", "nella cassetta delle lettere", "nel mio zaino",
        "nella presa della corrente", "nel motore del motorino", "dentro il forno", "sul mio passaporto",
    };

    /// <summary>Un mio oggetto (con l'articolo, senza possessivo: "mi ha rubato la bicicletta").</summary>
    internal static readonly Tag Oggetto = new("oggetto_buca")
    {
        "la bicicletta", "le chiavi di casa", "il cane", new($"la dentiera della {Parente.Anziano.F}"), "lo spazzolino",
        "tutte le mutande", "la porta d'ingresso", "il caricabatterie", "la carta d'identità",
        "le ruote della macchina", "il pesce rosso", "il telecomando", "le scarpe", "il materasso",
    };

    /// <summary>Verbi del sottrarre: "mi" già dentro, l'oggetto segue.</summary>
    internal static readonly Tag Sottrarre = new("sottrarre_buca")
    {
        "mi ha rubato", "mi ha nascosto", "mi ha sequestrato", "mi ha mangiato", "ha dato in pegno",
        "ha regalato a un passante",
    };

    /// <summary>Un mio segreto.</summary>
    internal static readonly Tag Segreto = new("segreto_buca")
    {
        "la mia scatola di denti umani", "il mio diario delle medie", "la mia collezione di unghie dei piedi",
        new($"le mie fan fiction su {Vip.Any}"), "il mio profilo falso per spiare la mia ex",
        "la bambola voodoo con la sua faccia", new($"le mie poesie d'amore per il mio {Fornitore.M}"), new($"le mie poesie d'amore per la mia {Fornitore.F}"),
        "il mio account di Candy Crush al livello 4000", new($"il mio profilo su {AppIncontri.Altre}"),
    };

    /// <summary>Verbi dello scoprire.</summary>
    internal static readonly Tag Scoprire = new("scoprire_buca")
    {
        "ha trovato", "ha letto ad alta voce", "ha fatto vedere a mia madre", "ha fotocopiato",
    };

    /// <summary>Qualcosa di mio che non doveva finire online.</summary>
    internal static readonly Tag Contenuto = new("contenuto_buca")
    {
        "le mie foto nudo", "le mie note vocali da ubriaco", "la mia cronologia di ricerca",
        "il mio diario segreto", "un video di me che piango sotto la doccia",
        "il mio provino per Amici del 2009", "le mie foto di quando avevo la frangia",
        "la foto della mia carta d'identità",
    };

    /// <summary>Dove è finito: "su {Social}" o la chat più temuta.</summary>
    internal static readonly Tag Bacheca = new("bacheca_buca")
    {
        new($"su {Social.Any}", 4), new($"nel gruppo {Social.Chat} di famiglia"), "nella chat del condominio",
        "sul maxischermo della piazza", "nella newsletter della parrocchia",
    };

    /// <summary>Verbi del pubblicare.</summary>
    internal static readonly Tag Pubblicare = new("pubblicare_buca")
    {
        "ha pubblicato", "ha condiviso", "ha mandato", "ha stampato e appeso",
    };

    /// <summary>Cosa si attacca.</summary>
    internal static readonly Tag Contagio = new("contagio_buca")
    {
        "la sifilide", "la scabbia", "i pidocchi", "la varicella", "un herpes del 1998",
        new($"un tormentone di {Vip.Any}, ce l'ho in testa da ore"),
        "la sua passione per le criptovalute",
    };

    /// <summary>Un argomento su cui si viene catechizzati.</summary>
    internal static readonly Tag Argomento = new("argomento_buca")
    {
        "le criptovalute", "il fantacalcio", "la dieta chetogenica", "il crossfit", "la Terra piatta",
        "la sua startup", "il suo podcast", "i termini e le condizioni di WhatsApp", "l'oroscopo",
    };

    /// <summary>Il tormento che "non smette": verbo + argomento, o una voce intera.</summary>
    internal static readonly Tag Tormento = new("tormento_buca")
    {
        new($"spiegarmi {Argomento}", 4),
        new($"parlarmi del suo nuovo hobby, cioè {Argomento}", 1),
        "raccontarmi barzellette toc toc", "cantare l'inno di Mameli", "suonare il flauto dolce",
        "chiedermi se ho una fidanzata", "mandarmi vocali da dieci minuti",
        new($"farmi vedere le foto delle vacanze del {1995..2008}"),
        new($"imitare {Vip.Any}"),
    };

    internal static readonly Tag Disgrazia = new("disgrazia_buca")
    {
        new($"{Versare} {Liquido} {Dove}", 6),
        new($"ha appena fatto la cacca {Dove}", 3),
        new($"{Sottrarre} {Oggetto}", 5),
        new($"ha venduto {Oggetto} su {Marketplace.Any}", 3),
        new($"mi ha nascosto {Oggetto} e vuole un riscatto", 2),
        new($"{Scoprire} {Segreto}", 5),
        new($"{Pubblicare} {Contenuto} {Bacheca}", 5),
        new($"mi ha attaccato {Contagio}", 4),
        new($"non smette di {Tormento}", 4),
        new($"mi ha chiuso in bagno e non smette di {Tormento}", 2),
        new($"sta avendo un esaurimento nervoso perché ha trovato {Segreto}", 2),
        new($"mi ha tirato {Oggetto} in testa", 2),
        ("ha avuto una crisi mistica e ha buttato la televisione dalla finestra", 1),
        ("mi ha accoltellato (poco, ma mi ha accoltellato)", 1),
        ("ha tirato le cuoia davanti a me", 1),
        ("ha suonato alla mia porta con una valigia e dice che resta un mese", 1),
        ("mi ha fatto notare che l'ultima volta, dopo averti visto, ho pianto in macchina", 2),
        ("mi ha chiesto perché continuo a vederti, e non ho saputo rispondere", 2),
        ("mi ha mostrato le tue storie di ieri e mi è passata la voglia", 2),
    };

    /// <summary>Cosa batte la serata (dopo "ho trovato di meglio:").</summary>
    internal static readonly Tag Meglio = new("meglio_buca")
    {
        "guardare il soffitto", "riordinare i calzini per colore", "fissare la lavatrice che centrifuga",
        "il terzo rewatch di The Office", "un bagno caldo coi miei pensieri",
        "litigare con un bot del servizio clienti",
    };

    /// <summary>La verità nuda, per chi a un certo punto smette di inventare scuse.</summary>
    internal static readonly Tag Verita = new("verita_buca")
    {
        "ho visto le tue storie di ieri e mi è passata la voglia",
        "preferisco il divano, e il divano non mi chiede come va il lavoro",
        "l'ultima volta hai parlato quaranta minuti del tuo mutuo e non mi è ancora passata",
        "ho fatto due conti e la tua compagnia non vale il parcheggio",
        "ho detto sì solo perché non sapevo come dire no",
        "mi ero segnato l'impegno, poi ho riletto con chi era",
        new($"ho trovato di meglio: {Meglio}"),
        "ho finito le energie, e tu sei una persona che le finisce",
        "ho il sospetto che anche tu sperassi in una mia buca",
        new($"{VeritaMirata.Fissato}"),
    };


    /// <summary>La verità annunciata: "Per {Evento} {ScusaPronta}: {Verita}", sempre peggio della scusa.</summary>
    internal static readonly Tag ScusaPronta = new("scusa_pronta_buca")
    {
        "avrei anche una scusa pronta, ma ti dico la verità",
        "potrei inventarmi qualcosa, ma con te non ci riesco",
        "non ti racconto balle, la verità è questa",
        "la scusa ce l'avevo, ma te la risparmio",
        "ti meriti la verità, quindi eccola",
    };

    // ══ 4. LA MISSIONE = devo + accompagnare chi + dove + a fare cosa + con quale oggetto + da dove ══
    // La scusa che regge è una sola, specifica fino all'inutile: un parente, una città vera, un
    // macchinario assurdo e la sua provenienza. Il dettaglio inutile è quello che la rende credibile.

    /// <summary>Chi si accompagna (complemento oggetto: "accompagnare mio zio").</summary>
    internal static readonly Tag Chi = new("chi_buca")
    {
        new($"mio {Parente.Anziano.M}", 3),
        new($"mia {Parente.Anziano.F}", 3),
        new($"mio {Parente.Pari.M}", 2),
        new($"mia {Parente.Pari.F}", 2),
        new($"il mio {ConoscenteM}"),
        new($"la mia {ConoscenteF}"),
        new($"{Nome.Any} {Vicinato}"),
    };

    /// <summary>Di chi è la bestia ("il pitone di mio zio"): la preposizione articolata dove serve.</summary>
    internal static readonly Tag DiChi = new("di_chi_buca")
    {
        new($"di mio {Parente.Anziano.M}", 3),
        new($"di mia {Parente.Anziano.F}", 3),
        new($"di mio {Parente.Pari.M}", 2),
        new($"di mia {Parente.Pari.F}", 2),
        new($"del mio {ConoscenteM}"),
        new($"della mia {ConoscenteF}"),
        new($"di {Nome.Any} {Vicinato}"),
    };

    /// <summary>Cosa si va a fare con l'oggetto (verbo all'infinito, l'oggetto segue).</summary>
    internal static readonly Tag Azione = new("azione_buca")
    {
        "ritirare", "consegnare", "far benedire", "far valutare", "riportare indietro", "collaudare",
        "montare", "vendere", "far revisionare", "sdoganare",
    };

    /// <summary>L'oggetto assurdo, con l'articolo indeterminativo. Più è specifico, meglio è.</summary>
    internal static readonly Tag Macchinario = new("macchinario_buca")
    {
        "una macchina per il ghiaccio industriale", "un'affettatrice professionale", "un organo a canne",
        "una fresa da neve", "un trattore d'epoca", "una statua di Padre Pio a grandezza naturale",
        "un forno a legna da dodici pizze", "un juke-box senza dischi", "un'incubatrice per uova di struzzo",
        "un acquario da ottocento litri", "un flipper degli anni Ottanta", "una campana da chiesa",
        "un pianoforte a coda con un tasto solo", "una cassaforte usata (chiusa, senza combinazione)",
        "una roulotte del 1974", "una bara in noce (per il futuro, dice)", "un tornio da falegname",
        "un toro meccanico", "una teca per tarantole", "un distributore di bibite rotto",
        "una mongolfiera sgonfia", "un cartonato di Mike Bongiorno",
    };

    /// <summary>Da dove arriva l'oggetto: "che ha + participio", invariabile, regge con ogni Chi.</summary>
    internal static readonly Tag Provenienza = new("provenienza_buca")
    {
        "che ha comprato da un convento", "che ha comprato all'asta del tribunale",
        new($"che ha comprato su {Marketplace.Any}", 2), "che ha vinto alla pesca di beneficenza",
        "che ha preso in permuta col motorino", "che ha ereditato da un prete",
        "che ha trovato in un fienile", "che ha comprato da un circo in fallimento",
        new($"che ha comprato da un tizio di {City.Any}"), "che ha barattato con due galline",
        "che ha comprato da una setta in liquidazione", "che ha vinto a un torneo di briscola",
        "che ha ordinato per sbaglio", "che ha comprato da un ex assessore",
    };

    /// <summary>Una bestia altrui da tenere ("tenere {Bestia} {DiChi}").</summary>
    internal static readonly Tag Bestia = new("bestia_buca")
    {
        "il pitone", "il pappagallo", "le galline", "il furetto", "la tartaruga di quarant'anni",
        "il cane (quello che morde)", "il gatto diabetico", "le api",
    };

    /// <summary>La missione col macchinario: quella a cui può seguire l'<see cref="Intoppo"/>.</summary>
    internal static readonly Tag MissioneOggetto = new("missione_oggetto_buca")
    {
        new($"accompagnare {Chi} a {City.Any} a {Azione} {Macchinario} {Provenienza}", 6),
        new($"aiutare {Chi} a {Azione} {Macchinario} {Provenienza}", 3),
        new($"andare a {City.Any} con {Chi} a {Azione} {Macchinario}", 2),
        new($"tenere {Bestia} {DiChi}, che è a {City.Any} a {Azione} {Macchinario}", 2),
    };

    /// <summary>Ogni missione: quelle col macchinario e quelle che stanno da sole.</summary>
    internal static readonly Tag Missione = new("missione_buca")
    {
        new($"{MissioneOggetto}", 4),
        new($"fare da testimone a {Chi}, che si risposa a {City.Any}", 1),
        new($"fare il trasloco {DiChi}, che va a vivere in un camper a {City.Any}", 1),
    };

    // ══ 5. L'INTOPPO = pare che + guaio, e devo + ruolo assurdo ═══════════════════════════════

    /// <summary>Il guaio, al congiuntivo (dopo "pare che"). Non si accorda con l'oggetto.</summary>
    internal static readonly Tag Guaio = new("guaio_buca")
    {
        "abbiano sbagliato il voltaggio", "non passi dalla porta", "dentro ci sia ancora una suora",
        "il venditore voglia essere pagato in formaggio", "serva il permesso della Sovrintendenza",
        "ci abbiano fatto il nido le vespe", "il venditore non risponda al telefono da martedì",
        "la bolla di consegna sia intestata a Garibaldi", "funzioni solo se qualcuno ci canta vicino",
        "pesi il doppio di quanto c'era scritto", "le istruzioni siano solo in latino",
        "manchi un pezzo che fanno solo in Moldavia",
    };

    /// <summary>Il ruolo che tocca proprio a me (dopo "devo").</summary>
    internal static readonly Tag Ruolo = new("ruolo_buca")
    {
        "fare da testimone al collaudo", "firmare io come garante", "fare il palo",
        "tenere fermo il cane del venditore", "guidare il furgone, perché nessun altro ha la patente C",
        "reggere la scala", "fare da interprete col venditore, che parla solo dialetto", "cantare",
        "restare lì finché arriva il perito", "spingere", "fare da garante morale",
    };

    /// <summary>Il seguito della missione: il guaio e il mio ruolo, o un taglio che chiude la questione.</summary>
    internal static readonly Tag Intoppo = new("intoppo_buca")
    {
        new($"Pare che {Guaio} e devo {Ruolo}", 5),
        new($"Sembra che {Guaio}, quindi tocca a me {Ruolo}", 3),
        new($"E ovviamente devo {Ruolo}", 2),
        "Lunga storia", "Non chiedere", "Ti spiego poi, è complicato",
    };

    /// <summary>Come si dice che non si viene: il giorno, l'evento del destinatario, o niente di preciso.
    /// Regge a inizio messaggio, dopo "quindi" e dopo una premessa.</summary>
    internal static readonly Tag NonRiesco = new("non_riesco_buca")
    {
        new($"{Giorni.Any} non riesco", 2),
        new($"{Giorni.Any} non ci sono"),
        new($"mi sa che {Giorni.Any} salto"),
        new($"{Giorni.Any} sono fuori gioco"),
        new($"per {Evento.Fissato} non riesco", 2),
        new($"per {Evento.Fissato} non ci sono"),
        new($"a {Evento.Fissato} non ci sarò"),
        new($"a {Evento.Fissato} dovrete fare senza di me, purtroppo"),
        new($"a {Evento.Fissato} non riesco a venire"),
        new($"per {Evento.Fissato} ti do buca"),
        new($"mi tocca saltare {Evento.Fissato}"),
        new($"do forfait per {Evento.Fissato}"),
        "stavolta non ce la faccio", "temo di non farcela", "non posso proprio venire", "ti do buca",
        "stavolta passo", "mi chiamo fuori", "non ci riesco proprio", "salto, mi dispiace",
    };

    // ══ 6. LA PREMESSA = cosa si mette avanti, e il connettivo verso la cosa ══════════════════

    /// <summary>La premessa: minuscola (la maiuscola la mette l'armonizzazione quando apre una frase),
    /// senza punteggiatura finale.</summary>
    internal static readonly Tag Premessa = new("premessa_buca")
    {
        "ti sembrerà assurdo", "so che mi odierai", "lo so che sembra una scusa", "giuro che stavo per uscire",
        "mi sento malissimo", "non ci crederai mai", "mi dispiace un sacco", "avevo già le scarpe ai piedi",
        "avevo pure fatto la doccia", "ci tenevo tantissimo", "stavo per scriverti che arrivavo",
        "non vorrei passare per chi dà sempre buca", "non te la prendere", "con tutto l'affetto possibile",
        "te lo dico perché ti voglio bene", "avevo detto sì solo per educazione",
    };

    /// <summary>Il connettivo dopo la premessa.</summary>
    internal static readonly Tag Ma = new("ma_buca") { "ma", "però", "solo che", "ma ascolta:", "ma senti qua:" };

    /// <summary>L'attacco del racconto, a cui segue colpevole + disgrazia.</summary>
    internal static readonly Tag Racconto = new("racconto_buca")
    {
        new($"{Premessa}, {Ma}", 6),
        "senti questa:", "non per colpa mia:", "è successa una cosa:",
        new($"ti avviso con un po' di anticipo ({5..15} minuti):"),
        "mi facevo gli affari miei e all'improvviso", "ero già in macchina quando mi hanno detto che",
    };

    // ══ 7. LA CONSEGUENZA = e adesso devo + dovere, o qualcuno mi ha vietato di + divieto ═════

    /// <summary>Dove si deve andare (con la preposizione dentro).</summary>
    internal static readonly Tag Ufficio = new("ufficio_buca")
    {
        "dai carabinieri", "in questura", "al pronto soccorso", "all'ASL",
        "in parrocchia", new($"dal mio {Fornitore.M}", 2), new($"dalla mia {Fornitore.F}", 2),
    };

    /// <summary>Il dovere, dopo "e adesso devo".</summary>
    internal static readonly Tag Dovere = new("dovere_buca")
    {
        new($"aspettare {Artigiano.Any}, che arriva tra le {7..10} e le {18..21}", 3),
        new($"aspettare il corriere di {Marketplace.Any}, che arriva tra le {7..10} e le {18..21}"),
        new($"correre {Ufficio}", 3),
        new($"andare {Ufficio} a fare denuncia", 2),
        new($"ricomprare tutto su {Marketplace.Any}", 2),
        new($"correre a {City.Any} a sistemare le cose", 2),
        "fare un test che preferirei non spiegarti", "fare l'antitetanica", "chiamare un esorcista",
        "restare a casa a fare compagnia al pesce rosso", "trasferirmi all'estero con un nome nuovo",
        "cambiare numero di telefono", "pulire tutto prima che torni mia madre",
    };

    /// <summary>Chi impone il divieto.</summary>
    internal static readonly Tag Autorita = new("autorita_buca")
    {
        "il mio psicologo", new($"il mio {Fornitore.M}"), new($"la mia {Fornitore.F}"), "mia madre", "l'oroscopo", "il medico di base",
        new($"mio {Parente.Anziano.M}"), new($"{Vip.Any}, in un sogno"),
        "il mio terapeuta", "il mio amor proprio",
    };

    /// <summary>Il divieto, dopo "mi ha detto di".</summary>
    internal static readonly Tag Divieto = new("divieto_buca")
    {
        "non uscire di casa", "non guidare per 48 ore", "non vedere nessuno fino a lunedì",
        "non fare movimenti bruschi", "stare lontano dalle persone felici", "non parlarne con nessuno",
        "evitare le persone che parlano solo del loro mutuo", "non fingere interesse per più di un'ora al giorno",
        "tagliare i rapporti che mi costano più del parcheggio", "smettere di dire sì per senso di colpa",
    };

    internal static readonly Tag Conseguenza = new("conseguenza_buca")
    {
        new($"e adesso devo {Dovere}", 6),
        new($"e {Autorita} mi ha detto di {Divieto}", 3),
        "e ho bisogno di qualche giorno per elaborare",
        "e insomma, capisci anche tu",
        "e onestamente era la scusa che aspettavo",
        "e diciamolo, non è che mi sia dispiaciuto tantissimo",
    };

    // ══ 8. IL RINVIO = proposta + quando + giuramento, o una chiusura che sta da sola ═════════

    /// <summary>La proposta, a cui segue un "quando".</summary>
    internal static readonly Tag Proposta = new("proposta_buca")
    {
        "Recuperiamo", "Facciamo", "Ci vediamo", "Ti offro una birra", "Ti richiamo io", "Ci organizziamo",
    };

    /// <summary>Il quando: vago, lontano o precisissimo nel posto sbagliato.</summary>
    internal static readonly Tag Quando = new("quando_buca")
    {
        new($"{Giorni.Any}", 3),
        new($"{Giorni.Any} alle {TimeSlot.Notte}", 2),
        new($"a {Mesi.Any}", 2),
        new($"a {Mesi.Any} del {2030..2049}", 2),
        "la settimana prossima", "dopo le feste", "quando passa la cometa", "quando si sarà calmato tutto",
        "in un'altra vita", "appena finisco di sistemare", "quando avrai un argomento nuovo",
        "quando torni simpatico", "al tuo prossimo compleanno, forse",
    };

    internal static readonly Tag Giuramento = new("giuramento_buca")
    {
        "giuro", "promesso", "sul serio", "stavolta davvero", "croce sul cuore", "segnatelo",
    };

    // Il rinvio. Quelli che salutano una compagnia («divertitevi», «salutami tutti») valgono solo dove
    // c'è un gruppo: a chi ti aspettava a cena da solo, o al colloquio, non si dicono. Il rapporto a due
    // (romantico, sconosciuto) li toglie (vedi Variants).
    internal static readonly Tag RinvioADue = new("rinvio_a_due_buca")
    {
        new($"{Proposta} {Quando}, {Giuramento}", 8),
        new($"{RinvioMirato.Fissato}", 5),
        "Ci aggiorniamo, eh",
        "Scusa ancora, davvero",
        "Ti giuro che non è una scusa (è una scusa)",
        "Offro io la prossima, forse",
        "Recuperiamo, giuro, appena mi si libera un'agenda che non ho",
        "Se ti consola, mi dispiace quasi",
        "Ci aggiorniamo, nel senso che ti scrivo io quando mi va",
    };
    internal static readonly Tag RinvioDiGruppo = new("rinvio_di_gruppo_buca")
    {
        "Salutami tutti",
        "Fammi sapere com'è andata, ma senza foto che poi mi pento",
        "Comunque divertitevi, tanto senza di me si sta meglio, lo sappiamo",
    };
    internal static readonly Tag Rinvio = Tag.Unione("rinvio_buca", RinvioADue, RinvioDiGruppo);

    /// <summary>La coda del messaggio: la chiusa del tono (un'emoji, un punto o niente, come chi manda
    /// e posa il telefono), un rinvio, la firma.</summary>
    internal static readonly Tag Coda = new("coda_buca")
    {
        new($"{Chiusa.Fissato}", 3),
        new($". {Rinvio}{Chiusa.Fissato}", 3),
        new($"{Firma.Fissato}", 2),
        new($". {Rinvio}{Firma.Fissato}"),
    };

    // ══ 9. IL MESSAGGIO = saluto + i pezzi in un ordine che cambia ═════════════════════════════════
    // Le forme stanno in un array perché servono due volte: da sole (il messaggio come si manda) e
    // dentro la cornice della chat (il messaggio incollato con tutta la risposta dell'AI intorno).

    private static readonly Frase[] Forme =
    [
        new($"{Saluto.Fissato}{Avvio.Fissato}{NonRiesco}, devo {MissioneOggetto}. {Intoppo}{Coda}"),
        new($"{Saluto.Fissato}{Avvio.Fissato}{NonRiesco}{Inciso.Fissato}: devo {Missione}{Coda}"),
        new($"{Saluto.Fissato}{Premessa}, {Ma} devo {Missione}, quindi {NonRiesco}{Inciso.Fissato}{Coda}"),
        new($"{Saluto.Fissato}{Avvio.Fissato}{NonRiesco}{Inciso.Fissato}: devo {MissioneOggetto}, e come se non bastasse {Colpevole} {Disgrazia}{Coda}"),
        new($"{Saluto.Fissato}{Avvio.Fissato}{NonRiesco}{Inciso.Fissato}: {Colpevole} {Disgrazia}{Coda}"),
        new($"{Saluto.Fissato}{Racconto} {Colpevole} {Disgrazia}, {Conseguenza}. Quindi {NonRiesco}{Coda}"),
        new($"{Saluto.Fissato}{Avvio.Fissato}{NonRiesco}. {Racconto} {Colpevole} {Disgrazia} e poi {Colpevole} {Disgrazia}, {Conseguenza}{Coda}"),
        new($"{Saluto.Fissato}{Avvio.Fissato}{NonRiesco}, e {ScusaPronta}: {Verita}{Coda}"),
        new($"{Saluto.Fissato}{Premessa}: {Verita}{Coda}"),
        new($"{Saluto.Fissato}{Avvio.Fissato}{NonRiesco}{Inciso.Fissato}. {ScusaPronta}: {VeritaMirata.Fissato}{Coda}"),
    ];

    internal static readonly Tag Messaggio = TagDa("messaggio_buca", Forme);

    // ══ 10. LA FINTA CHAT = la risposta dell'AI incollata per intero, virgolette comprese ═══════
    // Attacco + consiglio + presentazione, il messaggio fra virgolette, l'offerta di rifarlo. Ogni
    // pezzo varia: la cornice non deve sembrare la stessa due volte.

    internal static readonly Tag ChatAttacco = new("chat_attacco_buca")
    {
        "Hai ragione -", "Certo!", "Ottima domanda!", "Capisco benissimo.", "Nessun problema!",
        "Assolutamente.", "Ci sta.",
    };

    /// <summary>Il consiglio da assistente: maiuscolo, senza punto finale.</summary>
    internal static readonly Tag ChatConsiglio = new("chat_consiglio_buca")
    {
        new($"Se non ti va di andare a {Evento.Fissato}, non inventerei una bugia banale"),
        "Se non te la senti di andare, non inventerei una bugia banale",
        "Dare buca è un'arte: la scusa deve essere specifica, ma impossibile da verificare",
        "Il segreto di una buona scusa è un dettaglio inutile: così sembra vera",
        "Eviterei il classico mal di testa, è la prima scusa che smascherano",
        "Una scusa vaga fa sospettare, una assurda e dettagliata no",
    };

    internal static readonly Tag ChatPresenta = new("chat_presenta_buca")
    {
        "Una scusa simpatica ma solida come questa potrebbe funzionare:", "Ecco una versione credibile:",
        "Prova con qualcosa del genere:", "Questa dovrebbe reggere:", "Puoi mandare questa, così com'è:",
        "Ti propongo questa, che non lascia spazio a domande:",
    };

    internal static readonly Tag Tono = new("tono_buca")
    {
        "delicata", "seria", "credibile", "drammatica", "professionale", "affettuosa", "vaga",
    };

    internal static readonly Tag AltroDestinatario = new("altro_destinatario_buca")
    {
        "tua madre", "il gruppo del calcetto", "il tuo capo", "chi ti aspetta sabato", new($"tua {Parente.Anziano.F}"),
        "la persona che stai frequentando", "il tuo peggior nemico",
    };

    internal static readonly Tag ChatOfferta = new("chat_offerta_buca")
    {
        new($"Se preferisci, posso rendere la risposta più {Tono}, più {Tono} o un po' più corta.", 3),
        new($"Vuoi che prepari anche una versione per {AltroDestinatario}?"),
        new($"Consiglio: aspetta {5..20} minuti prima di mandarla, così sembra scritta di getto."),
        "Se vuoi, posso aggiungere un vocale finto con dei rumori di cantiere in sottofondo.",
        "Ricordati di non pubblicare storie quel giorno.",
        "Vuoi che aggiunga un parente in più, per renderla più credibile?",
    };

    /// <summary>Un tag con le frasi date come voci (serve a riusare le <see cref="Forme"/>).</summary>
    private static Tag TagDa(string key, IEnumerable<Frase> voci)
    {
        var tag = new Tag(key);
        foreach (var voce in voci) tag.Add(voce);
        return tag;
    }

    /// <inheritdoc />
    public override string Slug => "buca";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new()
    {
        Order = 9,
        Name = "Scuse per dare buca",
        Description = "Devi disdire? Ecco la scusa giusta per dare buca senza sensi di colpa.",
    };

    /// <inheritdoc />
    public override IReadOnlyList<GeneratorVariant> Variants { get; } =
    [
        new("tono", "Tono",
        [
            Toni("superinformale", "Super informale",
                saluti: ["Bomber, ", "Fra, ", "Zio, ", "Bro, ", "Oh, ", "Vecchio mio, ", "Mister, ", "Capitano, "],
                avvii: ["", "", "senti, ", "allora, ", "niente, "],
                chiuse: [" 😭", " 💀", " 🫠", " 😩", " 🙃", " 😭😭", ""],
                firme: [". Bella", ". Ci si becca", ". Un abbraccio, fra", ". Pace"]),
            Toni("informale", "Informale",
                saluti: ["Ciao raga, ", "Ehi, ", "Ehilà, ", "Hey, ", "Ciao ciao, "],
                avvii: ["", "", "allora, ", "scusa, "],
                chiuse: [" 😭", " 🥲", " 😅", " 🙏", ""],
                firme: [". Un abbraccio", ". Ciao ciao", ". Baci a tutti"]),
            Toni("neutro", "Neutro",
                saluti: ["Ciao, ", "Ehi, ", "", ""],
                avvii: [""],
                chiuse: [" 🥲", " 🙏", ".", ""],
                firme: [". Ciao", ". A presto"]),
            Toni("cortese", "Cortese",
                saluti: ["Buongiorno, ", "Buonasera, ", "Salve, ", "Ciao, spero tutto bene. "],
                avvii: ["", "mi dispiace tanto, ma ", "scusami, ma "],
                chiuse: [".", ".", " 🙏"],
                firme: [". Buona giornata", ". Grazie per la comprensione", ". Un caro saluto"]),
            Toni("formale", "Formale",
                saluti: ["Buongiorno,\n\n", "Alla cortese attenzione di chi legge,\n\n", "Spett.le destinatario,\n\n", "Con riferimento al nostro impegno,\n\n"],
                avvii: ["con la presente ti comunico che ", "mi preme informarti che ", "sono a comunicarti che ", ""],
                chiuse: ["."],
                firme: [".\n\nCordiali saluti", ".\n\nDistinti saluti", ".\n\nResto a disposizione per ogni chiarimento", ".\n\nIn fede"]),
        ], Cursore: true, Predefinita: "neutro"),
        new("rapporto", "Rapporto",
        [
            Rapporti("nemico", "Nemico",
                eventi: ["la tua festa", "la riunione di condominio", "il confronto di stasera", "la tua cena di gala", "la tua inaugurazione"],
                firme: [". Senza alcuna stima", ". Non ti saluto", ". Con il minimo affetto indispensabile"],
                rinvii: ["Ci vediamo in tribunale", "Ci rifaremo, non temere", "Alla prossima, purtroppo per te", "Non recupereremo, tranquillo"],
                incisi: [", e non mi dispiace affatto", ", e un po' ci godo", "", ""],
                verita: ["l'idea di vederti mi ha fatto venire l'orticaria", new($"ho preso appuntamento dal mio {Fornitore.Studio.M} apposta per avere una scusa"), "preferisco pulire il frigo con lo spazzolino"]),
            Rapporti("sconosciuto", "Sconosciuto",
                eventi: ["l'appuntamento per vedere l'appartamento", "il ritiro dell'armadio", "il colloquio", "la prova gratuita", "l'evento"],
                firme: [". Chiunque tu sia, buona giornata", ". Cordialmente, uno che non conosci", ". Buona fortuna con tutto"],
                rinvii: ["Magari un'altra volta, chissà", "Se ci ricontattiamo, mi organizzo meglio", "Tienimi in lista, ma in fondo"],
                incisi: ["", "", ", e lo so che non mi conosci, ma fidati"],
                verita: ["non ricordo più perché avevo detto di sì, e nemmeno chi sei", "ho letto meglio l'annuncio e ho capito solo ora di cosa si trattava"], aDue: true),
            Rapporti("conoscente", "Conoscente",
                eventi: ["la riunione delle 9", "la call di allineamento", "la presentazione del trimestre", "il team building", "l'onboarding del nuovo stagista", "il corso di yoga"],
                firme: [". Resto reperibile (no)", ". Sent from my iPhone", ". Ci aggiorniamo su Slack", ". Buona giornata a tutti"],
                rinvii: ["Recupero le ore sabato", "Ti mando comunque un riepilogo via mail", "Mi segno tutto e lo porto al prossimo allineamento", "Facciamo un punto lunedì"],
                incisi: ["", "", ", e ti assicuro che mi pesa"],
                verita: ["ho letto l'ordine del giorno e al secondo punto dormivo già", "ho scoperto che si poteva fare tutto con una mail"]),
            Rapporti("parente", "Parente",
                eventi: ["il pranzo della domenica", "la grigliata di Pasquetta", "la cena di Natale",
                         new($"{RicorrenzaInfanzia} di mio {Parente.Bambino.M}"), new($"{RicorrenzaInfanzia} di mia {Parente.Bambino.F}"),
                         new($"{RicorrenzaGiovane} di mio {Parente.Grande.M}"), new($"{RicorrenzaGiovane} di mia {Parente.Grande.F}"),
                         new($"{RicorrenzaAnziano} di mio {Parente.Anziano.M}"), new($"{RicorrenzaAnziano} di mia {Parente.Anziano.F}"),
                         new($"il matrimonio di mio {Parente.Pari.M}"), new($"il matrimonio di mia {Parente.Pari.F}")],
                firme: [". Un bacio a tutti", ". Salutami il cane", ". Con affetto, da chi ha sposato la vostra creatura", ". La pecora nera della famiglia"],
                rinvii: ["Il vino lo porto la prossima volta", "La prossima volta porto io il dolce", "Le lasagne mangiatele anche per me", "A Natale ci sono, promesso"],
                incisi: ["", new($", e mia {Parente.Anziano.F} lo saprà"), new($", e mio {Parente.Anziano.M} me lo rinfaccerà a vita"),
                         ", e so già cosa diranno a tavola"],
                verita: ["non reggo un'altra domanda su quando mi sistemo", "ho ancora sullo stomaco le lasagne dell'ultima volta",
                         new($"l'ultima volta mio {Parente.Pari.M} ha parlato per due ore di criptovalute"),
                         new($"mia {Parente.Anziano.F} mi ha già chiesto tre volte quanto guadagno")]),
            Rapporti("amico", "Amico",
                eventi: ["la pizza di stasera", "l'aperitivo", "la serata giochi", "il tuo compleanno", "il trasloco", "la partita di stasera", "la finale del torneo", "l'allenamento"],
                firme: [". Bevi anche per me", ". Ti voglio bene, eh", ". Non dire niente agli altri", ". Vincete per me", ". Il portiere lo trovate su WhatsApp"],
                rinvii: ["Offro io il prossimo giro, giuro", "Il prossimo aperitivo lo pago io", "Ti devo una birra, anzi due", "Il pallone lo porto la prossima volta", "La quota del campo la pago lo stesso", "Mi metto in porta la prossima, giuro"],
                incisi: ["", "", ", lo so, lo so", ", e sì, di nuovo"],
                verita: ["ho visto chi viene e preferisco restare a casa", "ho promesso al divano che stasera era tutto per lui"]),
            Rapporti("romantico", "Romantico",
                eventi: ["il nostro primo appuntamento", "l'aperitivo di stasera", "la cena di sabato", "il cinema", "la cena a lume di candela",
                         "il weekend al lago", "la passeggiata al tramonto", "la cena da me", "la serata film sul divano", "il concerto di sabato"],
                firme: [". Un bacio", ". 😘", ". A presto (forse)", ". Ti penso", ". Baci", ". Un bacio sulla fronte",
                        ". Ti mando un abbraccio lunghissimo", ". 💌", ". Con tutto il cuore (quasi)"],
                rinvii: ["La prossima cena la offro io", "Mi faccio perdonare, promesso", "Recuperiamo con una cena come si deve", "Ti penso lo stesso, eh",
                         "Ti preparo io la cena, appena mi riprendo", "Ti devo un appuntamento, anzi due", "La prossima volta scegli tu il film, giuro",
                         "Appena posso ti porto a vedere il tramonto, promesso"],
                incisi: [", e ci tenevo tantissimo", ", e mi si spezza il cuore", ", proprio adesso che avevo trovato il coraggio",
                         ", e avevo già scelto cosa mettermi", ", e ci soffro tantissimo", ""],
                verita: ["mi piaci troppo e mi è salita l'ansia, quindi sparisco per un po'", "ho riletto i nostri messaggi e mi vergogno di tutte le mie emoji",
                         "ho provato tre vestiti e nessuno era all'altezza", "ho passato il pomeriggio a pensare cosa dirti e adesso ho finito le parole",
                         "ho paura che dal vivo ti accorga che le mie battute fanno ridere solo per iscritto",
                         new($"mia {Parente.Anziano.F} ti ha già cercato su {Social.Profili} e devo gestire la cosa")], aDue: true),
        ], Cursore: true, Predefinita: "amico"),
    ];

    /// <summary>I saluti che cambiano quando tono e rapporto si incontrano: sostituiscono quelli del tono.</summary>
    public override IReadOnlyList<GeneratorSeedCombo> Combinazioni { get; } =
    [
        Saluti("superinformale", "romantico", "Amo, ", "Teso, ", "Amore, ", "Cucciolo, "),
        Saluti("informale", "romantico", "Ciao bellezza, ", "Ehi tu, ", "Ciao cuore, "),
        Saluti("neutro", "romantico", "Ciao tu, ", "Ehi, ", ""),
        Saluti("cortese", "romantico", "Buonasera, splendore, ", "Buongiorno, cuore mio, "),
        Saluti("formale", "romantico", "Alla cortese attenzione del mio cuore,\n\n", "Gentile anima gemella,\n\n"),
        Saluti("superinformale", "nemico", "Campione, ", "Genio, ", "Oh fenomeno, "),
        Saluti("informale", "nemico", "Ciao, sì, proprio tu: ", "Ehi, rivale, "),
        Saluti("formale", "nemico", "Alla cortese attenzione della mia nemesi,\n\n", "Spett.le avversario,\n\n"),
        Saluti("superinformale", "parente", "Famiglia, ", "Oh, parentame, ", new($"Oh, {Parente.Pari.M}, "), new($"Oh, {Parente.Pari.F}, ")),
        Saluti("informale", "parente", "Ciao a tutti, ", "Ciao famiglia, "),
        Saluti("cortese", "parente", new($"Cara {Parente.Anziano.F}, "), new($"Caro {Parente.Anziano.M}, "), "Carissimi, "),
        Saluti("formale", "parente", "Alla cortese attenzione dell'intero parentado,\n\n"),
        Saluti("superinformale", "sconosciuto", "Oh, chiunque tu sia, ", "Ciao sconosciuto del web, "),
        Saluti("informale", "sconosciuto", "Ciao, anche se non ci conosciamo: ", "Ehi, ciao, "),
        Saluti("formale", "sconosciuto", "A chi di competenza,\n\n", "Spett.le organizzazione,\n\n"),
        Saluti("informale", "conoscente", "Ciao capo, ", "Ehi capo, ", "Ciao, "),
        Saluti("cortese", "conoscente", "Buongiorno capo, ", "Buongiorno a tutti, ", "Buonasera, "),
    ];

    /// <summary>L'evento da saltare, scritto a mano: vince su quello pescato dal rapporto. Entra in
    /// "per {Evento} non riesco", "a {Evento} non ci sarò", "mi tocca saltare {Evento}": vuole una cosa
    /// con l'articolo ("la cena di Marta"), che la normalizzazione contrae con la preposizione ("alla
    /// cena di Marta", "agli auguri"); il verbo non si accorda mai con l'evento, così regge anche il plurale.</summary>
    public override IReadOnlyList<GeneratorTextField> TextFields { get; } =
    [
        new("evento", "Che cosa salti?", Evento.Key, Placeholder: "es. la cena di sabato", MaxLength: 40,
            Esempi: ["la pizza di sabato", "la cena di Marta", "la riunione delle 9", "il matrimonio di Luca"]),
    ];

    /// <summary>Un gradino del tono: saluto, avvio, chiusa e firma del registro.</summary>
    private static GeneratorVariantOption Toni(string key, string label,
        Frase[] saluti, Frase[] avvii, Frase[] chiuse, Frase[] firme)
        => new(key, label, new Dictionary<string, IReadOnlyList<Frase>>
        {
            [Saluto.Key] = saluti,
            [Avvio.Key] = avvii,
            [Chiusa.Key] = chiuse,
            [Firma.Key] = firme,
        });

    /// <summary>Un gradino del rapporto: l'evento, la firma (che si somma a quelle del tono), il rinvio,
    /// l'inciso dopo il «non riesco» e la verità nuda.</summary>
    /// <summary>Un rapporto: evento, firma, rinvio, inciso e verità su misura. <paramref name="aDue"/>: un
    /// appuntamento fra due persone, senza una compagnia da salutare (vedi <see cref="RinvioADue"/>).</summary>
    private static GeneratorVariantOption Rapporti(string key, string label,
        Frase[] eventi, Frase[] firme, Frase[] rinvii, Frase[] incisi, Frase[] verita, bool aDue = false)
        => new(key, label, new Dictionary<string, IReadOnlyList<Frase>>
        {
            [Evento.Key] = eventi,
            [Firma.Key] = firme,
            [RinvioMirato.Key] = rinvii,
            [Inciso.Key] = incisi,
            [VeritaMirata.Key] = verita,
        }, aDue ? new Dictionary<Tag, Tag> { [Rinvio] = RinvioADue } : null);

    private static GeneratorSeedCombo Saluti(string tono, string rapporto, params Frase[] saluti)
        => new(new Dictionary<string, string> { ["tono"] = tono, ["rapporto"] = rapporto },
               new Dictionary<string, IReadOnlyList<Frase>> { [Saluto.Key] = saluti });

    // Una scusa per volta: è un messaggio da mandare, non un muro di testo. Saluto e firma stanno
    // dentro le forme, così nella finta chat finiscono fra le virgolette e non sopra la risposta.
    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new()
    {
        MinPhrases = 1,
        MaxPhrases = 1,
        Separators = [". "],
    };

    // Le frasi del Core si pescano con la stessa probabilità: la finta chat è una su dieci.
    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        .. Forme,
        new($"{ChatAttacco} {ChatConsiglio}. {ChatPresenta}\n\n\"{Messaggio}\"\n\n{ChatOfferta}"),
    ];
}
