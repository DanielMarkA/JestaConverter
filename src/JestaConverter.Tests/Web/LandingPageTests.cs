using System.Reflection;
using JestaConverter.Web.Components.Layout;
using JestaConverter.Web.Components.Pages;
using JestaConverter.Web.Services;
using Microsoft.AspNetCore.Components;
using MudBlazor.Utilities;

namespace JestaConverter.Tests.Web;

public class LandingPageTests
{
    [Fact]
    public void Home_MapsToRootRoute()
    {
        var routes = typeof(Home).GetCustomAttributes<RouteAttribute>();

        Assert.Contains(routes, route => route.Template == "/");
    }

    [Fact]
    public void Home_UsesLandingLayout()
    {
        var layout = typeof(Home).GetCustomAttribute<LayoutAttribute>();

        Assert.NotNull(layout);
        Assert.Equal(typeof(LandingLayout), layout.LayoutType);
    }

    [Fact]
    public void LandingLayout_IsAnAsyncDisposableLayoutComponent()
    {
        Assert.True(typeof(LayoutComponentBase).IsAssignableFrom(typeof(LandingLayout)));
        Assert.True(typeof(IAsyncDisposable).IsAssignableFrom(typeof(LandingLayout)));
    }

    [Fact]
    public void Theme_UsesExpectedPalettesAndBorderRadius()
    {
        var theme = JestaTheme.Instance;

        Assert.NotNull(theme);
        Assert.Equal("#1e50a2", theme.PaletteLight.Primary.ToString(MudColorOutputFormats.Hex), ignoreCase: true);
        Assert.Equal("#eef0ec", theme.PaletteLight.Background.ToString(MudColorOutputFormats.Hex), ignoreCase: true);
        Assert.Equal("#5c92e8", theme.PaletteDark.Primary.ToString(MudColorOutputFormats.Hex), ignoreCase: true);
        Assert.Equal("#181b1e", theme.PaletteDark.Background.ToString(MudColorOutputFormats.Hex), ignoreCase: true);
        Assert.Equal("6px", theme.LayoutProperties.DefaultBorderRadius);
    }
}
