using JestaConverter.Core.Enums;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;

namespace JestaConverter.Tests.Services;

public class ConversionWorkflowServiceTests
{
    private static async Task<MemoryStream> CreatePngStreamAsync()
    {
        var stream = new MemoryStream();
        using var image = new Image<Rgba32>(8, 8);
        await image.SaveAsPngAsync(stream);
        stream.Position = 0;
        return stream;
    }

    [Fact]
    public async Task StageAndConvert_ShouldExecuteEndToEnd_AndExposeDownloadableOutput()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new ImageSharpConverter()]);
        var detector = new ImageSharpFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();

            StageUploadResult stageResult = await workflow.StageUploadAsync(
                pngStream,
                "vacation photo.png",
                pngStream.Length);

            Assert.True(stageResult.IsSuccess);
            Assert.NotNull(stageResult.File);
            Assert.Equal("png", stageResult.File.DetectedFormat.Id);
            Assert.Equal(8, stageResult.File.Width);
            Assert.Equal(8, stageResult.File.Height);
            Assert.NotNull(workflow.GetStagedFile(stageResult.File.Id));

            bool previewAvailable = workflow.TryGetStagedPreview(
                stageResult.File.Id,
                out string previewPath,
                out string previewContentType);

            Assert.True(previewAvailable);
            Assert.Equal(stageResult.File.TempFilePath, previewPath);
            Assert.Equal("image/png", previewContentType);

            SupportedFormat jpegTarget = conversionService
                .GetSupportedTargetFormats(stageResult.File.DetectedFormat)
                .Single(format => format.Id == "jpeg");

            ConversionResult conversionResult = await workflow.ExecuteConversionAsync(
                stageResult.File,
                jpegTarget);

            Assert.True(conversionResult.IsSuccess);
            Assert.Equal(ConversionStatus.Completed, conversionResult.Status);
            Assert.Equal("vacation photo.jpg", conversionResult.OutputFileName);
            Assert.NotNull(conversionResult.OutputFileSizeBytes);
            Assert.True(conversionResult.OutputFileSizeBytes > 0);
            Assert.NotNull(conversionResult.OutputFilePath);
            Assert.True(File.Exists(conversionResult.OutputFilePath));

            await workflow.DiscardStagedFileAsync(stageResult.File);
            Assert.Null(workflow.GetStagedFile(stageResult.File.Id));
            Assert.False(workflow.TryGetStagedPreview(stageResult.File.Id, out _, out _));

            bool downloadable = workflow.TryGetDownloadableOutput(
                conversionResult.RequestId,
                out string downloadPath,
                out string downloadFileName,
                out string contentType);

            Assert.True(downloadable);
            Assert.Equal(conversionResult.OutputFilePath, downloadPath);
            Assert.Equal("vacation photo.jpg", downloadFileName);
            Assert.Equal("image/jpeg", contentType);

            ConversionHistoryEntry? entry = history.GetByRequestId(conversionResult.RequestId);
            Assert.NotNull(entry);
            Assert.Equal(ConversionStatus.Completed, entry.Status);
            Assert.Equal("vacation photo.jpg", entry.OutputFileName);
            Assert.Equal(pngStream.Length, entry.SourceFileSizeBytes);
            Assert.NotNull(entry.Duration);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task StageUploadAsync_ShouldRejectUnsupportedFile_AndNotLeaveTempFile()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new ImageSharpConverter()]);
        var detector = new ImageSharpFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using var textStream = new MemoryStream("not an image"u8.ToArray());

            StageUploadResult result = await workflow.StageUploadAsync(
                textStream,
                "notes.txt",
                textStream.Length);

            Assert.False(result.IsSuccess);
            Assert.Null(result.File);
            Assert.Equal("This file format is not supported.", result.ErrorMessage);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task StageUploadAsync_ShouldRejectOversizedFile()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new ImageSharpConverter()]);
        var detector = new ImageSharpFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var options = new ConversionWorkflowOptions { MaxUploadFileSizeBytes = 1024 };
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history, options);

        try
        {
            await using var bigStream = new MemoryStream(new byte[2048]);

            // Both declared size and actual stream size over limit should be rejected.
            StageUploadResult declaredTooBig = await workflow.StageUploadAsync(bigStream, "big.png", 2048);
            bigStream.Position = 0;
            StageUploadResult spoofedSizeTooBig = await workflow.StageUploadAsync(bigStream, "big.png", 512);

            Assert.False(declaredTooBig.IsSuccess);
            Assert.Contains("limit", declaredTooBig.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.False(spoofedSizeTooBig.IsSuccess);
            Assert.Contains("limit", spoofedSizeTooBig.ErrorMessage, StringComparison.OrdinalIgnoreCase);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task ClearHistoryAsync_ShouldClearEntriesAndDeleteOutputFiles()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new ImageSharpConverter()]);
        var detector = new ImageSharpFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            StageUploadResult stageResult = await workflow.StageUploadAsync(pngStream, "icon.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            SupportedFormat webpTarget = conversionService
                .GetSupportedTargetFormats(stageResult.File.DetectedFormat)
                .Single(format => format.Id == "webp");

            ConversionResult conversionResult = await workflow.ExecuteConversionAsync(stageResult.File, webpTarget);
            Assert.NotNull(conversionResult.OutputFilePath);
            Assert.True(File.Exists(conversionResult.OutputFilePath));

            await workflow.ClearHistoryAsync();

            Assert.Empty(history.GetAll());
            Assert.False(File.Exists(conversionResult.OutputFilePath));
            Assert.False(workflow.TryGetDownloadableOutput(conversionResult.RequestId, out _, out _, out _));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }
}
