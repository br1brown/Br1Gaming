using System.Globalization;
using City = Backend.Generators.SharedContent.City;

namespace Backend.Generators.Catalog;

/// <summary>
/// Annunci di lavoro all'italiana: l'offerta che sembra un'opportunità e, fatti i conti, è 1,60 € l'ora.
/// Smontata nei pezzi che ricorrono negli annunci veri: il ruolo che si allarga («cassiere che faccia
/// tutto»), l'azienda che si presenta, i requisiti impossibili per un lavoro base, la paga (con il conto
/// all'ora fatto dal narratore), la prova gratis, i costi scaricati su chi lavora, i benefit che sono
/// diritti svuotati da una clausola, la sorveglianza e la chiusura difensiva («astenersi perditempo»).
/// </summary>
/// <remarks>
/// Chi legge l'annuncio è sempre «la risorsa» o il «tu» del recruiter: niente aggettivi da accordare al
/// candidato, così ogni pezzo regge con ogni ruolo. I tag sono dichiarati dal più piccolo al più grande:
/// gli inizializzatori statici girano nell'ordine del file.
/// </remarks>
public sealed class AnnunciGenerator : GeneratorBase
{
    // ══ 1. IL RUOLO: base, titolo gonfiato all'inglese, mansioni che si aggiungono ══════════════

    /// <summary>Il lavoro vero, invariabile o con la doppia desinenza.</summary>
    internal static readonly Tag RuoloBase = new("ruolo_base_annunci")
    {
        "barista", "cameriere/a", "cassiere/a", "aiuto cuoco", "commesso/a", "receptionist", "magazziniere/a",
        "babysitter", "segretario/a", "addetto/a alle pulizie", "pizzaiolo", "lavapiatti", "grafico/a",
        "sviluppatore full stack", "social media manager", "autista", "badante",
    };

    /// <summary>Il titolo all'inglese che lo nobilita.</summary>
    internal static readonly Tag TitoloGonfiato = new("titolo_gonfiato_annunci")
    {
        "Customer Happiness Hero", "Junior Senior Specialist", "Brand Ambassador", "Guest Experience Ninja",
        "Food & Beverage Executive", "Chief Everything Officer", "Operations Wizard", "Front Desk Evangelist",
    };

    /// <summary>Quello che «già che c'è» fa anche: nomi senza articolo, dopo "si occuperà anche di".</summary>
    internal static readonly Tag Mansione = new("mansione_annunci")
    {
        "pulizie", "magazzino", "apertura e chiusura", "contabilità", "gestione dei social", "consegne col proprio motorino",
        "passeggiate del cane del titolare", "ritiro dei figli del socio a scuola", "piccole riparazioni idrauliche",
        "volantinaggio nel weekend", "centralino personale del capo", "spesa per la suocera del titolare",
        "inventario notturno", "assistenza clienti su WhatsApp, anche a Natale",
    };

    internal static readonly Tag Ruolo = new("ruolo_annunci")
    {
        new($"{RuoloBase}", 4),
        new($"{TitoloGonfiato} (cioè {RuoloBase})", 3),
        new($"{RuoloBase} che faccia tutto", 3),
    };

    // ══ 2. L'AZIENDA che si presenta ══════════════════════════════════════════════════════════

    internal static readonly Tag Aggettivo = new("aggettivo_annunci")
    {
        "giovane e dinamica", "seria e referenziata", "in forte espansione", "storica ma smart", "leader",
        "a conduzione familiare (la famiglia sono loro, non tu)", "innovativa", "solida e affermata",
    };

    internal static readonly Tag Settore = new("settore_annunci")
    {
        "della ristorazione", "del lusso accessibile", "dell'innovazione", "dei servizi alle imprese",
        "del food delivery", "della moda", "del benessere", "del turismo esperienziale", "dei kebab gourmet",
    };

