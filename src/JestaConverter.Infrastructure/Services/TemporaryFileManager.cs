
using JestaConverter.Core.Interfaces;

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
        string extension = Path.GetExtension(originalFileName);

        return Path.Combine(
            _inputDirectory,
            $"{Guid.NewGuid():N}{extension}");
    }

    public string CreateOutputFilePath(
        string originalFileName,
        string targetExtension)
    {
        string safeExtension = NormalizeExtension(targetExtension);

        string baseName = Path.GetFileNameWithoutExtension(
            originalFileName);

        // The original name is not used as the internal storage name.
        return Path.Combine(
            _outputDirectory,
            $"{Guid.NewGuid():N}{safeExtension}");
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
        if (Directory.Exists(_rootDirectory))
        {
            Directory.Delete(_rootDirectory, recursive: true);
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

        string normalized = extension.StartsWith('.')
            ? extension
            : $".{extension}";

        if (normalized.Length > 16 ||
            normalized.Skip(1).Any(character =>
                !char.IsAsciiLetterOrDigit(character)))
        {
            throw new ArgumentException(
                "The file extension is invalid.",
                nameof(extension));
        }

        return normalized.ToLowerInvariant();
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
