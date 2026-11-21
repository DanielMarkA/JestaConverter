
using JestaConverter.Core.Interfaces;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;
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

        services.AddSingleton<IFileConverter, ImageSharpConverter>();
        services.AddSingleton<IConversionService, ConversionService>();
        services.AddSingleton<ITemporaryFileManager, TemporaryFileManager>();
        services.AddSingleton<IConversionHistoryService, ConversionHistoryService>();

        await using ServiceProvider provider = services.BuildServiceProvider();

        // Act
        var converter = provider.GetService<IFileConverter>();
        var conversionService = provider.GetService<IConversionService>();
        var fileManager = provider.GetService<ITemporaryFileManager>();
        var historyService = provider.GetService<IConversionHistoryService>();

        // Assert
        Assert.NotNull(converter);
        Assert.NotNull(conversionService);
        Assert.NotNull(fileManager);
        Assert.NotNull(historyService);
    }
}
