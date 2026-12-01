using System.Collections.Concurrent;
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace JestaConverter.Infrastructure.Services;

public sealed class ConversionWorkflowService : IConversionWorkflowService, IDisposable, IAsyncDisposable
{
    private readonly IConversionService _conversionService;
    private readonly IFileFormatDetector _formatDetector;
    private readonly ITemporaryFileManager _temporaryFileManager;
    private readonly IConversionHistoryService _historyService;
    private readonly ConversionWorkflowOptions _options;
    private readonly ILogger<ConversionWorkflowService> _logger;
    private readonly SemaphoreSlim _conversionSemaphore;
    private readonly ConcurrentDictionary<Guid, StagedFile> _stagedFiles = new();
    private int _disposed;

    public ConversionWorkflowService(
        IConversionService conversionService,
        IFileFormatDetector formatDetector,
        ITemporaryFileManager temporaryFileManager,
        IConversionHistoryService historyService,
        ConversionWorkflowOptions? options = null,
        ILogger<ConversionWorkflowService>? logger = null)
    {
        _conversionService = conversionService ?? throw new ArgumentNullException(nameof(conversionService));
        _formatDetector = formatDetector ?? throw new ArgumentNullException(nameof(formatDetector));
        _temporaryFileManager = temporaryFileManager ?? throw new ArgumentNullException(nameof(temporaryFileManager));
        _historyService = historyService ?? throw new ArgumentNullException(nameof(historyService));
        _options = options ?? new ConversionWorkflowOptions();
        _options.Validate();
        _logger = logger ?? NullLogger<ConversionWorkflowService>.Instance;
        _conversionSemaphore = new SemaphoreSlim(
            _options.MaxConcurrentConversions,
            _options.MaxConcurrentConversions);
    }

    public long MaxUploadFileSizeBytes => _options.MaxUploadFileSizeBytes;

    public ConversionWorkflowOptions Options => _options;

