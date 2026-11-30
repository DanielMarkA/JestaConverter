using MudBlazor;

namespace JestaConverter.Web.Services;

/// <summary>
/// Shared MudBlazor theme used by every layout (workbench and landing page).
/// </summary>
public static class JestaTheme
{
    public static readonly MudTheme Instance = new()
    {
        PaletteLight = new PaletteLight
        {
            Primary = "#1e50a2",
            PrimaryDarken = "#173f82",
            PrimaryLighten = "#3265b8",
            Secondary = "#252a2e",
            Success = "#1e7a50",
            Warning = "#a85d0a",
            Error = "#b42318",
            Info = "#1e50a2",
            Background = "#eef0ec",
            Surface = "#ffffff",
            DrawerBackground = "#252a2e",
            DrawerText = "#ffffff",
            TextPrimary = "#191d20",
            TextSecondary = "#4c555c",
            LinesDefault = "#d4d9d4",
            TableLines = "#e5e8e5"
        },
        PaletteDark = new PaletteDark
        {
            Primary = "#5c92e8",
            PrimaryDarken = "#477ed6",
            PrimaryLighten = "#7ba9ef",
            PrimaryContrastText = "#111416",
            Secondary = "#2b3036",
            Success = "#4cc38a",
            Warning = "#e2a246",
            Error = "#f0655b",
            ErrorContrastText = "#111416",
            Info = "#5c92e8",
            Background = "#181b1e",
            Surface = "#202428",
            DrawerBackground = "#16191c",
            DrawerText = "#edf1f4",
            TextPrimary = "#edf1f4",
            TextSecondary = "#b4bec6",
            LinesDefault = "#31373d",
            TableLines = "#292e34"
        },
        LayoutProperties = new LayoutProperties
        {
            DefaultBorderRadius = "6px"
        },
        Typography = new Typography
        {
            Default = new DefaultTypography
            {
                FontFamily = ["Work Sans", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"]
            }
        }
    };
}
