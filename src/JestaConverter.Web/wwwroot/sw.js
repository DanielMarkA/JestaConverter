importScripts("/js/wasm-bundles.js");

const ENGINE_ASSETS = globalThis.jestaWasmBundles;
const engineBundles = Object.values(ENGINE_ASSETS);
const CACHE_PREFIX = "jestaconverter-static-";
const engineVersions = engineBundles.map(({ version }) => version).join("-");
const CACHE_NAME = `${CACHE_PREFIX}v19-${engineVersions}`;

const PRECACHE_URLS = [
    "/",
    "/converter",
    "/history",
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
    "/converter/converter-worker-channel.js",
    "/converter/converter-queue.js",
    "/converter/converter-orchestrator.js",
    "/converter/converter-formatters.js",
    "/converter/converter-queue-view.js",
    "/converter/converter-format-picker.js",
    "/converter/converter-options-panel.js",
    "/converter/converter-status-view.js",
    "/history/history.css",
    "/history/history.js",
    "/js/theme.js",
    "/js/browser-contracts.js",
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
    "/js/worker-response.mjs",
    "/js/vendor/fflate.mjs",
    "/js/vendor/pdf-lib.mjs",
    "/js/vendor/pdf.min.mjs",
    "/js/vendor/pdf.worker.min.mjs",
    "/js/wasm-bundles.js",
    ...engineBundles.map(({ loader }) => loader),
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
    "/about", "/about/",
    "/privacy", "/privacy/",
    "/terms", "/terms/"
]);
const STATIC_PREFIXES = ["/css/", "/landing/", "/converter/", "/history/", "/js/", "/fonts/"];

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

function isCacheFirstAsset(pathname) {
    return pathname === "/js/wasm-bundles.js" ||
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
            .then(async (cache) => {
                await cache.addAll(PRECACHE_URLS.map((path) => new Request(path, { cache: "reload" })));
                // A cached binary is reusable only at the exact URL of the current bundle.
                const priorCacheKeys = (await caches.keys())
                    .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
                for (const { binary } of engineBundles) {
                    for (const priorKey of priorCacheKeys) {
                        const cached = await caches.match(binary, { cacheName: priorKey });
                        if (cached) {
                            await cache.put(binary, cached);
                            break;
                        }
                    }
                }
            })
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

    const isWasmAsset = url.pathname.startsWith("/js/wasm/");
    if (isWasmAsset || isCacheFirstAsset(url.pathname)) {
        // Retain the full identity of a versioned WASM asset.
        const assetKey = isWasmAsset ? request : cacheKey;
        event.respondWith(
            caches.open(CACHE_NAME).then(async (cache) => {
                const cached = await cache.match(assetKey, { ignoreSearch: !isWasmAsset });
                if (cached) {
                    return cached;
                }

                const networkResponse = await fetch(request);
                if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
                    event.waitUntil(cache.put(assetKey, networkResponse.clone()).catch(() => {}));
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
                    event.waitUntil(cache.put(cacheKey, networkResponse.clone()).catch(() => {}));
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
