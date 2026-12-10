using System.Text;

namespace Backend.Generators.Grammar;

/// <summary>
/// Genera testo da un <see cref="Runtime"/> compilato: seleziona le frasi (iniezione Required + riempimento,
/// rispettando gruppi esclusivi e label uniche) e valuta il loro AST. Rigenera fino alla soglia di peso.
/// Non fa armonizzazione: il testo grezzo torna al chiamante (che applica la passata finale).
/// </summary>
public static class Composer
{
    /// <summary>Tetto di rigenerazioni quando il punteggio non raggiunge <see cref="Runtime.MinScore"/>.</summary>
    private const int MaxComposeAttempts = 30;

    /// <summary>
    /// Genera il testo migliore (rispetto alla soglia, e senza etichette uniche ripetute) e il suo
    /// punteggio. <paramref name="seed"/> pre-appunta alcune variabili condivise (segnaposto
    /// <c>[$chiave]</c>) a valori fissi: è il modo con cui una VARIANTE del generatore (es. il segno
    /// scelto per l'oroscopo) fissa parti del testo invece di lasciarle al caso. Assente = comportamento
    /// normale (tutto pescato a caso). <paramref name="soloOpzione"/> è la chiave dell'opzione di
    /// variante risolta per questa generazione (vedi <see cref="Frase.SoloOpzione"/>): le frasi del Core
    /// riservate a un'ALTRA opzione restano fuori dalla selezione.
    /// </summary>
    public static (string Text, double Score) Generate(Runtime rt, Random rng, IReadOnlyDictionary<string, string>? seed = null, string? soloOpzione = null)
    {
        var best = ComposeOnce(rt, rng, seed, soloOpzione);
        for (int attempt = 1; attempt < MaxComposeAttempts && !IsGoodEnough(best, rt); attempt++)
        {
            var candidate = ComposeOnce(rt, rng, seed, soloOpzione);
            if (IsBetter(candidate, best, rt)) best = candidate;
        }
        return best;
    }

    private static bool IsGoodEnough((string Text, double Score) c, Runtime rt) =>
        c.Score >= rt.MinScore && !HasRepeatedLabel(c.Text, rt);

    // Un candidato senza etichette ripetute batte sempre uno che le ripete, a prescindere dal
    // punteggio: l'unicità è una regola di contenuto, non un criterio di qualità negoziabile. A parità
    // di validità, vince il punteggio più alto (comportamento storico).
    private static bool IsBetter((string Text, double Score) candidate, (string Text, double Score) current, Runtime rt)
    {
        bool candidateOk = !HasRepeatedLabel(candidate.Text, rt);
        bool currentOk = !HasRepeatedLabel(current.Text, rt);
        return candidateOk != currentOk ? candidateOk : candidate.Score > current.Score;
    }

    /// <summary>
    /// Vero se una qualunque etichetta unica compare più di una volta nel testo FINALE (già
    /// interpolato): a differenza del controllo "shallow" in fase di selezione (che vede solo il
    /// template della singola frase), qui il match è un CONTAINS sul risultato — coglie anche
    /// un'etichetta che spunta da dentro un Tag annidato pescato in uno slot.
    /// </summary>
    private static bool HasRepeatedLabel(string text, Runtime rt)
    {
        foreach (var label in rt.UniqueLabels)
        {
            // Un'etichetta in apertura riguarda la forma del template, non il testo finale.
            if (label.StartsWith(Etichetta.Apertura)) continue;
            int count = 0, idx = 0;
            while ((idx = text.IndexOf(label, idx, StringComparison.Ordinal)) >= 0)
            {
                idx += label.Length;
                if (++count > 1) return true;
            }
        }
        return false;
    }

