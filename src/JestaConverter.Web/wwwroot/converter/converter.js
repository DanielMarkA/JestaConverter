(function () {
    "use strict";

    var els = {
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
        idleChip: document.getElementById("jc-idle-chip"),
        idleTypePill: document.getElementById("jc-idle-type-pill"),
        idleLimitPill: document.getElementById("jc-idle-limit-pill"),
        wellValidating: document.getElementById("jc-well-validating"),
        validatingHeading: document.getElementById("jc-validating-heading"),
        validatingSub: document.getElementById("jc-validating-sub"),
        dropScrim: document.getElementById("jc-drop-scrim"),
        dropScrimLabel: document.getElementById("jc-drop-scrim-label"),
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

    var queue = window.createJestaConverterQueue(render, function () {
        els.fileInput.value = "";
    });
    var {
        caps,
        MAX_FILE_SIZE_LABEL,
        DEFAULT_QUALITY,
        state,
        getCategoryConfig,
        isSpreadsheetCategory,
        isDocumentCategory,
        isAudioCategory,
        isVideoCategory,
        isMediaCategory,
        isAllStagedDocImages,
        findFormatAcrossAllCategories,
        isBatchMode,
        getSingleItem,
        hasStagedFiles,
        revokeAllQueueUrls,
        isBusy,
        isLossyFormat,
        resetUtilitiesForCurrentQueue,
        shouldIncludeSourceFormat,
        syncTargetsForUtilities,
        parsePositiveInt,
        getResizeValidationError,
        isSameFormatSingle,
        hasActiveTransformForItem,
        hasCustomUtilities,
        clearLastResultOnOptionChange,
        handleFilesSelected,
        handleTargetSelected,
        handleRemoveItem,
        handleConvertOtherFormat,
        switchCategory,
        handleSheetChange,
        handleClear,
        getBatchStats
    } = queue;
    var {
        handleConvert,
        handleCancelAll,
        handleCancelSingleItem
    } = window.createJestaConverterOrchestrator(queue, render, function () {
        renderComparisonAndStatus(getBatchStats(), null);
    }, recordHistoryEntry);

    function formatMediaDuration(seconds) {
        if (typeof seconds !== "number" || !isFinite(seconds) || seconds <= 0) {
            return "—";
        }
        var total = Math.round(seconds);
        var mins = Math.floor(total / 60);
        var secs = total % 60;
        return String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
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
            } else if (item.status === "completed") {
                var outputs = [];
                if (item.outputUrl) {
                    outputs.push({ url: item.outputUrl, filename: item.outputFileName });
                } else if (item === state.queue[0] && state.batchArtifact?.kind === "pdf") {
                    outputs.push(state.batchArtifact);
                }
                outputs.push(...(item.extraOutputs || []));
                if (outputs.length > 1) {
                    // Keep the row compact while making each fallback download keyboard-accessible.
                    var details = document.createElement("details");
                    var summary = document.createElement("summary");
                    summary.textContent = "Save pages";
                    details.appendChild(summary);
                    actWrap.appendChild(details);
                    for (var output of outputs) {
                        var line = document.createElement("div");
                        line.appendChild(createQueueDownload(output, output.filename));
                        details.appendChild(line);
                    }
                } else if (outputs.length === 1) {
                    actWrap.appendChild(createQueueDownload(outputs[0], "Save"));
                }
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

    function createQueueDownload(output, label) {
        var link = document.createElement("a");
        link.className = "jc-queue-action-btn jc-queue-action-download";
        link.href = output.url;
        link.download = output.filename;
        link.textContent = label;
        link.setAttribute("aria-label", "Download " + output.filename);
        return link;
    }

    function renderDropWell() {
        var cfg = getCategoryConfig();
        var isSheet = isSpreadsheetCategory();
        var isDoc = isDocumentCategory();
        var isAudio = isAudioCategory();
        var isVideo = isVideoCategory();
        var single = getSingleItem();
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
        if (els.idleLimitPill) {
            els.idleLimitPill.textContent = cfg.maxFileSizeLabel;
        }

        renderQueueTable();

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
            if (state.isPackaging) {
                convSpan.textContent = "Packaging completed files as a ZIP…";
            } else if (state.engineStatus === "loading") {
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
            if (state.packagingNotice) {
                var packagingCard = document.createElement("div");
                packagingCard.className = "jc-status-card jc-status-card-amber";
                packagingCard.textContent = state.packagingNotice;
                els.statusRegion.appendChild(packagingCard);
            }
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
            els.cancelBtnLabel.textContent = state.isPackaging ? "Cancel ZIP" : state.isValidating
                ? "Cancel validation"
                : (batch ? "Cancel all" : "Cancel conversion");
        } else if (hasCompleted) {
            if (state.batchArtifact) {
                els.downloadLink.href = state.batchArtifact.url;
                els.downloadLink.download = state.batchArtifact.filename;
                els.downloadLabel.textContent = state.batchArtifact.kind === "pdf"
                    ? ("Download " + state.batchArtifact.filename)
                    : ("Download all as ZIP (" + state.batchArtifact.count + ")");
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
        renderDropWell();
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

        window.addEventListener("pagehide", function (event) {
            if (!event.persisted) {
                handleCancelAll();
                revokeAllQueueUrls();
            }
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
        }, "media");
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
