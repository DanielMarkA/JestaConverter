using JestaConverter.Core.Interfaces;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;
using Microsoft.Extensions.DependencyInjection;

namespace JestaConverter.Infrastructure.DependencyInjection;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddJestaConverterInfrastructure(this IServiceCollection services)
    {
        // Conversion engines
        services.AddSingleton<IFileConverter, ImageSharpConverter>();

        // Core application services
        services.AddSingleton<IConversionService, ConversionService>();
        services.AddSingleton<ITemporaryFileManager, TemporaryFileManager>();
        services.AddSingleton<IConversionHistoryService, ConversionHistoryService>();

        return services;
    }
}
