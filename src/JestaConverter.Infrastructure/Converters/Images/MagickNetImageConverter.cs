using ImageMagick;
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace JestaConverter.Infrastructure.Converters.Images;

public sealed class MagickNetImageConverter : IFileConverter
{
    private readonly ConversionWorkflowOptions _options;
    private readonly ILogger<MagickNetImageConverter> _logger;

    public MagickNetImageConverter(
        ConversionWorkflowOptions? options = null,
        ILogger<MagickNetImageConverter>? logger = null)
    {
        _options = options ?? new ConversionWorkflowOptions();
        _logger = logger ?? NullLogger<MagickNetImageConverter>.Instance;
    }

    private static readonly IReadOnlyCollection<SupportedFormat> Formats =
        Array.AsReadOnly(new[]
        {
            new SupportedFormat
            {
                Id = "png",
                DisplayName = "PNG",
                Extension = ".png",
                MimeType = "image/png",
                Category = ConversionCategory.Image
            },
            new SupportedFormat
            {
                Id = "jpeg",
                DisplayName = "JPEG",
                Extension = ".jpg",
                MimeType = "image/jpeg",
                Category = ConversionCategory.Image
            },
            new SupportedFormat
            {
                Id = "webp",
                DisplayName = "WebP",
                Extension = ".webp",
                MimeType = "image/webp",
                Category = ConversionCategory.Image
            },
            new SupportedFormat
            {
                Id = "bmp",
                DisplayName = "BMP",
                Extension = ".bmp",
                MimeType = "image/bmp",
                Category = ConversionCategory.Image
            },
            new SupportedFormat
            {
                Id = "avif",
                DisplayName = "AVIF",
                Extension = ".avif",
                MimeType = "image/avif",
                Category = ConversionCategory.Image
            },
            new SupportedFormat
            {
                Id = "gif",
                DisplayName = "GIF",
                Extension = ".gif",
                MimeType = "image/gif",
                Category = ConversionCategory.Image
            },
            new SupportedFormat
            {
                Id = "tiff",
                DisplayName = "TIFF",
                Extension = ".tiff",
                MimeType = "image/tiff",
                Category = ConversionCategory.Image
            }
        });

    public string Name => "Magick.NET";

    public IReadOnlyCollection<SupportedFormat> SupportedFormats => Formats;

    public bool CanConvert(
        SupportedFormat sourceFormat,
        SupportedFormat targetFormat)
    {
        bool sourceSupported = Formats.Any(format =>
            string.Equals(
                format.Id,
                sourceFormat.Id,
                StringComparison.OrdinalIgnoreCase));

        bool targetSupported = Formats.Any(format =>
            string.Equals(
                format.Id,
                targetFormat.Id,
                StringComparison.OrdinalIgnoreCase));

        return sourceSupported && targetSupported;
    }

    public async Task<ConversionResult> ConvertAsync(
        ConversionRequest request,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        DateTimeOffset startedAt = DateTimeOffset.UtcNow;

        if (!CanConvert(request.SourceFormat, request.TargetFormat))
        {
            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.UnsupportedTargetFormat,
                "The requested image conversion is not supported.");
        }

