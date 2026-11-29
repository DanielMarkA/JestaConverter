
using JestaConverter.Core.Models;

namespace JestaConverter.Core.Interfaces;

public interface ITemporaryFileManager
{
    string CreateInputFilePath(string originalFileName);

    string CreateOutputFilePath(string originalFileName, string targetExtension);

    bool IsManagedFile(string filePath);

    TemporaryStorageSummary GetStorageSummary();

    Task DeleteFileAsync(string filePath);

    Task CleanupAsync();

    Task<int> CleanupStaleSessionsAsync(
        TimeSpan maxAge,
        CancellationToken cancellationToken = default);
}
