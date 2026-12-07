using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;
using Microsoft.JSInterop;

namespace JestaConverter.Client.Services;

/// <summary>
/// Internal JSON envelope returned by <c>blazor-bridge.js</c> operations.
/// </summary>
internal sealed record JsBridgeEnvelope<T>
{
    public bool Ok { get; init; }
    public T? Data { get; init; }
    public JsBridgeErrorDto? Error { get; init; }
}

internal sealed record JsBridgeErrorDto
{
    public string? Code { get; init; }
    public string? Message { get; init; }
    public string? Hint { get; init; }
    public bool IsCancelled { get; init; }
}

internal sealed record JsHistoryEntryDto
{
    public string Id { get; init; } = string.Empty;
    public long CreatedAtMs { get; init; }
    public string? Category { get; init; }
    public string SourceFileName { get; init; } = string.Empty;
    public string SourceFormatId { get; init; } = string.Empty;
    public string SourceFormatName { get; init; } = string.Empty;
    public string TargetFormatId { get; init; } = string.Empty;
    public string TargetFormatName { get; init; } = string.Empty;
    public int Width { get; init; }
    public int Height { get; init; }
    public long? SourceSizeBytes { get; init; }
    public long? OutputSizeBytes { get; init; }
    public string? OutputFileName { get; init; }
    public double? DurationMs { get; init; }
    public string Status { get; init; } = string.Empty;
    public string? ErrorMessage { get; init; }
    public bool HasOutputBlob { get; init; }
}

internal sealed record JsAppSettingsDto
{
    public string Theme { get; init; } = "system";
    public string ResolvedTheme { get; init; } = "light";
    public int DefaultQuality { get; init; } = 85;
    public bool StripMetadataByDefault { get; init; }
    public bool AutoSaveHistory { get; init; } = true;
    public string DefaultDocumentPageSize { get; init; } = "a4";
    public int DefaultPdfScale { get; init; } = 2;
    public bool FirstRowHeadersByDefault { get; init; } = true;
    public bool PrettyJsonByDefault { get; init; } = true;
}

internal static class JsContractMapper
{
    public static string ToJsCategory(ConversionCategory category) => category switch
    {
        ConversionCategory.Image => "image",
        ConversionCategory.Spreadsheet => "spreadsheet",
        ConversionCategory.Document => "document",
        _ => throw new ArgumentOutOfRangeException(nameof(category), category, "Unsupported browser conversion category.")
    };

    public static ConversionCategory? ParseCategory(string? value) => value?.ToLowerInvariant() switch
    {
        "image" => ConversionCategory.Image,
        "spreadsheet" => ConversionCategory.Spreadsheet,
        "document" => ConversionCategory.Document,
        _ => null
    };

    public static string ToJsStatus(ConversionStatus status) => status switch
    {
        ConversionStatus.Pending => "pending",
        ConversionStatus.Processing => "converting",
        ConversionStatus.Completed => "completed",
        ConversionStatus.Failed => "failed",
        ConversionStatus.Cancelled => "cancelled",
        _ => "completed"
    };

    public static ConversionStatus ParseStatus(string? value) => value?.ToLowerInvariant() switch
    {
        "pending" => ConversionStatus.Pending,
        "converting" or "processing" => ConversionStatus.Processing,
        "completed" => ConversionStatus.Completed,
        "cancelled" => ConversionStatus.Cancelled,
        "failed" => ConversionStatus.Failed,
        _ => ConversionStatus.Failed
    };

    public static string ToJsTheme(ThemePreference theme) => theme switch
    {
        ThemePreference.Light => "light",
        ThemePreference.Dark => "dark",
        _ => "system"
    };

    public static ThemePreference ParseTheme(string? value) => value?.ToLowerInvariant() switch
    {
        "light" => ThemePreference.Light,
        "dark" => ThemePreference.Dark,
        _ => ThemePreference.System
    };

    public static ClientHistoryEntry ToHistoryEntry(JsHistoryEntryDto dto) => new()
    {
        Id = dto.Id,
        CreatedAtMs = dto.CreatedAtMs,
        Category = ParseCategory(dto.Category),
        SourceFileName = dto.SourceFileName,
        SourceFormatId = dto.SourceFormatId,
        SourceFormatName = dto.SourceFormatName,
        TargetFormatId = dto.TargetFormatId,
        TargetFormatName = dto.TargetFormatName,
        Width = dto.Width,
        Height = dto.Height,
        SourceSizeBytes = dto.SourceSizeBytes,
        OutputSizeBytes = dto.OutputSizeBytes,
        OutputFileName = dto.OutputFileName,
        DurationMs = dto.DurationMs,
        Status = ParseStatus(dto.Status),
        ErrorMessage = dto.ErrorMessage,
        HasOutputBlob = dto.HasOutputBlob
    };

