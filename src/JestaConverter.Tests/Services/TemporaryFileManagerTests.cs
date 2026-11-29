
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
}
