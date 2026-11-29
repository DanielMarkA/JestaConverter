using JestaConverter.Web.Services;

namespace JestaConverter.Tests.Web;

public class AppearanceStateTests
{
    [Fact]
    public void Defaults_ToSystemPreference()
    {
        var state = new AppearanceState();

        Assert.Equal(AppearancePreference.System, state.Preference);
        Assert.Equal("system", state.PreferenceKey);
        Assert.False(state.SystemPrefersDark);
        Assert.False(state.IsDarkMode);
        Assert.Equal("light", state.ThemeKey);
    }

    [Theory]
    [InlineData(null, true, AppearancePreference.System, true, "dark")]
    [InlineData("", true, AppearancePreference.System, true, "dark")]
    [InlineData("system", true, AppearancePreference.System, true, "dark")]
    [InlineData("system", false, AppearancePreference.System, false, "light")]
    [InlineData("invalid", true, AppearancePreference.System, true, "dark")]
    [InlineData("light", true, AppearancePreference.Light, false, "light")]
    [InlineData("LIGHT", true, AppearancePreference.Light, false, "light")]
    [InlineData("dark", false, AppearancePreference.Dark, true, "dark")]
    [InlineData("DARK", false, AppearancePreference.Dark, true, "dark")]
    public void Initialize_ResolvesPreferenceAndEffectiveTheme(
        string? storedPreference,
        bool systemPrefersDark,
        AppearancePreference expectedPreference,
        bool expectedDarkMode,
        string expectedThemeKey)
    {
        var state = new AppearanceState();
        int preferenceChangedCount = 0;
        state.PreferenceChanged += _ => preferenceChangedCount++;

        state.Initialize(storedPreference, systemPrefersDark);

        Assert.Equal(expectedPreference, state.Preference);
        Assert.Equal(systemPrefersDark, state.SystemPrefersDark);
        Assert.Equal(expectedDarkMode, state.IsDarkMode);
        Assert.Equal(expectedThemeKey, state.ThemeKey);
        Assert.Equal(0, preferenceChangedCount);
    }

    [Fact]
    public void Initialize_OnlyRaisesChangedWhenStateChanges()
    {
        var state = new AppearanceState();
        int changedCount = 0;
        state.Changed += () => changedCount++;

        state.Initialize("system", false);
        Assert.Equal(0, changedCount);

        state.Initialize("system", true);
        Assert.Equal(1, changedCount);

        state.Initialize("system", true);
        Assert.Equal(1, changedCount);
    }

    [Fact]
    public void SetPreference_UpdatesThemeAndRaisesEventsOncePerChange()
    {
        var state = new AppearanceState();
        state.Initialize("system", true);

        int changedCount = 0;
        var recordedPreferences = new List<AppearancePreference>();
        state.Changed += () => changedCount++;
        state.PreferenceChanged += pref => recordedPreferences.Add(pref);

        state.SetPreference(AppearancePreference.Light);

        Assert.Equal(AppearancePreference.Light, state.Preference);
        Assert.Equal("light", state.PreferenceKey);
        Assert.False(state.IsDarkMode);
        Assert.Equal("light", state.ThemeKey);
        Assert.Equal(1, changedCount);
        Assert.Equal([AppearancePreference.Light], recordedPreferences);

        // No-op on same preference
        state.SetPreference(AppearancePreference.Light);
        Assert.Equal(1, changedCount);
        Assert.Single(recordedPreferences);

        // Switching back to System restores OS dark mode
        state.SetPreference(AppearancePreference.System);
        Assert.True(state.IsDarkMode);
        Assert.Equal("dark", state.ThemeKey);
        Assert.Equal(2, changedCount);
        Assert.Equal([AppearancePreference.Light, AppearancePreference.System], recordedPreferences);
    }

    [Fact]
    public void SetSystemPrefersDark_TracksOsChangesWithoutOverridingExplicitSelection()
    {
        var state = new AppearanceState();
        int changedCount = 0;
        int preferenceChangedCount = 0;
        state.Changed += () => changedCount++;
        state.PreferenceChanged += _ => preferenceChangedCount++;

        // Under System preference, effective theme tracks OS
        state.SetSystemPrefersDark(true);
        Assert.True(state.IsDarkMode);
        Assert.Equal(1, changedCount);
        Assert.Equal(0, preferenceChangedCount);

        // No-op when unchanged
        state.SetSystemPrefersDark(true);
        Assert.Equal(1, changedCount);

        // Lock to Light; OS changes update SystemPrefersDark but keep IsDarkMode false
        state.SetPreference(AppearancePreference.Light);
        state.SetSystemPrefersDark(false);
        Assert.False(state.SystemPrefersDark);
        Assert.False(state.IsDarkMode);

        state.SetSystemPrefersDark(true);
        Assert.True(state.SystemPrefersDark);
        Assert.False(state.IsDarkMode);
        Assert.Equal(1, preferenceChangedCount);
    }

    [Theory]
    [InlineData(AppearancePreference.System, "system")]
    [InlineData(AppearancePreference.Light, "light")]
    [InlineData(AppearancePreference.Dark, "dark")]
    public void ToKey_AndParsePreference_RoundTrip(AppearancePreference preference, string expectedKey)
    {
        string key = AppearanceState.ToKey(preference);
        Assert.Equal(expectedKey, key);
        Assert.Equal(preference, AppearanceState.ParsePreference(key));
    }
}
