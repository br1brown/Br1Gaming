using City = Backend.Generators.SharedContent.City;
using Cognome = Backend.Generators.SharedContent.Cognome;
using Eta = Backend.Generators.SharedContent.Eta;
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
/// Annunci di lavoro all'italiana: l'offerta che sembra un'opportunità e, fatti i conti, è 1,60 € l'ora.
/// Smontata nei pezzi che ricorrono negli annunci veri: il ruolo che si allarga («cassiere che faccia
/// tutto»), l'azienda che si presenta, i requisiti impossibili per un lavoro base, la paga (con il conto
/// all'ora fatto dal narratore), la prova gratis, i costi scaricati su chi lavora, i benefit che sono
/// diritti svuotati da una clausola, la sorveglianza e la chiusura difensiva («astenersi perditempo»).
/// </summary>
/// <remarks>
/// Chi legge l'annuncio è sempre «la risorsa» o il «tu» del recruiter: niente aggettivi da accordare al
/// candidato, così ogni pezzo regge con ogni ruolo. I tag sono dichiarati dal più piccolo al più grande:
/// gli inizializzatori statici girano nell'ordine del file. La città dell'annuncio è una sola
/// (<c>City.Any.Fissato</c>): quella della sede è quella in cui la paga oraria fa ridere.
/// I requisiti discriminatori sono presi dagli annunci veri: lo zimbello è chi li scrive.
/// </remarks>
public sealed class AnnunciGenerator : GeneratorBase
{
    // ══ 0. I PEZZI PICCOLI che variano dentro le frasi: chi comanda, con cosa, quanto ══════════

    /// <summary>Chi comanda: maschile singolare, dopo "del", "al", "il".</summary>
    internal static readonly Tag Capo = new("capo_annunci")
    {
        "titolare", "capo", "fondatore", "socio di maggioranza", "responsabile di sede", "commendatore",
    };

    internal static readonly Tag Lingua = new("lingua_annunci")
    {
        "inglese", "tedesco", "cinese mandarino", "giapponese", "arabo", "russo", "norvegese",
    };

    internal static readonly Tag Competenza = new("competenza_annunci")
    {
        "C++", "Photoshop", "muletto", "Excel avanzato", "SAP", "contabilità in partita doppia", "sushi",
        "saldatura a TIG", "Python", "potatura degli ulivi", "AutoCAD",
    };

    internal static readonly Tag Attestato = new("attestato_annunci")
    {
        "attestato HACCP", "patente C", "brevetto da bagnino", "patentino del muletto", "abilitazione BLSD",
        "porto d'armi", "certificazione Scrum Master", "licenza di pesca", "brevetto da sub",
    };

    internal static readonly Tag Sistema = new("sistema_annunci") { "Windows XP", "Windows 95", "Windows Vista", "un Linux del 2009" };

    /// <summary>Ciò che sparisce dal bagno: dopo "i ladri di".</summary>
    internal static readonly Tag Consumabile = new("consumabile_annunci")
    {
        "carta igienica", "sapone", "asciugamani di carta", "deodorante per ambienti", "bustine di zucchero",
    };

    /// <summary>Cosa porta il capo a chi è in malattia.</summary>
    internal static readonly Tag VisitaMalattia = new("visita_malattia_annunci")
    {
        "un mazzo di fiori e un cronometro", "un brodo caldo e un termometro suo", "una torta e il suo medico di fiducia",
        "un cesto di frutta e un modulo di dimissioni", "un'arancia e una telecamera",
    };

    // ══ 1. IL RUOLO: base, titolo gonfiato all'inglese, mansioni che si aggiungono ══════════════

    /// <summary>Il lavoro vero, invariabile o con la doppia desinenza.</summary>
    internal static readonly Tag RuoloBase = new("ruolo_base_annunci")
    {
        "barista", "cameriere/a", "cassiere/a", "aiuto cuoco", "commesso/a", "receptionist", "magazziniere/a",
        "babysitter", "segretario/a", "addetta/o alle pulizie", "pizzaiolo", "lavapiatti", "grafico/a",
        "sviluppatore full stack", "social media manager", "autista", "badante", "centralinista", "data entry", "colf",
    };

