(function () {
    "use strict";

    var caps = window.jestaCapabilities;
    if (!caps || !caps.LIMITS || typeof caps.getCategory !== "function" || typeof caps.getCategories !== "function") {
        throw new Error("JestaConverter: window.jestaCapabilities must be loaded before converter.js.");
    }

    var LIMITS = caps.LIMITS;
    var MAX_FILE_SIZE_BYTES = LIMITS.maxFileSizeBytes;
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
                defaultQuality: isFinite(q) ? Math.min(100, Math.max(50, q)) : DEFAULT_QUALITY,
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
        mobileDrawerOpen: false,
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
        convertingIndex: 0,
        convertingTotal: 0,
        convertingFileName: "",
        batchCancelAllRequested: false,
        batchCompletedRun: false,
        batchZip: null, // { url, fileName, count }
        engineStatus: "idle",
        errorMessage: null,
        errorHint: null,
        infoNotice: null,
        dragDepth: 0,
        activeAbortController: null
    };

    var els = {
        mobileMenuBtn: document.getElementById("jc-mobile-menu-btn"),
        menuIcon: document.getElementById("jc-menu-icon"),
        closeIcon: document.getElementById("jc-close-icon"),
        drawerBackdrop: document.getElementById("jc-drawer-backdrop"),
        sidebar: document.getElementById("jc-sidebar"),
        main: document.getElementById("main-content"),
        historyCount: document.getElementById("jc-history-count"),
        pageTitle: document.getElementById("jc-page-title"),
        categoryTabs: document.getElementById("jc-category-tabs"),
        workspacePanel: document.getElementById("jc-workspace-panel"),
        tabImage: document.getElementById("jc-tab-image"),
        tabSpreadsheet: document.getElementById("jc-tab-spreadsheet"),
        tabDocument: document.getElementById("jc-tab-document"),
        tabAudio: document.getElementById("jc-tab-audio"),
        tabVideo: document.getElementById("jc-tab-video"),
        headerPill: document.getElementById("jc-header-pill"),
        deltaPill: document.getElementById("jc-delta-pill"),
        sourceLabel: document.getElementById("jc-source-label"),
        sourceFilenameWrap: document.getElementById("jc-source-filename-wrap"),
        sourceFilename: document.getElementById("jc-source-filename"),
        byteVerifiedNote: document.getElementById("jc-byte-verified-note"),
        replaceBtn: document.getElementById("jc-replace-btn"),
        clearBtn: document.getElementById("jc-clear-btn"),
        dropWell: document.getElementById("jc-drop-well"),
        fileInput: document.getElementById("jc-file-input"),
        wellEmpty: document.getElementById("jc-well-empty"),
        dropHeading: document.getElementById("jc-drop-heading"),
        dropSub: document.getElementById("jc-drop-sub"),
        idleChip: document.getElementById("jc-idle-chip"),
        idleTypePill: document.getElementById("jc-idle-type-pill"),
        idleLimitPill: document.getElementById("jc-idle-limit-pill"),
        wellValidating: document.getElementById("jc-well-validating"),
        validatingHeading: document.getElementById("jc-validating-heading"),
        validatingSub: document.getElementById("jc-validating-sub"),
        proofStage: document.getElementById("jc-proof-stage"),
        proofImg: document.getElementById("jc-proof-img"),
        tableStage: document.getElementById("jc-table-stage"),
        tableCaption: document.getElementById("jc-table-caption"),
        previewTable: document.getElementById("jc-preview-table"),
        docStage: document.getElementById("jc-doc-stage"),
        docCaption: document.getElementById("jc-doc-caption"),
        docPreview: document.getElementById("jc-doc-preview"),
        audioStage: document.getElementById("jc-audio-stage"),
        audioBadge: document.getElementById("jc-audio-badge"),
        audioTitle: document.getElementById("jc-audio-title"),
        audioSub: document.getElementById("jc-audio-sub"),
        audioPlayer: document.getElementById("jc-audio-player"),
        videoStage: document.getElementById("jc-video-stage"),
        videoPlayer: document.getElementById("jc-video-player"),
        batchStage: document.getElementById("jc-batch-stage"),
        queueList: document.getElementById("jc-queue-list"),
        dropScrim: document.getElementById("jc-drop-scrim"),
        dropScrimLabel: document.getElementById("jc-drop-scrim-label"),
        metaKFile: document.getElementById("jc-meta-k-file"),
        metaKSignature: document.getElementById("jc-meta-k-signature"),
        metaKSize: document.getElementById("jc-meta-k-size"),
        metaKDimensions: document.getElementById("jc-meta-k-dimensions"),
        metaFile: document.getElementById("jc-meta-file"),
        metaSignature: document.getElementById("jc-meta-signature"),
        metaSize: document.getElementById("jc-meta-size"),
        metaDimensions: document.getElementById("jc-meta-dimensions"),
        formatCount: document.getElementById("jc-format-count"),
        keepFormatBtn: document.getElementById("jc-keep-format-btn"),
        formatIntro: document.getElementById("jc-format-intro"),
        formatList: document.getElementById("jc-format-list"),
        optionsEmpty: document.getElementById("jc-options-empty"),
        utilitiesSection: document.getElementById("jc-utilities-section"),
        utilitiesResetBtn: document.getElementById("jc-utilities-reset-btn"),
        qualityGroup: document.getElementById("jc-quality-group"),
        qualityValue: document.getElementById("jc-quality-value"),
        qualitySlider: document.getElementById("jc-quality-slider"),
        qualityHint: document.getElementById("jc-quality-hint"),
        resizeToggle: document.getElementById("jc-resize-toggle"),
        resizeHint: document.getElementById("jc-resize-hint"),
        resizeControls: document.getElementById("jc-resize-controls"),
        resizeWidth: document.getElementById("jc-resize-width"),
        resizeHeight: document.getElementById("jc-resize-height"),
        resizeLockBtn: document.getElementById("jc-resize-lock-btn"),
        lockIconLocked: document.getElementById("jc-lock-icon-locked"),
        lockIconUnlocked: document.getElementById("jc-lock-icon-unlocked"),
        resizeError: document.getElementById("jc-resize-error"),
        stripMetadataToggle: document.getElementById("jc-strip-metadata-toggle"),
        spreadsheetOptions: document.getElementById("jc-spreadsheet-options"),
        sheetGroup: document.getElementById("jc-sheet-group"),
        sheetSelect: document.getElementById("jc-sheet-select"),
        jsonOptionsGroup: document.getElementById("jc-json-options-group"),
        jsonHeadersToggle: document.getElementById("jc-json-headers-toggle"),
        jsonPrettyToggle: document.getElementById("jc-json-pretty-toggle"),
        xlsxOptionsGroup: document.getElementById("jc-xlsx-options-group"),
        xlsxSheetName: document.getElementById("jc-xlsx-sheet-name"),
        documentOptions: document.getElementById("jc-document-options"),
        docPageSizeGroup: document.getElementById("jc-doc-page-size-group"),
        docPageSize: document.getElementById("jc-doc-page-size"),
        pdfScaleGroup: document.getElementById("jc-pdf-scale-group"),
        pdfScale: document.getElementById("jc-pdf-scale"),
        audioOptions: document.getElementById("jc-audio-options"),
        audioBitrateGroup: document.getElementById("jc-audio-bitrate-group"),
        audioBitrate: document.getElementById("jc-audio-bitrate"),
        audioSampleRate: document.getElementById("jc-audio-samplerate"),
        videoOptions: document.getElementById("jc-video-options"),
        videoEncodeGroup: document.getElementById("jc-video-encode-group"),
        videoCrf: document.getElementById("jc-video-crf"),
        videoResolution: document.getElementById("jc-video-resolution"),
        videoMute: document.getElementById("jc-video-mute"),
        videoGifGroup: document.getElementById("jc-video-gif-group"),
        gifFps: document.getElementById("jc-gif-fps"),
        gifWidth: document.getElementById("jc-gif-width"),
        sourceSizeLabel: document.getElementById("jc-source-size-label"),
        sourceSizeValue: document.getElementById("jc-source-size-value"),
        outputSizeLabel: document.getElementById("jc-output-size-label"),
        outputSizeValue: document.getElementById("jc-output-size-value"),
        meterFill: document.getElementById("jc-meter-fill"),
        meterDetail: document.getElementById("jc-meter-detail"),
        statusRegion: document.getElementById("jc-status-region"),
        convertBtn: document.getElementById("jc-convert-btn"),
        convertBtnLabel: document.getElementById("jc-convert-btn-label"),
        cancelBtn: document.getElementById("jc-cancel-btn"),
        cancelBtnLabel: document.getElementById("jc-cancel-btn-label"),
        completedActions: document.getElementById("jc-completed-actions"),
        downloadLink: document.getElementById("jc-download-link"),
        downloadLabel: document.getElementById("jc-download-label"),
        otherFormatBtn: document.getElementById("jc-other-format-btn"),
        convertAnotherBtn: document.getElementById("jc-convert-another-btn")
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

    function formatMediaDuration(seconds) {
        if (typeof seconds !== "number" || !isFinite(seconds) || seconds <= 0) {
            return "—";
        }
        var total = Math.round(seconds);
        var mins = Math.floor(total / 60);
        var secs = total % 60;
        return String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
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
        if (EXT_SETS_BY_CATEGORY.video && EXT_SETS_BY_CATEGORY.video[ext]) {
            // If user is already on Audio tab, keep them on Audio so they can extract audio from the video!
            return state.category === "audio" ? "audio" : "video";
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

    function formatBytes(bytes) {
        if (typeof bytes !== "number" || !isFinite(bytes) || bytes < 0) {
            return "—";
        }
        if (bytes < 1024) {
            return bytes + " B";
        }
        var kb = bytes / 1024;
        if (kb < 1024) {
            return kb.toFixed(kb < 10 ? 2 : 1) + " KB";
        }
        var mb = kb / 1024;
        return mb.toFixed(mb < 10 ? 2 : 1) + " MB";
    }

    function formatDimensions(width, height) {
        if (!width || !height) {
            return "—";
        }
        return width + " × " + height + " px";
    }

    function formatDuration(ms) {
        if (typeof ms !== "number" || !isFinite(ms) || ms < 0) {
            return "";
        }
        if (ms < 1000) {
            return Math.round(ms) + " ms";
        }
        return (ms / 1000).toFixed(2) + " s";
    }

    function computeDelta(sourceBytes, outputBytes) {
        if (!sourceBytes || sourceBytes <= 0 || outputBytes == null) {
            return null;
        }
        var diff = outputBytes - sourceBytes;
        var pct = Math.round((Math.abs(diff) / sourceBytes) * 100);
        var isReduction = diff < 0;
        var isIncrease = diff > 0;
        var ratio = Math.min(100, Math.max(4, Math.round((outputBytes / sourceBytes) * 100)));

        var badgeLabel = isReduction
            ? "-" + pct + "% smaller"
            : isIncrease
                ? "+" + pct + "% larger"
                : "Same size";

        var detailText = isReduction
            ? "Saved " + formatBytes(Math.abs(diff)) + " (-" + pct + "%)"
            : isIncrease
                ? "Larger by " + formatBytes(diff) + " (+" + pct + "%)"
                : "Output matches source size";

        return {
            isReduction: isReduction,
            isIncrease: isIncrease,
            badgeLabel: badgeLabel,
            detailText: detailText,
            barPercent: ratio
        };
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

    function revokeItemOutput(item) {
        if (item && item.outputUrl) {
            URL.revokeObjectURL(item.outputUrl);
            item.outputUrl = null;
        }
    }

    function revokeItemAllUrls(item) {
        if (!item) {
            return;
        }
        if (item.previewUrl) {
            URL.revokeObjectURL(item.previewUrl);
            item.previewUrl = null;
        }
        revokeItemOutput(item);
    }

    function revokeBatchZip() {
        if (state.batchZip && state.batchZip.url) {
            URL.revokeObjectURL(state.batchZip.url);
        }
        state.batchZip = null;
    }

    function revokeAllQueueOutputs() {
        revokeBatchZip();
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
        revokeBatchZip();
        for (var i = 0; i < state.queue.length; i++) {
            revokeItemAllUrls(state.queue[i]);
        }
    }

    function setMobileDrawerOpen(open) {
        state.mobileDrawerOpen = Boolean(open);
        els.sidebar.classList.toggle("jc-sidebar-open", state.mobileDrawerOpen);
        els.drawerBackdrop.hidden = !state.mobileDrawerOpen;
        els.menuIcon.hidden = state.mobileDrawerOpen;
        els.closeIcon.hidden = !state.mobileDrawerOpen;
        els.mobileMenuBtn.setAttribute("aria-expanded", String(state.mobileDrawerOpen));
        els.mobileMenuBtn.setAttribute(
            "aria-label",
            state.mobileDrawerOpen ? "Close navigation menu" : "Open navigation menu"
        );
        if ("inert" in els.main) {
            els.main.inert = state.mobileDrawerOpen;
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
        return state.utilities.quality !== DEFAULT_QUALITY ||
            state.utilities.resizeEnabled ||
            state.utilities.stripMetadata ||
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
        if (state.batchCompletedRun || state.batchZip || state.queue.some(function (q) { return q.status !== "ready"; })) {
            revokeAllQueueOutputs();
        }
    }

    function inspectSingleFile(file, signal) {
        var cfg = getCategoryConfig();
        var maxBytes = cfg.maxFileSizeBytes || MAX_FILE_SIZE_BYTES;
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

        // Auto-switch category if the dropzone is empty and the dropped files clearly belong to another category.
        if (wasEmpty && incoming.length > 0) {
            var inferred = inferCategoryFromFileName(incoming[0].name);
            if (inferred && inferred !== state.category) {
                state.category = inferred;
                state.preferredTarget = null;
                els.fileInput.accept = getCategoryConfig().accept;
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

        if (state.batchCompletedRun || state.batchZip) {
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
            }

            state.isValidating = false;
            state.validatingIndex = 0;
            state.validatingTotal = 0;
            state.activeAbortController = null;
            els.fileInput.value = "";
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

    function buildOutputFileName(originalName, targetFormat, suffixOpts) {
        var dotIndex = originalName.lastIndexOf(".");
        var baseName = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;
        var suffix = "";
        if (suffixOpts && suffixOpts.sameFormat) {
            if (suffixOpts.resized && suffixOpts.width && suffixOpts.height) {
                suffix = "-" + suffixOpts.width + "x" + suffixOpts.height;
            } else {
                suffix = "-optimized";
            }
        }
        return baseName + suffix + targetFormat.extension;
    }

    function handleCombinedImagesToPdf() {
        var engine = window.JestaConverterEngine;
        if (!engine || typeof engine.imagesToPdf !== "function") {
            return;
        }
        revokeAllQueueOutputs();
        state.errorMessage = null;
        state.errorHint = null;
        state.infoNotice = null;
        state.isConverting = true;
        state.convertingIndex = 1;
        state.convertingTotal = state.queue.length;
        state.convertingFileName = "combined.pdf";
        state.activeAbortController = typeof AbortController === "function" ? new AbortController() : null;
        var itemsToPack = state.queue.slice();
        for (var i = 0; i < itemsToPack.length; i++) {
            itemsToPack[i].status = "converting";
        }
        render();

        var signal = state.activeAbortController ? state.activeAbortController.signal : undefined;
        var startedAt = performance.now();
        var totalSource = itemsToPack.reduce(function (sum, it) { return sum + it.size; }, 0);
        var outFileName = "jestaconverter-" + itemsToPack.length + "-pages.pdf";

        engine.imagesToPdf(itemsToPack, { pageSize: state.documentOptions.pageSize }, signal)
            .then(function (result) {
                var durationMs = typeof result.durationMs === "number" ? result.durationMs : (performance.now() - startedAt);
                var pdfUrl = URL.createObjectURL(result.blob);
                for (var j = 0; j < itemsToPack.length; j++) {
                    itemsToPack[j].status = "completed";
                }
                // Attach combined PDF to first item and batchZip so Download CTA points directly to the combined PDF
                itemsToPack[0].outputBlob = result.blob;
                itemsToPack[0].outputUrl = pdfUrl;
                itemsToPack[0].outputFileName = outFileName;
                itemsToPack[0].outputSizeBytes = result.blob.size;
                itemsToPack[0].durationMs = durationMs;

                state.batchZip = {
                    url: pdfUrl,
                    fileName: outFileName,
                    count: itemsToPack.length,
                    isCombinedPdf: true
                };

                recordHistoryEntry({
                    sourceFileName: itemsToPack.length + " images",
                    sourceFormatId: "images",
                    sourceFormatName: itemsToPack.length + " images",
                    targetFormatId: "pdf",
                    targetFormatName: "PDF",
                    width: null,
                    height: null,
                    sourceSizeBytes: totalSource,
                    outputSizeBytes: result.blob.size,
                    outputFileName: outFileName,
                    durationMs: durationMs,
                    status: "completed",
                    outputBlob: result.blob
                });
            })
            .catch(function (err) {
                var cancelled = err && err.name === "AbortError";
                for (var k = 0; k < itemsToPack.length; k++) {
                    itemsToPack[k].status = cancelled ? "cancelled" : "failed";
                }
                state.errorMessage = cancelled ? "PDF creation was cancelled." : ((err && err.userMessage) || "Could not combine images into PDF.");
                state.errorHint = cancelled ? null : ((err && err.userHint) || "Verify all staged files are valid PNG or JPEG images.");
            })
            .finally(function () {
                state.isConverting = false;
                state.activeAbortController = null;
                state.batchCompletedRun = true;
                render();
            });
    }

    function handleConvert() {
        if (!hasStagedFiles() || !state.selectedTarget || isBusy()) {
            return;
        }
        if (isDocumentCategory() && isBatchMode() && isAllStagedDocImages() && state.selectedTarget.id === "pdf") {
            handleCombinedImagesToPdf();
            return;
        }
        if (getResizeValidationError()) {
            return;
        }
        if (!isBatchMode() && isSameFormatSingle() && !hasActiveTransformForItem(getSingleItem(), state.selectedTarget)) {
            return;
        }

        var engine = window.JestaConverterEngine;
        if (!engine || typeof engine.convert !== "function") {
            state.errorMessage = "Local WASM conversion engine is unavailable. Reload the page and try again.";
            state.errorHint = null;
            render();
            return;
        }

        revokeAllQueueOutputs();
        state.errorMessage = null;
        state.errorHint = null;
        state.infoNotice = null;
        state.isConverting = true;
        state.batchCancelAllRequested = false;
        state.convertingIndex = 0;
        state.convertingTotal = state.queue.length;
        state.convertingFileName = "";
        render();

        var currentTarget = state.selectedTarget;
        var itemsToRun = state.queue.slice();

        (function runNext(idx) {
            if (idx >= itemsToRun.length) {
                finalizeRun();
                return;
            }

            var item = itemsToRun[idx];
            if (state.batchCancelAllRequested) {
                item.status = "cancelled";
                runNext(idx + 1);
                return;
            }

            // In batch mode, skip items that are already in the target format (or unsupported pair in Documents) when no transform is requested.
            if (isDocumentCategory()) {
                var docCompat = (getCategoryConfig() && getCategoryConfig().compatibleTargets) || {};
                var allowedForItem = docCompat[item.format.id] || [];
                if (allowedForItem.indexOf(currentTarget.id) < 0) {
                    item.status = "skipped";
                    item.errorMessage = item.format.displayName + " → " + currentTarget.displayName + " unsupported";
                    runNext(idx + 1);
                    return;
                }
            } else if (item.format.id === currentTarget.id && !hasActiveTransformForItem(item, currentTarget)) {
                item.status = "skipped";
                item.errorMessage = "Already " + currentTarget.displayName;
                runNext(idx + 1);
                return;
            }

            state.convertingIndex = idx + 1;
            state.convertingFileName = item.name;
            item.status = "converting";
            state.activeAbortController = typeof AbortController === "function" ? new AbortController() : null;
            render();

            var startedAt = performance.now();
            var signal = state.activeAbortController ? state.activeAbortController.signal : undefined;
            var convertOptions = buildConvertOptionsForItem(item, currentTarget);

            Promise.resolve()
                .then(function () {
                    if (isDocumentCategory() && item.format.id === "pdf" && (currentTarget.id === "png" || currentTarget.id === "jpeg")) {
                        return engine.renderPdfToImages(item.file, currentTarget, convertOptions, signal).then(function (pdfRes) {
                            if (!pdfRes || !pdfRes.pages || pdfRes.pages.length === 0) {
                                throw new Error("PDF rendering produced no pages.");
                            }
                            if (pdfRes.pages.length === 1) {
                                var p0 = pdfRes.pages[0];
                                return {
                                    blob: p0.blob,
                                    fileName: p0.fileName,
                                    width: p0.width,
                                    height: p0.height,
                                    durationMs: pdfRes.durationMs
                                };
                            }
                            var zipEntries = pdfRes.pages.map(function (pg) {
                                return { name: pg.fileName, blob: pg.blob };
                            });
                            var baseDoc = item.name.replace(/\.[^.]+$/, "");
                            return window.JestaZipBuilder.createZipBlob(zipEntries).then(function (zipBlob) {
                                return {
                                    blob: zipBlob,
                                    fileName: baseDoc + "-" + pdfRes.pages.length + "-pages.zip",
                                    durationMs: pdfRes.durationMs
                                };
                            });
                        });
                    }
                    var onProgress = isMediaCategory()
                        ? function (ratio) {
                            state.mediaProgress = Math.round(ratio * 100);
                            if (state.isConverting) {
                                renderComparisonAndStatus(getBatchStats(), null);
                            }
                        }
                        : null;
                    state.mediaProgress = isMediaCategory() ? 0 : null;
                    return engine.convert(item, currentTarget, signal, convertOptions, state.category, onProgress);
                })
                .then(function (result) {
                    if (!result || !result.blob) {
                        throw new Error("Conversion did not produce output data.");
                    }
                    var outputUrl = URL.createObjectURL(result.blob);
                    var outputWidth = Number(result.width) || item.width;
                    var outputHeight = Number(result.height) || item.height;
                    var isSameFmt = item.format.id === currentTarget.id;
                    var outputFileName = (isDocumentCategory() && result.fileName)
                        ? result.fileName
                        : buildOutputFileName(item.name, currentTarget, {
                            sameFormat: isSameFmt,
                            resized: Boolean(outputWidth && item.width && (outputWidth !== item.width || outputHeight !== item.height)),
                            width: outputWidth,
                            height: outputHeight
                        });
                    var durationMs = typeof result.durationMs === "number" ? result.durationMs : (performance.now() - startedAt);

                    item.status = "completed";
                    item.outputBlob = result.blob;
                    item.outputUrl = outputUrl;
                    item.outputFileName = outputFileName;
                    item.outputSizeBytes = result.blob.size;
                    item.outputWidth = outputWidth;
                    item.outputHeight = outputHeight;
                    item.durationMs = durationMs;

                    recordHistoryEntry({
                        sourceFileName: item.name,
                        sourceFormatId: item.format.id,
                        sourceFormatName: item.format.displayName,
                        targetFormatId: currentTarget.id,
                        targetFormatName: currentTarget.displayName,
                        width: outputWidth,
                        height: outputHeight,
                        sourceSizeBytes: item.size,
                        outputSizeBytes: result.blob.size,
                        outputFileName: outputFileName,
                        durationMs: durationMs,
                        status: "completed",
                        outputBlob: result.blob
                    });
                })
                .catch(function (err) {
                    if (err && err.name === "AbortError") {
                        item.status = "cancelled";
                        recordHistoryEntry({
                            sourceFileName: item.name,
                            sourceFormatId: item.format.id,
                            sourceFormatName: item.format.displayName,
                            targetFormatId: currentTarget.id,
                            targetFormatName: currentTarget.displayName,
                            width: item.width,
                            height: item.height,
                            sourceSizeBytes: item.size,
                            outputSizeBytes: null,
                            outputFileName: null,
                            durationMs: performance.now() - startedAt,
                            status: "cancelled",
                            outputBlob: null
                        });
                    } else {
                        item.status = "failed";
                        item.errorMessage = (err && err.userMessage) || "Conversion failed.";
                        if (!isBatchMode()) {
                            state.errorMessage = item.errorMessage;
                            state.errorHint = (err && err.userHint) || "Your original file was not modified. Retry or pick another target format.";
                        }
                        recordHistoryEntry({
                            sourceFileName: item.name,
                            sourceFormatId: item.format.id,
                            sourceFormatName: item.format.displayName,
                            targetFormatId: currentTarget.id,
                            targetFormatName: currentTarget.displayName,
                            width: item.width,
                            height: item.height,
                            sourceSizeBytes: item.size,
                            outputSizeBytes: null,
                            outputFileName: null,
                            durationMs: performance.now() - startedAt,
                            status: "failed",
                            errorMessage: item.errorMessage,
                            outputBlob: null
                        });
                    }
                })
                .finally(function () {
                    state.activeAbortController = null;
                    render();
                    runNext(idx + 1);
                });
        })(0);

        function finalizeRun() {
            var completedItems = state.queue.filter(function (q) {
                return q.status === "completed" && q.outputBlob instanceof Blob;
            });

            var zipPromise = Promise.resolve();
            if (isBatchMode() && completedItems.length >= 2 && window.JestaZipBuilder && typeof window.JestaZipBuilder.createZipBlob === "function") {
                var zipEntries = completedItems.map(function (q) {
                    return { name: q.outputFileName, blob: q.outputBlob };
                });
                zipPromise = window.JestaZipBuilder.createZipBlob(zipEntries).then(function (zipBlob) {
                    revokeBatchZip();
                    state.batchZip = {
                        url: URL.createObjectURL(zipBlob),
                        fileName: "jestaconverter-" + completedItems.length + "-" + getCategoryConfig().plural + ".zip",
                        count: completedItems.length
                    };
                }).catch(function () {
                    revokeBatchZip();
                });
            }

            zipPromise.finally(function () {
                state.isConverting = false;
                state.convertingIndex = 0;
                state.convertingTotal = 0;
                state.convertingFileName = "";
                state.batchCompletedRun = true;
                render();
            });
        }
    }

    function handleCancelAll() {
        state.batchCancelAllRequested = true;
        if (state.activeAbortController) {
            state.activeAbortController.abort();
        }
    }

    function handleCancelSingleItem(itemId) {
        var active = state.queue.find(function (q) { return q.id === itemId && q.status === "converting"; });
        if (active && state.activeAbortController) {
            // Abort only the active worker; do NOT set batchCancelAllRequested so the queue continues.
            state.activeAbortController.abort();
        }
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

        revokeItemAllUrls(state.queue[idx]);
        state.queue.splice(idx, 1);
        revokeBatchZip();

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

    function switchCategory(nextCategory) {
        if (isBusy() || !caps.getCategory(nextCategory) || state.category === nextCategory) {
            return;
        }
        revokeAllQueueUrls();
        state.category = nextCategory;
        state.queue = [];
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
        els.fileInput.value = "";
        els.fileInput.accept = getCategoryConfig().accept;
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
        state.compatibleTargets = [];
        state.selectedTarget = null;
        resetUtilitiesForCurrentQueue();
        state.batchCompletedRun = false;
        state.errorMessage = null;
        state.errorHint = null;
        state.infoNotice = null;
        els.fileInput.value = "";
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

    function createSvgIcon(pathMarkup, color) {
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("width", "16");
        svg.setAttribute("height", "16");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");
        if (color) {
            svg.style.color = color;
        }
        svg.innerHTML = pathMarkup;
        return svg;
    }

    function renderCategoryHeader() {
        var cfg = getCategoryConfig();
        if (els.pageTitle) {
            els.pageTitle.textContent = cfg.title;
        }
        var busy = isBusy();
        var categoryTabs = [
            { el: els.tabImage, category: "image" },
            { el: els.tabSpreadsheet, category: "spreadsheet" },
            { el: els.tabDocument, category: "document" },
            { el: els.tabAudio, category: "audio" },
            { el: els.tabVideo, category: "video" }
        ];
        var activeTab = null;
        categoryTabs.forEach(function (entry) {
            if (!entry.el) {
                return;
            }
            var isActive = state.category === entry.category;
            entry.el.classList.toggle("jc-category-tab-active", isActive);
            entry.el.setAttribute("aria-selected", String(isActive));
            entry.el.setAttribute("aria-controls", "jc-workspace-panel");
            entry.el.tabIndex = isActive ? 0 : -1;
            entry.el.disabled = busy;
            if (isActive) {
                activeTab = entry.el;
            }
        });
        if (els.workspacePanel && activeTab && activeTab.id) {
            els.workspacePanel.setAttribute("aria-labelledby", activeTab.id);
        }
        if (els.fileInput && els.fileInput.accept !== cfg.accept) {
            els.fileInput.accept = cfg.accept;
        }
    }

    function renderHeaderPills(stats, delta) {
        var cfg = getCategoryConfig();
        if (els.headerPill) {
            els.headerPill.className = "jc-pill jc-mono";
            if (isBatchMode() && state.selectedTarget) {
                els.headerPill.classList.add("jc-pill-cobalt");
                els.headerPill.textContent = stats.totalCount + " " + cfg.plural + " → " + state.selectedTarget.displayName;
            } else if (getSingleItem() && state.selectedTarget) {
                els.headerPill.classList.add("jc-pill-cobalt");
                els.headerPill.textContent = getSingleItem().format.displayName + " → " + state.selectedTarget.displayName;
            } else if (state.preferredTarget) {
                els.headerPill.classList.add("jc-pill-cobalt");
                els.headerPill.textContent = "Target: " + state.preferredTarget.displayName + " · Add " + cfg.plural;
            } else {
                els.headerPill.classList.add("jc-pill-neutral");
                els.headerPill.textContent = cfg.targetFormats.length + " formats · Max " + (cfg.maxFileSizeLabel || MAX_FILE_SIZE_LABEL);
            }
        }

        if (els.deltaPill) {
            if (stats.completedCount > 0 && delta) {
                els.deltaPill.hidden = false;
                els.deltaPill.className = "jc-pill jc-mono " + (delta.isReduction ? "jc-pill-emerald" : "jc-pill-neutral");
                els.deltaPill.textContent = delta.badgeLabel;
            } else {
                els.deltaPill.hidden = true;
            }
        }
    }

    function renderTablePreview(single) {
        if (!els.previewTable || !els.tableCaption || !single) {
            return;
        }
        var rows = single.previewRows || [];
        var shownRows = rows.length;
        var totalRows = single.rowCount || 0;
        var totalCols = single.columnCount || 0;
        var sheetSuffix = single.activeSheet ? " · Sheet: " + single.activeSheet : "";
        els.tableCaption.textContent = shownRows < totalRows
            ? "Previewing first " + shownRows + " of " + totalRows.toLocaleString() + " rows · " + totalCols + " cols" + sheetSuffix
            : totalRows.toLocaleString() + " rows · " + totalCols + " cols" + sheetSuffix;

        els.previewTable.innerHTML = "";
        if (rows.length === 0) {
            var emptyTr = document.createElement("tr");
            var emptyTd = document.createElement("td");
            emptyTd.textContent = "No tabular rows found in this file.";
            emptyTr.appendChild(emptyTd);
            els.previewTable.appendChild(emptyTr);
            return;
        }

        var thead = document.createElement("thead");
        var headTr = document.createElement("tr");
        var headerRow = rows[0];
        for (var c = 0; c < headerRow.length; c++) {
            var th = document.createElement("th");
            th.textContent = headerRow[c] === "" ? "Col " + (c + 1) : headerRow[c];
            th.title = th.textContent;
            headTr.appendChild(th);
        }
        thead.appendChild(headTr);
        els.previewTable.appendChild(thead);

        var tbody = document.createElement("tbody");
        for (var r = 1; r < rows.length; r++) {
            var tr = document.createElement("tr");
            var row = rows[r];
            for (var k = 0; k < row.length; k++) {
                var td = document.createElement("td");
                td.textContent = row[k];
                td.title = row[k];
                tr.appendChild(td);
            }
            tbody.appendChild(tr);
        }
        els.previewTable.appendChild(tbody);
    }

    function renderDocPreview(single) {
        if (!els.docPreview || !els.docCaption || !single) {
            return;
        }
        if (single.format.id === "pdf") {
            els.docCaption.textContent = "PDF · " + (single.pageCount || 1) + ((single.pageCount || 1) === 1 ? " page" : " pages");
            els.docPreview.textContent = (single.previewText || "PDF ready to render to page images.") +
                "\n\nSelect PNG or JPEG on the right to render every page locally in your browser.";
        } else {
            var wc = single.wordCount != null ? (single.wordCount.toLocaleString() + " words") : "";
            els.docCaption.textContent = single.format.displayName + (wc ? " · " + wc : "") + " · Text preview";
            els.docPreview.textContent = single.previewText || "(Empty document)";
        }
    }

    function renderAudioPreview(single) {
        if (!els.audioStage || !els.audioPlayer || !single) {
            return;
        }
        var isVideoSource = single.mediaKind === "video";
        if (els.audioBadge) {
            els.audioBadge.textContent = isVideoSource ? (single.format.displayName + " · EXTRACT AUDIO") : single.format.displayName;
        }
        if (els.audioTitle) {
            els.audioTitle.textContent = single.name;
            els.audioTitle.title = single.name;
        }
        if (els.audioSub) {
            var durPart = single.mediaDurationSec ? (" · " + formatMediaDuration(single.mediaDurationSec)) : "";
            els.audioSub.textContent = formatBytes(single.size) + durPart + (isVideoSource ? " · Audio track will be extracted" : "");
        }
        if (single.previewUrl && els.audioPlayer.src !== single.previewUrl) {
            els.audioPlayer.src = single.previewUrl;
        }
    }

    function renderQueueList() {
        if (!els.queueList) {
            return;
        }
        els.queueList.innerHTML = "";
        var busy = isBusy();

        state.queue.forEach(function (item) {
            var row = document.createElement("div");
            row.className = "jc-queue-item jc-queue-" + item.status;
            row.setAttribute("role", "listitem");

            var thumb = document.createElement("div");
            thumb.className = "jc-queue-thumb" + (item.previewUrl ? " jc-checkerboard-subtle" : "");
            if (item.previewUrl) {
                var img = document.createElement("img");
                img.src = item.previewUrl;
                img.alt = "";
                img.decoding = "async";
                img.onerror = function () {
                    thumb.innerHTML = "";
                    var fallback = document.createElement("span");
                    fallback.className = "jc-mono jc-queue-thumb-badge";
                    fallback.textContent = item.format.displayName;
                    thumb.appendChild(fallback);
                };
                thumb.appendChild(img);
            } else {
                var badgeSpan = document.createElement("span");
                badgeSpan.className = "jc-mono jc-queue-thumb-badge";
                badgeSpan.textContent = item.format.displayName;
                thumb.appendChild(badgeSpan);
            }

            var info = document.createElement("div");
            info.className = "jc-queue-info";

            var nameEl = document.createElement("div");
            nameEl.className = "jc-queue-name jc-truncate";
            nameEl.textContent = item.name;
            nameEl.title = item.name;
            info.appendChild(nameEl);

            var metaEl = document.createElement("div");
            metaEl.className = "jc-queue-meta jc-mono";
            var metaParts = [
                item.format.displayName,
                formatBytes(item.size)
            ];
            if (isSpreadsheetCategory()) {
                metaParts.push((item.rowCount || 0) + "×" + (item.columnCount || 0) + " cells");
            } else if (isDocumentCategory()) {
                if (item.pageCount) {
                    metaParts.push(item.pageCount + (item.pageCount === 1 ? " page" : " pages"));
                } else if (item.wordCount != null) {
                    metaParts.push(item.wordCount.toLocaleString() + " words");
                }
            } else if (item.width && item.height) {
                metaParts.push(item.width + "×" + item.height);
            }
            if (item.status === "completed" && item.outputSizeBytes != null) {
                var itemDelta = computeDelta(item.size, item.outputSizeBytes);
                metaParts.push("→ " + formatBytes(item.outputSizeBytes) + (itemDelta ? " (" + itemDelta.badgeLabel + ")" : ""));
            }
            metaEl.textContent = metaParts.join(" · ");
            info.appendChild(metaEl);

            if ((item.status === "failed" || item.status === "skipped") && item.errorMessage) {
                var errEl = document.createElement("div");
                errEl.className = "jc-queue-error";
                errEl.textContent = item.errorMessage;
                info.appendChild(errEl);
            }

            var right = document.createElement("div");
            right.className = "jc-queue-right";

            var badge = document.createElement("span");
            badge.className = "jc-queue-badge jc-mono";
            if (item.status === "converting") {
                badge.classList.add("jc-queue-badge-cobalt");
                badge.textContent = "Converting…";
            } else if (item.status === "completed") {
                badge.classList.add("jc-queue-badge-emerald");
                badge.textContent = "Done";
            } else if (item.status === "skipped") {
                badge.classList.add("jc-queue-badge-amber");
                badge.textContent = "Skipped";
            } else if (item.status === "cancelled") {
                badge.classList.add("jc-queue-badge-amber");
                badge.textContent = "Cancelled";
            } else if (item.status === "failed") {
                badge.classList.add("jc-queue-badge-danger");
                badge.textContent = "Failed";
            } else {
                badge.textContent = "Queued";
            }
            right.appendChild(badge);

            if (item.status === "converting") {
                var cancelItemBtn = document.createElement("button");
                cancelItemBtn.type = "button";
                cancelItemBtn.className = "jc-queue-action-btn jc-queue-action-danger";
                cancelItemBtn.textContent = "Cancel";
                cancelItemBtn.setAttribute("aria-label", "Cancel " + item.name);
                cancelItemBtn.addEventListener("click", function () {
                    handleCancelSingleItem(item.id);
                });
                right.appendChild(cancelItemBtn);
            } else if (item.status === "completed" && item.outputUrl) {
                var dlLink = document.createElement("a");
                dlLink.className = "jc-queue-action-btn jc-queue-action-download";
                dlLink.href = item.outputUrl;
                dlLink.download = item.outputFileName || item.name;
                dlLink.textContent = "Save";
                dlLink.setAttribute("aria-label", "Download " + (item.outputFileName || item.name));
                right.appendChild(dlLink);
            }

            if (!busy) {
                var removeBtn = document.createElement("button");
                removeBtn.type = "button";
                removeBtn.className = "jc-queue-action-btn";
                removeBtn.textContent = "×";
                removeBtn.title = "Remove from queue";
                removeBtn.setAttribute("aria-label", "Remove " + item.name);
                removeBtn.addEventListener("click", function () {
                    handleRemoveItem(item.id);
                });
                right.appendChild(removeBtn);
            }

            row.appendChild(thumb);
            row.appendChild(info);
            row.appendChild(right);
            els.queueList.appendChild(row);
        });
    }

    function renderQueueTable() {
        var tbody = document.getElementById("jc-queue-tbody");
        if (!tbody) {
            return;
        }
        tbody.innerHTML = "";
        var busy = isBusy();

        if (!state.queue || state.queue.length === 0) {
            var emptyTr = document.createElement("tr");
            emptyTr.className = "jc-queue-empty-row";
            var emptyTd = document.createElement("td");
            emptyTd.colSpan = 5;
            emptyTd.textContent = "No files queued yet — drop files above to add straight to the queue.";
            emptyTr.appendChild(emptyTd);
            tbody.appendChild(emptyTr);
            return;
        }

        state.queue.forEach(function (item) {
            var tr = document.createElement("tr");

            var nameTd = document.createElement("td");
            nameTd.className = "jc-mono";
            nameTd.textContent = item.name;
            nameTd.title = item.name;
            if (item.status === "failed" && item.errorMessage) {
                var errDiv = document.createElement("div");
                errDiv.className = "jc-queue-row-error";
                errDiv.textContent = item.errorMessage;
                nameTd.appendChild(errDiv);
            }
            tr.appendChild(nameTd);

            var fmtTd = document.createElement("td");
            fmtTd.className = "jc-mono";
            fmtTd.textContent = item.format ? item.format.displayName : "—";
            tr.appendChild(fmtTd);

            var sizeTd = document.createElement("td");
            sizeTd.className = "jc-mono";
            if (item.status === "completed" && item.outputSizeBytes != null) {
                sizeTd.textContent = formatBytes(item.size) + " → " + formatBytes(item.outputSizeBytes);
            } else {
                sizeTd.textContent = formatBytes(item.size);
            }
            tr.appendChild(sizeTd);

            var statusTd = document.createElement("td");
            var pill = document.createElement("span");
            pill.className = "jc-pill jc-mono";
            if (item.status === "converting") {
                pill.classList.add("jc-pill-cobalt");
                pill.textContent = "Converting…";
            } else if (item.status === "completed") {
                pill.classList.add("jc-pill-emerald");
                pill.textContent = "Done";
            } else if (item.status === "failed") {
                pill.classList.add("jc-pill-danger");
                pill.textContent = "Failed";
                if (item.errorMessage) {
                    pill.title = item.errorMessage;
                }
            } else if (item.status === "skipped" || item.status === "cancelled") {
                pill.classList.add("jc-pill-amber");
                pill.textContent = item.status === "skipped" ? "Skipped" : "Cancelled";
            } else {
                pill.classList.add("jc-pill-neutral");
                pill.textContent = "Ready";
            }
            statusTd.appendChild(pill);
            tr.appendChild(statusTd);

            var actTd = document.createElement("td");
            actTd.className = "jc-queue-col-action";
            var actWrap = document.createElement("div");
            actWrap.className = "jc-queue-cell-actions";

            if (item.status === "converting") {
                var cancelBtn = document.createElement("button");
                cancelBtn.type = "button";
                cancelBtn.className = "jc-queue-action-btn jc-queue-action-danger";
                cancelBtn.textContent = "Cancel";
                cancelBtn.setAttribute("aria-label", "Cancel " + item.name);
                cancelBtn.addEventListener("click", function () {
                    handleCancelSingleItem(item.id);
                });
                actWrap.appendChild(cancelBtn);
            } else if (item.status === "completed" && item.outputUrl) {
                var saveLink = document.createElement("a");
                saveLink.className = "jc-queue-action-btn jc-queue-action-download";
                saveLink.href = item.outputUrl;
                saveLink.download = item.outputFileName || item.name;
                saveLink.textContent = "Save";
                saveLink.setAttribute("aria-label", "Download " + (item.outputFileName || item.name));
                actWrap.appendChild(saveLink);
            }

            if (!busy) {
                var rmBtn = document.createElement("button");
                rmBtn.type = "button";
                rmBtn.className = "jc-queue-action-btn";
                rmBtn.textContent = "×";
                rmBtn.title = "Remove from queue";
                rmBtn.setAttribute("aria-label", "Remove " + item.name);
                rmBtn.addEventListener("click", function () {
                    handleRemoveItem(item.id);
                });
                actWrap.appendChild(rmBtn);
            }

            actTd.appendChild(actWrap);
            tr.appendChild(actTd);
            tbody.appendChild(tr);
        });
    }

    function renderDropWell(stats) {
        var cfg = getCategoryConfig();
        var isSheet = isSpreadsheetCategory();
        var isDoc = isDocumentCategory();
        var isAudio = isAudioCategory();
        var isVideo = isVideoCategory();
        var single = getSingleItem();
        var singleIsDocImage = Boolean(isDoc && single && (single.format.id === "png" || single.format.id === "jpeg"));
        var batch = isBatchMode();
        var staged = hasStagedFiles();
        var busy = isBusy();

        els.fileInput.disabled = busy;
        if (els.clearBtn) els.clearBtn.disabled = busy;
        if (els.replaceBtn) els.replaceBtn.setAttribute("aria-disabled", busy ? "true" : "false");

        if (els.sourceLabel) {
            els.sourceLabel.textContent = cfg.label || cfg.sourceLabel;
            els.sourceLabel.hidden = false;
        }
        if (els.sourceFilenameWrap) els.sourceFilenameWrap.hidden = !staged;
        if (els.byteVerifiedNote) els.byteVerifiedNote.hidden = staged;
        if (els.replaceBtn) els.replaceBtn.hidden = !staged;
        if (els.clearBtn) els.clearBtn.hidden = !staged;

        if (batch) {
            if (els.sourceFilename) {
                els.sourceFilename.textContent = stats.totalCount + " " + cfg.plural + " in batch queue";
                els.sourceFilename.title = stats.totalCount + " " + cfg.plural + " staged";
            }
            if (els.replaceBtn) els.replaceBtn.textContent = "Add files";
            if (els.clearBtn) els.clearBtn.textContent = "Clear all";
        } else if (single) {
            if (els.sourceFilename) {
                els.sourceFilename.textContent = single.name;
                els.sourceFilename.title = single.name;
            }
            if (els.replaceBtn) els.replaceBtn.textContent = "Add more";
            if (els.clearBtn) els.clearBtn.textContent = "Clear";
        }

        els.dropWell.classList.add("jc-checkerboard-subtle");
        els.dropWell.classList.remove("jc-checkerboard", "jc-well-batch");
        els.dropWell.classList.toggle("jc-well-idle", !staged);
        els.dropWell.classList.toggle("jc-drag-active", state.dragDepth > 0 && !busy);

        els.wellValidating.hidden = !state.isValidating;
        if (state.isValidating && els.validatingHeading && els.validatingSub) {
            if (!isSheet && !isDoc && !isAudio && !isVideo && state.engineStatus === "loading") {
                els.validatingHeading.textContent = "Preparing local engine…";
                els.validatingSub.textContent = "Loading the WebAssembly image codec (cached locally after first load).";
            } else if (state.validatingTotal > 1) {
                els.validatingHeading.textContent = "Inspecting " + cfg.singular + " " + state.validatingIndex + " of " + state.validatingTotal + "…";
                els.validatingSub.textContent = (isSheet || isDoc || isAudio || isVideo)
                    ? "Verifying file signature and metadata locally."
                    : "Verifying file signatures and dimensions locally.";
            } else {
                els.validatingHeading.textContent = "Inspecting file bytes…";
                els.validatingSub.textContent = isSheet
                    ? "Checking file size and parsing spreadsheet structure locally."
                    : (isDoc ? "Checking file signature and reading document locally." : ((isAudio || isVideo) ? "Checking media signature locally." : "Checking file size and verifying image signature locally."));
            }
        }

        // Queue-first mode: keep compact drop well ready and route every staged file straight into the scrollable queue table
        els.proofStage.hidden = true;
        if (els.tableStage) {
            els.tableStage.hidden = true;
        }
        if (els.docStage) {
            els.docStage.hidden = true;
        }
        if (els.audioStage) {
            els.audioStage.hidden = true;
        }
        if (els.videoStage) {
            els.videoStage.hidden = true;
        }
        if (els.batchStage) {
            els.batchStage.hidden = true;
        }
        els.wellEmpty.hidden = state.isValidating;
        els.dropScrim.hidden = !(staged && state.dragDepth > 0 && !busy);
        if (els.dropScrimLabel) {
            els.dropScrimLabel.textContent = "Drop " + cfg.plural + " to add to queue";
        }

        els.dropHeading.textContent = state.dragDepth > 0
            ? "Release to add files to queue"
            : "Drag & drop files";

        if (els.idleChip) {
            els.idleChip.textContent = isAudio ? "Choose audio or video" : ("Choose " + cfg.plural);
        }
        if (els.idleTypePill) {
            var typeLabel = cfg.id === "audio"
                ? "Audio"
                : (cfg.singular ? cfg.singular.charAt(0).toUpperCase() + cfg.singular.slice(1) : cfg.label);
            els.idleTypePill.textContent = typeLabel;
        }
        if (els.idleLimitPill && cfg.maxFileBytes) {
            els.idleLimitPill.textContent = Math.round(cfg.maxFileBytes / (1024 * 1024)) + " MB";
        }

        if (els.proofImg && els.proofImg.tagName === "IMG") {
            els.proofImg.removeAttribute("src");
            els.proofImg.alt = "";
        }
        renderQueueTable();

        if (single && isSheet && !state.isValidating) {
            renderTablePreview(single);
        }

        if (single && isDoc && !singleIsDocImage && !state.isValidating) {
            renderDocPreview(single);
        }

        if (single && isAudio && !state.isValidating) {
            renderAudioPreview(single);
        }

        if (batch && !state.isValidating) {
            renderQueueList();
        }

        // Metadata strip
        if (batch) {
            els.metaKFile.textContent = "Queue";
            els.metaFile.textContent = stats.totalCount + " " + cfg.plural;
            els.metaFile.title = stats.totalCount + " " + cfg.plural;
            els.metaFile.className = "jc-meta-v jc-truncate jc-mono";

            els.metaKSignature.textContent = "Source formats";
            els.metaSignature.textContent = stats.formatNames.join(", ");
            els.metaSignature.className = "jc-meta-v jc-mono jc-meta-emerald";

            els.metaKSize.textContent = "Total source";
            els.metaSize.textContent = formatBytes(stats.totalSourceBytes);
            els.metaSize.className = "jc-meta-v jc-mono";

            els.metaKDimensions.textContent = "Completed";
            els.metaDimensions.textContent = stats.completedCount + " / " + stats.totalCount;
            els.metaDimensions.className = "jc-meta-v jc-mono";
        } else if (single) {
            els.metaKFile.textContent = "File";
            els.metaFile.textContent = single.name;
            els.metaFile.title = single.name;
            els.metaFile.className = "jc-meta-v jc-truncate jc-mono";

            els.metaKSignature.textContent = (isSheet || isDoc || isAudio) ? "Format" : "Byte signature";
            els.metaSignature.textContent = single.format.displayName + " (Verified)";
            els.metaSignature.className = "jc-meta-v jc-mono jc-meta-emerald";

            els.metaKSize.textContent = "Original size";
            els.metaSize.textContent = formatBytes(single.size);
            els.metaSize.className = "jc-meta-v jc-mono";

            if (isSheet) {
                els.metaKDimensions.textContent = "Rows × Cols";
                els.metaDimensions.textContent = single.rowCount.toLocaleString() + " × " + single.columnCount.toLocaleString();
            } else if (isDoc) {
                els.metaKDimensions.textContent = single.pageCount ? "Pages" : "Words";
                els.metaDimensions.textContent = single.pageCount
                    ? (single.pageCount + (single.pageCount === 1 ? " page" : " pages"))
                    : (single.wordCount != null ? single.wordCount.toLocaleString() : "—");
            } else if (isAudio) {
                els.metaKDimensions.textContent = "Duration";
                els.metaDimensions.textContent = formatMediaDuration(single.mediaDurationSec);
            } else if (isVideo) {
                els.metaKDimensions.textContent = single.width && single.height ? "Resolution" : "Duration";
                els.metaDimensions.textContent = single.width && single.height
                    ? (single.width + "×" + single.height + (single.mediaDurationSec ? (" · " + formatMediaDuration(single.mediaDurationSec)) : ""))
                    : formatMediaDuration(single.mediaDurationSec);
            } else {
                els.metaKDimensions.textContent = "Dimensions";
                els.metaDimensions.textContent = formatDimensions(single.width, single.height);
            }
            els.metaDimensions.className = "jc-meta-v jc-mono";
        } else {
            els.metaKFile.textContent = "File";
            els.metaFile.textContent = "No file staged";
            els.metaFile.title = "";
            els.metaFile.className = "jc-meta-v jc-truncate jc-meta-muted";

            els.metaKSignature.textContent = (isSheet || isDoc || isAudio) ? "Format" : "Byte signature";
            els.metaSignature.textContent = "—";
            els.metaSignature.className = "jc-meta-v jc-mono jc-meta-muted";

            els.metaKSize.textContent = "Original size";
            els.metaSize.textContent = "—";
            els.metaSize.className = "jc-meta-v jc-mono jc-meta-muted";

            els.metaKDimensions.textContent = isSheet ? "Rows × Cols" : (isDoc ? "Length" : (isAudio ? "Duration" : "Dimensions"));
            els.metaDimensions.textContent = "—";
            els.metaDimensions.className = "jc-meta-v jc-mono jc-meta-muted";
        }
    }

    function renderFormatSelector() {
        els.formatList.innerHTML = "";
        var staged = hasStagedFiles();
        var single = getSingleItem();

        var cfg = getCategoryConfig();

        // Keep the same rich target cards whether or not files are staged. With an
        // empty queue every category format is offered for pre-selection; once a file
        // is staged the list narrows to formats compatible with that source.
        var targets = staged ? state.compatibleTargets : cfg.targetFormats;
        var activeTarget = staged ? state.selectedTarget : state.preferredTarget;

        els.formatIntro.hidden = staged;
        if (!staged) {
            els.formatIntro.textContent = "Pick a target format, then add a source file.";
        }
        els.formatCount.hidden = false;
        els.formatCount.textContent = targets.length + (staged ? " available" : " formats");
        if (els.keepFormatBtn) {
            var showKeepBtn = Boolean(!isSpreadsheetCategory() && single && isLossyFormat(single.format) && !shouldIncludeSourceFormat());
            els.keepFormatBtn.hidden = !showKeepBtn;
            if (showKeepBtn) {
                els.keepFormatBtn.textContent = "Optimize " + single.format.displayName;
                els.keepFormatBtn.disabled = isBusy();
            }
        }
        els.formatList.setAttribute("role", "radiogroup");

        var primaryTargets = [];
        var overflowTargets = [];
        if (cfg.id === "image") {
            var defaultImageOrder = ["png", "jpeg", "webp", "avif"];
            defaultImageOrder.forEach(function (id) {
                for (var t = 0; t < targets.length; t++) {
                    if (targets[t].id === id) {
                        primaryTargets.push(targets[t]);
                        break;
                    }
                }
            });
            targets.forEach(function (fmt) {
                if (defaultImageOrder.indexOf(fmt.id) === -1) {
                    overflowTargets.push(fmt);
                }
            });
        } else if (targets.length > 4) {
            primaryTargets = targets.slice(0, 4);
            overflowTargets = targets.slice(4);
        } else {
            primaryTargets = targets.slice();
        }

        var orderedTargets = primaryTargets.concat(overflowTargets);
        var selectedIndex = -1;
        for (var i = 0; i < orderedTargets.length; i++) {
            if (activeTarget && orderedTargets[i].id === activeTarget.id) {
                selectedIndex = i;
                break;
            }
        }
        var tabStopIndex = selectedIndex >= 0 ? selectedIndex : 0;
        var busy = isBusy();

        function formatShortDesc(format) {
            if (single && format.id === single.format.id) {
                return "Keep format";
            }
            var raw = String(format.detail || "");
            var sep = raw.indexOf("·");
            return sep >= 0 ? raw.slice(sep + 1).trim() : raw;
        }

        function createFormatButton(format, index, onAfterSelect) {
            var isSelected = index === selectedIndex;
            var btn = document.createElement("button");
            btn.type = "button";
            btn.setAttribute("role", "radio");
            btn.setAttribute("aria-checked", String(isSelected));
            btn.tabIndex = index === tabStopIndex ? 0 : -1;
            btn.disabled = busy;
            btn.className = "jc-format-option jc-format-radio" + (isSelected ? " jc-format-selected" : "");

            var textWrap = document.createElement("span");
            textWrap.className = "jc-format-row-text";

            var name = document.createElement("span");
            name.className = "jc-format-radio-name";
            name.textContent = format.displayName;

            var detail = document.createElement("span");
            detail.className = "jc-format-radio-detail";
            detail.textContent = formatShortDesc(format);

            textWrap.appendChild(name);
            textWrap.appendChild(detail);

            var dot = document.createElement("span");
            dot.className = "jc-format-row-dot";
            dot.setAttribute("aria-hidden", "true");

            btn.appendChild(textWrap);
            btn.appendChild(dot);

            btn.addEventListener("click", function () {
                if (onAfterSelect) {
                    onAfterSelect();
                }
                handleTargetSelected(format);
            });

            btn.addEventListener("keydown", function (event) {
                if (isBusy() || orderedTargets.length === 0) {
                    return;
                }
                var nextIndex = -1;
                if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                    nextIndex = (index + 1) % orderedTargets.length;
                } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                    nextIndex = (index - 1 + orderedTargets.length) % orderedTargets.length;
                } else if (event.key === "Home") {
                    nextIndex = 0;
                } else if (event.key === "End") {
                    nextIndex = orderedTargets.length - 1;
                }
                if (nextIndex >= 0) {
                    event.preventDefault();
                    handleTargetSelected(orderedTargets[nextIndex]);
                    var buttons = els.formatList.querySelectorAll('[role="radio"]');
                    if (buttons[nextIndex]) {
                        var parentDetails = buttons[nextIndex].closest("details.jc-format-more");
                        if (parentDetails && !parentDetails.open) {
                            parentDetails.open = true;
                        }
                        buttons[nextIndex].focus();
                    }
                }
            });

            return btn;
        }

        primaryTargets.forEach(function (format, idx) {
            els.formatList.appendChild(createFormatButton(format, idx));
        });

        if (overflowTargets.length > 0) {
            var selectedOverflow = null;
            for (var k = 0; k < overflowTargets.length; k++) {
                if (activeTarget && overflowTargets[k].id === activeTarget.id) {
                    selectedOverflow = overflowTargets[k];
                    break;
                }
            }

            var details = document.createElement("details");
            details.className = "jc-format-more" + (selectedOverflow ? " jc-format-more-selected" : "");

            var summary = document.createElement("summary");
            var labelSpan = document.createElement("span");
            labelSpan.className = "jc-format-more-label";
            labelSpan.textContent = selectedOverflow ? ("More · " + selectedOverflow.displayName) : "More";

            var metaSpan = document.createElement("span");
            metaSpan.className = "jc-format-more-meta";
            metaSpan.textContent = overflowTargets.length + (overflowTargets.length === 1 ? " format ▾" : " formats ▾");

            summary.appendChild(labelSpan);
            summary.appendChild(metaSpan);
            details.appendChild(summary);

            var menu = document.createElement("div");
            menu.className = "jc-format-more-menu";
            overflowTargets.forEach(function (format, offset) {
                var globalIndex = primaryTargets.length + offset;
                menu.appendChild(createFormatButton(format, globalIndex, function () {
                    details.open = false;
                }));
            });
            details.appendChild(menu);
            els.formatList.appendChild(details);
        }
    }

    function renderUtilities() {
        if (!els.utilitiesSection) {
            return;
        }
        var staged = hasStagedFiles();
        var single = getSingleItem();
        var batch = isBatchMode();
        var busy = isBusy();

        els.utilitiesSection.hidden = !staged || isSpreadsheetCategory() || isDocumentCategory() || isMediaCategory();
        if (!staged || isSpreadsheetCategory() || isDocumentCategory() || isMediaCategory()) {
            return;
        }

        if (els.utilitiesResetBtn) {
            els.utilitiesResetBtn.hidden = !hasCustomUtilities();
            els.utilitiesResetBtn.disabled = busy;
        }

        var showQuality = isLossyFormat(state.selectedTarget);
        if (els.qualityGroup) {
            els.qualityGroup.hidden = !showQuality;
        }
        if (showQuality && els.qualitySlider && els.qualityValue) {
            els.qualitySlider.value = String(state.utilities.quality);
            els.qualitySlider.disabled = busy;
            els.qualityValue.textContent = state.utilities.quality + "%";
        }

        if (els.resizeToggle) {
            els.resizeToggle.checked = state.utilities.resizeEnabled;
            els.resizeToggle.disabled = busy;
        }
        if (els.resizeHint) {
            els.resizeHint.textContent = batch
                ? "Leave one side blank to scale each image proportionally"
                : "Original: " + formatDimensions(single.width, single.height);
        }
        if (els.resizeControls) {
            els.resizeControls.hidden = !state.utilities.resizeEnabled;
        }
        if (els.resizeWidth) {
            if (document.activeElement !== els.resizeWidth) {
                els.resizeWidth.value = state.utilities.resizeWidth;
            }
            els.resizeWidth.placeholder = batch ? "Auto" : "";
            els.resizeWidth.disabled = busy;
        }
        if (els.resizeHeight) {
            if (document.activeElement !== els.resizeHeight) {
                els.resizeHeight.value = state.utilities.resizeHeight;
            }
            els.resizeHeight.placeholder = batch ? "Auto" : "";
            els.resizeHeight.disabled = busy;
        }
        if (els.resizeLockBtn) {
            var locked = batch ? false : state.utilities.lockAspectRatio;
            els.resizeLockBtn.disabled = busy || batch;
            els.resizeLockBtn.classList.toggle("jc-lock-active", locked);
            els.resizeLockBtn.setAttribute("aria-pressed", String(locked));
            els.resizeLockBtn.setAttribute("aria-label", locked ? "Unlock aspect ratio" : "Lock aspect ratio");
            els.resizeLockBtn.title = batch
                ? "Leave one side blank to keep each image's aspect ratio"
                : (locked ? "Aspect ratio locked" : "Aspect ratio unlocked");
            if (els.lockIconLocked) {
                els.lockIconLocked.hidden = !locked;
            }
            if (els.lockIconUnlocked) {
                els.lockIconUnlocked.hidden = locked;
            }
        }
        if (els.resizeError) {
            var resizeErr = getResizeValidationError();
            els.resizeError.hidden = !resizeErr;
            els.resizeError.textContent = resizeErr || "";
        }

        if (els.stripMetadataToggle) {
            els.stripMetadataToggle.checked = state.utilities.stripMetadata;
            els.stripMetadataToggle.disabled = busy;
        }
    }

    function renderSpreadsheetOptions() {
        if (!els.spreadsheetOptions) {
            return;
        }
        var staged = hasStagedFiles();
        var single = getSingleItem();
        var busy = isBusy();

        if (!staged || !isSpreadsheetCategory()) {
            els.spreadsheetOptions.hidden = true;
            return;
        }

        var hasMultiSheet = Boolean(single && single.sheets && single.sheets.length > 1);
        var isTargetJson = Boolean(state.selectedTarget && state.selectedTarget.id === "json");
        var isTargetXlsx = Boolean(state.selectedTarget && state.selectedTarget.id === "xlsx");

        var showSection = hasMultiSheet || isTargetJson || isTargetXlsx;
        els.spreadsheetOptions.hidden = !showSection;
        if (!showSection) {
            return;
        }

        if (els.sheetGroup && els.sheetSelect) {
            els.sheetGroup.hidden = !hasMultiSheet;
            if (hasMultiSheet) {
                var currentKey = single.sheets.join("\u0000");
                if (els.sheetSelect.dataset.sheetsKey !== currentKey) {
                    els.sheetSelect.innerHTML = "";
                    single.sheets.forEach(function (name) {
                        var opt = document.createElement("option");
                        opt.value = name;
                        opt.textContent = name;
                        els.sheetSelect.appendChild(opt);
                    });
                    els.sheetSelect.dataset.sheetsKey = currentKey;
                }
                els.sheetSelect.value = state.spreadsheetOptions.sheetName || single.activeSheet || single.sheets[0];
                els.sheetSelect.disabled = busy;
            }
        }

        if (els.jsonOptionsGroup) {
            els.jsonOptionsGroup.hidden = !isTargetJson;
            if (els.jsonHeadersToggle) {
                els.jsonHeadersToggle.checked = state.spreadsheetOptions.firstRowHeaders;
                els.jsonHeadersToggle.disabled = busy;
            }
            if (els.jsonPrettyToggle) {
                els.jsonPrettyToggle.checked = state.spreadsheetOptions.prettyJson;
                els.jsonPrettyToggle.disabled = busy;
            }
        }

        if (els.xlsxOptionsGroup) {
            els.xlsxOptionsGroup.hidden = !isTargetXlsx;
            if (els.xlsxSheetName) {
                if (document.activeElement !== els.xlsxSheetName) {
                    els.xlsxSheetName.value = state.spreadsheetOptions.outputSheetName;
                }
                els.xlsxSheetName.disabled = busy;
            }
        }
    }

    function renderDocumentOptions() {
        if (!els.documentOptions) {
            return;
        }
        var staged = hasStagedFiles();
        var busy = isBusy();

        if (!staged || !isDocumentCategory() || !state.selectedTarget) {
            els.documentOptions.hidden = true;
            return;
        }

        var isTargetPdf = state.selectedTarget.id === "pdf";
        var isPdfToImg = (state.selectedTarget.id === "png" || state.selectedTarget.id === "jpeg") &&
            state.queue.some(function (q) { return q.format.id === "pdf"; });

        var showSection = isTargetPdf || isPdfToImg;
        els.documentOptions.hidden = !showSection;
        if (!showSection) {
            return;
        }

        if (els.docPageSizeGroup && els.docPageSize) {
            els.docPageSizeGroup.hidden = !isTargetPdf;
            if (isTargetPdf) {
                var hasImageSource = state.queue.some(function (q) {
                    return q.format.id === "png" || q.format.id === "jpeg";
                });
                var fitOption = els.docPageSize.querySelector('option[value="fit"]');
                if (fitOption) {
                    fitOption.hidden = !hasImageSource;
                }
                if (!hasImageSource && state.documentOptions.pageSize === "fit") {
                    state.documentOptions.pageSize = "a4";
                }
                els.docPageSize.value = state.documentOptions.pageSize;
                els.docPageSize.disabled = busy;
            }
        }

        if (els.pdfScaleGroup && els.pdfScale) {
            els.pdfScaleGroup.hidden = !isPdfToImg;
            if (isPdfToImg) {
                els.pdfScale.value = String(state.documentOptions.pdfScale);
                els.pdfScale.disabled = busy;
            }
        }
    }

    function renderAudioOptions() {
        if (!els.audioOptions) {
            return;
        }
        var staged = hasStagedFiles();
        var busy = isBusy();

        if (!staged || !isAudioCategory() || !state.selectedTarget) {
            els.audioOptions.hidden = true;
            return;
        }

        els.audioOptions.hidden = false;
        var isLossyAudio = Boolean(state.selectedTarget && state.selectedTarget.lossy);
        if (els.audioBitrateGroup && els.audioBitrate) {
            els.audioBitrateGroup.hidden = !isLossyAudio;
            if (isLossyAudio) {
                els.audioBitrate.value = String(state.audioOptions.bitrateKbps);
                els.audioBitrate.disabled = busy;
            }
        }
        if (els.audioSampleRate) {
            els.audioSampleRate.value = state.audioOptions.sampleRate || "";
            els.audioSampleRate.disabled = busy;
        }
    }

    function renderVideoOptions() {
        if (!els.videoOptions) {
            return;
        }
        var staged = hasStagedFiles();
        var busy = isBusy();

        if (!staged || !isVideoCategory() || !state.selectedTarget) {
            els.videoOptions.hidden = true;
            return;
        }

        els.videoOptions.hidden = false;
        var isGifTarget = state.selectedTarget.id === "gif";
        if (els.videoEncodeGroup) {
            els.videoEncodeGroup.hidden = isGifTarget;
            if (!isGifTarget) {
                if (els.videoCrf) {
                    els.videoCrf.value = String(state.videoOptions.crf);
                    els.videoCrf.disabled = busy;
                }
                if (els.videoResolution) {
                    els.videoResolution.value = state.videoOptions.maxHeight || "";
                    els.videoResolution.disabled = busy;
                }
                if (els.videoMute) {
                    els.videoMute.checked = state.videoOptions.muteAudio;
                    els.videoMute.disabled = busy;
                }
            }
        }
        if (els.videoGifGroup) {
            els.videoGifGroup.hidden = !isGifTarget;
            if (isGifTarget) {
                if (els.gifFps) {
                    els.gifFps.value = String(state.videoOptions.gifFps);
                    els.gifFps.disabled = busy;
                }
                if (els.gifWidth) {
                    els.gifWidth.value = String(state.videoOptions.gifWidth);
                    els.gifWidth.disabled = busy;
                }
            }
        }
    }

    function renderComparisonAndStatus(stats, delta) {
        var staged = hasStagedFiles();
        var single = getSingleItem();
        var batch = isBatchMode();
        var hasCompleted = stats.completedCount > 0;

        els.sourceSizeLabel.textContent = batch
            ? "Source (" + stats.totalCount + " files)"
            : (single ? "Source " + single.format.displayName : "Source");
        els.sourceSizeValue.textContent = staged
            ? formatBytes(hasCompleted && batch ? stats.completedSourceBytes : stats.totalSourceBytes)
            : "—";
        els.sourceSizeValue.className = "jc-size-value" + (staged ? "" : " jc-meta-muted");

        els.outputSizeLabel.textContent = state.selectedTarget ? "Output " + state.selectedTarget.displayName : "Output";
        els.outputSizeLabel.className = "jc-size-label" + (hasCompleted && delta && delta.isReduction ? " jc-meta-emerald" : "");

        if (hasCompleted) {
            els.outputSizeValue.textContent = formatBytes(stats.completedOutputBytes);
            els.outputSizeValue.className = "jc-size-value" + (delta && delta.isReduction ? " jc-meta-emerald" : "");
        } else if (state.isConverting) {
            els.outputSizeValue.textContent = "…";
            els.outputSizeValue.className = "jc-size-value jc-meta-muted";
        } else {
            els.outputSizeValue.textContent = "—";
            els.outputSizeValue.className = "jc-size-value jc-meta-muted";
        }

        if (hasCompleted && delta) {
            els.meterFill.style.width = delta.barPercent + "%";
            els.meterFill.style.backgroundColor = delta.isReduction
                ? "var(--jc-emerald)"
                : delta.isIncrease
                    ? "var(--jc-amber)"
                    : "var(--jc-cobalt)";
            var dur = formatDuration(stats.totalDurationMs);
            var resizedPrefix = (single && single.outputWidth && single.outputHeight &&
                (single.outputWidth !== single.width || single.outputHeight !== single.height))
                ? formatDimensions(single.outputWidth, single.outputHeight) + " · "
                : "";
            els.meterDetail.textContent = resizedPrefix + delta.detailText + (dur ? " · Converted in " + dur : "");
        } else if (state.isConverting) {
            if (isMediaCategory() && state.mediaEngineStatus === "loading") {
                els.meterFill.style.width = "0%";
                els.meterDetail.textContent = "Loading local FFmpeg engine (~31 MB, cached offline after first load)…";
            } else if (isMediaCategory() && typeof state.mediaProgress === "number" && state.mediaProgress > 0) {
                els.meterFill.style.width = state.mediaProgress + "%";
                els.meterFill.style.backgroundColor = "var(--jc-cobalt)";
                els.meterDetail.textContent = (batch ? ("Transcoding " + state.convertingIndex + " of " + state.convertingTotal + " · ") : "Transcoding locally · ") + state.mediaProgress + "%";
            } else {
                els.meterFill.style.width = "0%";
                els.meterDetail.textContent = batch
                    ? "Converting " + state.convertingIndex + " of " + state.convertingTotal + " locally…"
                    : "Encoding output file locally…";
            }
        } else if (staged) {
            els.meterFill.style.width = "0%";
            els.meterDetail.textContent = "Output size appears once conversion completes.";
        } else {
            els.meterFill.style.width = "0%";
            els.meterDetail.textContent = "Original files are never modified or uploaded.";
        }

        // Status region
        els.statusRegion.innerHTML = "";
        if (state.errorMessage) {
            var errCard = document.createElement("div");
            errCard.className = "jc-status-card jc-status-card-danger";
            errCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'));
            var textWrap = document.createElement("div");
            textWrap.className = "jc-min-w-0";
            var title = document.createElement("div");
            title.className = "jc-status-title";
            title.textContent = state.errorMessage;
            textWrap.appendChild(title);
            if (state.errorHint) {
                var hint = document.createElement("div");
                hint.className = "jc-status-hint";
                hint.textContent = state.errorHint;
                textWrap.appendChild(hint);
            }
            errCard.appendChild(textWrap);
            els.statusRegion.appendChild(errCard);
        } else if (state.isConverting) {
            var convCard = document.createElement("div");
            convCard.className = "jc-status-card jc-status-card-cobalt";
            var convRow = document.createElement("div");
            convRow.className = "jc-status-card-cobalt-row";
            convRow.appendChild(createSvgIcon('<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'));
            var convSpan = document.createElement("span");
            if (state.engineStatus === "loading") {
                convSpan.textContent = "Preparing local engine…";
            } else if (batch) {
                convSpan.textContent = "Converting " + state.convertingIndex + " of " + state.convertingTotal + "…";
            } else {
                convSpan.textContent = "Converting " + single.format.displayName + " to " + state.selectedTarget.displayName + "…";
            }
            convRow.appendChild(convSpan);
            var bar = document.createElement("div");
            bar.className = "jc-progress-bar";
            convCard.appendChild(convRow);
            convCard.appendChild(bar);
            els.statusRegion.appendChild(convCard);
        } else if (state.isValidating) {
            var valCard = document.createElement("div");
            valCard.className = "jc-status-card jc-status-card-cobalt";
            var valRow = document.createElement("div");
            valRow.className = "jc-status-card-cobalt-row";
            valRow.appendChild(createSvgIcon('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'));
            var valSpan = document.createElement("span");
            valSpan.textContent = state.engineStatus === "loading"
                ? "Preparing local engine…"
                : (state.validatingTotal > 1
                    ? "Verifying file " + state.validatingIndex + " of " + state.validatingTotal + "…"
                    : "Verifying file signature…");
            valRow.appendChild(valSpan);
            var valBar = document.createElement("div");
            valBar.className = "jc-progress-bar";
            valCard.appendChild(valRow);
            valCard.appendChild(valBar);
            els.statusRegion.appendChild(valCard);
        } else if (state.batchCompletedRun && !hasCompleted && stats.cancelledCount > 0) {
            var cancelCard = document.createElement("div");
            cancelCard.className = "jc-status-card jc-status-card-amber";
            cancelCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>'));
            var cancelText = document.createElement("span");
            cancelText.textContent = "Conversion cancelled. Ready to convert again.";
            cancelCard.appendChild(cancelText);
            els.statusRegion.appendChild(cancelCard);
        } else if (hasCompleted) {
            var doneCard = document.createElement("div");
            doneCard.className = "jc-status-card jc-status-card-emerald";
            doneCard.appendChild(createSvgIcon('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'));
            var doneText = document.createElement("span");
            if (batch) {
                var summaryParts = [stats.completedCount + " of " + stats.totalCount + " converted locally"];
                if (stats.skippedCount > 0) {
                    summaryParts.push(stats.skippedCount + " skipped");
                }
                if (stats.cancelledCount > 0) {
                    summaryParts.push(stats.cancelledCount + " cancelled");
                }
                if (stats.failedCount > 0) {
                    summaryParts.push(stats.failedCount + " failed");
                }
                doneText.textContent = summaryParts.join(" · ");
            } else {
                doneText.textContent = "Ready to save · Converted locally in your browser";
            }
            doneCard.appendChild(doneText);
            els.statusRegion.appendChild(doneCard);
        } else if (state.infoNotice) {
            var infoCard = document.createElement("div");
            infoCard.className = "jc-status-card jc-status-card-amber";
            infoCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'));
            var infoText = document.createElement("span");
            infoText.textContent = state.infoNotice;
            infoCard.appendChild(infoText);
            els.statusRegion.appendChild(infoCard);
        } else if (staged && state.selectedTarget) {
            var sameFmtNoOp = Boolean(single && isSameFormatSingle() && !hasActiveTransformForItem(single, state.selectedTarget));
            var readyLine = document.createElement("div");
            readyLine.className = "jc-status-inline";
            readyLine.appendChild(createSvgIcon(
                sameFmtNoOp
                    ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'
                    : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
                sameFmtNoOp ? "var(--jc-amber)" : "var(--jc-emerald)"
            ));
            var readySpan = document.createElement("span");
            if (batch) {
                readySpan.textContent = stats.totalCount + " " + getCategoryConfig().plural + " verified · Ready to convert to " + state.selectedTarget.displayName;
            } else if (sameFmtNoOp) {
                readySpan.textContent = "Adjust dimensions or enable metadata stripping to optimize " + state.selectedTarget.displayName + " in place.";
            } else if (isSameFormatSingle()) {
                readySpan.textContent = "Verified " + single.format.displayName + " · Ready to optimize in place";
            } else {
                readySpan.textContent = "Verified " + single.format.displayName + " · Ready to convert to " + state.selectedTarget.displayName;
            }
            readyLine.appendChild(readySpan);
            els.statusRegion.appendChild(readyLine);
        } else if (state.retryFileName) {
            var retryLine = document.createElement("div");
            retryLine.className = "jc-status-inline";
            retryLine.appendChild(createSvgIcon('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>', "var(--jc-cobalt)"));
            var retrySpan = document.createElement("span");
            retrySpan.appendChild(document.createTextNode("Select "));
            var strongFile = document.createElement("strong");
            strongFile.className = "jc-mono";
            strongFile.textContent = state.retryFileName;
            retrySpan.appendChild(strongFile);
            retrySpan.appendChild(document.createTextNode(
                " again to retry converting" + (state.preferredTarget ? " to " + state.preferredTarget.displayName : "") + "."
            ));
            retryLine.appendChild(retrySpan);
            els.statusRegion.appendChild(retryLine);
        } else if (state.preferredTarget) {
            var prefLine = document.createElement("div");
            prefLine.className = "jc-status-inline";
            prefLine.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>', "var(--jc-cobalt)"));
            var prefSpan = document.createElement("span");
            prefSpan.appendChild(document.createTextNode("Target "));
            var strongFmt = document.createElement("strong");
            strongFmt.textContent = state.preferredTarget.displayName;
            prefSpan.appendChild(strongFmt);
            prefSpan.appendChild(document.createTextNode(" pre-selected · Add one or more source " + getCategoryConfig().plural + "."));
            prefLine.appendChild(prefSpan);
            els.statusRegion.appendChild(prefLine);
        } else {
            var idleLine = document.createElement("div");
            idleLine.className = "jc-status-inline jc-status-inline-muted";
            idleLine.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'));
            var idleSpan = document.createElement("span");
            idleSpan.textContent = "Awaiting one or more " + getCategoryConfig().singular + " files.";
            idleLine.appendChild(idleSpan);
            els.statusRegion.appendChild(idleLine);
        }
    }

    function renderActions(stats) {
        var busy = isBusy();
        var batch = isBatchMode();
        var single = getSingleItem();
        var hasCompleted = stats.completedCount > 0;

        els.cancelBtn.hidden = !busy;
        els.completedActions.hidden = busy || !hasCompleted;
        els.convertBtn.hidden = busy || hasCompleted;

        if (busy) {
            els.cancelBtnLabel.textContent = state.isValidating
                ? "Cancel validation"
                : (batch ? "Cancel all" : "Cancel conversion");
        } else if (hasCompleted) {
            if (batch && state.batchZip && state.batchZip.url) {
                els.downloadLink.href = state.batchZip.url;
                els.downloadLink.download = state.batchZip.fileName;
                els.downloadLabel.textContent = state.batchZip.isCombinedPdf
                    ? ("Download " + state.batchZip.fileName)
                    : ("Download all as ZIP (" + state.batchZip.count + ")");
            } else {
                var firstDone = state.queue.find(function (q) { return q.status === "completed" && q.outputUrl; });
                if (firstDone) {
                    els.downloadLink.href = firstDone.outputUrl;
                    els.downloadLink.download = firstDone.outputFileName;
                    els.downloadLabel.textContent = "Download " + firstDone.outputFileName;
                }
            }
            els.convertAnotherBtn.textContent = batch ? "New batch" : "Convert another";
        } else {
            var canConvert = Boolean(
                hasStagedFiles() &&
                state.selectedTarget &&
                !getResizeValidationError() &&
                (batch || !isSameFormatSingle() || hasActiveTransformForItem(single, state.selectedTarget))
            );
            var cfg = getCategoryConfig();
            els.convertBtn.disabled = !canConvert;
            if (isDocumentCategory() && batch && isAllStagedDocImages() && state.selectedTarget && state.selectedTarget.id === "pdf") {
                els.convertBtnLabel.textContent = "Combine " + stats.totalCount + " images into PDF";
            } else if (batch && state.selectedTarget) {
                els.convertBtnLabel.textContent = "Convert " + stats.totalCount + " " + cfg.plural + " to " + state.selectedTarget.displayName;
            } else if (single && state.selectedTarget) {
                els.convertBtnLabel.textContent = isSameFormatSingle()
                    ? "Optimize " + state.selectedTarget.displayName
                    : "Convert to " + state.selectedTarget.displayName;
            } else if (state.preferredTarget) {
                els.convertBtnLabel.textContent = "Convert to " + state.preferredTarget.displayName;
            } else {
                els.convertBtnLabel.textContent = "Convert " + cfg.singular;
            }
        }
    }

    function render() {
        var stats = getBatchStats();
        var delta = stats.completedCount > 0
            ? computeDelta(stats.completedSourceBytes, stats.completedOutputBytes)
            : null;

        renderCategoryHeader();
        renderHeaderPills(stats, delta);
        renderDropWell(stats);
        renderFormatSelector();
        renderUtilities();
        renderSpreadsheetOptions();
        renderDocumentOptions();
        renderAudioOptions();
        renderVideoOptions();
        renderOptionsEmptyState();
        renderComparisonAndStatus(stats, delta);
        renderActions(stats);
    }

    function renderOptionsEmptyState() {
        if (!els.optionsEmpty) {
            return;
        }
        var sections = [
            els.utilitiesSection,
            els.spreadsheetOptions,
            els.documentOptions,
            els.audioOptions,
            els.videoOptions
        ];
        var allHidden = sections.every(function (section) {
            return !section || section.hidden;
        });
        els.optionsEmpty.hidden = !allHidden;
    }

    function initFromQuery() {
        var params = new URLSearchParams(window.location.search);
        var categoryParam = (params.get("category") || "").trim().toLowerCase();
        var targetParam = params.get("target") || params.get("to");
        var retryParam = params.get("retry");

        if (categoryParam && caps.getCategory(categoryParam)) {
            state.category = categoryParam;
        }
        var matchedTarget = findFormatAcrossAllCategories(targetParam);
        if (matchedTarget) {
            state.category = matchedTarget.category;
            state.preferredTarget = matchedTarget.format;
        } else {
            state.preferredTarget = null;
        }
        state.retryFileName = retryParam && retryParam.trim() ? retryParam.trim() : null;
    }

    function bindEvents() {
        var inspTabFormat = document.getElementById("jc-insp-tab-format");
        var inspTabOptions = document.getElementById("jc-insp-tab-options");
        var inspPanelFormat = document.getElementById("jc-insp-panel-format");
        var inspPanelOptions = document.getElementById("jc-insp-panel-options");
        if (inspTabFormat && inspTabOptions && inspPanelFormat && inspPanelOptions) {
            var inspectorTabs = [inspTabFormat, inspTabOptions];
            var inspectorOrder = ["format", "options"];
            var inspectorPanelIds = {
                format: "jc-insp-panel-format",
                options: "jc-insp-panel-options"
            };
            function setInspectorTab(tab, focusTab) {
                var isFormat = tab === "format";
                inspTabFormat.classList.toggle("active", isFormat);
                inspTabFormat.setAttribute("aria-selected", String(isFormat));
                inspTabFormat.setAttribute("aria-controls", inspectorPanelIds.format);
                inspTabFormat.tabIndex = isFormat ? 0 : -1;
                inspTabOptions.classList.toggle("active", !isFormat);
                inspTabOptions.setAttribute("aria-selected", String(!isFormat));
                inspTabOptions.setAttribute("aria-controls", inspectorPanelIds.options);
                inspTabOptions.tabIndex = isFormat ? -1 : 0;
                inspPanelFormat.hidden = !isFormat;
                inspPanelFormat.setAttribute("role", "tabpanel");
                inspPanelFormat.setAttribute("aria-labelledby", "jc-insp-tab-format");
                inspPanelOptions.hidden = isFormat;
                inspPanelOptions.setAttribute("role", "tabpanel");
                inspPanelOptions.setAttribute("aria-labelledby", "jc-insp-tab-options");
                if (focusTab) {
                    (isFormat ? inspTabFormat : inspTabOptions).focus();
                }
            }
            function onInspectorKeydown(event) {
                var current = event.currentTarget === inspTabOptions ? "options" : "format";
                var idx = inspectorOrder.indexOf(current);
                var nextIdx = -1;
                if (event.key === "ArrowRight") {
                    nextIdx = (idx + 1) % inspectorOrder.length;
                } else if (event.key === "ArrowLeft") {
                    nextIdx = (idx - 1 + inspectorOrder.length) % inspectorOrder.length;
                } else if (event.key === "Home") {
                    nextIdx = 0;
                } else if (event.key === "End") {
                    nextIdx = inspectorOrder.length - 1;
                }
                if (nextIdx < 0) {
                    return;
                }
                event.preventDefault();
                setInspectorTab(inspectorOrder[nextIdx], true);
            }
            setInspectorTab("format");
            inspectorTabs.forEach(function (tabEl) {
                tabEl.addEventListener("keydown", onInspectorKeydown);
            });
            inspTabFormat.addEventListener("click", function () { setInspectorTab("format"); });
            inspTabOptions.addEventListener("click", function () { setInspectorTab("options"); });
        }

        els.fileInput.addEventListener("change", function (event) {
            state.dragDepth = 0;
            var files = event.target.files;
            if (files && files.length > 0) {
                handleFilesSelected(files);
            }
        });

        els.dropWell.addEventListener("dragenter", function (event) {
            event.preventDefault();
            if (isBusy()) {
                return;
            }
            state.dragDepth++;
            renderDropWell(getBatchStats());
        });

        els.dropWell.addEventListener("dragover", function (event) {
            event.preventDefault();
            if (!isBusy() && state.dragDepth === 0) {
                state.dragDepth = 1;
                renderDropWell(getBatchStats());
            }
        });

        els.dropWell.addEventListener("dragleave", function (event) {
            event.preventDefault();
            state.dragDepth = Math.max(0, state.dragDepth - 1);
            renderDropWell(getBatchStats());
        });

        els.dropWell.addEventListener("drop", function (event) {
            event.preventDefault();
            state.dragDepth = 0;
            renderDropWell(getBatchStats());
            if (isBusy()) {
                return;
            }
            var dt = event.dataTransfer;
            if (dt && dt.files && dt.files.length > 0) {
                handleFilesSelected(dt.files);
            }
        });

        if (els.clearBtn) els.clearBtn.addEventListener("click", handleClear);
        els.convertBtn.addEventListener("click", handleConvert);
        els.cancelBtn.addEventListener("click", handleCancelAll);
        els.otherFormatBtn.addEventListener("click", handleConvertOtherFormat);
        els.convertAnotherBtn.addEventListener("click", handleClear);

        if (els.keepFormatBtn) {
            els.keepFormatBtn.addEventListener("click", function () {
                var single = getSingleItem();
                if (isBusy() || !single) {
                    return;
                }
                state.utilities.keepSourceFormat = true;
                syncTargetsForUtilities();
                state.selectedTarget = single.format;
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.utilitiesResetBtn) {
            els.utilitiesResetBtn.addEventListener("click", function () {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                resetUtilitiesForCurrentQueue();
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.qualitySlider) {
            els.qualitySlider.addEventListener("input", function (event) {
                if (isBusy()) {
                    return;
                }
                var val = Math.min(100, Math.max(10, parseInt(event.target.value, 10) || DEFAULT_QUALITY));
                state.utilities.quality = val;
                if (els.qualityValue) {
                    els.qualityValue.textContent = val + "%";
                }
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.resizeToggle) {
            els.resizeToggle.addEventListener("change", function (event) {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.resizeEnabled = Boolean(event.target.checked);
                var single = getSingleItem();
                if (state.utilities.resizeEnabled && single && (!state.utilities.resizeWidth || !state.utilities.resizeHeight)) {
                    state.utilities.resizeWidth = String(single.width);
                    state.utilities.resizeHeight = String(single.height);
                }
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.resizeWidth) {
            els.resizeWidth.addEventListener("input", function (event) {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.resizeWidth = event.target.value;
                var single = getSingleItem();
                if (single && state.utilities.lockAspectRatio && single.width > 0) {
                    var parsedW = parsePositiveInt(state.utilities.resizeWidth);
                    if (parsedW) {
                        var computedH = Math.max(1, Math.round((parsedW * single.height) / single.width));
                        state.utilities.resizeHeight = String(computedH);
                        if (els.resizeHeight) {
                            els.resizeHeight.value = state.utilities.resizeHeight;
                        }
                    }
                }
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.resizeHeight) {
            els.resizeHeight.addEventListener("input", function (event) {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.resizeHeight = event.target.value;
                var single = getSingleItem();
                if (single && state.utilities.lockAspectRatio && single.height > 0) {
                    var parsedH = parsePositiveInt(state.utilities.resizeHeight);
                    if (parsedH) {
                        var computedW = Math.max(1, Math.round((parsedH * single.width) / single.height));
                        state.utilities.resizeWidth = String(computedW);
                        if (els.resizeWidth) {
                            els.resizeWidth.value = state.utilities.resizeWidth;
                        }
                    }
                }
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.resizeLockBtn) {
            els.resizeLockBtn.addEventListener("click", function () {
                var single = getSingleItem();
                if (isBusy() || !single) {
                    return;
                }
                state.utilities.lockAspectRatio = !state.utilities.lockAspectRatio;
                if (state.utilities.lockAspectRatio && single.width > 0) {
                    var parsedW = parsePositiveInt(state.utilities.resizeWidth);
                    if (parsedW) {
                        var computedH = Math.max(1, Math.round((parsedW * single.height) / single.width));
                        state.utilities.resizeHeight = String(computedH);
                        if (els.resizeHeight) {
                            els.resizeHeight.value = state.utilities.resizeHeight;
                        }
                    }
                }
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.stripMetadataToggle) {
            els.stripMetadataToggle.addEventListener("change", function (event) {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.stripMetadata = Boolean(event.target.checked);
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.categoryTabs) {
            var categoryOrder = ["image", "spreadsheet", "document", "audio", "video"];
            var categoryTabEls = [els.tabImage, els.tabSpreadsheet, els.tabDocument, els.tabAudio, els.tabVideo];
            els.categoryTabs.addEventListener("keydown", function (event) {
                var currentEl = event.target && event.target.getAttribute ? event.target : null;
                var currentCategory = currentEl ? currentEl.getAttribute("data-category") : null;
                var idx = categoryOrder.indexOf(currentCategory);
                if (idx < 0) {
                    return;
                }
                var nextIdx = -1;
                if (event.key === "ArrowRight") {
                    nextIdx = (idx + 1) % categoryOrder.length;
                } else if (event.key === "ArrowLeft") {
                    nextIdx = (idx - 1 + categoryOrder.length) % categoryOrder.length;
                } else if (event.key === "Home") {
                    nextIdx = 0;
                } else if (event.key === "End") {
                    nextIdx = categoryOrder.length - 1;
                }
                if (nextIdx < 0) {
                    return;
                }
                event.preventDefault();
                var nextTab = categoryTabEls[nextIdx];
                if (nextTab) {
                    nextTab.focus();
                }
                switchCategory(categoryOrder[nextIdx]);
            });
        }

        if (els.tabImage) {
            els.tabImage.addEventListener("click", function () {
                switchCategory("image");
            });
        }

        if (els.tabSpreadsheet) {
            els.tabSpreadsheet.addEventListener("click", function () {
                switchCategory("spreadsheet");
            });
        }

        if (els.tabDocument) {
            els.tabDocument.addEventListener("click", function () {
                switchCategory("document");
            });
        }

        if (els.tabAudio) {
            els.tabAudio.addEventListener("click", function () {
                switchCategory("audio");
            });
        }

        if (els.tabVideo) {
            els.tabVideo.addEventListener("click", function () {
                switchCategory("video");
            });
        }

        if (els.videoCrf) {
            els.videoCrf.addEventListener("change", function (event) {
                if (isBusy()) return;
                var val = parseInt(event.target.value, 10);
                state.videoOptions.crf = isFinite(val) ? val : 24;
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.videoResolution) {
            els.videoResolution.addEventListener("change", function (event) {
                if (isBusy()) return;
                state.videoOptions.maxHeight = event.target.value || "";
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.videoMute) {
            els.videoMute.addEventListener("change", function (event) {
                if (isBusy()) return;
                state.videoOptions.muteAudio = Boolean(event.target.checked);
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.gifFps) {
            els.gifFps.addEventListener("change", function (event) {
                if (isBusy()) return;
                var val = parseInt(event.target.value, 10);
                state.videoOptions.gifFps = isFinite(val) ? val : 12;
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.gifWidth) {
            els.gifWidth.addEventListener("change", function (event) {
                if (isBusy()) return;
                var val = parseInt(event.target.value, 10);
                state.videoOptions.gifWidth = isFinite(val) ? val : 480;
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.videoPlayer) {
            els.videoPlayer.addEventListener("loadedmetadata", function () {
                var single = getSingleItem();
                if (single && isVideoCategory()) {
                    if (isFinite(els.videoPlayer.duration)) {
                        single.mediaDurationSec = els.videoPlayer.duration;
                    }
                    if (els.videoPlayer.videoWidth && els.videoPlayer.videoHeight) {
                        single.width = els.videoPlayer.videoWidth;
                        single.height = els.videoPlayer.videoHeight;
                    }
                    renderDropWell(getBatchStats());
                }
            });
        }

        if (els.audioBitrate) {
            els.audioBitrate.addEventListener("change", function (event) {
                if (isBusy()) {
                    return;
                }
                var val = parseInt(event.target.value, 10);
                state.audioOptions.bitrateKbps = isFinite(val) ? val : 192;
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.audioSampleRate) {
            els.audioSampleRate.addEventListener("change", function (event) {
                if (isBusy()) {
                    return;
                }
                state.audioOptions.sampleRate = event.target.value || "";
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.audioPlayer) {
            els.audioPlayer.addEventListener("loadedmetadata", function () {
                var single = getSingleItem();
                if (single && isAudioCategory() && isFinite(els.audioPlayer.duration)) {
                    single.mediaDurationSec = els.audioPlayer.duration;
                    renderDropWell(getBatchStats());
                }
            });
        }

        if (els.docPageSize) {
            els.docPageSize.addEventListener("change", function (event) {
                if (isBusy()) {
                    return;
                }
                state.documentOptions.pageSize = event.target.value || "a4";
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.pdfScale) {
            els.pdfScale.addEventListener("change", function (event) {
                if (isBusy()) {
                    return;
                }
                var parsed = Number(event.target.value);
                state.documentOptions.pdfScale = isFinite(parsed) ? parsed : 2;
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.sheetSelect) {
            els.sheetSelect.addEventListener("change", function (event) {
                handleSheetChange(event.target.value);
            });
        }

        if (els.jsonHeadersToggle) {
            els.jsonHeadersToggle.addEventListener("change", function (event) {
                if (isBusy()) {
                    return;
                }
                state.spreadsheetOptions.firstRowHeaders = Boolean(event.target.checked);
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.jsonPrettyToggle) {
            els.jsonPrettyToggle.addEventListener("change", function (event) {
                if (isBusy()) {
                    return;
                }
                state.spreadsheetOptions.prettyJson = Boolean(event.target.checked);
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.xlsxSheetName) {
            els.xlsxSheetName.addEventListener("input", function (event) {
                if (isBusy()) {
                    return;
                }
                state.spreadsheetOptions.outputSheetName = event.target.value;
                clearLastResultOnOptionChange();
            });
        }

        if (els.proofImg && els.proofImg.tagName === "IMG") {
            els.proofImg.addEventListener("error", function () {
                var single = getSingleItem();
                if (single && !isSpreadsheetCategory()) {
                    els.proofImg.alt = single.format.displayName + " preview unavailable in browser (" + formatDimensions(single.width, single.height) + ")";
                }
            });
        }

        document.addEventListener("keydown", function (event) {
            if (event.key !== "Escape") {
                return;
            }
            var openDetails = document.querySelector("#jc-format-list details.jc-format-more[open]");
            if (openDetails) {
                openDetails.open = false;
                var summary = openDetails.querySelector("summary");
                if (summary) {
                    summary.focus();
                }
            }
        });

        document.addEventListener("click", function (event) {
            var openDetails = document.querySelector("#jc-format-list details.jc-format-more[open]");
            if (openDetails && !openDetails.contains(event.target)) {
                openDetails.open = false;
            }
        });

        window.addEventListener("pagehide", function () {
            revokeAllQueueUrls();
        });
    }

    function updateHistoryBadge(count) {
        if (!els.historyCount) {
            return;
        }
        var n = Number(count) || 0;
        els.historyCount.hidden = n <= 0;
        els.historyCount.textContent = String(n);
        els.historyCount.setAttribute("aria-label", n + " session conversions");
    }

    function refreshHistoryCount() {
        if (!window.JestaLocalHistory) {
            return;
        }
        window.JestaLocalHistory.getCount().then(updateHistoryBadge).catch(function () {
            updateHistoryBadge(0);
        });
    }

    function recordHistoryEntry(entry) {
        if (!window.JestaLocalHistory) {
            return;
        }
        window.JestaLocalHistory.add(entry).then(function (res) {
            if (res && typeof res.count === "number") {
                updateHistoryBadge(res.count);
            }
        }).catch(function () {
            // Non-fatal: conversion output is still directly downloadable in-page.
        });
    }

    initFromQuery();
    bindEvents();
    if (window.JestaConverterEngine && typeof window.JestaConverterEngine.onStatusChange === "function") {
        window.JestaConverterEngine.onStatusChange(function (status) {
            state.engineStatus = status;
            if (isBusy()) {
                render();
            }
        }, "image");
        window.JestaConverterEngine.onStatusChange(function (status) {
            state.mediaEngineStatus = status;
            if (isBusy() && isMediaCategory()) {
                render();
            }
        }, "audio");
    }
    if (window.JestaLocalHistory) {
        window.JestaLocalHistory.init().then(function (info) {
            if (info && typeof info.count === "number") {
                updateHistoryBadge(info.count);
            }
        }).catch(function () {
        });
        window.JestaLocalHistory.onChange(refreshHistoryCount);
    }
    render();
})();
