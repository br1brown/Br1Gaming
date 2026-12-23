using Backend.Generators;
using Backend.Generators.Catalog;
using Backend.Generators.Grammar;
using Backend.Models;

namespace Backend.Services;

/// <summary>
/// I nomi dei permessi e dei moduli per una partita di Burocrazia, dal generatore nascosto
/// <see cref="ModulisticaGenerator"/>. Stesso schema di <see cref="AcquirentiFeed"/>: la grammatica si compila una volta.
/// </summary>
public sealed class ModulisticaFeed
{
    /// <summary>Le pratiche fra cui si sceglie all'inizio.</summary>
    private const int Permessi = 2;

    /// <summary>Un documento su quanti ha una crepa: gli altri sono credibili, ed è quello che la fa notare.</summary>
    private const int UnaCrepaSu = 3;

    private readonly Runtime _runtime;

    /// <summary>Compila la grammatica del generatore nascosto.</summary>
    public ModulisticaFeed()
    {
        // resolve/risolviInnesto: mai invocati — ModulisticaGenerator non usa ComposeWith né Genera(...).
        _runtime = RuntimeBuilder.Build(
            new ModulisticaGenerator(),
            slug => throw new InvalidOperationException($"ModulisticaGenerator non usa ComposeWith (slug richiesto: {slug})"),
            slug => throw new InvalidOperationException($"ModulisticaGenerator non usa Genera(...) (slug richiesto: {slug})"));
    }

    /// <summary>Quanto serve a una partita: i permessi fra cui scegliere, diversi fra loro, e un modulo per ufficio.</summary>
    public ModulisticaDto PerUnaPartita()
    {
        var permessi = new HashSet<string>();
        while (permessi.Count < Permessi) permessi.Add(Nome(ModulisticaGenerator.Permesso));
        return new ModulisticaDto([.. permessi], [.. ModulisticaGenerator.Uffici.Select(Modulo)]);
    }

    private string Modulo(string ufficio) =>
        Nome(Random.Shared.Next(UnaCrepaSu) == 0 ? ModulisticaGenerator.Crepa(ufficio) : ufficio);

    private string Nome(string opzione)
    {
        var (text, _) = Composer.Generate(_runtime, Random.Shared, opzioni: new HashSet<string>(StringComparer.OrdinalIgnoreCase) { opzione });
        // La rifinitura mette la maiuscola a inizio testo: qui il nome finisce in mezzo a una frase.
        var nome = GeneratorService.ArmonizzaTesto(text).TrimEnd('.');
        return char.ToLowerInvariant(nome[0]) + nome[1..];
    }
}
