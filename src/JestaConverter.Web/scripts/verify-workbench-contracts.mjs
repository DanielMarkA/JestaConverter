import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { unzipSync } from "../wwwroot/js/vendor/fflate.mjs";
import {
    DOCUMENT_COMPATIBLE_TARGETS, DOCUMENT_SOURCE_FORMATS, DOCUMENT_TARGET_FORMATS, MAX_DOC_INPUT_BYTES
} from "../wwwroot/js/document-core.mjs";
import { SPREADSHEET_FORMATS, MAX_INPUT_BYTES as spreadsheetLimit } from "../wwwroot/js/spreadsheet-core.mjs";
import { AUDIO_TARGET_FORMATS, VIDEO_TARGET_FORMATS, MEDIA_SOURCE_FORMATS, MAX_MEDIA_INPUT_BYTES } from "../wwwroot/js/media-core.mjs";
import zipBuilder from "../wwwroot/js/zip-builder.js";
import "../wwwroot/js/wasm-bundles.js";

const root = realpathSync(fileURLToPath(new URL("../wwwroot/", import.meta.url)));
const text = (path) => readFileSync(join(root, path), "utf8");
let lastConversion;
class RecordingWorker {
    constructor(url) {
        this.url = url;
        this.listeners = {};
    }
    addEventListener(type, listener) {
        this.listeners[type] = listener;
    }
    postMessage(request) {
        lastConversion = { url: this.url, request };
        this.listeners.message({ data: { id: request.id, ok: true, result: { bytes: request.bytes } } });
    }
    terminate() {}
}

const browser = createContext({ Blob, setTimeout, clearTimeout, Worker: RecordingWorker, addEventListener() {} });
runInContext("window = globalThis", browser);
for (const path of [
    "js/browser-contracts.js", "js/capabilities.js", "converter/converter-worker-channel.js", "converter/converter-engine.js"
]) {
    runInContext(text(path), browser, { filename: path });
}
const { jestaCapabilities: caps, JestaConverterEngine: engine } = browser;

const savedPreferences = new Map([["jc-workbench-defaults", '{"defaultQuality":35,"stripMetadata":true}']]);
browser.localStorage = {
    getItem: (key) => savedPreferences.get(key),
    setItem: (key, value) => savedPreferences.set(key, value)
};
const createQueue = runInContext(
    text("converter/converter-queue.js").replace("export function", "function") + "\ncreateConverterQueue",
    browser
);
const imageQueue = createQueue(() => {}, () => {});
assert.equal(imageQueue.state.utilities.quality, 35);
assert.equal(imageQueue.state.utilities.stripMetadata, true);
Object.assign(imageQueue.state.utilities, { quality: 24, stripMetadata: false, resizeEnabled: true });
assert.equal(imageQueue.saveImageDefaults(), true);
assert.deepEqual(JSON.parse(savedPreferences.get("jc-workbench-defaults")), {
    defaultQuality: 24,
    stripMetadata: false
});
imageQueue.state.utilities.quality = 90;
imageQueue.resetUtilitiesForCurrentQueue();
assert.equal(imageQueue.state.utilities.quality, 24);
assert.equal(imageQueue.state.utilities.resizeEnabled, false);
assert.equal(imageQueue.hasCustomUtilities(), false);
browser.localStorage.setItem = () => { throw new Error("Storage unavailable"); };
assert.equal(imageQueue.saveImageDefaults(), false);

// Read the worker's actual image target registry without initializing the WASM runtime.
const imageWorker = text("js/converter.worker.js")
    .replace(/^import\s+[\s\S]*?;\r?\n/gm, "")
    .replace("await import(MAGICK_LOADER_URL)", "magickExports");
const imageFormats = runInContext(imageWorker + "\nTARGET_FORMAT_MAP", createContext({
    jestaBrowserContracts: browser.jestaBrowserContracts,
    jestaWasmBundles: globalThis.jestaWasmBundles,
    magickExports: { MagickFormat: new Proxy({}, { get: (_, key) => key }) },
    self: { addEventListener() {} }
}));

