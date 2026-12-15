using System.Globalization;
using System.Net.Mail;
using System.Text.Json;
using System.Text.RegularExpressions;
using Backend.Engine;
using Backend.Engine.Localization;
using Backend.Models;
using Backend.Models.Configuration;
using Backend.Models.Identity;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace Backend.Identity;

/// <summary>Seam per la sorgente dell'identità del sito: il default file-based basta nella maggior parte dei casi, un progetto con dati in DB/API registra la propria implementazione in DI.</summary>
public interface IIdentityStore
{
    /// <summary>Identità del sito nella lingua richiesta, o null se non configurata. <c>GET /identity</c> la serve solo con una mail del
    /// titolare (<see cref="IdentityContacts.HasEmail"/>): null o senza mail risponde <see cref="Backend.Models.IdentityContactMissingException"/>.</summary>
    Task<SiteIdentity?> GetIdentityAsync(string language, CancellationToken cancellationToken = default);
}

/// <summary>Implementazione di default di <see cref="IIdentityStore"/>: legge <c>data/identity.json</c>; file assente ⇒ null passato a
/// <see cref="ComposeIdentityAsync"/>, che può costruire l'identità da altre fonti (il requisito della mail lo controlla <c>GET /identity</c>).</summary>
public partial class FileIdentityStore : IIdentityStore
{
    private readonly DataFileReader _files;
    private readonly IMemoryCache _cache;
    private readonly IReadOnlySet<string> _supportedLanguages;
    private readonly string _defaultLanguage;

    /// <summary>L'identità letta e validata per lingua, prima di <see cref="ComposeIdentityAsync"/>: come JSON, così ogni richiesta ne riceve
    /// una copia sua da comporre senza toccare quella in cache. <c>null</c> = nessuna identità nel file. <see cref="Source"/> è il testo
    /// del file da cui viene: se la cache dei file lo rilegge (<see cref="DataFileReader.Forget"/>), la validazione si rifà.</summary>
    private sealed record ValidatedIdentity(string? Source, string? Json);

    /// <inheritdoc cref="FileIdentityStore"/>
    public FileIdentityStore(IWebHostEnvironment env, IOptions<LocalizationOptions> localizationOptions, IMemoryCache cache)
    {
        _cache = cache;
        _files = new DataFileReader(env, cache);

        var loc = localizationOptions.Value;
        _supportedLanguages = EngineCultures.Supported(loc).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        _defaultLanguage = EngineCultures.Default(loc).Name;
    }

    /// <inheritdoc />
    public async Task<SiteIdentity?> GetIdentityAsync(string language, CancellationToken cancellationToken = default)
    {
        // Risoluzione della lingua e validazione una volta per lingua e per testo del file, non a ogni GET /identity: la voce vale
        // finché il testo in cache è lo stesso oggetto. Un file malformato lancia e non entra in cache: risponde 500 a ogni
        // richiesta finché non lo si corregge.
        string? source;
        try
        {
            source = await _files.ReadAsync("identity", cancellationToken);
        }
        catch (NotFoundException)
        {
            // Non è un errore: il compose hook può comunque costruire l'identità da altre fonti.
            source = null;
        }

        var key = $"engine-identity:{language}";
        if (!_cache.TryGetValue(key, out ValidatedIdentity? validated) || !ReferenceEquals(validated!.Source, source))
        {
            var identity = source is null ? null : Validate(source, language);
            validated = new ValidatedIdentity(source, identity is null ? null : JsonSerializer.Serialize(identity, EngineJson.Web));
            _cache.Set(key, validated, TimeSpan.FromHours(1));
        }
        var copy = validated.Json is { } json ? JsonSerializer.Deserialize<SiteIdentity>(json, EngineJson.Web) : null;
        return await ComposeIdentityAsync(copy, language, cancellationToken);
    }

