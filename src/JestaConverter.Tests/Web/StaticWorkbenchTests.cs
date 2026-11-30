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
        Assert.Contains("/converter/converter-engine.js", html, StringComparison.Ordinal);
        Assert.Contains("/converter/converter.js", html, StringComparison.Ordinal);
    }

    [Fact]
    public void WasmWorkerAssets_ExistAndEnforcePhase5Guardrails()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string magickJsPath = Path.Combine(wwwroot, "js", "wasm", "magick-wasm.js");
        string magickWasmPath = Path.Combine(wwwroot, "js", "wasm", "magick.wasm");
        string workerPath = Path.Combine(wwwroot, "js", "converter.worker.js");
        string enginePath = Path.Combine(wwwroot, "converter", "converter-engine.js");

        foreach (string assetPath in new[] { magickJsPath, magickWasmPath, workerPath, enginePath })
        {
            Assert.True(File.Exists(assetPath), $"Expected asset at {assetPath}");
            Assert.True(new FileInfo(assetPath).Length > 0, $"Expected non-empty asset at {assetPath}");
        }

        string workerJs = File.ReadAllText(workerPath);
        Assert.DoesNotContain("http://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("/js/wasm/magick-wasm.js", workerJs, StringComparison.Ordinal);
        Assert.Contains("/js/wasm/magick.wasm", workerJs, StringComparison.Ordinal);
        Assert.Contains("MagickImageInfo.create", workerJs, StringComparison.Ordinal);
        Assert.Contains("50 * 1024 * 1024", workerJs, StringComparison.Ordinal);
        Assert.Contains("100 * 1024 * 1024", workerJs, StringComparison.Ordinal);
        Assert.Contains("16384", workerJs, StringComparison.Ordinal);
        Assert.Contains("100_000_000", workerJs, StringComparison.Ordinal);

        string engineJs = File.ReadAllText(enginePath);
        Assert.Contains("worker.terminate()", engineJs, StringComparison.Ordinal);
        Assert.Contains("60000", engineJs, StringComparison.Ordinal);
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
