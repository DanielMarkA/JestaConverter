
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
}
