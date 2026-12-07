using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;
using Microsoft.AspNetCore.Components;

namespace JestaConverter.Client.Services;

/// <summary>
/// Coordinates browser-local file staging, worker inspection, conversion, preview URLs, and downloads
/// using lightweight JavaScript object handles so large binaries stay out of Blazor WASM memory.
/// </summary>
public interface IBrowserConversionService : IAsyncDisposable
{
    Task<ClientServiceResult<IReadOnlyList<ClientStagedFile>>> StageFilesFromInputAsync(
        ElementReference inputElement,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientStagedFile>> StageBytesAsync(
        byte[] bytes,
        string fileName,
        string mimeType,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<IAsyncDisposable>> AttachDropZoneAsync(
        ElementReference dropZoneElement,
        Func<IReadOnlyList<ClientStagedFile>, Task> onFilesDropped,
        Func<bool, Task>? onDragStateChanged = null,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientFileInspectionResult>> InspectAsync(
        string handleId,
        ConversionCategory category,
        ClientConversionOptions? options = null,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientConversionOutput>> ConvertAsync(
        string handleId,
        ConversionCategory category,
        string sourceFormatId,
        ClientFormatDescriptor targetFormat,
        ClientConversionOptions? options = null,
        int? sourceWidth = null,
        int? sourceHeight = null,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientConversionOutput>> CombineImagesToPdfAsync(
        IReadOnlyList<string> handleIds,
        ClientConversionOptions? options = null,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult> DownloadOutputAsync(
        string outputId,
        string? fileNameOverride = null,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientBatchZipResult>> DownloadBatchZipAsync(
        IReadOnlyList<string> outputIds,
        string zipFileName,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientBatchZipResult>> PackageBatchZipAsync(
        IReadOnlyList<string> outputIds,
        string zipFileName,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<string?>> GetPreviewUrlAsync(
        string handleOrOutputId,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult> RevokePreviewUrlAsync(
        string handleOrOutputId,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult> ReleaseStagedFileAsync(
        string handleId,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult> ReleaseOutputAsync(
        string outputId,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult> ReleaseAllAsync(CancellationToken cancellationToken = default);

    Task<ClientServiceResult<string>> GetEngineStatusAsync(
        ConversionCategory category,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult> TerminateEngineAsync(
        ConversionCategory? category = null,
        CancellationToken cancellationToken = default);
}
