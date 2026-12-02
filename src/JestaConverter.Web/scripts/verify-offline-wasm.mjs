import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import "../wwwroot/js/wasm-bundles.js";

const origin = "https://local.test";
const sw = readFileSync(new URL("../wwwroot/sw.js", import.meta.url), "utf8");
const { magick, ffmpeg } = globalThis.jestaWasmBundles;
const keyFor = (request) => new URL(request.url ?? request, origin).href;
const response = (body) => ({ body, ok: true, type: "basic", clone: () => response(body) });
const httpRequests = [];
const entriesByCache = new Map();
let online = true;

async function fetchAsset(request) {
    const url = new URL(keyFor(request));
    httpRequests.push(url.pathname);
    if (!online) throw new TypeError("Offline");
    return response(url.pathname);
}

const caches = {
    async open(name) {
        if (!entriesByCache.has(name)) entriesByCache.set(name, new Map());
        const entries = entriesByCache.get(name);
        return {
            async match(request, { ignoreSearch = false } = {}) {
                const key = keyFor(request);
                if (!ignoreSearch) return entries.get(key);
                return [...entries].find(([candidate]) => candidate.split("?")[0] === key.split("?")[0])?.[1];
            },
            async put(request, value) { entries.set(keyFor(request), value); },
            async addAll(requests) {
                for (const request of requests) await this.put(request, await fetchAsset(request));
            }
        };
    },
    async match(request, { cacheName, ...options }) {
        if (entriesByCache.has(cacheName)) return (await this.open(cacheName)).match(request, options);
    },
    async keys() { return [...entriesByCache.keys()]; },
    async delete(name) { return entriesByCache.delete(name); }
};

function loadServiceWorker(source) {
    const listeners = new Map();
    const context = createContext({
        caches,
        fetch: fetchAsset,
        URL,
        Request: function (url, options) { return new Request(keyFor(url), options); },
        self: {
            location: { origin },
            addEventListener: (type, handler) => listeners.set(type, handler),
            skipWaiting() {},
            clients: { claim() {} }
        },
        importScripts: (url) => {
            assert.equal(url, "/js/wasm-bundles.js");
            const src = readFileSync(new URL(`../wwwroot${url}`, import.meta.url), "utf8");
            runInContext(src, context);
        }
    });
    runInContext(source, context);
    return async (type, url) => {
        const pending = [];
        let result;
        listeners.get(type)({
            request: url && new Request(keyFor(url)),
            respondWith: (promise) => { result = promise; },
            waitUntil: (promise) => pending.push(promise)
        });
        const value = await result;
        await Promise.all(pending);
        return value?.body;
    };
}

const unversioned = await caches.open("jestaconverter-static-v17");
await unversioned.put("/js/wasm/magick.wasm", response("unversioned Magick WASM"));
await unversioned.put("/js/wasm/ffmpeg-core.wasm", response("unversioned FFmpeg WASM"));
const previous = await caches.open("jestaconverter-static-v18-previous");
const oldMagickBinary = "/js/wasm/000000000000000000000000/magick.wasm";
await previous.put(oldMagickBinary, response("older Magick WASM"));
await previous.put(ffmpeg.binary, response("previously downloaded current FFmpeg WASM"));

const updatedWorker = loadServiceWorker(sw);
await updatedWorker("install");
await updatedWorker("activate");
assert.equal((await caches.keys()).length, 1);
assert.ok(!httpRequests.some((path) => path.endsWith(".wasm")), "Installation must not download binaries");

online = false;
for (const path of ["/js/wasm-bundles.js", magick.loader, ffmpeg.loader]) {
    assert.equal(await updatedWorker("fetch", path), path, `Must serve ${path} offline`);
}
assert.equal(await updatedWorker("fetch", ffmpeg.binary), "previously downloaded current FFmpeg WASM");
await assert.rejects(updatedWorker("fetch", oldMagickBinary), /Offline/);
await assert.rejects(updatedWorker("fetch", magick.binary), /Offline/, "An outdated binary must not be reused");

online = true;
assert.equal(await updatedWorker("fetch", magick.binary), magick.binary);
online = false;
assert.equal(await updatedWorker("fetch", magick.binary), magick.binary);

online = true;
httpRequests.length = 0;
const shellSource = sw.replace(/(\$\{CACHE_PREFIX\}v)(\d+)-/, (_, prefix, version) => `${prefix}${Number(version) + 1}-`);
assert.notEqual(shellSource, sw, "The simulated shell update must change the cache revision");
const shellUpdate = loadServiceWorker(shellSource);
await shellUpdate("install");
await shellUpdate("activate");
online = false;
assert.equal(await shellUpdate("fetch", magick.binary), magick.binary);
assert.equal(await shellUpdate("fetch", ffmpeg.binary), "previously downloaded current FFmpeg WASM");
assert.ok(!httpRequests.some((path) => path.endsWith(".wasm")), "Unchanged binaries must stay cached");

const serviceWorker = new EventTarget();
serviceWorker.controller = null;
serviceWorker.register = async () => {};
let workerStarts = 0;
const browser = createContext({
    navigator: { serviceWorker },
    location: { protocol: "https:", hostname: "local.test" },
    setTimeout,
    clearTimeout,
    Worker: class {
        constructor() { workerStarts++; }
        addEventListener(type, handler) {
            if (type === "message") this.onMessage = handler;
        }
        postMessage({ id }) {
            this.onMessage({ data: { id, ok: true, result: "converted" } });
        }
    }
});
runInContext("window = globalThis", browser);
for (const script of ["js/sw-register.js", "converter/converter-worker-channel.js"]) {
    runInContext(readFileSync(new URL(`../wwwroot/${script}`, import.meta.url), "utf8"), browser);
}
const channel = browser.JestaWorkerTransport.createWorkerChannel("/js/converter.worker.js", browser.jestaOfflineReady);
const cancellation = new AbortController();
const canceled = channel.send({}, [], cancellation.signal, 1000);
cancellation.abort();
await assert.rejects(canceled, { name: "AbortError" });
const firstConversion = channel.send({}, [], undefined, 1000);
await Promise.resolve();
assert.equal(workerStarts, 0, "WASM workers must wait for service-worker control on first load");
serviceWorker.controller = {};
serviceWorker.dispatchEvent(new Event("controllerchange"));
assert.equal(await firstConversion, "converted");
assert.equal(workerStarts, 1);

console.log("Verified versioned WASM cache upgrades and offline reuse.");
