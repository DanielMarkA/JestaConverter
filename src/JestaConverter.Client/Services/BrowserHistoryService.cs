using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Services;

/// <summary>
/// Default IndexedDB history service backed by <c>blazor-bridge.js</c> and <c>local-history-store.js</c>.
/// </summary>
public sealed class BrowserHistoryService : IBrowserHistoryService
{
    private readonly BlazorBridgeClient _bridge;

    public event Action? Changed;

    public BrowserHistoryService(BlazorBridgeClient bridge)
    {
        _bridge = bridge ?? throw new ArgumentNullException(nameof(bridge));
    }

    public async Task<ClientServiceResult<IReadOnlyList<ClientHistoryEntry>>> ListAsync(
        CancellationToken cancellationToken = default)
    {
        var result = await _bridge.InvokeEnvelopeAsync<List<JsHistoryEntryDto>>(
            "listHistory",
            cancellationToken,
            ConversionErrorCode.StorageUnavailable,
            "Could not load conversion history.");

        if (!result.IsSuccess || result.Value is null)
        {
            return ClientServiceResult<IReadOnlyList<ClientHistoryEntry>>.Failure(result.Error!);
        }

        IReadOnlyList<ClientHistoryEntry> mapped = result.Value
            .Select(JsContractMapper.ToHistoryEntry)
            .ToList();

        return ClientServiceResult<IReadOnlyList<ClientHistoryEntry>>.Success(mapped);
    }

    public async Task<ClientServiceResult<ClientHistoryEntry?>> GetByIdAsync(
        string entryId,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(entryId);

        var result = await _bridge.InvokeNullableEnvelopeAsync<JsHistoryEntryDto>(
            "getHistoryEntry",
            cancellationToken,
            ConversionErrorCode.StorageUnavailable,
            "Could not read history entry.",
            entryId);

        if (!result.IsSuccess)
        {
            return ClientServiceResult<ClientHistoryEntry?>.Failure(result.Error!);
        }

        return ClientServiceResult<ClientHistoryEntry?>.Success(
            result.Value is null ? null : JsContractMapper.ToHistoryEntry(result.Value));
    }

    public async Task<ClientServiceResult<ClientHistoryEntry>> SaveAsync(
        ClientSaveHistoryRequest request,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var payload = new JsSaveHistoryInput
        {
            Category = request.Category.HasValue ? JsContractMapper.ToJsCategory(request.Category.Value) : null,
            SourceFileName = request.SourceFileName,
            SourceFormatId = request.SourceFormatId,
            SourceFormatName = request.SourceFormatName,
            TargetFormatId = request.TargetFormatId,
            TargetFormatName = request.TargetFormatName,
            Width = request.Width ?? 0,
            Height = request.Height ?? 0,
            SourceSizeBytes = request.SourceSizeBytes,
            OutputSizeBytes = request.OutputSizeBytes,
            OutputFileName = request.OutputFileName,
            DurationMs = request.DurationMs,
            Status = JsContractMapper.ToJsStatus(request.Status),
            ErrorMessage = request.ErrorMessage,
            OutputId = request.OutputId
        };

        var result = await _bridge.InvokeEnvelopeAsync<JsHistoryEntryDto>(
            "saveHistoryEntry",
            cancellationToken,
            ConversionErrorCode.StorageUnavailable,
            "Could not save conversion to local history.",
            payload);

        if (!result.IsSuccess || result.Value is null)
        {
            return ClientServiceResult<ClientHistoryEntry>.Failure(result.Error!);
        }

        var entry = JsContractMapper.ToHistoryEntry(result.Value);
        Changed?.Invoke();
        return ClientServiceResult<ClientHistoryEntry>.Success(entry);
    }

    public async Task<ClientServiceResult<int>> DeleteAsync(
        string entryId,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(entryId);
        var result = await _bridge.InvokeEnvelopeAsync<int>(
            "deleteHistoryEntry",
            cancellationToken,
            ConversionErrorCode.StorageUnavailable,
            "Could not remove history entry.",
            entryId);

        if (result.IsSuccess)
        {
            Changed?.Invoke();
        }

        return result;
    }

    public async Task<ClientServiceResult> ClearAsync(CancellationToken cancellationToken = default)
    {
        var result = await _bridge.InvokeVoidEnvelopeAsync(
            "clearHistory",
            cancellationToken,
            ConversionErrorCode.StorageUnavailable,
            "Could not clear local history.");

        if (result.IsSuccess)
        {
            Changed?.Invoke();
        }

        return result;
    }

    public Task<ClientServiceResult<bool>> DownloadOutputAsync(
        string entryId,
        CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(entryId);
        return _bridge.InvokeEnvelopeAsync<bool>(
            "downloadHistoryEntry",
            cancellationToken,
            ConversionErrorCode.StorageUnavailable,
            "Could not download the saved output.",
            entryId);
    }

    public Task<ClientServiceResult<ClientStorageStats>> GetStorageStatsAsync(
        CancellationToken cancellationToken = default) =>
        _bridge.InvokeEnvelopeAsync<ClientStorageStats>(
            "getStorageStats",
            cancellationToken,
            ConversionErrorCode.StorageUnavailable,
            "Could not inspect browser storage usage.");

    private sealed record JsSaveHistoryInput
    {
        public string? Category { get; init; }
        public string SourceFileName { get; init; } = string.Empty;
        public string SourceFormatId { get; init; } = string.Empty;
        public string SourceFormatName { get; init; } = string.Empty;
        public string TargetFormatId { get; init; } = string.Empty;
        public string TargetFormatName { get; init; } = string.Empty;
        public int Width { get; init; }
        public int Height { get; init; }
        public long? SourceSizeBytes { get; init; }
        public long? OutputSizeBytes { get; init; }
        public string? OutputFileName { get; init; }
        public double? DurationMs { get; init; }
        public string Status { get; init; } = "completed";
        public string? ErrorMessage { get; init; }
        public string? OutputId { get; init; }
    }
}
