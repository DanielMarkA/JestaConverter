using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;

namespace JestaConverter.Client.Services;

/// <summary>
/// Default JSInterop implementation of <see cref="IBrowserConversionService"/> backed by <c>blazor-bridge.js</c>.
/// </summary>
public sealed class BrowserConversionService : IBrowserConversionService
{
    private readonly BlazorBridgeClient _bridge;
    private bool _disposed;

    public BrowserConversionService(BlazorBridgeClient bridge)
    {
        _bridge = bridge ?? throw new ArgumentNullException(nameof(bridge));
    }

    public Task<ClientServiceResult<IReadOnlyList<ClientStagedFile>>> StageFilesFromInputAsync(
        ElementReference inputElement,
        CancellationToken cancellationToken = default) =>
        _bridge.InvokeEnvelopeAsync<IReadOnlyList<ClientStagedFile>>(
            "stageFilesFromInput",
            cancellationToken,
            ConversionErrorCode.InvalidOrMalformedInput,
            "Could not stage the selected files.",
            inputElement);

    public Task<ClientServiceResult<ClientStagedFile>> StageBytesAsync(
        byte[] bytes,
        string fileName,
        string mimeType,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        return _bridge.InvokeEnvelopeAsync<ClientStagedFile>(
            "stageBytes",
            cancellationToken,
            ConversionErrorCode.InvalidOrMalformedInput,
            "Could not stage file bytes.",
            bytes,
            fileName,
            mimeType);
    }

    public async Task<ClientServiceResult<IAsyncDisposable>> AttachDropZoneAsync(
        ElementReference dropZoneElement,
        Func<IReadOnlyList<ClientStagedFile>, Task> onFilesDropped,
        Func<bool, Task>? onDragStateChanged = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(onFilesDropped);

        var adapter = new DropZoneCallbackAdapter(onFilesDropped, onDragStateChanged);
        var dotNetRef = DotNetObjectReference.Create(adapter);

        var registerResult = await _bridge.InvokeDirectAsync<string?>(
            "registerDropZone",
            cancellationToken,
            ConversionErrorCode.UnexpectedError,
            "Could not initialize drag-and-drop handler.",
            dropZoneElement,
            dotNetRef,
            nameof(DropZoneCallbackAdapter.OnFilesDroppedAsync),
            onDragStateChanged is not null ? nameof(DropZoneCallbackAdapter.OnDragStateChangedAsync) : null);

        if (!registerResult.IsSuccess || string.IsNullOrWhiteSpace(registerResult.Value))
        {
            dotNetRef.Dispose();
            return ClientServiceResult<IAsyncDisposable>.Failure(
                registerResult.Error ?? new ClientServiceError(
                    ConversionErrorCode.UnexpectedError,
                    "Could not initialize drag-and-drop handler."));
        }

        IAsyncDisposable handle = new DropZoneRegistration(_bridge, registerResult.Value, dotNetRef);
        return ClientServiceResult<IAsyncDisposable>.Success(handle);
    }

    public Task<ClientServiceResult<ClientFileInspectionResult>> InspectAsync(
        string handleId,
        ConversionCategory category,
        ClientConversionOptions? options = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(handleId);
        return ExecuteCancellableAsync<ClientFileInspectionResult>(
            "inspectFile",
            ConversionErrorCode.InvalidOrMalformedInput,
            "The file could not be inspected.",
            cancellationToken,
            operationId => [handleId, JsContractMapper.ToJsCategory(category), options, operationId]);
    }

    public Task<ClientServiceResult<ClientConversionOutput>> ConvertAsync(
        string handleId,
        ConversionCategory category,
        string sourceFormatId,
        ClientFormatDescriptor targetFormat,
        ClientConversionOptions? options = null,
        int? sourceWidth = null,
        int? sourceHeight = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(handleId);
        ArgumentNullException.ThrowIfNull(targetFormat);

        return ExecuteCancellableAsync<ClientConversionOutput>(
            "convertFile",
            ConversionErrorCode.ConversionEngineFailure,
            "The file could not be converted.",
            cancellationToken,
            operationId =>
            [
                handleId,
                JsContractMapper.ToJsCategory(category),
                sourceFormatId,
                targetFormat,
                options,
                sourceWidth,
                sourceHeight,
                operationId
            ]);
    }

