namespace Backend.Models;

/// <summary>I nomi generati per una partita di Burocrazia, tutti con l'articolo davanti e la minuscola iniziale.</summary>
/// <param name="Permessi">Le pratiche fra cui scegliere all'inizio.</param>
/// <param name="Moduli">Il modulo che pretende ogni ufficio, nell'ordine in cui il gioco li numera.</param>
public sealed record ModulisticaDto(IReadOnlyList<string> Permessi, IReadOnlyList<string> Moduli);
