namespace JestaConverter.Web.Services;

public enum AppearancePreference
{
    System,
    Light,
    Dark
}

public sealed class AppearanceState
{
    public AppearancePreference Preference { get; private set; } = AppearancePreference.System;

    public bool SystemPrefersDark { get; private set; }

    public bool IsDarkMode => Preference switch
    {
        AppearancePreference.Dark => true,
        AppearancePreference.Light => false,
        _ => SystemPrefersDark
    };

    public string PreferenceKey => ToKey(Preference);

    public string ThemeKey => IsDarkMode ? "dark" : "light";

    public event Action? Changed;

    public event Action<AppearancePreference>? PreferenceChanged;

    public void Initialize(string? preferenceKey, bool systemPrefersDark)
    {
        AppearancePreference parsed = ParsePreference(preferenceKey);
        if (Preference == parsed && SystemPrefersDark == systemPrefersDark)
        {
            return;
        }

        Preference = parsed;
        SystemPrefersDark = systemPrefersDark;
        Changed?.Invoke();
    }

    public void SetPreference(AppearancePreference preference)
    {
        if (Preference == preference)
        {
            return;
        }

        Preference = preference;
        PreferenceChanged?.Invoke(preference);
        Changed?.Invoke();
    }

    public void SetSystemPrefersDark(bool systemPrefersDark)
    {
        if (SystemPrefersDark == systemPrefersDark)
        {
            return;
        }

        SystemPrefersDark = systemPrefersDark;
        Changed?.Invoke();
    }

    public static AppearancePreference ParsePreference(string? value)
    {
        if (string.Equals(value, "dark", StringComparison.OrdinalIgnoreCase))
        {
            return AppearancePreference.Dark;
        }

        if (string.Equals(value, "light", StringComparison.OrdinalIgnoreCase))
        {
            return AppearancePreference.Light;
        }

        return AppearancePreference.System;
    }

    public static string ToKey(AppearancePreference preference) => preference switch
    {
        AppearancePreference.Dark => "dark",
        AppearancePreference.Light => "light",
        _ => "system"
    };
}
