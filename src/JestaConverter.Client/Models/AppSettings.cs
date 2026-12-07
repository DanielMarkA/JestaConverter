namespace JestaConverter.Client.Models;

/// <summary>
/// User-selected theme mode persisted in browser <c>localStorage</c>.
/// </summary>
public enum ThemePreference
{
    System,
    Light,
    Dark
}

/// <summary>
/// User preferences and default conversion options stored locally in the browser.
/// </summary>
public sealed record AppSettings
{
    public ThemePreference Theme { get; init; } = ThemePreference.System;
    public string ResolvedTheme { get; init; } = "light";
    public int DefaultQuality { get; init; } = 85;
    public bool StripMetadataByDefault { get; init; }
    public bool AutoSaveHistory { get; init; } = true;
    public string DefaultDocumentPageSize { get; init; } = "a4";
    public int DefaultPdfScale { get; init; } = 2;
    public bool FirstRowHeadersByDefault { get; init; } = true;
    public bool PrettyJsonByDefault { get; init; } = true;

    /// <summary>
    /// True when the active resolved theme in the DOM is dark.
    /// </summary>
    public bool IsDarkTheme => string.Equals(ResolvedTheme, "dark", StringComparison.OrdinalIgnoreCase);
}
