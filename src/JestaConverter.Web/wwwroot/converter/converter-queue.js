export function createConverterQueue(render, resetPicker) {
        var caps = window.jestaCapabilities;
        if (!caps || !caps.LIMITS || typeof caps.getCategory !== "function" || typeof caps.getCategories !== "function") {
            throw new Error("JestaConverter: window.jestaCapabilities must be loaded before converter.js.");
        }

        var LIMITS = caps.LIMITS;
        var MAX_FILE_SIZE_LABEL = LIMITS.maxFileSizeLabel;
        var MAX_IMAGE_DIMENSION = LIMITS.maxImageDimension;
        var MAX_IMAGE_PIXELS = LIMITS.maxImagePixels;
        var MAX_BATCH_FILES = LIMITS.maxBatchFiles;
        var DEFAULT_QUALITY = LIMITS.defaultQuality;
        var WORKBENCH_DEFAULTS_KEY = "jc-workbench-defaults";

        function readWorkbenchDefaults() {
            try {
                var raw = window.localStorage.getItem(WORKBENCH_DEFAULTS_KEY);
                if (!raw) {
                    return { defaultQuality: DEFAULT_QUALITY, stripMetadata: false };
                }
                var parsed = JSON.parse(raw);
                var q = parseInt(parsed.defaultQuality, 10);
                return {
                    defaultQuality: isFinite(q) ? Math.min(100, Math.max(10, q)) : DEFAULT_QUALITY,
                    stripMetadata: Boolean(parsed.stripMetadata)
                };
            } catch (e) {
                return { defaultQuality: DEFAULT_QUALITY, stripMetadata: false };
            }
        }

        var INITIAL_DEFAULTS = readWorkbenchDefaults();

        function buildExtensionSet(accept) {
            var set = {};
            if (!accept || typeof accept !== "string") {
                return set;
            }
            var parts = accept.split(",");
            for (var i = 0; i < parts.length; i++) {
                var token = parts[i].trim().toLowerCase();
                if (token.charAt(0) === ".") {
                    set[token] = true;
                }
            }
            return set;
        }

        var EXT_SETS_BY_CATEGORY = (function () {
            var map = {};
            var categories = caps.getCategories();
            for (var i = 0; i < categories.length; i++) {
                map[categories[i].id] = buildExtensionSet(categories[i].accept);
            }
            return map;
        })();

        var nextQueueId = 1;

        var state = {
            category: "image", // "image" | "spreadsheet" | "document" | "audio"
            preferredTarget: null,
            retryFileName: null,
            queue: [], // image, spreadsheet, document, or audio items
            compatibleTargets: [],
            selectedTarget: null,
            utilities: {
                quality: INITIAL_DEFAULTS.defaultQuality,
                resizeEnabled: false,
                resizeWidth: "",
                resizeHeight: "",
                lockAspectRatio: true,
                stripMetadata: INITIAL_DEFAULTS.stripMetadata,
                keepSourceFormat: false
            },
            spreadsheetOptions: {
                sheetName: "",
                firstRowHeaders: true,
                prettyJson: true,
                outputSheetName: ""
            },
            documentOptions: {
                pageSize: "a4",
                pdfScale: 2
            },
            audioOptions: {
                bitrateKbps: 192,
                sampleRate: ""
            },
            videoOptions: {
                crf: 24,
                maxHeight: "",
                muteAudio: false,
                gifFps: 12,
                gifWidth: 480
            },
            mediaProgress: null,
            mediaEngineStatus: "idle",
            isValidating: false,
            validatingIndex: 0,
            validatingTotal: 0,
            isConverting: false,
            isPackaging: false,
            convertingIndex: 0,
            convertingTotal: 0,
            convertingFileName: "",
            batchCancelAllRequested: false,
            batchCompletedRun: false,
            batchArtifact: null, // { kind: "zip" | "pdf", blob, url, filename, count }
            engineStatus: "idle",
            errorMessage: null,
            errorHint: null,
            infoNotice: null,
            packagingNotice: null,
            dragDepth: 0,
            pendingCategorySwitch: null,
            pendingClearConfirm: false,
            activeAbortController: null
        };

        function getCategoryConfig() {
            return caps.getCategory(state.category) || caps.getCategory("image");
        }

        function getActiveFormats() {
            return getCategoryConfig().targetFormats;
        }

        function isSpreadsheetCategory() {
            return state.category === "spreadsheet";
        }

        function isDocumentCategory() {
            return state.category === "document";
        }

        function isAudioCategory() {
            return state.category === "audio";
        }

        function isVideoCategory() {
            return state.category === "video";
        }

        function isMediaCategory() {
            return state.category === "audio" || state.category === "video";
        }

        function isAllStagedDocImages() {
            if (!isDocumentCategory() || state.queue.length === 0) {
                return false;
            }
            for (var i = 0; i < state.queue.length; i++) {
                var fmtId = state.queue[i].format && state.queue[i].format.id;
                if (fmtId !== "png" && fmtId !== "jpeg") {
                    return false;
                }
            }
            return true;
        }

        function findFormatById(id, categoryOverride) {
            if (!id) {
                return null;
            }
            var lower = String(id).trim().toLowerCase();
            if (lower === "jpg") {
                lower = "jpeg";
            } else if (lower === "tif") {
                lower = "tiff";
            }
            var category = categoryOverride ? caps.getCategory(categoryOverride) : getCategoryConfig();
            var list = category && category.targetFormats ? category.targetFormats : getActiveFormats();
            for (var i = 0; i < list.length; i++) {
                if (list[i].id === lower) {
                    return list[i];
                }
            }
            return null;
        }

        function findFormatAcrossAllCategories(id) {
            var categories = caps.getCategories();
            for (var i = 0; i < categories.length; i++) {
                var fmt = findFormatById(id, categories[i].id);
                if (fmt) {
                    return { category: categories[i].id, format: fmt };
                }
            }
            return null;
        }

        function findSourceFormatById(categoryId, formatId) {
            if (!formatId) {
                return null;
            }
            var category = caps.getCategory(categoryId);
            var list = category && category.sourceFormats ? category.sourceFormats : [];
            for (var i = 0; i < list.length; i++) {
                if (list[i].id === formatId) {
                    return list[i];
                }
            }
            return null;
        }

        function inferCategoryFromFileName(fileName) {
            if (!fileName || typeof fileName !== "string") {
                return null;
            }
            var dot = fileName.lastIndexOf(".");
            if (dot < 0) {
                return null;
            }
            var ext = fileName.slice(dot).toLowerCase();
            // Respect the user's currently selected workbench when it already accepts this extension
            // (for example, PNG/JPEG scans dropped onto Documents or MP4 dropped onto Audio).
            if (EXT_SETS_BY_CATEGORY[state.category] && EXT_SETS_BY_CATEGORY[state.category][ext]) {
                return state.category;
            }
            if (EXT_SETS_BY_CATEGORY.video && EXT_SETS_BY_CATEGORY.video[ext]) {
                return "video";
            }
            if (EXT_SETS_BY_CATEGORY.audio && EXT_SETS_BY_CATEGORY.audio[ext]) {
                return "audio";
            }
            if (EXT_SETS_BY_CATEGORY.spreadsheet && EXT_SETS_BY_CATEGORY.spreadsheet[ext]) {
                return "spreadsheet";
            }
            if (EXT_SETS_BY_CATEGORY.image && EXT_SETS_BY_CATEGORY.image[ext]) {
                return "image";
            }
            if (EXT_SETS_BY_CATEGORY.document && EXT_SETS_BY_CATEGORY.document[ext]) {
                return "document";
            }
            return null;
        }

        function isBatchMode() {
            return state.queue.length > 1;
        }

        function getSingleItem() {
            return state.queue.length === 1 ? state.queue[0] : null;
        }

        function hasStagedFiles() {
            return state.queue.length > 0;
        }

        function detectFormatFromMagicBytes(bytes) {
            if (!bytes || bytes.length < 4) {
                return null;
            }
            if (bytes.length >= 8 &&
                bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
                bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
                return findFormatById("png");
            }
            if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
                return findFormatById("jpeg");
            }
            if (bytes.length >= 12 &&
                bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
                bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
                return findFormatById("webp");
            }
            if (bytes[0] === 0x42 && bytes[1] === 0x4D) {
                return findFormatById("bmp");
            }
            // GIF: GIF87a or GIF89a
            if (bytes.length >= 6 &&
                bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
                return findFormatById("gif");
            }
            // TIFF: II*\0 or MM\0*
            if (bytes.length >= 4 &&
                ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2A && bytes[3] === 0x00) ||
                 (bytes[0] === 0x4D && bytes[1] === 0x4D && bytes[2] === 0x00 && bytes[3] === 0x2A))) {
                return findFormatById("tiff");
            }
            // AVIF: ISO BMFF ftypavif / ftypavis
            if (bytes.length >= 12 &&
                bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70 &&
                bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && (bytes[11] === 0x66 || bytes[11] === 0x73)) {
                return findFormatById("avif");
            }
            return null;
        }

        function readHeaderBytes(file) {
            var slice = file.slice(0, 16);
            if (typeof slice.arrayBuffer === "function") {
                return slice.arrayBuffer().then(function (buf) {
                    return new Uint8Array(buf);
                });
            }
            return new Promise(function (resolve, reject) {
                var reader = new FileReader();
                reader.onload = function () {
                    resolve(new Uint8Array(reader.result));
                };
                reader.onerror = function () {
                    reject(new Error("Could not read file header."));
                };
                reader.readAsArrayBuffer(slice);
            });
        }

        function readImageDimensions(file, previewUrl) {
            if (typeof window.createImageBitmap === "function") {
                return window.createImageBitmap(file).then(function (bitmap) {
                    var dims = { width: bitmap.width, height: bitmap.height };
                    if (typeof bitmap.close === "function") {
                        bitmap.close();
                    }
                    return dims;
                }).catch(function () {
                    return readImageDimensionsViaElement(previewUrl);
                });
            }
            return readImageDimensionsViaElement(previewUrl);
        }

        function readImageDimensionsViaElement(url) {
            return new Promise(function (resolve, reject) {
                var img = new Image();
                img.onload = function () {
                    resolve({ width: img.naturalWidth, height: img.naturalHeight });
                };
                img.onerror = function () {
                    reject(new Error("Image could not be decoded."));
                };
                img.src = url;
            });
        }

        function revokeUrl(owner, key) {
            if (owner && owner[key]) {
                URL.revokeObjectURL(owner[key]);
                owner[key] = null;
            }
        }

        function revokeItemOutput(item) {
            revokeUrl(item, "outputUrl");
            for (var output of item.extraOutputs || []) {
                revokeUrl(output, "url");
            }
            item.extraOutputs = null;
            item.historySave = null;
        }

        function revokeItemAllUrls(item) {
            revokeUrl(item, "previewUrl");
            revokeItemOutput(item);
        }

        function revokeBatchArtifact() {
            revokeUrl(state.batchArtifact, "url");
            state.batchArtifact = null;
        }

        function setBatchArtifact(kind, blob, filename, count, durationMs = 0) {
            revokeBatchArtifact();
            state.batchArtifact = { kind, blob, url: URL.createObjectURL(blob), filename, count, durationMs };
        }

        function revokeAllQueueOutputs() {
            revokeBatchArtifact();
            state.packagingNotice = null;
            for (var i = 0; i < state.queue.length; i++) {
                var item = state.queue[i];
                revokeItemOutput(item);
                item.outputBlob = null;
                item.outputFileName = null;
                item.outputSizeBytes = null;
                item.outputWidth = null;
                item.outputHeight = null;
                item.durationMs = null;
                item.errorMessage = null;
                item.status = "ready";
            }
            state.batchCompletedRun = false;
        }

        function revokeAllQueueUrls() {
            revokeBatchArtifact();
            state.packagingNotice = null;
            for (var i = 0; i < state.queue.length; i++) {
                revokeItemAllUrls(state.queue[i]);
            }
        }

        function selectInitialTarget(compatibleTargets, preferred) {
            if (preferred) {
                for (var i = 0; i < compatibleTargets.length; i++) {
                    if (compatibleTargets[i].id === preferred.id) {
                        return compatibleTargets[i];
                    }
                }
            }
            return compatibleTargets.length > 0 ? compatibleTargets[0] : null;
        }

        function isBusy() {
            return state.isValidating || state.isConverting;
        }

        function isLossyFormat(format) {
            return Boolean(format && format.lossy);
        }

        function resetUtilitiesForCurrentQueue() {
            var single = getSingleItem();
            var defaults = readWorkbenchDefaults();
            state.utilities.quality = defaults.defaultQuality;
            state.utilities.resizeEnabled = false;
            state.utilities.resizeWidth = single && single.width ? String(single.width) : "";
            state.utilities.resizeHeight = single && single.height ? String(single.height) : "";
            state.utilities.lockAspectRatio = true;
            state.utilities.stripMetadata = defaults.stripMetadata;
            state.utilities.keepSourceFormat = false;
            state.spreadsheetOptions.sheetName = single && single.activeSheet ? single.activeSheet : "";
            state.spreadsheetOptions.firstRowHeaders = true;
            state.spreadsheetOptions.prettyJson = true;
            state.spreadsheetOptions.outputSheetName = "";
            state.documentOptions.pageSize = (single && (single.format.id === "png" || single.format.id === "jpeg")) ? "fit" : "a4";
            state.documentOptions.pdfScale = 2;
            state.audioOptions.bitrateKbps = 192;
            state.audioOptions.sampleRate = "";
            state.videoOptions.crf = 24;
            state.videoOptions.maxHeight = "";
            state.videoOptions.muteAudio = false;
            state.videoOptions.gifFps = 12;
            state.videoOptions.gifWidth = 480;
            state.mediaProgress = null;
        }

        function saveImageDefaults() {
            try {
                window.localStorage.setItem(WORKBENCH_DEFAULTS_KEY, JSON.stringify({
                    defaultQuality: state.utilities.quality,
                    stripMetadata: state.utilities.stripMetadata
                }));
                return true;
            } catch (e) {
                return false;
            }
        }

        function shouldIncludeSourceFormat() {
            if (isSpreadsheetCategory() || isDocumentCategory() || isMediaCategory()) {
                return isBatchMode();
            }
            return Boolean(
                isBatchMode() ||
                state.utilities.keepSourceFormat ||
                state.utilities.resizeEnabled ||
                state.utilities.stripMetadata
            );
        }

        function computeCompatibleTargets() {
            if (!hasStagedFiles()) {
                return [];
            }
            if (isDocumentCategory()) {
                // Compute intersection of allowed targets across staged documents, or union if mixed
                var docCompat = (getCategoryConfig() && getCategoryConfig().compatibleTargets) || {};
                var allowedSet = {};
                if (isBatchMode()) {
                    for (var q = 0; q < state.queue.length; q++) {
                        var qTargets = docCompat[state.queue[q].format.id] || [];
                        for (var t = 0; t < qTargets.length; t++) {
                            allowedSet[qTargets[t]] = true;
                        }
                    }
                } else {
                    var singleDoc = getSingleItem();
                    var singleTargets = docCompat[singleDoc.format.id] || [];
                    for (var s = 0; s < singleTargets.length; s++) {
                        allowedSet[singleTargets[s]] = true;
                    }
                }
                return getActiveFormats().filter(function (f) {
                    return Boolean(allowedSet[f.id]);
                });
            }
            var activeFormats = getActiveFormats();
            if (isBatchMode()) {
                return activeFormats.slice();
            }
            var single = getSingleItem();
            var includeSource = shouldIncludeSourceFormat();
            return activeFormats.filter(function (f) {
                return includeSource || f.id !== single.format.id;
            });
        }

        function syncTargetsForUtilities() {
            if (!hasStagedFiles()) {
                state.compatibleTargets = [];
                state.selectedTarget = null;
                return;
            }
            state.compatibleTargets = computeCompatibleTargets();
            var stillValid = false;
            if (state.selectedTarget) {
                for (var i = 0; i < state.compatibleTargets.length; i++) {
                    if (state.compatibleTargets[i].id === state.selectedTarget.id) {
                        stillValid = true;
                        break;
                    }
                }
            }
            if (!stillValid) {
                state.selectedTarget = selectInitialTarget(state.compatibleTargets, state.preferredTarget);
            }
        }

        function parsePositiveInt(raw) {
            if (raw === null || raw === undefined) {
                return null;
            }
            var str = String(raw).trim();
            if (!/^\d+$/.test(str)) {
                return null;
            }
            var num = parseInt(str, 10);
            return num > 0 ? num : null;
        }

        function getResizeValidationError() {
            if (isSpreadsheetCategory() || isDocumentCategory() || isMediaCategory() || !state.utilities.resizeEnabled || !hasStagedFiles()) {
                return null;
            }
            var rawW = String(state.utilities.resizeWidth || "").trim();
            var rawH = String(state.utilities.resizeHeight || "").trim();
            var w = parsePositiveInt(rawW);
            var h = parsePositiveInt(rawH);

            if (isBatchMode()) {
                if (!rawW && !rawH) {
                    return "Enter a target width, height, or both.";
                }
                if (rawW && !w) {
                    return "Width must be a positive whole number.";
                }
                if (rawH && !h) {
                    return "Height must be a positive whole number.";
                }
                if ((w && w > MAX_IMAGE_DIMENSION) || (h && h > MAX_IMAGE_DIMENSION)) {
                    return "Dimensions cannot exceed " + MAX_IMAGE_DIMENSION.toLocaleString() + " px per side.";
                }
                if (w && h && (w * h > MAX_IMAGE_PIXELS)) {
                    return "Target dimensions exceed the 100 megapixel browser safety limit.";
                }
                return null;
            }

            if (!w || !h) {
                return "Enter positive whole pixel dimensions for width and height.";
            }
            if (w > MAX_IMAGE_DIMENSION || h > MAX_IMAGE_DIMENSION) {
                return "Dimensions cannot exceed " + MAX_IMAGE_DIMENSION.toLocaleString() + " px per side.";
            }
            if (w * h > MAX_IMAGE_PIXELS) {
                return "Target dimensions exceed the 100 megapixel browser safety limit.";
            }
            return null;
        }

        function hasResizeChangeForItem(item) {
            if (!state.utilities.resizeEnabled || !item || getResizeValidationError()) {
                return false;
            }
            var w = parsePositiveInt(state.utilities.resizeWidth);
            var h = parsePositiveInt(state.utilities.resizeHeight);
            if (w && h) {
                return w !== item.width || h !== item.height;
            }
            if (w && !h) {
                return w !== item.width;
            }
            if (!w && h) {
                return h !== item.height;
            }
            return false;
        }

        function isSameFormatSingle() {
            var single = getSingleItem();
            return Boolean(single && state.selectedTarget && single.format.id === state.selectedTarget.id);
        }

        function hasActiveTransformForItem(item, target) {
            if (!item || !target || isSpreadsheetCategory() || isDocumentCategory() || isMediaCategory()) {
                return false;
            }
            return isLossyFormat(target) || hasResizeChangeForItem(item) || state.utilities.stripMetadata;
        }

        function hasCustomUtilities() {
            if (isSpreadsheetCategory() || isDocumentCategory() || isMediaCategory()) {
                return false;
            }
            var defaults = readWorkbenchDefaults();
            return state.utilities.quality !== defaults.defaultQuality ||
                state.utilities.resizeEnabled ||
                state.utilities.stripMetadata !== defaults.stripMetadata ||
                state.utilities.keepSourceFormat;
        }

        function buildConvertOptionsForItem(item, target) {
            if (isVideoCategory()) {
                var vidOpts = {
                    crf: state.videoOptions.crf,
                    muteAudio: state.videoOptions.muteAudio,
                    gifFps: state.videoOptions.gifFps,
                    gifWidth: state.videoOptions.gifWidth
                };
                if (state.videoOptions.maxHeight) {
                    vidOpts.maxHeight = Number(state.videoOptions.maxHeight);
                }
                return vidOpts;
            }
            if (isAudioCategory()) {
                var audioOpts = { bitrateKbps: state.audioOptions.bitrateKbps };
                if (state.audioOptions.sampleRate) {
                    audioOpts.sampleRate = Number(state.audioOptions.sampleRate);
                }
                return audioOpts;
            }
            if (isDocumentCategory()) {
                return {
                    pageSize: state.documentOptions.pageSize,
                    scale: state.documentOptions.pdfScale
                };
            }
            if (isSpreadsheetCategory()) {
                var sheetOpts = {
                    firstRowHeaders: state.spreadsheetOptions.firstRowHeaders,
                    prettyJson: state.spreadsheetOptions.prettyJson
                };
                if (state.spreadsheetOptions.sheetName && item.sheets && item.sheets.indexOf(state.spreadsheetOptions.sheetName) >= 0) {
                    sheetOpts.sheetName = state.spreadsheetOptions.sheetName;
                }
                if (state.spreadsheetOptions.outputSheetName && state.spreadsheetOptions.outputSheetName.trim()) {
                    sheetOpts.outputSheetName = state.spreadsheetOptions.outputSheetName.trim();
                }
                return sheetOpts;
            }

            var options = {};
            if (isLossyFormat(target)) {
                options.quality = state.utilities.quality;
            }
            if (hasResizeChangeForItem(item)) {
                var w = parsePositiveInt(state.utilities.resizeWidth);
                var h = parsePositiveInt(state.utilities.resizeHeight);
                options.resize = {};
                if (w) {
                    options.resize.width = w;
                }
                if (h) {
                    options.resize.height = h;
                }
            }
            if (state.utilities.stripMetadata) {
                options.stripMetadata = true;
            }
            return options;
        }

        function clearLastResultOnOptionChange() {
            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = null;
            state.pendingClearConfirm = false;
            if (state.batchCompletedRun || state.batchArtifact || state.queue.some(function (q) { return q.status !== "ready"; })) {
                revokeAllQueueOutputs();
            }
        }

        function inspectSingleFile(file, signal) {
            var cfg = getCategoryConfig();
            var maxBytes = cfg.maxFileSizeBytes;
            var maxLabel = cfg.maxFileSizeLabel || MAX_FILE_SIZE_LABEL;
            if (file.size <= 0) {
                return Promise.reject({
                    userMessage: "The selected file is empty.",
                    userHint: "Choose a non-empty " + cfg.singular + " file up to " + maxLabel + "."
                });
            }
            if (file.size > maxBytes) {
                return Promise.reject({
                    userMessage: "The selected file exceeds the " + maxLabel + " limit.",
                    userHint: "Select a smaller file or trim it before staging."
                });
            }

            var engine = window.JestaConverterEngine;

            if (isVideoCategory()) {
                if (!engine || typeof engine.inspect !== "function") {
                    return Promise.reject({
                        userMessage: "Local media engine is unavailable.",
                        userHint: "Reload the page and try again."
                    });
                }
                return engine.inspect(file, signal, "video").then(function (info) {
                    var detected = info && info.formatId ? findSourceFormatById("video", info.formatId) : null;
                    if (!detected) {
                        throw {
                            userMessage: "Unsupported or unrecognized video format.",
                            userHint: "Choose a valid MP4, WebM, MKV, or MOV video file."
                        };
                    }
                    return {
                        id: "q-" + (nextQueueId++),
                        file: file,
                        name: file.name,
                        size: file.size,
                        format: detected,
                        mediaKind: "video",
                        mediaDurationSec: null,
                        width: null,
                        height: null,
                        previewUrl: URL.createObjectURL(file),
                        status: "ready",
                        outputBlob: null,
                        outputUrl: null,
                        outputFileName: null,
                        outputSizeBytes: null,
                        outputWidth: null,
                        outputHeight: null,
                        durationMs: null,
                        errorMessage: null
                    };
                });
            }

            if (isAudioCategory()) {
                if (!engine || typeof engine.inspect !== "function") {
                    return Promise.reject({
                        userMessage: "Local media engine is unavailable.",
                        userHint: "Reload the page and try again."
                    });
                }
                return engine.inspect(file, signal, "audio").then(function (info) {
                    var detected = info && info.formatId ? findSourceFormatById("audio", info.formatId) : null;
                    if (!detected) {
                        throw {
                            userMessage: "Unsupported or unrecognized audio/video format.",
                            userHint: "Choose a valid MP3, WAV, OGG, FLAC, M4A, MP4, WebM, MKV, or MOV file."
                        };
                    }
                    return {
                        id: "q-" + (nextQueueId++),
                        file: file,
                        name: file.name,
                        size: file.size,
                        format: detected,
                        mediaKind: detected.kind,
                        mediaDurationSec: null,
                        width: null,
                        height: null,
                        previewUrl: URL.createObjectURL(file),
                        status: "ready",
                        outputBlob: null,
                        outputUrl: null,
                        outputFileName: null,
                        outputSizeBytes: null,
                        outputWidth: null,
                        outputHeight: null,
                        durationMs: null,
                        errorMessage: null
                    };
                });
            }

            if (isDocumentCategory()) {
                if (!engine || typeof engine.inspect !== "function") {
                    return Promise.reject({
                        userMessage: "Local document engine is unavailable.",
                        userHint: "Reload the page and try again."
                    });
                }
                return engine.inspect(file, signal, "document").then(function (info) {
                    var detected = info && info.formatId ? findSourceFormatById("document", info.formatId) : null;
                    if (!detected) {
                        throw {
                            userMessage: "Unsupported or unrecognized document format.",
                            userHint: "Choose a valid PDF, DOCX, Markdown (.md), TXT, PNG, or JPEG file."
                        };
                    }
                    var isDocImage = detected.id === "png" || detected.id === "jpeg";
                    return {
                        id: "q-" + (nextQueueId++),
                        file: file,
                        name: file.name,
                        size: file.size,
                        format: detected,
                        width: null,
                        height: null,
                        pageCount: info.pageCount || null,
                        wordCount: info.wordCount != null ? info.wordCount : null,
                        previewText: info.previewText || null,
                        previewUrl: isDocImage ? URL.createObjectURL(file) : null,
                        status: "ready",
                        outputBlob: null,
                        outputUrl: null,
                        outputFileName: null,
                        outputSizeBytes: null,
                        outputWidth: null,
                        outputHeight: null,
                        durationMs: null,
                        errorMessage: null
                    };
                });
            }

            if (isSpreadsheetCategory()) {
                if (!engine || typeof engine.inspect !== "function") {
                    return Promise.reject({
                        userMessage: "Local spreadsheet engine is unavailable.",
                        userHint: "Reload the page and try again."
                    });
                }
                return engine.inspect(file, signal, "spreadsheet").then(function (info) {
                    var detected = findFormatById(info && info.formatId, "spreadsheet");
                    if (!detected) {
                        throw {
                            userMessage: "Unsupported or unrecognized spreadsheet format.",
                            userHint: "Choose a valid XLSX, CSV, TSV, or JSON file up to " + MAX_FILE_SIZE_LABEL + "."
                        };
                    }
                    return {
                        id: "q-" + (nextQueueId++),
                        file: file,
                        name: file.name,
                        size: file.size,
                        format: detected,
                        width: null,
                        height: null,
                        rowCount: info.rowCount || 0,
                        columnCount: info.columnCount || 0,
                        sheets: info.sheets || null,
                        activeSheet: info.activeSheet || null,
                        previewRows: info.previewRows || [],
                        previewUrl: null,
                        status: "ready",
                        outputBlob: null,
                        outputUrl: null,
                        outputFileName: null,
                        outputSizeBytes: null,
                        outputWidth: null,
                        outputHeight: null,
                        durationMs: null,
                        errorMessage: null
                    };
                });
            }

            var previewUrl = URL.createObjectURL(file);

            var inspectPromise = (engine && typeof engine.inspect === "function")
                ? engine.inspect(file, signal, "image").then(function (info) {
                    var detected = findFormatById(info && info.formatId, "image");
                    if (!detected) {
                        throw {
                            userMessage: "Unsupported or unrecognized image format.",
                            userHint: "Choose a valid PNG, JPEG, WebP, BMP, AVIF, GIF, or TIFF file up to " + MAX_FILE_SIZE_LABEL + "."
                        };
                    }
                    return { format: detected, width: info.width, height: info.height };
                })
                : readHeaderBytes(file).then(function (headerBytes) {
                    var detected = detectFormatFromMagicBytes(headerBytes);
                    if (!detected) {
                        throw {
                            userMessage: "Unsupported or unrecognized image format.",
                            userHint: "Choose a valid PNG, JPEG, WebP, BMP, AVIF, GIF, or TIFF file up to " + MAX_FILE_SIZE_LABEL + "."
                        };
                    }
                    return readImageDimensions(file, previewUrl).then(function (dims) {
                        return { format: detected, width: dims.width, height: dims.height };
                    });
                });

            return inspectPromise.then(function (inspected) {
                if (!inspected.width || !inspected.height) {
                    throw {
                        userMessage: "The image dimensions could not be verified.",
                        userHint: "The file may be damaged or incomplete."
                    };
                }
                if (inspected.width > MAX_IMAGE_DIMENSION || inspected.height > MAX_IMAGE_DIMENSION) {
                    throw {
                        userMessage: "Image dimensions exceed the " + MAX_IMAGE_DIMENSION.toLocaleString() + " px side limit.",
                        userHint: "Resize the image before converting."
                    };
                }
                if ((inspected.width * inspected.height) > MAX_IMAGE_PIXELS) {
                    throw {
                        userMessage: "Image exceeds the 100 megapixel safety limit.",
                        userHint: "Resize the image to stay within browser memory limits."
                    };
                }

                return {
                    id: "q-" + (nextQueueId++),
                    file: file,
                    name: file.name,
                    size: file.size,
                    format: inspected.format,
                    width: inspected.width,
                    height: inspected.height,
                    previewUrl: previewUrl,
                    status: "ready",
                    outputBlob: null,
                    outputUrl: null,
                    outputFileName: null,
                    outputSizeBytes: null,
                    outputWidth: null,
                    outputHeight: null,
                    durationMs: null,
                    errorMessage: null
                };
            }).catch(function (err) {
                URL.revokeObjectURL(previewUrl);
                throw err;
            });
        }

        function handleFilesSelected(fileList) {
            if (!fileList || fileList.length === 0 || isBusy()) {
                return;
            }

            var incoming = Array.prototype.slice.call(fileList);
            var wasEmpty = state.queue.length === 0;
            var switchedCategoryNotice = null;
            state.pendingCategorySwitch = null;
            state.pendingClearConfirm = false;

            // Keep the saved category for the original retry file; otherwise infer it for an empty queue.
            if (wasEmpty && incoming[0].name !== state.retryFileName) {
                var inferred = inferCategoryFromFileName(incoming[0].name);
                if (inferred && inferred !== state.category) {
                    state.category = inferred;
                    state.preferredTarget = null;
                    var inferredCfg = caps.getCategory(inferred);
                    switchedCategoryNotice = "Switched to " + (inferredCfg ? inferredCfg.name : inferred) + " for " + incoming[0].name + ".";
                }
            }

            var remainingSlots = MAX_BATCH_FILES - state.queue.length;

            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = null;

            if (remainingSlots <= 0) {
                state.errorMessage = "Batch limit reached (" + MAX_BATCH_FILES + " files maximum).";
                state.errorHint = "Clear or remove items before adding more images.";
                render();
                return;
            }

            var truncatedCount = 0;
            if (incoming.length > remainingSlots) {
                truncatedCount = incoming.length - remainingSlots;
                incoming = incoming.slice(0, remainingSlots);
            }

            if (state.batchCompletedRun || state.batchArtifact) {
                revokeAllQueueOutputs();
            }

            state.isValidating = true;
            state.validatingIndex = 0;
            state.validatingTotal = incoming.length;
            state.activeAbortController = typeof AbortController === "function" ? new AbortController() : null;
            render();

            var signal = state.activeAbortController ? state.activeAbortController.signal : undefined;
            var addedItems = [];
            var rejectedErrors = [];
            var cancelled = false;

            (function processNext(idx) {
                if (idx >= incoming.length) {
                    finishValidation();
                    return;
                }
                if (signal && signal.aborted) {
                    cancelled = true;
                    finishValidation();
                    return;
                }

                state.validatingIndex = idx + 1;
                render();

                inspectSingleFile(incoming[idx], signal).then(function (item) {
                    addedItems.push(item);
                    processNext(idx + 1);
                }).catch(function (err) {
                    if (err && err.name === "AbortError") {
                        cancelled = true;
                        finishValidation();
                        return;
                    }
                    rejectedErrors.push({
                        fileName: incoming[idx].name,
                        userMessage: (err && err.userMessage) || "Unsupported or invalid image file.",
                        userHint: (err && err.userHint) || null
                    });
                    processNext(idx + 1);
                });
            })(0);

            function finishValidation() {
                var previousCount = state.queue.length;
                for (var i = 0; i < addedItems.length; i++) {
                    state.queue.push(addedItems[i]);
                }

                if (addedItems.length > 0) {
                    state.retryFileName = null;
                    if (wasEmpty && state.queue.length === 1) {
                        resetUtilitiesForCurrentQueue();
                    } else if (previousCount <= 1 && state.queue.length > 1) {
                        // Transitioned into batch mode: clear single-file default dimensions so batch resize defaults to proportional Auto.
                        state.utilities.resizeWidth = "";
                        state.utilities.resizeHeight = "";
                        state.utilities.keepSourceFormat = false;
                    }
                    syncTargetsForUtilities();
                }

                if (cancelled) {
                    state.errorMessage = "File validation was cancelled.";
                    state.errorHint = "Choose files again whenever you're ready.";
                } else if (rejectedErrors.length === 1 && incoming.length === 1 && addedItems.length === 0) {
                    state.errorMessage = rejectedErrors[0].userMessage;
                    state.errorHint = rejectedErrors[0].userHint;
                } else if (rejectedErrors.length > 0) {
                    state.errorMessage = rejectedErrors.length + " of " + incoming.length + " files could not be staged.";
                    state.errorHint = rejectedErrors[0].fileName + ": " + rejectedErrors[0].userMessage;
                }

                if (truncatedCount > 0) {
                    state.infoNotice = "Only the first " + MAX_BATCH_FILES + " files were queued (" + truncatedCount + " skipped).";
                } else if (switchedCategoryNotice && addedItems.length > 0 && !state.errorMessage) {
                    state.infoNotice = switchedCategoryNotice;
                }

                state.isValidating = false;
                state.validatingIndex = 0;
                state.validatingTotal = 0;
                state.activeAbortController = null;
                resetPicker();
                render();
            }
        }

        function handleTargetSelected(format) {
            if (isBusy() || !format) {
                return;
            }
            if (hasStagedFiles()) {
                state.selectedTarget = format;
            } else {
                state.preferredTarget = format;
            }
            clearLastResultOnOptionChange();
            render();
        }

        function handleRemoveItem(itemId) {
            if (isBusy()) {
                return;
            }
            var idx = -1;
            for (var i = 0; i < state.queue.length; i++) {
                if (state.queue[i].id === itemId) {
                    idx = i;
                    break;
                }
            }
            if (idx < 0) {
                return;
            }

            if (state.batchArtifact && state.batchArtifact.kind === "pdf") {
                // Combining again after removal must use the new page selection.
                revokeAllQueueOutputs();
            }
            revokeItemAllUrls(state.queue[idx]);
            state.queue.splice(idx, 1);
            revokeBatchArtifact();
            if (!state.queue.some(function (item) { return item.extraOutputs; }) && state.queue.length < 2) {
                state.packagingNotice = null;
            }

            if (state.queue.length === 0) {
                handleClear();
                return;
            }

            if (state.queue.length === 1) {
                var single = state.queue[0];
                if (!state.utilities.resizeEnabled) {
                    state.utilities.resizeWidth = String(single.width);
                    state.utilities.resizeHeight = String(single.height);
                }
            }

            syncTargetsForUtilities();
            render();
        }

        function handleConvertOtherFormat() {
            revokeAllQueueOutputs();
            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = null;

            if (state.compatibleTargets.length > 1 && state.selectedTarget) {
                for (var i = 0; i < state.compatibleTargets.length; i++) {
                    if (state.compatibleTargets[i].id !== state.selectedTarget.id) {
                        state.selectedTarget = state.compatibleTargets[i];
                        break;
                    }
                }
            }
            render();
        }

        function applyCategorySwitch(nextCategory) {
            revokeAllQueueUrls();
            state.category = nextCategory;
            state.retryFileName = null;
            state.queue = [];
            state.pendingCategorySwitch = null;
            state.pendingClearConfirm = false;
            state.compatibleTargets = [];
            state.selectedTarget = null;
            if (state.preferredTarget && !findFormatById(state.preferredTarget.id, nextCategory)) {
                state.preferredTarget = null;
            }
            resetUtilitiesForCurrentQueue();
            state.batchCompletedRun = false;
            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = null;
            resetPicker();
            render();
        }

        function switchCategory(nextCategory) {
            if (isBusy() || !caps.getCategory(nextCategory)) {
                return;
            }
            if (state.category === nextCategory) {
                if (state.pendingCategorySwitch) {
                    state.pendingCategorySwitch = null;
                    render();
                }
                return;
            }
            if (state.queue.length > 0) {
                state.pendingCategorySwitch = nextCategory;
                render();
                return;
            }
            applyCategorySwitch(nextCategory);
        }

        function confirmCategorySwitch() {
            if (isBusy() || !state.pendingCategorySwitch) {
                return;
            }
            applyCategorySwitch(state.pendingCategorySwitch);
        }

        function cancelCategorySwitch() {
            if (!state.pendingCategorySwitch) {
                return;
            }
            state.pendingCategorySwitch = null;
            render();
        }

        function handleSheetChange(sheetName) {
            var single = getSingleItem();
            if (isBusy() || !single || !isSpreadsheetCategory()) {
                return;
            }
            state.spreadsheetOptions.sheetName = sheetName;
            clearLastResultOnOptionChange();

            var engine = window.JestaConverterEngine;
            if (engine && typeof engine.inspect === "function") {
                engine.inspect(single.file, undefined, "spreadsheet", { sheetName: sheetName }).then(function (info) {
                    if (info) {
                        single.activeSheet = info.activeSheet || sheetName;
                        single.rowCount = info.rowCount || 0;
                        single.columnCount = info.columnCount || 0;
                        single.previewRows = info.previewRows || [];
                        render();
                    }
                }).catch(function () {
                    render();
                });
            } else {
                render();
            }
        }

        function handleClear() {
            if (isBusy()) {
                return;
            }
            revokeAllQueueUrls();
            state.queue = [];
            state.pendingCategorySwitch = null;
            state.pendingClearConfirm = false;
            state.compatibleTargets = [];
            state.selectedTarget = null;
            resetUtilitiesForCurrentQueue();
            state.batchCompletedRun = false;
            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = null;
            resetPicker();
            render();
        }

        function requestClear() {
            if (isBusy() || state.queue.length === 0) {
                return;
            }
            var hasCompletedOutput = state.queue.some(function (q) { return q.status === "completed"; });
            if (state.queue.length > 1 || hasCompletedOutput) {
                state.pendingCategorySwitch = null;
                state.pendingClearConfirm = true;
                render();
                return;
            }
            handleClear();
        }

        function cancelClear() {
            if (!state.pendingClearConfirm) {
                return;
            }
            state.pendingClearConfirm = false;
            render();
        }

        function getBatchStats() {
            var totalSource = 0;
            var completedSource = 0;
            var completedOutput = 0;
            var completedCount = 0;
            var failedCount = 0;
            var skippedCount = 0;
            var cancelledCount = 0;
            var totalDurationMs = 0;
            var formatSet = {};

            for (var i = 0; i < state.queue.length; i++) {
                var item = state.queue[i];
                totalSource += item.size;
                formatSet[item.format.displayName] = true;
                if (item.status === "completed") {
                    completedCount++;
                    completedSource += item.size;
                    completedOutput += item.outputSizeBytes || 0;
                    totalDurationMs += item.durationMs || 0;
                } else if (item.status === "failed") {
                    failedCount++;
                } else if (item.status === "skipped") {
                    skippedCount++;
                } else if (item.status === "cancelled") {
                    cancelledCount++;
                }
            }

            if (state.batchArtifact && state.batchArtifact.kind === "pdf") {
                completedOutput = state.batchArtifact.blob.size;
                totalDurationMs = state.batchArtifact.durationMs;
            }

            return {
                totalCount: state.queue.length,
                totalSourceBytes: totalSource,
                completedSourceBytes: completedSource,
                completedOutputBytes: completedOutput,
                completedCount: completedCount,
                failedCount: failedCount,
                skippedCount: skippedCount,
                cancelledCount: cancelledCount,
                totalDurationMs: totalDurationMs,
                formatNames: Object.keys(formatSet)
            };
        }

        return {
            caps,
            caps,
            MAX_FILE_SIZE_LABEL,
            DEFAULT_QUALITY,
            MAX_IMAGE_DIMENSION,
            state,
            getCategoryConfig,
            isSpreadsheetCategory,
            isDocumentCategory,
            isAudioCategory,
            isVideoCategory,
            isMediaCategory,
            isAllStagedDocImages,
            findFormatById,
            findFormatAcrossAllCategories,
            isBatchMode,
            getSingleItem,
            hasStagedFiles,
            setBatchArtifact,
            revokeAllQueueOutputs,
            revokeAllQueueUrls,
            isBusy,
            isLossyFormat,
            resetUtilitiesForCurrentQueue,
            saveImageDefaults,
            shouldIncludeSourceFormat,
            syncTargetsForUtilities,
            parsePositiveInt,
            getResizeValidationError,
            isSameFormatSingle,
            hasActiveTransformForItem,
            hasCustomUtilities,
            buildConvertOptionsForItem,
            clearLastResultOnOptionChange,
            handleFilesSelected,
            handleTargetSelected,
            handleRemoveItem,
            handleConvertOtherFormat,
            switchCategory,
            confirmCategorySwitch,
            cancelCategorySwitch,
            handleSheetChange,
            handleClear,
            requestClear,
            cancelClear,
            getBatchStats
        };
    }
