
using JestaConverter.Core.Enums;

namespace JestaConverter.Core.Models;

public sealed record ConversionResult
{
    public required Guid RequestId { get; init; }

    public required ConversionStatus Status { get; init; }

    public string? OutputFilePath { get; init; }

    public string? OutputFileName { get; init; }

    public long? OutputFileSizeBytes { get; init; }

    public ConversionErrorCode ErrorCode { get; init; } = ConversionErrorCode.None;

    public string? ErrorMessage { get; init; }

    public DateTimeOffset StartedAtUtc { get; init; }

    public DateTimeOffset? CompletedAtUtc { get; init; }

    public bool IsSuccess =>
        Status == ConversionStatus.Completed;

    public TimeSpan? Duration =>
        CompletedAtUtc.HasValue
            ? CompletedAtUtc.Value - StartedAtUtc
            : null;
}
