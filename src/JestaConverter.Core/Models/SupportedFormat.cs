
using JestaConverter.Core.Enums;

namespace JestaConverter.Core.Models;

public sealed record SupportedFormat
{
    public required string Id { get; init; }

    public required string DisplayName { get; init; }

    public required string Extension { get; init; }

    public required string MimeType { get; init; }

    public required ConversionCategory Category { get; init; }
}