    private SiteIdentity? Validate(string json, string language)
    {
        SiteIdentity? identity;
        try
        {
            identity = LocalizedJson.Resolve<SiteIdentity>(json, language, _defaultLanguage, _supportedLanguages);
        }
        catch (DecodingException)
        {
            // Un file senza valori è un'identità vuota, come un file assente: non tutti i siti hanno tutto.
            return null;
        }

        // Fail-fast sui dati presenti-ma-malformati (identity.json è config committata): un campo
        // assente resta assente, solo un valore presente e sbagliato lancia (risale a GET /identity,
        // 500 loggato). Gli URL social li valida già SocialLinkJsonConverter in deserialize.
        if (identity.Contatti is { } contatti)
        {
            contatti.Email = ValidEmail(contatti.Email);
            contatti.Pec = ValidEmail(contatti.Pec);
            contatti.Telefono = ValidPhone(contatti.Telefono);
        }
        if (identity.SedeLegale is { } sedeLegale)
            sedeLegale.Nazione = ValidCountry(sedeLegale.Nazione);
        if (identity.SedeOperativa is { } sedeOperativa)
            sedeOperativa.Nazione = ValidCountry(sedeOperativa.Nazione);
        identity.Currency = ValidCurrency(identity.Currency);
        if (identity.TitolareDelTrattamento is { } titolare)
            titolare.Email = ValidEmail(titolare.Email);
        if (identity.ResponsabileProtezioneDati is { } dpo)
            dpo.Email = ValidEmail(dpo.Email);

        // JsonStringEnumConverter accetta stringhe numeriche ("8") senza validare il range: un
        // giorno impossibile scivolerebbe come (DayOfWeek)8 (i nomi errati li coglie già lui).
        if (identity.OpeningHours is { } hours)
            foreach (var h in hours)
                if (!Enum.IsDefined(h.Day))
                    throw new JsonException(
                        $"identity.json: giorno orari non valido: '{(int)h.Day}' (atteso un giorno della settimana, es. \"Monday\").");
        return identity;
    }

    /// <summary>Punto di estensione (default: passthrough) per fondere nel modello letto da file parti prese da altre fonti, senza reimplementare la lettura.</summary>
    protected virtual Task<SiteIdentity?> ComposeIdentityAsync(SiteIdentity? identity, string language, CancellationToken cancellationToken)
        => Task.FromResult(identity);

    /// <summary>Email trimmata se ben formata (<see cref="IdentityContacts.IsEmail"/>); assente ⇒ null, malformata ⇒ lancia (fail-fast).</summary>
    protected static string? ValidEmail(string? raw)
    {
        var s = raw?.Trim();
        if (string.IsNullOrEmpty(s)) return null;
        if (!IdentityContacts.IsEmail(s))
            throw new JsonException($"identity.json: email/PEC malformata: '{s}'.");
        return s;
    }

    /// <summary>Paese se codice ISO 3166-1 alpha-2 valido (<see cref="RegionInfo"/>); assente ⇒ null, non valido (es. "Italia") ⇒ lancia.</summary>
    protected static string? ValidCountry(string? raw)
    {
        var s = raw?.Trim();
        if (string.IsNullOrEmpty(s)) return null;
        // RegionInfo accetta anche un nome di cultura ("it-IT"): il codice è di due lettere e basta.
        try { if (s.Length != 2) throw new ArgumentException(null, nameof(raw)); _ = new RegionInfo(s); }
        catch (ArgumentException)
        {
            throw new JsonException(
                $"identity.json: 'nazione' non è un codice ISO 3166-1 alpha-2 valido: '{s}'. Usa il codice (es. \"IT\"), non il nome.");
        }
        return s;
    }

    /// <summary>Insieme dei codici valuta ISO 4217 noti al framework, ricavati da
    /// <see cref="RegionInfo.ISOCurrencySymbol"/> su tutte le culture specifiche (nessuna lista a mano).</summary>
    private static readonly HashSet<string> IsoCurrencies = CultureInfo
        .GetCultures(CultureTypes.SpecificCultures)
        .Select(c => { try { return new RegionInfo(c.Name).ISOCurrencySymbol; } catch { return null; } })
        .Where(x => !string.IsNullOrEmpty(x))
        .Select(x => x!)
        .ToHashSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>Valuta canonica (uppercase) se codice ISO 4217 noto; assente ⇒ null, non valido (es. "Euro") ⇒ lancia invece di ripiegare in silenzio su EUR.</summary>
    protected static string? ValidCurrency(string? raw)
    {
        var s = raw?.Trim();
        if (string.IsNullOrEmpty(s)) return null;
        if (!IsoCurrencies.Contains(s))
            throw new JsonException(
                $"identity.json: 'currency' non è un codice ISO 4217 valido: '{s}'. Usa il codice (es. \"EUR\"), non il nome.");
        return s.ToUpperInvariant();
    }