    /// <summary>
    /// Seleziona le frasi per una singola composizione: prima soddisfa le quote Required, poi riempie
    /// dal Core globale, scartando i candidati in conflitto di gruppo/label (e quelli riservati a
    /// un'opzione di variante diversa da <paramref name="soloOpzione"/>). Esposto per la verifica.
    /// </summary>
    public static List<Phrase> Select(Runtime rt, Random rng, string? soloOpzione = null)
    {
        int n = rt.MinPhrases >= rt.MaxPhrases ? rt.MinPhrases : rng.Next(rt.MinPhrases, rt.MaxPhrases + 1);
        int requiredTotal = rt.Requirements.Sum(r => r.Min);
        if (n < requiredTotal) n = requiredTotal; // anti-strozzamento

        var chosen = new List<Phrase>();
        var texts = new HashSet<string>();
        // Gruppo chiuso → per ogni chiave che l'ha toccato, se TUTTE le occorrenze erano Fissato.
        var closedGroups = new Dictionary<string, Dictionary<string, bool>>();
        var usedLabels = new HashSet<string>();

        // Un gruppo esclusivo chiuso si può RIBADIRE, non ridefinire: una frase che lo tocca passa
        // solo se i suoi slot nel gruppo sono Fissato sulla STESSA chiave già fissata (stesso valore
        // garantito dal binding). Così "fa l'idraulico…" e "…da idraulico" convivono, mentre una
        // seconda professione o un'altra fascia d'età restano fuori come sempre.
        bool Accept(Phrase p)
        {
            if (p.SoloOpzione is not null && !string.Equals(p.SoloOpzione, soloOpzione, StringComparison.OrdinalIgnoreCase)) return false;
            if (texts.Contains(p.Raw) || p.Labels.Overlaps(usedLabels)) return false;
            foreach (var slot in p.Parts.OfType<Slot>())
                foreach (var gruppo in slot.Groups)
                    if (closedGroups.TryGetValue(gruppo, out var chiavi)
                        && !(slot.Bound && chiavi.TryGetValue(slot.Key, out var eraFissato) && eraFissato))
                        return false;
            return true;
        }
        void Commit(Phrase p)
        {
            chosen.Add(p); texts.Add(p.Raw); usedLabels.UnionWith(p.Labels);
            foreach (var slot in p.Parts.OfType<Slot>())
                foreach (var gruppo in slot.Groups)
                {
                    if (!closedGroups.TryGetValue(gruppo, out var chiavi)) closedGroups[gruppo] = chiavi = [];
                    // La chiave resta "ribadibile" solo se OGNI sua occorrenza è Fissato.
                    chiavi[slot.Key] = !chiavi.TryGetValue(slot.Key, out var prima) ? slot.Bound : prima && slot.Bound;
                }
        }

        foreach (var req in rt.Requirements)
        {
            int limit = Math.Max(req.Min, Math.Min(req.Max, n));
            int target = rng.Next(req.Min, limit + 1);
            int added = 0;
            foreach (var p in Shuffle(req.Phrases, rng))
            {
                if (added >= target) break;
                if (!Accept(p)) continue;
                Commit(p); added++;
            }
        }

        foreach (var p in Shuffle(rt.GlobalCore, rng))
        {
            if (chosen.Count >= n) break;
            if (!Accept(p)) continue;
            Commit(p);
        }
        return chosen;
    }

    private static (string Text, double Score) ComposeOnce(Runtime rt, Random rng, IReadOnlyDictionary<string, string>? seed = null, string? soloOpzione = null)
    {
        var ctx = new EvalContext(rt, rng, seed);
        // Apertura/chiusura: risolte (condividono lo stato di unicità) ma NON contribuiscono al punteggio.
        var apertura = rt.Apertura is null ? null : EvalPhrase(rt.Apertura, ctx).Text;
        var chiusura = rt.Chiusura is null ? null : EvalPhrase(rt.Chiusura, ctx).Text;

        var chosen = Select(rt, rng, soloOpzione);
        var sb = new StringBuilder();
        double total = 0;
        // Un separatore con parole ("E guarda caso, ") è un raccordo: due volte nello stesso testo si
        // nota. Quelli di sola punteggiatura possono ripetersi; i raccordi già usati si scartano, finché
        // ne resta qualcuno.
        var usati = new HashSet<string>();
        for (int i = 0; i < chosen.Count; i++)
        {
            if (i > 0)
            {
                var liberi = rt.Separators.Where(s => !usati.Contains(s)).ToList();
                if (liberi.Count == 0) liberi = [.. rt.Separators];
                var sep = liberi[rng.Next(liberi.Count)];
                if (sep.Any(char.IsLetter)) usati.Add(sep);
                sb.Append(sep);
            }
            var (text, score) = EvalPhrase(chosen[i], ctx);
            sb.Append(text);
            total += score;
        }

        var body = sb.ToString();
        if (apertura is not null && body.Length > 0) body = apertura + body;
        if (chiusura is not null) body += chiusura;
        return (body, total);
    }

    // ── Valutazione dell'AST ──
    private sealed class EvalContext
    {
        public readonly Runtime Rt;
        public readonly Random Rng;
        public readonly Dictionary<string, HashSet<string>> Used = new(); // unicità per-chiave nel testo
        public readonly HashSet<string> UsedAny = new(StringComparer.Ordinal); // valori già usati da QUALSIASI lista (es. «Apple» in due tag diversi)
        public readonly Dictionary<string, string> Bound = new();         // variabili `[$chiave]` appuntate (per composizione, anche tra frasi)
        public double Product = 1;                                        // prodotto dei pesi (per frase)
        public int PickCount;

