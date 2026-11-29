using JestaConverter.Core.Interfaces;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.Converters.Images;
using JestaConverter.Infrastructure.Services;
using Microsoft.Extensions.DependencyInjection;

namespace JestaConverter.Infrastructure.DependencyInjection;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddJestaConverterInfrastructure(
        this IServiceCollection services,
        ConversionWorkflowOptions? workflowOptions = null)
    {
        ArgumentNullException.ThrowIfNull(services);

        ConversionWorkflowOptions options = workflowOptions ?? new ConversionWorkflowOptions();
        options.Validate();

        // Configuration
        services.AddSingleton(options);

        // Conversion engines
        services.AddSingleton<IFileConverter, MagickNetImageConverter>();

        // Core application services
        services.AddSingleton<IConversionService, ConversionService>();
        services.AddSingleton<IFileFormatDetector, MagickNetFormatDetector>();
        services.AddSingleton<ITemporaryFileManager, TemporaryFileManager>();
        services.AddSingleton<IConversionHistoryService, ConversionHistoryService>();
        services.AddSingleton<IConversionWorkflowService, ConversionWorkflowService>();

        return services;
    }
}
