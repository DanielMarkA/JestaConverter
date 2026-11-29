namespace JestaConverter.Core.Models;

public sealed record FormatPair(
    SupportedFormat Source,
    SupportedFormat Target);

public sealed record ConverterInfo
{
    public required string Name { get; init; }

    public required IReadOnlyCollection<SupportedFormat> SupportedFormats { get; init; }

    public required IReadOnlyCollection<FormatPair> SupportedPairs { get; init; }
}
