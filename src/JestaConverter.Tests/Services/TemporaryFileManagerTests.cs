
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
}
