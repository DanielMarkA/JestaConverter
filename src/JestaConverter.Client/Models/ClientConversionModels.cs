namespace JestaConverter.Client.Models;

/// <summary>
/// Lightweight metadata for a browser <c>File</c> staged in JavaScript memory via handle reference.
/// </summary>
public sealed record ClientStagedFile
{
    public string HandleId { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public long SizeBytes { get; init; }
    public string MimeType { get; init; } = string.Empty;
    public long LastModifiedMs { get; init; }
}

/// <summary>
/// Pre-conversion inspection metadata returned by the local image, spreadsheet, or document worker.
/// </summary>
public sealed record ClientFileInspectionResult
{
    public string? FormatId { get; init; }
    public string? DisplayName { get; init; }
    public int? Width { get; init; }
    public int? Height { get; init; }
    public int? RowCount { get; init; }
    public int? ColumnCount { get; init; }
    public IReadOnlyList<string>? Sheets { get; init; }
    public string? ActiveSheet { get; init; }
    public IReadOnlyList<IReadOnlyList<string>>? PreviewRows { get; init; }
    public int? PageCount { get; init; }
    public int? WordCount { get; init; }
    public string? PreviewText { get; init; }
}

/// <summary>
/// Optional image resize dimensions passed to the ImageMagick WASM worker.
/// </summary>
public sealed record ClientResizeOptions
{
    public int? Width { get; init; }
    public int? Height { get; init; }
}

/// <summary>
/// Conversion options covering image, spreadsheet, and document browser workers.
/// </summary>
public sealed record ClientConversionOptions
{
    public int? Quality { get; init; }
    public ClientResizeOptions? Resize { get; init; }
    public bool StripMetadata { get; init; }
    public string? SheetName { get; init; }
    public bool FirstRowHeaders { get; init; } = true;
    public bool PrettyJson { get; init; } = true;
    public string? OutputSheetName { get; init; }
    public string PageSize { get; init; } = "a4";
    public int Scale { get; init; } = 2;
}

/// <summary>
/// Metadata for an additional page output when multi-page PDF rendering falls back to individual files.
/// </summary>
public sealed record ClientExtraOutput
{
    public string OutputId { get; init; } = string.Empty;
    public string FileName { get; init; } = string.Empty;
    public string MimeType { get; init; } = string.Empty;
    public long SizeBytes { get; init; }
    public int? Width { get; init; }
    public int? Height { get; init; }
    public int? PageNumber { get; init; }
}

/// <summary>
/// Metadata for a converted output <c>Blob</c> held in JavaScript memory by <see cref="OutputId"/>.
/// </summary>
public sealed record ClientConversionOutput
{
    public string OutputId { get; init; } = string.Empty;
    public string FileName { get; init; } = string.Empty;
    public string MimeType { get; init; } = string.Empty;
    public long SizeBytes { get; init; }
    public double DurationMs { get; init; }
    public int? Width { get; init; }
    public int? Height { get; init; }
    public int? RowCount { get; init; }
    public int? ColumnCount { get; init; }
    public int? PageCount { get; init; }
    public string? PackagingNotice { get; init; }
    public IReadOnlyList<ClientExtraOutput> ExtraOutputs { get; init; } = [];
}

/// <summary>
/// Result of packaging multiple converted outputs into a browser-generated ZIP archive.
/// </summary>
public sealed record ClientBatchZipResult
{
    public string? OutputId { get; init; }
    public string? FileName { get; init; }
    public long? SizeBytes { get; init; }
    public string? Notice { get; init; }
}
