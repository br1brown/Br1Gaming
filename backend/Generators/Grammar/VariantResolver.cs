namespace Backend.Generators.Grammar;

/// <summary>
/// Le varianti risolte per UNA generazione: i binding da appuntare (una frase per chiave, risolta poi dal
/// <see cref="Composer"/>), le chiavi delle opzioni scelte (per <see cref="Frase.SoloOpzione"/>), le liste
/// sostituite (partenza → arrivo, vedi <see cref="GeneratorVariantOption.Liste"/>) e i separatori, se
/// un'opzione li cambia. <c>Scelte</c> dice quale opzione ha preso ogni variante (chiave della variante →
/// chiave dell'opzione), anche quelle pescate a caso: è ciò che un testo "ricorda" delle sue scelte.
/// </summary>
public sealed record VariantiRisolte(
    Dictionary<string, Frase> Seed,
    HashSet<string> Opzioni,
    Dictionary<string, string> Liste,
    IReadOnlyList<string>? Separatori,
    IReadOnlyDictionary<string, string> Scelte);

/// <summary>
/// Risolve le varianti di un generatore per UNA generazione: per ogni dimensione l'opzione chiesta
/// (o una a caso), i loro Seeds sommati per chiave, le <see cref="GeneratorSeedCombo"/> che combaciano,
/// e infine un valore pescato per chiave. Unico punto usato sia dalla generazione top-level
/// (<c>GeneratorService</c>) sia dagli innesti (<see cref="Composer"/>), così le due strade non divergono.
/// </summary>
public static class VariantResolver
{
    /// <summary>Risolve le varianti: vedi <see cref="VariantiRisolte"/>.</summary>
    /// <param name="varianti">Le dimensioni del generatore.</param>
    /// <param name="combinazioni">I seeds per combinazione di opzioni.</param>
    /// <param name="inputs">Il dizionario d'ingresso: dimensione → opzione chiesta. Assente o sconosciuta = a caso.</param>
    /// <param name="rng">Sorgente casuale.</param>
    public static VariantiRisolte Risolvi(
        IReadOnlyList<GeneratorVariant> varianti, IReadOnlyList<GeneratorSeedCombo> combinazioni,
        IReadOnlyDictionary<string, string>? inputs, Random rng)
    {
        var seed = new Dictionary<string, Frase>(StringComparer.OrdinalIgnoreCase);
        var opzioni = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var scelte = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var pool = new Dictionary<string, List<Frase>>(StringComparer.OrdinalIgnoreCase);
        var liste = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        IReadOnlyList<string>? separatori = null;

        foreach (var variante in varianti)
        {
            if (variante.Options.Count == 0) continue;
            string? chiesta = null;
            inputs?.TryGetValue(variante.Key, out chiesta);
            var opzione = chiesta is null
                ? null
                : variante.Options.FirstOrDefault(o => string.Equals(o.Key, chiesta, StringComparison.OrdinalIgnoreCase));
            opzione ??= variante.Options[rng.Next(variante.Options.Count)];
            scelte[variante.Key] = opzione.Key;
            opzioni.Add(opzione.Key);
            foreach (var (chiave, valori) in opzione.Seeds)
            {
                if (!pool.TryGetValue(chiave, out var lista)) pool[chiave] = lista = [];
                lista.AddRange(valori);
            }
            if (opzione.Liste is not null)
                foreach (var (da, a) in opzione.Liste) liste[da.Key] = a.Key;
            if (opzione.Separatori is { Count: > 0 }) separatori = opzione.Separatori;
        }

        foreach (var combo in combinazioni)
            if (combo.Quando.All(q => scelte.TryGetValue(q.Key, out var scelta)
                                      && string.Equals(scelta, q.Value, StringComparison.OrdinalIgnoreCase)))
                foreach (var (chiave, valori) in combo.Seeds)
                    pool[chiave] = [.. valori];

        foreach (var (chiave, valori) in pool)
            if (valori.Count > 0) seed[chiave] = valori[rng.Next(valori.Count)];

        return new VariantiRisolte(seed, opzioni, liste, separatori, scelte);
    }
}
