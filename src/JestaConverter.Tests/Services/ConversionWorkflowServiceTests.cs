using ImageMagick;
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;

namespace JestaConverter.Tests.Services;

public class ConversionWorkflowServiceTests
{
    private static async Task<MemoryStream> CreatePngStreamAsync()
    {
        var stream = new MemoryStream();
        using var image = new MagickImage(MagickColors.CornflowerBlue, 8, 8);
        await image.WriteAsync(stream, MagickFormat.Png);
        stream.Position = 0;
        return stream;
    }

    [Fact]
    public async Task StageAndConvert_ShouldExecuteEndToEnd_AndExposeDownloadableOutput()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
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
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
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
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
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
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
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

    [Fact]
    public async Task StageUploadAsync_EmptyFile_ReturnsEmptyInputErrorCode_AndLeavesNoTempFiles()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using var emptyStream = new MemoryStream(Array.Empty<byte>());
            var result = await workflow.StageUploadAsync(emptyStream, "empty.png", 0);

            Assert.False(result.IsSuccess);
            Assert.Equal(ConversionErrorCode.EmptyInput, result.ErrorCode);
            Assert.Equal(0, manager.GetStorageSummary().TotalFileCount);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task StageUploadAsync_OversizedStream_ReturnsInputSizeLimitExceeded_AndDeletesPartialTempFile()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var options = new ConversionWorkflowOptions { MaxUploadFileSizeBytes = 50 };
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history, options);

        try
        {
            // Declared size is smaller (10 bytes), but stream actually yields 100 bytes (> MaxUploadFileSizeBytes).
            var bytes = new byte[100];
            await using var stream = new MemoryStream(bytes);
            var result = await workflow.StageUploadAsync(stream, "large.png", 10);

            Assert.False(result.IsSuccess);
            Assert.Equal(ConversionErrorCode.InputSizeLimitExceeded, result.ErrorCode);
            Assert.Equal(0, manager.GetStorageSummary().TotalFileCount);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Theory]
    [InlineData(@"..\..\secret\photo.png")]
    [InlineData(@"../../../etc/photo.png")]
    public async Task StageUploadAsync_SanitizesCrossPlatformTraversalFileNames(string inputName)
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            var result = await workflow.StageUploadAsync(pngStream, inputName, pngStream.Length);

            Assert.True(result.IsSuccess);
            Assert.NotNull(result.File);
            Assert.Equal("photo.png", result.File.OriginalFileName);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Theory]
    [InlineData("..")]
    [InlineData(".")]
    [InlineData("...")]
    [InlineData("   ")]
    public async Task StageUploadAsync_RejectsDotOnlyFileNames(string inputName)
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            var result = await workflow.StageUploadAsync(pngStream, inputName, pngStream.Length);

            Assert.False(result.IsSuccess);
            Assert.Equal(ConversionErrorCode.InvalidOrMalformedInput, result.ErrorCode);
            Assert.Equal(0, manager.GetStorageSummary().TotalFileCount);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    private sealed class FaultyConversionService : IConversionService
    {
        private readonly Exception _exceptionToThrow;
        private readonly bool _writePartialOutput;

        public FaultyConversionService(Exception exceptionToThrow, bool writePartialOutput)
        {
            _exceptionToThrow = exceptionToThrow;
            _writePartialOutput = writePartialOutput;
        }

        public IReadOnlyCollection<SupportedFormat> GetSupportedFormats() => [];
        public IReadOnlyCollection<SupportedFormat> GetSupportedTargetFormats(SupportedFormat source) => [];
        public IReadOnlyCollection<ConverterInfo> GetRegisteredConverters() => [];

        public async Task<ConversionResult> ConvertAsync(ConversionRequest request, CancellationToken cancellationToken = default)
        {
            if (_writePartialOutput && !string.IsNullOrWhiteSpace(request.OutputFilePath))
            {
                await File.WriteAllTextAsync(request.OutputFilePath, "partial data", cancellationToken);
            }
            throw _exceptionToThrow;
        }
    }

    [Fact]
    public async Task ExecuteConversionAsync_WhenConverterThrowsException_MarksHistoryFailed_CleansUpPartialOutput_AndDoesNotLeaveProcessing()
    {
        var manager = new TemporaryFileManager();
        var faultyService = new FaultyConversionService(new InvalidOperationException("internal secret path C:\\secret"), writePartialOutput: true);
        var detector = new MagickNetFormatDetector(new ConversionService([new MagickNetImageConverter()]));
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(faultyService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            var stageResult = await workflow.StageUploadAsync(pngStream, "test.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            var targetFormat = new SupportedFormat
            {
                Id = "jpeg",
                DisplayName = "JPEG",
                Extension = ".jpg",
                MimeType = "image/jpeg",
                Category = ConversionCategory.Image
            };
            var conversionResult = await workflow.ExecuteConversionAsync(stageResult.File, targetFormat);

            Assert.Equal(ConversionStatus.Failed, conversionResult.Status);
            Assert.Equal(ConversionErrorCode.UnexpectedError, conversionResult.ErrorCode);
            Assert.NotNull(conversionResult.ErrorMessage);
            Assert.DoesNotContain("secret", conversionResult.ErrorMessage, StringComparison.OrdinalIgnoreCase);
            Assert.True(string.IsNullOrWhiteSpace(conversionResult.OutputFilePath) || !File.Exists(conversionResult.OutputFilePath));

            var historyEntry = history.GetByRequestId(conversionResult.RequestId);
            Assert.NotNull(historyEntry);
            Assert.Equal(ConversionStatus.Failed, historyEntry.Status);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    private sealed class SlowConversionService : IConversionService
    {
        public IReadOnlyCollection<SupportedFormat> GetSupportedFormats() => [];
        public IReadOnlyCollection<SupportedFormat> GetSupportedTargetFormats(SupportedFormat source) => [];
        public IReadOnlyCollection<ConverterInfo> GetRegisteredConverters() => [];

        public async Task<ConversionResult> ConvertAsync(ConversionRequest request, CancellationToken cancellationToken = default)
        {
            if (!string.IsNullOrWhiteSpace(request.OutputFilePath))
            {
                await File.WriteAllTextAsync(request.OutputFilePath, "partial data", cancellationToken);
            }

            await Task.Delay(TimeSpan.FromSeconds(5), cancellationToken);
            return new ConversionResult { RequestId = request.Id, Status = ConversionStatus.Completed };
        }
    }

    [Fact]
    public async Task ExecuteConversionAsync_WhenConversionTimesOut_ReturnsTimeoutErrorCode_AndDeletesPartialOutput()
    {
        var manager = new TemporaryFileManager();
        var slowService = new SlowConversionService();
        var detector = new MagickNetFormatDetector(new ConversionService([new MagickNetImageConverter()]));
        var history = new ConversionHistoryService();
        var options = new ConversionWorkflowOptions { ConversionTimeout = TimeSpan.FromMilliseconds(80) };
        var workflow = new ConversionWorkflowService(slowService, detector, manager, history, options);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            var stageResult = await workflow.StageUploadAsync(pngStream, "test.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            var targetFormat = new SupportedFormat
            {
                Id = "jpeg",
                DisplayName = "JPEG",
                Extension = ".jpg",
                MimeType = "image/jpeg",
                Category = ConversionCategory.Image
            };
            var conversionResult = await workflow.ExecuteConversionAsync(stageResult.File, targetFormat);

            Assert.Equal(ConversionStatus.Failed, conversionResult.Status);
            Assert.Equal(ConversionErrorCode.Timeout, conversionResult.ErrorCode);
            Assert.True(string.IsNullOrWhiteSpace(conversionResult.OutputFilePath) || !File.Exists(conversionResult.OutputFilePath));

            var historyEntry = history.GetByRequestId(conversionResult.RequestId);
            Assert.NotNull(historyEntry);
            Assert.Equal(ConversionStatus.Failed, historyEntry.Status);
            Assert.Equal(ConversionErrorCode.Timeout, historyEntry.ErrorCode);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    private sealed class CancelledConversionService : IConversionService
    {
        public IReadOnlyCollection<SupportedFormat> GetSupportedFormats() => [];
        public IReadOnlyCollection<SupportedFormat> GetSupportedTargetFormats(SupportedFormat source) => [];
        public IReadOnlyCollection<ConverterInfo> GetRegisteredConverters() => [];

        public Task<ConversionResult> ConvertAsync(ConversionRequest request, CancellationToken cancellationToken = default)
        {
            throw new OperationCanceledException(cancellationToken);
        }
    }

    [Fact]
    public async Task ExecuteConversionAsync_WhenUserCancels_ReturnsCancelledErrorCode_AndUpdatesHistory()
    {
        var manager = new TemporaryFileManager();
        var cancelledService = new CancelledConversionService();
        var detector = new MagickNetFormatDetector(new ConversionService([new MagickNetImageConverter()]));
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(cancelledService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            var stageResult = await workflow.StageUploadAsync(pngStream, "test.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            var targetFormat = new SupportedFormat
            {
                Id = "jpeg",
                DisplayName = "JPEG",
                Extension = ".jpg",
                MimeType = "image/jpeg",
                Category = ConversionCategory.Image
            };
            var conversionResult = await workflow.ExecuteConversionAsync(stageResult.File, targetFormat);

            Assert.Equal(ConversionStatus.Cancelled, conversionResult.Status);
            Assert.Equal(ConversionErrorCode.Cancelled, conversionResult.ErrorCode);

            var historyEntry = history.GetByRequestId(conversionResult.RequestId);
            Assert.NotNull(historyEntry);
            Assert.Equal(ConversionStatus.Cancelled, historyEntry.Status);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task ExecuteConversionAsync_WhenStagedFileWasDiscarded_ReturnsStorageUnavailable()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            var stageResult = await workflow.StageUploadAsync(pngStream, "test.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            await workflow.DiscardStagedFileAsync(stageResult.File);

            var targetFormat = conversionService
                .GetSupportedTargetFormats(stageResult.File.DetectedFormat)
                .First();

            var conversionResult = await workflow.ExecuteConversionAsync(stageResult.File, targetFormat);

            Assert.Equal(ConversionStatus.Failed, conversionResult.Status);
            Assert.Equal(ConversionErrorCode.StorageUnavailable, conversionResult.ErrorCode);
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task ExecuteConversionAsync_EnforcesMaxHistoryEntries_AndDeletesEvictedOutputFiles()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var options = new ConversionWorkflowOptions { MaxHistoryEntries = 2 };
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history, options);

        try
        {
            string? firstOutputPath = null;

            for (int i = 0; i < 3; i++)
            {
                await using MemoryStream pngStream = await CreatePngStreamAsync();
                var stageResult = await workflow.StageUploadAsync(pngStream, $"test{i}.png", pngStream.Length);
                Assert.NotNull(stageResult.File);

                var targetFormat = conversionService
                    .GetSupportedTargetFormats(stageResult.File.DetectedFormat)
                    .Single(f => f.Id == "jpeg");

                var conversionResult = await workflow.ExecuteConversionAsync(stageResult.File, targetFormat);
                Assert.True(conversionResult.IsSuccess);

                if (i == 0)
                {
                    firstOutputPath = conversionResult.OutputFilePath;
                    Assert.NotNull(firstOutputPath);
                }
            }

            var allEntries = history.GetAll();
            Assert.Equal(2, allEntries.Count);
            Assert.NotNull(firstOutputPath);
            Assert.False(File.Exists(firstOutputPath));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task ClearHistoryAsync_ClearsHistoryAndDeletesAllOutputFiles()
    {
        var manager = new TemporaryFileManager();
        var conversionService = new ConversionService([new MagickNetImageConverter()]);
        var detector = new MagickNetFormatDetector(conversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(conversionService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            var stageResult = await workflow.StageUploadAsync(pngStream, "test.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            var targetFormat = conversionService
                .GetSupportedTargetFormats(stageResult.File.DetectedFormat)
                .First();

            var conversionResult = await workflow.ExecuteConversionAsync(stageResult.File, targetFormat);
            Assert.True(conversionResult.IsSuccess);
            Assert.NotNull(conversionResult.OutputFilePath);
            Assert.True(File.Exists(conversionResult.OutputFilePath));

            await workflow.ClearHistoryAsync();

            Assert.Empty(history.GetAll());
            Assert.False(File.Exists(conversionResult.OutputFilePath));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task ExecuteConversionAsync_WhenHistoryClearedInFlight_CleansUpOrphanedOutputFile()
    {
        var manager = new TemporaryFileManager();
        var realConversionService = new ConversionService([new MagickNetImageConverter()]);
        var blockingService = new BlockingConversionService();
        var detector = new MagickNetFormatDetector(realConversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(blockingService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            StageUploadResult stageResult = await workflow.StageUploadAsync(pngStream, "inflight-clear.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            SupportedFormat jpegTarget = realConversionService
                .GetSupportedTargetFormats(stageResult.File.DetectedFormat)
                .Single(f => f.Id == "jpeg");

            Task<ConversionResult> conversionTask = workflow.ExecuteConversionAsync(stageResult.File, jpegTarget);
            string outputPath = await blockingService.WaitUntilStartedAsync();

            // Clear history while the conversion is still in flight.
            await workflow.ClearHistoryAsync();
            Assert.Empty(history.GetAll());

            // Allow conversion to write its output and finalize.
            blockingService.ReleaseWithOutput("fake-jpeg-bytes"u8.ToArray());
            ConversionResult result = await conversionTask;

            Assert.True(result.IsSuccess);
            Assert.Null(result.OutputFilePath);
            Assert.False(File.Exists(outputPath));
            Assert.False(workflow.TryGetDownloadableOutput(result.RequestId, out _, out _, out _));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task ExecuteConversionAsync_WhenHistoryEvictedInFlight_CleansUpOrphanedOutputFile()
    {
        var manager = new TemporaryFileManager();
        var realConversionService = new ConversionService([new MagickNetImageConverter()]);
        var blockingService = new BlockingConversionService();
        var detector = new MagickNetFormatDetector(realConversionService);
        var history = new ConversionHistoryService();
        var workflow = new ConversionWorkflowService(blockingService, detector, manager, history);

        try
        {
            await using MemoryStream pngStream = await CreatePngStreamAsync();
            StageUploadResult stageResult = await workflow.StageUploadAsync(pngStream, "inflight-evict.png", pngStream.Length);
            Assert.NotNull(stageResult.File);

            SupportedFormat jpegTarget = realConversionService
                .GetSupportedTargetFormats(stageResult.File.DetectedFormat)
                .Single(f => f.Id == "jpeg");

            Task<ConversionResult> conversionTask = workflow.ExecuteConversionAsync(stageResult.File, jpegTarget);
            string outputPath = await blockingService.WaitUntilStartedAsync();

            // Evict the in-flight entry from history before completion.
            IReadOnlyList<ConversionHistoryEntry> evicted = history.TrimToMaxCount(0);
            Assert.Single(evicted);
            Assert.Empty(history.GetAll());

            // Allow conversion to write its output and finalize.
            blockingService.ReleaseWithOutput("fake-jpeg-bytes"u8.ToArray());
            ConversionResult result = await conversionTask;

            Assert.True(result.IsSuccess);
            Assert.Null(result.OutputFilePath);
            Assert.False(File.Exists(outputPath));
            Assert.False(workflow.TryGetDownloadableOutput(result.RequestId, out _, out _, out _));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    private sealed class BlockingConversionService : IConversionService
    {
        private readonly TaskCompletionSource<string> _startedTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource<byte[]> _releaseTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public IReadOnlyCollection<ConverterInfo> GetRegisteredConverters() => Array.Empty<ConverterInfo>();

        public IReadOnlyCollection<SupportedFormat> GetSupportedFormats() => Array.Empty<SupportedFormat>();

        public IReadOnlyCollection<SupportedFormat> GetSupportedTargetFormats(SupportedFormat sourceFormat) => Array.Empty<SupportedFormat>();

        public Task<string> WaitUntilStartedAsync() => _startedTcs.Task;

        public void ReleaseWithOutput(byte[] outputBytes) => _releaseTcs.SetResult(outputBytes);

        public async Task<ConversionResult> ConvertAsync(ConversionRequest request, CancellationToken cancellationToken = default)
        {
            _startedTcs.TrySetResult(request.OutputFilePath);
            byte[] bytes = await _releaseTcs.Task.WaitAsync(cancellationToken);
            await File.WriteAllBytesAsync(request.OutputFilePath, bytes, cancellationToken);

            DateTimeOffset now = DateTimeOffset.UtcNow;
            return new ConversionResult
            {
                RequestId = request.Id,
                Status = ConversionStatus.Completed,
                OutputFilePath = request.OutputFilePath,
                StartedAtUtc = now,
                CompletedAtUtc = now
            };
        }
    }
}
