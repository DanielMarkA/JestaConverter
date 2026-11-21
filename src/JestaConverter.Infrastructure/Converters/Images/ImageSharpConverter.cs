
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats;
using SixLabors.ImageSharp.Formats.Bmp;
using SixLabors.ImageSharp.Formats.Jpeg;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Formats.Webp;

namespace JestaConverter.Infrastructure.Converters.Images;

public sealed class ImageSharpConverter : IFileConverter
{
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
            }
        });

    public string Name => "ImageSharp";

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
        DateTimeOffset startedAt = DateTimeOffset.UtcNow;

        if (!CanConvert(request.SourceFormat, request.TargetFormat))
        {
            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                "The requested image conversion is not supported.");
        }

        string outputPath = Path.GetFullPath(request.OutputFilePath);
        bool outputCreated = false;

        try
        {
            cancellationToken.ThrowIfCancellationRequested();

            string? outputDirectory = Path.GetDirectoryName(outputPath);

            if (string.IsNullOrWhiteSpace(outputDirectory) ||
                !Directory.Exists(outputDirectory))
            {
                throw new DirectoryNotFoundException();
            }

            using Image image = await Image.LoadAsync(
                request.SourceFilePath,
                cancellationToken);

            IImageEncoder encoder = GetEncoder(request.TargetFormat.Id);

            // CreateNew prevents accidentally overwriting an existing file.
            await using var outputStream = new FileStream(
                outputPath,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None,
                bufferSize: 81920,
                options: FileOptions.Asynchronous);

            outputCreated = true;

            await image.SaveAsync(
                outputStream,
                encoder,
                cancellationToken);

            return CreateResult(
                request,
                ConversionStatus.Completed,
                startedAt,
                outputPath: outputPath);
        }
        catch (OperationCanceledException)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);

            return CreateResult(
                request,
                ConversionStatus.Cancelled,
                startedAt,
                "The conversion was cancelled.");
        }
        catch (Exception)
        {
            DeleteIncompleteOutput(outputPath, outputCreated);

            return CreateResult(
                request,
                ConversionStatus.Failed,
                startedAt,
                "The image could not be converted. Check that the source file is valid and the output location is available.");
        }
    }

    private static IImageEncoder GetEncoder(string formatId)
    {
        return formatId.ToLowerInvariant() switch
        {
            "png" => new PngEncoder(),

            "jpeg" => new JpegEncoder
            {
                Quality = 85
            },

            "webp" => new WebpEncoder
            {
                Quality = 80
            },

            "bmp" => new BmpEncoder(),

            _ => throw new NotSupportedException(
                $"The image format '{formatId}' is not supported.")
        };
    }

    private static ConversionResult CreateResult(
        ConversionRequest request,
        ConversionStatus status,
        DateTimeOffset startedAt,
        string? errorMessage = null,
        string? outputPath = null)
    {
        return new ConversionResult
        {
            RequestId = request.Id,
            Status = status,
            OutputFilePath = outputPath,
            OutputFileName = outputPath is null
                ? null
                : Path.GetFileName(outputPath),
            ErrorMessage = errorMessage,
            StartedAtUtc = startedAt,
            CompletedAtUtc = DateTimeOffset.UtcNow
        };
    }

    private static void DeleteIncompleteOutput(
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
        catch
        {
            // Cleanup failure must not hide the original conversion error.
        }
    }
}
