using ImageMagick;
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Converters.Images;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace JestaConverter.Infrastructure.Services;

public sealed class MagickNetFormatDetector : IFileFormatDetector
{
    private readonly IConversionService _conversionService;
    private readonly ConversionWorkflowOptions _options;
    private readonly ILogger<MagickNetFormatDetector> _logger;

    public MagickNetFormatDetector(
        IConversionService conversionService,
        ConversionWorkflowOptions? options = null,
        ILogger<MagickNetFormatDetector>? logger = null)
    {
        _conversionService = conversionService ?? throw new ArgumentNullException(nameof(conversionService));
        _options = options ?? new ConversionWorkflowOptions();
        _logger = logger ?? NullLogger<MagickNetFormatDetector>.Instance;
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
            cancellationToken.ThrowIfCancellationRequested();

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

            var imageInfo = new MagickImageInfo(stream);
            string? normalizedId = MagickNetImageConverter.NormalizeFormatId(imageInfo.Format);
            if (normalizedId is null)
            {
                return FileDetectionResult.Unsupported(
                    "This file format is not supported.",
                    ConversionErrorCode.UnsupportedSourceFormat);
            }

            if (imageInfo.Width == 0 || imageInfo.Height == 0)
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
            if (imageInfo.Width > (uint)_options.MaxImageDimension ||
                imageInfo.Height > (uint)_options.MaxImageDimension ||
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

            return FileDetectionResult.Supported(matchedFormat, (int)imageInfo.Width, (int)imageInfo.Height);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (MagickMissingDelegateErrorException)
        {
            return FileDetectionResult.Unsupported(
                "This file format is not supported.",
                ConversionErrorCode.UnsupportedSourceFormat);
        }
        catch (MagickCorruptImageErrorException ex)
        {
            _logger.LogWarning(ex, "Invalid image content encountered during format detection.");
            return FileDetectionResult.Unsupported(
                "The file appears to be corrupted or is not a valid image.",
                ConversionErrorCode.InvalidOrMalformedInput);
        }
        catch (MagickCoderErrorException ex)
        {
            _logger.LogWarning(ex, "Image decoder error encountered during format detection.");
            return FileDetectionResult.Unsupported(
                "The file appears to be corrupted or is not a valid image.",
                ConversionErrorCode.InvalidOrMalformedInput);
        }
        catch (MagickResourceLimitErrorException ex)
        {
            _logger.LogWarning(ex, "Image resource limit exceeded during format detection.");
            return FileDetectionResult.Unsupported(
                $"Image dimensions exceed the maximum allowed limit ({_options.MaxImageDimension:N0}px per side / {_options.MaxImagePixelCount / 1_000_000:N0} MP).",
                ConversionErrorCode.ImageDimensionsExceeded);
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
}
