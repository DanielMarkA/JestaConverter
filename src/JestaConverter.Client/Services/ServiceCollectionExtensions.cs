using Microsoft.Extensions.DependencyInjection;

namespace JestaConverter.Client.Services;

/// <summary>
/// Dependency injection registration helpers for JestaConverter Blazor WebAssembly client services.
/// </summary>
public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the JSInterop bridge, capability catalog, conversion engine, IndexedDB history,
    /// and application settings services.
    /// </summary>
    public static IServiceCollection AddJestaConverterClientServices(this IServiceCollection services)
    {
        ArgumentNullException.ThrowIfNull(services);

        services.AddScoped<BlazorBridgeClient>();
        services.AddScoped<IClientCapabilityService, ClientCapabilityService>();
        services.AddScoped<IBrowserConversionService, BrowserConversionService>();
        services.AddScoped<IBrowserHistoryService, BrowserHistoryService>();
        services.AddScoped<IAppSettingsService, AppSettingsService>();

        return services;
    }
}