        // Il seed pre-appunta le variabili condivise di una VARIANTE (es. il segno scelto): i relativi
        // `[$chiave]` leggono subito questo valore invece di pescarlo. Come le occorrenze successive di
        // un `[$chiave]`, i valori seed NON concorrono al punteggio (non passano da EvalFlat).
        public EvalContext(Runtime rt, Random rng, IReadOnlyDictionary<string, string>? seed = null)
        {
            Rt = rt;
            Rng = rng;
            if (seed is not null)
                foreach (var (key, value) in seed) Bound[key] = value;
        }
        // Reset solo degli accumulatori di punteggio (per-frase). Used e Bound NO: l'unicità e le
        // variabili condivise valgono per l'intera composizione (apertura, chiusura e tutte le frasi).
        public void ResetAccumulator() { Product = 1; PickCount = 0; }
    }

    private static (string Text, double Score) EvalPhrase(Phrase phrase, EvalContext ctx)
    {
        ctx.ResetAccumulator();
        var sb = new StringBuilder();
        foreach (var part in phrase.Parts) sb.Append(EvalPart(part, ctx));
        // peso = base + prodotto degli elementi pescati (0 se la frase non ne ha sostituito nessuno).
        return (sb.ToString(), phrase.Score + (ctx.PickCount > 0 ? ctx.Product : 0));
    }

    private static string EvalPart(Part part, EvalContext ctx)
    {
        switch (part)
        {
            case Lit lit:
                return lit.Text;
            // Variabile condivisa `[$chiave]`: alla prima occorrenza risolve come uno slot normale
            // (con punteggio e unicità) e memorizza; alle successive riusa il valore — niente nuovo
            // punteggio né unicità, così l'età/marca/persona resta identica in tutta la composizione.
            case Slot { Bound: true } s:
                if (ctx.Bound.TryGetValue(s.Key, out var cached)) return cached;
                var first = EvalSlotValue(s, ctx);
                ctx.Bound[s.Key] = first;
                return first;
            case Slot s:
                return EvalSlotValue(s, ctx);
            default:
                return "";
        }
    }

    // Valore "grezzo" di uno slot, ignorando il binding (lo gestisce EvalPart).
    private static string EvalSlotValue(Slot s, EvalContext ctx) => s.Kind switch
    {
        // Range ed età producono numeri: non concorrono al punteggio.
        SlotKind.Range or SlotKind.Age => ctx.Rng.Next(s.Lo, s.Hi + 1).ToString(),
        // Innesto: esegue l'altro generatore per intero (contesto suo, unicità sua) e incolla il
        // testo. Come i numeri, non concorre al punteggio. Termina: grafo aciclico validato al boot.
        SlotKind.Innesto => GenerateInnesto(ctx.Rt.RisolviInnesto(s.Key), ctx.Rng),
        // Time (fascia oraria): genera "HH:mm di <locuzione>" (es. "06:30 di mattina"). La Key = locuzione.
        SlotKind.Time => FormatTimeSlot(s.Key, s.Lo, s.Hi, ctx.Rng),
        // DateRange: genera un intervallo di date formattato in italiano.
        SlotKind.DateRange => FormatDateRange(s.Key),
        _ => EvalFlat(s.Key, ctx),
    };

    /// <summary>
    /// Esegue l'innesto risolvendo prima la sua eventuale <see cref="GeneratorVariant"/>, come farebbe
    /// una generazione top-level (vedi <c>GeneratorService.ResolveVariantSeed</c>): un'opzione a caso,
    /// coi suoi Seeds appuntati e la sua chiave passata come <c>soloOpzione</c>. Senza questo, un
    /// generatore innestato le cui frasi del Core usano <see cref="Frase.SoloOpzione"/> (es.
    /// LocaliGenerator, dove OGNI frase è riservata a un'opzione) non avrebbe mai frasi selezionabili
    /// e produrrebbe sempre testo vuoto.
    /// </summary>
    private static string GenerateInnesto(Runtime rt, Random rng)
    {
        if (rt.Variant is not { Options.Count: > 0 } variant) return Generate(rt, rng).Text;

        var option = variant.Options[rng.Next(variant.Options.Count)];
        Dictionary<string, string>? seed = null;
        foreach (var (key, pool) in option.Seeds)
            if (pool.Count > 0) (seed ??= new(StringComparer.OrdinalIgnoreCase))[key] = pool[rng.Next(pool.Count)];

        return Generate(rt, rng, seed, option.Key).Text;
    }

