using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace JestaConverter.Web.Services;

public sealed class TemporaryStorageLifecycleHostedService : IHostedService
{
    private readonly ITemporaryFileManager _temporaryFileManager;
    private readonly IConversionHistoryService _historyService;
    private readonly ConversionWorkflowOptions _options;
    private readonly ILogger<TemporaryStorageLifecycleHostedService> _logger;

    public TemporaryStorageLifecycleHostedService(
        ITemporaryFileManager temporaryFileManager,
        IConversionHistoryService historyService,
        ConversionWorkflowOptions options,
        ILogger<TemporaryStorageLifecycleHostedService> logger)
    {
        _temporaryFileManager = temporaryFileManager;
        _historyService = historyService;
        _options = options;
        _logger = logger;
    }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        try
        {
            int cleanedCount = await _temporaryFileManager.CleanupStaleSessionsAsync(
                _options.StaleSessionMaxAge,
                cancellationToken);

            if (cleanedCount > 0)
            {
                _logger.LogInformation(
                    "Cleaned up {CleanedCount} stale temporary session(s) older than {MaxAge}.",
                    cleanedCount,
                    _options.StaleSessionMaxAge);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // Ignore cancellation during startup shutdown requests
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to clean up stale temporary files during application startup.");
        }
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        try
        {
            _historyService.Clear();
            await _temporaryFileManager.CleanupAsync();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to clean up temporary files during application shutdown.");
        }
    }
}
