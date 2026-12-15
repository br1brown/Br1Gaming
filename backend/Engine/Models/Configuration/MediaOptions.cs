using System.ComponentModel.DataAnnotations;
namespace Backend.Models.Configuration;

/// <summary>
/// Configurazione per-progetto del ridimensionamento immagini e della sua cache. Letta da <c>Media</c> in
/// <c>global-settings.json</c>. Le dimensioni richiedibili non sono qui: whitelist fissa
/// dell'Engine, vedi <c>AllowedWebOptSizes</c> in <c>EngineBlobController.cs</c>.
/// </summary>
public class MediaOptions
{
    /// <summary>Qualità WebP (1-100) della variante web-ottimizzata, per ogni dimensione.</summary>
    [Range(1, 100)]
    public int WebOptQuality { get; set; } = 85;

    /// <summary>Tetto in MB della cache in memoria delle varianti già calcolate: oltre, le meno usate escono. Come ogni chiave di
    /// configurazione si può dare anche da variabile d'ambiente (<c>Media__WebOptCacheMaxMb</c>).</summary>
    [Range(1, int.MaxValue)]
    public int WebOptCacheMaxMb { get; set; } = 500;
}