    /// <summary>Solo cifre e separatori visivi di un numero (spazi, <c>+ / - . ( )</c>): niente lettere/testo/markup nella stringa resa nel footer.</summary>
    [GeneratedRegex(@"^[+\d\s/().\-]+$")]
    private static partial Regex PhoneShape();

    /// <summary>Ridotto a cifre + eventuale <c>+</c> (la forma dell'href <c>tel:</c>), deve restare UN solo numero E.164-plausibile.</summary>
    [GeneratedRegex(@"^\+?\d{6,15}$")]
    private static partial Regex SingleNumber();

    /// <summary>Tutto ciò che non è cifra o <c>+</c>: tolto per ottenere la forma dell'href <c>tel:</c>.</summary>
    [GeneratedRegex(@"[^\d+]")]
    private static partial Regex NonDialChars();

    /// <summary>Numero valido sia come link <c>tel:</c> che come testo (<see cref="PhoneShape"/> + <see cref="SingleNumber"/>); assente ⇒ null, anomalo (testo estraneo, due numeri) ⇒ lancia.</summary>
    protected static string? ValidPhone(string? raw)
    {
        var s = raw?.Trim();
        if (string.IsNullOrEmpty(s)) return null;
        if (!PhoneShape().IsMatch(s))
            throw new JsonException(
                $"identity.json: telefono con caratteri non ammessi: '{s}' (solo cifre, spazi, '+' e i separatori / - . ( )).");
        var dial = NonDialChars().Replace(s, "");
        if (!SingleNumber().IsMatch(dial))
            throw new JsonException(
                $"identity.json: telefono non valido come numero singolo: '{s}' (serve un solo numero; spazi e '/' vanno bene, ma non due numeri).");
        return s;
    }
}

/// <summary>Il requisito dell'identità servita da <c>GET /identity</c>: almeno una mail del titolare. Controllato una volta, sull'identità
/// già composta (dopo <c>ComposeIdentityAsync</c> o dallo <see cref="IIdentityStore"/> del progetto), qualunque sia la fonte.</summary>
public static class IdentityContacts
{
    /// <summary>Un indirizzo nudo (<c>nome@dominio.tld</c>): accettato da <see cref="MailAddress"/>, senza nome visualizzato né
    /// <c>&lt;…&gt;</c> (la forma «Nome &lt;a@b.it&gt;», che <see cref="MailAddress"/> accetta, non va in un link <c>mailto:</c>), e
    /// con un punto nel dominio: un indirizzo raggiungibile da chi legge, non <c>admin@localhost</c>.</summary>
    public static bool IsEmail(string? value) =>
        value is { Length: > 0 } s
        && MailAddress.TryCreate(s, out var address)
        && address.Address == s
        && address.Host.Contains('.') && !address.Host.StartsWith('.') && !address.Host.EndsWith('.');

    /// <summary>True se l'identità ha la mail generale o la PEC del titolare valida: i recapiti a cui le pagine legali rimandano.</summary>
    public static bool HasEmail(SiteIdentity? identity) =>
        IsEmail(identity?.Contatti?.Email?.Trim()) || IsEmail(identity?.Contatti?.Pec?.Trim());
}

/// <summary>Registrazione DI del sottosistema identità del template.</summary>
public static class IdentityExtensions
{
    /// <summary>Registra la sorgente file-based di default con <c>TryAddSingleton</c>: un progetto figlio può sostituirla registrando la propria <see cref="IIdentityStore"/>.</summary>
    public static IServiceCollection AddTemplateIdentity(this IServiceCollection services)
    {
        services.TryAddSingleton<IIdentityStore, FileIdentityStore>();
        // Il lettore dei file di data/ (testo in cache), per gli store di progetto che leggono lì i loro JSON.
        services.AddMemoryCache();
        services.TryAddSingleton<DataFileReader>();
        return services;
    }
}
