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
            Path.Combine("settings", "index.html"),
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

        string[] precachedRoutes = ["\"/\"", "\"/converter\"", "\"/history\"", "\"/settings\"", "\"/about\"", "\"/privacy\"", "\"/terms\""];
        foreach (string route in precachedRoutes)
        {
            Assert.Contains(route, swJs, StringComparison.Ordinal);
        }

        string shellJs = File.ReadAllText(Path.Combine(webRoot, "js", "shell.js"));
        Assert.Contains("href: \"/converter\"", shellJs, StringComparison.Ordinal);
        Assert.Contains("href: \"/history\"", shellJs, StringComparison.Ordinal);
        Assert.DoesNotContain("/formats", shellJs, StringComparison.Ordinal);
        Assert.Contains("href: \"/settings\"", shellJs, StringComparison.Ordinal);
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
    public void MapStaticWorkbenchEndpoints_RegistersPublicStaticRoutesAndRedirects()
    {
        var app = WebApplication.CreateBuilder().Build();
        app.MapStaticWorkbenchEndpoints();

        var routePatterns = ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(ds => ds.Endpoints)
            .OfType<RouteEndpoint>()
            .Select(e => e.RoutePattern.RawText)
            .ToList();

        Assert.Equal(10, routePatterns.Count);
        Assert.Contains("/", routePatterns);
        Assert.Contains("/converter", routePatterns);
        Assert.Contains("/history", routePatterns);
        Assert.Contains("/settings", routePatterns);
        Assert.Contains("/about", routePatterns);
        Assert.Contains("/privacy", routePatterns);
        Assert.Contains("/terms", routePatterns);
        Assert.Contains("/not-found", routePatterns);
        Assert.Contains("/dashboard", routePatterns);
        Assert.Contains("/tools", routePatterns);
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
        Assert.Contains("/converter/converter.css", html, StringComparison.Ordinal);
        Assert.Contains("/history/history.css", html, StringComparison.Ordinal);
        Assert.Contains("/js/theme.js", html, StringComparison.Ordinal);
        Assert.Contains("/js/local-history-store.js", html, StringComparison.Ordinal);
        Assert.Contains("/history/history.js", html, StringComparison.Ordinal);

        string storePath = Path.Combine(wwwroot, "js", "local-history-store.js");
        Assert.True(File.Exists(storePath), $"Expected local history store at {storePath}");

        string storeJs = File.ReadAllText(storePath);
        Assert.Contains("\"jestaconverter-local\"", storeJs, StringComparison.Ordinal);
        Assert.Contains("\"jc_browser_session\"", storeJs, StringComparison.Ordinal);
        Assert.Contains("SameSite=Strict", storeJs, StringComparison.Ordinal);
        Assert.Contains("MAX_ENTRIES = 100", storeJs, StringComparison.Ordinal);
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
        string[] expectedPrecacheAssets =
        [
            "\"/converter\"",
            "\"/history\"",
            "\"/css/tokens.css\"",
            "\"/js/converter.worker.js\"",
            "\"/js/wasm/magick-wasm.js\"",
            "\"/js/wasm/magick.wasm\"",
            "\"/js/local-history-store.js\"",
            "\"/fonts/work-sans-latin.woff2\"",
            "\"/fonts/jetbrains-mono-latin.woff2\""
        ];

        foreach (string asset in expectedPrecacheAssets)
        {
            Assert.Contains(asset, swJs, StringComparison.Ordinal);
        }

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
    public void StaticConverterBatchQueue_WiresMultiFileQueueAndZipBuilder()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
        string zipJsPath = Path.Combine(wwwroot, "js", "zip-builder.js");
        string swJs = File.ReadAllText(Path.Combine(wwwroot, "sw.js"));

        Assert.True(File.Exists(zipJsPath), $"Expected browser ZIP builder at {zipJsPath}");
        string zipJs = File.ReadAllText(zipJsPath);
        Assert.DoesNotContain("http://", zipJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", zipJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("createZipBlob", zipJs, StringComparison.Ordinal);
        Assert.Contains("0x04034b50", zipJs, StringComparison.Ordinal);
        Assert.Contains("0x06054b50", zipJs, StringComparison.Ordinal);

        // Multi-file input, batch queue stage, and ZIP script wired in static converter HTML
        Assert.Contains("multiple", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-batch-stage\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-queue-list\"", html, StringComparison.Ordinal);
        Assert.Contains("/js/zip-builder.js", html, StringComparison.Ordinal);

        // Service Worker precaches ZIP builder for offline batch downloads
        Assert.Contains("\"/js/zip-builder.js\"", swJs, StringComparison.Ordinal);

        // Converter script supports sequential queue, per-item cancel, cancel-all, and ZIP creation
        Assert.Contains("JestaZipBuilder.createZipBlob", converterJs, StringComparison.Ordinal);
        Assert.Contains("handleCancelSingleItem", converterJs, StringComparison.Ordinal);
        Assert.Contains("handleCancelAll", converterJs, StringComparison.Ordinal);
    }

    [Fact]
    public void StaticConverterEmptyState_UsesRichTargetCardsAndPreSelection()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
        string converterCss = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.css"));

        // The empty queue renders the same 2-column target cards as a staged queue,
        // and clicking one pre-selects the target for the next added file.
        Assert.Contains("var targets = staged ? state.compatibleTargets : cfg.formats;", converterJs, StringComparison.Ordinal);
        Assert.Contains("els.formatList.setAttribute(\"role\", \"radiogroup\");", converterJs, StringComparison.Ordinal);
        Assert.Contains("state.preferredTarget = format;", converterJs, StringComparison.Ordinal);
        Assert.DoesNotContain("jc-format-idle-chip", converterJs, StringComparison.Ordinal);
        Assert.DoesNotContain("jc-format-idle-chip", converterCss, StringComparison.Ordinal);
    }

    [Fact]
    public void ExtraImageFormats_AreWiredAcrossStaticUiAndWasmWorker()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
        string workerJs = File.ReadAllText(Path.Combine(wwwroot, "js", "converter.worker.js"));

        foreach (string ext in new[] { ".avif", ".gif", ".tiff" })
        {
            Assert.Contains(ext, html, StringComparison.Ordinal);
            Assert.Contains(ext, converterJs, StringComparison.Ordinal);
            Assert.Contains(ext, workerJs, StringComparison.Ordinal);
        }

        Assert.Contains("MagickFormat.Avif", workerJs, StringComparison.Ordinal);
        Assert.Contains("MagickFormat.Gif", workerJs, StringComparison.Ordinal);
        Assert.Contains("MagickFormat.Tiff", workerJs, StringComparison.Ordinal);
    }

    [Fact]
    public void SpreadsheetConverterAssets_AreWiredAcrossStaticUiWorkerAndServiceWorker()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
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

        // UI tabs, table preview, and spreadsheet options wired in static converter HTML
        Assert.Contains("id=\"jc-category-tabs\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-tab-spreadsheet\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-table-stage\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-spreadsheet-options\"", html, StringComparison.Ordinal);

        // Engine routes spreadsheet category to dedicated worker
        Assert.Contains("/js/spreadsheet.worker.js", engineJs, StringComparison.Ordinal);

        // All 4 spreadsheet formats wired in converter.js
        foreach (string ext in new[] { ".xlsx", ".csv", ".tsv", ".json" })
        {
            Assert.Contains(ext, converterJs, StringComparison.Ordinal);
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
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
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
        Assert.Contains("id=\"jc-doc-stage\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-document-options\"", html, StringComparison.Ordinal);

        Assert.Contains("/js/document.worker.js", engineJs, StringComparison.Ordinal);
        Assert.Contains("/js/vendor/pdf.min.mjs", engineJs, StringComparison.Ordinal);
        Assert.Contains("/js/vendor/pdf.worker.min.mjs", engineJs, StringComparison.Ordinal);
        Assert.Contains("renderPdfToImages", engineJs, StringComparison.Ordinal);
        Assert.Contains("imagesToPdf", engineJs, StringComparison.Ordinal);
        Assert.Contains("handleCombinedImagesToPdf", converterJs, StringComparison.Ordinal);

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
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
        string engineJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-engine.js"));
        string workerPath = Path.Combine(wwwroot, "js", "media.worker.js");
        string corePath = Path.Combine(wwwroot, "js", "media-core.mjs");
        string ffmpegJsPath = Path.Combine(wwwroot, "js", "wasm", "ffmpeg-core.mjs");
        string ffmpegWasmPath = Path.Combine(wwwroot, "js", "wasm", "ffmpeg-core.wasm");
        string swJs = File.ReadAllText(Path.Combine(wwwroot, "sw.js"));

        foreach (string assetPath in new[] { workerPath, corePath, ffmpegJsPath, ffmpegWasmPath })
        {
            Assert.True(File.Exists(assetPath), $"Expected media asset at {assetPath}");
            Assert.True(new FileInfo(assetPath).Length > 0, $"Expected non-empty asset at {assetPath}");
        }

        string workerJs = File.ReadAllText(workerPath);
        Assert.DoesNotContain("http://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("https://", workerJs, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("/js/wasm/ffmpeg-core.wasm", workerJs, StringComparison.Ordinal);

        Assert.Contains("id=\"jc-tab-audio\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-audio-stage\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-audio-options\"", html, StringComparison.Ordinal);

        Assert.Contains("/js/media.worker.js", engineJs, StringComparison.Ordinal);
        foreach (string ext in new[] { ".mp3", ".wav", ".ogg", ".flac", ".m4a" })
        {
            Assert.Contains(ext, converterJs, StringComparison.Ordinal);
        }

        // Lightweight media worker scripts are precached, while heavy 32 MB ffmpeg-core.wasm is lazy-loaded and cached on first use
        Assert.Contains("\"/js/media.worker.js\"", swJs, StringComparison.Ordinal);
        Assert.Contains("\"/js/media-core.mjs\"", swJs, StringComparison.Ordinal);
        Assert.DoesNotContain("\"/js/wasm/ffmpeg-core.wasm\"", swJs, StringComparison.Ordinal);
    }

    [Fact]
    public void VideoConverterAssets_AreWiredAcrossStaticUiAndMediaWorker()
    {
        string repoRoot = FindRepoRoot();
        string wwwroot = Path.Combine(repoRoot, "src", "JestaConverter.Web", "wwwroot");

        string html = File.ReadAllText(Path.Combine(wwwroot, "converter", "index.html"));
        string converterJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter.js"));
        string engineJs = File.ReadAllText(Path.Combine(wwwroot, "converter", "converter-engine.js"));
        string workerJs = File.ReadAllText(Path.Combine(wwwroot, "js", "media.worker.js"));
        string coreJs = File.ReadAllText(Path.Combine(wwwroot, "js", "media-core.mjs"));

        Assert.Contains("id=\"jc-tab-video\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-video-stage\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-video-player\"", html, StringComparison.Ordinal);
        Assert.Contains("id=\"jc-video-options\"", html, StringComparison.Ordinal);

        Assert.Contains("VIDEO_TIMEOUT_MS", engineJs, StringComparison.Ordinal);
        Assert.Contains("convertVideoWithCore", workerJs, StringComparison.Ordinal);
        Assert.Contains("palettegen", coreJs, StringComparison.Ordinal);

        foreach (string ext in new[] { ".mp4", ".webm", ".mkv", ".mov", ".gif" })
        {
            Assert.Contains(ext, converterJs, StringComparison.Ordinal);
        }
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
