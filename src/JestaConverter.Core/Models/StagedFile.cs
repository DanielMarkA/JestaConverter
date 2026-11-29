namespace JestaConverter.Core.Models;

public sealed record StagedFile
{
    public Guid Id { get; init; } = Guid.NewGuid();

    public required string TempFilePath { get; init; }

    public required string OriginalFileName { get; init; }

    public required long FileSizeBytes { get; init; }

    public required SupportedFormat DetectedFormat { get; init; }

    public int? Width { get; init; }

    public int? Height { get; init; }
}
