const CACHE_PREFIX = "jestaconverter-static-";
const CACHE_NAME = `${CACHE_PREFIX}v10`;

const PRECACHE_URLS = [
    "/",
    "/converter",
    "/history",
    "/formats",
    "/settings",
    "/about",
    "/privacy",
    "/terms",
    "/css/tokens.css",
    "/css/shell.css",
    "/css/editorial.css",
    "/landing/landing.css",
    "/landing/landing.js",
    "/converter/converter.css",
    "/converter/converter.js",
    "/converter/converter-engine.js",
    "/history/history.css",
    "/history/history.js",
    "/formats/formats.css",
    "/formats/formats.js",
    "/settings/settings.css",
    "/settings/settings.js",
    "/js/theme.js",
    "/js/capabilities.js",
    "/js/shell.js",
    "/js/editorial-shell.js",
    "/js/local-history-store.js",
    "/js/zip-builder.js",
    "/js/sw-register.js",
    "/js/converter.worker.js",
    "/js/spreadsheet.worker.js",
    "/js/spreadsheet-core.mjs",
    "/js/document.worker.js",
    "/js/document-core.mjs",
    "/js/media.worker.js",
    "/js/media-core.mjs",
    "/js/vendor/fflate.mjs",
    "/js/vendor/pdf-lib.mjs",
    "/js/vendor/pdf.min.mjs",
    "/js/vendor/pdf.worker.min.mjs",
    "/js/wasm/magick-wasm.js",
    "/js/wasm/magick.wasm",
    "/fonts/work-sans-latin.woff2",
    "/fonts/work-sans-latin-ext.woff2",
    "/fonts/jetbrains-mono-latin.woff2",
    "/fonts/jetbrains-mono-latin-ext.woff2",
    "/favicon.png"
];

const STATIC_ROUTE_SET = new Set([
    "/",
    "/converter", "/converter/",
    "/history", "/history/",
    "/formats", "/formats/",
    "/settings", "/settings/",
    "/about", "/about/",
    "/privacy", "/privacy/",
    "/terms", "/terms/"
]);
const STATIC_PREFIXES = ["/css/", "/landing/", "/converter/", "/history/", "/formats/", "/settings/", "/js/", "/fonts/"];

function isCacheableStaticPath(pathname) {
    if (STATIC_ROUTE_SET.has(pathname) || pathname === "/favicon.png") {
        return true;
    }
    for (let i = 0; i < STATIC_PREFIXES.length; i++) {
        if (pathname.startsWith(STATIC_PREFIXES[i])) {
            return true;
        }
    }
    return false;
}

function isImmutableAsset(pathname) {
    return pathname.startsWith("/js/wasm/") ||
        pathname.startsWith("/js/vendor/") ||
        pathname.startsWith("/fonts/") ||
        pathname === "/favicon.png";
}

function normalizeCachePath(pathname) {
    if (pathname.length > 1 && pathname.endsWith("/")) {
        return pathname.slice(0, -1);
    }
    return pathname;
}

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(PRECACHE_URLS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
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

    // Never intercept Blazor SignalR, framework, or API requests.
    if (url.pathname.startsWith("/_blazor") ||
        url.pathname.startsWith("/_framework") ||
        url.pathname.startsWith("/_content") ||
        url.pathname.startsWith("/api/")) {
        return;
    }

    if (!isCacheableStaticPath(url.pathname)) {
        return;
    }

    const cacheKey = normalizeCachePath(url.pathname);

    if (isImmutableAsset(url.pathname)) {
        // Cache-first for heavy/immutable assets (WASM binary, fonts, favicon).
        event.respondWith(
            caches.open(CACHE_NAME).then(async (cache) => {
                const cached = await cache.match(cacheKey, { ignoreSearch: true });
                if (cached) {
                    return cached;
                }

                const networkResponse = await fetch(request);
                if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
                    cache.put(cacheKey, networkResponse.clone());
                }
                return networkResponse;
            })
        );
        return;
    }

    // Network-first with offline cache fallback for HTML pages, CSS, and app JS.
    event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
            try {
                const networkResponse = await fetch(request);
                if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
                    cache.put(cacheKey, networkResponse.clone());
                }
                return networkResponse;
            } catch {
                const cached = await cache.match(cacheKey, { ignoreSearch: true });
                if (cached) {
                    return cached;
                }
                throw new Error("Offline and no cached copy available.");
            }
        })
    );
});
