using System.Reflection;
using System.Text;
using JestaConverter.Core.Models;
using JestaConverter.Infrastructure.DependencyInjection;
using JestaConverter.Web.Endpoints;
using JestaConverter.Web.Services;
using Microsoft.AspNetCore.Builder;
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
    public void AllPublicStaticPages_UseSameOriginAssetsZeroBlazorAndOfflinePrecache()
    {
        string repoRoot = FindRepoRoot();
        string webRoot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");
        string swJs = File.ReadAllText(Path.Combine(webRoot, "sw.js"));

        string[] staticPages =
        [
            "index.html",
            Path.Combine("converter", "index.html"),
            Path.Combine("history", "index.html"),
            Path.Combine("about", "index.html"),
            Path.Combine("privacy", "index.html"),
            Path.Combine("terms", "index.html"),
            "404.html"
        ];

        foreach (string relPath in staticPages)
        {
            string fullPath = Path.Combine(webRoot, relPath);
            Assert.True(File.Exists(fullPath), $"Expected static page at {fullPath}");

            string html = File.ReadAllText(fullPath);
            Assert.DoesNotContain("blazor.web.js", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("_framework/", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("MudBlazor", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("http://", html, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("https://", html, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("/css/tokens.css", html, StringComparison.Ordinal);
            Assert.Contains("/js/theme.js", html, StringComparison.Ordinal);
        }

        string[] precachedRoutes = ["\"/\"", "\"/converter\"", "\"/history\"", "\"/about\"", "\"/privacy\"", "\"/terms\""];
        foreach (string route in precachedRoutes)
        {
            Assert.Contains(route, swJs, StringComparison.Ordinal);
        }

        string shellJs = File.ReadAllText(Path.Combine(webRoot, "js", "shell.js"));
        Assert.Contains("href: \"/converter\"", shellJs, StringComparison.Ordinal);
        Assert.Contains("href: \"/history\"", shellJs, StringComparison.Ordinal);
        Assert.DoesNotContain("/formats", shellJs, StringComparison.Ordinal);
        Assert.DoesNotContain("/settings", shellJs, StringComparison.Ordinal);
        Assert.DoesNotContain("/settings", swJs, StringComparison.Ordinal);
        Assert.DoesNotContain("/dashboard", shellJs, StringComparison.Ordinal);
        Assert.DoesNotContain("/tools", shellJs, StringComparison.Ordinal);

        string editorialJs = File.ReadAllText(Path.Combine(webRoot, "js", "editorial-shell.js"));
        Assert.Contains("href: \"/about\"", editorialJs, StringComparison.Ordinal);
        Assert.Contains("href: \"/privacy\"", editorialJs, StringComparison.Ordinal);
        Assert.Contains("href: \"/terms\"", editorialJs, StringComparison.Ordinal);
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
    public void MapStaticWorkbenchEndpoints_RegistersOnlyCurrentStaticRoutes()
    {
        var app = WebApplication.CreateBuilder().Build();
        app.MapStaticWorkbenchEndpoints();

        var routePatterns = ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(ds => ds.Endpoints)
            .OfType<RouteEndpoint>()
            .Select(e => e.RoutePattern.RawText)
            .ToList();

        Assert.Equal(7, routePatterns.Count);
        Assert.Contains("/", routePatterns);
        Assert.Contains("/converter", routePatterns);
        Assert.Contains("/history", routePatterns);
        Assert.DoesNotContain("/settings", routePatterns);
        Assert.Contains("/about", routePatterns);
        Assert.Contains("/privacy", routePatterns);
        Assert.Contains("/terms", routePatterns);
        Assert.Contains("/not-found", routePatterns);
        Assert.DoesNotContain("/dashboard", routePatterns);
        Assert.DoesNotContain("/tools", routePatterns);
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
        Assert.Contains("/js/local-history-store.js", html, StringComparison.Ordinal);
        Assert.Contains("/converter/converter-engine.js", html, StringComparison.Ordinal);
        Assert.Contains("/converter/converter.js", html, StringComparison.Ordinal);
    }

    [Fact]
    public void StaticHistoryPageAndStore_UseSameOriginAssetsAndSessionCookieGate()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string htmlPath = Path.Combine(wwwroot, "history", "index.html");
        Assert.True(File.Exists(htmlPath), $"Expected static history HTML at {htmlPath}");

        string html = File.ReadAllText(htmlPath);
        Assert.DoesNotContain("blazor.web.js", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("_framework/", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("MudBlazor", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("http://", html, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", html, StringComparison.OrdinalIgnoreCase);

        Assert.Contains("/css/tokens.css", html, StringComparison.Ordinal);
        Assert.DoesNotContain("/converter/converter.css", html, StringComparison.Ordinal);
        Assert.Contains("/history/history.css", html, StringComparison.Ordinal);
        Assert.Contains("/js/theme.js", html, StringComparison.Ordinal);
        Assert.Contains("/js/local-history-store.js", html, StringComparison.Ordinal);
        Assert.Contains("/history/history.js", html, StringComparison.Ordinal);

        string storePath = Path.Combine(wwwroot, "js", "local-history-store.js");
        Assert.True(File.Exists(storePath), $"Expected local history store at {storePath}");

        string storeJs = File.ReadAllText(storePath);
        string contractsJs = File.ReadAllText(Path.Combine(wwwroot, "js", "browser-contracts.js"));
        Assert.Contains("\"jestaconverter-local\"", storeJs, StringComparison.Ordinal);
        Assert.Contains("\"jc_browser_session\"", storeJs, StringComparison.Ordinal);
        Assert.Contains("SameSite=Strict", storeJs, StringComparison.Ordinal);
        Assert.Contains("maxHistoryEntries: 100", contractsJs, StringComparison.Ordinal);
        Assert.Contains("jestaBrowserContracts.limits.maxHistoryEntries", storeJs, StringComparison.Ordinal);
        Assert.Contains("URL.createObjectURL", storeJs, StringComparison.Ordinal);
        Assert.Contains("URL.revokeObjectURL", storeJs, StringComparison.Ordinal);
        Assert.Contains("pagehide", storeJs, StringComparison.Ordinal);
        Assert.DoesNotContain("Expires=", storeJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Max-Age=", storeJs, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void WasmWorkerAssets_ExistAndEnforcePhase5Guardrails()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string wasmDirectory = Path.Combine(wwwroot, "js", "wasm");
        string magickJsPath = Directory.EnumerateFiles(wasmDirectory, "magick-wasm.mjs", SearchOption.AllDirectories).Single();
        string magickWasmPath = Directory.EnumerateFiles(wasmDirectory, "magick.wasm", SearchOption.AllDirectories).Single();
        string workerPath = Path.Combine(wwwroot, "js", "converter.worker.js");
        string contractsPath = Path.Combine(wwwroot, "js", "browser-contracts.js");
        string channelPath = Path.Combine(wwwroot, "converter", "converter-worker-channel.js");
        string enginePath = Path.Combine(wwwroot, "converter", "converter-engine.js");

        foreach (string assetPath in new[] { magickJsPath, magickWasmPath, workerPath, contractsPath, channelPath, enginePath })
        {
            Assert.True(File.Exists(assetPath), $"Expected asset at {assetPath}");
            Assert.True(new FileInfo(assetPath).Length > 0, $"Expected non-empty asset at {assetPath}");
        }

        string workerJs = File.ReadAllText(workerPath);
        string contractsJs = File.ReadAllText(contractsPath);
        Assert.DoesNotContain("http://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("./wasm-bundles.js", workerJs, StringComparison.Ordinal);
        Assert.Contains("jestaWasmBundles.magick", workerJs, StringComparison.Ordinal);
        Assert.Contains("MagickImageInfo.create", workerJs, StringComparison.Ordinal);
        Assert.Contains("jestaBrowserContracts.limits", workerJs, StringComparison.Ordinal);
        Assert.Contains("maxFileMegabytes = 50", contractsJs, StringComparison.Ordinal);
        Assert.Contains("maxOutputBytes: 100 * megabyte", contractsJs, StringComparison.Ordinal);
        Assert.Contains("maxImageDimension: 16384", contractsJs, StringComparison.Ordinal);
        Assert.Contains("maxImagePixels: 100000000", contractsJs, StringComparison.Ordinal);

        string channelJs = File.ReadAllText(channelPath);
        string engineJs = File.ReadAllText(enginePath);
        Assert.Contains("worker.terminate()", channelJs, StringComparison.Ordinal);
        Assert.Contains("60000", engineJs, StringComparison.Ordinal);
    }

    [Fact]
    public void ServiceWorker_PrecachesOfflineWorkbenchAndSkipsBlazorAndApi()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string swPath = Path.Combine(wwwroot, "sw.js");
        string registerPath = Path.Combine(wwwroot, "js", "sw-register.js");
        string converterHtmlPath = Path.Combine(wwwroot, "converter", "index.html");
        string historyHtmlPath = Path.Combine(wwwroot, "history", "index.html");

        Assert.True(File.Exists(swPath), $"Expected service worker at {swPath}");
        Assert.True(File.Exists(registerPath), $"Expected service worker registration script at {registerPath}");

        string swJs = File.ReadAllText(swPath);
        int precacheStart = swJs.IndexOf("const PRECACHE_URLS", StringComparison.Ordinal);
        int precacheEnd = swJs.IndexOf("];", precacheStart, StringComparison.Ordinal);
        Assert.True(precacheStart >= 0 && precacheEnd > precacheStart, "Expected PRECACHE_URLS array in sw.js");
        string precacheBlock = swJs.Substring(precacheStart, precacheEnd - precacheStart);

        string[] expectedPrecacheAssets =
        [
            "\"/converter\"",
            "\"/history\"",
            "\"/css/tokens.css\"",
            "\"/js/browser-contracts.js\"",
            "\"/js/converter.worker.js\"",
            "\"/js/wasm-bundles.js\"",
            "\"/js/local-history-store.js\"",
            "\"/converter/converter-queue.js\"",
            "\"/converter/converter-orchestrator.js\"",
            "\"/converter/converter-worker-channel.js\"",
            "\"/fonts/work-sans-latin.woff2\"",
            "\"/fonts/jetbrains-mono-latin.woff2\""
        ];

        foreach (string asset in expectedPrecacheAssets)
        {
            Assert.Contains(asset, precacheBlock, StringComparison.Ordinal);
        }

        // Only the generated loader URLs are spread into the precache, keeping binaries on demand.
        Assert.Contains("engineBundles.map(({ loader }) => loader)", precacheBlock, StringComparison.Ordinal);
        Assert.DoesNotContain(".wasm\"", precacheBlock, StringComparison.Ordinal);
        Assert.Contains("importScripts(\"/js/wasm-bundles.js\")", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/wasm/\"", swJs, StringComparison.Ordinal);

        Assert.Contains("\"/_blazor\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/api/\"", swJs, StringComparison.Ordinal);
        Assert.Contains("ignoreSearch: true", swJs, StringComparison.Ordinal);

        string converterHtml = File.ReadAllText(converterHtmlPath);
        string historyHtml = File.ReadAllText(historyHtmlPath);
        Assert.Contains("/js/sw-register.js", converterHtml, StringComparison.Ordinal);
        Assert.Contains("/js/sw-register.js", historyHtml, StringComparison.Ordinal);
    }

    [Fact]
    public void StaticConverterUtilities_WireQualityResizeAndStripMetadata()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string workerJs = File.ReadAllText(Path.Combine(wwwroot, "js", "converter.worker.js"));
        string engineJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-engine.js"));

        // UI controls present in static converter page
        Assert.Contains("id=\"jc-quality-slider\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-resize-toggle\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-resize-width\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-resize-height\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-resize-lock-btn\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-strip-metadata-toggle\"", html, StringComparison.Ordinal);

        // Worker implements quality, resize, and metadata stripping with guardrails
        Assert.Contains("MagickGeometry", workerJs, StringComparison.Ordinal);
        Assert.Contains("image.resize(", workerJs, StringComparison.Ordinal);
        Assert.Contains("image.strip()", workerJs, StringComparison.Ordinal);
        Assert.Contains("image.quality =", workerJs, StringComparison.Ordinal);

        // Engine forwards options to worker
        Assert.Contains("options: options || null", engineJs, StringComparison.Ordinal);
    }

    [Fact]
    public void ConverterTabLists_FollowWaiAriaTabsPattern()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));

        // Both tablists expose five category tabs plus two inspector tabs.
        Assert.Equal(7, CountOccurrences(html, "role=\"tab\""));

        // Category tablist: every tab points at the shared workspace panel.
        Assert.Equal(5, CountOccurrences(html, "aria-controls=\"jc-workspace-panel\""));
        Assert.Contains("id=\"jc-workspace-panel\"", html, StringComparison.Ordinal);
        Assert.Contains("role=\"tabpanel\"", html, StringComparison.Ordinal);
        Assert.Contains("aria-labelledby=\"jc-tab-image\"", html, StringComparison.Ordinal);

        // Inspector tablist: each tab controls its own panel and each panel is labelled by its tab.
        Assert.Contains("aria-controls=\"jc-insp-panel-format\"", html, StringComparison.Ordinal);
        Assert.Contains("aria-controls=\"jc-insp-panel-options\"", html, StringComparison.Ordinal);
        Assert.Contains("aria-labelledby=\"jc-insp-tab-format\"", html, StringComparison.Ordinal);
        Assert.Contains("aria-labelledby=\"jc-insp-tab-options\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-insp-panel-format\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-insp-panel-options\"", html, StringComparison.Ordinal);

        // Roving tabindex: one selected tab per tablist is tabbable, all others are skipped.
        Assert.Equal(2, CountOccurrences(html, "tabindex=\"0\""));
        Assert.Equal(5, CountOccurrences(html, "tabindex=\"-1\""));

        // Keyboard activation: Arrow keys wrap, Home/End jump, and selection follows focus.
        Assert.Contains("event.key === \"ArrowRight\"", converterJs, StringComparison.Ordinal);
        Assert.Contains("event.key === \"ArrowLeft\"", converterJs, StringComparison.Ordinal);
        Assert.Contains("event.key === \"Home\"", converterJs, StringComparison.Ordinal);
        Assert.Contains("event.key === \"End\"", converterJs, StringComparison.Ordinal);
        Assert.Contains("tabIndex = isActive ? 0 : -1", converterJs, StringComparison.Ordinal);
    }

    private static int CountOccurrences(string content, string value)
    {
        int count = 0;
        int index = 0;
        while ((index = content.IndexOf(value, index, StringComparison.Ordinal)) >= 0)
        {
            count++;
            index += value.Length;
        }

        return count;
    }

    [Fact]
    public void StaticConverterBatchQueue_WiresMultiFileQueueAndZipBuilder()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
        string queueViewJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-queue-view.js"));
        string statusViewJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-status-view.js"));
        string orchestratorJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-orchestrator.js"));
        string zipJsPath = Path.Combine(wwwroot, "js", "zip-builder.js");
        string swJs = File.ReadAllText(Path.Combine(wwwroot, "sw.js"));

        Assert.True(File.Exists(zipJsPath), $"Expected browser ZIP builder at {zipJsPath}");
        string zipJs = File.ReadAllText(zipJsPath);
        Assert.DoesNotContain("http://", zipJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", zipJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("createZipBlob", zipJs, StringComparison.Ordinal);
        Assert.Contains("0x04034b50", zipJs, StringComparison.Ordinal);
        Assert.Contains("0x06054b50", zipJs, StringComparison.Ordinal);

        // Multi-file input, queue table, ES module entry, and ZIP script wired in static converter HTML
        Assert.Contains("multiple", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-queue-table-wrap\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-queue-tbody\"", html, StringComparison.Ordinal);
        Assert.Contains("/js/zip-builder.js", html, StringComparison.Ordinal);
        Assert.Contains("<script type=\"module\" src=\"/converter/converter.js\"></script>", html, StringComparison.Ordinal);
        Assert.Contains("./converter-queue.js", converterJs, StringComparison.Ordinal);
        Assert.Contains("./converter-orchestrator.js", converterJs, StringComparison.Ordinal);

        // Service Worker precaches ZIP builder for offline batch downloads
        Assert.Contains("\"/js/zip-builder.js\"", swJs, StringComparison.Ordinal);

        // Converter & orchestrator support sequential queue, per-item cancel, cancel-all, and bounded ZIP creation
        Assert.Contains("JestaZipBuilder.packageOutputs", orchestratorJs, StringComparison.Ordinal);
        Assert.Contains("handleCancelSingleItem", queueViewJs, StringComparison.Ordinal);
        Assert.Contains("handleCancelAll", statusViewJs, StringComparison.Ordinal);
    }

    [Fact]
    public void StaticConverterEmptyState_UsesRichTargetCardsAndPreSelection()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string formatPickerJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-format-picker.js"));
        string queueJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-queue.js"));
        string converterCss = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.css"));

        // The empty queue renders the same 2-column target cards as a staged queue,
        // and clicking one pre-selects the target for the next added file.
        Assert.Contains("const targets = staged ? state.compatibleTargets : cfg.targetFormats;", formatPickerJs, StringComparison.Ordinal);
        Assert.Contains("els.formatList.setAttribute(\"role\", \"radiogroup\");", formatPickerJs, StringComparison.Ordinal);
        Assert.Contains("preferredTarget", queueJs, StringComparison.Ordinal);
        Assert.DoesNotContain("jc-format-idle-chip", formatPickerJs, StringComparison.Ordinal);
        Assert.DoesNotContain("jc-format-idle-chip", converterCss, StringComparison.Ordinal);
    }

    [Fact]
    public void ExtraImageFormats_AreWiredAcrossStaticUiAndWasmWorker()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string capabilitiesJs = File.ReadAllText(Path.Combine(wwwroot, "js", "capabilities.js"));
        string workerJs = File.ReadAllText(Path.Combine(wwwroot, "js", "converter.worker.js"));

        foreach (string ext in new[] { ".avif", ".gif", ".tiff" })
        {
            Assert.Contains(ext, html, StringComparison.Ordinal);
            Assert.Contains(ext, capabilitiesJs, StringComparison.Ordinal);
            Assert.Contains(ext, workerJs, StringComparison.Ordinal);
        }

        Assert.Contains("magickFormat: \"Avif\"", workerJs, StringComparison.Ordinal);
        Assert.Contains("magickFormat: \"Gif\"", workerJs, StringComparison.Ordinal);
        Assert.Contains("magickFormat: \"Tiff\"", workerJs, StringComparison.Ordinal);
        Assert.Contains("image.write(MagickFormat[targetSpec.magickFormat]", workerJs, StringComparison.Ordinal);
    }

    [Fact]
    public void SpreadsheetConverterAssets_AreWiredAcrossStaticUiWorkerAndServiceWorker()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string capabilitiesJs = File.ReadAllText(Path.Combine(wwwroot, "js", "capabilities.js"));
        string engineJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-engine.js"));
        string workerPath = Path.Combine(wwwroot, "js", "spreadsheet.worker.js");
        string corePath = Path.Combine(wwwroot, "js", "spreadsheet-core.mjs");
        string fflatePath = Path.Combine(wwwroot, "js", "vendor", "fflate.mjs");
        string swJs = File.ReadAllText(Path.Combine(wwwroot, "sw.js"));

        foreach (string assetPath in new[] { workerPath, corePath, fflatePath })
        {
            Assert.True(File.Exists(assetPath), $"Expected spreadsheet asset at {assetPath}");
            Assert.True(new FileInfo(assetPath).Length > 0, $"Expected non-empty asset at {assetPath}");
        }

        string workerJs = File.ReadAllText(workerPath);
        Assert.DoesNotContain("http://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("./spreadsheet-core.mjs", workerJs, StringComparison.Ordinal);

        // UI tabs and spreadsheet options wired in static converter HTML
        Assert.Contains("id=\"jc-category-tabs\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-tab-spreadsheet\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-spreadsheet-options\"", html, StringComparison.Ordinal);

        // Engine routes spreadsheet category to dedicated worker
        Assert.Contains("/js/spreadsheet.worker.js", engineJs, StringComparison.Ordinal);

        // All 4 spreadsheet formats wired in shared capabilities catalog
        foreach (string ext in new[] { ".xlsx", ".csv", ".tsv", ".json" })
        {
            Assert.Contains(ext, capabilitiesJs, StringComparison.Ordinal);
        }

        // Service Worker precaches spreadsheet worker, core, and vendor fflate for offline use
        Assert.Contains("\"/js/spreadsheet.worker.js\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/spreadsheet-core.mjs\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/vendor/fflate.mjs\"", swJs, StringComparison.Ordinal);
    }

    [Fact]
    public void DocumentConverterAssets_AreWiredAcrossStaticUiWorkerAndServiceWorker()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string orchestratorJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-orchestrator.js"));
        string engineJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-engine.js"));
        string workerPath = Path.Combine(wwwroot, "js", "document.worker.js");
        string corePath = Path.Combine(wwwroot, "js", "document-core.mjs");
        string pdfLibPath = Path.Combine(wwwroot, "js", "vendor", "pdf-lib.mjs");
        string pdfJsPath = Path.Combine(wwwroot, "js", "vendor", "pdf.min.mjs");
        string pdfJsWorkerPath = Path.Combine(wwwroot, "js", "vendor", "pdf.worker.min.mjs");
        string swJs = File.ReadAllText(Path.Combine(wwwroot, "sw.js"));

        foreach (string assetPath in new[] { workerPath, corePath, pdfLibPath, pdfJsPath, pdfJsWorkerPath })
        {
            Assert.True(File.Exists(assetPath), $"Expected document asset at {assetPath}");
            Assert.True(new FileInfo(assetPath).Length > 0, $"Expected non-empty asset at {assetPath}");
        }

        string workerJs = File.ReadAllText(workerPath);
        Assert.DoesNotContain("http://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("./document-core.mjs", workerJs, StringComparison.Ordinal);

        Assert.Contains("id=\"jc-tab-document\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-document-options\"", html, StringComparison.Ordinal);

        Assert.Contains("/js/document.worker.js", engineJs, StringComparison.Ordinal);
        Assert.Contains("/js/vendor/pdf.min.mjs", engineJs, StringComparison.Ordinal);
        Assert.Contains("/js/vendor/pdf.worker.min.mjs", engineJs, StringComparison.Ordinal);
        Assert.Contains("renderPdfToImages", engineJs, StringComparison.Ordinal);
        Assert.Contains("imagesToPdf", engineJs, StringComparison.Ordinal);
        Assert.Contains("imagesToPdf", orchestratorJs, StringComparison.Ordinal);

        Assert.Contains("\"/js/document.worker.js\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/document-core.mjs\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/vendor/pdf-lib.mjs\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/vendor/pdf.min.mjs\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/vendor/pdf.worker.min.mjs\"", swJs, StringComparison.Ordinal);
    }

    [Fact]
    public void AudioConverterAssets_AreWiredAndLazyLoadFfmpegWasm()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string capabilitiesJs = File.ReadAllText(Path.Combine(wwwroot, "js", "capabilities.js"));
        string engineJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-engine.js"));
        string workerPath = Path.Combine(wwwroot, "js", "media.worker.js");
        string corePath = Path.Combine(wwwroot, "js", "media-core.mjs");
        string wasmDirectory = Path.Combine(wwwroot, "js", "wasm");
        string ffmpegJsPath = Directory.EnumerateFiles(wasmDirectory, "ffmpeg-core.mjs", SearchOption.AllDirectories).Single();
        string ffmpegWasmPath = Directory.EnumerateFiles(wasmDirectory, "ffmpeg-core.wasm", SearchOption.AllDirectories).Single();
        string swJs = File.ReadAllText(Path.Combine(wwwroot, "sw.js"));

        foreach (string assetPath in new[] { workerPath, corePath, ffmpegJsPath, ffmpegWasmPath })
        {
            Assert.True(File.Exists(assetPath), $"Expected media asset at {assetPath}");
            Assert.True(new FileInfo(assetPath).Length > 0, $"Expected non-empty asset at {assetPath}");
        }

        string workerJs = File.ReadAllText(workerPath);
        Assert.DoesNotContain("http://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("jestaWasmBundles.ffmpeg", workerJs, StringComparison.Ordinal);

        Assert.Contains("id=\"jc-tab-audio\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-audio-options\"", html, StringComparison.Ordinal);

        Assert.Contains("/js/media.worker.js", engineJs, StringComparison.Ordinal);
        foreach (string ext in new[] { ".mp3", ".wav", ".ogg", ".flac", ".m4a" })
        {
            Assert.Contains(ext, capabilitiesJs, StringComparison.Ordinal);
        }

        // Lightweight media worker scripts are precached, while heavy 32 MB ffmpeg-core.wasm is excluded from PRECACHE_URLS
        int precacheStart = swJs.IndexOf("const PRECACHE_URLS", StringComparison.Ordinal);
        int precacheEnd = swJs.IndexOf("];", precacheStart, StringComparison.Ordinal);
        string precacheBlock = swJs.Substring(precacheStart, precacheEnd - precacheStart);
        Assert.Contains("\"/js/media.worker.js\"", precacheBlock, StringComparison.Ordinal);
        Assert.Contains("\"/js/media-core.mjs\"", precacheBlock, StringComparison.Ordinal);
        Assert.DoesNotContain(".wasm\"", precacheBlock, StringComparison.Ordinal);
    }

    [Fact]
    public void VideoConverterAssets_AreWiredAcrossStaticUiAndMediaWorker()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string capabilitiesJs = File.ReadAllText(Path.Combine(wwwroot, "js", "capabilities.js"));
        string engineJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-engine.js"));
        string workerJs = File.ReadAllText(Path.Combine(wwwroot, "js", "media.worker.js"));
        string coreJs = File.ReadAllText(Path.Combine(wwwroot, "js", "media-core.mjs"));

        Assert.Contains("id=\"jc-tab-video\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-video-options\"", html, StringComparison.Ordinal);

        Assert.Contains("VIDEO_TIMEOUT_MS", engineJs, StringComparison.Ordinal);
        Assert.Contains("convertVideoWithCore", workerJs, StringComparison.Ordinal);
        Assert.Contains("palettegen", coreJs, StringComparison.Ordinal);

        foreach (string ext in new[] { ".mp4", ".webm", ".mkv", ".mov", ".gif" })
        {
            Assert.Contains(ext, capabilitiesJs, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void StaticConverter_UsesSharedCapabilitiesCatalogWithoutDuplication()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
        string queueJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-queue.js"));

        int contractsScriptIndex = html.IndexOf("/js/browser-contracts.js", StringComparison.Ordinal);
        int capsScriptIndex = html.IndexOf("/js/capabilities.js", StringComparison.Ordinal);
        int converterScriptIndex = html.IndexOf("/converter/converter.js", StringComparison.Ordinal);
        Assert.True(contractsScriptIndex >= 0, "Expected /js/browser-contracts.js script tag in converter/index.html");
        Assert.True(capsScriptIndex > contractsScriptIndex, "Expected /js/browser-contracts.js to load before /js/capabilities.js");
        Assert.True(converterScriptIndex > capsScriptIndex, "Expected /js/capabilities.js to load before /converter/converter.js");

        string combinedConverterJs = converterJs + "\n" + queueJs;
        Assert.Contains("jestaCapabilities", combinedConverterJs, StringComparison.Ordinal);
        Assert.Contains("LIMITS", combinedConverterJs, StringComparison.Ordinal);

        string[] removedCatalogSymbols =
        [
            "var IMAGE_FORMATS =",
            "var SPREADSHEET_FORMATS =",
            "var DOCUMENT_FORMATS =",
            "var DOCUMENT_SOURCE_FORMATS =",
            "var DOCUMENT_COMPATIBLE_TARGETS =",
            "var AUDIO_FORMATS =",
            "var AUDIO_SOURCE_FORMATS =",
            "var VIDEO_FORMATS =",
            "var VIDEO_SOURCE_FORMATS =",
            "var CATEGORY_CONFIG ="
        ];
        foreach (string symbol in removedCatalogSymbols)
        {
            Assert.DoesNotContain(symbol, converterJs, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void AuthoredStaticAssets_ContainNoUtf8MojibakeOrReplacementCharacters()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        Assert.True(Directory.Exists(wwwroot), $"Expected static web root at {wwwroot}");

        string[] authoredExtensions = [".html", ".js", ".css"];

        // Vendored third-party bundles are not authored here and legitimately contain arbitrary byte sequences.
        string[] vendoredPrefixes = ["js/wasm/", "js/vendor/", "lib/"];

        // Each marker is what a correctly encoded UTF-8 glyph turns into after being decoded as
        // Windows-1252 / Latin-1 one or more times (e.g. "·" -> "Â·", "—" -> "â€”").
        (string Marker, string Description)[] mojibakeMarkers =
        [
            ("\u00e2\u20ac", "â€ (UTF-8 punctuation decoded as Windows-1252)"),
            ("\u00c3\u00a2", "Ã¢ (double-encoded UTF-8 punctuation)"),
            ("\u00c2\u00b7", "Â· (middle dot)"),
            ("\u00c2\u00d7", "Â× (multiplication sign)"),
            ("\u00ef\u00bb\u00bf", "ï»¿ (UTF-8 BOM decoded as Latin-1)"),
            ("\ufffd", "U+FFFD replacement character")
        ];

        // Strict decoder: throws instead of silently substituting U+FFFD for invalid bytes.
        var strictUtf8 = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);
        var scanned = new List<string>();
        var offenders = new List<string>();

        foreach (string file in Directory.EnumerateFiles(wwwroot, "*", SearchOption.AllDirectories))
        {
            if (!authoredExtensions.Contains(Path.GetExtension(file), StringComparer.Ordinal))
            {
                continue;
            }

            string relative = Path.GetRelativePath(wwwroot, file).Replace('\\', '/');

            if (vendoredPrefixes.Any(prefix => relative.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)))
            {
                continue;
            }

            scanned.Add(relative);

            byte[] bytes = File.ReadAllBytes(file);

            if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF)
            {
                offenders.Add($"{relative}: starts with a UTF-8 BOM (must be BOM-less UTF-8)");
                continue;
            }

            string content;
            try
            {
                content = strictUtf8.GetString(bytes);
            }
            catch (DecoderFallbackException)
            {
                offenders.Add($"{relative}: not valid UTF-8");
                continue;
            }

            foreach ((string marker, string description) in mojibakeMarkers)
            {
                int index = content.IndexOf(marker, StringComparison.Ordinal);
                if (index >= 0)
                {
                    offenders.Add($"{relative}: mojibake marker '{description}' at offset {index}");
                }
            }
        }

        // Guard against the sweep silently matching nothing.
        Assert.Contains("converter/index.html", scanned);
        Assert.Contains("converter/converter.js", scanned);
        Assert.Contains("css/tokens.css", scanned);

        Assert.True(
            offenders.Count == 0,
            "Authored static assets must be clean, BOM-less UTF-8 with no mojibake:" +
            Environment.NewLine +
            string.Join(Environment.NewLine, offenders));
    }

    private static string FindRepoRoot()
    {
        string? metadataRoot = typeof(StaticWorkbenchTests).Assembly
            .GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(attr => string.Equals(attr.Key, "RepoRoot", StringComparison.Ordinal))
            ?.Value;

        if (!string.IsNullOrWhiteSpace(metadataRoot) &&
            File.Exists(Path.Combine(metadataRoot, "JestaConverter.slnx")))
        {
            return metadataRoot;
        }

        foreach (string probeStart in new[] { AppContext.BaseDirectory, Directory.GetCurrentDirectory() })
        {
            if (string.IsNullOrWhiteSpace(probeStart))
            {
                continue;
            }

            DirectoryInfo? current = new DirectoryInfo(probeStart);
            while (current is not null)
            {
                if (File.Exists(Path.Combine(current.FullName, "JestaConverter.slnx")))
                {
                    return current.FullName;
                }

                current = current.Parent;
            }
        }

        throw new DirectoryNotFoundException("Could not locate repository root containing JestaConverter.slnx.");
    }
}
