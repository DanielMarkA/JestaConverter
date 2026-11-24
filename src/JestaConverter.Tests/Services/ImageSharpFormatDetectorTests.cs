using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;

namespace JestaConverter.Tests.Services;

public class ImageSharpFormatDetectorTests
{
    private static ImageSharpFormatDetector CreateDetector()
    {
        var conversionService = new ConversionService([new ImageSharpConverter()]);
        return new ImageSharpFormatDetector(conversionService);
    }

    [Fact]
    public async Task DetectAsync_ShouldDetectRealPng_EvenWhenExtensionIsSpoofed()
    {
        var manager = new TemporaryFileManager();
        var detector = CreateDetector();

        try
        {
            string spoofedPath = manager.CreateInputFilePath("actually-png.jpg");
            using (var image = new Image<Rgba32>(4, 4))
            {
                await image.SaveAsPngAsync(spoofedPath);
            }

            FileDetectionResult result = await detector.DetectAsync(spoofedPath, "actually-png.jpg");

            Assert.True(result.IsSupported);
            Assert.NotNull(result.DetectedFormat);
            Assert.Equal("png", result.DetectedFormat.Id);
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

            using (var image = new Image<Rgba32>(4, 4))
            {
                await image.SaveAsJpegAsync(jpegPath);
                await image.SaveAsWebpAsync(webpPath);
                await image.SaveAsBmpAsync(bmpPath);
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
}
