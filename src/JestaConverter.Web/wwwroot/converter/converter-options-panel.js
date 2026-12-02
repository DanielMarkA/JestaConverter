import { formatDimensions } from "./converter-formatters.js";

export function createOptionsPanel(queue, renderApp) {
    const els = {
        optionsTargetBar: document.getElementById("jc-options-target-bar"),
        optionsTargetPill: document.getElementById("jc-options-target-pill"),
        utilitiesSection: document.getElementById("jc-utilities-section"),
        utilitiesResetBtn: document.getElementById("jc-utilities-reset-btn"),
        saveImageDefaultsBtn: document.getElementById("jc-save-image-defaults"),
        imageDefaultsStatus: document.getElementById("jc-image-defaults-status"),
        qualityGroup: document.getElementById("jc-quality-group"),
        qualityLosslessNote: document.getElementById("jc-quality-lossless-note"),
        qualityValue: document.getElementById("jc-quality-value"),
        qualitySlider: document.getElementById("jc-quality-slider"),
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
        audioBitrateNote: document.getElementById("jc-audio-bitrate-note"),
        audioBitrate: document.getElementById("jc-audio-bitrate"),
        audioSampleRate: document.getElementById("jc-audio-samplerate"),
        videoOptions: document.getElementById("jc-video-options"),
        videoEncodeGroup: document.getElementById("jc-video-encode-group"),
        videoCrf: document.getElementById("jc-video-crf"),
        videoResolution: document.getElementById("jc-video-resolution"),
        videoMute: document.getElementById("jc-video-mute"),
        videoGifGroup: document.getElementById("jc-video-gif-group"),
        gifFps: document.getElementById("jc-gif-fps"),
        gifWidth: document.getElementById("jc-gif-width")
    };

    const {
        DEFAULT_QUALITY,
        MAX_IMAGE_DIMENSION,
        state,
        isSpreadsheetCategory,
        isDocumentCategory,
        isAudioCategory,
        isVideoCategory,
        isMediaCategory,
        isBatchMode,
        getSingleItem,
        hasStagedFiles,
        isBusy,
        isLossyFormat,
        resetUtilitiesForCurrentQueue,
        saveImageDefaults,
        syncTargetsForUtilities,
        parsePositiveInt,
        getResizeValidationError,
        hasCustomUtilities,
        clearLastResultOnOptionChange,
        handleSheetChange
    } = queue;

    function renderUtilities() {
        if (!els.utilitiesSection) {
            return;
        }
        const staged = hasStagedFiles();
        const single = getSingleItem();
        const batch = isBatchMode();
        const busy = isBusy();

        els.utilitiesSection.hidden = !staged || isSpreadsheetCategory() || isDocumentCategory() || isMediaCategory();
        if (els.utilitiesSection.hidden) {
            return;
        }

        if (els.utilitiesResetBtn) {
            els.utilitiesResetBtn.hidden = !hasCustomUtilities();
            els.utilitiesResetBtn.disabled = busy;
        }
        if (els.saveImageDefaultsBtn) {
            els.saveImageDefaultsBtn.disabled = busy;
        }

        const showQuality = isLossyFormat(state.selectedTarget);
        if (els.qualityGroup) {
            els.qualityGroup.hidden = !showQuality;
        }
        if (els.qualityLosslessNote) {
            els.qualityLosslessNote.hidden = showQuality || !state.selectedTarget;
        }
        if (showQuality && els.qualitySlider && els.qualityValue) {
            els.qualitySlider.value = String(state.utilities.quality);
            els.qualitySlider.setAttribute("aria-valuetext", state.utilities.quality + "%");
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
            const locked = batch ? false : state.utilities.lockAspectRatio;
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
            const resizeErr = getResizeValidationError();
            els.resizeError.hidden = !resizeErr;
            els.resizeError.textContent = resizeErr || "";
            const hasErr = Boolean(resizeErr);
            [els.resizeWidth, els.resizeHeight].forEach((input) => {
                if (!input) {
                    return;
                }
                if (hasErr) {
                    input.setAttribute("aria-invalid", "true");
                    input.setAttribute("aria-describedby", "jc-resize-error");
                } else {
                    input.removeAttribute("aria-invalid");
                    input.removeAttribute("aria-describedby");
                }
            });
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
        const staged = hasStagedFiles();
        const single = getSingleItem();
        const busy = isBusy();

        if (!staged || !isSpreadsheetCategory()) {
            els.spreadsheetOptions.hidden = true;
            return;
        }

        const hasMultiSheet = Boolean(single && single.sheets && single.sheets.length > 1);
        const isTargetJson = Boolean(state.selectedTarget && state.selectedTarget.id === "json");
        const isTargetXlsx = Boolean(state.selectedTarget && state.selectedTarget.id === "xlsx");

        const showSection = hasMultiSheet || isTargetJson || isTargetXlsx;
        els.spreadsheetOptions.hidden = !showSection;
        if (!showSection) {
            return;
        }

        if (els.sheetGroup && els.sheetSelect) {
            els.sheetGroup.hidden = !hasMultiSheet;
            if (hasMultiSheet) {
                const currentKey = single.sheets.join("\u0000");
                if (els.sheetSelect.dataset.sheetsKey !== currentKey) {
                    els.sheetSelect.innerHTML = "";
                    single.sheets.forEach((name) => {
                        const opt = document.createElement("option");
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
        const staged = hasStagedFiles();
        const busy = isBusy();

        if (!staged || !isDocumentCategory() || !state.selectedTarget) {
            els.documentOptions.hidden = true;
            return;
        }

        const isTargetPdf = state.selectedTarget.id === "pdf";
        const isPdfToImg = (state.selectedTarget.id === "png" || state.selectedTarget.id === "jpeg") &&
            state.queue.some((q) => q.format.id === "pdf");

        const showSection = isTargetPdf || isPdfToImg;
        els.documentOptions.hidden = !showSection;
        if (!showSection) {
            return;
        }

        if (els.docPageSizeGroup && els.docPageSize) {
            els.docPageSizeGroup.hidden = !isTargetPdf;
            if (isTargetPdf) {
                const hasImageSource = state.queue.some((q) => q.format.id === "png" || q.format.id === "jpeg");
                const fitOption = els.docPageSize.querySelector('option[value="fit"]');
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
        const staged = hasStagedFiles();
        const busy = isBusy();

        if (!staged || !isAudioCategory() || !state.selectedTarget) {
            els.audioOptions.hidden = true;
            return;
        }

        els.audioOptions.hidden = false;
        const isLossyAudio = Boolean(state.selectedTarget && state.selectedTarget.lossy);
        if (els.audioBitrateGroup && els.audioBitrate) {
            els.audioBitrateGroup.hidden = !isLossyAudio;
            if (isLossyAudio) {
                els.audioBitrate.value = String(state.audioOptions.bitrateKbps);
                els.audioBitrate.disabled = busy;
            }
        }
        if (els.audioBitrateNote) {
            els.audioBitrateNote.hidden = isLossyAudio || !state.selectedTarget;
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
        const staged = hasStagedFiles();
        const busy = isBusy();

        if (!staged || !isVideoCategory() || !state.selectedTarget) {
            els.videoOptions.hidden = true;
            return;
        }

        els.videoOptions.hidden = false;
        const isGifTarget = state.selectedTarget.id === "gif";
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

    function countActiveOptions(hasVisibleOptions) {
        if (!hasVisibleOptions) {
            return 0;
        }
        let count = 0;
        if (els.utilitiesSection && !els.utilitiesSection.hidden) {
            if (isLossyFormat(state.selectedTarget) && state.utilities.quality !== DEFAULT_QUALITY) count++;
            if (state.utilities.resizeEnabled) count++;
            if (state.utilities.stripMetadata) count++;
        } else if (els.spreadsheetOptions && !els.spreadsheetOptions.hidden) {
            if (els.jsonOptionsGroup && !els.jsonOptionsGroup.hidden) {
                if (!state.spreadsheetOptions.firstRowHeaders) count++;
                if (!state.spreadsheetOptions.prettyJson) count++;
            }
            if (els.xlsxOptionsGroup && !els.xlsxOptionsGroup.hidden && state.spreadsheetOptions.outputSheetName) {
                count++;
            }
        } else if (els.documentOptions && !els.documentOptions.hidden) {
            if (els.docPageSizeGroup && !els.docPageSizeGroup.hidden && state.documentOptions.pageSize !== "a4") count++;
            if (els.pdfScaleGroup && !els.pdfScaleGroup.hidden && Number(state.documentOptions.pdfScale) !== 2) count++;
        } else if (els.audioOptions && !els.audioOptions.hidden) {
            if (els.audioBitrateGroup && !els.audioBitrateGroup.hidden && Number(state.audioOptions.bitrateKbps) !== 192) count++;
            if (state.audioOptions.sampleRate) count++;
        } else if (els.videoOptions && !els.videoOptions.hidden) {
            if (els.videoEncodeGroup && !els.videoEncodeGroup.hidden) {
                if (Number(state.videoOptions.crf) !== 24) count++;
                if (state.videoOptions.maxHeight) count++;
                if (state.videoOptions.muteAudio) count++;
            }
            if (els.videoGifGroup && !els.videoGifGroup.hidden) {
                if (Number(state.videoOptions.gifFps) !== 12) count++;
                if (Number(state.videoOptions.gifWidth) !== 480) count++;
            }
        }
        return count;
    }

    function renderOptionsEmptyState() {
        const sections = [
            els.utilitiesSection,
            els.spreadsheetOptions,
            els.documentOptions,
            els.audioOptions,
            els.videoOptions
        ];
        const hasVisibleOptions = sections.some((section) => Boolean(section) && !section.hidden);
        if (els.optionsTargetBar && els.optionsTargetPill) {
            const target = hasStagedFiles() ? state.selectedTarget : null;
            els.optionsTargetBar.hidden = !(hasVisibleOptions && target);
            els.optionsTargetPill.textContent = target ? target.displayName : "";
        }
        return {
            hasOptions: hasVisibleOptions,
            activeCount: countActiveOptions(hasVisibleOptions)
        };
    }

    function render() {
        renderUtilities();
        renderSpreadsheetOptions();
        renderDocumentOptions();
        renderAudioOptions();
        renderVideoOptions();
        return renderOptionsEmptyState();
    }

    function bindEvents() {
        if (els.resizeWidth) {
            els.resizeWidth.max = String(MAX_IMAGE_DIMENSION);
        }
        if (els.resizeHeight) {
            els.resizeHeight.max = String(MAX_IMAGE_DIMENSION);
        }

        if (els.utilitiesResetBtn) {
            els.utilitiesResetBtn.addEventListener("click", () => {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                resetUtilitiesForCurrentQueue();
                if (els.imageDefaultsStatus) {
                    els.imageDefaultsStatus.textContent = "";
                }
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.saveImageDefaultsBtn && els.imageDefaultsStatus) {
            els.saveImageDefaultsBtn.addEventListener("click", () => {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                els.imageDefaultsStatus.textContent = saveImageDefaults()
                    ? "Image defaults saved."
                    : "Couldn’t save image defaults. Check whether this browser allows local storage.";
                renderApp();
            });
        }

        if (els.qualitySlider) {
            els.qualitySlider.defaultValue = String(DEFAULT_QUALITY);
            els.qualitySlider.value = String(state.utilities.quality);
            els.qualitySlider.setAttribute("aria-valuetext", state.utilities.quality + "%");
            if (els.qualityValue) {
                els.qualityValue.textContent = state.utilities.quality + "%";
            }
            els.qualitySlider.addEventListener("input", (event) => {
                if (isBusy()) {
                    return;
                }
                const val = Math.min(100, Math.max(10, parseInt(event.target.value, 10) || DEFAULT_QUALITY));
                state.utilities.quality = val;
                els.qualitySlider.setAttribute("aria-valuetext", val + "%");
                if (els.imageDefaultsStatus) {
                    els.imageDefaultsStatus.textContent = "";
                }
                if (els.qualityValue) {
                    els.qualityValue.textContent = val + "%";
                }
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.resizeToggle) {
            els.resizeToggle.addEventListener("change", (event) => {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.resizeEnabled = Boolean(event.target.checked);
                const single = getSingleItem();
                if (state.utilities.resizeEnabled && single && (!state.utilities.resizeWidth || !state.utilities.resizeHeight)) {
                    state.utilities.resizeWidth = String(single.width);
                    state.utilities.resizeHeight = String(single.height);
                }
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.resizeWidth) {
            els.resizeWidth.addEventListener("input", (event) => {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.resizeWidth = event.target.value;
                const single = getSingleItem();
                if (single && state.utilities.lockAspectRatio && single.width > 0) {
                    const parsedW = parsePositiveInt(state.utilities.resizeWidth);
                    if (parsedW) {
                        const computedH = Math.max(1, Math.round((parsedW * single.height) / single.width));
                        state.utilities.resizeHeight = String(computedH);
                        if (els.resizeHeight) {
                            els.resizeHeight.value = state.utilities.resizeHeight;
                        }
                    }
                }
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.resizeHeight) {
            els.resizeHeight.addEventListener("input", (event) => {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.resizeHeight = event.target.value;
                const single = getSingleItem();
                if (single && state.utilities.lockAspectRatio && single.height > 0) {
                    const parsedH = parsePositiveInt(state.utilities.resizeHeight);
                    if (parsedH) {
                        const computedW = Math.max(1, Math.round((parsedH * single.width) / single.height));
                        state.utilities.resizeWidth = String(computedW);
                        if (els.resizeWidth) {
                            els.resizeWidth.value = state.utilities.resizeWidth;
                        }
                    }
                }
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.resizeLockBtn) {
            els.resizeLockBtn.addEventListener("click", () => {
                const single = getSingleItem();
                if (isBusy() || !single) {
                    return;
                }
                state.utilities.lockAspectRatio = !state.utilities.lockAspectRatio;
                if (state.utilities.lockAspectRatio && single.width > 0) {
                    const parsedW = parsePositiveInt(state.utilities.resizeWidth);
                    if (parsedW) {
                        const computedH = Math.max(1, Math.round((parsedW * single.height) / single.width));
                        state.utilities.resizeHeight = String(computedH);
                        if (els.resizeHeight) {
                            els.resizeHeight.value = state.utilities.resizeHeight;
                        }
                    }
                }
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.stripMetadataToggle) {
            els.stripMetadataToggle.addEventListener("change", (event) => {
                if (isBusy() || !hasStagedFiles()) {
                    return;
                }
                state.utilities.stripMetadata = Boolean(event.target.checked);
                if (els.imageDefaultsStatus) {
                    els.imageDefaultsStatus.textContent = "";
                }
                syncTargetsForUtilities();
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.videoCrf) {
            els.videoCrf.addEventListener("change", (event) => {
                if (isBusy()) return;
                const val = parseInt(event.target.value, 10);
                state.videoOptions.crf = isFinite(val) ? val : 24;
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.videoResolution) {
            els.videoResolution.addEventListener("change", (event) => {
                if (isBusy()) return;
                state.videoOptions.maxHeight = event.target.value || "";
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.videoMute) {
            els.videoMute.addEventListener("change", (event) => {
                if (isBusy()) return;
                state.videoOptions.muteAudio = Boolean(event.target.checked);
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.gifFps) {
            els.gifFps.addEventListener("change", (event) => {
                if (isBusy()) return;
                const val = parseInt(event.target.value, 10);
                state.videoOptions.gifFps = isFinite(val) ? val : 12;
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.gifWidth) {
            els.gifWidth.addEventListener("change", (event) => {
                if (isBusy()) return;
                const val = parseInt(event.target.value, 10);
                state.videoOptions.gifWidth = isFinite(val) ? val : 480;
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.audioBitrate) {
            els.audioBitrate.addEventListener("change", (event) => {
                if (isBusy()) return;
                const val = parseInt(event.target.value, 10);
                state.audioOptions.bitrateKbps = isFinite(val) ? val : 192;
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.audioSampleRate) {
            els.audioSampleRate.addEventListener("change", (event) => {
                if (isBusy()) return;
                state.audioOptions.sampleRate = event.target.value || "";
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.docPageSize) {
            els.docPageSize.addEventListener("change", (event) => {
                if (isBusy()) return;
                state.documentOptions.pageSize = event.target.value || "a4";
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.pdfScale) {
            els.pdfScale.addEventListener("change", (event) => {
                if (isBusy()) return;
                const parsed = Number(event.target.value);
                state.documentOptions.pdfScale = isFinite(parsed) ? parsed : 2;
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.sheetSelect) {
            els.sheetSelect.addEventListener("change", (event) => {
                handleSheetChange(event.target.value);
            });
        }

        if (els.jsonHeadersToggle) {
            els.jsonHeadersToggle.addEventListener("change", (event) => {
                if (isBusy()) return;
                state.spreadsheetOptions.firstRowHeaders = Boolean(event.target.checked);
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.jsonPrettyToggle) {
            els.jsonPrettyToggle.addEventListener("change", (event) => {
                if (isBusy()) return;
                state.spreadsheetOptions.prettyJson = Boolean(event.target.checked);
                clearLastResultOnOptionChange();
                renderApp();
            });
        }

        if (els.xlsxSheetName) {
            els.xlsxSheetName.addEventListener("input", (event) => {
                if (isBusy()) return;
                state.spreadsheetOptions.outputSheetName = event.target.value;
                clearLastResultOnOptionChange();
            });
        }
    }

    return { render, bindEvents };
}
