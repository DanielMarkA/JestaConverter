using System.Text.Json;
using JestaConverter.Client.Models;
using JestaConverter.Client.Services;
using JestaConverter.Core.Enums;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.JSInterop;

namespace JestaConverter.Tests.Client;

public class ClientServicesTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    [Fact]
    public async Task AddJestaConverterClientServices_ResolvesAllClientServices()
    {
        var services = new ServiceCollection();
        services.AddSingleton<IJSRuntime>(new StubJsRuntime(new StubJsObjectReference((_, _) => null)));
        services.AddJestaConverterClientServices();

        await using var provider = services.BuildServiceProvider();

        Assert.NotNull(provider.GetService<BlazorBridgeClient>());
        Assert.NotNull(provider.GetService<IClientCapabilityService>());
        Assert.NotNull(provider.GetService<IBrowserConversionService>());
        Assert.NotNull(provider.GetService<IBrowserHistoryService>());
        Assert.NotNull(provider.GetService<IAppSettingsService>());
    }

    [Theory]
    [InlineData("EmptyFile", false, ConversionErrorCode.EmptyInput)]
    [InlineData("InputTooLarge", false, ConversionErrorCode.InputSizeLimitExceeded)]
    [InlineData("UnsupportedFormat", false, ConversionErrorCode.UnsupportedSourceFormat)]
    [InlineData("SameFormatNotAllowed", false, ConversionErrorCode.UnsupportedTargetFormat)]
    [InlineData("DimensionLimitExceeded", false, ConversionErrorCode.ImageDimensionsExceeded)]
    [InlineData("OutputTooLarge", false, ConversionErrorCode.OutputSizeLimitExceeded)]
    [InlineData("Timeout", false, ConversionErrorCode.Timeout)]
    [InlineData("StorageUnavailable", false, ConversionErrorCode.StorageUnavailable)]
    [InlineData("WorkerError", false, ConversionErrorCode.ConversionEngineFailure)]
    [InlineData("Anything", true, ConversionErrorCode.Cancelled)]
    public void ClientServiceError_MapErrorCode_MapsKnownCodes(
        string jsCode,
        bool isCancelled,
        ConversionErrorCode expected)
    {
        Assert.Equal(expected, ClientServiceError.MapErrorCode(jsCode, isCancelled));
    }

    [Fact]
    public async Task CapabilityService_CachesSnapshotAcrossCalls()
    {
        var callCount = 0;
        var module = new StubJsObjectReference((identifier, _) =>
        {
            if (identifier == "getCapabilitiesSnapshot")
            {
                callCount++;
                return new
                {
                    ok = true,
                    data = new
                    {
                        limits = new { maxFileSizeBytes = 52428800L, maxFileSizeLabel = "50 MB", defaultQuality = 85 },
                        summary = new { categoryCount = 1, formatCount = 2, pairCount = 2 },
                        categories = new[]
                        {
                            new
                            {
                                id = "image",
                                name = "Images",
                                title = "Image Converter",
                                sourceFormats = new[]
                                {
                                    new { id = "png", displayName = "PNG", extension = ".png", mimeType = "image/png", detail = ".png", lossy = false },
                                    new { id = "jpeg", displayName = "JPEG", extension = ".jpg", mimeType = "image/jpeg", detail = ".jpg", lossy = true }
                                },
                                targetFormats = new[]
                                {
                                    new { id = "png", displayName = "PNG", extension = ".png", mimeType = "image/png", detail = ".png", lossy = false },
                                    new { id = "jpeg", displayName = "JPEG", extension = ".jpg", mimeType = "image/jpeg", detail = ".jpg", lossy = true }
                                },
                                compatibleTargets = new Dictionary<string, string[]>
                                {
                                    ["png"] = ["jpeg"],
                                    ["jpeg"] = ["png"]
                                }
                            }
                        }
                    }
                };
            }

            return null;
        });

        await using var bridge = new BlazorBridgeClient(new StubJsRuntime(module));
        var service = new ClientCapabilityService(bridge);

        var first = await service.GetCapabilitiesAsync();
        var targets = await service.GetCompatibleTargetsAsync(ConversionCategory.Image, "png");

        Assert.True(first.IsSuccess);
        Assert.Equal(1, callCount);
        Assert.True(targets.IsSuccess);
        var target = Assert.Single(targets.Value!);
        Assert.Equal("jpeg", target.Id);
        Assert.True(target.Lossy);
    }

    [Fact]
    public async Task ConversionService_MapsStructuredWorkerErrorAndReleasesOnDispose()
    {
        var releasedAll = false;
        var module = new StubJsObjectReference((identifier, _) => identifier switch
        {
            "convertFile" => new
            {
                ok = false,
                error = new
                {
                    code = "InputTooLarge",
                    message = "The selected file exceeds the 50 MB limit.",
                    hint = "Select a smaller file.",
                    isCancelled = false
                }
            },
            "releaseAll" => SetReleasedAll(),
            _ => null
        });

        object? SetReleasedAll()
        {
            releasedAll = true;
            return null;
        }

        await using var bridge = new BlazorBridgeClient(new StubJsRuntime(module));
        var conversionService = new BrowserConversionService(bridge);

        var target = new ClientFormatDescriptor { Id = "webp", Extension = ".webp", MimeType = "image/webp" };
        var result = await conversionService.ConvertAsync("staged-1", ConversionCategory.Image, "png", target);

        Assert.False(result.IsSuccess);
        Assert.NotNull(result.Error);
        Assert.Equal(ConversionErrorCode.InputSizeLimitExceeded, result.Error!.Code);
        Assert.Equal("The selected file exceeds the 50 MB limit.", result.Error.Message);
        Assert.Equal("Select a smaller file.", result.Error.Hint);

        await conversionService.DisposeAsync();
        Assert.True(releasedAll);
    }

    [Fact]
    public async Task ConversionService_PreCancelledToken_ReturnsCancelledWithoutInvokingModule()
    {
        var invoked = false;
        var module = new StubJsObjectReference((_, _) =>
        {
            invoked = true;
            return null;
        });

        await using var bridge = new BlazorBridgeClient(new StubJsRuntime(module));
        await using var conversionService = new BrowserConversionService(bridge);

        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();

        var result = await conversionService.InspectAsync("staged-1", ConversionCategory.Image, cancellationToken: cts.Token);

        Assert.False(result.IsSuccess);
        Assert.True(result.Error!.IsCancelled);
        Assert.Equal(ConversionErrorCode.Cancelled, result.Error.Code);
        Assert.False(invoked);
    }

    [Fact]
    public async Task HistoryService_ListsAndHandlesMissingEntry()
    {
        var module = new StubJsObjectReference((identifier, args) => identifier switch
        {
            "listHistory" => new
            {
                ok = true,
                data = new[]
                {
                    new
                    {
                        id = "entry-1",
                        createdAtMs = 1700000000000L,
                        category = "document",
                        sourceFileName = "notes.md",
                        sourceFormatId = "md",
                        sourceFormatName = "Markdown",
                        targetFormatId = "pdf",
                        targetFormatName = "PDF",
                        width = 0,
                        height = 0,
                        sourceSizeBytes = 1024L,
                        outputSizeBytes = 4096L,
                        outputFileName = "notes.pdf",
                        durationMs = 42.5,
                        status = "completed",
                        errorMessage = (string?)null,
                        hasOutputBlob = true
                    }
                }
            },
            "getHistoryEntry" => new { ok = true, data = (object?)null },
            _ => null
        });

        await using var bridge = new BlazorBridgeClient(new StubJsRuntime(module));
        var historyService = new BrowserHistoryService(bridge);

        var listResult = await historyService.ListAsync();
        Assert.True(listResult.IsSuccess);
        var item = Assert.Single(listResult.Value!);
        Assert.Equal(ConversionCategory.Document, item.Category);
        Assert.Equal(ConversionStatus.Completed, item.Status);
        Assert.True(item.HasOutputBlob);

        var missingResult = await historyService.GetByIdAsync("missing-id");
        Assert.True(missingResult.IsSuccess);
        Assert.Null(missingResult.Value);
    }

    [Fact]
    public async Task HistoryService_RaisesChangedOnSaveDeleteAndClear()
    {
        var module = new StubJsObjectReference((identifier, _) => identifier switch
        {
            "saveHistoryEntry" => new
            {
                ok = true,
                data = new
                {
                    id = "entry-2",
                    createdAtMs = 1700000001000L,
                    category = "image",
                    sourceFileName = "photo.png",
                    sourceFormatId = "png",
                    sourceFormatName = "PNG",
                    targetFormatId = "webp",
                    targetFormatName = "WebP",
                    width = 100,
                    height = 100,
                    sourceSizeBytes = 2000L,
                    outputSizeBytes = 1000L,
                    outputFileName = "photo.webp",
                    durationMs = 15.0,
                    status = "completed",
                    hasOutputBlob = true
                }
            },
            "deleteHistoryEntry" => new { ok = true, data = 0 },
            "clearHistory" => new { ok = true, data = true },
            _ => null
        });

        await using var bridge = new BlazorBridgeClient(new StubJsRuntime(module));
        var historyService = new BrowserHistoryService(bridge);

        var notifications = 0;
        historyService.Changed += () => notifications++;

        var saved = await historyService.SaveAsync(new ClientSaveHistoryRequest
        {
            Category = ConversionCategory.Image,
            SourceFileName = "photo.png",
            SourceFormatId = "png",
            SourceFormatName = "PNG",
            TargetFormatId = "webp",
            TargetFormatName = "WebP",
            Status = ConversionStatus.Completed
        });
        Assert.True(saved.IsSuccess);
        Assert.Equal(1, notifications);

        var deleted = await historyService.DeleteAsync("entry-2");
        Assert.True(deleted.IsSuccess);
        Assert.Equal(2, notifications);

        var cleared = await historyService.ClearAsync();
        Assert.True(cleared.IsSuccess);
        Assert.Equal(3, notifications);
    }

    [Fact]
    public async Task AppSettingsService_InitializesTogglesThemeAndClampsValues()
    {
        var currentTheme = "light";
        var module = new StubJsObjectReference((identifier, args) =>
        {
            switch (identifier)
            {
                case "getAppSettings":
                    return new
                    {
                        theme = currentTheme,
                        resolvedTheme = currentTheme,
                        defaultQuality = 85,
                        stripMetadataByDefault = false,
                        autoSaveHistory = true,
                        defaultDocumentPageSize = "a4",
                        defaultPdfScale = 2,
                        firstRowHeadersByDefault = true,
                        prettyJsonByDefault = true
                    };
                case "setThemePreference":
                    currentTheme = args?[0]?.ToString() ?? "light";
                    return new
                    {
                        theme = currentTheme,
                        resolvedTheme = currentTheme == "dark" ? "dark" : "light",
                        defaultQuality = 85,
                        stripMetadataByDefault = false,
                        autoSaveHistory = true,
                        defaultDocumentPageSize = "a4",
                        defaultPdfScale = 2,
                        firstRowHeadersByDefault = true,
                        prettyJsonByDefault = true
                    };
                case "saveAppSettings":
                    var json = JsonSerializer.Serialize(args?[0], JsonOptions);
                    return JsonSerializer.Deserialize<JsonElement>(json);
                default:
                    return null;
            }
        });

        await using var bridge = new BlazorBridgeClient(new StubJsRuntime(module));
        var settingsService = new AppSettingsService(bridge);

        var changedNotifications = 0;
        settingsService.Changed += () => changedNotifications++;

        var toggled = await settingsService.ToggleThemeAsync();
        Assert.True(toggled.IsDarkTheme);
        Assert.Equal(ThemePreference.Dark, toggled.Theme);
        Assert.Equal(1, changedNotifications);

        var updated = await settingsService.UpdateSettingsAsync(new AppSettings
        {
            Theme = ThemePreference.Light,
            ResolvedTheme = "light",
            DefaultQuality = 999,
            DefaultPdfScale = 9,
            DefaultDocumentPageSize = "invalid",
            AutoSaveHistory = false
        });

        Assert.Equal(100, updated.DefaultQuality);
        Assert.Equal(3, updated.DefaultPdfScale);
        Assert.Equal("a4", updated.DefaultDocumentPageSize);
        Assert.False(updated.AutoSaveHistory);
        Assert.Equal(2, changedNotifications);
    }

    private sealed class StubJsRuntime(IJSObjectReference module) : IJSRuntime
    {
        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, object?[]? args) =>
            InvokeAsync<TValue>(identifier, CancellationToken.None, args);

        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, CancellationToken cancellationToken, object?[]? args)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (identifier == "import" && typeof(TValue) == typeof(IJSObjectReference))
            {
                return ValueTask.FromResult((TValue)module);
            }

            throw new NotSupportedException($"Unexpected JSRuntime call: {identifier}");
        }
    }

    private sealed class StubJsObjectReference(Func<string, object?[]?, object?> handler) : IJSObjectReference
    {
        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, object?[]? args) =>
            InvokeAsync<TValue>(identifier, CancellationToken.None, args);

        public ValueTask<TValue> InvokeAsync<TValue>(string identifier, CancellationToken cancellationToken, object?[]? args)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var raw = handler(identifier, args);
            if (raw is null)
            {
                return ValueTask.FromResult(default(TValue)!);
            }

            if (raw is TValue typed)
            {
                return ValueTask.FromResult(typed);
            }

            var json = JsonSerializer.Serialize(raw, JsonOptions);
            var deserialized = JsonSerializer.Deserialize<TValue>(json, JsonOptions);
            return ValueTask.FromResult(deserialized!);
        }

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
