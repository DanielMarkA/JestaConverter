(function () {
    "use strict";

    var MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
    var MAX_FILE_SIZE_LABEL = "50 MB";
    var MAX_IMAGE_DIMENSION = 16384;
    var MAX_IMAGE_PIXELS = 100000000; // 100 MP
    var DEFAULT_QUALITY = 85;
    var LOSSY_FORMAT_IDS = { jpeg: true, webp: true };

    var FORMATS = [
        { id: "png", displayName: "PNG", extension: ".png", mimeType: "image/png", detail: ".png · Lossless" },
        { id: "jpeg", displayName: "JPEG", extension: ".jpg", mimeType: "image/jpeg", detail: ".jpg · Lossy" },
        { id: "webp", displayName: "WebP", extension: ".webp", mimeType: "image/webp", detail: ".webp · Modern" },
        { id: "bmp", displayName: "BMP", extension: ".bmp", mimeType: "image/bmp", detail: ".bmp · Uncompressed" }
    ];

    var state = {
        mobileDrawerOpen: false,
        preferredTarget: null,
        retryFileName: null,
        stagedFile: null, // { file, name, size, format, width, height, previewUrl }
        compatibleTargets: [],
        selectedTarget: null,
        utilities: {
            quality: DEFAULT_QUALITY,
            resizeEnabled: false,
            resizeWidth: "",
            resizeHeight: "",
            lockAspectRatio: true,
            stripMetadata: false,
            keepSourceFormat: false
        },
        isValidating: false,
        isConverting: false,
        engineStatus: "idle",
        lastResult: null, // { outputBlob, outputUrl, outputFileName, outputSizeBytes, outputWidth, outputHeight, durationMs, status }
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
        wellValidating: document.getElementById("jc-well-validating"),
        validatingHeading: document.getElementById("jc-validating-heading"),
        validatingSub: document.getElementById("jc-validating-sub"),
        proofStage: document.getElementById("jc-proof-stage"),
        proofImg: document.getElementById("jc-proof-img"),
        dropScrim: document.getElementById("jc-drop-scrim"),
        metaFile: document.getElementById("jc-meta-file"),
        metaSignature: document.getElementById("jc-meta-signature"),
        metaSize: document.getElementById("jc-meta-size"),
        metaDimensions: document.getElementById("jc-meta-dimensions"),
        formatCount: document.getElementById("jc-format-count"),
        keepFormatBtn: document.getElementById("jc-keep-format-btn"),
        formatIntro: document.getElementById("jc-format-intro"),
        formatList: document.getElementById("jc-format-list"),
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

    function findFormatById(id) {
        if (!id) {
            return null;
        }
        var lower = String(id).trim().toLowerCase();
        if (lower === "jpg") {
            lower = "jpeg";
        }
        for (var i = 0; i < FORMATS.length; i++) {
            if (FORMATS[i].id === lower) {
                return FORMATS[i];
            }
        }
        return null;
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
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (bytes.length >= 8 &&
            bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
            bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
            return findFormatById("png");
        }
        // JPEG: FF D8 FF
        if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
            return findFormatById("jpeg");
        }
        // WebP: RIFF....WEBP
        if (bytes.length >= 12 &&
            bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
            bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
            return findFormatById("webp");
        }
        // BMP: 42 4D ("BM")
        if (bytes[0] === 0x42 && bytes[1] === 0x4D) {
            return findFormatById("bmp");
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

    function revokeStagedPreview() {
        if (state.stagedFile && state.stagedFile.previewUrl) {
            URL.revokeObjectURL(state.stagedFile.previewUrl);
            state.stagedFile.previewUrl = null;
        }
    }

    function revokeOutputUrl() {
        if (state.lastResult && state.lastResult.outputUrl) {
            URL.revokeObjectURL(state.lastResult.outputUrl);
            state.lastResult.outputUrl = null;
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
        return Boolean(format && LOSSY_FORMAT_IDS[format.id]);
    }

    function resetUtilitiesForStaged(staged) {
        state.utilities.quality = DEFAULT_QUALITY;
        state.utilities.resizeEnabled = false;
        state.utilities.resizeWidth = staged ? String(staged.width) : "";
        state.utilities.resizeHeight = staged ? String(staged.height) : "";
        state.utilities.lockAspectRatio = true;
        state.utilities.stripMetadata = false;
        state.utilities.keepSourceFormat = false;
    }

    function shouldIncludeSourceFormat() {
        return Boolean(
            state.utilities.keepSourceFormat ||
            state.utilities.resizeEnabled ||
            state.utilities.stripMetadata
        );
    }

    function computeCompatibleTargets(staged) {
        if (!staged) {
            return [];
        }
        var includeSource = shouldIncludeSourceFormat();
        return FORMATS.filter(function (f) {
            return includeSource || f.id !== staged.format.id;
        });
    }

    function syncTargetsForUtilities() {
        if (!state.stagedFile) {
            state.compatibleTargets = [];
            state.selectedTarget = null;
            return;
        }
        state.compatibleTargets = computeCompatibleTargets(state.stagedFile);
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
        if (!state.utilities.resizeEnabled || !state.stagedFile) {
            return null;
        }
        var w = parsePositiveInt(state.utilities.resizeWidth);
        var h = parsePositiveInt(state.utilities.resizeHeight);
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

    function hasResizeChange() {
        if (!state.utilities.resizeEnabled || !state.stagedFile || getResizeValidationError()) {
            return false;
        }
        var w = parsePositiveInt(state.utilities.resizeWidth);
        var h = parsePositiveInt(state.utilities.resizeHeight);
        return Boolean(w && h && (w !== state.stagedFile.width || h !== state.stagedFile.height));
    }

    function isSameFormatSelected() {
        return Boolean(
            state.stagedFile &&
            state.selectedTarget &&
            state.stagedFile.format.id === state.selectedTarget.id
        );
    }

    function hasActiveTransform() {
        if (!state.selectedTarget) {
            return false;
        }
        return isLossyFormat(state.selectedTarget) || hasResizeChange() || state.utilities.stripMetadata;
    }

    function hasCustomUtilities() {
        return state.utilities.quality !== DEFAULT_QUALITY ||
            state.utilities.resizeEnabled ||
            state.utilities.stripMetadata ||
            state.utilities.keepSourceFormat;
    }

    function buildConvertOptions() {
        var options = {};
        if (isLossyFormat(state.selectedTarget)) {
            options.quality = state.utilities.quality;
        }
        if (hasResizeChange()) {
            options.resize = {
                width: parsePositiveInt(state.utilities.resizeWidth),
                height: parsePositiveInt(state.utilities.resizeHeight)
            };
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
        if (state.lastResult) {
            revokeOutputUrl();
            state.lastResult = null;
        }
    }

    function handleFileSelected(file) {
        if (!file || isBusy()) {
            return;
        }

        revokeOutputUrl();
        state.lastResult = null;
        state.errorMessage = null;
        state.errorHint = null;
        state.infoNotice = null;

        if (file.size <= 0) {
            state.errorMessage = "The selected file is empty.";
            state.errorHint = "Choose a non-empty image file up to " + MAX_FILE_SIZE_LABEL + ".";
            render();
            return;
        }

        if (file.size > MAX_FILE_SIZE_BYTES) {
            state.errorMessage = "The selected file exceeds the " + MAX_FILE_SIZE_LABEL + " limit.";
            state.errorHint = "Select a smaller file or compress it before staging.";
            render();
            return;
        }

        state.isValidating = true;
        state.activeAbortController = typeof AbortController === "function" ? new AbortController() : null;
        render();

        var previewUrl = URL.createObjectURL(file);
        var signal = state.activeAbortController ? state.activeAbortController.signal : undefined;
        var engine = window.JestaConverterEngine;

        var inspectPromise = (engine && typeof engine.inspect === "function")
            ? engine.inspect(file, signal).then(function (info) {
                var detected = findFormatById(info && info.formatId);
                if (!detected) {
                    throw {
                        userMessage: "Unsupported or unrecognized image format.",
                        userHint: "Choose a valid PNG, JPEG, WebP, or BMP file up to " + MAX_FILE_SIZE_LABEL + "."
                    };
                }
                return {
                    format: detected,
                    width: info.width,
                    height: info.height
                };
            })
            : readHeaderBytes(file).then(function (headerBytes) {
                var detected = detectFormatFromMagicBytes(headerBytes);
                if (!detected) {
                    throw {
                        userMessage: "Unsupported or unrecognized image format.",
                        userHint: "Choose a valid PNG, JPEG, WebP, or BMP file up to " + MAX_FILE_SIZE_LABEL + "."
                    };
                }
                return readImageDimensions(file, previewUrl).then(function (dims) {
                    return { format: detected, width: dims.width, height: dims.height };
                });
            });

        inspectPromise.then(function (inspected) {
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

            revokeStagedPreview();
            state.stagedFile = {
                file: file,
                name: file.name,
                size: file.size,
                format: inspected.format,
                width: inspected.width,
                height: inspected.height,
                previewUrl: previewUrl
            };
            resetUtilitiesForStaged(state.stagedFile);
            state.compatibleTargets = computeCompatibleTargets(state.stagedFile);
            state.selectedTarget = selectInitialTarget(state.compatibleTargets, state.preferredTarget);
        }).catch(function (err) {
            URL.revokeObjectURL(previewUrl);
            if (err && err.name === "AbortError") {
                state.errorMessage = "File validation was cancelled.";
                state.errorHint = "Choose a file again whenever you're ready.";
            } else if (err && err.userMessage) {
                state.errorMessage = err.userMessage;
                state.errorHint = err.userHint || null;
            } else {
                state.errorMessage = "The selected file could not be read as a valid image.";
                state.errorHint = "Choose a valid PNG, JPEG, WebP, or BMP file up to " + MAX_FILE_SIZE_LABEL + ".";
            }
        }).finally(function () {
            state.isValidating = false;
            state.activeAbortController = null;
            els.fileInput.value = "";
            render();
        });
    }

    function handleTargetSelected(format) {
        if (isBusy() || !format) {
            return;
        }
        state.selectedTarget = format;
        state.errorMessage = null;
        state.errorHint = null;
        state.infoNotice = null;
        if (state.lastResult) {
            revokeOutputUrl();
            state.lastResult = null;
        }
        render();
    }

    function handleConvert() {
        if (!state.stagedFile || !state.selectedTarget || isBusy()) {
            return;
        }
        if (getResizeValidationError()) {
            return;
        }
        if (isSameFormatSelected() && !hasActiveTransform()) {
            return;
        }

        var engine = window.JestaConverterEngine;
        if (!engine || typeof engine.convert !== "function") {
            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = "Local WASM conversion engine is unavailable. Reload the page and try again.";
            render();
            return;
        }

        revokeOutputUrl();
        state.lastResult = null;
        state.errorMessage = null;
        state.errorHint = null;
        state.infoNotice = null;
        state.isConverting = true;
        state.activeAbortController = typeof AbortController === "function" ? new AbortController() : null;
        render();

        var startedAt = performance.now();
        var signal = state.activeAbortController ? state.activeAbortController.signal : undefined;
        var currentStaged = state.stagedFile;
        var currentTarget = state.selectedTarget;
        var convertOptions = buildConvertOptions();

        Promise.resolve()
            .then(function () {
                return engine.convert(currentStaged, currentTarget, signal, convertOptions);
            })
            .then(function (result) {
                if (!result || !result.blob) {
                    throw new Error("Conversion did not produce output data.");
                }
                var outputUrl = URL.createObjectURL(result.blob);
                var outputWidth = Number(result.width) || currentStaged.width;
                var outputHeight = Number(result.height) || currentStaged.height;
                var isSameFmt = currentStaged.format.id === currentTarget.id;
                var outputFileName = buildOutputFileName(currentStaged.name, currentTarget, {
                    sameFormat: isSameFmt,
                    resized: outputWidth !== currentStaged.width || outputHeight !== currentStaged.height,
                    width: outputWidth,
                    height: outputHeight
                });
                var durationMs = typeof result.durationMs === "number" ? result.durationMs : (performance.now() - startedAt);
                state.lastResult = {
                    status: "completed",
                    outputBlob: result.blob,
                    outputUrl: outputUrl,
                    outputFileName: outputFileName,
                    outputSizeBytes: result.blob.size,
                    outputWidth: outputWidth,
                    outputHeight: outputHeight,
                    durationMs: durationMs
                };

                recordHistoryEntry({
                    sourceFileName: currentStaged.name,
                    sourceFormatId: currentStaged.format.id,
                    sourceFormatName: currentStaged.format.displayName,
                    targetFormatId: currentTarget.id,
                    targetFormatName: currentTarget.displayName,
                    width: outputWidth,
                    height: outputHeight,
                    sourceSizeBytes: currentStaged.size,
                    outputSizeBytes: result.blob.size,
                    outputFileName: outputFileName,
                    durationMs: durationMs,
                    status: "completed",
                    outputBlob: result.blob
                });
            })
            .catch(function (err) {
                if (err && err.name === "AbortError") {
                    state.lastResult = { status: "cancelled" };
                    recordHistoryEntry({
                        sourceFileName: currentStaged.name,
                        sourceFormatId: currentStaged.format.id,
                        sourceFormatName: currentStaged.format.displayName,
                        targetFormatId: currentTarget.id,
                        targetFormatName: currentTarget.displayName,
                        width: currentStaged.width,
                        height: currentStaged.height,
                        sourceSizeBytes: currentStaged.size,
                        outputSizeBytes: null,
                        outputFileName: null,
                        durationMs: performance.now() - startedAt,
                        status: "cancelled",
                        outputBlob: null
                    });
                } else {
                    state.errorMessage = (err && err.userMessage) || "The image could not be converted. Please try again.";
                    state.errorHint = (err && err.userHint) || "Your original file was not modified. Retry or pick another target format.";
                    recordHistoryEntry({
                        sourceFileName: currentStaged.name,
                        sourceFormatId: currentStaged.format.id,
                        sourceFormatName: currentStaged.format.displayName,
                        targetFormatId: currentTarget.id,
                        targetFormatName: currentTarget.displayName,
                        width: currentStaged.width,
                        height: currentStaged.height,
                        sourceSizeBytes: currentStaged.size,
                        outputSizeBytes: null,
                        outputFileName: null,
                        durationMs: performance.now() - startedAt,
                        status: "failed",
                        errorMessage: state.errorMessage,
                        outputBlob: null
                    });
                }
            })
            .finally(function () {
                state.isConverting = false;
                state.activeAbortController = null;
                render();
            });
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

    function handleCancel() {
        if (state.activeAbortController) {
            state.activeAbortController.abort();
        }
    }

    function handleConvertOtherFormat() {
        revokeOutputUrl();
        state.lastResult = null;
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

    function handleClear() {
        if (isBusy()) {
            return;
        }
        revokeStagedPreview();
        revokeOutputUrl();
        state.stagedFile = null;
        state.compatibleTargets = [];
        state.selectedTarget = null;
        resetUtilitiesForStaged(null);
        state.lastResult = null;
        state.errorMessage = null;
        state.errorHint = null;
        state.infoNotice = null;
        els.fileInput.value = "";
        render();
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

    function renderHeaderPills(delta) {
        els.headerPill.className = "jc-pill jc-mono";
        if (state.stagedFile && state.selectedTarget) {
            els.headerPill.classList.add("jc-pill-cobalt");
            els.headerPill.textContent = state.stagedFile.format.displayName + " → " + state.selectedTarget.displayName;
        } else if (state.preferredTarget) {
            els.headerPill.classList.add("jc-pill-cobalt");
            els.headerPill.textContent = "Target: " + state.preferredTarget.displayName + " · Add source image";
        } else {
            els.headerPill.classList.add("jc-pill-neutral");
            els.headerPill.textContent = FORMATS.length + " formats · Max " + MAX_FILE_SIZE_LABEL;
        }

        if (state.lastResult && state.lastResult.status === "completed" && delta) {
            els.deltaPill.hidden = false;
            els.deltaPill.className = "jc-pill jc-mono " + (delta.isReduction ? "jc-pill-emerald" : "jc-pill-neutral");
            els.deltaPill.textContent = delta.badgeLabel;
        } else {
            els.deltaPill.hidden = true;
        }
    }

    function renderDropWell() {
        var staged = state.stagedFile;
        var busy = isBusy();

        els.fileInput.disabled = busy;
        els.clearBtn.disabled = busy;
        els.replaceBtn.setAttribute("aria-disabled", busy ? "true" : "false");

        els.sourceLabel.hidden = Boolean(staged);
        els.sourceFilenameWrap.hidden = !staged;
        els.byteVerifiedNote.hidden = Boolean(staged);
        els.replaceBtn.hidden = !staged;
        els.clearBtn.hidden = !staged;

        if (staged) {
            els.sourceFilename.textContent = staged.name;
            els.sourceFilename.title = staged.name;
        }

        els.dropWell.classList.toggle("jc-checkerboard", Boolean(staged));
        els.dropWell.classList.toggle("jc-checkerboard-subtle", !staged);
        els.dropWell.classList.toggle("jc-well-idle", !staged);
        els.dropWell.classList.toggle("jc-drag-active", state.dragDepth > 0 && !busy);

        els.wellValidating.hidden = !state.isValidating;
        if (state.isValidating && els.validatingHeading && els.validatingSub) {
            if (state.engineStatus === "loading") {
                els.validatingHeading.textContent = "Preparing local engine…";
                els.validatingSub.textContent = "Loading the WebAssembly image codec (cached locally after first load).";
            } else {
                els.validatingHeading.textContent = "Inspecting file bytes…";
                els.validatingSub.textContent = "Checking file size and verifying image signature locally.";
            }
        }
        els.proofStage.hidden = state.isValidating || !staged;
        els.wellEmpty.hidden = state.isValidating || Boolean(staged);
        els.dropScrim.hidden = !(staged && state.dragDepth > 0 && !busy);

        els.dropHeading.textContent = state.dragDepth > 0
            ? "Release to inspect image"
            : "Drop an image here to convert";

        if (staged && !state.isValidating) {
            if (els.proofImg.src !== staged.previewUrl) {
                els.proofImg.src = staged.previewUrl;
            }
            els.proofImg.alt = "Preview of " + staged.name;
            els.proofImg.width = staged.width;
            els.proofImg.height = staged.height;
        } else {
            els.proofImg.removeAttribute("src");
            els.proofImg.alt = "";
        }

        // Metadata strip
        if (staged) {
            els.metaFile.textContent = staged.name;
            els.metaFile.title = staged.name;
            els.metaFile.className = "jc-meta-v jc-truncate jc-mono";

            els.metaSignature.textContent = staged.format.displayName + " (Verified)";
            els.metaSignature.className = "jc-meta-v jc-mono jc-meta-emerald";

            els.metaSize.textContent = formatBytes(staged.size);
            els.metaSize.className = "jc-meta-v jc-mono";

            els.metaDimensions.textContent = formatDimensions(staged.width, staged.height);
            els.metaDimensions.className = "jc-meta-v jc-mono";
        } else {
            els.metaFile.textContent = "No file staged";
            els.metaFile.title = "";
            els.metaFile.className = "jc-meta-v jc-truncate jc-meta-muted";

            els.metaSignature.textContent = "—";
            els.metaSignature.className = "jc-meta-v jc-mono jc-meta-muted";

            els.metaSize.textContent = "—";
            els.metaSize.className = "jc-meta-v jc-mono jc-meta-muted";

            els.metaDimensions.textContent = "—";
            els.metaDimensions.className = "jc-meta-v jc-mono jc-meta-muted";
        }
    }

    function renderFormatSelector() {
        els.formatList.innerHTML = "";
        var staged = state.stagedFile;

        if (!staged) {
            els.formatCount.hidden = true;
            if (els.keepFormatBtn) {
                els.keepFormatBtn.hidden = true;
            }
            els.formatIntro.hidden = false;
            els.formatList.removeAttribute("role");

            FORMATS.forEach(function (format) {
                var isPreferred = state.preferredTarget && state.preferredTarget.id === format.id;
                var row = document.createElement("div");
                row.className = "jc-format-preview-row" + (isPreferred ? " jc-format-preferred" : "");

                var left = document.createElement("span");
                left.className = "jc-format-radio-left";

                var name = document.createElement("span");
                name.className = "jc-format-name";
                name.textContent = format.displayName;
                left.appendChild(name);

                if (isPreferred) {
                    var tag = document.createElement("span");
                    tag.className = "jc-mono jc-format-preselected-tag";
                    tag.textContent = "Pre-selected";
                    left.appendChild(tag);
                }

                var detail = document.createElement("span");
                detail.className = "jc-mono jc-format-detail";
                detail.textContent = format.detail;

                row.appendChild(left);
                row.appendChild(detail);
                els.formatList.appendChild(row);
            });
            return;
        }

        els.formatIntro.hidden = true;
        els.formatCount.hidden = false;
        els.formatCount.textContent = state.compatibleTargets.length + " available";
        if (els.keepFormatBtn) {
            var showKeepBtn = isLossyFormat(staged.format) && !shouldIncludeSourceFormat();
            els.keepFormatBtn.hidden = !showKeepBtn;
            if (showKeepBtn) {
                els.keepFormatBtn.textContent = "Optimize " + staged.format.displayName;
                els.keepFormatBtn.disabled = isBusy();
            }
        }
        els.formatList.setAttribute("role", "radiogroup");

        var targets = state.compatibleTargets;
        var selectedIndex = -1;
        for (var i = 0; i < targets.length; i++) {
            if (state.selectedTarget && targets[i].id === state.selectedTarget.id) {
                selectedIndex = i;
                break;
            }
        }
        var tabStopIndex = selectedIndex >= 0 ? selectedIndex : 0;
        var busy = isBusy();

        targets.forEach(function (format, index) {
            var isSelected = index === selectedIndex;
            var btn = document.createElement("button");
            btn.type = "button";
            btn.setAttribute("role", "radio");
            btn.setAttribute("aria-checked", String(isSelected));
            btn.tabIndex = index === tabStopIndex ? 0 : -1;
            btn.disabled = busy;
            btn.className = "jc-format-option jc-format-radio" + (isSelected ? " jc-format-selected" : "");

            var left = document.createElement("span");
            left.className = "jc-format-radio-left";

            var dot = document.createElement("span");
            dot.className = "jc-radio-dot";
            dot.setAttribute("aria-hidden", "true");
            if (isSelected) {
                var inner = document.createElement("span");
                inner.className = "jc-radio-dot-inner";
                dot.appendChild(inner);
            }

            var name = document.createElement("span");
            name.className = "jc-format-radio-name";
            name.textContent = format.displayName;

            left.appendChild(dot);
            left.appendChild(name);

            var detail = document.createElement("span");
            detail.className = "jc-mono jc-format-radio-detail";
            detail.textContent = (staged && format.id === staged.format.id)
                ? format.extension + " · Keep format"
                : format.detail;

            btn.appendChild(left);
            btn.appendChild(detail);

            btn.addEventListener("click", function () {
                handleTargetSelected(format);
            });

            btn.addEventListener("keydown", function (event) {
                if (isBusy() || targets.length === 0) {
                    return;
                }
                var nextIndex = -1;
                if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                    nextIndex = (index + 1) % targets.length;
                } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                    nextIndex = (index - 1 + targets.length) % targets.length;
                } else if (event.key === "Home") {
                    nextIndex = 0;
                } else if (event.key === "End") {
                    nextIndex = targets.length - 1;
                }
                if (nextIndex >= 0) {
                    event.preventDefault();
                    handleTargetSelected(targets[nextIndex]);
                    var buttons = els.formatList.querySelectorAll('[role="radio"]');
                    if (buttons[nextIndex]) {
                        buttons[nextIndex].focus();
                    }
                }
            });

            els.formatList.appendChild(btn);
        });
    }

    function renderUtilities() {
        if (!els.utilitiesSection) {
            return;
        }
        var staged = state.stagedFile;
        var busy = isBusy();

        els.utilitiesSection.hidden = !staged;
        if (!staged) {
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
            els.resizeHint.textContent = "Original: " + formatDimensions(staged.width, staged.height);
        }
        if (els.resizeControls) {
            els.resizeControls.hidden = !state.utilities.resizeEnabled;
        }
        if (els.resizeWidth) {
            if (document.activeElement !== els.resizeWidth) {
                els.resizeWidth.value = state.utilities.resizeWidth;
            }
            els.resizeWidth.disabled = busy;
        }
        if (els.resizeHeight) {
            if (document.activeElement !== els.resizeHeight) {
                els.resizeHeight.value = state.utilities.resizeHeight;
            }
            els.resizeHeight.disabled = busy;
        }
        if (els.resizeLockBtn) {
            var locked = state.utilities.lockAspectRatio;
            els.resizeLockBtn.disabled = busy;
            els.resizeLockBtn.classList.toggle("jc-lock-active", locked);
            els.resizeLockBtn.setAttribute("aria-pressed", String(locked));
            els.resizeLockBtn.title = locked ? "Aspect ratio locked" : "Aspect ratio unlocked";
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

    function renderComparisonAndStatus(delta) {
        var staged = state.stagedFile;
        var hasCompleted = Boolean(state.lastResult && state.lastResult.status === "completed");

        els.sourceSizeLabel.textContent = staged ? "Source " + staged.format.displayName : "Source";
        els.sourceSizeValue.textContent = staged ? formatBytes(staged.size) : "—";
        els.sourceSizeValue.className = "jc-size-value" + (staged ? "" : " jc-meta-muted");

        els.outputSizeLabel.textContent = state.selectedTarget ? "Output " + state.selectedTarget.displayName : "Output";
        els.outputSizeLabel.className = "jc-size-label" + (hasCompleted && delta && delta.isReduction ? " jc-meta-emerald" : "");

        if (hasCompleted) {
            els.outputSizeValue.textContent = formatBytes(state.lastResult.outputSizeBytes);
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
            var dur = formatDuration(state.lastResult.durationMs);
            var resizedPrefix = (staged && state.lastResult.outputWidth && state.lastResult.outputHeight &&
                (state.lastResult.outputWidth !== staged.width || state.lastResult.outputHeight !== staged.height))
                ? formatDimensions(state.lastResult.outputWidth, state.lastResult.outputHeight) + " · "
                : "";
            els.meterDetail.textContent = resizedPrefix + delta.detailText + (dur ? " · Converted in " + dur : "");
        } else if (state.isConverting) {
            els.meterFill.style.width = "0%";
            els.meterDetail.textContent = "Encoding output file locally…";
        } else if (staged) {
            els.meterFill.style.width = "0%";
            els.meterDetail.textContent = "Output size appears once conversion completes.";
        } else {
            els.meterFill.style.width = "0%";
            els.meterDetail.textContent = "Original file is never modified or uploaded.";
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
            convSpan.textContent = state.engineStatus === "loading"
                ? "Preparing local engine…"
                : "Converting " + staged.format.displayName + " to " + state.selectedTarget.displayName + "…";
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
                : "Verifying file signature…";
            valRow.appendChild(valSpan);
            var valBar = document.createElement("div");
            valBar.className = "jc-progress-bar";
            valCard.appendChild(valRow);
            valCard.appendChild(valBar);
            els.statusRegion.appendChild(valCard);
        } else if (state.lastResult && state.lastResult.status === "cancelled") {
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
            doneText.textContent = "Ready to save · Converted locally in your browser";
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
            var sameFmtNoOp = isSameFormatSelected() && !hasActiveTransform();
            var readyLine = document.createElement("div");
            readyLine.className = "jc-status-inline";
            readyLine.appendChild(createSvgIcon(
                sameFmtNoOp
                    ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'
                    : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
                sameFmtNoOp ? "var(--jc-amber)" : "var(--jc-emerald)"
            ));
            var readySpan = document.createElement("span");
            if (sameFmtNoOp) {
                readySpan.textContent = "Adjust dimensions or enable metadata stripping to optimize " + state.selectedTarget.displayName + " in place.";
            } else if (isSameFormatSelected()) {
                readySpan.textContent = "Verified " + staged.format.displayName + " · Ready to optimize in place";
            } else {
                readySpan.textContent = "Verified " + staged.format.displayName + " · Ready to convert to " + state.selectedTarget.displayName;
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
            prefSpan.appendChild(document.createTextNode(" pre-selected · Add a source image."));
            prefLine.appendChild(prefSpan);
            els.statusRegion.appendChild(prefLine);
        } else {
            var idleLine = document.createElement("div");
            idleLine.className = "jc-status-inline jc-status-inline-muted";
            idleLine.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'));
            var idleSpan = document.createElement("span");
            idleSpan.textContent = "Awaiting an image file.";
            idleLine.appendChild(idleSpan);
            els.statusRegion.appendChild(idleLine);
        }
    }

    function renderActions() {
        var busy = isBusy();
        var hasCompleted = Boolean(state.lastResult && state.lastResult.status === "completed");

        els.cancelBtn.hidden = !busy;
        els.completedActions.hidden = busy || !hasCompleted;
        els.convertBtn.hidden = busy || hasCompleted;

        if (busy) {
            els.cancelBtnLabel.textContent = state.isValidating ? "Cancel validation" : "Cancel conversion";
        } else if (hasCompleted) {
            els.downloadLink.href = state.lastResult.outputUrl;
            els.downloadLink.download = state.lastResult.outputFileName;
            els.downloadLabel.textContent = "Download " + state.lastResult.outputFileName;
        } else {
            var canConvert = Boolean(
                state.stagedFile &&
                state.selectedTarget &&
                !getResizeValidationError() &&
                (!isSameFormatSelected() || hasActiveTransform())
            );
            els.convertBtn.disabled = !canConvert;
            if (state.stagedFile && state.selectedTarget) {
                els.convertBtnLabel.textContent = isSameFormatSelected()
                    ? "Optimize " + state.selectedTarget.displayName
                    : "Convert to " + state.selectedTarget.displayName;
            } else {
                els.convertBtnLabel.textContent = "Convert image";
            }
        }
    }

    function render() {
        var delta = (state.stagedFile && state.lastResult && state.lastResult.status === "completed")
            ? computeDelta(state.stagedFile.size, state.lastResult.outputSizeBytes)
            : null;

        renderHeaderPills(delta);
        renderDropWell();
        renderFormatSelector();
        renderUtilities();
        renderComparisonAndStatus(delta);
        renderActions();
    }

    function initFromQuery() {
        var params = new URLSearchParams(window.location.search);
        var targetParam = params.get("target");
        var retryParam = params.get("retry");
        state.preferredTarget = findFormatById(targetParam);
        state.retryFileName = retryParam && retryParam.trim() ? retryParam.trim() : null;
    }

    function bindEvents() {
        els.mobileMenuBtn.addEventListener("click", function () {
            setMobileDrawerOpen(!state.mobileDrawerOpen);
        });

        els.drawerBackdrop.addEventListener("click", function () {
            setMobileDrawerOpen(false);
        });

        document.addEventListener("keydown", function (event) {
            if (state.mobileDrawerOpen && event.key === "Escape") {
                setMobileDrawerOpen(false);
            }
        });

        els.fileInput.addEventListener("change", function (event) {
            state.dragDepth = 0;
            var files = event.target.files;
            if (files && files.length > 0) {
                handleFileSelected(files[0]);
            }
        });

        els.dropWell.addEventListener("dragenter", function (event) {
            event.preventDefault();
            if (isBusy()) {
                return;
            }
            state.dragDepth++;
            renderDropWell();
        });

        els.dropWell.addEventListener("dragover", function (event) {
            event.preventDefault();
            if (!isBusy() && state.dragDepth === 0) {
                state.dragDepth = 1;
                renderDropWell();
            }
        });

        els.dropWell.addEventListener("dragleave", function (event) {
            event.preventDefault();
            state.dragDepth = Math.max(0, state.dragDepth - 1);
            renderDropWell();
        });

        els.dropWell.addEventListener("drop", function (event) {
            event.preventDefault();
            state.dragDepth = 0;
            renderDropWell();
            if (isBusy()) {
                return;
            }
            var dt = event.dataTransfer;
            if (dt && dt.files && dt.files.length > 0) {
                handleFileSelected(dt.files[0]);
            }
        });

        els.clearBtn.addEventListener("click", handleClear);
        els.convertBtn.addEventListener("click", handleConvert);
        els.cancelBtn.addEventListener("click", handleCancel);
        els.otherFormatBtn.addEventListener("click", handleConvertOtherFormat);
        els.convertAnotherBtn.addEventListener("click", handleClear);

        if (els.keepFormatBtn) {
            els.keepFormatBtn.addEventListener("click", function () {
                if (isBusy() || !state.stagedFile) {
                    return;
                }
                state.utilities.keepSourceFormat = true;
                syncTargetsForUtilities();
                state.selectedTarget = state.stagedFile.format;
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.utilitiesResetBtn) {
            els.utilitiesResetBtn.addEventListener("click", function () {
                if (isBusy() || !state.stagedFile) {
                    return;
                }
                resetUtilitiesForStaged(state.stagedFile);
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
                if (isBusy() || !state.stagedFile) {
                    return;
                }
                state.utilities.resizeEnabled = Boolean(event.target.checked);
                if (state.utilities.resizeEnabled && (!state.utilities.resizeWidth || !state.utilities.resizeHeight)) {
                    state.utilities.resizeWidth = String(state.stagedFile.width);
                    state.utilities.resizeHeight = String(state.stagedFile.height);
                }
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                render();
            });
        }

        if (els.resizeWidth) {
            els.resizeWidth.addEventListener("input", function (event) {
                if (isBusy() || !state.stagedFile) {
                    return;
                }
                state.utilities.resizeWidth = event.target.value;
                if (state.utilities.lockAspectRatio && state.stagedFile.width > 0) {
                    var parsedW = parsePositiveInt(state.utilities.resizeWidth);
                    if (parsedW) {
                        var computedH = Math.max(1, Math.round((parsedW * state.stagedFile.height) / state.stagedFile.width));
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
                if (isBusy() || !state.stagedFile) {
                    return;
                }
                state.utilities.resizeHeight = event.target.value;
                if (state.utilities.lockAspectRatio && state.stagedFile.height > 0) {
                    var parsedH = parsePositiveInt(state.utilities.resizeHeight);
                    if (parsedH) {
                        var computedW = Math.max(1, Math.round((parsedH * state.stagedFile.width) / state.stagedFile.height));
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
                if (isBusy() || !state.stagedFile) {
                    return;
                }
                state.utilities.lockAspectRatio = !state.utilities.lockAspectRatio;
                if (state.utilities.lockAspectRatio && state.stagedFile.width > 0) {
                    var parsedW = parsePositiveInt(state.utilities.resizeWidth);
                    if (parsedW) {
                        var computedH = Math.max(1, Math.round((parsedW * state.stagedFile.height) / state.stagedFile.width));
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
                if (isBusy() || !state.stagedFile) {
                    return;
                }
                state.utilities.stripMetadata = Boolean(event.target.checked);
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                render();
            });
        }

        window.addEventListener("pagehide", function () {
            revokeStagedPreview();
            revokeOutputUrl();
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
        });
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