    internal static readonly Tag Motto = new("motto_annunci")
    {
        "siamo una grande famiglia", "qui nessuno guarda l'orologio", "il weekend è uno stato mentale",
        "non cerchiamo dipendenti, cerchiamo persone che vivono il progetto",
        "la flessibilità è il nostro valore (la tua)", "da noi ogni errore è un'occasione di straordinario",
        "lavoriamo per obiettivi, e l'obiettivo è tutto", "il lunedì lo amiamo, anche di domenica",
        "pretendiamo il massimo perché crediamo in te", "le persone sono il nostro asset più rinnovabile",
        "cerchiamo gente con fame, letteralmente",
    };

    internal static readonly Tag Azienda = new("azienda_annunci")
    {
        new($"Azienda {Aggettivo}, leader nel settore {Settore} da {12..40} anni, cerca la persona giusta per crescere insieme", 4),
        new($"Realtà {Aggettivo} del settore {Settore} a {City.Any}. La nostra filosofia: _‘{Motto}’_", 4),
        new($"Ambiente giovane e dinamico, nel settore {Settore}: _‘{Motto}’_", 3),
        new($"Per la nostra sede di {City.Any.Fissato} (non è proprio {City.Any.Fissato}, è fuori, ma c'è il parcheggio) cerchiamo una risorsa motivata", 2),
    };

    // ══ 3. I REQUISITI: tanti, per un lavoro base ═══════════════════════════════════════════

    internal static readonly Tag Requisito = new("requisito_annunci")
    {
        new($"età massima {22..25} anni, con almeno {8..15} anni di esperienza nel ruolo", 3),
        "inglese fluente scritto e parlato", new($"conoscenza di {3..5} lingue, di cui una morta"),
        "padronanza del pacchetto Office, tutto", "laurea magistrale (per lo stage)", "automunita/o (benzina a carico tuo)",
        new($"residenza entro {2..5} km dalla sede"), "disponibilità immediata, anche da ieri", "bella presenza",
        "capacità di lavorare sotto pressione (tanta)", "mentalità imprenditoriale, ma senza pretese",
        "massima serietà", "partita IVA aperta", "disponibilità nei weekend e nei festivi", "nessuna esigenza personale",
        "pazienza, calma e niente pretese sulla mezz'ora in più", "conoscenza base di C++, Photoshop e muletto",
        "attestato HACCP, patente C e brevetto da bagnino", "voglia di crescere (lo stipendio no)",
    };

    internal static readonly Tag Requisiti = new("requisiti_annunci")
    {
        new($"Requisiti: {Requisito}, {Requisito} e {Requisito}", 4),
        new($"Il profilo ideale ha {Requisito}, {Requisito} e, soprattutto, {Requisito}", 3),
        new($"Indispensabili: {Requisito} e {Requisito}. Titolo preferenziale: {Requisito}", 2),
    };

    // ══ 4. LA PAGA: cifra mensile tonda, orari, e il conto all'ora fatto dal narratore ═══════
    // Le voci si costruiscono qui sotto da tutte le combinazioni di stipendio, ore e giorni, così il
    // conto è sempre giusto: 450 € per 14 ore al giorno, 5 su 7, fanno 1,60 € l'ora (4,33 settimane al mese).

    private static readonly int[] Stipendi = [300, 350, 400, 450, 500, 600, 650];
    private static readonly (int Ore, string Orario)[] Turni =
    [
        (8, "dalle 9 alle 17, pausa pranzo di 15 minuti in piedi"),
        (10, "dalle 8 alle 18, con pausa a discrezione del titolare"),
        (11, "dalle 9:30 alle 20:30, pausa pranzo alle 12 per 30 minuti"),
        (12, "dalle 8 alle 20, pausa dalle 12 alle 13"),
        (13, "spezzato, dalle 7 alle 14 e dalle 17 alle 23"),
        (14, "dalle 8 alle 22, un'ora di pausa se c'è poca gente"),
        (15, "dalle 7 alle 14 e poi dalle 16 alle 24"),
    ];
    private static readonly int[] Giorni = [5, 6, 7];

    internal static readonly Tag Paga = CreaPaga();

