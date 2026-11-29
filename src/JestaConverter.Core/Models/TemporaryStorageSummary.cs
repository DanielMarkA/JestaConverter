namespace JestaConverter.Core.Models;

public sealed record TemporaryStorageSummary
{
    public int InputFileCount { get; init; }

    public int OutputFileCount { get; init; }

    public long TotalSizeBytes { get; init; }

    public int TotalFileCount => InputFileCount + OutputFileCount;
}
