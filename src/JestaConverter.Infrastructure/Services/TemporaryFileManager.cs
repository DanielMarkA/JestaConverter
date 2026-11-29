
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;

namespace JestaConverter.Infrastructure.Services;

public sealed class TemporaryFileManager : ITemporaryFileManager, IAsyncDisposable
{
    private readonly string _rootDirectory;
    private readonly string _inputDirectory;
    private readonly string _outputDirectory;

    public async ValueTask DisposeAsync()
    {
        await CleanupAsync();
    }

    public TemporaryFileManager()
    {
        _rootDirectory = Path.Combine(
            Path.GetTempPath(),
            "JestaConverter",
            Guid.NewGuid().ToString("N"));

        _inputDirectory = Path.Combine(_rootDirectory, "Inputs");
        _outputDirectory = Path.Combine(_rootDirectory, "Outputs");

        Directory.CreateDirectory(_inputDirectory);
        Directory.CreateDirectory(_outputDirectory);
    }

    public string CreateInputFilePath(string originalFileName)
    {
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
            return IsInsideRootDirectory(fullPath);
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

        if (!IsInsideRootDirectory(fullPath))
        {
            throw new InvalidOperationException(
                "The requested file is outside the temporary directory.");
        }

        if (File.Exists(fullPath))
        {
            await Task.Run(() => File.Delete(fullPath));
        }
    }

    public Task CleanupAsync()
    {
        if (!Directory.Exists(_rootDirectory))
        {
            return Task.CompletedTask;
        }

        try
        {
            Directory.Delete(_rootDirectory, recursive: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Best-effort cleanup of individual files if a handle is still held.
            foreach (string file in Directory.EnumerateFiles(_rootDirectory, "*", SearchOption.AllDirectories))
            {
                try
                {
                    File.Delete(file);
                }
                catch (Exception fileEx) when (fileEx is IOException or UnauthorizedAccessException)
                {
                    // Ignore locked file during shutdown cleanup.
                }
            }
        }

        return Task.CompletedTask;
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

    private bool IsInsideRootDirectory(string fullPath)
    {
        string root = Path.GetFullPath(_rootDirectory)
            .TrimEnd(Path.DirectorySeparatorChar)
            + Path.DirectorySeparatorChar;

        return fullPath.StartsWith(
            root,
            OperatingSystem.IsWindows()
                ? StringComparison.OrdinalIgnoreCase
                : StringComparison.Ordinal);
    }
}