    private static Tag CreaPaga()
    {
        var it = CultureInfo.GetCultureInfo("it-IT");
        var tag = new Tag("paga_annunci");
        foreach (var euro in Stipendi)
            foreach (var (ore, orario) in Turni)
                foreach (var giorni in Giorni)
                {
                    var oreMese = ore * giorni * 4.33;
                    var allOra = (euro / oreMese).ToString("0.00", it);
                    var giornate = giorni == 7 ? "7 giorni su 7" : $"{giorni} giorni su 7";
                    tag.Add($"Retribuzione: {euro} € al mese. Orario: {orario}, {giornate}. Fatti due conti: {allOra} € l'ora");
                }
        return tag;
    }

    /// <summary>Come si presenta la paga quando non è un numero.</summary>
    internal static readonly Tag PagaVaga = new("paga_vaga_annunci")
    {
        "Retribuzione commisurata all'esperienza (la tua: zero)", "Compenso a risultato", "Fisso più incentivi (solo incentivi)",
        "Rimborso spese, spese escluse", "Pagamento in visibilità e tanta esperienza", "Lauti compensi, da concordare dopo",
        "Il compenso lo stabiliamo in base alla bravura: se sei bravo ti paghiamo di più, se no di meno",
        "Pagamento in contanti, dopo aver verificato la serenità del titolare",
    };

    // ══ 5. LA PROVA: il primo periodo gratis o scontato ══════════════════════════════════════

    internal static readonly Tag Prova = new("prova_annunci")
    {
        "Il primo mese non è retribuito: prima vogliamo vedere come lavori",
        new($"Stage formativo non retribuito di {3..6} mesi, ma è tutta esperienza"),
        "450 € per i primi due mesi, poi 600, sempre stessi orari",
        "Contratto di 3 mesi. E dopo i 3 mesi? Via",
        new($"Prova non retribuita di {2..3} settimane, con possibilità di prova successiva"),
        "Iniziale periodo di formazione gratuito, in cui la formazione la fai tu al nuovo arrivato",
        "300 € per i primi due mesi (non al mese: per i due mesi)",
    };

    // ══ 6. I COSTI a carico di chi lavora ════════════════════════════════════════════════════

    internal static readonly Tag Costo = new("costo_annunci")
    {
        "il pranzo lo porti tu", "la divisa si compra in sede (85 €)", "le spese di trasporto non sono incluse",
        "il corso di formazione obbligatorio costa 290 €", "il parcheggio è a pagamento, per i dipendenti",
        "il caffè della macchinetta è gratuito, la cialda no", "il telefono aziendale è il tuo",
    };

    internal static readonly Tag Costi = new("costi_annunci")
    {
        new($"Da sapere: {Costo} e {Costo}", 3),
        new($"Precisiamo subito che {Costo}", 2),
    };

    // ══ 7. I BENEFIT: un diritto, e la clausola che lo svuota ════════════════════════════════
    // La clausola è invariabile: regge benefit di ogni genere e numero.

    internal static readonly Tag Benefit = new("benefit_annunci")
    {
        "accesso ai servizi igienici mantenuti puliti", "una postazione condivisa con quattro colleghi",
        "il riscaldamento", "la pausa pranzo, da 15 a 45 minuti", "i giorni di malattia",
        "lo stipendio puntuale nella valuta corrente", "un PC aziendale con Windows XP",
        "internet fino a 500 MB al giorno", "lo smart working", "i buoni pasto, esclusi i giorni in smart working",
        "una sedia con tutte e cinque le rotelle", "le ferie, da concordare con il titolare",
        "la luce naturale, dalla finestra del bagno", "la frutta il venerdì (una mela, da dividere)",
    };

    internal static readonly Tag Clausola = new("clausola_annunci")
    {
        "compatibilmente con le esigenze di presidio", "previo allineamento ai KPI",
        "secondo cadenza amministrativa prevista", "in conformità ai requisiti di decoro",
        "previa concessione del titolare", "nel perimetro operativo di riferimento",
        "a fronte di compliance comportamentale e assenza di segnalazioni", "su base volontaria obbligatoria",
        "entro finestra autorizzata", "salvo picchi di lavoro, cioè sempre",
    };

