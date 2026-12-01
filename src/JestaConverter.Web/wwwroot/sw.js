const CACHE_PREFIX = "jestaconverter-static-";
const CACHE_NAME = `${CACHE_PREFIX}v14`;

const PRECACHE_URLS = [
    "/",
    "/converter",
    "/history",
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
    "/settings/settings.css",
    "/settings/settings.js",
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
    "/js/wasm/magick-wasm.js",
    "/js/wasm/ffmpeg-core.mjs",
    "/fonts/work-sans-latin.woff2",
    "/fonts/work-sans-latin-ext.woff2",
    "/fonts/jetbrains-mono-latin.woff2",
    "/fonts/jetbrains-mono-latin-ext.woff2",
    "/favicon.png"
];

const ENGINE_ASSETS = {
    magick: ["/js/wasm/magick-wasm.js", "/js/wasm/magick.wasm"],
    ffmpeg: ["/js/wasm/ffmpeg-core.mjs", "/js/wasm/ffmpeg-core.wasm"]
};

async function offlineStatus(cache) {
    const paths = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
    return {
        shell: PRECACHE_URLS.every((path) => paths.has(path)),
        magick: ENGINE_ASSETS.magick.every((path) => paths.has(path)),
        ffmpeg: ENGINE_ASSETS.ffmpeg.every((path) => paths.has(path)),
        cacheCount: (await caches.keys()).filter((key) => key.startsWith(CACHE_PREFIX)).length
    };
}

let cacheOperation = Promise.resolve();
self.addEventListener("message", (event) => {
    const command = event.data?.type;
    const port = event.ports[0];
    if (!port || !["offline-status", "offline-warm", "offline-reset"].includes(command)) {
        return;
    }

    const operation = cacheOperation.then(async () => {
        const cache = await caches.open(CACHE_NAME);
        if (command === "offline-warm") {
            for (const assets of Object.values(ENGINE_ASSETS)) {
                for (const path of assets) {
                    if (!(await cache.match(path))) {
                        await cache.add(path);
                    }
                }
            }
        } else if (command === "offline-reset") {
            // Keep the existing shell intact if fetching its replacement fails.
            await cache.addAll(PRECACHE_URLS.map((path) => new Request(path, { cache: "reload" })));
            const precached = new Set(PRECACHE_URLS);
            for (const request of await cache.keys()) {
                if (!precached.has(new URL(request.url).pathname)) {
                    await cache.delete(request);
                }
            }
        }
        return offlineStatus(cache);
    });
    cacheOperation = operation.catch(() => {});
    event.waitUntil(operation.then(
        (status) => port.postMessage({ ok: true, status }),
        () => port.postMessage({ ok: false })
    ));
});

const STATIC_ROUTE_SET = new Set([
    "/",
    "/converter", "/converter/",
    "/history", "/history/",
    "/settings", "/settings/",
    "/about", "/about/",
    "/privacy", "/privacy/",
    "/terms", "/terms/"
]);
const STATIC_PREFIXES = ["/css/", "/landing/", "/converter/", "/history/", "/settings/", "/js/", "/fonts/"];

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
                    event.waitUntil(cache.put(cacheKey, networkResponse.clone()).catch(() => {}));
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
