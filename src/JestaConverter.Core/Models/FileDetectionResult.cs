namespace JestaConverter.Core.Models;

public sealed record FileDetectionResult
{
    public bool IsSupported { get; init; }

    public SupportedFormat? DetectedFormat { get; init; }

    public int? Width { get; init; }

    public int? Height { get; init; }

    public string? ErrorMessage { get; init; }

    public static FileDetectionResult Supported(
        SupportedFormat format,
        int? width = null,
        int? height = null) =>
        new()
        {
            IsSupported = true,
            DetectedFormat = format,
            Width = width,
            Height = height
        };

    public static FileDetectionResult Unsupported(string errorMessage) =>
        new()
        {
            IsSupported = false,
            ErrorMessage = errorMessage
        };
}
