using Nome = Backend.Generators.SharedContent.Nome;
using City = Backend.Generators.SharedContent.City;
using Social = Backend.Generators.SharedContent.Social;
using Parente = Backend.Generators.SharedContent.Parente;
using Marketplace = Backend.Generators.SharedContent.Marketplace;
using Professioni = Backend.Generators.SharedContent.Professioni;
using Giorni = Backend.Generators.SharedContent.Giorni;
using TimeSlot = Backend.Generators.SharedContent.TimeSlot;

namespace Backend.Generators.Catalog;

/// <summary>
/// Scuse per dare buca: il «generatore di scuse per disdire» dei libri da regalo (una tabella a tre
/// colonne: introduzione + colpevole + disgrazia), con le colonne spezzate in pezzi più piccoli così le
/// combinazioni si moltiplicano. La disgrazia non è una voce intera: è un'azione (versare, rubare,
/// trovare, pubblicare…) con il suo complemento in una lista a parte. In più due colonne che il libro
/// non ha: la conseguenza («e adesso devo…») e la promessa di recuperare, che non verrà mantenuta.
/// </summary>
public sealed class BucaGenerator : GeneratorBase
{
    // ── Colonna 1: l'introduzione ─────────────────────────────────────────────────────────────
    // Finisce dove comincia il colpevole (soggetto della frase): niente punto, niente "che".
    internal static readonly Tag Intro = new("intro_buca")
    {
        "Scusa, non posso venire:",
        "Perdonami se manco, ma",
        "Ti sembrerà assurdo, ma",
        "Senti questa:",
        "Non posso venire perché",
        "So che mi odierai, ma",
        "Mi facevo gli affari miei e all'improvviso",
        "Mi sento malissimo, ma",
        "Purtroppo non riesco a esserci:",
        "Lo so che sembra una scusa, ma",
        "Giuro che stavo per uscire, ma",
        "Ero già in macchina quando mi hanno detto che",
        "Non ci crederai mai, ma",
        "Devo darti buca, e non per colpa mia:",
        "Ti avviso con un po' di anticipo (dieci minuti):",
    };

    // ── Colonna 2: il colpevole ───────────────────────────────────────────────────────────────
    // Sempre soggetto, con l'articolo davanti: le azioni sotto usano solo "ha"/"sta"/"non smette",
    // che non si accordano col genere, così il colpevole maschile o femminile regge con tutte.
    // Dove c'è una lista condivisa si attinge da lì (parenti, mestieri, nomi, città): le voci fisse
    // restano solo i personaggi che non hanno una lista comune.
    internal static readonly Tag Colpevole = new("colpevole_buca")
    {
        new($"mio {Parente.Giovane.M}"),
        new($"mia {Parente.Giovane.F}"),
        new($"mio {Parente.Anziano.M}"),
        new($"mia {Parente.Anziano.F}"),
        "il fantasma di Mussolini",
        new($"il fantasma di mio {Parente.Anziano.M}, buonanima"),
        "il Papa",
        "il mio ex",
        "la mia ex",
        "la banda musicale del paese",
        "un clown triste",
        "il cane di Beethoven",
        "Bruno Vespa",
        "la nazionale italiana di curling",
        "il mio match di Tinder",
        new($"{Nome.Any} del piano di sopra"),
        "l'amministratore di condominio",
        "il gatto del vicino",
        "un piccione con chiari problemi personali",
        new($"il mio {Professioni.Neutre}"),
        new($"la mia {Professioni.Neutre}"),
        new($"un {Professioni.Neutre} di {City.Any}"),
        "il mio coinquilino",
        "un testimone di Geova",
        "il prete della mia parrocchia",
        "il corriere di Amazon",
        "mia madre",
    };

    // ── Colonna 3, spezzata: i complementi delle disgrazie ────────────────────────────────────
    // Dichiarati PRIMA di Disgrazia: gli inizializzatori statici girano nell'ordine del file.

    /// <summary>Cosa è stato rovesciato (complemento di "ha versato").</summary>
    internal static readonly Tag Liquido = new("liquido_buca")
    {
        "della limonata",
        "il ragù della domenica",
        "un litro di candeggina",
        "del Campari",
        "dell'acqua santa",
        "il brodo di gallina",
        "la sua pipì (dice per sbaglio)",
        "un'intera moka di caffè",
    };

    /// <summary>Dove (con la preposizione già dentro).</summary>
    internal static readonly Tag Dove = new("dove_buca")
    {
        "nel serbatoio della mia macchina",
        "nel mio letto",
        "nella lavatrice",
        "sulla tastiera del mio PC",
        "nelle mie scarpe buone",
        "nell'acquario",
        "nella cassetta delle lettere",
        "nel mio zaino",
        "nella presa della corrente",
    };

    /// <summary>Cosa mi è stato rubato.</summary>
    internal static readonly Tag Refurtiva = new("refurtiva_buca")
    {
        "la bicicletta",
        "le chiavi di casa",
        "il cane",
        "la dentiera della nonna",
        "lo spazzolino",
        "tutte le mutande",
        "la porta d'ingresso",
        "il caricabatterie",
        "la carta d'identità",
        "le ruote della macchina",
        "il pesce rosso",
    };