    // Il titolo all'inglese che lo nobilita: uno del suo mestiere (il social media manager non diventa
    // «Food & Beverage Executive»), o uno di quelli che vanno bene per tutto. Il settore scelto prende i
    // suoi; «Qualsiasi» pesca dall'unione.
    internal static readonly Tag TitoliOgniLavoro = new("titoli_ogni_lavoro_annunci")
    {
        "Junior Senior Specialist", "Chief Everything Officer",
    };
    internal static readonly Tag TitoliSala = new("titoli_sala_annunci")
    {
        "Food & Beverage Executive", "Guest Experience Ninja", new($"{TitoliOgniLavoro}"),
    };
    internal static readonly Tag TitoliNegozio = new("titoli_negozio_annunci")
    {
        "Customer Happiness Hero", "Brand Ambassador", new($"{TitoliOgniLavoro}"),
    };
    internal static readonly Tag TitoliUfficio = new("titoli_ufficio_annunci")
    {
        "Front Desk Evangelist", "Operations Wizard", new($"{TitoliOgniLavoro}"),
    };
    internal static readonly Tag TitoliDigitale = new("titoli_digitale_annunci")
    {
        "Growth Hacker", "Digital Rockstar", "Operations Wizard", new($"{TitoliOgniLavoro}"),
    };
    internal static readonly Tag TitoliCura = new("titoli_cura_annunci")
    {
        "Family Experience Manager", "Home Happiness Hero", new($"{TitoliOgniLavoro}"),
    };

    /// <summary>Il titolo all'inglese che lo nobilita.</summary>
    internal static readonly Tag TitoloGonfiato = Tag.Unione("titolo_gonfiato_annunci",
        TitoliSala, TitoliNegozio, TitoliUfficio, TitoliDigitale, TitoliCura);

    /// <summary>Quello che «già che c'è» fa anche: nomi senza articolo, dopo "si occuperà anche di".</summary>
    internal static readonly Tag Mansione = new("mansione_annunci")
    {
        "pulizie", "magazzino", "apertura e chiusura", "contabilità", new($"gestione del profilo {Social.Profili} dell'azienda"),
        new($"consegne col proprio motorino nel raggio di {10..40} km"),
        new($"passeggiate del cane del {Capo}"), new($"ritiro da scuola di {Nome.M}, {Parente.Bambino.M} del {Capo}"),
        new($"ritiro da scuola di {Nome.F}, {Parente.Bambino.F} del {Capo}"), "piccole riparazioni idrauliche",
        "volantinaggio nel weekend", "centralino personale del capo",
        new($"spesa per {Nome.F}, {Parente.Anziano.F} del {Capo}"), new($"compagnia a {Nome.M}, {Parente.Anziano.M} del {Capo}"),
        new($"inventario alle {TimeSlot.Notte}"), new($"assistenza clienti su {Social.Chat}, anche a Natale"),
        new($"resi su {Marketplace.Any}"), "pulizia settimanale delle stanze chiuse a chiave",
    };

    internal static readonly Tag Ruolo = new("ruolo_annunci")
    {
        new($"{RuoloBase.Fissato}", 4),
        new($"{TitoloGonfiato} (cioè {RuoloBase.Fissato})", 3),
        new($"{RuoloBase.Fissato} che faccia tutto", 3),
    };

    // ══ 2. L'AZIENDA che si presenta ══════════════════════════════════════════════════════════

    internal static readonly Tag Aggettivo = new("aggettivo_annunci")
    {
        "giovane e dinamica", "seria e referenziata", "in forte espansione", "storica ma smart", "di riferimento",
        "a conduzione familiare (la famiglia sono loro, non tu)", "seria (ma non troppo coi contratti)", "innovativa", "solida e affermata",
    };

