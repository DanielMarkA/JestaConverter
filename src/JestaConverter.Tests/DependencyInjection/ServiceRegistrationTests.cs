
using JestaConverter.Core.Interfaces;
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
}
