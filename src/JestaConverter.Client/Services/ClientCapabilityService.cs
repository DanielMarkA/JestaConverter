using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Services;

/// <summary>
/// Loads and caches browser conversion capabilities from <c>blazor-bridge.js</c>.
/// </summary>
public sealed class ClientCapabilityService : IClientCapabilityService
{
    private readonly BlazorBridgeClient _bridge;
    private readonly SemaphoreSlim _cacheLock = new(1, 1);
    private ClientCapabilitiesSnapshot? _cached;

    public ClientCapabilityService(BlazorBridgeClient bridge)
    {
        _bridge = bridge ?? throw new ArgumentNullException(nameof(bridge));
    }

    public async Task<ClientServiceResult<ClientCapabilitiesSnapshot>> GetCapabilitiesAsync(
        CancellationToken cancellationToken = default)
    {
        if (_cached is not null)
        {
            return ClientServiceResult<ClientCapabilitiesSnapshot>.Success(_cached);
        }

        await _cacheLock.WaitAsync(cancellationToken);
        try
        {
            if (_cached is not null)
            {
                return ClientServiceResult<ClientCapabilitiesSnapshot>.Success(_cached);
            }

            var result = await _bridge.InvokeEnvelopeAsync<ClientCapabilitiesSnapshot>(
                "getCapabilitiesSnapshot",
                cancellationToken,
                ConversionErrorCode.ConversionEngineFailure,
                "Could not load browser conversion capabilities.");

            if (result.IsSuccess && result.Value is not null)
            {
                _cached = result.Value;
            }

            return result;
        }
        finally
        {
            _cacheLock.Release();
        }
    }

    public async Task<ClientServiceResult<ClientCategoryDescriptor?>> GetCategoryAsync(
        ConversionCategory category,
        CancellationToken cancellationToken = default)
    {
        var snapshotResult = await GetCapabilitiesAsync(cancellationToken);
        if (!snapshotResult.IsSuccess || snapshotResult.Value is null)
        {
            return ClientServiceResult<ClientCategoryDescriptor?>.Failure(snapshotResult.Error!);
        }

        return ClientServiceResult<ClientCategoryDescriptor?>.Success(snapshotResult.Value.GetCategory(category));
    }

    public async Task<ClientServiceResult<IReadOnlyList<ClientFormatDescriptor>>> GetCompatibleTargetsAsync(
        ConversionCategory category,
        string sourceFormatId,
        CancellationToken cancellationToken = default)
    {
        var categoryResult = await GetCategoryAsync(category, cancellationToken);
        if (!categoryResult.IsSuccess)
        {
            return ClientServiceResult<IReadOnlyList<ClientFormatDescriptor>>.Failure(categoryResult.Error!);
        }

        if (categoryResult.Value is null)
        {
            return ClientServiceResult<IReadOnlyList<ClientFormatDescriptor>>.Success([]);
        }

        return ClientServiceResult<IReadOnlyList<ClientFormatDescriptor>>.Success(
            categoryResult.Value.GetCompatibleTargetFormats(sourceFormatId));
    }
}