    internal static readonly Tag Settore = new("settore_annunci")
    {
        "della ristorazione", "del lusso accessibile", "dell'innovazione", "dei servizi alle imprese",
        "del food delivery", "della moda", "del benessere", "del turismo esperienziale", "dei kebab gourmet",
        "della grande distribuzione", "delle consulenze", "del marketing digitale", "dell'intelligenza artificiale",
        "dei servizi alla persona", "dell'assistenza domiciliare",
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

    // L'azienda che si presenta. Il locale dove ha cenato un vip e la ditta che riapre dopo i lavori sono
    // un bar o un negozio: un ufficio, una software house o una cooperativa di assistenza non li dicono.
    internal static readonly Tag AziendaQualunque = new("azienda_qualunque_annunci")
    {
        new($"Azienda {Aggettivo}, leader nel settore {Settore.Fissato} da {12..40} anni, cerca la persona giusta per crescere insieme", 4),
        new($"Realtà {Aggettivo} del settore {Settore.Fissato} a {City.Any.Fissato}. La nostra filosofia: _‘{Motto}’_", 4),
        new($"Il cavalier {Cognome.Any}, fondatore e titolare dal {1978..2009}, cerca personale per la sede di {City.Any.Fissato}", 3),
        new($"{Nome.F} {Cognome.Any}, moglie del titolare e quindi responsabile del personale, cerca una figura di fiducia a {City.Any.Fissato}", 2),
        new($"Azienda {Aggettivo} di {City.Any.Fissato}, con trasferte in tutta Italia, cerca risorse disponibili a partire da {Mesi.Any}", 3),
        new($"Ambiente giovane e dinamico, nel settore {Settore.Fissato}: _‘{Motto}’_", 3),
        new($"Per la nostra sede di {City.Any.Fissato} (non è proprio {City.Any.Fissato}, è fuori, ma c'è il parcheggio) cerchiamo una risorsa motivata", 2),
        new($"Piccola azienda a conduzione familiare di {City.Any.Fissato} (famiglia numerosa, azienda piccola) cerca un aiuto", 3),
        new($"Startup del settore {Settore.Fissato}, fondata il mese scorso, cerca talenti disposti a crederci gratis", 3),
        new($"Eccellenza del settore {Settore.Fissato}, recensita {3..4},{1..9} stelle, cerca una risorsa che alzi la media", 3),
    };
    internal static readonly Tag AziendaBottega = new("azienda_bottega_annunci")
    {
        new($"Attività storica di {City.Any.Fissato}, dove una volta ha cenato {Vip.Any}, cerca personale", 2),
        new($"Storica ditta di {City.Any.Fissato}, chiusa per ristrutturazione dal {2015..2022}, riapre e cerca personale", 2),
    };

    internal static readonly Tag Azienda = Tag.Unione("azienda_annunci", AziendaQualunque, AziendaBottega);

    // ══ 3. I REQUISITI: tanti, per un lavoro base ═══════════════════════════════════════════

    internal static readonly Tag Requisito = new("requisito_annunci")
    {
        new($"un'età massima di {Eta.Giovane} anni, con almeno {8..15} anni di esperienza nel ruolo", 3),
        new($"un passato da {Professioni.Neutre}, {Professioni.Neutre} e psicologo/a"),
        new($"un account {Social.Profili} curato, con almeno {2..10}.000 follower"),
        new($"{Lingua} fluente scritto e parlato"), new($"conoscenza di {3..5} lingue, di cui una morta e una inventata"),
        "padronanza del pacchetto Office, tutto", "laurea magistrale (per lo stage)", "automunita/o (benzina a carico tuo)",
        new($"residenza entro {2..5} km dalla sede di {City.Any.Fissato}"), "disponibilità immediata, anche da ieri", "bella presenza",
        "capacità di lavorare sotto pressione (tanta)", "mentalità imprenditoriale, ma senza pretese",
        "massima serietà", "partita IVA aperta", "disponibilità nei weekend e nei festivi", "nessuna esigenza personale",
        "pazienza, calma e niente pretese sulla mezz'ora in più", new($"conoscenza base di {Competenza}, {Competenza} e {Competenza}"),
        new($"{Attestato}, {Attestato} e {Attestato}"), "voglia di crescere (lo stipendio no)",
    };

    /// <summary>La selezione per origine, stato civile, aspetto e famiglia, presa dagli annunci veri: frasi
    /// intere, dopo "Chiariamolo subito:" o "Ci teniamo a precisare:".</summary>
    internal static readonly Tag Discriminazione = new("discriminazione_annunci")
    {
        "molto apprezzate origini meridionali, meglio se calabresi o siciliane",
        "cerchiamo donne modeste, serie e sposate, perché le rotture si hanno già in famiglia",
        new($"no categorico a ragazze appariscenti, perché la moglie del {Capo} passa spesso"),
        new($"preferibilmente italiana e oltre i {30..35} anni, ma con l'energia di una ventenne"),
        "solo ragazze di buona famiglia (la famiglia va allegata al curriculum)",
        "cerchiamo uomini decisi, di poche parole e di prestanza fisica, possibilmente ex culturisti o ex galeotti",
        "no prime donne, no principesse, no persone con esigenze",
        "il curriculum va inviato con foto intera, di fronte e di profilo",
        new($"niente gravidanze nei prossimi {5..10} anni, da firmare all'assunzione, insieme alle dimissioni in bianco"),
        new($"nati e cresciuti a {City.Any.Fissato} da tre generazioni, perché chi viene da fuori non capisce come lavoriamo"),
        new($"altezza minima 1,{75..89} m, anche per il centralino"),
        new($"taglia massima {38..42}, perché la divisa è una sola e l'ha già usata la ragazza di prima"),
        new($"la fede calcistica deve essere quella del {Capo}, e anche quella religiosa"),
        new($"si richiede una foto recente, scattata dopo le {TimeSlot.Dopocena}, in costume"),
        "sposata sì, ma con un marito che non chiami in orario di lavoro",
        "accento del posto obbligatorio, ma senza dialetto davanti ai clienti",
        "allegare al curriculum le analisi del sangue e l'ultimo estratto conto dei genitori",
        new($"nessun fidanzato o fidanzata geloso, il {Capo} è molto espansivo"),
        new($"età apparente massima {Eta.Giovane} anni, quella vera non ci interessa"),
        "disponibilità a dormire in magazzino nei periodi di picco, cioè sempre",
        "lettera di dimissioni firmata e senza data, la teniamo noi per sicurezza",
        new($"preferibilmente sotto i {22..26} anni, perché con l'età poi si cominciano a chiedere i contributi"),
    };

    internal static readonly Tag Requisiti = new("requisiti_annunci")
    {
        new($"Requisiti: {Requisito}; {Requisito}. Chiariamolo subito: {Discriminazione}", 3),
        new($"Il profilo ideale: {Requisito}. Ci teniamo a precisare: {Discriminazione}", 3),
        new($"Requisiti: {Requisito}; {Requisito}", 4),
        new($"Il profilo ideale: {Requisito}; soprattutto, {Requisito}", 3),
        new($"Indispensabili: {Requisito}. Titolo preferenziale: {Requisito}", 2),
    };

    // ══ 4. LA PAGA: cifra mensile tonda, orari pescati dalle fasce, e il conto lasciato a te ════
    // Gli orari escono dalle fasce condivise, in un ordine che le fasce stesse garantiscono (primo
    // mattino < pomeriggio < dopocena < notte): un turno non finisce mai prima di cominciare. La paga
    // oraria non si scrive: con orari a caso non si può calcolare qui, e lasciarla a chi legge è più
    // spocchioso.

    internal static readonly Tag Stipendio = new("stipendio_annunci") { "300", "350", "400", "450", "500", "600", "650" };

    internal static readonly Tag Orario = new("orario_annunci")
    {
        new($"dalle {TimeSlot.PrimoMattino} alle {TimeSlot.Dopocena}, pausa pranzo di {10..20} minuti in piedi", 3),
        new($"dalle {TimeSlot.PrimoMattino} alle {TimeSlot.Dopocena}, pausa a discrezione del {Capo}", 2),
        new($"spezzato, dalle {TimeSlot.PrimoMattino} alle {TimeSlot.Pomeriggio} e poi dalle {TimeSlot.Dopocena} a chiusura", 3),
        new($"da apertura a chiusura, cioè dalle {TimeSlot.PrimoMattino} alle {TimeSlot.Notte}", 2),
        new($"dalle {TimeSlot.Pomeriggio} alle {TimeSlot.Notte}, e si riapre alle {TimeSlot.PrimoMattino}", 2),
        new($"flessibile: si comincia alle {TimeSlot.PrimoMattino} e si finisce quando il {Capo} è contento", 2),
        new($"continuato, dalle {TimeSlot.PrimoMattino} alle {TimeSlot.Dopocena}, il pranzo si fa al banco", 3),
        new($"a chiamata, ma la chiamata arriva sempre alle {TimeSlot.PrimoMattino}", 2),
        new($"su turni, tutti dalle {TimeSlot.Pomeriggio} alle {TimeSlot.Notte}", 2),
    };

    internal static readonly Tag Conto = new("conto_annunci")
    {
        "Fatti due conti", "La paga oraria calcolala tu: è la prima prova del colloquio",
        "Il conto all'ora non lo scriviamo, per pudore", "La calcolatrice ti servirà, ma non per lo stipendio",
        "Se fai il conto all'ora, non sei la persona giusta", "Diviso per le ore viene un numero che preferiamo non dire",
        "Chi guarda la paga oraria non ha capito lo spirito del gruppo",
    };

    internal static readonly Tag Paga = new("paga_annunci")
    {
        new($"Retribuzione: {Stipendio} € al mese. Orario: {Orario}, {5..7} giorni su 7. {Conto}"),
        new($"Retribuzione: {Stipendio} € al mese, sì, a {City.Any.Fissato}. Orario: {Orario}, {5..7} giorni su 7. {Conto}"),
        new($"Stipendio: {Stipendio} € al mese, netti (o lordi, si vedrà). Orari: {Orario}, {5..7} giorni su 7. {Conto}"),
        new($"Si lavora {Orario}, {5..7} giorni su 7, per {Stipendio} € al mese. {Conto}"),
        new($"Paga: {Stipendio} € al mese, puntuali quando possibile. Si lavora {Orario}, {5..7} giorni su 7. {Conto}"),
        new($"{Stipendio} € al mese, tutto compreso (straordinari compresi). Orario: {Orario}, {5..7} giorni su 7. {Conto}"),
    };

    /// <summary>Come si presenta la paga quando non è un numero.</summary>
    internal static readonly Tag PagaVaga = new("paga_vaga_annunci")
    {
        "Retribuzione commisurata all'esperienza (la tua: zero)", "Compenso a risultato", "Fisso più incentivi (solo incentivi)",
        "Rimborso spese, spese escluse", new($"Paga settimanale di {60..120} €, spostamenti esclusi: se mi va te la do"),
        new($"Vitto e alloggio a {City.Any.Fissato}, con piccolo compenso mensile di {50..150} €"), "Pagamento in visibilità e tanta esperienza", "Lauti compensi, da concordare dopo",
        "Il compenso lo stabiliamo in base alla bravura: se sei bravo ti paghiamo di più, se no di meno",
        new($"Pagamento in contanti, dopo aver verificato la serenità del {Capo}"),
        "Pagamento in contanti, dopo aver chiesto ai bambini se gli sei piaciuta/o",
    };

    // ══ 5. LA PROVA: il primo periodo gratis o scontato ══════════════════════════════════════

    internal static readonly Tag Prova = new("prova_annunci")
    {
        new($"I primi {2..3} mesi non sono retribuiti: prima vogliamo vedere come lavori"), "Il primo mese non è retribuito: prima vogliamo vedere come lavori",
        new($"Stage formativo non retribuito di {3..6} mesi, ma è tutta esperienza"),
        new($"{Stipendio} € per i primi {2..4} mesi, poi {Stipendio}, sempre stessi orari"),
        new($"Contratto di {2..6} mesi. E dopo? Via"),
        new($"Prova non retribuita di {2..3} settimane, con possibilità di prova successiva"),
        new($"Colloquio di gruppo {Giorni.Any} alle {TimeSlot.Dopocena}, con prova pratica fino a chiusura (non pagata, è un colloquio)"),
        new($"Si comincia a {Mesi.Any}, il primo stipendio arriva a {Mesi.Any}, se tutto va bene"),
        new($"Contratto di {2..4} ore al giorno, ma se ne lavorano {11..14}: il resto è passione"),
        new($"Assunzione regolare come stagista, a {38..56} anni e per {5..9} anni di fila"),
        new($"La busta paga dice 1.{100..500} €, il bonifico pure, poi {400..700} € si restituiscono in contanti"),
        "Iniziale periodo di formazione gratuito, in cui la formazione la fai tu al nuovo arrivato",
        new($"{Stipendio} € per i primi {2..3} mesi (non al mese: in tutto)"),
    };

    // ══ 6. I COSTI a carico di chi lavora ════════════════════════════════════════════════════

    internal static readonly Tag Costo = new("costo_annunci")
    {
        "il pranzo lo porti tu", new($"la divisa si compra in sede ({45..120} €)"), "le spese di trasporto non sono incluse",
        new($"la divisa si ordina su {Marketplace.Any}, a spese tue"),
        new($"il corso di formazione obbligatorio costa {190..490} €"), new($"il parcheggio costa {2..5} € l'ora, solo per i dipendenti"),
        new($"le trasferte a {City.Any} sono a carico tuo, ma il viaggio è formativo"),
        new($"gli ammanchi di cassa si coprono di tasca propria, anche quelli del {Capo}"),
        new($"la cauzione per le chiavi del locale è di {300..800} €, in contanti"),
        "i piatti rotti si pagano a prezzo di listino, quello dei clienti",
        "la mancia va lasciata in cassa, è un benefit aziendale",
        "il caffè della macchinetta è gratuito, la cialda no", "il telefono aziendale è il tuo", new($"il caffè con i colleghi si paga {1..2} € al {Capo}"),
    };

    internal static readonly Tag Costi = new("costi_annunci")
    {
        new($"Da sapere: {Costo} e {Costo}", 3),
        new($"Precisiamo subito che {Costo}", 2),
    };

    // ══ 7. I BENEFIT: un diritto, e la clausola che lo svuota ════════════════════════════════
    // Due famiglie. Un diritto che il datore può negare (ferie, pausa, malattia) regge una clausola
    // che lo svuota; un «benefit» che è già una presa in giro da sé (la sedia senza rotelle, la luce
    // dalla finestra del bagno) va da solo: una clausola dopo non avrebbe niente da revocare.
    // La clausola è invariabile: regge benefit di ogni genere e numero.

    internal static readonly Tag BenefitRevocabile = new("benefit_revocabile_annunci")
    {
        "l'accesso ai servizi igienici mantenuti puliti", "il riscaldamento",
        new($"la pausa pranzo, da {5..15} a {40..45} minuti"), "i giorni di malattia",
        "lo stipendio puntuale nella valuta corrente", new($"internet fino a {50..500} MB al giorno"),
        "lo smart working", "i buoni pasto, esclusi i giorni in smart working", "le ferie",
        "i permessi per visite mediche", "la tredicesima",
    };

    internal static readonly Tag BenefitBeffa = new("benefit_beffa_annunci")
    {
        new($"una postazione condivisa con {3..7} colleghi"), new($"un PC aziendale con {Sistema}"),
        new($"una sedia con {3..4} rotelle su 5"), new($"la visibilità sul nostro profilo {Social.Profili}"),
        "il WiFi, Sky e le bibite fresche (la TV in camera è da comprare)",
        "la luce naturale, dalla finestra del bagno", new($"la frutta di {Giorni.Any} (una mela, da dividere in {4..9})"),
    };

    internal static readonly Tag Clausola = new("clausola_annunci")
    {
        "compatibilmente con le esigenze di presidio", "previo allineamento ai KPI",
        "secondo cadenza amministrativa prevista", "in conformità ai requisiti di decoro",
        new($"previa concessione del {Capo}"), "nel perimetro operativo di riferimento",
        "a fronte di compliance comportamentale e assenza di segnalazioni", "su base volontaria obbligatoria",
        "entro finestra autorizzata", "salvo picchi di lavoro, cioè sempre",
    };

    internal static readonly Tag Benefits = new("benefits_annunci")
    {
        new($"Offriamo: {BenefitRevocabile}, {Clausola}", 4),
        new($"Tra i benefit: {BenefitRevocabile}, {Clausola}", 3),
        new($"Offriamo: {BenefitBeffa}", 3),
        new($"Tra i benefit: {BenefitBeffa}", 3),
        new($"Bonus «Bisestile»: un giorno di paga in più ogni quattro anni, {Clausola}", 2),
    };

    // ══ 8. LA SORVEGLIANZA e il sospetto ═════════════════════════════════════════════════════

    internal static readonly Tag Sorveglianza = new("sorveglianza_annunci")
    {
        new($"In sede sono presenti {4..12} telecamere, quindi niente furbetti al telefono"),
        "In sede ci sono telecamere e un piccolo megafono, quindi niente furbetti che frugano nei cassetti",
        new($"Le telecamere ci sono anche in bagno, per dissuadere i ladri di {Consumabile}: si chiede al {Capo}, a dosi contate"),
        new($"Il GPS sul telefono resta acceso anche di {Giorni.Any}, così sappiamo se ti stai riposando troppo"),
        new($"Il {Capo} legge le chat {Social.Chat} dei dipendenti, ma solo per il loro bene"),
        new($"Le pause sigaretta costano {1..3} € l'una, anche per chi non fuma"),
        new($"Chi va in malattia riceve la visita del {Capo} a casa, con {VisitaMalattia}"),
        new($"Il bagno si usa solo dalle {TimeSlot.PrimoMattino} alle {TimeSlot.Pomeriggio}: fuori orario ci si organizza"),
        "Il sindacato è benvenuto, ma all'esterno della sede e preferibilmente in un'altra regione",
        "Il telefono si consegna all'ingresso e si ritira all'uscita",
        new($"Le pause bagno, massimo {2..3} al giorno da {3..5} minuti, vanno segnate sull'apposito registro"),
        new($"Reperibilità richiesta fino alle {TimeSlot.Notte}, anche di {Giorni.Any}"),
        "Divieto assoluto di portare estranei, uomini compresi; eventuali amiche solo in orario diurno",
        "Alcune stanze restano chiuse a chiave: non fare domande",
        new($"Il {Capo} può chiamarti a qualsiasi ora: si chiama reperibilità, ed è un'opportunità"),
    };

    // ══ 9. LA CHIUSURA: come candidarsi e chi non deve farlo ═════════════════════════════════

    internal static readonly Tag Astenersi = new("astenersi_annunci")
    {
        "perditempo", "sognatori", "chi guarda la mezz'ora in più", "prime donne", "chi chiede quanto si guadagna",
        "chi ha già un altro lavoro (o una vita)", "chi pensa che il weekend sia un diritto",
        "ragazze appariscenti", "sognatrici che aspettano il principe azzurro", "principesse",
        new($"chi ha superato i {27..32} anni"), "chi ha figli (o intende averne)", "chi chiede il contratto per iscritto",
        "chi si ammala spesso", "chi ha già chiesto le ferie al colloquio", "chi conosce i sindacati",
        "chi guarda l'orologio", "chi vuole essere pagato puntuale", "chi ha bisogno di dormire",
        "chi chiede cosa vuol dire «tempo determinato»", "chi ha la macchina che si rompe",
    };

    internal static readonly Tag Invio = new("invio_annunci")
    {
        "Inviare CV con foto intera, solo in PDF: altri formati non saranno accettati",
        new($"Inviare CV con foto e lettera motivazionale di almeno {2..6} pagine"),
        new($"Telefonare solo la mattina, tranne {Giorni.Any}"),
        new($"Telefonare solo di {Giorni.Any}, alle {TimeSlot.Ufficio} precise: un minuto dopo non rispondiamo"),
        new($"Candidature solo tramite messaggio vocale su {Social.Chat}, di massimo {20..45} secondi"),
        new($"Candidature solo in DM su {Social.Profili}, con un video di presentazione"),
        new($"Presentarsi direttamente in sede, a {City.Any.Fissato}, di {Giorni.Any} alle {TimeSlot.Ufficio}"),
        new($"Chiedere di {Nome.F}, la {Parente.Anziano.F} del {Capo}, che decide tutto"),
        "Mandare il curriculum per fax, siamo all'antica",
        "Candidature con una lettera scritta a mano, la grafia conta",
        new($"Lasciare il curriculum al bancone, dalle {TimeSlot.Ufficio} in poi, ma senza disturbare"),
        "Rispondere a questo annuncio con tre referenze di ex datori di lavoro che parlino bene di noi",
        new($"Scrivere su {Social.Chat} solo dopo aver messo like a tutti i nostri post"),
    };

    // ══ L'ANNUNCIO, in ordine: azienda, requisiti e paga sempre, poi due sezioni in più ═════════

    internal static readonly Tag Retribuzione = new("retribuzione_annunci")
    {
        new($"{Paga}", 2), new($"{PagaVaga}"),
    };
    internal static readonly Tag Mansioni = new("mansioni_annunci")
    {
        new($"Già che c'è, la risorsa si occuperà anche di {Mansione} e {Mansione}"),
        new($"Tra le mansioni accessorie: {Mansione} e {Mansione}"),
        new($"Nei tempi morti (pochi), anche {Mansione} e {Mansione}"),
        new($"Piccoli extra non retribuiti: {Mansione} e {Mansione}"),
        new($"Completano il ruolo {Mansione} e {Mansione}"),
    };

    /// <summary>Le sezioni in più: due per annuncio, nell'ordine dell'annuncio. Poche ma forti, invece di
    /// tutte a metà: un annuncio che elenca tutto diluisce la battuta migliore.</summary>
    internal static readonly Tag Extra = new("extra_annunci")
    {
        new($"{Mansioni}.\n{Prova}.\n"), new($"{Mansioni}.\n{Costi}.\n"), new($"{Mansioni}.\n{Benefits}.\n"),
        new($"{Mansioni}.\n{Sorveglianza}.\n"), new($"{Prova}.\n{Costi}.\n"), new($"{Prova}.\n{Benefits}.\n"),
        new($"{Prova}.\n{Sorveglianza}.\n"), new($"{Costi}.\n{Benefits}.\n"), new($"{Costi}.\n{Sorveglianza}.\n"),
        new($"{Benefits}.\n{Sorveglianza}.\n"),
    };

    /// <inheritdoc />
    public override string Slug => "annunci";

    /// <inheritdoc />
    public override GeneratorInfo Info { get; } = new()
    {
        Order = 3,
        Name = "Annunci di lavoro all'italiana",
        Description = "Ecco l'offerta che fa per te, tutta italiana.",
    };

    /// <inheritdoc />
    // Il settore fissa il lavoro e il settore dell'azienda, così il cassiere non finisce in una software
    // house; tutto il resto (città, paga, requisiti) resta a caso, che è la battuta. «Qualsiasi» non fissa
    // niente: ruolo e settore li pescano le liste intere.
    public override IReadOnlyList<GeneratorVariant> Variants { get; } =
    [
        new("settore", "Settore",
        [
            new("qualsiasi", "Qualsiasi", new Dictionary<string, IReadOnlyList<Frase>>()),
            Opzione("ristorazione", "Ristorazione",
                ruoli: ["barista", "cameriere/a", "aiuto cuoco", "pizzaiolo", "lavapiatti"],
                settori: ["della ristorazione", "del food delivery", "dei kebab gourmet"],
                titoli: TitoliSala, aziende: Azienda),
            Opzione("negozio", "Negozio",
                ruoli: ["cassiere/a", "commesso/a", "magazziniere/a"],
                settori: ["della moda", "del lusso accessibile", "della grande distribuzione"],
                titoli: TitoliNegozio, aziende: Azienda),
            Opzione("ufficio", "Ufficio",
                ruoli: ["segretario/a", "receptionist", "addetta/o alle pulizie", "centralinista"],
                settori: ["dei servizi alle imprese", "del turismo esperienziale", "delle consulenze"],
                titoli: TitoliUfficio, aziende: AziendaQualunque),
            Opzione("digitale", "Digitale",
                ruoli: ["sviluppatore full stack", "social media manager", "grafico/a", "data entry"],
                settori: ["dell'innovazione", "del marketing digitale", "dell'intelligenza artificiale"],
                titoli: TitoliDigitale, aziende: AziendaQualunque),
            Opzione("famiglia", "Cura e famiglia",
                ruoli: ["babysitter", "badante", "autista", "colf"],
                settori: ["del benessere", "dei servizi alla persona", "dell'assistenza domiciliare"],
                titoli: TitoliCura, aziende: AziendaQualunque),
        ], Predefinita: "qualsiasi"),
    ];

    /// <summary>Un settore: fissa ruolo e settore dell'azienda, e sostituisce i titoli all'inglese e le
    /// presentazioni dell'azienda con quelli che gli si addicono.</summary>
    private static GeneratorVariantOption Opzione(string key, string label, Frase[] ruoli, Frase[] settori, Tag titoli, Tag aziende)
        => new(key, label, new Dictionary<string, IReadOnlyList<Frase>>
        {
            [RuoloBase.Key] = ruoli,
            [Settore.Key] = settori,
        }, new Dictionary<Tag, Tag> { [TitoloGonfiato] = titoli, [Azienda] = aziende });

    /// <inheritdoc />
    public override Frase? Apertura => new($"## CERCASI {Ruolo}\n\n");

    /// <inheritdoc />
    public override Frase? Chiusura => new($"\n\n{Invio}. Astenersi {Astenersi} e {Astenersi}.");

    /// <inheritdoc />
    // Un annuncio per volta, scritto in ordine: è la frase unica del Core a metterlo in fila.
    public override GenerationSettings? PhraseSettings { get; } = new()
    {
        MinPhrases = 1, MaxPhrases = 1, Separators = ["\n"],
        // Niente conio dei nomi: in un annuncio firmato un nome inventato («Cosca Vitale») suona come un
        // errore o un soprannome, non come una persona. Qui servono nomi veri, come in un'inserzione vera.
        MarkovChaos = 0,
    };

    /// <inheritdoc />
    // Una moglie per annuncio: chi firma come «moglie del titolare» non avverte poi che
    // «la moglie del capo passa spesso», perché quella moglie è lei.
    // Lo stesso per i sognatori: «Astenersi sognatori e sognatrici che aspettano il principe» dice
    // due volte la stessa cosa.
    public override List<Etichetta>? UniqueLabels { get; } = ["moglie del", "sognat"];

    /// <inheritdoc />
    public override List<Frase> Core { get; } =
    [
        new($"{Azienda}.\n{Requisiti}.\n{Retribuzione}.\n{Extra}"),
    ];
}
