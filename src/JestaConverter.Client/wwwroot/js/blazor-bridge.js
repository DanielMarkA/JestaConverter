const THEME_KEY = "jc-theme";
const WORKBENCH_DEFAULTS_KEY = "jc-workbench-defaults";
const APP_SETTINGS_KEY = "jc-app-settings";

const stagedFiles = new Map();
const outputBlobs = new Map();
const activeOperations = new Map();
const dropZones = new Map();

function createHandleId(prefix) {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return `${prefix}-${crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function ok(data) {
    return { ok: true, data: data ?? null, error: null };
}

function fail(err, fallbackCode = "UnexpectedError", fallbackMessage = "An unexpected browser error occurred.", fallbackHint = null) {
    if (err && err.name === "AbortError") {
        return {
            ok: false,
            data: null,
            error: {
                code: "Cancelled",
                message: "Operation cancelled.",
                hint: null,
                isCancelled: true
            }
        };
    }

    return {
        ok: false,
        data: null,
        error: {
            code: (err && err.code) || fallbackCode,
            message: (err && (err.userMessage || err.message)) || fallbackMessage,
            hint: (err && err.userHint) || fallbackHint,
            isCancelled: false
        }
    };
}

function createOperationSignal(operationId) {
    if (!operationId || typeof AbortController !== "function") {
        return { signal: undefined, cleanup: () => {} };
    }
    const controller = new AbortController();
    activeOperations.set(operationId, controller);
    return {
        signal: controller.signal,
        cleanup: () => {
            activeOperations.delete(operationId);
        }
    };
}

function getStagedMetadata(entry) {
    return {
        handleId: entry.handleId,
        name: entry.name,
        sizeBytes: entry.sizeBytes,
        mimeType: entry.mimeType,
        lastModifiedMs: entry.lastModifiedMs
    };
}

function stageFileInternal(file) {
    const handleId = createHandleId("staged");
    const entry = {
        handleId,
        file,
        name: file.name || "file",
        sizeBytes: typeof file.size === "number" ? file.size : 0,
        mimeType: file.type || "",
        lastModifiedMs: typeof file.lastModified === "number" ? file.lastModified : 0,
        previewUrl: null
    };
    stagedFiles.set(handleId, entry);
    return getStagedMetadata(entry);
}

function storeOutputBlob(blob, fileName, mimeType) {
    const outputId = createHandleId("out");
    const entry = {
        outputId,
        blob,
        fileName,
        mimeType: mimeType || blob.type || "application/octet-stream",
        sizeBytes: blob.size,
        previewUrl: null
    };
    outputBlobs.set(outputId, entry);
    return entry;
}

function revokeEntryPreviewUrl(entry) {
    if (entry && entry.previewUrl) {
        try {
            URL.revokeObjectURL(entry.previewUrl);
        } catch {
            // Ignore revocation failures on already-released URLs.
        }
        entry.previewUrl = null;
    }
}

function buildOutputFileName(originalName, targetFormat, suffixOpts) {
    const safeName = originalName || "converted";
    const dotIndex = safeName.lastIndexOf(".");
    const baseName = dotIndex > 0 ? safeName.slice(0, dotIndex) : safeName;
    let suffix = "";
    if (suffixOpts && suffixOpts.sameFormat) {
        if (suffixOpts.resized && suffixOpts.width && suffixOpts.height) {
            suffix = `-${suffixOpts.width}x${suffixOpts.height}`;
        } else {
            suffix = "-optimized";
        }
    }
    const ext = (targetFormat && targetFormat.extension) || "";
    return `${baseName}${suffix}${ext}`;
}

function triggerBrowserDownload(blob, fileName, existingUrl = null) {
    const url = existingUrl || URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName || "download";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (!existingUrl) {
        setTimeout(() => {
            try {
                URL.revokeObjectURL(url);
            } catch {
                // Ignore cleanup failure.
            }
        }, 1000);
    }
}

function normalizeThemePreference(value) {
    if (value === "dark" || value === "light" || value === "system") {
        return value;
    }
    return "system";
}

function readStoredJson(key) {
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function writeStoredJson(key, value) {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota or private browsing errors.
    }
}

export function getCapabilitiesSnapshot() {
    const caps = globalThis.jestaCapabilities;
    const contracts = globalThis.jestaBrowserContracts;
    if (!caps || !contracts || !contracts.limits) {
        return fail(null, "EngineInitFailed", "Browser conversion capabilities are not loaded.", "Reload the page and try again.");
    }

    const categories = caps.getCategories().map((c) => ({
        id: c.id,
        name: c.name,
        title: c.title,
        tagline: c.tagline,
        engine: c.engine,
        sourceLabel: c.sourceLabel,
        singular: c.singular,
        plural: c.plural,
        maxFileSizeBytes: c.maxFileSizeBytes,
        maxFileSizeLabel: c.maxFileSizeLabel,
        accept: c.accept,
        sourceFormats: c.sourceFormats,
        targetFormats: c.targetFormats,
        compatibleTargets: c.compatibleTargets,
        utilities: c.utilities
    }));

    return ok({
        limits: { ...contracts.limits },
        summary: caps.getSummary(),
        categories
    });
}

export function stageFilesFromInput(inputElement) {
    try {
        if (!inputElement || !inputElement.files) {
            return ok([]);
        }
        const files = Array.from(inputElement.files);
        const staged = files.map(stageFileInternal);
        inputElement.value = "";
        return ok(staged);
    } catch (err) {
        return fail(err, "InvalidInput", "Could not stage the selected files.");
    }
}

export function stageBytes(bytes, fileName, mimeType) {
    try {
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
        const file = new File([u8], fileName || "file", {
            type: mimeType || "application/octet-stream",
            lastModified: Date.now()
        });
        return ok(stageFileInternal(file));
    } catch (err) {
        return fail(err, "InvalidInput", "Could not stage file bytes.");
    }
}

export function registerDropZone(element, dotNetRef, onDropMethodName, onDragStateMethodName) {
    if (!element || !dotNetRef) {
        return null;
    }

    const dropZoneId = createHandleId("dz");
    let dragDepth = 0;

    const setDragging = (isDragging) => {
        if (onDragStateMethodName) {
            dotNetRef.invokeMethodAsync(onDragStateMethodName, isDragging).catch(() => {});
        }
    };

    const onDragEnter = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth++;
        if (dragDepth === 1) {
            setDragging(true);
        }
    };

    const onDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = "copy";
        }
    };

    const onDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
            setDragging(false);
        }
    };

    const onDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth = 0;
        setDragging(false);
        const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
        if (files.length > 0 && onDropMethodName) {
            const staged = files.map(stageFileInternal);
            dotNetRef.invokeMethodAsync(onDropMethodName, staged).catch(() => {});
        }
    };

    element.addEventListener("dragenter", onDragEnter);
    element.addEventListener("dragover", onDragOver);
    element.addEventListener("dragleave", onDragLeave);
    element.addEventListener("drop", onDrop);

    dropZones.set(dropZoneId, {
        cleanup: () => {
            element.removeEventListener("dragenter", onDragEnter);
            element.removeEventListener("dragover", onDragOver);
            element.removeEventListener("dragleave", onDragLeave);
            element.removeEventListener("drop", onDrop);
        }
    });

    return dropZoneId;
}

export function unregisterDropZone(dropZoneId) {
    const entry = dropZones.get(dropZoneId);
    if (entry) {
        entry.cleanup();
        dropZones.delete(dropZoneId);
    }
}

export function cancelOperation(operationId) {
    const controller = activeOperations.get(operationId);
    if (controller) {
        controller.abort();
        activeOperations.delete(operationId);
        return true;
    }
    return false;
}

export async function inspectFile(handleId, category, options, operationId) {
    const staged = stagedFiles.get(handleId);
    if (!staged) {
        return fail(null, "InvalidInput", "The staged file is no longer available.", "Re-select the file and try again.");
    }

    const engine = globalThis.JestaConverterEngine;
    if (!engine || typeof engine.inspect !== "function") {
        return fail(null, "EngineInitFailed", "Local conversion engine is unavailable.", "Reload the page and try again.");
    }

    const op = createOperationSignal(operationId);
    try {
        const res = await engine.inspect(staged.file, op.signal, category, options || null);
        return ok({
            formatId: res?.formatId ?? null,
            displayName: res?.displayName ?? null,
            width: res?.width ?? null,
            height: res?.height ?? null,
            rowCount: res?.rowCount ?? null,
            columnCount: res?.columnCount ?? null,
            sheets: res?.sheets ?? null,
            activeSheet: res?.activeSheet ?? null,
            previewRows: res?.previewRows ?? null,
            pageCount: res?.pageCount ?? null,
            wordCount: res?.wordCount ?? null,
            previewText: res?.previewText ?? null
        });
    } catch (err) {
        return fail(err, "InvalidInput", "The file could not be inspected.", "Verify the file is valid and not corrupted.");
    } finally {
        op.cleanup();
    }
}

export async function convertFile(handleId, category, sourceFormatId, targetFormat, options, sourceWidth, sourceHeight, operationId) {
    const staged = stagedFiles.get(handleId);
    if (!staged) {
        return fail(null, "InvalidInput", "The staged file is no longer available.", "Re-select the file and try again.");
    }

    const engine = globalThis.JestaConverterEngine;
    if (!engine || typeof engine.convert !== "function") {
        return fail(null, "EngineInitFailed", "Local conversion engine is unavailable.", "Reload the page and try again.");
    }

    const op = createOperationSignal(operationId);
    const startedAt = performance.now();

    try {
        let result;
        if (typeof engine.usesPdfRenderer === "function" && engine.usesPdfRenderer(category, sourceFormatId, targetFormat?.id)) {
            const pdfRes = await engine.renderPdfToImages(staged.file, targetFormat, options || {}, op.signal);
            if (!pdfRes || !pdfRes.pages || pdfRes.pages.length === 0) {
                return fail(null, "ConversionFailed", "PDF rendering produced no pages.");
            }
            if (pdfRes.pages.length === 1) {
                const p0 = pdfRes.pages[0];
                result = {
                    blob: p0.blob,
                    fileName: p0.fileName,
                    width: p0.width,
                    height: p0.height,
                    pageCount: 1,
                    durationMs: pdfRes.durationMs
                };
            } else {
                const zipEntries = pdfRes.pages.map((pg) => ({ name: pg.fileName, blob: pg.blob }));
                const baseDoc = (staged.name || "document").replace(/\.[^.]+$/, "");
                const pack = await globalThis.JestaZipBuilder.packageOutputs(zipEntries, undefined, op.signal);
                if (pack.blob) {
                    result = {
                        blob: pack.blob,
                        fileName: `${baseDoc}-${pdfRes.pages.length}-pages.zip`,
                        pageCount: pdfRes.pages.length,
                        durationMs: pdfRes.durationMs
                    };
                } else {
                    const p0 = pdfRes.pages[0];
                    result = {
                        blob: p0.blob,
                        fileName: p0.fileName,
                        width: p0.width,
                        height: p0.height,
                        pageCount: pdfRes.pages.length,
                        durationMs: pdfRes.durationMs,
                        extraPages: pdfRes.pages.slice(1),
                        packagingNotice: pack.notice
                    };
                }
            }
        } else {
            result = await engine.convert(
                { file: staged.file, name: staged.name },
                targetFormat,
                op.signal,
                options || null,
                category
            );
        }

        if (!result || !result.blob) {
            return fail(null, "EmptyOutput", "Conversion produced an empty output.");
        }

        const outWidth = typeof result.width === "number" ? result.width : sourceWidth ?? null;
        const outHeight = typeof result.height === "number" ? result.height : sourceHeight ?? null;
        const isSameFmt = sourceFormatId === targetFormat?.id;
        const resized = Boolean(
            outWidth &&
            sourceWidth &&
            (outWidth !== sourceWidth || outHeight !== sourceHeight)
        );
        const outputFileName = (category === "document" && result.fileName)
            ? result.fileName
            : buildOutputFileName(staged.name, targetFormat, {
                sameFormat: isSameFmt,
                resized,
                width: outWidth,
                height: outHeight
            });

        const stored = storeOutputBlob(result.blob, outputFileName, result.blob.type || targetFormat?.mimeType);
        const extraOutputs = [];
        if (Array.isArray(result.extraPages)) {
            for (const page of result.extraPages) {
                const storedPage = storeOutputBlob(page.blob, page.fileName, page.blob.type || targetFormat?.mimeType);
                extraOutputs.push({
                    outputId: storedPage.outputId,
                    fileName: storedPage.fileName,
                    mimeType: storedPage.mimeType,
                    sizeBytes: storedPage.sizeBytes,
                    width: page.width ?? null,
                    height: page.height ?? null,
                    pageNumber: page.pageNumber ?? null
                });
            }
        }

        return ok({
            outputId: stored.outputId,
            fileName: stored.fileName,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes,
            durationMs: typeof result.durationMs === "number" ? result.durationMs : Math.max(1, Math.round(performance.now() - startedAt)),
            width: outWidth,
            height: outHeight,
            rowCount: result.rowCount ?? null,
            columnCount: result.columnCount ?? null,
            pageCount: result.pageCount ?? null,
            packagingNotice: result.packagingNotice ?? null,
            extraOutputs
        });
    } catch (err) {
        return fail(err, "ConversionFailed", "The file could not be converted.", "Your original file was not modified. Retry or pick another target format.");
    } finally {
        op.cleanup();
    }
}

export async function imagesToPdf(handleIds, options, operationId) {
    if (!Array.isArray(handleIds) || handleIds.length === 0) {
        return fail(null, "EmptyFile", "No images were selected to combine into a PDF.");
    }

    const items = [];
    for (const id of handleIds) {
        const entry = stagedFiles.get(id);
        if (!entry) {
            return fail(null, "InvalidInput", "One or more staged images are no longer available.", "Re-select the files and try again.");
        }
        items.push({ file: entry.file, name: entry.name });
    }

    const engine = globalThis.JestaConverterEngine;
    if (!engine || typeof engine.imagesToPdf !== "function") {
        return fail(null, "EngineInitFailed", "Local document engine is unavailable.", "Reload the page and try again.");
    }

    const op = createOperationSignal(operationId);
    const startedAt = performance.now();
    try {
        const result = await engine.imagesToPdf(items, options || {}, op.signal);
        if (!result || !result.blob) {
            return fail(null, "EmptyOutput", "PDF creation produced an empty output.");
        }
        const fileName = `jestaconverter-${items.length}-pages.pdf`;
        const stored = storeOutputBlob(result.blob, fileName, "application/pdf");
        return ok({
            outputId: stored.outputId,
            fileName: stored.fileName,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes,
            durationMs: typeof result.durationMs === "number" ? result.durationMs : Math.max(1, Math.round(performance.now() - startedAt)),
            width: null,
            height: null,
            rowCount: null,
            columnCount: null,
            pageCount: result.pageCount ?? items.length,
            packagingNotice: null,
            extraOutputs: []
        });
    } catch (err) {
        return fail(err, "ConversionFailed", "Could not combine images into PDF.", "Verify all staged files are valid PNG or JPEG images.");
    } finally {
        op.cleanup();
    }
}

export function getEngineStatus(category) {
    const engine = globalThis.JestaConverterEngine;
    if (!engine || typeof engine.getStatus !== "function") {
        return "idle";
    }
    return engine.getStatus(category) || "idle";
}

export function terminateEngine(category) {
    const engine = globalThis.JestaConverterEngine;
    if (engine && typeof engine.terminate === "function") {
        engine.terminate(category || undefined);
    }
}

export function downloadOutput(outputId, fileNameOverride) {
    const entry = outputBlobs.get(outputId);
    if (!entry || !(entry.blob instanceof Blob)) {
        return fail(null, "InvalidInput", "The converted output is no longer available.");
    }
    triggerBrowserDownload(entry.blob, fileNameOverride || entry.fileName, entry.previewUrl);
    return ok(true);
}

export async function packageBatchZip(outputIds, zipFileName, triggerDownloadFlag, operationId) {
    if (!Array.isArray(outputIds) || outputIds.length === 0) {
        return fail(null, "EmptyFile", "No converted outputs are available to package.");
    }

    const builder = globalThis.JestaZipBuilder;
    if (!builder || typeof builder.packageOutputs !== "function") {
        return fail(null, "EngineInitFailed", "ZIP packager is unavailable.", "Download files individually.");
    }

    const entries = [];
    for (const id of outputIds) {
        const entry = outputBlobs.get(id);
        if (entry && entry.blob instanceof Blob) {
            entries.push({ name: entry.fileName, blob: entry.blob });
        }
    }

    if (entries.length === 0) {
        return fail(null, "InvalidInput", "Converted outputs are no longer available in memory.");
    }

    const op = createOperationSignal(operationId);
    try {
        const pack = await builder.packageOutputs(entries, undefined, op.signal);
        if (!pack.blob) {
            return ok({
                outputId: null,
                fileName: null,
                sizeBytes: null,
                notice: pack.notice
            });
        }

        const safeName = zipFileName || `jestaconverter-${entries.length}-files.zip`;
        const stored = storeOutputBlob(pack.blob, safeName, "application/zip");
        if (triggerDownloadFlag) {
            triggerBrowserDownload(stored.blob, stored.fileName, stored.previewUrl);
        }
        return ok({
            outputId: stored.outputId,
            fileName: stored.fileName,
            sizeBytes: stored.sizeBytes,
            notice: null
        });
    } catch (err) {
        return fail(err, "ConversionFailed", "The ZIP could not be created.", "Download files individually from the queue.");
    } finally {
        op.cleanup();
    }
}

export function getPreviewUrl(handleOrOutputId) {
    const entry = stagedFiles.get(handleOrOutputId) || outputBlobs.get(handleOrOutputId);
    if (!entry) {
        return null;
    }
    if (!entry.previewUrl) {
        const source = entry.file || entry.blob;
        if (!source) {
            return null;
        }
        entry.previewUrl = URL.createObjectURL(source);
    }
    return entry.previewUrl;
}

export function revokePreviewUrl(handleOrOutputId) {
    revokeEntryPreviewUrl(stagedFiles.get(handleOrOutputId));
    revokeEntryPreviewUrl(outputBlobs.get(handleOrOutputId));
}

export function releaseStagedFile(handleId) {
    const entry = stagedFiles.get(handleId);
    if (entry) {
        revokeEntryPreviewUrl(entry);
        stagedFiles.delete(handleId);
    }
}

export function releaseOutput(outputId) {
    const entry = outputBlobs.get(outputId);
    if (entry) {
        revokeEntryPreviewUrl(entry);
        outputBlobs.delete(outputId);
    }
}

export function releaseAll() {
    for (const controller of activeOperations.values()) {
        try {
            controller.abort();
        } catch {
            // Ignore abort errors.
        }
    }
    activeOperations.clear();

    for (const entry of stagedFiles.values()) {
        revokeEntryPreviewUrl(entry);
    }
    stagedFiles.clear();

    for (const entry of outputBlobs.values()) {
        revokeEntryPreviewUrl(entry);
    }
    outputBlobs.clear();
}

export async function listHistory() {
    const history = globalThis.JestaLocalHistory;
    if (!history) {
        return fail(null, "StorageUnavailable", "Local history store is unavailable.");
    }
    try {
        const entries = await history.list();
        return ok(entries);
    } catch (err) {
        return fail(err, "StorageUnavailable", "Could not load conversion history.");
    }
}

export async function getHistoryEntry(entryId) {
    const history = globalThis.JestaLocalHistory;
    if (!history) {
        return fail(null, "StorageUnavailable", "Local history store is unavailable.");
    }
    try {
        const entry = await history.getEntry(entryId);
        return ok(entry);
    } catch (err) {
        return fail(err, "StorageUnavailable", "Could not read history entry.");
    }
}

export async function saveHistoryEntry(input) {
    const history = globalThis.JestaLocalHistory;
    if (!history) {
        return fail(null, "StorageUnavailable", "Local history store is unavailable.");
    }
    try {
        const outputEntry = input && input.outputId ? outputBlobs.get(input.outputId) : null;
        const payload = {
            ...input,
            outputBlob: outputEntry && outputEntry.blob instanceof Blob ? outputEntry.blob : null
        };
        const saved = await history.add(payload);
        return ok(saved?.entry ?? null);
    } catch (err) {
        return fail(err, "StorageUnavailable", "Could not save conversion to local history.");
    }
}

export async function deleteHistoryEntry(entryId) {
    const history = globalThis.JestaLocalHistory;
    if (!history) {
        return fail(null, "StorageUnavailable", "Local history store is unavailable.");
    }
    try {
        const count = await history.remove(entryId);
        return ok(typeof count === "number" ? count : 0);
    } catch (err) {
        return fail(err, "StorageUnavailable", "Could not remove history entry.");
    }
}

export async function clearHistory() {
    const history = globalThis.JestaLocalHistory;
    if (!history) {
        return fail(null, "StorageUnavailable", "Local history store is unavailable.");
    }
    try {
        await history.clear();
        return ok(true);
    } catch (err) {
        return fail(err, "StorageUnavailable", "Could not clear local history.");
    }
}

export async function downloadHistoryEntry(entryId) {
    const history = globalThis.JestaLocalHistory;
    if (!history) {
        return fail(null, "StorageUnavailable", "Local history store is unavailable.");
    }
    try {
        const downloaded = await history.triggerDownload(entryId);
        return ok(Boolean(downloaded));
    } catch (err) {
        return fail(err, "StorageUnavailable", "Could not download the saved output.");
    }
}

export async function getStorageStats() {
    const history = globalThis.JestaLocalHistory;
    if (!history) {
        return fail(null, "StorageUnavailable", "Local history store is unavailable.");
    }
    try {
        const entries = await history.list();
        let downloadableCount = 0;
        let totalOutputBytes = 0;
        for (const entry of entries) {
            if (entry.hasOutputBlob) {
                downloadableCount++;
                if (typeof entry.outputSizeBytes === "number" && Number.isFinite(entry.outputSizeBytes)) {
                    totalOutputBytes += entry.outputSizeBytes;
                }
            }
        }

        let browserUsageBytes = null;
        let browserQuotaBytes = null;
        if (typeof navigator !== "undefined" && navigator.storage && typeof navigator.storage.estimate === "function") {
            try {
                const estimate = await navigator.storage.estimate();
                if (typeof estimate?.usage === "number") {
                    browserUsageBytes = estimate.usage;
                }
                if (typeof estimate?.quota === "number") {
                    browserQuotaBytes = estimate.quota;
                }
            } catch {
                // Storage estimate is optional.
            }
        }

        return ok({
            entryCount: entries.length,
            maxEntries: history.MAX_ENTRIES || 100,
            downloadableCount,
            totalOutputBytes,
            browserUsageBytes,
            browserQuotaBytes
        });
    } catch (err) {
        return fail(err, "StorageUnavailable", "Could not inspect browser storage usage.");
    }
}

export function getAppSettings() {
    let rawTheme = "system";
    try {
        rawTheme = normalizeThemePreference(window.localStorage.getItem(THEME_KEY));
    } catch {
        rawTheme = "system";
    }

    const resolvedTheme = globalThis.jestaTheme && typeof globalThis.jestaTheme.get === "function"
        ? globalThis.jestaTheme.get()
        : (rawTheme === "dark" ? "dark" : "light");

    const storedSettings = readStoredJson(APP_SETTINGS_KEY) || {};
    const legacyDefaults = readStoredJson(WORKBENCH_DEFAULTS_KEY) || {};

    const rawQuality = Number.isFinite(Number(storedSettings.defaultQuality))
        ? Number(storedSettings.defaultQuality)
        : Number(legacyDefaults.defaultQuality);
    const defaultQuality = Number.isFinite(rawQuality) ? Math.min(100, Math.max(10, Math.round(rawQuality))) : 85;

    const stripMetadataByDefault = typeof storedSettings.stripMetadataByDefault === "boolean"
        ? storedSettings.stripMetadataByDefault
        : Boolean(legacyDefaults.stripMetadata);

    const autoSaveHistory = typeof storedSettings.autoSaveHistory === "boolean"
        ? storedSettings.autoSaveHistory
        : true;

    const defaultDocumentPageSize = storedSettings.defaultDocumentPageSize === "letter" ? "letter" : "a4";
    const rawScale = Number(storedSettings.defaultPdfScale);
    const defaultPdfScale = Number.isFinite(rawScale) ? Math.min(3, Math.max(1, Math.round(rawScale))) : 2;
    const firstRowHeadersByDefault = typeof storedSettings.firstRowHeadersByDefault === "boolean"
        ? storedSettings.firstRowHeadersByDefault
        : true;
    const prettyJsonByDefault = typeof storedSettings.prettyJsonByDefault === "boolean"
        ? storedSettings.prettyJsonByDefault
        : true;

    return {
        theme: rawTheme,
        resolvedTheme,
        defaultQuality,
        stripMetadataByDefault,
        autoSaveHistory,
        defaultDocumentPageSize,
        defaultPdfScale,
        firstRowHeadersByDefault,
        prettyJsonByDefault
    };
}

export function setThemePreference(preference) {
    const normalized = normalizeThemePreference(preference);
    if (globalThis.jestaTheme && typeof globalThis.jestaTheme.set === "function") {
        globalThis.jestaTheme.set(normalized);
    }
    return getAppSettings();
}

export function saveAppSettings(settings) {
    const next = settings || {};
    const theme = normalizeThemePreference(next.theme);
    if (globalThis.jestaTheme && typeof globalThis.jestaTheme.set === "function") {
        globalThis.jestaTheme.set(theme);
    }

    const defaultQuality = Number.isFinite(Number(next.defaultQuality))
        ? Math.min(100, Math.max(10, Math.round(Number(next.defaultQuality))))
        : 85;
    const stripMetadataByDefault = Boolean(next.stripMetadataByDefault);
    const autoSaveHistory = next.autoSaveHistory !== false;
    const defaultDocumentPageSize = next.defaultDocumentPageSize === "letter" ? "letter" : "a4";
    const defaultPdfScale = Number.isFinite(Number(next.defaultPdfScale))
        ? Math.min(3, Math.max(1, Math.round(Number(next.defaultPdfScale))))
        : 2;
    const firstRowHeadersByDefault = next.firstRowHeadersByDefault !== false;
    const prettyJsonByDefault = next.prettyJsonByDefault !== false;

    writeStoredJson(APP_SETTINGS_KEY, {
        defaultQuality,
        stripMetadataByDefault,
        autoSaveHistory,
        defaultDocumentPageSize,
        defaultPdfScale,
        firstRowHeadersByDefault,
        prettyJsonByDefault
    });

    writeStoredJson(WORKBENCH_DEFAULTS_KEY, {
        defaultQuality,
        stripMetadata: stripMetadataByDefault
    });

    return getAppSettings();
}
