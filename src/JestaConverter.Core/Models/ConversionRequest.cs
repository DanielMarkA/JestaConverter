
namespace JestaConverter.Core.Models;

public sealed record ConversionRequest
{
    public Guid Id { get; init; } = Guid.NewGuid();

    public required string SourceFilePath { get; init; }
    public required string SourceFileName { get; init; }
    public required string OutputFilePath { get; init; }
    public long? SourceFileSizeBytes { get; init; }

    public required SupportedFormat SourceFormat { get; init; }
    public required SupportedFormat TargetFormat { get; init; }

    public DateTimeOffset CreatedAtUtc { get; init; } =
        DateTimeOffset.UtcNow;
}