const routes = {
    image: { worker: "/js/converter.worker.js", sources: imageFormats, targets: imageFormats, limit: caps.LIMITS.maxFileSizeBytes },
    spreadsheet: { worker: "/js/spreadsheet.worker.js", sources: SPREADSHEET_FORMATS, targets: SPREADSHEET_FORMATS, limit: spreadsheetLimit },
    document: { worker: "/js/document.worker.js", sources: DOCUMENT_SOURCE_FORMATS, targets: DOCUMENT_TARGET_FORMATS, limit: MAX_DOC_INPUT_BYTES },
    audio: { worker: "/js/media.worker.js", sources: MEDIA_SOURCE_FORMATS, targets: AUDIO_TARGET_FORMATS, limit: MAX_MEDIA_INPUT_BYTES },
    video: { worker: "/js/media.worker.js", sources: MEDIA_SOURCE_FORMATS, targets: VIDEO_TARGET_FORMATS, limit: MAX_MEDIA_INPUT_BYTES }
};

let pairCount = 0;
for (const category of caps.getCategories()) {
    const route = routes[category.id];
    assert.ok(route, `No engine for ${category.id}`);
    assert.equal(category.maxFileSizeBytes, route.limit, `${category.id} input limit drift`);
    const pairs = caps.getPairsForCategory(category.id);
    const advertised = Object.entries(category.compatibleTargets).flatMap(([source, targets]) =>
        targets.map((target) => `${source}:${target}`));
    assert.deepEqual(Array.from(pairs, ({ source, target }) => `${source.id}:${target.id}`).sort(), advertised.sort());
    assert.equal(new Set(advertised).size, advertised.length, `Duplicate ${category.id} pair`);

    for (const { source, target } of pairs) {
        const label = `${category.id}: ${source.id} → ${target.id}`;
        assert.notEqual(source.id, target.id, label);
        assert.ok(Object.hasOwn(route.sources, source.id), `${label}: unsupported source`);
        assert.ok(Object.hasOwn(route.targets, target.id), `${label}: unsupported target`);
        assert.equal(target.mimeType, route.targets[target.id].mimeType, `${label}: MIME type drift`);
        assert.equal(target.extension, route.targets[target.id].extension, `${label}: extension drift`);
        if (category.id === "video") assert.equal(route.sources[source.id].kind, "video", label);
        if (category.id === "document") assert.ok(DOCUMENT_COMPATIBLE_TARGETS[source.id].includes(target.id), label);

        const pdfImageExport = category.id === "document" && source.id === "pdf";
        assert.equal(engine.usesPdfRenderer(category.id, source.id, target.id), pdfImageExport, `${label}: PDF renderer routing`);
        if (!pdfImageExport) {
            const name = `source${source.extension}`;
            await engine.convert({ name, file: new Blob(["fixture"]) }, target, undefined, null, category.id);
            assert.equal(lastConversion.url, route.worker, `${label}: worker routing`);
            assert.equal(lastConversion.request.targetFormatId, target.id, label);
            if (category.id === "audio" || category.id === "video") {
                assert.equal(lastConversion.request.mediaMode, category.id, label);
            }
        }
        pairCount++;
    }
}

let deadline;
browser.Worker = class extends RecordingWorker { postMessage() {} };
browser.setTimeout = (callback, delay) => {
    deadline = delay;
    return setTimeout(callback, 0);
};
for (const [category, seconds] of [["image", 60], ["audio", 180], ["video", 300]]) {
    engine.terminate(category);
    const target = caps.getCategory(category).targetFormats[0];
    await assert.rejects(
        engine.convert({ name: "test", file: new Blob(["fixture"]) }, target, undefined, null, category),
        { code: "Timeout", userMessage: `Conversion timed out after ${seconds} seconds.` }
    );
    assert.equal(deadline, seconds * 1000);
}