        if (string.IsNullOrWhiteSpace(request.SourceFilePath) || !File.Exists(request.SourceFilePath))
        {
            _logger.LogWarning("Source file was missing for conversion request {RequestId}.", request.Id);
            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.InvalidOrMalformedInput,
                "The source image file could not be found.");
        }

        if (string.IsNullOrWhiteSpace(request.OutputFilePath))
        {
            _logger.LogWarning("Output file path was empty for conversion request {RequestId}.", request.Id);
            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.OutputWriteFailed,
                "Unable to read or write temporary conversion files.");
        }

        string outputPath = Path.GetFullPath(request.OutputFilePath);
        bool outputCreated = false;

        try
        {
            cancellationToken.ThrowIfCancellationRequested();

            var sourceInfo = new FileInfo(request.SourceFilePath);
            if (sourceInfo.Length == 0)
            {
                _logger.LogWarning("Source file was empty for conversion request {RequestId}.", request.Id);
                return CreateResult(
                    request,
                    ConversionStatus.Failed,
                    startedAt,
                    ConversionErrorCode.EmptyInput,
                    "The source image file is empty.");
            }

            string? outputDirectory = Path.GetDirectoryName(outputPath);

            if (string.IsNullOrWhiteSpace(outputDirectory) ||
                !Directory.Exists(outputDirectory))
            {
                throw new DirectoryNotFoundException();
            }

            await using var sourceStream = new FileStream(
                request.SourceFilePath,
                FileMode.Open,
                FileAccess.Read,
                FileShare.Read,
                bufferSize: 81920,
                options: FileOptions.Asynchronous | FileOptions.SequentialScan);

            var info = new MagickImageInfo(sourceStream);
            if (NormalizeFormatId(info.Format) is null)
            {
                _logger.LogWarning(
                    "Unsupported source image format {DetectedFormat} for conversion request {RequestId}.",
                    info.Format,
                    request.Id);

                return CreateResult(
                    request,
                    ConversionStatus.Failed,
                    startedAt,
                    ConversionErrorCode.UnsupportedSourceFormat,
                    "The source image format is not supported.");
            }

            if (info.Width == 0 || info.Height == 0)
            {
                _logger.LogWarning(
                    "Invalid image metadata or dimensions detected before loading conversion request {RequestId}.",
                    request.Id);

                return CreateResult(
                    request,
                    ConversionStatus.Failed,
                    startedAt,
                    ConversionErrorCode.InvalidOrMalformedInput,
                    "The source file appears to be corrupted or is not a valid image.");
            }

            long pixelCount = (long)info.Width * info.Height;
            if (info.Width > (uint)_options.MaxImageDimension ||
                info.Height > (uint)_options.MaxImageDimension ||
                pixelCount > _options.MaxImagePixelCount)
            {
                _logger.LogWarning(
                    "Conversion {RequestId} rejected because image dimensions {Width}x{Height} ({PixelCount} px) exceed limits ({MaxDimension}px / {MaxPixelCount} px).",
                    request.Id,
                    info.Width,
                    info.Height,
                    pixelCount,
                    _options.MaxImageDimension,
                    _options.MaxImagePixelCount);

                return CreateResult(
                    request,
                    ConversionStatus.Failed,
                    startedAt,
                    ConversionErrorCode.ImageDimensionsExceeded,
                    $"Image dimensions exceed the maximum allowed limit ({_options.MaxImageDimension:N0}px per side / {_options.MaxImagePixelCount / 1_000_000:N0} MP).");
            }

            cancellationToken.ThrowIfCancellationRequested();
            sourceStream.Position = 0;

            using var image = new MagickImage();
            await image.ReadAsync(sourceStream, cancellationToken);

            MagickFormat targetFormat = ConfigureEncoder(image, request.TargetFormat.Id);

            // CreateNew prevents accidentally overwriting an existing file.
            await using (var outputStream = new FileStream(
                outputPath,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None,
                bufferSize: 81920,
                options: FileOptions.Asynchronous))
            {
                outputCreated = true;

                await image.WriteAsync(
                    outputStream,
                    targetFormat,
                    cancellationToken);
            }

            var outputInfo = new FileInfo(outputPath);
            if (!outputInfo.Exists || outputInfo.Length <= 0)
            {
                DeleteIncompleteOutput(outputPath, outputCreated);
                _logger.LogWarning("Conversion {RequestId} produced an empty or missing output file.", request.Id);

                return CreateResult(
                    request,
                    ConversionStatus.Failed,
                    startedAt,
                    ConversionErrorCode.OutputWriteFailed,
                    "Conversion produced an empty output file.");
            }

            if (outputInfo.Length > _options.MaxOutputFileSizeBytes)
            {
                DeleteIncompleteOutput(outputPath, outputCreated);
                long maxOutputMb = Math.Max(1, _options.MaxOutputFileSizeBytes / (1024 * 1024));
                _logger.LogWarning(
                    "Conversion {RequestId} output ({OutputBytes} bytes) exceeded max output size ({MaxBytes} bytes).",
                    request.Id,
                    outputInfo.Length,
                    _options.MaxOutputFileSizeBytes);

                return CreateResult(
                    request,
                    ConversionStatus.Failed,
                    startedAt,
                    ConversionErrorCode.OutputSizeLimitExceeded,
                    $"The converted output exceeds the {maxOutputMb} MB size limit.");
            }

            return CreateResult(
                request,
                ConversionStatus.Completed,
                startedAt,
                ConversionErrorCode.None,
                outputPath: outputPath,
                outputFileSizeBytes: outputInfo.Length);
        }
        catch (OperationCanceledException)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);

            return CreateResult(
                request,
                ConversionStatus.Cancelled,
                startedAt,
                ConversionErrorCode.Cancelled,
                "The conversion was cancelled.");
        }
        catch (MagickMissingDelegateErrorException ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogWarning(ex, "Unsupported source image format for conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.UnsupportedSourceFormat,
                "The source image format is not supported.");
        }
        catch (MagickCorruptImageErrorException ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogWarning(ex, "Invalid image content for conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.InvalidOrMalformedInput,
                "The source file appears to be corrupted or is not a valid image.");
        }
        catch (MagickCoderErrorException ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogWarning(ex, "Image decoder/encoder error for conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.InvalidOrMalformedInput,
                "The source file appears to be corrupted or is not a valid image.");
        }
        catch (MagickResourceLimitErrorException ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogWarning(ex, "Image resource limit exceeded during conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.ImageDimensionsExceeded,
                "The image is too large to process within available memory.");
        }
        catch (OutOfMemoryException ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogWarning(ex, "Out of memory during conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.ImageDimensionsExceeded,
                "The image is too large to process within available memory.");
        }
        catch (IOException ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogWarning(ex, "I/O error during conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.OutputWriteFailed,
                "Unable to read or write temporary conversion files.");
        }
        catch (UnauthorizedAccessException ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogWarning(ex, "Access denied during conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.OutputWriteFailed,
                "Unable to read or write temporary conversion files.");
        }
        catch (Exception ex)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);
            _logger.LogError(ex, "Unexpected failure during conversion {RequestId}.", request.Id);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.ConversionEngineFailure,
                "Conversion failed due to an unexpected image processing error.");
        }
    }

    private static MagickFormat ConfigureEncoder(MagickImage image, string formatId)
    {
        return formatId.ToLowerInvariant() switch
        {
            "png" => MagickFormat.Png,

            "jpeg" => ConfigureQuality(image, 85, MagickFormat.Jpeg),

            "webp" => ConfigureQuality(image, 80, MagickFormat.WebP),

            "bmp" => MagickFormat.Bmp,

            "avif" => ConfigureQuality(image, 75, MagickFormat.Avif),

            "gif" => MagickFormat.Gif,

            "tiff" => MagickFormat.Tiff,

            _ => throw new NotSupportedException(
                $"The image format '{formatId}' is not supported.")
        };
    }

    private static MagickFormat ConfigureQuality(MagickImage image, uint quality, MagickFormat format)
    {
        image.Quality = quality;
        return format;
    }

    internal static string? NormalizeFormatId(MagickFormat format)
    {
        return format switch
        {
            MagickFormat.Jpeg or MagickFormat.Jpg or MagickFormat.Jpe or MagickFormat.Pjpeg => "jpeg",
            MagickFormat.Png or MagickFormat.Png00 or MagickFormat.Png8 or MagickFormat.Png24 or MagickFormat.Png32 or MagickFormat.Png48 or MagickFormat.Png64 => "png",
            MagickFormat.WebP => "webp",
            MagickFormat.Bmp or MagickFormat.Bmp2 or MagickFormat.Bmp3 => "bmp",
            MagickFormat.Avif => "avif",
            MagickFormat.Gif or MagickFormat.Gif87 => "gif",
            MagickFormat.Tiff or MagickFormat.Tiff64 => "tiff",
            _ => null
        };
    }

    private static ConversionResult CreateResult(
        ConversionRequest request,
        ConversionStatus status,
        DateTimeOffset startedAt,
        ConversionErrorCode errorCode,
        string? errorMessage = null,
        string? outputPath = null,
        long? outputFileSizeBytes = null)
    {
        return new ConversionResult
        {
            RequestId = request.Id,
            Status = status,
            OutputFilePath = outputPath,
            OutputFileName = outputPath is null
                ? null
                : Path.GetFileName(outputPath),
            OutputFileSizeBytes = outputFileSizeBytes,
            ErrorCode = errorCode,
            ErrorMessage = errorMessage,
            StartedAtUtc = startedAt,
            CompletedAtUtc = DateTimeOffset.UtcNow
        };
    }

    private void DeleteIncompleteOutput(
        string outputPath,
        bool outputCreated)
    {
        if (!outputCreated)
        {
            return;
        }

        try
        {
            if (File.Exists(outputPath))
            {
                File.Delete(outputPath);
            }
        }
        catch (Exception ex)
        {
            // Cleanup failure must not hide the original conversion error.
            _logger.LogWarning(ex, "Failed to delete incomplete output file.");
        }
    }
}
