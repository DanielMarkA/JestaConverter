const CACHE_PREFIX = "jestaconverter-static-";
const CACHE_NAME = `${CACHE_PREFIX}v1`;

const PRECACHE_URLS = [
    "/converter",
    "/history",
    "/css/tokens.css",
    "/converter/converter.css",
    "/converter/converter.js",
    "/converter/converter-engine.js",
    "/history/history.css",
    "/history/history.js",
    "/js/theme.js",
    "/js/local-history-store.js",
    "/js/sw-register.js",
    "/js/converter.worker.js",
    "/js/wasm/magick-wasm.js",
    "/js/wasm/magick.wasm",
    "/fonts/work-sans-latin.woff2",
    "/fonts/work-sans-latin-ext.woff2",
    "/fonts/jetbrains-mono-latin.woff2",
    "/fonts/jetbrains-mono-latin-ext.woff2",
    "/favicon.png"
];

const STATIC_ROUTE_SET = new Set(["/converter", "/converter/", "/history", "/history/"]);
const STATIC_PREFIXES = ["/css/", "/converter/", "/history/", "/js/", "/fonts/"];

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

function normalizeCachePath(pathname) {
    if (pathname === "/converter/") {
        return "/converter";
    }
    if (pathname === "/history/") {
        return "/history";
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
});