    /// <summary>Genera "HH:mm" nella fascia (Lo=ora_min, Hi=ora_max), con " di &lt;locuzione&gt;" solo
    /// fra l'1 e le 11, dove serve a capire se è notte o mattina ("03:47 di notte"): dalle 12 in poi
    /// l'ora a 24 ore dice già la fascia, e "20:34 di sera" sarebbe ridondante. Il modulo 24 gestisce
    /// il giro di boa della mezzanotte: la sera (19-24) può pescare 24 → reso come 00. Cultura it-IT
    /// condivisa (<see cref="SharedContent.CulturaIt"/>): output stabile a prescindere dalla locale.</summary>
    private static string FormatTimeSlot(string locuzione, int oraMin, int oraMax, Random rng)
    {
        var cult = SharedContent.CulturaIt;
        var ora = rng.Next(oraMin, oraMax + 1) % 24;
        var minuti = rng.Next(0, 60);
        var orario = $"{ora.ToString("00", cult)}:{minuti.ToString("00", cult)}";
        return ora is >= 1 and <= 11 ? $"{orario} di {locuzione}" : orario;
    }

    /// <summary>Ricostruisce il <see cref="SharedContent.DateRangeSlot"/> dalla key codificata da
    /// <c>FraseBuilder</c> (<c>daterange:YYYYMMDD:YYYYMMDD:soloFeriali:saltaFestivi:conGiorno</c>, flag 0/1) e lo
    /// rende in italiano. La key è sempre generata dal nostro codice: un formato inatteso è un bug, non input da tollerare.</summary>
    private static string FormatDateRange(string key)
    {
        var parts = key.Split(':');
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        var start = System.DateTime.ParseExact(parts[1], "yyyyMMdd", inv);
        var end = System.DateTime.ParseExact(parts[2], "yyyyMMdd", inv);
        return new SharedContent.DateRangeSlot(start, end,
            SoloFeriali: parts[3] == "1", SaltaFestivi: parts[4] == "1", ConGiornoSettimana: parts[5] == "1").Formatta();
    }

    private static string EvalFlat(string key, EvalContext ctx)
    {
        var pool = ctx.Rt.FlatLists[key];

        // "Conio" Markov: con probabilità MarkovChaos, inventa una parola nuova invece di pescarla
        // (solo per le flatlist idonee, che hanno una catena). Un coniato NON ha una rarità definita:
        // come i numeri (Range/Età) NON concorre al punteggio, così la "valutazione" finale resta il
        // suo significato originale — la rarità dei soli elementi curati. Parola piana → torna com'è.
        if (ctx.Rt.MarkovChaos > 0 && ctx.Rng.NextDouble() < ctx.Rt.MarkovChaos
            && ctx.Rt.Markov.TryGetValue(key, out var chain) && chain.Coin(ctx.Rng) is { } coined)
            return coined;

        if (!ctx.Used.TryGetValue(key, out var used)) ctx.Used[key] = used = [];
        // Prima scelta: un valore mai uscito nel testo, né da questa lista né da un'altra che lo condivide
        // (due tag che contengono entrambi «Apple»). Se non ce n'è, basta l'unicità per-chiave.
        var available = pool.Where(e => !used.Contains(e.Raw) && !ctx.UsedAny.Contains(e.Raw)).ToList();
        if (available.Count == 0) available = pool.Where(e => !used.Contains(e.Raw)).ToList();
        if (available.Count == 0) { used.Clear(); available = [.. pool]; } // pool esaurito → reset
        var pick = available[ctx.Rng.Next(available.Count)];
        used.Add(pick.Raw);
        ctx.UsedAny.Add(pick.Raw);

        ctx.Product *= pick.Score; ctx.PickCount++;
        var sb = new StringBuilder();
        foreach (var part in pick.Ast.Parts) sb.Append(EvalPart(part, ctx)); // ricorsione sui tag annidati (termina: DAG)
        return sb.ToString();
    }

    private static List<T> Shuffle<T>(IReadOnlyList<T> source, Random rng)
    {
        var list = source.ToList();
        for (int i = list.Count - 1; i > 0; i--)
        {
            int j = rng.Next(i + 1);
            (list[i], list[j]) = (list[j], list[i]);
        }
        return list;
    }
}
