
using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.DependencyInjection;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace JestaConverter.Tests.DependencyInjection;

public class ServiceRegistrationTests
{
    [Fact]
    public async Task Services_ShouldResolveSuccessfully()
    {
        // Arrange
        var services = new ServiceCollection();
        services.AddJestaConverterInfrastructure();

        await using ServiceProvider provider = services.BuildServiceProvider();

        // Act
        var converter = provider.GetService<IFileConverter>();
        var conversionService = provider.GetService<IConversionService>();
        var formatDetector = provider.GetService<IFileFormatDetector>();
        var fileManager = provider.GetService<ITemporaryFileManager>();
        var historyService = provider.GetService<IConversionHistoryService>();
        var workflowService = provider.GetService<IConversionWorkflowService>();

        // Assert
        Assert.NotNull(converter);
        Assert.NotNull(conversionService);
        Assert.NotNull(formatDetector);
        Assert.NotNull(fileManager);
        Assert.NotNull(historyService);
        Assert.NotNull(workflowService);
    }

    [Theory]
    [InlineData(0, 1024, 4096, 4096, 10, 2, 10, 60)]
    [InlineData(1024, 0, 4096, 4096, 10, 2, 10, 60)]
    [InlineData(1024, 1024, 0, 4096, 10, 2, 10, 60)]
    [InlineData(1024, 1024, 4096, 0, 10, 2, 10, 60)]
    [InlineData(1024, 1024, 4096, 4096, 0, 2, 10, 60)]
    [InlineData(1024, 1024, 4096, 4096, 10, 0, 10, 60)]
    [InlineData(1024, 1024, 4096, 4096, 10, 2, 0, 60)]
    [InlineData(1024, 1024, 4096, 4096, 10, 2, 10, -1)]
    public void AddJestaConverterInfrastructure_WithInvalidOptions_ThrowsArgumentOutOfRangeException(
        long maxUpload,
        long maxOutput,
        int maxDim,
        long maxPixels,
        int timeoutSec,
        int maxConc,
        int maxHist,
        int staleSec)
    {
        var services = new ServiceCollection();
        var options = new ConversionWorkflowOptions
        {
            MaxUploadFileSizeBytes = maxUpload,
            MaxOutputFileSizeBytes = maxOutput,
            MaxImageDimension = maxDim,
            MaxImagePixelCount = maxPixels,
            ConversionTimeout = TimeSpan.FromSeconds(timeoutSec),
            MaxConcurrentConversions = maxConc,
            MaxHistoryEntries = maxHist,
            StaleSessionMaxAge = TimeSpan.FromSeconds(staleSec)
        };

        Assert.Throws<ArgumentOutOfRangeException>(() =>
            services.AddJestaConverterInfrastructure(options));
    }

    [Fact]
    public async Task AddJestaConverterInfrastructure_WithCustomOptions_PropagatesOptionsToWorkflowService()
    {
        var services = new ServiceCollection();
        services.AddJestaConverterInfrastructure(new ConversionWorkflowOptions
        {
            MaxHistoryEntries = 42
        });

        await using var provider = services.BuildServiceProvider();
        var workflow = provider.GetRequiredService<IConversionWorkflowService>();

        Assert.Equal(42, workflow.Options.MaxHistoryEntries);
    }
}