    public Task<ClientServiceResult<ClientConversionOutput>> CombineImagesToPdfAsync(
        IReadOnlyList<string> handleIds,
        ClientConversionOptions? options = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(handleIds);
        return ExecuteCancellableAsync<ClientConversionOutput>(
            "imagesToPdf",
            ConversionErrorCode.ConversionEngineFailure,
            "Could not combine images into PDF.",
            cancellationToken,
            operationId => [handleIds, options, operationId]);
    }

    public Task<ClientServiceResult> DownloadOutputAsync(
        string outputId,
        string? fileNameOverride = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(outputId);
        return _bridge.InvokeVoidEnvelopeAsync(
            "downloadOutput",
            cancellationToken,
            ConversionErrorCode.InvalidOrMalformedInput,
            "Could not start file download.",
            outputId,
            fileNameOverride);
    }

    public Task<ClientServiceResult<ClientBatchZipResult>> DownloadBatchZipAsync(
        IReadOnlyList<string> outputIds,
        string zipFileName,
        CancellationToken cancellationToken = default) =>
        PackageBatchZipCoreAsync(outputIds, zipFileName, triggerDownload: true, cancellationToken);

    public Task<ClientServiceResult<ClientBatchZipResult>> PackageBatchZipAsync(
        IReadOnlyList<string> outputIds,
        string zipFileName,
        CancellationToken cancellationToken = default) =>
        PackageBatchZipCoreAsync(outputIds, zipFileName, triggerDownload: false, cancellationToken);

    public Task<ClientServiceResult<string?>> GetPreviewUrlAsync(
        string handleOrOutputId,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(handleOrOutputId);
        return _bridge.InvokeDirectAsync<string?>(
            "getPreviewUrl",
            cancellationToken,
            ConversionErrorCode.UnexpectedError,
            "Could not create preview URL.",
            handleOrOutputId);
    }

    public async Task<ClientServiceResult> RevokePreviewUrlAsync(
        string handleOrOutputId,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(handleOrOutputId);
        var result = await _bridge.InvokeDirectAsync<object?>(
            "revokePreviewUrl",
            cancellationToken,
            ConversionErrorCode.UnexpectedError,
            "Could not revoke preview URL.",
            handleOrOutputId);

        return result.IsSuccess ? ClientServiceResult.Success() : ClientServiceResult.Failure(result.Error!);
    }

    public async Task<ClientServiceResult> ReleaseStagedFileAsync(
        string handleId,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(handleId);
        var result = await _bridge.InvokeDirectAsync<object?>(
            "releaseStagedFile",
            cancellationToken,
            ConversionErrorCode.UnexpectedError,
            "Could not release staged file handle.",
            handleId);

        return result.IsSuccess ? ClientServiceResult.Success() : ClientServiceResult.Failure(result.Error!);
    }

    public async Task<ClientServiceResult> ReleaseOutputAsync(
        string outputId,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(outputId);
        var result = await _bridge.InvokeDirectAsync<object?>(
            "releaseOutput",
            cancellationToken,
            ConversionErrorCode.UnexpectedError,
            "Could not release output handle.",
            outputId);

        return result.IsSuccess ? ClientServiceResult.Success() : ClientServiceResult.Failure(result.Error!);
    }

    public async Task<ClientServiceResult> ReleaseAllAsync(CancellationToken cancellationToken = default)
    {
        var result = await _bridge.InvokeDirectAsync<object?>(
            "releaseAll",
            cancellationToken,
            ConversionErrorCode.UnexpectedError,
            "Could not release staged handles.");

        return result.IsSuccess ? ClientServiceResult.Success() : ClientServiceResult.Failure(result.Error!);
    }

    public Task<ClientServiceResult<string>> GetEngineStatusAsync(
        ConversionCategory category,
        CancellationToken cancellationToken = default) =>
        _bridge.InvokeDirectAsync<string>(
            "getEngineStatus",
            cancellationToken,
            ConversionErrorCode.ConversionEngineFailure,
            "Could not query conversion engine status.",
            JsContractMapper.ToJsCategory(category));

