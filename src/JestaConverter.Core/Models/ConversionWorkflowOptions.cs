namespace JestaConverter.Core.Models;

public sealed record ConversionWorkflowOptions
{
    public const long DefaultMaxUploadFileSizeBytes = 50L * 1024 * 1024; // 50 MB
    public const long DefaultMaxOutputFileSizeBytes = 100L * 1024 * 1024; // 100 MB
    public const int DefaultMaxImageDimension = 16_384; // 16,384 px max width or height
    public const long DefaultMaxImagePixelCount = 100_000_000L; // 100 MP
    public const int DefaultConversionTimeoutSeconds = 60;
    public const int DefaultMaxConcurrentConversions = 4;
    public const int DefaultMaxHistoryEntries = 100;
    public const int DefaultStaleSessionMaxAgeMinutes = 60;

    public long MaxUploadFileSizeBytes { get; init; } = DefaultMaxUploadFileSizeBytes;

    public long MaxOutputFileSizeBytes { get; init; } = DefaultMaxOutputFileSizeBytes;

    public int MaxImageDimension { get; init; } = DefaultMaxImageDimension;

    public long MaxImagePixelCount { get; init; } = DefaultMaxImagePixelCount;

    public TimeSpan ConversionTimeout { get; init; } = TimeSpan.FromSeconds(DefaultConversionTimeoutSeconds);

    public int MaxConcurrentConversions { get; init; } = DefaultMaxConcurrentConversions;

    public int MaxHistoryEntries { get; init; } = DefaultMaxHistoryEntries;

    public TimeSpan StaleSessionMaxAge { get; init; } = TimeSpan.FromMinutes(DefaultStaleSessionMaxAgeMinutes);

    public string? TemporaryStorageRootPath { get; init; }

    public void Validate()
    {
        if (MaxUploadFileSizeBytes <= 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(MaxUploadFileSizeBytes),
                MaxUploadFileSizeBytes,
                "MaxUploadFileSizeBytes must be greater than zero.");
        }

        if (MaxOutputFileSizeBytes <= 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(MaxOutputFileSizeBytes),
                MaxOutputFileSizeBytes,
                "MaxOutputFileSizeBytes must be greater than zero.");
        }

        if (MaxImageDimension <= 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(MaxImageDimension),
                MaxImageDimension,
                "MaxImageDimension must be greater than zero.");
        }

        if (MaxImagePixelCount <= 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(MaxImagePixelCount),
                MaxImagePixelCount,
                "MaxImagePixelCount must be greater than zero.");
        }

        if (ConversionTimeout <= TimeSpan.Zero)
        {
            throw new ArgumentOutOfRangeException(
                nameof(ConversionTimeout),
                ConversionTimeout,
                "ConversionTimeout must be greater than zero.");
        }

        if (MaxConcurrentConversions <= 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(MaxConcurrentConversions),
                MaxConcurrentConversions,
                "MaxConcurrentConversions must be greater than zero.");
        }

        if (MaxHistoryEntries <= 0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(MaxHistoryEntries),
                MaxHistoryEntries,
                "MaxHistoryEntries must be greater than zero.");
        }

        if (StaleSessionMaxAge < TimeSpan.Zero)
        {
            throw new ArgumentOutOfRangeException(
                nameof(StaleSessionMaxAge),
                StaleSessionMaxAge,
                "StaleSessionMaxAge cannot be negative.");
        }
    }
}
