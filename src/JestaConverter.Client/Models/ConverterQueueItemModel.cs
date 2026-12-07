using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Models;

/// <summary>
/// Processing lifecycle state for a single queued file in the converter workbench.
/// </summary>
public enum QueueItemStatus
{
    Inspecting,
    Queued,
    Converting,
    Completed,
    Failed,
    Cancelled
}

/// <summary>
/// Mutable UI state model for a staged file in the Blazor converter workbench queue.
/// </summary>
public sealed class ConverterQueueItemModel
{
    public ConverterQueueItemModel(ClientStagedFile stagedFile, ConversionCategory category)
    {
        ArgumentNullException.ThrowIfNull(stagedFile);

        Id = Guid.NewGuid();
        HandleId = stagedFile.HandleId;
        FileName = stagedFile.Name;
        SizeBytes = stagedFile.SizeBytes;
        MimeType = stagedFile.MimeType;
        Category = category;
        Status = QueueItemStatus.Inspecting;
    }

    public Guid Id { get; }
    public string HandleId { get; }
    public string FileName { get; }
    public long SizeBytes { get; }
    public string MimeType { get; }
    public ConversionCategory Category { get; }

    public QueueItemStatus Status { get; set; }
    public ClientFileInspectionResult? Inspection { get; set; }
    public string SourceFormatId { get; set; } = string.Empty;
    public string SourceFormatDisplayName { get; set; } = string.Empty;
    public int? SourceWidth { get; set; }
    public int? SourceHeight { get; set; }

    public IReadOnlyList<ClientFormatDescriptor> CompatibleTargets { get; set; } = [];
    public ClientFormatDescriptor? TargetFormat { get; set; }
    public bool HasCustomTarget { get; set; }

    public string? PreviewUrl { get; set; }
    public ClientConversionOutput? Output { get; set; }

    public string? ErrorMessage { get; set; }
    public string? ErrorHint { get; set; }
    public string? HistoryWarning { get; set; }
    public bool HistorySaved { get; set; }

    public CancellationTokenSource? ActiveCts { get; set; }

    public bool IsBusy => Status is QueueItemStatus.Inspecting or QueueItemStatus.Converting;

    public bool SupportsImagePreview =>
        Category == ConversionCategory.Image ||
        (Category == ConversionCategory.Document &&
         (string.Equals(SourceFormatId, "png", StringComparison.OrdinalIgnoreCase) ||
          string.Equals(SourceFormatId, "jpeg", StringComparison.OrdinalIgnoreCase)));

    public bool IsSameFormatTarget =>
        TargetFormat is not null &&
        string.Equals(TargetFormat.Id, SourceFormatId, StringComparison.OrdinalIgnoreCase);

    public long TotalOutputBytes =>
        Output is null
            ? 0
            : Output.SizeBytes + Output.ExtraOutputs.Sum(extra => extra.SizeBytes);

    public int OutputCount =>
        Output is null ? 0 : 1 + Output.ExtraOutputs.Count;

    public string FileExtensionLabel
    {
        get
        {
            if (!string.IsNullOrWhiteSpace(SourceFormatDisplayName))
            {
                return SourceFormatDisplayName;
            }

            var ext = Path.GetExtension(FileName);
            return string.IsNullOrWhiteSpace(ext) ? "FILE" : ext.TrimStart('.').ToUpperInvariant();
        }
    }

    public string? InspectionSummary
    {
        get
        {
            if (Inspection is null)
            {
                return null;
            }

            if (SourceWidth is > 0 && SourceHeight is > 0)
            {
                return $"{SourceWidth.Value} × {SourceHeight.Value} px";
            }

            if (Inspection.RowCount is not null && Inspection.ColumnCount is not null)
            {
                var sheetPrefix = !string.IsNullOrWhiteSpace(Inspection.ActiveSheet)
                    ? $"{Inspection.ActiveSheet} · "
                    : string.Empty;
                return $"{sheetPrefix}{Inspection.RowCount.Value:N0} rows × {Inspection.ColumnCount.Value} cols";
            }

            if (Inspection.PageCount is > 0)
            {
                return $"{Inspection.PageCount.Value} {(Inspection.PageCount.Value == 1 ? "page" : "pages")}";
            }

            if (Inspection.WordCount is not null)
            {
                return $"{Inspection.WordCount.Value:N0} {(Inspection.WordCount.Value == 1 ? "word" : "words")}";
            }

            return null;
        }
    }

    /// <summary>
    /// Clears conversion output and resets status back to <see cref="QueueItemStatus.Queued"/>
    /// when inspection succeeded and a conversion option changes.
    /// </summary>
    public void ResetOutputToQueued()
    {
        Output = null;
        ErrorMessage = null;
        ErrorHint = null;
        HistoryWarning = null;
        HistorySaved = false;

        if (!string.IsNullOrWhiteSpace(SourceFormatId))
        {
            Status = QueueItemStatus.Queued;
        }
    }
}
