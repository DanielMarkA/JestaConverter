
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace JestaConverter.Infrastructure.Services;

public sealed class TemporaryFileManager : ITemporaryFileManager, IDisposable, IAsyncDisposable
{
    private const string SessionMarkerFileName = ".jesta-session";
    private static readonly string[] KnownSubdirectoryNames = ["Inputs", "Outputs"];

    private readonly string _baseRootDirectory;
    private readonly string _rootDirectory;
    private readonly string _inputDirectory;
    private readonly string _outputDirectory;
    private readonly ILogger<TemporaryFileManager> _logger;
    private readonly Lock _cleanupLock = new();

    public TemporaryFileManager(
        ConversionWorkflowOptions? options = null,
        ILogger<TemporaryFileManager>? logger = null)
    {
        _logger = logger ?? NullLogger<TemporaryFileManager>.Instance;

        _baseRootDirectory = !string.IsNullOrWhiteSpace(options?.TemporaryStorageRootPath)
            ? Path.TrimEndingDirectorySeparator(Path.GetFullPath(options.TemporaryStorageRootPath))
            : Path.Combine(Path.GetTempPath(), "JestaConverter");

        _rootDirectory = Path.Combine(
            _baseRootDirectory,
            Guid.NewGuid().ToString("N"));

        _inputDirectory = Path.Combine(_rootDirectory, "Inputs");
        _outputDirectory = Path.Combine(_rootDirectory, "Outputs");

        Directory.CreateDirectory(_inputDirectory);
        Directory.CreateDirectory(_outputDirectory);
        File.WriteAllText(
            Path.Combine(_rootDirectory, SessionMarkerFileName),
            $"{DateTimeOffset.UtcNow:O}\n{Environment.ProcessId}");
    }

    internal string SessionRootDirectory => _rootDirectory;

    public void Dispose()
    {
        CleanupCore();
    }

    public ValueTask DisposeAsync()
    {
        CleanupCore();
        return ValueTask.CompletedTask;
    }

    public string CreateInputFilePath(string originalFileName)
    {
        Directory.CreateDirectory(_inputDirectory);

        string rawExtension = Path.GetExtension(originalFileName ?? string.Empty);
        string safeExtension = TryNormalizeExtension(rawExtension) ?? ".tmp";

        return Path.Combine(
            _inputDirectory,
            $"{Guid.NewGuid():N}{safeExtension}");
    }

    public string CreateOutputFilePath(
        string originalFileName,
        string targetExtension)
    {
        string safeExtension = NormalizeExtension(targetExtension);
        Directory.CreateDirectory(_outputDirectory);

        // The original name is not used as the internal storage name.
        return Path.Combine(
            _outputDirectory,
            $"{Guid.NewGuid():N}{safeExtension}");
    }

