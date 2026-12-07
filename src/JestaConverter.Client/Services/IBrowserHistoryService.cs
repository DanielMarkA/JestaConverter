using JestaConverter.Client.Models;

namespace JestaConverter.Client.Services;

/// <summary>
/// Manages local conversion history persisted in browser IndexedDB.
/// </summary>
public interface IBrowserHistoryService
{
    /// <summary>
    /// Raised whenever local conversion history entries are added, removed, or cleared.
    /// </summary>
    event Action? Changed;

    Task<ClientServiceResult<IReadOnlyList<ClientHistoryEntry>>> ListAsync(
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientHistoryEntry?>> GetByIdAsync(
        string entryId,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientHistoryEntry>> SaveAsync(
        ClientSaveHistoryRequest request,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<int>> DeleteAsync(
        string entryId,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult> ClearAsync(
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<bool>> DownloadOutputAsync(
        string entryId,
        CancellationToken cancellationToken = default);

    Task<ClientServiceResult<ClientStorageStats>> GetStorageStatsAsync(
        CancellationToken cancellationToken = default);
}
