using JestaConverter.Client.Models;

namespace JestaConverter.Client.Services;

/// <summary>
/// Manages browser-persisted theme preferences and default converter settings.
/// </summary>
public interface IAppSettingsService
{
    /// <summary>
    /// Current cached settings snapshot. Call <see cref="InitializeAsync"/> before reading initial persisted values.
    /// </summary>
    AppSettings Current { get; }

    /// <summary>
    /// Raised whenever theme or application settings change.
    /// </summary>
    event Action? Changed;

    /// <summary>
    /// Loads persisted settings and resolved theme from browser storage.
    /// </summary>
    Task<AppSettings> InitializeAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Applies and persists a theme preference (<c>System</c>, <c>Light</c>, or <c>Dark</c>).
    /// </summary>
    Task<AppSettings> SetThemeAsync(ThemePreference theme, CancellationToken cancellationToken = default);

    /// <summary>
    /// Toggles between light and dark theme based on the currently resolved theme.
    /// </summary>
    Task<AppSettings> ToggleThemeAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Persists updated application settings and applies the selected theme.
    /// </summary>
    Task<AppSettings> UpdateSettingsAsync(AppSettings settings, CancellationToken cancellationToken = default);

    /// <summary>
    /// Resets all preferences and theme back to defaults.
    /// </summary>
    Task<AppSettings> ResetDefaultsAsync(CancellationToken cancellationToken = default);
}
