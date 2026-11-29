using System.Collections.Concurrent;
using JestaConverter.Core.Enums;
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;

namespace JestaConverter.Infrastructure.Services;

public sealed class ConversionWorkflowService : IConversionWorkflowService
{
    private readonly IConversionService _conversionService;
    private readonly IFileFormatDetector _formatDetector;
    private readonly ITemporaryFileManager _temporaryFileManager;
    private readonly IConversionHistoryService _historyService;
    private readonly ConversionWorkflowOptions _options;
    private readonly ConcurrentDictionary<Guid, StagedFile> _stagedFiles = new();

    public ConversionWorkflowService(
        IConversionService conversionService,
        IFileFormatDetector formatDetector,
        ITemporaryFileManager temporaryFileManager,
        IConversionHistoryService historyService,
        ConversionWorkflowOptions? options = null)
    {
        _conversionService = conversionService;
        _formatDetector = formatDetector;
        _temporaryFileManager = temporaryFileManager;
        _historyService = historyService;
        _options = options ?? new ConversionWorkflowOptions();
    }

    public long MaxUploadFileSizeBytes => _options.MaxUploadFileSizeBytes;

    public async Task<StageUploadResult> StageUploadAsync(
        Stream fileStream,
        string originalFileName,
        long fileSizeBytes,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(fileStream);

        string safeOriginalName = SanitizeDisplayFileName(originalFileName);
        if (string.IsNullOrWhiteSpace(safeOriginalName))
        {
            return StageUploadResult.Failure("The selected file could not be read.");
        }

        if (fileSizeBytes <= 0)
        {
            return StageUploadResult.Failure("The selected file is empty.");
        }

        if (fileSizeBytes > _options.MaxUploadFileSizeBytes)
        {
            long maxMb = Math.Max(1, _options.MaxUploadFileSizeBytes / (1024 * 1024));
            return StageUploadResult.Failure($"The selected file exceeds the {maxMb} MB limit.");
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
                        return StageUploadResult.Failure($"The selected file exceeds the {maxMb} MB limit.");
                    }

                    await destination.WriteAsync(buffer.AsMemory(0, bytesRead), cancellationToken);
                }
            }

            if (totalBytesWritten == 0)
            {
                await TryDeleteTempFileAsync(tempInputPath);
                return StageUploadResult.Failure("The selected file is empty.");
            }

            FileDetectionResult detection = await _formatDetector.DetectAsync(
                tempInputPath,
                safeOriginalName,
                cancellationToken);

            if (!detection.IsSupported || detection.DetectedFormat is null)
            {
                await TryDeleteTempFileAsync(tempInputPath);
                return StageUploadResult.Failure(
                    detection.ErrorMessage ?? "This file format is not supported.");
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
        catch (Exception)
        {
            await TryDeleteTempFileAsync(tempInputPath);
            return StageUploadResult.Failure("The selected file could not be read.");
        }
    }

    public async Task<ConversionResult> ExecuteConversionAsync(
        StagedFile stagedFile,
        SupportedFormat targetFormat,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(stagedFile);
        ArgumentNullException.ThrowIfNull(targetFormat);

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

        DateTimeOffset startedAt = DateTimeOffset.UtcNow;
        _historyService.Update(new ConversionResult
        {
            RequestId = request.Id,
            Status = ConversionStatus.Processing,
            StartedAtUtc = startedAt
        });

        ConversionResult rawResult = await _conversionService.ConvertAsync(request, cancellationToken);

        string? friendlyOutputName = rawResult.IsSuccess
            ? BuildFriendlyOutputFileName(stagedFile.OriginalFileName, targetFormat.Extension)
            : null;

        long? outputFileSizeBytes = null;
        if (rawResult.IsSuccess &&
            !string.IsNullOrWhiteSpace(rawResult.OutputFilePath) &&
            File.Exists(rawResult.OutputFilePath))
        {
            outputFileSizeBytes = new FileInfo(rawResult.OutputFilePath).Length;
        }

        ConversionResult finalResult = rawResult with
        {
            OutputFileName = friendlyOutputName,
            OutputFileSizeBytes = outputFileSizeBytes
        };

        _historyService.Update(finalResult);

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
        IReadOnlyList<ConversionHistoryEntry> entries = _historyService.GetAll();
        _historyService.Clear();

        foreach (ConversionHistoryEntry entry in entries)
        {
            cancellationToken.ThrowIfCancellationRequested();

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

    private async Task TryDeleteTempFileAsync(string path)
    {
        try
        {
            if (_temporaryFileManager.IsManagedFile(path))
            {
                await _temporaryFileManager.DeleteFileAsync(path);
            }
        }
        catch
        {
            // Cleanup failure should not obscure workflow results.
        }
    }

    private static string SanitizeDisplayFileName(string originalFileName)
    {
        if (string.IsNullOrWhiteSpace(originalFileName))
        {
            return string.Empty;
        }

        // Strip any directory segments supplied by the client.
        string fileName = Path.GetFileName(originalFileName.Trim());
        char[] invalidChars = Path.GetInvalidFileNameChars();

        return new string(fileName.Where(c => !invalidChars.Contains(c)).ToArray());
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
