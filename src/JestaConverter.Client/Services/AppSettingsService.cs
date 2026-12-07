using JestaConverter.Client.Models;
using JestaConverter.Core.Enums;

namespace JestaConverter.Client.Services;

/// <summary>
/// Persists and broadcasts theme and workbench preferences via <c>blazor-bridge.js</c>.
/// </summary>
public sealed class AppSettingsService : IAppSettingsService
{
    private readonly BlazorBridgeClient _bridge;
    private readonly SemaphoreSlim _lock = new(1, 1);

    public AppSettingsService(BlazorBridgeClient bridge)
    {
        _bridge = bridge ?? throw new ArgumentNullException(nameof(bridge));
    }

    public AppSettings Current { get; private set; } = new();

    public event Action? Changed;

    public async Task<AppSettings> InitializeAsync(CancellationToken cancellationToken = default)
    {
        await _lock.WaitAsync(cancellationToken);
        try
        {
            var result = await _bridge.InvokeDirectAsync<JsAppSettingsDto>(
                "getAppSettings",
                cancellationToken,
                ConversionErrorCode.StorageUnavailable,
                "Could not read browser settings.");

            if (result.IsSuccess && result.Value is not null)
            {
                UpdateCurrent(JsContractMapper.ToAppSettings(result.Value));
            }

            return Current;
        }
        finally
        {
            _lock.Release();
        }
    }

    public async Task<AppSettings> SetThemeAsync(
        ThemePreference theme,
        CancellationToken cancellationToken = default)
    {
        await _lock.WaitAsync(cancellationToken);
        try
        {
            var result = await _bridge.InvokeDirectAsync<JsAppSettingsDto>(
                "setThemePreference",
                cancellationToken,
                ConversionErrorCode.StorageUnavailable,
                "Could not update theme preference.",
                JsContractMapper.ToJsTheme(theme));

            if (result.IsSuccess && result.Value is not null)
            {
                UpdateCurrent(JsContractMapper.ToAppSettings(result.Value));
            }

            return Current;
        }
        finally
        {
            _lock.Release();
        }
    }

    public Task<AppSettings> ToggleThemeAsync(CancellationToken cancellationToken = default)
    {
        var next = Current.IsDarkTheme ? ThemePreference.Light : ThemePreference.Dark;
        return SetThemeAsync(next, cancellationToken);
    }

    public async Task<AppSettings> UpdateSettingsAsync(
        AppSettings settings,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(settings);

        await _lock.WaitAsync(cancellationToken);
        try
        {
            var dto = JsContractMapper.ToJsAppSettings(settings);
            var result = await _bridge.InvokeDirectAsync<JsAppSettingsDto>(
                "saveAppSettings",
                cancellationToken,
                ConversionErrorCode.StorageUnavailable,
                "Could not save application settings.",
                dto);

            if (result.IsSuccess && result.Value is not null)
            {
                UpdateCurrent(JsContractMapper.ToAppSettings(result.Value));
            }

            return Current;
        }
        finally
        {
            _lock.Release();
        }
    }

    public Task<AppSettings> ResetDefaultsAsync(CancellationToken cancellationToken = default) =>
        UpdateSettingsAsync(new AppSettings(), cancellationToken);

    private void UpdateCurrent(AppSettings next)
    {
        if (next == Current)
        {
            return;
        }

        Current = next;
        Changed?.Invoke();
    }
}
