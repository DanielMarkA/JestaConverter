using System.Reflection;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.DependencyInjection;
using JestaConverter.Web.Components.Pages;
using JestaConverter.Web.Endpoints;
using JestaConverter.Web.Services;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Routing;

namespace JestaConverter.Tests.Web;

public class StaticWorkbenchTests
{
    [Fact]
    public void ServerConversionOptions_DefaultsToDisabled()
    {
        var options = new ServerConversionOptions();

        Assert.False(options.Enabled);
        Assert.Equal("ServerConversion", ServerConversionOptions.SectionName);
    }

    [Fact]
    public void ConverterRazorComponent_MovesOffPublicConverterRoute()
    {
        var routes = typeof(Converter).GetCustomAttributes<RouteAttribute>().Select(r => r.Template).ToArray();

        Assert.DoesNotContain("/converter", routes);
        Assert.Contains("/self-hosted/converter", routes);
    }

    [Fact]
    public void MapConversionEndpoints_SkipsRouteRegistration_WhenDisabled()
    {
        var app = WebApplication.CreateBuilder().Build();
        app.MapConversionEndpoints(new ServerConversionOptions { Enabled = false });

        var routePatterns = ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(ds => ds.Endpoints)
            .OfType<RouteEndpoint>()
            .Select(e => e.RoutePattern.RawText)
            .ToList();

        Assert.Empty(routePatterns);
    }

    [Fact]
    public void MapConversionEndpoints_RegistersPreviewAndDownloadRoutes_WhenEnabled()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddJestaConverterInfrastructure(new ConversionWorkflowOptions());
        var app = builder.Build();
        app.MapConversionEndpoints(new ServerConversionOptions { Enabled = true });

        var routePatterns = ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(ds => ds.Endpoints)
            .OfType<RouteEndpoint>()
            .Select(e => e.RoutePattern.RawText)
            .ToList();

        Assert.Contains("/api/conversions/staged/{stagedFileId:guid}/preview", routePatterns);
        Assert.Contains("/api/conversions/{requestId:guid}/download", routePatterns);
    }

    [Fact]
    public void MapStaticWorkbenchEndpoints_RegistersConverterRoutes()
    {
        var app = WebApplication.CreateBuilder().Build();
        app.MapStaticWorkbenchEndpoints();

        var routePatterns = ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(ds => ds.Endpoints)
            .OfType<RouteEndpoint>()
            .Select(e => e.RoutePattern.RawText)
            .ToList();

        Assert.Single(routePatterns);
        Assert.Contains("/converter", routePatterns);
    }

    [Fact]
    public void StaticConverterHtml_UsesOnlySameOriginAssetsAndZeroBlazor()
    {
        string repoRoot = FindRepoRoot();
        string htmlPath = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot", "converter", "index.html");

        Assert.True(File.Exists(htmlPath), $"Expected static converter HTML at {htmlPath}");

        string html = File.ReadAllText(htmlPath);

        // Zero Blazor Server / SignalR / MudBlazor / external CDN references
        Assert.DoesNotContain("blazor.web.js", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("_framework/", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("MudBlazor", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("http://", html, StringComparison.OrdinalIgnoreCase);

        // Required same-origin workbench assets
        Assert.Contains("/css/tokens.css", html, StringComparison.Ordinal);
        Assert.Contains("/converter/converter.css", html, StringComparison.Ordinal);
        Assert.Contains("/js/theme.js", html, StringComparison.Ordinal);
        Assert.Contains("/converter/converter.js", html, StringComparison.Ordinal);
    }

    private static string FindRepoRoot()
    {
        DirectoryInfo? current = new DirectoryInfo(AppContext.BaseDirectory);
        while (current is not null)
        {
            if (File.Exists(Path.Combine(current.FullName, "JestaConverter.slnx")))
            {
                return current.FullName;
            }
            current = current.Parent;
        }

        throw new DirectoryNotFoundException("Could not locate repository root containing JestaConverter.slnx.");
    }
}
