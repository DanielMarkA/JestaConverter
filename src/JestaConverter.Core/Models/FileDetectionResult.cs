namespace JestaConverter.Core.Models;

public sealed record FileDetectionResult
{
    public bool IsSupported { get; init; }

    public SupportedFormat? DetectedFormat { get; init; }

    public string? ErrorMessage { get; init; }

    public static FileDetectionResult Supported(SupportedFormat format) =>
        new()
        {
            IsSupported = true,
            DetectedFormat = format
        };

    public static FileDetectionResult Unsupported(string errorMessage) =>
        new()
        {
            IsSupported = false,
            ErrorMessage = errorMessage
        };
}
