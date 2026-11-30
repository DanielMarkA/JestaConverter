(function () {
    "use strict";

    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
        return;
    }

    var isSecureOrigin = window.location.protocol === "https:" ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.hostname === "[::1]";

    if (!isSecureOrigin) {
        return;
    }

    window.addEventListener("load", function () {
        navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {
            // Non-fatal: app still works online without offline cache.
        });
    });
})();
