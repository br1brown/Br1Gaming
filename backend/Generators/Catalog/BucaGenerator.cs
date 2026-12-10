using AppIncontri = Backend.Generators.SharedContent.AppIncontri;
using City = Backend.Generators.SharedContent.City;
using Giorni = Backend.Generators.SharedContent.Giorni;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Mesi = Backend.Generators.SharedContent.Mesi;
using Nome = Backend.Generators.SharedContent.Nome;
using Parente = Backend.Generators.SharedContent.Parente;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Social = Backend.Generators.SharedContent.Social;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;
using Vip = Backend.Generators.SharedContent.Vip;

namespace Backend.Generators.Catalog;

/// <summary>
/// Scuse per dare buca: il «generatore di scuse per disdire» dei libri da regalo (una tabella a tre
/// colonne: introduzione + colpevole + disgrazia), smontato fino al pezzo più piccolo che regge da
/// solo. Ogni colonna è un tag che si compone da tag più piccoli (premessa + connettivo, chi + quale,
/// verbo + oggetto + dove), e dove esiste una lista condivisa si attinge da lì. In più due colonne che
/// il libro non ha: la conseguenza («e adesso devo…») e il rinvio, che non verrà mantenuto.
/// </summary>
/// <remarks>
/// La regola che tiene insieme le combinazioni: il colpevole è sempre il SOGGETTO e i verbi delle
/// disgrazie non si accordano col genere ("ha rubato", "sta avendo", "non smette di"), così un
/// colpevole maschile o femminile regge con ogni disgrazia e non serve sdoppiare le liste.
/// I tag sono dichiarati dal più piccolo al più grande: gli inizializzatori statici girano
/// nell'ordine del file, e un tag citato prima della sua dichiarazione sarebbe nullo.
/// </remarks>
public sealed class BucaGenerator : GeneratorBase
{
    // ══ 0. IL DESTINATARIO: la cornice che fissa la variante «A chi dai buca?» ═══════════════
    // Le voci qui sotto sono solo il ripiego per la validazione al boot: a runtime le sovrascrivono i
    // Seeds dell'opzione scelta (vedi Variant in fondo), e si usano sempre .Fissato, così saluto, evento
    // e firma restano dello stesso destinatario in tutto il messaggio. Tutti i destinatari si danno del
    // tu (anche il capo: è un capo da startup), così il resto della scusa regge con chiunque.

    internal static readonly Tag Saluto = new("saluto_buca") { "Ciao" };
    internal static readonly Tag Evento = new("evento_buca") { "stasera" };
    internal static readonly Tag Firma = new("firma_buca") { "Un abbraccio" };
    /// <summary>Il rinvio su misura del destinatario: entra nel <see cref="Rinvio"/> come una voce fra le altre.</summary>
    internal static readonly Tag RinvioMirato = new("rinvio_mirato_buca") { "Recuperiamo presto" };

    // ══ 1. L'INTRODUZIONE = premessa + connettivo, o una formula che sta da sola ═══════════════

    /// <summary>La premessa: cosa si mette avanti prima di dire la cosa. Senza punteggiatura finale.</summary>
    internal static readonly Tag Premessa = new("premessa_buca")
    {
        "Ti sembrerà assurdo", "So che mi odierai", "Lo so che sembra una scusa", "Giuro che stavo per uscire",
        "Mi sento malissimo", "Non ci crederai mai", "Mi dispiace un sacco", "Avevo già le scarpe ai piedi",
        "Avevo pure fatto la doccia", "Ci tenevo tantissimo", "Stavo per scriverti che arrivavo",
        "Non vorrei passare per chi dà sempre buca",
    };

    /// <summary>Il connettivo tra premessa e colpevole.</summary>
    internal static readonly Tag Ma = new("ma_buca") { "ma", "però", "solo che", "ma ascolta:", "ma senti qua:" };