    public bool IsManagedFile(string filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath))
        {
            return false;
        }

        try
        {
            string fullPath = Path.GetFullPath(filePath);
            return IsInsideRootDirectory(fullPath) && !HasReparsePointInsideRoot(fullPath);
        }
        catch
        {
            return false;
        }
    }

    public TemporaryStorageSummary GetStorageSummary()
    {
        (int inputCount, long inputBytes) = InspectDirectory(_inputDirectory);
        (int outputCount, long outputBytes) = InspectDirectory(_outputDirectory);

        return new TemporaryStorageSummary
        {
            InputFileCount = inputCount,
            OutputFileCount = outputCount,
            TotalSizeBytes = inputBytes + outputBytes
        };
    }

    public async Task DeleteFileAsync(string filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath))
        {
            return;
        }

        string fullPath = Path.GetFullPath(filePath);

        if (!IsInsideRootDirectory(fullPath) || HasReparsePointInsideRoot(fullPath))
        {
            throw new InvalidOperationException(
                "The requested file is outside the temporary directory.");
        }

        if (!File.Exists(fullPath))
        {
            return;
        }

        try
        {
            await Task.Run(() => File.Delete(fullPath));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Failed to delete managed temporary file '{FilePath}'.",
                fullPath);
        }
    }

    public Task CleanupAsync()
    {
        CleanupCore();
        return Task.CompletedTask;
    }

    public Task<int> CleanupStaleSessionsAsync(
        TimeSpan maxAge,
        CancellationToken cancellationToken = default)
    {
        if (maxAge < TimeSpan.Zero)
        {
            throw new ArgumentOutOfRangeException(
                nameof(maxAge),
                maxAge,
                "Max age cannot be negative.");
        }

        cancellationToken.ThrowIfCancellationRequested();

        if (!Directory.Exists(_baseRootDirectory))
        {
            return Task.FromResult(0);
        }

        IEnumerable<string> candidates;
        try
        {
            candidates = Directory.EnumerateDirectories(
                _baseRootDirectory,
                "*",
                SearchOption.TopDirectoryOnly);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Failed to enumerate temporary storage root '{BaseRootDirectory}' during stale session cleanup.",
                _baseRootDirectory);
            return Task.FromResult(0);
        }

        string currentSessionRoot = Path.TrimEndingDirectorySeparator(Path.GetFullPath(_rootDirectory));
        StringComparison pathComparison = GetPathComparison();
        int cleanedCount = 0;

        foreach (string candidate in candidates)
        {
            cancellationToken.ThrowIfCancellationRequested();

            string fullCandidate;
            try
            {
                fullCandidate = Path.TrimEndingDirectorySeparator(Path.GetFullPath(candidate));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
            {
                continue;
            }

            if (string.Equals(fullCandidate, currentSessionRoot, pathComparison))
            {
                continue;
            }

            var dirInfo = new DirectoryInfo(fullCandidate);
            if (!dirInfo.Exists ||
                !Guid.TryParse(dirInfo.Name, out _) ||
                (dirInfo.Attributes & FileAttributes.ReparsePoint) != 0)
            {
                continue;
            }

            if (!IsOwnedSessionDirectory(fullCandidate))
            {
                continue;
            }

            if (maxAge > TimeSpan.Zero)
            {
                DateTime latestActivityUtc = GetLatestActivityUtc(dirInfo);
                if ((DateTime.UtcNow - latestActivityUtc) < maxAge)
                {
                    continue;
                }
            }

            if (TryDeleteSessionDirectory(fullCandidate))
            {
                cleanedCount++;
            }
        }

        return Task.FromResult(cleanedCount);
    }

    private void CleanupCore()
    {
        lock (_cleanupLock)
        {
            if (!Directory.Exists(_rootDirectory))
            {
                return;
            }

            try
            {
                Directory.Delete(_rootDirectory, recursive: true);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                _logger.LogWarning(
                    ex,
                    "Failed to delete temporary session directory '{SessionDirectory}' recursively; attempting best-effort cleanup.",
                    _rootDirectory);

                BestEffortDeleteFilesAndEmptyDirectories(_rootDirectory);
            }
        }
    }

    private bool TryDeleteSessionDirectory(string sessionDirectory)
    {
        try
        {
            Directory.Delete(sessionDirectory, recursive: true);
            return true;
        }
        catch (DirectoryNotFoundException)
        {
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Failed to delete stale temporary session directory '{SessionDirectory}'.",
                sessionDirectory);

            BestEffortDeleteFilesAndEmptyDirectories(sessionDirectory);
            return !Directory.Exists(sessionDirectory);
        }
    }

    private void BestEffortDeleteFilesAndEmptyDirectories(string rootDirectory)
    {
        try
        {
            foreach (string file in Directory.EnumerateFiles(rootDirectory, "*", SearchOption.AllDirectories))
            {
                try
                {
                    File.Delete(file);
                }
                catch (Exception fileEx) when (fileEx is IOException or UnauthorizedAccessException)
                {
                    _logger.LogWarning(
                        fileEx,
                        "Failed to delete temporary file '{FilePath}' during best-effort cleanup.",
                        file);
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Failed to enumerate files in '{Directory}' during best-effort cleanup.",
                rootDirectory);
        }

        try
        {
            IEnumerable<string> subdirectories = Directory
                .EnumerateDirectories(rootDirectory, "*", SearchOption.AllDirectories)
                .OrderByDescending(path => path.Length);

            foreach (string directory in subdirectories)
            {
                try
                {
                    Directory.Delete(directory, recursive: false);
                }
                catch (Exception dirEx) when (dirEx is IOException or UnauthorizedAccessException)
                {
                    _logger.LogWarning(
                        dirEx,
                        "Failed to delete temporary subdirectory '{Directory}' during best-effort cleanup.",
                        directory);
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Failed to enumerate subdirectories in '{Directory}' during best-effort cleanup.",
                rootDirectory);
        }

        try
        {
            if (Directory.Exists(rootDirectory))
            {
                Directory.Delete(rootDirectory, recursive: false);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Failed to delete temporary root directory '{Directory}' during best-effort cleanup.",
                rootDirectory);
        }
    }

    private bool IsOwnedSessionDirectory(string sessionDirectory)
    {
        try
        {
            string markerPath = Path.Combine(sessionDirectory, SessionMarkerFileName);
            if (File.Exists(markerPath))
            {
                return (File.GetAttributes(markerPath) & FileAttributes.ReparsePoint) == 0;
            }

            if (Directory.EnumerateFiles(sessionDirectory, "*", SearchOption.TopDirectoryOnly).Any())
            {
                return false;
            }

            bool hasKnownSubdirectory = false;
            foreach (string subDirectory in Directory.EnumerateDirectories(
                         sessionDirectory,
                         "*",
                         SearchOption.TopDirectoryOnly))
            {
                string name = Path.GetFileName(subDirectory);
                if (!string.Equals(name, "Inputs", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(name, "Outputs", StringComparison.OrdinalIgnoreCase))
                {
                    return false;
                }

                hasKnownSubdirectory = true;
            }

            return hasKnownSubdirectory;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Unable to verify ownership of temporary session directory '{SessionDirectory}'.",
                sessionDirectory);
            return false;
        }
    }

    private DateTime GetLatestActivityUtc(DirectoryInfo sessionDirectoryInfo)
    {
        DateTime latestUtc = sessionDirectoryInfo.LastWriteTimeUtc;

        try
        {
            string markerPath = Path.Combine(sessionDirectoryInfo.FullName, SessionMarkerFileName);
            if (File.Exists(markerPath))
            {
                DateTime markerUtc = File.GetLastWriteTimeUtc(markerPath);
                if (markerUtc > latestUtc)
                {
                    latestUtc = markerUtc;
                }
            }

            foreach (string subName in KnownSubdirectoryNames)
            {
                string subPath = Path.Combine(sessionDirectoryInfo.FullName, subName);
                if (!Directory.Exists(subPath))
                {
                    continue;
                }

                if ((File.GetAttributes(subPath) & FileAttributes.ReparsePoint) != 0)
                {
                    continue;
                }

                foreach (string file in Directory.EnumerateFiles(subPath, "*", SearchOption.TopDirectoryOnly))
                {
                    DateTime fileUtc = File.GetLastWriteTimeUtc(file);
                    if (fileUtc > latestUtc)
                    {
                        latestUtc = fileUtc;
                    }
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _logger.LogWarning(
                ex,
                "Failed to inspect activity timestamps for temporary session directory '{SessionDirectory}'.",
                sessionDirectoryInfo.FullName);
        }

        return latestUtc;
    }

    private static string NormalizeExtension(string extension)
    {
        if (string.IsNullOrWhiteSpace(extension))
        {
            throw new ArgumentException(
                "A file extension is required.",
                nameof(extension));
        }

        return TryNormalizeExtension(extension)
            ?? throw new ArgumentException(
                "The file extension is invalid.",
                nameof(extension));
    }

    private static string? TryNormalizeExtension(string? extension)
    {
        if (string.IsNullOrWhiteSpace(extension))
        {
            return null;
        }

        string normalized = extension.StartsWith('.')
            ? extension
            : $".{extension}";

        if (normalized.Length is <= 1 or > 16 ||
            normalized.Skip(1).Any(character =>
                !char.IsAsciiLetterOrDigit(character)))
        {
            return null;
        }

        return normalized.ToLowerInvariant();
    }

    private static (int Count, long TotalBytes) InspectDirectory(string directory)
    {
        if (!Directory.Exists(directory))
        {
            return (0, 0);
        }

        int count = 0;
        long totalBytes = 0;

        try
        {
            foreach (string file in Directory.EnumerateFiles(directory, "*", SearchOption.TopDirectoryOnly))
            {
                try
                {
                    var info = new FileInfo(file);
                    if (info.Exists)
                    {
                        count++;
                        totalBytes += info.Length;
                    }
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    // Skip files concurrently removed or locked.
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return (count, totalBytes);
        }

        return (count, totalBytes);
    }

    private static StringComparison GetPathComparison() =>
        OperatingSystem.IsWindows() || OperatingSystem.IsMacOS()
            ? StringComparison.OrdinalIgnoreCase
            : StringComparison.Ordinal;

    private bool IsInsideRootDirectory(string fullPath)
    {
        string root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(_rootDirectory))
            + Path.DirectorySeparatorChar;

        return fullPath.StartsWith(root, GetPathComparison());
    }

    private bool HasReparsePointInsideRoot(string fullPath)
    {
        string normalizedRoot = Path.TrimEndingDirectorySeparator(Path.GetFullPath(_rootDirectory));
        StringComparison comparison = GetPathComparison();
        string? current = Path.TrimEndingDirectorySeparator(fullPath);

        while (!string.IsNullOrEmpty(current) &&
               (IsInsideRootDirectory(current) || string.Equals(current, normalizedRoot, comparison)))
        {
            try
            {
                FileAttributes attributes = File.GetAttributes(current);
                if ((attributes & FileAttributes.ReparsePoint) != 0)
                {
                    return true;
                }
            }
            catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
            {
                // Segment does not exist yet (e.g., generated path prior to writing).
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                return true;
            }

            if (string.Equals(current, normalizedRoot, comparison))
            {
                break;
            }

            current = Path.GetDirectoryName(current);
        }

        return false;
    }
}
