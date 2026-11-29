
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Services;
using Xunit;

namespace JestaConverter.Tests.Services;

public class TemporaryFileManagerTests
{
    [Fact]
    public async Task CreateInputFilePath_ShouldGenerateUniquePaths()
    {
        // Arrange
        var manager = new TemporaryFileManager();

        try
        {
            // Act
            string firstPath = manager.CreateInputFilePath("photo.png");
            string secondPath = manager.CreateInputFilePath("photo.png");

            // Assert
            Assert.NotEqual(firstPath, secondPath);
            Assert.Equal(".png", Path.GetExtension(firstPath));
            Assert.True(Directory.Exists(Path.GetDirectoryName(firstPath)));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task CreateOutputFilePath_ShouldUseTargetExtension()
    {
        // Arrange
        var manager = new TemporaryFileManager();

        try
        {
            // Act
            string outputPath = manager.CreateOutputFilePath(
                "photo.png",
                ".webp");

            // Assert
            Assert.Equal(".webp", Path.GetExtension(outputPath));
            Assert.NotEqual("photo.webp", Path.GetFileName(outputPath));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task DeleteFileAsync_ShouldDeleteFileInsideTemporaryDirectory()
    {
        // Arrange
        var manager = new TemporaryFileManager();

        try
        {
            string path = manager.CreateInputFilePath("photo.png");
            await File.WriteAllTextAsync(path, "test");

            // Act
            await manager.DeleteFileAsync(path);

            // Assert
            Assert.False(File.Exists(path));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task DeleteFileAsync_ShouldRejectExternalFiles()
    {
        // Arrange
        var manager = new TemporaryFileManager();
        string externalPath = Path.Combine(
            Path.GetTempPath(),
            $"jesta-test-{Guid.NewGuid():N}.tmp");

        try
        {
            await File.WriteAllTextAsync(externalPath, "keep me");

            // Act & Assert
            await Assert.ThrowsAsync<InvalidOperationException>(
                () => manager.DeleteFileAsync(externalPath));

            Assert.True(File.Exists(externalPath));
        }
        finally
        {
            File.Delete(externalPath);
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task IsManagedFile_ShouldDistinguishInternalAndExternalPaths()
    {
        var manager = new TemporaryFileManager();

        try
        {
            string internalPath = manager.CreateInputFilePath("sample.png");
            string externalPath = Path.Combine(Path.GetTempPath(), "outside.png");

            Assert.True(manager.IsManagedFile(internalPath));
            Assert.False(manager.IsManagedFile(externalPath));
            Assert.False(manager.IsManagedFile(string.Empty));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task CreateInputFilePath_ShouldFallbackToTmp_WhenExtensionIsInvalid()
    {
        var manager = new TemporaryFileManager();

        try
        {
            string path = manager.CreateInputFilePath("weird.ex$t");

            Assert.Equal(".tmp", Path.GetExtension(path));
            Assert.True(manager.IsManagedFile(path));
        }
        finally
        {
            await manager.CleanupAsync();
        }
    }

    [Fact]
    public async Task GetStorageSummary_ShouldTrackInputsOutputsAndTotalBytes()
    {
        var manager = new TemporaryFileManager();

        try
        {
            TemporaryStorageSummary initial = manager.GetStorageSummary();
            Assert.Equal(0, initial.TotalFileCount);
            Assert.Equal(0, initial.TotalSizeBytes);

            string inputPath = manager.CreateInputFilePath("photo.png");
            string outputPath = manager.CreateOutputFilePath("photo.png", ".webp");

            await File.WriteAllBytesAsync(inputPath, new byte[120]);
            await File.WriteAllBytesAsync(outputPath, new byte[45]);

            TemporaryStorageSummary active = manager.GetStorageSummary();
            Assert.Equal(1, active.InputFileCount);
            Assert.Equal(1, active.OutputFileCount);
            Assert.Equal(2, active.TotalFileCount);
            Assert.Equal(165, active.TotalSizeBytes);

            await manager.DeleteFileAsync(outputPath);

            TemporaryStorageSummary afterDelete = manager.GetStorageSummary();
            Assert.Equal(1, afterDelete.InputFileCount);
            Assert.Equal(0, afterDelete.OutputFileCount);
            Assert.Equal(120, afterDelete.TotalSizeBytes);
        }
        finally
        {
            await manager.CleanupAsync();
        }

        TemporaryStorageSummary afterCleanup = manager.GetStorageSummary();
        Assert.Equal(0, afterCleanup.TotalFileCount);
        Assert.Equal(0, afterCleanup.TotalSizeBytes);
    }

    [Fact]
    public async Task CleanupStaleSessionsAsync_DeletesStaleOwnedSession_AndPreservesActiveAndFreshSessions()
    {
        // Arrange
        string rootPath = CreateIsolatedRootPath();
        var options = new ConversionWorkflowOptions { TemporaryStorageRootPath = rootPath };

        try
        {
            using var activeManager = new TemporaryFileManager(options);
            string activeInputPath = activeManager.CreateInputFilePath("active.png");
            await File.WriteAllTextAsync(activeInputPath, "active");
            string activeSessionDir = GetSessionDirectoryFromManagedFile(activeInputPath);

            DateTime staleTimestampUtc = DateTime.UtcNow.AddHours(-2);

            string staleSessionDir = Path.Combine(rootPath, Guid.NewGuid().ToString("N"));
            string staleInputsDir = Path.Combine(staleSessionDir, "Inputs");
            string staleOutputsDir = Path.Combine(staleSessionDir, "Outputs");
            Directory.CreateDirectory(staleInputsDir);
            Directory.CreateDirectory(staleOutputsDir);
            string staleFile = Path.Combine(staleInputsDir, "stale.png");
            await File.WriteAllTextAsync(staleFile, "stale");
            string staleMarker = Path.Combine(staleSessionDir, ".jesta-session");
            await File.WriteAllTextAsync(staleMarker, "stale-session");

            File.SetLastWriteTimeUtc(staleFile, staleTimestampUtc);
            Directory.SetLastWriteTimeUtc(staleInputsDir, staleTimestampUtc);
            Directory.SetLastWriteTimeUtc(staleOutputsDir, staleTimestampUtc);
            File.SetLastWriteTimeUtc(staleMarker, staleTimestampUtc);
            Directory.SetLastWriteTimeUtc(staleSessionDir, staleTimestampUtc);

            string freshSessionDir = Path.Combine(rootPath, Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(Path.Combine(freshSessionDir, "Inputs"));
            Directory.CreateDirectory(Path.Combine(freshSessionDir, "Outputs"));
            await File.WriteAllTextAsync(
                Path.Combine(freshSessionDir, ".jesta-session"),
                "fresh-session");

            string nonGuidDir = Path.Combine(rootPath, "not-a-guid");
            Directory.CreateDirectory(nonGuidDir);
            string nonGuidMarker = Path.Combine(nonGuidDir, ".jesta-session");
            await File.WriteAllTextAsync(nonGuidMarker, "ignore-me");
            File.SetLastWriteTimeUtc(nonGuidMarker, staleTimestampUtc);
            Directory.SetLastWriteTimeUtc(nonGuidDir, staleTimestampUtc);

            string unownedGuidDir = Path.Combine(rootPath, Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(unownedGuidDir);
            string userNotesFile = Path.Combine(unownedGuidDir, "user-notes.txt");
            await File.WriteAllTextAsync(userNotesFile, "keep user data");
            File.SetLastWriteTimeUtc(userNotesFile, staleTimestampUtc);
            Directory.SetLastWriteTimeUtc(unownedGuidDir, staleTimestampUtc);

            // Act
            int cleanedCount = await activeManager.CleanupStaleSessionsAsync(TimeSpan.FromMinutes(30));

            // Assert
            Assert.Equal(1, cleanedCount);
            Assert.False(Directory.Exists(staleSessionDir));
            Assert.True(Directory.Exists(activeSessionDir));
            Assert.True(Directory.Exists(freshSessionDir));
            Assert.True(Directory.Exists(nonGuidDir));
            Assert.True(Directory.Exists(unownedGuidDir));
            Assert.True(File.Exists(userNotesFile));
        }
        finally
        {
            DeleteDirectoryIfExists(rootPath);
        }
    }

    [Fact]
    public async Task CleanupStaleSessionsAsync_WithZeroMaxAge_CleansAllSiblingOwnedSessions_ExceptActive()
    {
        // Arrange
        string rootPath = CreateIsolatedRootPath();
        var options = new ConversionWorkflowOptions { TemporaryStorageRootPath = rootPath };

        try
        {
            using var activeManager = new TemporaryFileManager(options);
            string activeSessionDir = GetSessionDirectoryFromManagedFile(
                activeManager.CreateInputFilePath("active.png"));

            string siblingWithMarker = Path.Combine(rootPath, Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(Path.Combine(siblingWithMarker, "Inputs"));
            await File.WriteAllTextAsync(
                Path.Combine(siblingWithMarker, ".jesta-session"),
                "sibling-1");

            string siblingWithKnownSubdirs = Path.Combine(rootPath, Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(Path.Combine(siblingWithKnownSubdirs, "Inputs"));
            Directory.CreateDirectory(Path.Combine(siblingWithKnownSubdirs, "Outputs"));

            string unownedGuidDir = Path.Combine(rootPath, Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(unownedGuidDir);
            await File.WriteAllTextAsync(Path.Combine(unownedGuidDir, "user-notes.txt"), "keep");

            // Act
            int cleanedCount = await activeManager.CleanupStaleSessionsAsync(TimeSpan.Zero);

            // Assert
            Assert.Equal(2, cleanedCount);
            Assert.True(Directory.Exists(activeSessionDir));
            Assert.False(Directory.Exists(siblingWithMarker));
            Assert.False(Directory.Exists(siblingWithKnownSubdirs));
            Assert.True(Directory.Exists(unownedGuidDir));
        }
        finally
        {
            DeleteDirectoryIfExists(rootPath);
        }
    }

    [Fact]
    public async Task CleanupStaleSessionsAsync_WithNegativeMaxAge_ThrowsArgumentOutOfRangeException()
    {
        // Arrange
        string rootPath = CreateIsolatedRootPath();
        var options = new ConversionWorkflowOptions { TemporaryStorageRootPath = rootPath };

        try
        {
            using var manager = new TemporaryFileManager(options);

            // Act & Assert
            await Assert.ThrowsAsync<ArgumentOutOfRangeException>(
                () => manager.CleanupStaleSessionsAsync(TimeSpan.FromSeconds(-1)));
        }
        finally
        {
            DeleteDirectoryIfExists(rootPath);
        }
    }

    [Fact]
    public void IsManagedFile_RejectsPathTraversal_AndOutsidePaths()
    {
        // Arrange
        string rootPath = CreateIsolatedRootPath();
        var options = new ConversionWorkflowOptions { TemporaryStorageRootPath = rootPath };

        try
        {
            using var manager = new TemporaryFileManager(options);
            string managedInputPath = manager.CreateInputFilePath("photo.png");
            string inputDirectory = Path.GetDirectoryName(managedInputPath)!;
            string sessionDirectory = Path.GetDirectoryName(inputDirectory)!;

            string traversalToSessionParent = Path.Combine(inputDirectory, "..", "..", "outside.png");
            string traversalOutOfRoot = Path.Combine(sessionDirectory, "..", "..", "outside.png");
            string siblingSessionPath = Path.Combine(rootPath, Guid.NewGuid().ToString("N"), "Inputs", "sibling.png");

            // Act & Assert
            Assert.True(manager.IsManagedFile(managedInputPath));
            Assert.False(manager.IsManagedFile(traversalToSessionParent));
            Assert.False(manager.IsManagedFile(traversalOutOfRoot));
            Assert.False(manager.IsManagedFile(siblingSessionPath));
            Assert.False(manager.IsManagedFile(rootPath));
            Assert.False(manager.IsManagedFile(sessionDirectory));
            Assert.False(manager.IsManagedFile(string.Empty));
            Assert.False(manager.IsManagedFile("   "));
        }
        finally
        {
            DeleteDirectoryIfExists(rootPath);
        }
    }

    [Fact]
    public async Task DeleteFileAsync_RejectsOutsidePath_WithInvalidOperationException()
    {
        // Arrange
        string rootPath = CreateIsolatedRootPath();
        var options = new ConversionWorkflowOptions { TemporaryStorageRootPath = rootPath };

        try
        {
            using var manager = new TemporaryFileManager(options);
            string managedInputPath = manager.CreateInputFilePath("photo.png");
            string inputDirectory = Path.GetDirectoryName(managedInputPath)!;

            string outsideFile = Path.Combine(rootPath, "outside.txt");
            await File.WriteAllTextAsync(outsideFile, "do not delete");
            string traversalPath = Path.Combine(inputDirectory, "..", "..", "outside.txt");

            // Act & Assert
            await Assert.ThrowsAsync<InvalidOperationException>(
                () => manager.DeleteFileAsync(outsideFile));
            await Assert.ThrowsAsync<InvalidOperationException>(
                () => manager.DeleteFileAsync(traversalPath));

            Assert.True(File.Exists(outsideFile));
        }
        finally
        {
            DeleteDirectoryIfExists(rootPath);
        }
    }

    [Theory]
    [InlineData("../exe")]
    [InlineData(".png/bad")]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(".")]
    [InlineData(".abcdefghijklmnop")]
    [InlineData("abcdefghijklmnop")]
    public void CreateOutputFilePath_RejectsInvalidExtensions(string invalidExtension)
    {
        // Arrange
        string rootPath = CreateIsolatedRootPath();
        var options = new ConversionWorkflowOptions { TemporaryStorageRootPath = rootPath };

        try
        {
            using var manager = new TemporaryFileManager(options);

            // Act & Assert
            Assert.Throws<ArgumentException>(
                () => manager.CreateOutputFilePath("photo.png", invalidExtension));
        }
        finally
        {
            DeleteDirectoryIfExists(rootPath);
        }
    }

    [Fact]
    public async Task Dispose_CleansUpSessionDirectory()
    {
        // Arrange
        string rootPath = CreateIsolatedRootPath();
        var options = new ConversionWorkflowOptions { TemporaryStorageRootPath = rootPath };

        try
        {
            var manager = new TemporaryFileManager(options);
            string inputPath = manager.CreateInputFilePath("photo.png");
            await File.WriteAllTextAsync(inputPath, "data");
            string sessionDirectory = GetSessionDirectoryFromManagedFile(inputPath);

            Assert.True(Directory.Exists(sessionDirectory));

            // Act
            manager.Dispose();

            // Assert
            Assert.False(Directory.Exists(sessionDirectory));
        }
        finally
        {
            DeleteDirectoryIfExists(rootPath);
        }
    }

    private static string CreateIsolatedRootPath()
    {
        string path = Path.Combine(
            Path.GetTempPath(),
            "JestaConverterTests",
            Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(path);
        return path;
    }

    private static string GetSessionDirectoryFromManagedFile(string managedFilePath)
    {
        return Path.GetDirectoryName(Path.GetDirectoryName(managedFilePath)!)!;
    }

    private static void DeleteDirectoryIfExists(string path)
    {
        if (Directory.Exists(path))
        {
            Directory.Delete(path, recursive: true);
        }
    }
}
