using JestaConverter.Core.Models;

namespace JestaConverter.Core.Interfaces;

public interface IConversionWorkflowService
{
    long MaxUploadFileSizeBytes { get; }

    ConversionWorkflowOptions Options { get; }

    Task<StageUploadResult> StageUploadAsync(
        Stream fileStream,
        string originalFileName,
        long fileSizeBytes,
        CancellationToken cancellationToken = default);

    Task<ConversionResult> ExecuteConversionAsync(
        StagedFile stagedFile,
        SupportedFormat targetFormat,
        CancellationToken cancellationToken = default);

    Task DiscardStagedFileAsync(StagedFile? stagedFile);

    StagedFile? GetStagedFile(Guid stagedFileId);

    Task ClearHistoryAsync(CancellationToken cancellationToken = default);

    bool TryGetStagedPreview(
        Guid stagedFileId,
        out string filePath,
        out string contentType);

    bool TryGetDownloadableOutput(
        Guid requestId,
        out string filePath,
        out string downloadFileName,
        out string contentType);
}