    internal static readonly Tag Benefits = new("benefits_annunci")
    {
        new($"Offriamo: {Benefit}, {Clausola}; {Benefit}, {Clausola}", 4),
        new($"Tra i benefit: {Benefit}, {Clausola}", 3),
        new($"Bonus «Bisestile»: un giorno di paga in più ogni quattro anni, {Clausola}", 2),
    };

    // ══ 8. LA SORVEGLIANZA e il sospetto ═════════════════════════════════════════════════════

    internal static readonly Tag Sorveglianza = new("sorveglianza_annunci")
    {
        "In sede sono presenti telecamere, quindi niente furbetti al telefono",
        "Il telefono si consegna all'ingresso e si ritira all'uscita",
        "Le pause bagno vanno segnate sull'apposito registro",
        "Alcune stanze restano chiuse a chiave: non fare domande",
        "Il titolare può chiamarti a qualsiasi ora: si chiama reperibilità, ed è un'opportunità",
    };

    // ══ 9. LA CHIUSURA: come candidarsi e chi non deve farlo ═════════════════════════════════

    internal static readonly Tag Astenersi = new("astenersi_annunci")
    {
        "perditempo", "sognatori", "chi guarda la mezz'ora in più", "prime donne", "chi chiede quanto si guadagna",
        "chi ha già un altro lavoro, o una vita", "chi pensa che il weekend sia un diritto",
    };

    internal static readonly Tag Invio = new("invio_annunci")
    {
        "Inviare CV con foto intera, solo in PDF: altri formati non saranno accettati",
        "Inviare CV con foto e lettera motivazionale di almeno due pagine",
        "Telefonare solo la mattina, tranne domenica e lunedì",
        "Candidature solo tramite messaggio vocale di massimo 30 secondi",
        "Presentarsi direttamente in sede, il lunedì alle 6:30",
    };

    // ══ L'ANNUNCIO, in ordine: azienda, requisiti, paga sempre; il resto c'è o non c'è ═══════
    // Le voci vuote rendono facoltativa una sezione (selezione uniforme: una vuota su due = metà delle volte).

    internal static readonly Tag Retribuzione = new("retribuzione_annunci") { new($"{Paga}"), new($"{PagaVaga}") };
    internal static readonly Tag ConMansioni = new("con_mansioni_annunci")
    {
        "", new($"Già che c'è, la risorsa si occuperà anche di {Mansione}, {Mansione} e {Mansione}.\n"),
    };
    internal static readonly Tag ConProva = new("con_prova_annunci") { "", new($"{Prova}.\n") };
    internal static readonly Tag ConCosti = new("con_costi_annunci") { "", new($"{Costi}.\n") };
    internal static readonly Tag ConBenefits = new("con_benefits_annunci") { "", new($"{Benefits}.\n") };
    internal static readonly Tag ConSorveglianza = new("con_sorveglianza_annunci") { "", new($"{Sorveglianza}.\n") };

    /// <inheritdoc />
    public override string Slug => "annunci";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new()
    {
        Order = 10,
        Name = "Annunci di lavoro all'italiana",
        Description = "Ambiente giovane e dinamico, tanta voglia di crescere e 1,60 € l'ora: l'annuncio si scrive da solo.",
    };

    /// <inheritdoc />
    public override Frase? Apertura => new($"## CERCASI {Ruolo}\n\n");

    /// <inheritdoc />
    public override Frase? Chiusura => new($"\n\n{Invio}. Astenersi {Astenersi} e {Astenersi}.");

    /// <inheritdoc />
    // Un annuncio per volta, scritto in ordine: è la frase unica del Core a metterlo in fila.
    public override GenerationSettings? PhraseSettings { get; } = new() { MinPhrases = 1, MaxPhrases = 1, Separators = ["\n"] };

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"{Azienda}.\n{Requisiti}.\n{ConMansioni}{Retribuzione}.\n{ConProva}{ConCosti}{ConBenefits}{ConSorveglianza}"),
    ];
}
