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

    var serviceWorker = navigator.serviceWorker;
    var registration = serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    if (serviceWorker.controller) {
        registration.catch(function () {});
        return;
    }

    // Let first-use WASM requests reach the cache once the service worker claims this page.
    window.jestaOfflineReady = new Promise(function (resolve) {
        function finish() {
            clearTimeout(timeoutId);
            serviceWorker.removeEventListener("controllerchange", onControllerChange);
            resolve();
        }
        function onControllerChange() {
            if (serviceWorker.controller) finish();
        }

        // Keep online conversion available if the service worker cannot take control.
        var timeoutId = setTimeout(finish, 10000);
        serviceWorker.addEventListener("controllerchange", onControllerChange);
        registration.catch(finish);
    });
})();
