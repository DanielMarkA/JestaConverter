using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using JestaConverter.Web.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace JestaConverter.Tests.Web;

public class TemporaryStorageLifecycleHostedServiceTests
{
    private sealed class MockTemporaryFileManager : ITemporaryFileManager
    {
        public bool CleanupStaleCalled { get; private set; }
        public bool CleanupCalled { get; private set; }
        public TimeSpan? LastStaleMaxAge { get; private set; }
        public bool ThrowOnStale { get; set; }
        public bool ThrowOnCleanup { get; set; }

        public string CreateInputFilePath(string originalFileName) => string.Empty;
        public string CreateOutputFilePath(string originalFileName, string targetExtension) => string.Empty;
        public bool IsManagedFile(string filePath) => false;
        public TemporaryStorageSummary GetStorageSummary() => new();
        public Task DeleteFileAsync(string filePath) => Task.CompletedTask;

        public Task<int> CleanupStaleSessionsAsync(TimeSpan maxAge, CancellationToken cancellationToken = default)
        {
            CleanupStaleCalled = true;
            LastStaleMaxAge = maxAge;
            if (ThrowOnStale)
            {
                throw new IOException("Stale cleanup failed");
            }

            return Task.FromResult(2);
        }

        public Task CleanupAsync()
        {
            CleanupCalled = true;
            if (ThrowOnCleanup)
            {
                throw new IOException("Cleanup failed");
            }

            return Task.CompletedTask;
        }
    }

    private sealed class MockConversionHistoryService : IConversionHistoryService
    {
        public bool ClearCalled { get; private set; }

        public event Action? Changed
        {
            add { }
            remove { }
        }

        public ConversionHistoryEntry Add(ConversionRequest request) =>
            throw new NotSupportedException();

        public bool Update(ConversionResult result) => false;
        public ConversionHistoryEntry? GetByRequestId(Guid requestId) => null;
        public IReadOnlyList<ConversionHistoryEntry> GetAll() => Array.Empty<ConversionHistoryEntry>();

        public void Clear()
        {
            ClearCalled = true;
        }

        public IReadOnlyList<ConversionHistoryEntry> ClearAndReturnAll()
        {
            ClearCalled = true;
            return Array.Empty<ConversionHistoryEntry>();
        }

        public IReadOnlyList<ConversionHistoryEntry> TrimToMaxCount(int maxCount) =>
            Array.Empty<ConversionHistoryEntry>();
    }

    [Fact]
    public async Task StartAsync_CleansStaleSessions_UsingConfiguredMaxAge()
    {
        var tempManager = new MockTemporaryFileManager();
        var historyService = new MockConversionHistoryService();
        var options = new ConversionWorkflowOptions { StaleSessionMaxAge = TimeSpan.FromMinutes(45) };

        var service = new TemporaryStorageLifecycleHostedService(
            tempManager,
            historyService,
            options,
            NullLogger<TemporaryStorageLifecycleHostedService>.Instance);

        await service.StartAsync(CancellationToken.None);

        Assert.True(tempManager.CleanupStaleCalled);
        Assert.Equal(TimeSpan.FromMinutes(45), tempManager.LastStaleMaxAge);
    }

    [Fact]
    public async Task StartAsync_WhenStaleCleanupThrows_DoesNotThrowAndAllowsStartup()
    {
        var tempManager = new MockTemporaryFileManager { ThrowOnStale = true };
        var historyService = new MockConversionHistoryService();
        var options = new ConversionWorkflowOptions();

        var service = new TemporaryStorageLifecycleHostedService(
            tempManager,
            historyService,
            options,
            NullLogger<TemporaryStorageLifecycleHostedService>.Instance);

        Exception? exception = await Record.ExceptionAsync(() => service.StartAsync(CancellationToken.None));
        Assert.Null(exception);
        Assert.True(tempManager.CleanupStaleCalled);
    }

    [Fact]
    public async Task StopAsync_ClearsHistoryAndCleansTemporaryFiles()
    {
        var tempManager = new MockTemporaryFileManager();
        var historyService = new MockConversionHistoryService();
        var options = new ConversionWorkflowOptions();

        var service = new TemporaryStorageLifecycleHostedService(
            tempManager,
            historyService,
            options,
            NullLogger<TemporaryStorageLifecycleHostedService>.Instance);

        await service.StopAsync(CancellationToken.None);

        Assert.True(historyService.ClearCalled);
        Assert.True(tempManager.CleanupCalled);
    }

    [Fact]
    public async Task StopAsync_WhenCleanupThrows_DoesNotThrow()
    {
        var tempManager = new MockTemporaryFileManager { ThrowOnCleanup = true };
        var historyService = new MockConversionHistoryService();
        var options = new ConversionWorkflowOptions();

        var service = new TemporaryStorageLifecycleHostedService(
            tempManager,
            historyService,
            options,
            NullLogger<TemporaryStorageLifecycleHostedService>.Instance);

        Exception? exception = await Record.ExceptionAsync(() => service.StopAsync(CancellationToken.None));
        Assert.Null(exception);
        Assert.True(historyService.ClearCalled);
        Assert.True(tempManager.CleanupCalled);
    }
}