    public async Task<StageUploadResult> StageUploadAsync(
        Stream fileStream,
        string originalFileName,
        long fileSizeBytes,
        CancellationToken cancellationToken = default)
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref _disposed) != 0, this);
        ArgumentNullException.ThrowIfNull(fileStream);

        string safeOriginalName = SanitizeDisplayFileName(originalFileName);
        if (string.IsNullOrWhiteSpace(safeOriginalName))
        {
            return StageUploadResult.Failure(
                "The selected file could not be read.",
                ConversionErrorCode.InvalidOrMalformedInput);
        }

        if (fileSizeBytes <= 0)
        {
            return StageUploadResult.Failure(
                "The selected file is empty.",
                ConversionErrorCode.EmptyInput);
        }

        if (fileSizeBytes > _options.MaxUploadFileSizeBytes)
        {
            long maxMb = Math.Max(1, _options.MaxUploadFileSizeBytes / (1024 * 1024));
            return StageUploadResult.Failure(
                $"The selected file exceeds the {maxMb} MB limit.",
                ConversionErrorCode.InputSizeLimitExceeded);
        }

        string tempInputPath = _temporaryFileManager.CreateInputFilePath(safeOriginalName);
        long totalBytesWritten = 0;

        try
        {
            await using (var destination = new FileStream(
                tempInputPath,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None,
                bufferSize: 81920,
                options: FileOptions.Asynchronous))
            {
                byte[] buffer = new byte[81920];
                int bytesRead;

                while ((bytesRead = await fileStream.ReadAsync(buffer, cancellationToken)) > 0)
                {
                    totalBytesWritten += bytesRead;

                    if (totalBytesWritten > _options.MaxUploadFileSizeBytes)
                    {
                        await destination.DisposeAsync();
                        await TryDeleteTempFileAsync(tempInputPath);

                        long maxMb = Math.Max(1, _options.MaxUploadFileSizeBytes / (1024 * 1024));
                        return StageUploadResult.Failure(
                            $"The selected file exceeds the {maxMb} MB limit.",
                            ConversionErrorCode.InputSizeLimitExceeded);
                    }

                    await destination.WriteAsync(buffer.AsMemory(0, bytesRead), cancellationToken);
                }
            }

            if (totalBytesWritten == 0)
            {
                await TryDeleteTempFileAsync(tempInputPath);
                return StageUploadResult.Failure(
                    "The selected file is empty.",
                    ConversionErrorCode.EmptyInput);
            }

            FileDetectionResult detection = await _formatDetector.DetectAsync(
                tempInputPath,
                safeOriginalName,
                cancellationToken);

            if (!detection.IsSupported || detection.DetectedFormat is null)
            {
                await TryDeleteTempFileAsync(tempInputPath);
                ConversionErrorCode errorCode = detection.ErrorCode != ConversionErrorCode.None
                    ? detection.ErrorCode
                    : ConversionErrorCode.UnsupportedSourceFormat;

                return StageUploadResult.Failure(
                    detection.ErrorMessage ?? "This file format is not supported.",
                    errorCode);
            }

            var stagedFile = new StagedFile
            {
                TempFilePath = tempInputPath,
                OriginalFileName = safeOriginalName,
                FileSizeBytes = totalBytesWritten,
                DetectedFormat = detection.DetectedFormat,
                Width = detection.Width,
                Height = detection.Height
            };

            _stagedFiles[stagedFile.Id] = stagedFile;

            return StageUploadResult.Success(stagedFile);
        }
        catch (OperationCanceledException)
        {
            await TryDeleteTempFileAsync(tempInputPath);
            throw;
        }
        catch (IOException ex)
        {
            _logger.LogWarning(ex, "I/O error while staging uploaded file.");
            await TryDeleteTempFileAsync(tempInputPath);
            return StageUploadResult.Failure(
                "Unable to access temporary storage for the uploaded file.",
                ConversionErrorCode.StorageUnavailable);
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogWarning(ex, "Access denied while staging uploaded file.");
            await TryDeleteTempFileAsync(tempInputPath);
            return StageUploadResult.Failure(
                "Unable to access temporary storage for the uploaded file.",
                ConversionErrorCode.StorageUnavailable);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error while staging uploaded file.");
            await TryDeleteTempFileAsync(tempInputPath);
            return StageUploadResult.Failure(
                "The selected file could not be read.",
                ConversionErrorCode.UnexpectedError);
        }
    }

    public async Task<ConversionResult> ExecuteConversionAsync(
        StagedFile stagedFile,
        SupportedFormat targetFormat,
        CancellationToken cancellationToken = default)
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref _disposed) != 0, this);
        ArgumentNullException.ThrowIfNull(stagedFile);
        ArgumentNullException.ThrowIfNull(targetFormat);

        DateTimeOffset startedAt = DateTimeOffset.UtcNow;

        if (string.IsNullOrWhiteSpace(stagedFile.TempFilePath) ||
            !_temporaryFileManager.IsManagedFile(stagedFile.TempFilePath) ||
            !File.Exists(stagedFile.TempFilePath))
        {
            _logger.LogWarning(
                "Staged input file for staged ID {StagedFileId} is missing or unmanaged.",
                stagedFile.Id);

            return CreateWorkflowResult(
                Guid.NewGuid(),
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.StorageUnavailable,
                "The staged input file is no longer available. Please re-select the file.");
        }

        string outputPath = _temporaryFileManager.CreateOutputFilePath(
            stagedFile.OriginalFileName,
            targetFormat.Extension);

        var request = new ConversionRequest
        {
            SourceFilePath = stagedFile.TempFilePath,
            SourceFileName = stagedFile.OriginalFileName,
            OutputFilePath = outputPath,
            SourceFileSizeBytes = stagedFile.FileSizeBytes,
            SourceFormat = stagedFile.DetectedFormat,
            TargetFormat = targetFormat
        };

        _historyService.Add(request);
        _historyService.Update(new ConversionResult
        {
            RequestId = request.Id,
            Status = ConversionStatus.Processing,
            StartedAtUtc = startedAt
        });

        bool semaphoreAcquired = false;
        CancellationTokenSource? timeoutCts = null;
        ConversionResult finalResult;

        try
        {
            await _conversionSemaphore.WaitAsync(cancellationToken);
            semaphoreAcquired = true;

            timeoutCts = new CancellationTokenSource();
            timeoutCts.CancelAfter(_options.ConversionTimeout);

            using var linkedCts = CancellationTokenSource.CreateLinkedTokenSource(
                cancellationToken,
                timeoutCts.Token);

            ConversionResult rawResult = await _conversionService.ConvertAsync(request, linkedCts.Token);
            finalResult = await FinalizeConversionResultAsync(
                rawResult,
                request,
                stagedFile,
                targetFormat,
                outputPath,
                startedAt,
                cancellationToken,
                timeoutCts);
        }
        catch (OperationCanceledException)
        {
            await TryDeleteTempFileAsync(outputPath);
            finalResult = MapCancellationOrTimeout(request.Id, startedAt, cancellationToken, timeoutCts);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during conversion {RequestId}.", request.Id);
            await TryDeleteTempFileAsync(outputPath);

            finalResult = CreateWorkflowResult(
                request.Id,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.UnexpectedError,
                "An unexpected error occurred during conversion.");
        }
        finally
        {
            timeoutCts?.Dispose();
            if (semaphoreAcquired)
            {
                _conversionSemaphore.Release();
            }
        }

        bool historyUpdated = _historyService.Update(finalResult);
        if (!historyUpdated)
        {
            // The history entry was cleared or evicted while this conversion was in flight;
            // delete any produced output file so it cannot be orphaned on disk.
            if (!string.IsNullOrWhiteSpace(finalResult.OutputFilePath))
            {
                await TryDeleteTempFileAsync(finalResult.OutputFilePath);
            }

            if (!string.Equals(finalResult.OutputFilePath, outputPath, StringComparison.OrdinalIgnoreCase))
            {
                await TryDeleteTempFileAsync(outputPath);
            }

            _logger.LogInformation(
                "Conversion {RequestId} finished after its history entry was cleared or evicted; cleaned up orphaned output.",
                request.Id);

            finalResult = finalResult with
            {
                OutputFilePath = null
            };
        }

        IReadOnlyList<ConversionHistoryEntry> evicted =
            _historyService.TrimToMaxCount(_options.MaxHistoryEntries);

        foreach (ConversionHistoryEntry entry in evicted)
        {
            if (!string.IsNullOrWhiteSpace(entry.OutputFilePath) &&
                _temporaryFileManager.IsManagedFile(entry.OutputFilePath))
            {
                await TryDeleteTempFileAsync(entry.OutputFilePath);
            }
        }

        return finalResult;
    }

    public async Task DiscardStagedFileAsync(StagedFile? stagedFile)
    {
        if (stagedFile is null)
        {
            return;
        }

        _stagedFiles.TryRemove(stagedFile.Id, out _);
        await TryDeleteTempFileAsync(stagedFile.TempFilePath);
    }

    public StagedFile? GetStagedFile(Guid stagedFileId)
    {
        if (!_stagedFiles.TryGetValue(stagedFileId, out StagedFile? stagedFile) ||
            string.IsNullOrWhiteSpace(stagedFile.TempFilePath) ||
            !_temporaryFileManager.IsManagedFile(stagedFile.TempFilePath) ||
            !File.Exists(stagedFile.TempFilePath))
        {
            return null;
        }

        return stagedFile;
    }

    public async Task ClearHistoryAsync(CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        IReadOnlyList<ConversionHistoryEntry> entries = _historyService.ClearAndReturnAll();

        foreach (ConversionHistoryEntry entry in entries)
        {
            if (!string.IsNullOrWhiteSpace(entry.OutputFilePath) &&
                _temporaryFileManager.IsManagedFile(entry.OutputFilePath))
            {
                await TryDeleteTempFileAsync(entry.OutputFilePath);
            }
        }
    }

    public bool TryGetStagedPreview(
        Guid stagedFileId,
        out string filePath,
        out string contentType)
    {
        filePath = string.Empty;
        contentType = string.Empty;

        if (!_stagedFiles.TryGetValue(stagedFileId, out StagedFile? stagedFile) ||
            string.IsNullOrWhiteSpace(stagedFile.TempFilePath) ||
            !_temporaryFileManager.IsManagedFile(stagedFile.TempFilePath) ||
            !File.Exists(stagedFile.TempFilePath))
        {
            return false;
        }

        filePath = stagedFile.TempFilePath;
        contentType = string.IsNullOrWhiteSpace(stagedFile.DetectedFormat.MimeType)
            ? "application/octet-stream"
            : stagedFile.DetectedFormat.MimeType;

        return true;
    }

    public bool TryGetDownloadableOutput(
        Guid requestId,
        out string filePath,
        out string downloadFileName,
        out string contentType)
    {
        filePath = string.Empty;
        downloadFileName = string.Empty;
        contentType = string.Empty;

        ConversionHistoryEntry? entry = _historyService.GetByRequestId(requestId);
        if (entry is null ||
            !entry.IsSuccess ||
            string.IsNullOrWhiteSpace(entry.OutputFilePath) ||
            !_temporaryFileManager.IsManagedFile(entry.OutputFilePath) ||
            !File.Exists(entry.OutputFilePath))
        {
            return false;
        }

        filePath = entry.OutputFilePath;
        downloadFileName = !string.IsNullOrWhiteSpace(entry.OutputFileName)
            ? entry.OutputFileName
            : BuildFriendlyOutputFileName(entry.SourceFileName, entry.TargetFormat.Extension);
        contentType = string.IsNullOrWhiteSpace(entry.TargetFormat.MimeType)
            ? "application/octet-stream"
            : entry.TargetFormat.MimeType;

        return true;
    }

    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0)
        {
            return;
        }

        foreach (Guid key in _stagedFiles.Keys.ToArray())
        {
            if (_stagedFiles.TryRemove(key, out StagedFile? staged))
            {
                TryDeleteTempFileSync(staged.TempFilePath);
            }
        }

        _conversionSemaphore.Dispose();
    }

    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0)
        {
            return;
        }

        List<StagedFile> remaining = [];
        foreach (Guid key in _stagedFiles.Keys.ToArray())
        {
            if (_stagedFiles.TryRemove(key, out StagedFile? staged))
            {
                remaining.Add(staged);
            }
        }

        foreach (StagedFile staged in remaining)
        {
            await TryDeleteTempFileAsync(staged.TempFilePath);
        }

        _conversionSemaphore.Dispose();
    }

    private async Task<ConversionResult> FinalizeConversionResultAsync(
        ConversionResult rawResult,
        ConversionRequest request,
        StagedFile stagedFile,
        SupportedFormat targetFormat,
        string outputPath,
        DateTimeOffset startedAt,
        CancellationToken callerCancellationToken,
        CancellationTokenSource timeoutCts)
    {
        if (rawResult.Status == ConversionStatus.Cancelled)
        {
            await TryDeleteTempFileAsync(outputPath);
            return MapCancellationOrTimeout(request.Id, startedAt, callerCancellationToken, timeoutCts);
        }

        if (!rawResult.IsSuccess)
        {
            await TryDeleteTempFileAsync(outputPath);
            if (!string.IsNullOrWhiteSpace(rawResult.OutputFilePath) &&
                !string.Equals(rawResult.OutputFilePath, outputPath, StringComparison.OrdinalIgnoreCase))
            {
                await TryDeleteTempFileAsync(rawResult.OutputFilePath);
            }

            return rawResult with
            {
                OutputFilePath = null,
                OutputFileName = null,
                OutputFileSizeBytes = null,
                ErrorCode = rawResult.ErrorCode != ConversionErrorCode.None
                    ? rawResult.ErrorCode
                    : ConversionErrorCode.ConversionEngineFailure
            };
        }

        string? resolvedOutputPath = rawResult.OutputFilePath;
        if (string.IsNullOrWhiteSpace(resolvedOutputPath) ||
            !_temporaryFileManager.IsManagedFile(resolvedOutputPath) ||
            !File.Exists(resolvedOutputPath))
        {
            await TryDeleteTempFileAsync(outputPath);
            if (!string.IsNullOrWhiteSpace(resolvedOutputPath) &&
                !string.Equals(resolvedOutputPath, outputPath, StringComparison.OrdinalIgnoreCase))
            {
                await TryDeleteTempFileAsync(resolvedOutputPath);
            }

            _logger.LogWarning(
                "Conversion {RequestId} reported success but output file was missing or unmanaged.",
                request.Id);

            return CreateWorkflowResult(
                request.Id,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.OutputWriteFailed,
                "The converted output file could not be verified.");
        }

        var outputInfo = new FileInfo(resolvedOutputPath);
        if (outputInfo.Length <= 0)
        {
            await TryDeleteTempFileAsync(resolvedOutputPath);
            _logger.LogWarning("Conversion {RequestId} produced an empty output file.", request.Id);

            return CreateWorkflowResult(
                request.Id,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.OutputWriteFailed,
                "Conversion produced an empty output file.");
        }

        if (outputInfo.Length > _options.MaxOutputFileSizeBytes)
        {
            await TryDeleteTempFileAsync(resolvedOutputPath);
            long maxOutputMb = Math.Max(1, _options.MaxOutputFileSizeBytes / (1024 * 1024));
            _logger.LogWarning(
                "Conversion {RequestId} output ({OutputBytes} bytes) exceeded max output size ({MaxBytes} bytes).",
                request.Id,
                outputInfo.Length,
                _options.MaxOutputFileSizeBytes);

            return CreateWorkflowResult(
                request.Id,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.OutputSizeLimitExceeded,
                $"The converted output exceeds the {maxOutputMb} MB size limit.");
        }

        string friendlyOutputName = BuildFriendlyOutputFileName(
            stagedFile.OriginalFileName,
            targetFormat.Extension);

        return rawResult with
        {
            OutputFileName = friendlyOutputName,
            OutputFileSizeBytes = outputInfo.Length
        };
    }

    private ConversionResult MapCancellationOrTimeout(
        Guid requestId,
        DateTimeOffset startedAt,
        CancellationToken callerCancellationToken,
        CancellationTokenSource? timeoutCts)
    {
        if (!callerCancellationToken.IsCancellationRequested &&
            timeoutCts is not null &&
            timeoutCts.IsCancellationRequested)
        {
            _logger.LogWarning(
                "Conversion {RequestId} timed out after {Timeout}.",
                requestId,
                _options.ConversionTimeout);

            return CreateWorkflowResult(
                requestId,
                ConversionStatus.Failed,
                startedAt,
                ConversionErrorCode.Timeout,
                "The conversion timed out. Try a smaller file or a different format.");
        }

        _logger.LogInformation("Conversion {RequestId} was cancelled.", requestId);

        return CreateWorkflowResult(
            requestId,
            ConversionStatus.Cancelled,
            startedAt,
            ConversionErrorCode.Cancelled,
            "Conversion was cancelled.");
    }

    private static ConversionResult CreateWorkflowResult(
        Guid requestId,
        ConversionStatus status,
        DateTimeOffset startedAt,
        ConversionErrorCode errorCode,
        string errorMessage)
    {
        return new ConversionResult
        {
            RequestId = requestId,
            Status = status,
            ErrorCode = errorCode,
            ErrorMessage = errorMessage,
            StartedAtUtc = startedAt,
            CompletedAtUtc = DateTimeOffset.UtcNow
        };
    }

    private async Task TryDeleteTempFileAsync(string path)
    {
        try
        {
            if (!string.IsNullOrWhiteSpace(path) && _temporaryFileManager.IsManagedFile(path))
            {
                await _temporaryFileManager.DeleteFileAsync(path);
            }
        }
        catch (Exception ex)
        {
            // Cleanup failure should not obscure workflow results.
            _logger.LogWarning(ex, "Failed to delete temporary file during workflow cleanup.");
        }
    }

    private void TryDeleteTempFileSync(string path)
    {
        try
        {
            if (!string.IsNullOrWhiteSpace(path) &&
                _temporaryFileManager.IsManagedFile(path) &&
                File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to delete temporary file during workflow disposal.");
        }
    }

    private static string SanitizeDisplayFileName(string originalFileName)
    {
        if (string.IsNullOrWhiteSpace(originalFileName))
        {
            return string.Empty;
        }

        // Strip both '/' and '\' directory segments regardless of host OS.
        string[] segments = originalFileName
            .Trim()
            .Split(['/', '\\'], StringSplitOptions.RemoveEmptyEntries);

        if (segments.Length == 0)
        {
            return string.Empty;
        }

        string fileName = segments[^1];
        char[] invalidChars = Path.GetInvalidFileNameChars();
        string sanitized = new string(fileName
            .Where(c => !char.IsControl(c) && !invalidChars.Contains(c))
            .ToArray())
            .Trim();

        if (string.IsNullOrWhiteSpace(sanitized) ||
            sanitized is "." or ".." ||
            sanitized.All(c => c == '.'))
        {
            return string.Empty;
        }

        return sanitized;
    }

    private static string BuildFriendlyOutputFileName(string sourceFileName, string targetExtension)
    {
        string baseName = Path.GetFileNameWithoutExtension(SanitizeDisplayFileName(sourceFileName));
        if (string.IsNullOrWhiteSpace(baseName))
        {
            baseName = "converted";
        }

        string normalizedExtension = targetExtension.StartsWith('.')
            ? targetExtension.ToLowerInvariant()
            : $".{targetExtension.ToLowerInvariant()}";

        return $"{baseName}{normalizedExtension}";
    }
}
