
using JestaConverter.Core.Enums;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Converters.Images;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;
using Xunit;

namespace JestaConverter.Tests.Converters;

public class ImageSharpConverterTests
{
    private readonly ImageSharpConverter _converter = new();

    private static SupportedFormat Png => new()
    {
        Id = "png",
        DisplayName = "PNG",
        Extension = ".png",
        MimeType = "image/png",
        Category = ConversionCategory.Image
    };

    private static SupportedFormat Jpeg => new()
    {
        Id = "jpeg",
        DisplayName = "JPEG",
        Extension = ".jpg",
        MimeType = "image/jpeg",
        Category = ConversionCategory.Image
    };

    private static SupportedFormat Bmp => new()
    {
        Id = "bmp",
        DisplayName = "BMP",
        Extension = ".bmp",
        MimeType = "image/bmp",
        Category = ConversionCategory.Image
    };

    [Fact]
    public async Task ConvertAsync_ShouldConvertPngToJpeg()
    {
        // Arrange
        string directory = Path.Combine(
            Path.GetTempPath(),
            $"jesta-test-{Guid.NewGuid():N}");

        Directory.CreateDirectory(directory);

        string sourcePath = Path.Combine(directory, "input.png");
        string outputPath = Path.Combine(directory, "output.jpg");

        try
        {
            using (var image = new Image<Rgba32>(100, 100))
            {
                await image.SaveAsPngAsync(sourcePath);
            }

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "input.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            // Act
            ConversionResult result = await _converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Completed, result.Status);
            Assert.True(File.Exists(outputPath));
            Assert.Equal("output.jpg", result.OutputFileName);
        }
        finally
        {
            if (Directory.Exists(directory))
            {
                Directory.Delete(directory, recursive: true);
            }
        }
    }

    [Fact]
    public async Task ConvertAsync_ShouldFailForInvalidImage()
    {
        // Arrange
        string directory = Path.Combine(
            Path.GetTempPath(),
            $"jesta-test-{Guid.NewGuid():N}");

        Directory.CreateDirectory(directory);

        string sourcePath = Path.Combine(directory, "invalid.png");
        string outputPath = Path.Combine(directory, "output.jpg");

        try
        {
            await File.WriteAllTextAsync(sourcePath, "not an image");

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "invalid.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            // Act
            ConversionResult result = await _converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Failed, result.Status);
            Assert.False(File.Exists(outputPath));
            Assert.NotNull(result.ErrorMessage);
        }
        finally
        {
            if (Directory.Exists(directory))
            {
                Directory.Delete(directory, recursive: true);
            }
        }
    }

    [Fact]
    public async Task ConvertAsync_ShouldNotOverwriteExistingOutput()
    {
        // Arrange
        string directory = Path.Combine(
            Path.GetTempPath(),
            $"jesta-test-{Guid.NewGuid():N}");

        Directory.CreateDirectory(directory);

        string sourcePath = Path.Combine(directory, "input.png");
        string outputPath = Path.Combine(directory, "output.jpg");

        try
        {
            using (var image = new Image<Rgba32>(100, 100))
            {
                await image.SaveAsPngAsync(sourcePath);
            }

            await File.WriteAllTextAsync(outputPath, "existing content");

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "input.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            // Act
            ConversionResult result = await _converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Failed, result.Status);
            Assert.Equal(
                "existing content",
                await File.ReadAllTextAsync(outputPath));
        }
        finally
        {
            if (Directory.Exists(directory))
            {
                Directory.Delete(directory, recursive: true);
            }
        }
    }

    [Fact]
    public async Task ConvertAsync_ExceedingMaxImageDimension_FailsWithImageDimensionsExceeded_AndLeavesNoOutputFile()
    {
        // Arrange
        string directory = CreateIsolatedTempDirectory();
        var options = new ConversionWorkflowOptions
        {
            MaxImageDimension = 8,
            MaxImagePixelCount = 10_000
        };
        var converter = new ImageSharpConverter(options);

        string sourcePath = Path.Combine(directory, "wide.png");
        string outputPath = Path.Combine(directory, "output.jpg");

        try
        {
            using (var image = new Image<Rgba32>(16, 16))
            {
                await image.SaveAsPngAsync(sourcePath);
            }

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "wide.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            // Act
            ConversionResult result = await converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Failed, result.Status);
            Assert.Equal(ConversionErrorCode.ImageDimensionsExceeded, result.ErrorCode);
            Assert.False(File.Exists(outputPath));
            Assert.Null(result.OutputFilePath);
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task ConvertAsync_ExceedingMaxImagePixelCount_FailsWithImageDimensionsExceeded_AndLeavesNoOutputFile()
    {
        // Arrange
        string directory = CreateIsolatedTempDirectory();
        var options = new ConversionWorkflowOptions
        {
            MaxImageDimension = 1000,
            MaxImagePixelCount = 100
        };
        var converter = new ImageSharpConverter(options);

        string sourcePath = Path.Combine(directory, "too-many-pixels.png");
        string outputPath = Path.Combine(directory, "output.jpg");

        try
        {
            using (var image = new Image<Rgba32>(16, 16))
            {
                await image.SaveAsPngAsync(sourcePath);
            }

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "too-many-pixels.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            // Act
            ConversionResult result = await converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Failed, result.Status);
            Assert.Equal(ConversionErrorCode.ImageDimensionsExceeded, result.ErrorCode);
            Assert.False(File.Exists(outputPath));
            Assert.Null(result.OutputFilePath);
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task ConvertAsync_ExceedingMaxOutputFileSize_FailsWithOutputSizeLimitExceeded_AndDeletesOversizedOutput()
    {
        // Arrange
        string directory = CreateIsolatedTempDirectory();
        var options = new ConversionWorkflowOptions
        {
            MaxOutputFileSizeBytes = 256
        };
        var converter = new ImageSharpConverter(options);

        string sourcePath = Path.Combine(directory, "input.png");
        string outputPath = Path.Combine(directory, "output.bmp");

        try
        {
            using (var image = new Image<Rgba32>(64, 64))
            {
                await image.SaveAsPngAsync(sourcePath);
            }

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "input.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Bmp
            };

            // Act
            ConversionResult result = await converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Failed, result.Status);
            Assert.Equal(ConversionErrorCode.OutputSizeLimitExceeded, result.ErrorCode);
            Assert.False(File.Exists(outputPath));
            Assert.Null(result.OutputFilePath);
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task ConvertAsync_MalformedInput_FailsWithSafeMessageAndNoOutputFile()
    {
        // Arrange
        string directory = CreateIsolatedTempDirectory();
        string sourcePath = Path.Combine(directory, "secret-malformed-source.png");
        string outputPath = Path.Combine(directory, "secret-malformed-output.jpg");

        try
        {
            byte[] truncatedPngHeader =
            [
                0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
                0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
                0xFF, 0xFF, 0xFF, 0xFF
            ];
            await File.WriteAllBytesAsync(sourcePath, truncatedPngHeader);

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "secret-malformed-source.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            // Act
            ConversionResult result = await _converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Failed, result.Status);
            Assert.NotEqual(ConversionErrorCode.None, result.ErrorCode);
            Assert.False(File.Exists(outputPath));
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
            Assert.DoesNotContain(sourcePath, result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(outputPath, result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(directory, result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("Exception", result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("at ", result.ErrorMessage, StringComparison.OrdinalIgnoreCase);
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task ConvertAsync_PreCancelledToken_ReturnsCancelledAndLeavesNoOutputFile()
    {
        // Arrange
        string directory = CreateIsolatedTempDirectory();
        string sourcePath = Path.Combine(directory, "input.png");
        string outputPath = Path.Combine(directory, "output.jpg");

        try
        {
            using (var image = new Image<Rgba32>(16, 16))
            {
                await image.SaveAsPngAsync(sourcePath);
            }

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "input.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            using var cts = new CancellationTokenSource();
            cts.Cancel();

            // Act
            ConversionResult result = await _converter.ConvertAsync(request, cts.Token);

            // Assert
            Assert.Equal(ConversionStatus.Cancelled, result.Status);
            Assert.Equal(ConversionErrorCode.Cancelled, result.ErrorCode);
            Assert.False(File.Exists(outputPath));
        }
        finally
        {
            DeleteDirectoryIfExists(directory);
        }
    }

    [Fact]
    public async Task ConvertAsync_EmptyInputFile_ReturnsEmptyInputErrorCodeAndNoOutputFile()
    {
        // Arrange
        string directory = CreateIsolatedTempDirectory();
        string sourcePath = Path.Combine(directory, "empty.png");
        string outputPath = Path.Combine(directory, "output.jpg");

        try
        {
            await File.WriteAllBytesAsync(sourcePath, []);

            var request = new ConversionRequest
            {
                SourceFilePath = sourcePath,
                SourceFileName = "empty.png",
                OutputFilePath = outputPath,
                SourceFormat = Png,
                TargetFormat = Jpeg
            };

            // Act
            ConversionResult result = await _converter.ConvertAsync(request);

            // Assert
            Assert.Equal(ConversionStatus.Failed, result.Status);
            Assert.Equal(ConversionErrorCode.EmptyInput, result.ErrorCode);
            Assert.False(File.Exists(outputPath));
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
