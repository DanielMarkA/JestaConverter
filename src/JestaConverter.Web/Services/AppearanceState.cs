namespace JestaConverter.Web.Services;

public sealed class AppearanceState
{
    public bool IsDarkMode { get; private set; }

    public string ThemeKey => IsDarkMode ? "dark" : "light";

    public event Action? Changed;

    public void SetDarkMode(bool isDarkMode)
    {
        if (IsDarkMode == isDarkMode)
        {
            return;
        }

        IsDarkMode = isDarkMode;
        Changed?.Invoke();
    }
}