    public async Task<ClientServiceResult> TerminateEngineAsync(
        ConversionCategory? category = null,
        CancellationToken cancellationToken = default)
    {
        var jsCategory = category.HasValue ? JsContractMapper.ToJsCategory(category.Value) : null;
        var result = await _bridge.InvokeDirectAsync<object?>(
            "terminateEngine",
            cancellationToken,
            ConversionErrorCode.ConversionEngineFailure,
            "Could not terminate conversion engine.",
            jsCategory);

        return result.IsSuccess ? ClientServiceResult.Success() : ClientServiceResult.Failure(result.Error!);
    }

    public async ValueTask DisposeAsync()
    {
        if (_disposed)
        {
            return;
        }

        _disposed = true;
        if (_bridge.IsModuleLoaded)
        {
            await _bridge.InvokeFireAndForgetAsync("releaseAll");
        }
    }

    private Task<ClientServiceResult<ClientBatchZipResult>> PackageBatchZipCoreAsync(
        IReadOnlyList<string> outputIds,
        string zipFileName,
        bool triggerDownload,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(outputIds);
        return ExecuteCancellableAsync<ClientBatchZipResult>(
            "packageBatchZip",
            ConversionErrorCode.OutputSizeLimitExceeded,
            "Could not package batch ZIP archive.",
            cancellationToken,
            operationId => [outputIds, zipFileName, triggerDownload, operationId]);
    }

    private async Task<ClientServiceResult<T>> ExecuteCancellableAsync<T>(
        string identifier,
        ConversionErrorCode fallbackCode,
        string fallbackMessage,
        CancellationToken cancellationToken,
        Func<string, object?[]> buildArgs)
    {
        if (cancellationToken.IsCancellationRequested)
        {
            return ClientServiceResult<T>.Failure(
                ConversionErrorCode.Cancelled,
                "Operation cancelled.",
                isCancelled: true);
        }

        var operationId = Guid.NewGuid().ToString("N");
        using var registration = cancellationToken.CanBeCanceled
            ? cancellationToken.Register(() => _ = _bridge.InvokeFireAndForgetAsync("cancelOperation", operationId))
            : default;

        return await _bridge.InvokeEnvelopeAsync<T>(
            identifier,
            cancellationToken,
            fallbackCode,
            fallbackMessage,
            buildArgs(operationId));
    }

    private sealed class DropZoneCallbackAdapter
    {
        private readonly Func<IReadOnlyList<ClientStagedFile>, Task> _onFilesDropped;
        private readonly Func<bool, Task>? _onDragStateChanged;

        public DropZoneCallbackAdapter(
            Func<IReadOnlyList<ClientStagedFile>, Task> onFilesDropped,
            Func<bool, Task>? onDragStateChanged)
        {
            _onFilesDropped = onFilesDropped;
            _onDragStateChanged = onDragStateChanged;
        }

        [JSInvokable]
        public Task OnFilesDroppedAsync(IReadOnlyList<ClientStagedFile> files) =>
            _onFilesDropped(files ?? []);

        [JSInvokable]
        public Task OnDragStateChangedAsync(bool isDragging) =>
            _onDragStateChanged is not null ? _onDragStateChanged(isDragging) : Task.CompletedTask;
    }

    private sealed class DropZoneRegistration : IAsyncDisposable
    {
        private readonly BlazorBridgeClient _bridge;
        private readonly string _dropZoneId;
        private readonly DotNetObjectReference<DropZoneCallbackAdapter> _dotNetRef;
        private bool _disposed;

        public DropZoneRegistration(
            BlazorBridgeClient bridge,
            string dropZoneId,
            DotNetObjectReference<DropZoneCallbackAdapter> dotNetRef)
        {
            _bridge = bridge;
            _dropZoneId = dropZoneId;
            _dotNetRef = dotNetRef;
        }

        public async ValueTask DisposeAsync()
        {
            if (_disposed)
            {
                return;
            }

            _disposed = true;
            await _bridge.InvokeFireAndForgetAsync("unregisterDropZone", _dropZoneId);
            _dotNetRef.Dispose();
        }
    }
}
