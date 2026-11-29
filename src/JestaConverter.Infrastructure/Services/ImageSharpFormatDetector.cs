using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats;

namespace JestaConverter.Infrastructure.Services;

public sealed class ImageSharpFormatDetector : IFileFormatDetector
{
    private readonly IConversionService _conversionService;

    public ImageSharpFormatDetector(IConversionService conversionService)
    {
        _conversionService = conversionService;
    }

    public async Task<FileDetectionResult> DetectAsync(
        string filePath,
        string originalFileName,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath))
        {
            return FileDetectionResult.Unsupported("The selected file could not be read.");
        }

        try
        {
            var fileInfo = new FileInfo(filePath);
            if (fileInfo.Length == 0)
            {
                return FileDetectionResult.Unsupported("The selected file could not be read.");
            }

            await using var stream = new FileStream(
                filePath,
                FileMode.Open,
                FileAccess.Read,
                FileShare.Read,
                bufferSize: 4096,
                options: FileOptions.Asynchronous | FileOptions.SequentialScan);

            ImageInfo? imageInfo = await Image.IdentifyAsync(stream, cancellationToken);
            IImageFormat? imageFormat = imageInfo?.Metadata.DecodedImageFormat;
            if (imageInfo is null || imageFormat is null)
            {
                return FileDetectionResult.Unsupported("This file format is not supported.");
            }

            string normalizedId = NormalizeFormatId(imageFormat.Name);
            SupportedFormat? matchedFormat = _conversionService
                .GetSupportedFormats()
                .FirstOrDefault(format =>
                    string.Equals(format.Id, normalizedId, StringComparison.OrdinalIgnoreCase));

            if (matchedFormat is null)
            {
                return FileDetectionResult.Unsupported("This file format is not supported.");
            }

            return FileDetectionResult.Supported(matchedFormat, imageInfo.Width, imageInfo.Height);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (UnknownImageFormatException)
        {
            return FileDetectionResult.Unsupported("This file format is not supported.");
        }
        catch (InvalidImageContentException)
        {
            return FileDetectionResult.Unsupported("The selected file could not be read.");
        }
        catch (IOException)
        {
            return FileDetectionResult.Unsupported("The selected file could not be read.");
        }
    }

    private static string NormalizeFormatId(string imageSharpName)
    {
        return imageSharpName.ToLowerInvariant() switch
        {
            "jpg" or "jpeg" => "jpeg",
            "png" => "png",
            "webp" => "webp",
            "bmp" => "bmp",
            var other => other
        };
    }
}
