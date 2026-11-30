(function () {
    var key = "jc-theme";
    var mediaQuery = typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    var subscribers = {};
    var nextSubscriberId = 1;

    function normalizePreference(value) {
        if (value === "dark" || value === "light" || value === "system") {
            return value;
        }
        return "system";
    }

    function getSystemPrefersDark() {
        return Boolean(mediaQuery && mediaQuery.matches);
    }

    function getStoredPreference() {
        try {
            return normalizePreference(window.localStorage.getItem(key));
        } catch (e) {
            return "system";
        }
    }

    function resolveTheme(preference, systemPrefersDark) {
        if (preference === "dark") {
            return "dark";
        }
        if (preference === "light") {
            return "light";
        }
        return systemPrefersDark ? "dark" : "light";
    }

    function applyTheme(preference, systemPrefersDark) {
        var resolved = resolveTheme(preference, systemPrefersDark);
        document.documentElement.dataset.theme = resolved;
        document.documentElement.style.colorScheme = resolved;
        return resolved;
    }

    function handleMediaChange(event) {
        var prefersDark = Boolean(event && event.matches);
        var preference = getStoredPreference();
        if (preference === "system") {
            applyTheme(preference, prefersDark);
        }

        Object.keys(subscribers).forEach(function (id) {
            var ref = subscribers[id];
            if (ref && typeof ref.invokeMethodAsync === "function") {
                ref.invokeMethodAsync("OnSystemThemeChanged", prefersDark).catch(function () {
                });
            }
        });
    }

    if (mediaQuery) {
        if (typeof mediaQuery.addEventListener === "function") {
            mediaQuery.addEventListener("change", handleMediaChange);
        } else if (typeof mediaQuery.addListener === "function") {
            mediaQuery.addListener(handleMediaChange);
        }
    }

    window.addEventListener("storage", function (event) {
        if (event && (event.key === key || event.key === null)) {
            applyTheme(getStoredPreference(), getSystemPrefersDark());
        }
    });

    window.jestaTheme = {
        get: function () {
            return resolveTheme(getStoredPreference(), getSystemPrefersDark());
        },
        getState: function () {
            return {
                preference: getStoredPreference(),
                systemPrefersDark: getSystemPrefersDark()
            };
        },
        set: function (preference) {
            var normalized = normalizePreference(preference);
            applyTheme(normalized, getSystemPrefersDark());
            try {
                if (normalized === "system") {
                    window.localStorage.removeItem(key);
                } else {
                    window.localStorage.setItem(key, normalized);
                }
            } catch (e) {
            }
        },
        subscribe: function (dotNetRef) {
            var id = nextSubscriberId++;
            if (dotNetRef) {
                subscribers[id] = dotNetRef;
            }
            return {
                subscriptionId: id,
                preference: getStoredPreference(),
                systemPrefersDark: getSystemPrefersDark()
            };
        },
        unsubscribe: function (subscriptionId) {
            delete subscribers[subscriptionId];
        }
    };

    applyTheme(getStoredPreference(), getSystemPrefersDark());
})();