    public static AppSettings ToAppSettings(JsAppSettingsDto dto) => new()
    {
        Theme = ParseTheme(dto.Theme),
        ResolvedTheme = string.Equals(dto.ResolvedTheme, "dark", StringComparison.OrdinalIgnoreCase) ? "dark" : "light",
        DefaultQuality = Math.Clamp(dto.DefaultQuality, 10, 100),
        StripMetadataByDefault = dto.StripMetadataByDefault,
        AutoSaveHistory = dto.AutoSaveHistory,
        DefaultDocumentPageSize = string.Equals(dto.DefaultDocumentPageSize, "letter", StringComparison.OrdinalIgnoreCase) ? "letter" : "a4",
        DefaultPdfScale = Math.Clamp(dto.DefaultPdfScale, 1, 3),
        FirstRowHeadersByDefault = dto.FirstRowHeadersByDefault,
        PrettyJsonByDefault = dto.PrettyJsonByDefault
    };

    public static JsAppSettingsDto ToJsAppSettings(AppSettings settings) => new()
    {
        Theme = ToJsTheme(settings.Theme),
        ResolvedTheme = settings.ResolvedTheme,
        DefaultQuality = Math.Clamp(settings.DefaultQuality, 10, 100),
        StripMetadataByDefault = settings.StripMetadataByDefault,
        AutoSaveHistory = settings.AutoSaveHistory,
        DefaultDocumentPageSize = string.Equals(settings.DefaultDocumentPageSize, "letter", StringComparison.OrdinalIgnoreCase) ? "letter" : "a4",
        DefaultPdfScale = Math.Clamp(settings.DefaultPdfScale, 1, 3),
        FirstRowHeadersByDefault = settings.FirstRowHeadersByDefault,
        PrettyJsonByDefault = settings.PrettyJsonByDefault
    };

    public static ClientServiceError ToServiceError(
        JsBridgeErrorDto? dto,
        ConversionErrorCode fallbackCode = ConversionErrorCode.UnexpectedError,
        string fallbackMessage = "An unexpected browser error occurred.")
    {
        if (dto is null)
        {
            return new ClientServiceError(fallbackCode, fallbackMessage);
        }

        var code = ClientServiceError.MapErrorCode(dto.Code, dto.IsCancelled);
        var message = string.IsNullOrWhiteSpace(dto.Message) ? fallbackMessage : dto.Message;
        return new ClientServiceError(code, message, dto.Hint, dto.IsCancelled);
    }
}

/// <summary>
/// Shared thread-safe accessor for the <c>./js/blazor-bridge.js</c> ES module.
/// Centralizes JS module loading, envelope unwrapping, cancellation, and disposal.
/// </summary>
public sealed class BlazorBridgeClient : IAsyncDisposable
{
    private const string ModulePath = "./js/blazor-bridge.js";

    private readonly IJSRuntime _jsRuntime;
    private readonly SemaphoreSlim _moduleLock = new(1, 1);
    private IJSObjectReference? _module;
    private bool _disposed;

    public BlazorBridgeClient(IJSRuntime jsRuntime)
    {
        _jsRuntime = jsRuntime ?? throw new ArgumentNullException(nameof(jsRuntime));
    }

    internal bool IsModuleLoaded => _module is not null;