    /// <summary>Il segreto scoperto.</summary>
    internal static readonly Tag Segreto = new("segreto_buca")
    {
        "la mia scatola di denti umani",
        "il mio diario delle medie",
        "la mia collezione di unghie dei piedi",
        "le mie fan fiction su Bruno Vespa",
        "il mio profilo falso per spiare la mia ex",
        "la bambola voodoo con la sua faccia",
        "le mie poesie d'amore per il mio dentista",
        "il mio account di Candy Crush al livello 4000",
    };

    /// <summary>Cosa è finito online.</summary>
    internal static readonly Tag Contenuto = new("contenuto_buca")
    {
        "le mie foto nudo",
        "le mie note vocali da ubriaco",
        "la mia cronologia di ricerca",
        "il mio diario segreto",
        "un video di me che piango sotto la doccia",
        "il mio provino per Amici del 2009",
        "le mie foto di quando avevo la frangia",
    };

    /// <summary>Cosa mi è stato attaccato.</summary>
    internal static readonly Tag Contagio = new("contagio_buca")
    {
        "la sifilide",
        "la scabbia",
        "i pidocchi",
        "la varicella",
        "un tormentone di Gigi D'Alessio, ce l'ho in testa da ore",
        "la sua passione per le criptovalute",
        "un herpes del 1998",
    };

    /// <summary>Il tormento continuo (dopo "non smette di").</summary>
    internal static readonly Tag Tormento = new("tormento_buca")
    {
        "raccontarmi barzellette toc toc",
        "cantare l'inno di Mameli",
        "spiegarmi le criptovalute",
        "leggermi ad alta voce i termini e le condizioni di WhatsApp",
        "suonare il flauto dolce",
        "chiedermi se ho una fidanzata",
        "mandarmi vocali da dieci minuti",
        "farmi vedere le foto delle vacanze del 2004",
    };

    // ── Colonna 3: la disgrazia, montata dai pezzi qui sopra ─────────────────────────────────
    // Tutte con "ha"/"sta"/"non smette": nessun participio da accordare col colpevole.
    internal static readonly Tag Disgrazia = new("disgrazia_buca")
    {
        ("ha appena fatto la cacca nel letto", 2),
        new($"ha appena fatto la cacca {Dove}", 3),
        new($"ha versato {Liquido} {Dove}", 6),
        new($"mi ha rubato {Refurtiva}", 5),
        new($"ha trovato {Segreto}", 5),
        new($"ha pubblicato {Contenuto} su {Social.Any}", 5),
        new($"mi ha attaccato {Contagio}", 5),
        new($"non smette di {Tormento}", 5),
        ("sta avendo un esaurimento nervoso", 2),
        new($"sta avendo un esaurimento nervoso perché ha trovato {Segreto}", 3),
        ("mi ha accoltellato (poco, ma mi ha accoltellato)", 2),
        ("ha tirato le cuoia davanti a me", 2),
        new($"ha venduto {Refurtiva} su {Marketplace.Any}", 4),
        new($"mi ha chiuso in bagno e non smette di {Tormento}", 4),
        new($"mi ha nascosto {Refurtiva} e vuole un riscatto", 3),
        ("ha suonato alla mia porta con una valigia e dice che resta un mese", 2),
    };

    // ── Colonna 4 (nuova): la conseguenza ─────────────────────────────────────────────────────
    internal static readonly Tag Conseguenza = new("conseguenza_buca")
    {
        new($"e adesso devo aspettare l'idraulico, che arriva tra le {7..10} e le {18..21}"),
        "e adesso devo andare a fare denuncia",
        "e adesso devo fare un test che preferirei non spiegarti",
        "e adesso devo restare a casa a fare compagnia al pesce rosso",
        new($"e adesso devo ricomprare tutto su {Marketplace.Any}"),
        "e adesso devo trasferirmi all'estero con un nome nuovo",
        "e adesso devo cambiare numero di telefono",
        "e il mio psicologo mi ha detto di non uscire di casa",
        new($"e devo correre a {City.Any} a sistemare le cose"),
        "e devo stare dietro a tutta la faccenda",
        "e ho bisogno di qualche giorno per elaborare",
        "e insomma, capisci anche tu",
    };

    // ── Colonna 5 (nuova): il rinvio, che non verrà mantenuto ────────────────────────────────
    internal static readonly Tag Rinvio = new("rinvio_buca")
    {
        "Recuperiamo la settimana prossima, giuro",
        new($"Recuperiamo {Giorni.Any}, giuro"),
        new($"Ti richiamo io {Giorni.Any} alle {TimeSlot.Notte}"),
        "Facciamo un'altra volta? Ti scrivo io",
        new($"Ci vediamo nel {2030..2049}, segnatelo"),
        "Ti offro io la prossima, promesso",
        "Ci aggiorniamo, eh",
        "Facciamo quando passa la cometa",
        "Rimandiamo a quando si sarà calmato tutto",
        "Ti giuro che non è una scusa",
        "Salutami tutti",
        "Scusa ancora, davvero",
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
        new($"{Intro} {Colpevole} {Disgrazia}. {Rinvio}.", 3),
        new($"{Intro} {Colpevole} {Disgrazia} e poi {Colpevole} {Disgrazia}, {Conseguenza}. {Rinvio}.", 2),
    ];
}
