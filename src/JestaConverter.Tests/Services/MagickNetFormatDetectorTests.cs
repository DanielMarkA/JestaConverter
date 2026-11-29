using ImageMagick;
using JestaConverter.Core.Enums;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;

namespace JestaConverter.Tests.Services;

public class MagickNetFormatDetectorTests
{
    private static MagickNetFormatDetector CreateDetector(ConversionWorkflowOptions? options = null)
    {
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        return new MagickNetFormatDetector(conversionService, options);
    }

    [Fact]
    public async Task DetectAsync_ShouldDetectRealPng_EvenWhenExtensionIsSpoofed()
    {
        var manager = new TemporaryFileManager();
        var detector = CreateDetector();

        try
        {
            string spoofedPath = manager.CreateInputFilePath("actually-png.jpg");
            using (var image = new MagickImage(MagickColors.Coral, 4, 4))
            {
                await image.WriteAsync(spoofedPath, MagickFormat.Png);
            }

            FileDetectionResult result = await detector.DetectAsync(spoofedPath, "actually-png.jpg");

            Assert.True(result.IsSupported);
            Assert.NotNull(result.DetectedFormat);
            Assert.Equal("png", result.DetectedFormat.Id);
            Assert.Equal(4, result.Width);
            Assert.Equal(4, result.Height);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task DetectAsync_ShouldDetectJpegWebpAndBmp()
    {
        var manager = new TemporaryFileManager();
        var detector = CreateDetector();

        try
        {
            string jpegPath = manager.CreateInputFilePath("sample.jpg");
            string webpPath = manager.CreateInputFilePath("sample.webp");
            string bmpPath = manager.CreateInputFilePath("sample.bmp");

            using (var image = new MagickImage(MagickColors.Coral, 4, 4))
            {
                await image.WriteAsync(jpegPath, MagickFormat.Jpeg);
                await image.WriteAsync(webpPath, MagickFormat.WebP);
                await image.WriteAsync(bmpPath, MagickFormat.Bmp);
            }

            FileDetectionResult jpegResult = await detector.DetectAsync(jpegPath, "sample.jpg");
            FileDetectionResult webpResult = await detector.DetectAsync(webpPath, "sample.webp");
            FileDetectionResult bmpResult = await detector.DetectAsync(bmpPath, "sample.bmp");

            Assert.Equal("jpeg", jpegResult.DetectedFormat?.Id);
            Assert.Equal("webp", webpResult.DetectedFormat?.Id);
            Assert.Equal("bmp", bmpResult.DetectedFormat?.Id);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task DetectAsync_ShouldRejectUnsupportedBytes()
    {
        var manager = new TemporaryFileManager();
        var detector = CreateDetector();

        try
        {
            string path = manager.CreateInputFilePath("not-an-image.png");
            await File.WriteAllTextAsync(path, "hello plain text");

            FileDetectionResult result = await detector.DetectAsync(path, "not-an-image.png");

            Assert.False(result.IsSupported);
            Assert.Null(result.DetectedFormat);
            Assert.Equal("This file format is not supported.", result.ErrorMessage);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task DetectAsync_ShouldRejectEmptyOrMissingFiles()
    {
        var manager = new TemporaryFileManager();
        var detector = CreateDetector();

        try
        {
            string emptyPath = manager.CreateInputFilePath("empty.png");
            await File.WriteAllBytesAsync(emptyPath, []);

            FileDetectionResult emptyResult = await detector.DetectAsync(emptyPath, "empty.png");
            FileDetectionResult missingResult = await detector.DetectAsync(emptyPath + ".missing", "missing.png");

            Assert.False(emptyResult.IsSupported);
            Assert.Equal("The selected file could not be read.", emptyResult.ErrorMessage);
            Assert.False(missingResult.IsSupported);
            Assert.Equal("The selected file could not be read.", missingResult.ErrorMessage);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task DetectAsync_EmptyFile_ReturnsEmptyInputErrorCode()
    {
        string directory = CreateIsolatedTempDirectory();
        var detector = CreateDetector();

        try
        {
            string emptyPath = Path.Combine(directory, "empty.png");
            await File.WriteAllBytesAsync(emptyPath, []);

            FileDetectionResult result = await detector.DetectAsync(emptyPath, "empty.png");

            Assert.False(result.IsSupported);
            Assert.Null(result.DetectedFormat);
            Assert.Equal(ConversionErrorCode.EmptyInput, result.ErrorCode);
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task DetectAsync_MalformedFile_ReturnsUnsupportedOrMalformedErrorCode_WithoutLeakingPaths()
    {
        string directory = CreateIsolatedTempDirectory();
        var detector = CreateDetector();

        try
        {
            string malformedPath = Path.Combine(directory, "secret-malformed-input.png");
            byte[] truncatedPngHeader =
            [
                0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
                0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
                0xFF, 0xFF, 0xFF, 0xFF
            ];
            await File.WriteAllBytesAsync(malformedPath, truncatedPngHeader);

            FileDetectionResult result = await detector.DetectAsync(malformedPath, "secret-malformed-input.png");

            Assert.False(result.IsSupported);
            Assert.Null(result.DetectedFormat);
            Assert.True(
                result.ErrorCode is ConversionErrorCode.UnsupportedSourceFormat
                    or ConversionErrorCode.InvalidOrMalformedInput);
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
            Assert.DoesNotContain(malformedPath, result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(directory, result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("secret-malformed-input", result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("Exception", result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("at ", result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task DetectAsync_ExceedingMaxImageDimension_ReturnsImageDimensionsExceeded()
    {
        string directory = CreateIsolatedTempDirectory();
        var options = new ConversionWorkflowOptions
        {
            MaxImageDimension = 8,
            MaxImagePixelCount = 10_000
        };
        var detector = CreateDetector(options);

        try
        {
            string pngPath = Path.Combine(directory, "wide.png");
            using (var image = new MagickImage(MagickColors.Coral, 16, 16))
            {
                await image.WriteAsync(pngPath, MagickFormat.Png);
            }

            FileDetectionResult result = await detector.DetectAsync(pngPath, "wide.png");

            Assert.False(result.IsSupported);
            Assert.Null(result.DetectedFormat);
            Assert.Equal(ConversionErrorCode.ImageDimensionsExceeded, result.ErrorCode);
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task DetectAsync_ExceedingMaxImagePixelCount_ReturnsImageDimensionsExceeded()
    {
        string directory = CreateIsolatedTempDirectory();
        var options = new ConversionWorkflowOptions
        {
            MaxImageDimension = 1000,
            MaxImagePixelCount = 100
        };
        var detector = CreateDetector(options);

        try
        {
            string pngPath = Path.Combine(directory, "too-many-pixels.png");
            using (var image = new MagickImage(MagickColors.Coral, 16, 16))
            {
                await image.WriteAsync(pngPath, MagickFormat.Png);
            }

            FileDetectionResult result = await detector.DetectAsync(pngPath, "too-many-pixels.png");

            Assert.False(result.IsSupported);
            Assert.Null(result.DetectedFormat);
            Assert.Equal(ConversionErrorCode.ImageDimensionsExceeded, result.ErrorCode);
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task DetectAsync_MissingFile_ReturnsStorageUnavailable()
    {
        string directory = CreateIsolatedTempDirectory();
        var detector = CreateDetector();

        try
        {
            string missingPath = Path.Combine(directory, "does-not-exist.png");

            FileDetectionResult result = await detector.DetectAsync(missingPath, "does-not-exist.png");

            Assert.False(result.IsSupported);
            Assert.Null(result.DetectedFormat);
            Assert.Equal(ConversionErrorCode.StorageUnavailable, result.ErrorCode);
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    private static string CreateIsolatedTempDirectory()
    {
        string directory = Path.Combine(
            Path.GetTempPath(),
            "JestaConverterTests",
            Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        return directory;
    }

    private static void DeleteDirectoryIfExists(string directory)
    {
        if (Directory.Exists(directory))
        {
            Directory.Delete(directory, recursive: true);
        }
    }
}
