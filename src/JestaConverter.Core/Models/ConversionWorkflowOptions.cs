namespace JestaConverter.Core.Models;

public sealed record ConversionWorkflowOptions
{
    public const long DefaultMaxUploadFileSizeBytes = 50L * 1024 * 1024; // 50 MB

    public long MaxUploadFileSizeBytes { get; init; } = DefaultMaxUploadFileSizeBytes;
}
