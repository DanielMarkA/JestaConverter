using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Services;

/// <summary>
/// Provides browser-local conversion capabilities, supported formats, compatibility rules, and safety limits.
/// </summary>
public interface IClientCapabilityService
{
    /// <summary>
    /// Returns the full capabilities snapshot from the browser runtime (cached after initial load).
    /// </summary>
    Task<ClientServiceResult<ClientCapabilitiesSnapshot>> GetCapabilitiesAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Returns the capability descriptor for a single conversion category.
    /// </summary>
    Task<ClientServiceResult<ClientCategoryDescriptor?>> GetCategoryAsync(
        ConversionCategory category,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Returns the compatible target formats for a given category and source format identifier.
    /// </summary>
    Task<ClientServiceResult<IReadOnlyList<ClientFormatDescriptor>>> GetCompatibleTargetsAsync(
        ConversionCategory category,
        string sourceFormatId,
        CancellationToken cancellationToken = default);
}