    internal static readonly Tag Intro = new("intro_buca")
    {
        new($"{Premessa}, {Ma}", 8),
        "Senti questa:",
        "Purtroppo non riesco a esserci:",
        "Scusa, non posso venire:",
        "Devo darti buca, e non per colpa mia:",
        new($"Ti avviso con un po' di anticipo ({5..15} minuti):"),
        "Mi facevo gli affari miei e all'improvviso",
        "Ero già in macchina quando mi hanno detto che",
    };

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
        "della bocciofila", "del gruppo WhatsApp del condominio",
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
        new($"il mio match di {AppIncontri.Any}", 2),
        new($"{Vip.Any}", 3),
        new($"il corriere di {Marketplace.Any}", 2),
        // voci intere, senza un pezzo da far variare
        "il Papa", "la banda musicale del paese", "un clown triste", "l'amministratore di condominio",
        "un testimone di Geova", "il prete della mia parrocchia", "mia madre",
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
        "la bicicletta", "le chiavi di casa", "il cane", "la dentiera della nonna", "lo spazzolino",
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
        "la bambola voodoo con la sua faccia", "le mie poesie d'amore per il mio dentista",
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
        new($"su {Social.Any}", 4), "nel gruppo WhatsApp di famiglia", "nella chat del condominio",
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
        ("sta avendo un esaurimento nervoso", 1),
        ("mi ha accoltellato (poco, ma mi ha accoltellato)", 1),
        ("ha tirato le cuoia davanti a me", 1),
        ("ha suonato alla mia porta con una valigia e dice che resta un mese", 1),
    };

    // ══ 4. LA CONSEGUENZA = e adesso devo + dovere, o qualcuno mi ha vietato di + divieto ═════

    /// <summary>Chi viene a riparare (si aspetta).</summary>
    internal static readonly Tag Tecnico = new("tecnico_buca")
    {
        "l'idraulico", "il fabbro", "il tecnico della caldaia", "l'elettricista", "il disinfestatore",
        new($"il corriere di {Marketplace.Any}"),
    };

    /// <summary>Dove si deve andare (con la preposizione dentro).</summary>
    internal static readonly Tag Ufficio = new("ufficio_buca")
    {
        "dai carabinieri", "in questura", "al pronto soccorso", "all'ASL", "dal notaio", "dal veterinario",
        "in parrocchia", "dal mio avvocato",
    };

    /// <summary>Il dovere, dopo "e adesso devo".</summary>
    internal static readonly Tag Dovere = new("dovere_buca")
    {
        new($"aspettare {Tecnico}, che arriva tra le {7..10} e le {18..21}", 3),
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
        "il mio psicologo", "il mio avvocato", "mia madre", "l'oroscopo", "il medico di base",
        new($"mio {Parente.Anziano.M}"), new($"{Vip.Any}, in un sogno"),
    };

    /// <summary>Il divieto, dopo "mi ha detto di".</summary>
    internal static readonly Tag Divieto = new("divieto_buca")
    {
        "non uscire di casa", "non guidare per 48 ore", "non vedere nessuno fino a lunedì",
        "non fare movimenti bruschi", "stare lontano dalle persone felici", "non parlarne con nessuno",
    };

    internal static readonly Tag Conseguenza = new("conseguenza_buca")
    {
        new($"e adesso devo {Dovere}", 6),
        new($"e {Autorita} mi ha detto di {Divieto}", 3),
        "e ho bisogno di qualche giorno per elaborare",
        "e insomma, capisci anche tu",
    };

    // ══ 5. IL RINVIO = proposta + quando + giuramento, o una chiusura che sta da sola ═════════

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
        "in un'altra vita", "appena finisco di sistemare",
    };

    /// <summary>La rassicurazione in coda.</summary>
    internal static readonly Tag Giuramento = new("giuramento_buca")
    {
        "giuro", "promesso", "sul serio", "stavolta davvero", "croce sul cuore", "segnatelo",
    };

    internal static readonly Tag Rinvio = new("rinvio_buca")
    {
        new($"{Proposta} {Quando}, {Giuramento}", 8),
        new($"{RinvioMirato.Fissato}", 5),
        "Ci aggiorniamo, eh",
        "Salutami tutti",
        "Scusa ancora, davvero",
        "Ti giuro che non è una scusa",
    };

    /// <inheritdoc />
    public override string Slug => "buca";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new()
    {
        Order = 9,
        Name = "Scuse per dare buca",
        Description = "Devi disdire? Un colpevole, una disgrazia e una promessa di recuperare: la scusa si scrive da sola.",
    };

    /// <inheritdoc />
    public override GeneratorVariant? Variant { get; } = new("destinatario", "A chi dai buca?",
    [
        Opt("amico", "A un amico",
            saluti: ["Bro", "Fra", "Amico mio", "Vecchio mio"],
            eventi: ["la pizza di stasera", "l'aperitivo", "la serata giochi", "il tuo compleanno", "il trasloco"],
            firme: ["Bevi anche per me", "Ti voglio bene, eh", "Un abbraccio, fra", "Non dire niente agli altri"],
            rinvii: ["Offro io il prossimo giro, giuro", "Il prossimo aperitivo lo pago io", "Ti devo una birra, anzi due"]),
        Opt("capo", "Al capo",
            saluti: ["Ciao capo", "Capo", "Buongiorno capo", "Ehi capo"],
            eventi: ["la riunione delle 9", "la call di allineamento", "la presentazione del trimestre", "il team building", "l'onboarding del nuovo stagista"],
            firme: ["Resto reperibile (no)", "Cordiali saluti", "Sent from my iPhone", "Ci aggiorniamo su Slack"],
            rinvii: ["Recupero le ore sabato", "Ti mando comunque un riepilogo via mail", "Mi segno tutto e lo porto al prossimo allineamento", "Facciamo un punto lunedì"]),
        Opt("appuntamento", "All'appuntamento di Tinder",
            saluti: ["Ciao", "Ehi", "Ciao ciao", "Heyy"],
            eventi: ["il nostro primo appuntamento", "l'aperitivo di stasera", "la cena di sabato", "il cinema"],
            firme: ["Un abbraccio", "Baci", "😘", "A presto (forse)"],
            rinvii: ["Magari ci riscriviamo su un'altra app", "Comunque il tuo profilo mi piaceva tanto", "Ti lascio il like, intanto", "Ci rivediamo nella prossima stagione di Tinder"]),
        Opt("suoceri", "Ai suoceri",
            saluti: ["Cara suocera", "Caro suocero", "Carissima", "Buongiorno suocera"],
            eventi: ["il pranzo della domenica", "la grigliata di Pasquetta", "la cena di Natale", "il battesimo del nipotino"],
            firme: ["Un bacio a tutti", "Salutami il cane", "Con affetto, il genero preferito", "Con affetto, la nuora preferita"],
            rinvii: ["Il vino lo porto la prossima volta", "La prossima volta porto io il dolce", "Le lasagne mangiatele anche per me", "A Natale ci sono, promesso"]),
        Opt("calcetto", "Al calcetto",
            saluti: ["Mister", "Bomber", "Capitano", "Ciao bomber"],
            eventi: ["la partita di stasera", "il torneo aziendale", "l'allenamento", "la finale del torneo"],
            firme: ["Forza ragazzi", "Vincete per me", "Il portiere lo trovate su WhatsApp", "Sempre forza"],
            rinvii: ["Il pallone lo porto la prossima volta", "La quota del campo la pago lo stesso", "Mi metto in porta la prossima, giuro", "Settimana prossima gioco anche infortunato"]),
    ]);

    /// <summary>Un'opzione del destinatario: i quattro pool di cornice diventano i Seeds dei tag fissati.</summary>
    private static GeneratorVariantOption Opt(string key, string label,
        string[] saluti, string[] eventi, string[] firme, string[] rinvii)
        => new(key, label, new Dictionary<string, IReadOnlyList<string>>
        {
            [Saluto.Key] = saluti,
            [Evento.Key] = eventi,
            [Firma.Key] = firme,
            [RinvioMirato.Key] = rinvii,
        });

    /// <inheritdoc />
    public override Frase? Apertura => new($"{Saluto.Fissato},\n\n");

    /// <inheritdoc />
    public override Frase? Chiusura => new($"\n\n{Firma.Fissato}");

    // Una scusa per volta: è un messaggio da mandare, non un muro di testo.
    /// <inheritdoc />
    public override GenerationSettings? PhraseSettings { get; } = new()
    {
        MinPhrases = 1,
        MaxPhrases = 1,
        Separators = [". "],
    };

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"{Intro} {Colpevole} {Disgrazia}, {Conseguenza}. {Rinvio}.", 6),
        new($"Per {Evento.Fissato} devo darti buca: {Colpevole} {Disgrazia}, {Conseguenza}. {Rinvio}.", 4),
        new($"Ci tenevo tantissimo a {Evento.Fissato}, {Ma} {Colpevole} {Disgrazia}. {Rinvio}.", 2),
        new($"{Intro} {Colpevole} {Disgrazia}. {Rinvio}.", 3),
        new($"{Intro} {Colpevole} {Disgrazia} e poi {Colpevole} {Disgrazia}, {Conseguenza}. {Rinvio}.", 2),
    ];
}