    internal async Task<IJSObjectReference> GetModuleAsync(CancellationToken cancellationToken = default)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);

        if (_module is not null)
        {
            return _module;
        }

        await _moduleLock.WaitAsync(cancellationToken);
        try
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            _module ??= await _jsRuntime.InvokeAsync<IJSObjectReference>(
                "import",
                cancellationToken,
                ModulePath);
            return _module;
        }
        finally
        {
            _moduleLock.Release();
        }
    }

    internal async Task<ClientServiceResult<T>> InvokeEnvelopeAsync<T>(
        string identifier,
        CancellationToken cancellationToken,
        ConversionErrorCode fallbackCode,
        string fallbackMessage,
        params object?[] args)
    {
        var result = await InvokeNullableEnvelopeAsync<T>(
            identifier,
            cancellationToken,
            fallbackCode,
            fallbackMessage,
            args);

        if (!result.IsSuccess)
        {
            return result!;
        }

        if (result.Value is null)
        {
            return ClientServiceResult<T>.Failure(fallbackCode, fallbackMessage);
        }

        return ClientServiceResult<T>.Success(result.Value);
    }

    internal async Task<ClientServiceResult<T?>> InvokeNullableEnvelopeAsync<T>(
        string identifier,
        CancellationToken cancellationToken,
        ConversionErrorCode fallbackCode,
        string fallbackMessage,
        params object?[] args)
    {
        try
        {
            var module = await GetModuleAsync(cancellationToken);
            var envelope = await module.InvokeAsync<JsBridgeEnvelope<T>>(identifier, cancellationToken, args);

            if (envelope is null)
            {
                return ClientServiceResult<T?>.Failure(fallbackCode, fallbackMessage);
            }

            if (!envelope.Ok)
            {
                return ClientServiceResult<T?>.Failure(
                    JsContractMapper.ToServiceError(envelope.Error, fallbackCode, fallbackMessage));
            }

            return ClientServiceResult<T?>.Success(envelope.Data);
        }
        catch (OperationCanceledException)
        {
            return ClientServiceResult<T?>.Failure(
                ConversionErrorCode.Cancelled,
                "Operation cancelled.",
                isCancelled: true);
        }
        catch (JSDisconnectedException)
        {
            return ClientServiceResult<T?>.Failure(
                ConversionErrorCode.StorageUnavailable,
                "Browser session disconnected.",
                "Reload the page and try again.");
        }
        catch (JSException ex)
        {
            return ClientServiceResult<T?>.Failure(
                fallbackCode,
                string.IsNullOrWhiteSpace(ex.Message) ? fallbackMessage : ex.Message);
        }
    }

    internal async Task<ClientServiceResult> InvokeVoidEnvelopeAsync(
        string identifier,
        CancellationToken cancellationToken,
        ConversionErrorCode fallbackCode,
        string fallbackMessage,
        params object?[] args)
    {
        var result = await InvokeNullableEnvelopeAsync<object>(
            identifier,
            cancellationToken,
            fallbackCode,
            fallbackMessage,
            args);

        return result.IsSuccess
            ? ClientServiceResult.Success()
            : ClientServiceResult.Failure(result.Error!);
    }

    internal async Task<ClientServiceResult<T>> InvokeDirectAsync<T>(
        string identifier,
        CancellationToken cancellationToken,
        ConversionErrorCode fallbackCode,
        string fallbackMessage,
        params object?[] args)
    {
        try
        {
            var module = await GetModuleAsync(cancellationToken);
            var value = await module.InvokeAsync<T>(identifier, cancellationToken, args);
            return ClientServiceResult<T>.Success(value);
        }
        catch (OperationCanceledException)
        {
            return ClientServiceResult<T>.Failure(
                ConversionErrorCode.Cancelled,
                "Operation cancelled.",
                isCancelled: true);
        }
        catch (JSDisconnectedException)
        {
            return ClientServiceResult<T>.Failure(
                ConversionErrorCode.StorageUnavailable,
                "Browser session disconnected.",
                "Reload the page and try again.");
        }
        catch (JSException ex)
        {
            return ClientServiceResult<T>.Failure(
                fallbackCode,
                string.IsNullOrWhiteSpace(ex.Message) ? fallbackMessage : ex.Message);
        }
    }

    internal async Task InvokeFireAndForgetAsync(string identifier, params object?[] args)
    {
        if (_disposed || _module is null)
        {
            return;
        }

        try
        {
            await _module.InvokeVoidAsync(identifier, args);
        }
        catch (Exception ex) when (ex is JSDisconnectedException or ObjectDisposedException or JSException)
        {
            // Best-effort cleanup during cancellation or disposal.
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (_disposed)
        {
            return;
        }

        _disposed = true;
        var module = _module;
        _module = null;

        if (module is not null)
        {
            try
            {
                await module.DisposeAsync();
            }
            catch (Exception ex) when (ex is JSDisconnectedException or ObjectDisposedException)
            {
                // Ignore disconnect during teardown.
            }
        }

        _moduleLock.Dispose();
    }
}
