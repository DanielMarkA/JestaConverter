using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Models;

/// <summary>
/// Represents a conversion entry stored in the browser's IndexedDB history store.
/// </summary>
public sealed record ClientHistoryEntry
{
    public string Id { get; init; } = string.Empty;
    public long CreatedAtMs { get; init; }
    public DateTimeOffset CreatedAt => DateTimeOffset.FromUnixTimeMilliseconds(CreatedAtMs);
    public ConversionCategory? Category { get; init; }
    public string SourceFileName { get; init; } = string.Empty;
    public string SourceFormatId { get; init; } = string.Empty;
    public string SourceFormatName { get; init; } = string.Empty;
    public string TargetFormatId { get; init; } = string.Empty;
    public string TargetFormatName { get; init; } = string.Empty;
    public int Width { get; init; }
    public int Height { get; init; }
    public long? SourceSizeBytes { get; init; }
    public long? OutputSizeBytes { get; init; }
    public string? OutputFileName { get; init; }
    public double? DurationMs { get; init; }
    public ConversionStatus Status { get; init; }
    public string? ErrorMessage { get; init; }
    public bool HasOutputBlob { get; init; }
}

/// <summary>
/// Request payload for persisting a conversion entry (and optional JS-held output blob) into IndexedDB.
/// </summary>
public sealed record ClientSaveHistoryRequest
{
    public ConversionCategory? Category { get; init; }
    public string SourceFileName { get; init; } = string.Empty;
    public string SourceFormatId { get; init; } = string.Empty;
    public string SourceFormatName { get; init; } = string.Empty;
    public string TargetFormatId { get; init; } = string.Empty;
    public string TargetFormatName { get; init; } = string.Empty;
    public int? Width { get; init; }
    public int? Height { get; init; }
    public long? SourceSizeBytes { get; init; }
    public long? OutputSizeBytes { get; init; }
    public string? OutputFileName { get; init; }
    public double? DurationMs { get; init; }
    public ConversionStatus Status { get; init; } = ConversionStatus.Completed;
    public string? ErrorMessage { get; init; }
    public string? OutputId { get; init; }
}

/// <summary>
/// Summary of local IndexedDB history storage usage and browser quota metrics.
/// </summary>
public sealed record ClientStorageStats
{
    public int EntryCount { get; init; }
    public int MaxEntries { get; init; }
    public int DownloadableCount { get; init; }
    public long TotalOutputBytes { get; init; }
    public long? BrowserUsageBytes { get; init; }
    public long? BrowserQuotaBytes { get; init; }
}
