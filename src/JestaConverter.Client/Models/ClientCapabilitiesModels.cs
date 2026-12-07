using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Models;

/// <summary>
/// Browser-local processing and safety limits exposed by <c>browser-contracts.js</c>.
/// </summary>
public sealed record ClientLimits
{
    public long MaxFileSizeBytes { get; init; }
    public string MaxFileSizeLabel { get; init; } = "50 MB";
    public long MaxOutputBytes { get; init; }
    public int MaxImageDimension { get; init; }
    public long MaxImagePixels { get; init; }
    public int MaxBatchFiles { get; init; }
    public int MaxHistoryEntries { get; init; }
    public int MaxPdfRenderPages { get; init; }
    public long MaxPdfCanvasPixels { get; init; }
    public long MaxPdfOutputBytes { get; init; }
    public int DefaultQuality { get; init; } = 85;
}

/// <summary>
/// Metadata describing a supported source or target format in a browser conversion category.
/// </summary>
public sealed record ClientFormatDescriptor
{
    public string Id { get; init; } = string.Empty;
    public string DisplayName { get; init; } = string.Empty;
    public string Extension { get; init; } = string.Empty;
    public string MimeType { get; init; } = string.Empty;
    public string Detail { get; init; } = string.Empty;
    public bool Lossy { get; init; }
}

/// <summary>
/// Aggregate capability counts across all browser-local categories.
/// </summary>
public sealed record ClientCapabilitySummary
{
    public int CategoryCount { get; init; }
    public int FormatCount { get; init; }
    public int PairCount { get; init; }
}

/// <summary>
/// Descriptor for a conversion workbench category (Images, Spreadsheets, Documents).
/// </summary>
public sealed record ClientCategoryDescriptor
{
    public string Id { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Title { get; init; } = string.Empty;
    public string Tagline { get; init; } = string.Empty;
    public string Engine { get; init; } = string.Empty;
    public string SourceLabel { get; init; } = string.Empty;
    public string Singular { get; init; } = string.Empty;
    public string Plural { get; init; } = string.Empty;
    public long MaxFileSizeBytes { get; init; }
    public string MaxFileSizeLabel { get; init; } = string.Empty;
    public string Accept { get; init; } = string.Empty;
    public IReadOnlyList<ClientFormatDescriptor> SourceFormats { get; init; } = [];
    public IReadOnlyList<ClientFormatDescriptor> TargetFormats { get; init; } = [];
    public IReadOnlyDictionary<string, IReadOnlyList<string>> CompatibleTargets { get; init; } =
        new Dictionary<string, IReadOnlyList<string>>();
    public IReadOnlyList<string> Utilities { get; init; } = [];

    /// <summary>
    /// Maps the JS category identifier to <see cref="ConversionCategory"/>.
    /// </summary>
    public ConversionCategory Category => Id.ToLowerInvariant() switch
    {
        "image" => ConversionCategory.Image,
        "spreadsheet" => ConversionCategory.Spreadsheet,
        "document" => ConversionCategory.Document,
        _ => ConversionCategory.Other
    };

    /// <summary>
    /// Returns the compatible target format descriptors for the specified source format identifier.
    /// </summary>
    public IReadOnlyList<ClientFormatDescriptor> GetCompatibleTargetFormats(string sourceFormatId)
    {
        if (string.IsNullOrWhiteSpace(sourceFormatId) ||
            !CompatibleTargets.TryGetValue(sourceFormatId, out var allowedIds))
        {
            return [];
        }

        var targetById = TargetFormats.ToDictionary(f => f.Id, StringComparer.OrdinalIgnoreCase);
        var results = new List<ClientFormatDescriptor>(allowedIds.Count);
        foreach (var id in allowedIds)
        {
            if (targetById.TryGetValue(id, out var descriptor))
            {
                results.Add(descriptor);
            }
        }
        return results;
    }
}

/// <summary>
/// Full snapshot of browser conversion limits, category definitions, and supported format pairs.
/// </summary>
public sealed record ClientCapabilitiesSnapshot
{
    public ClientLimits Limits { get; init; } = new();
    public ClientCapabilitySummary Summary { get; init; } = new();
    public IReadOnlyList<ClientCategoryDescriptor> Categories { get; init; } = [];

    /// <summary>
    /// Finds a category descriptor by <see cref="ConversionCategory"/>.
    /// </summary>
    public ClientCategoryDescriptor? GetCategory(ConversionCategory category)
    {
        var id = category switch
        {
            ConversionCategory.Image => "image",
            ConversionCategory.Spreadsheet => "spreadsheet",
            ConversionCategory.Document => "document",
            _ => string.Empty
        };

        return GetCategory(id);
    }

    /// <summary>
    /// Finds a category descriptor by string identifier.
    /// </summary>
    public ClientCategoryDescriptor? GetCategory(string categoryId) =>
        Categories.FirstOrDefault(c => string.Equals(c.Id, categoryId, StringComparison.OrdinalIgnoreCase));
}
