using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats;

namespace JestaConverter.Infrastructure.Services;

public sealed class ImageSharpFormatDetector : IFileFormatDetector
{
    private readonly IConversionService _conversionService;
    private readonly ConversionWorkflowOptions _options;
    private readonly ILogger<ImageSharpFormatDetector> _logger;

    public ImageSharpFormatDetector(
        IConversionService conversionService,
        ConversionWorkflowOptions? options = null,
        ILogger<ImageSharpFormatDetector>? logger = null)
    {
        _conversionService = conversionService ?? throw new ArgumentNullException(nameof(conversionService));
        _options = options ?? new ConversionWorkflowOptions();
        _logger = logger ?? NullLogger<ImageSharpFormatDetector>.Instance;
    }

    public async Task<FileDetectionResult> DetectAsync(
        string filePath,
        string originalFileName,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath))
        {
            _logger.LogWarning("Format detection skipped because the file path was missing or does not exist.");
            return FileDetectionResult.Unsupported(
                "The selected file could not be read.",
                ConversionErrorCode.StorageUnavailable);
        }

        try
        {
            var fileInfo = new FileInfo(filePath);
            if (fileInfo.Length == 0)
            {
                return FileDetectionResult.Unsupported(
                    "The selected file could not be read.",
                    ConversionErrorCode.EmptyInput);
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
                return FileDetectionResult.Unsupported(
                    "This file format is not supported.",
                    ConversionErrorCode.UnsupportedSourceFormat);
            }

            if (imageInfo.Width <= 0 || imageInfo.Height <= 0)
            {
                _logger.LogWarning(
                    "Detected invalid image dimensions ({Width}x{Height}) during format detection.",
                    imageInfo.Width,
                    imageInfo.Height);

                return FileDetectionResult.Unsupported(
                    "The file appears to be corrupted or is not a valid image.",
                    ConversionErrorCode.InvalidOrMalformedInput);
            }

            long pixelCount = (long)imageInfo.Width * imageInfo.Height;
            if (imageInfo.Width > _options.MaxImageDimension ||
                imageInfo.Height > _options.MaxImageDimension ||
                pixelCount > _options.MaxImagePixelCount)
            {
                _logger.LogWarning(
                    "Rejected image exceeding dimension limits: {Width}x{Height} ({PixelCount} px). Limits: {MaxDimension}px / {MaxPixelCount} px.",
                    imageInfo.Width,
                    imageInfo.Height,
                    pixelCount,
                    _options.MaxImageDimension,
                    _options.MaxImagePixelCount);

                return FileDetectionResult.Unsupported(
                    $"Image dimensions exceed the maximum allowed limit ({_options.MaxImageDimension:N0}px per side / {_options.MaxImagePixelCount / 1_000_000:N0} MP).",
                    ConversionErrorCode.ImageDimensionsExceeded);
            }

            string normalizedId = NormalizeFormatId(imageFormat.Name);
            SupportedFormat? matchedFormat = _conversionService
                .GetSupportedFormats()
                .FirstOrDefault(format =>
                    string.Equals(format.Id, normalizedId, StringComparison.OrdinalIgnoreCase));

            if (matchedFormat is null)
            {
                return FileDetectionResult.Unsupported(
                    "This file format is not supported.",
                    ConversionErrorCode.UnsupportedSourceFormat);
            }

            return FileDetectionResult.Supported(matchedFormat, imageInfo.Width, imageInfo.Height);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (UnknownImageFormatException)
        {
            return FileDetectionResult.Unsupported(
                "This file format is not supported.",
                ConversionErrorCode.UnsupportedSourceFormat);
        }
        catch (InvalidImageContentException ex)
        {
            _logger.LogWarning(ex, "Invalid image content encountered during format detection.");
            return FileDetectionResult.Unsupported(
                "The file appears to be corrupted or is not a valid image.",
                ConversionErrorCode.InvalidOrMalformedInput);
        }
        catch (IOException ex)
        {
            _logger.LogWarning(ex, "I/O error encountered during format detection.");
            return FileDetectionResult.Unsupported(
                "The selected file could not be read.",
                ConversionErrorCode.StorageUnavailable);
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogWarning(ex, "Access denied during format detection.");
            return FileDetectionResult.Unsupported(
                "The selected file could not be read.",
                ConversionErrorCode.StorageUnavailable);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Unexpected error encountered during format detection.");
            return FileDetectionResult.Unsupported(
                "The file appears to be corrupted or is not a valid image.",
                ConversionErrorCode.InvalidOrMalformedInput);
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