const sw = createContext({
    self: { addEventListener() {} },
    importScripts: (path) => runInContext(text(path.slice(1)), sw, { filename: path })
});
runInContext(text("sw.js"), sw, { filename: "sw.js" });
const precache = new Set(runInContext("PRECACHE_URLS", sw));
function assertLocalAsset(url) {
    assert.match(url, /^\/(?!\/)[^?#]*$/);
    const target = resolve(root, "." + url);
    const asset = statSync(target).isDirectory() ? join(target, "index.html") : target;
    const fromRoot = relative(root, realpathSync(asset));
    assert.ok(fromRoot && !isAbsolute(fromRoot) && fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`), url);
    assert.ok(statSync(asset).isFile(), url);
}
for (const url of precache) assertLocalAsset(url);
for (const { version, loader, binary } of Object.values(runInContext("ENGINE_ASSETS", sw))) {
    assertLocalAsset(loader);
    assertLocalAsset(binary);
    assert.ok(precache.has(loader), `${loader} must be precached`);
    assert.ok(!precache.has(binary), `${binary} must remain on demand`);
    const digest = createHash("sha256");
    for (const url of [loader, binary]) {
        digest.update(createHash("sha256").update(readFileSync(join(root, url.slice(1)))).digest());
    }
    assert.equal(version, digest.digest("hex").slice(0, 24), `${loader} and ${binary} have a stale bundle version`);
    assert.equal(loader.split("/")[3], version, `${loader} has a stale bundle version`);
    assert.equal(binary.split("/")[3], version, `${binary} has a stale bundle version`);
}
for (const page of ["index.html", "converter/index.html", "history/index.html"]) {
    for (const [, script] of text(page).matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
        assert.ok(precache.has(script), `${page} loads ${script}, missing from precache`);
    }
}
const moduleQueue = ["/converter/converter.js"];
const visitedModules = new Set();
while (moduleQueue.length > 0) {
    const modUrl = moduleQueue.shift();
    if (visitedModules.has(modUrl)) continue;
    visitedModules.add(modUrl);
    assert.ok(precache.has(modUrl), `ES module ${modUrl} is missing from precache`);
    const modSource = text(modUrl.slice(1));
    for (const [, spec] of modSource.matchAll(/import\s+[\s\S]*?\s+from\s+"(\.[^"]+)"/g)) {
        const resolved = new URL(spec, `https://local.test${modUrl}`).pathname;
        assertLocalAsset(resolved);
        moduleQueue.push(resolved);
    }
}

let blobReads = 0;
let activeReads = 0;
class TrackedBlob extends Blob {
    async arrayBuffer() {
        assert.equal(activeReads++, 0, "ZIP should read one Blob at a time");
        blobReads++;
        try {
            return await super.arrayBuffer();
        } finally {
            activeReads--;
        }
    }
}
const outputs = [
    { name: "../Report.png", blob: new TrackedBlob(["first"]) },
    { name: "report.PNG", blob: new TrackedBlob(["second"]) },
    { name: "Report (2).png", blob: new TrackedBlob(["third"]) }
];
const overBudget = await zipBuilder.packageOutputs(outputs, 100);
assert.equal(overBudget.blob, null);
assert.match(overBudget.notice, /too large.*download files individually/i);
assert.equal(blobReads, 0, "ZIP must reject over-budget output before reading files");
const packed = await zipBuilder.packageOutputs(outputs);
assert.equal(packed.notice, null);
assert.equal(blobReads, outputs.length);
const files = unzipSync(new Uint8Array(await packed.blob.arrayBuffer()));
assert.deepEqual(Object.keys(files), ["Report.png", "report (2).PNG", "Report (2) (2).png"]);
assert.deepEqual(Object.values(files).map((bytes) => new TextDecoder().decode(bytes)), ["first", "second", "third"]);
await assert.rejects(zipBuilder.createZipBlob(outputs, packed.blob.size - 1), { code: "ZipTooLarge" });
assert.equal((await zipBuilder.createZipBlob(outputs, packed.blob.size)).size, packed.blob.size);
const badFile = new Blob(["unreadable"]);
badFile.arrayBuffer = async () => { throw new Error("Blob read failed"); };
const readFailure = await zipBuilder.packageOutputs([{ name: "failed.png", blob: badFile }]);
assert.equal(readFailure.blob, null);
assert.match(readFailure.notice, /could not be created.*download files individually/i);
const cancellation = new AbortController();
cancellation.abort();
await assert.rejects(zipBuilder.packageOutputs(outputs, undefined, cancellation.signal), { name: "AbortError" });

console.log(`Verified ${pairCount} advertised pairs, ${precache.size} precached URLs, on-demand WASM, and ZIP budgets, fallback, and filename deduplication.`);
