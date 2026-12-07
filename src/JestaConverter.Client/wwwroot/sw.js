// Transition Service Worker for JestaConverter Blazor WASM.
// Clears legacy static-site caches (jestaconverter-*) from earlier deployments
// and passes requests through to the network so Blazor _framework/* bundles
// and SPA routes never serve stale HTML or mismatched WASM assets.

const LEGACY_CACHE_PREFIX = "jestaconverter-";

self.addEventListener("install", (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith(LEGACY_CACHE_PREFIX))
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {
        return;
    }

    // Pass through Blazor framework, navigation, and static assets directly to the network.
    return;
});
