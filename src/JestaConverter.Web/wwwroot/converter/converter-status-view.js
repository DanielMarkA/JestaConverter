import {
    formatBytes,
    formatDimensions,
    formatDuration,
    createSvgIcon
} from "./converter-formatters.js";

export function createStatusView(queue, orchestrator) {
    const els = {
        headerPill: document.getElementById("jc-header-pill"),
        deltaPill: document.getElementById("jc-delta-pill"),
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

    const {
        MAX_FILE_SIZE_LABEL,
        state,
        getCategoryConfig,
        isDocumentCategory,
        isMediaCategory,
        isAllStagedDocImages,
        isBatchMode,
        getSingleItem,
        hasStagedFiles,
        isBusy,
        getResizeValidationError,
        isSameFormatSingle,
        hasActiveTransformForItem,
        handleConvertOtherFormat,
        handleClear
    } = queue;

    function renderHeaderPills(stats, delta) {
        const cfg = getCategoryConfig();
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

    function renderComparisonAndStatus(stats, delta) {
        const staged = hasStagedFiles();
        const single = getSingleItem();
        const batch = isBatchMode();
        const hasCompleted = stats.completedCount > 0;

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
            const dur = formatDuration(stats.totalDurationMs);
            const resizedPrefix = (single && single.outputWidth && single.outputHeight &&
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

        els.statusRegion.innerHTML = "";
        if (state.errorMessage) {
            const errCard = document.createElement("div");
            errCard.className = "jc-status-card jc-status-card-danger";
            errCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'));
            const textWrap = document.createElement("div");
            textWrap.className = "jc-min-w-0";
            const title = document.createElement("div");
            title.className = "jc-status-title";
            title.textContent = state.errorMessage;
            textWrap.appendChild(title);
            if (state.errorHint) {
                const hint = document.createElement("div");
                hint.className = "jc-status-hint";
                hint.textContent = state.errorHint;
                textWrap.appendChild(hint);
            }
            errCard.appendChild(textWrap);
            els.statusRegion.appendChild(errCard);
        } else if (state.isConverting) {
            const convCard = document.createElement("div");
            convCard.className = "jc-status-card jc-status-card-cobalt";
            const convRow = document.createElement("div");
            convRow.className = "jc-status-card-cobalt-row";
            convRow.appendChild(createSvgIcon('<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'));
            const convSpan = document.createElement("span");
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
            const bar = document.createElement("div");
            bar.className = "jc-progress-bar";
            convCard.appendChild(convRow);
            convCard.appendChild(bar);
            els.statusRegion.appendChild(convCard);
        } else if (state.isValidating) {
            const valCard = document.createElement("div");
            valCard.className = "jc-status-card jc-status-card-cobalt";
            const valRow = document.createElement("div");
            valRow.className = "jc-status-card-cobalt-row";
            valRow.appendChild(createSvgIcon('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'));
            const valSpan = document.createElement("span");
            valSpan.textContent = state.engineStatus === "loading"
                ? "Preparing local engine…"
                : (state.validatingTotal > 1
                    ? "Verifying file " + state.validatingIndex + " of " + state.validatingTotal + "…"
                    : "Verifying file signature…");
            valRow.appendChild(valSpan);
            const valBar = document.createElement("div");
            valBar.className = "jc-progress-bar";
            valCard.appendChild(valRow);
            valCard.appendChild(valBar);
            els.statusRegion.appendChild(valCard);
        } else if (state.batchCompletedRun && !hasCompleted && stats.cancelledCount > 0) {
            const cancelCard = document.createElement("div");
            cancelCard.className = "jc-status-card jc-status-card-amber";
            cancelCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>'));
            const cancelText = document.createElement("span");
            cancelText.textContent = "Conversion cancelled. Ready to convert again.";
            cancelCard.appendChild(cancelText);
            els.statusRegion.appendChild(cancelCard);
        } else if (hasCompleted) {
            const doneCard = document.createElement("div");
            doneCard.className = "jc-status-card jc-status-card-emerald";
            doneCard.appendChild(createSvgIcon('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'));
            const doneText = document.createElement("span");
            if (batch) {
                const summaryParts = [stats.completedCount + " of " + stats.totalCount + " converted locally"];
                if (stats.skippedCount > 0) summaryParts.push(stats.skippedCount + " skipped");
                if (stats.cancelledCount > 0) summaryParts.push(stats.cancelledCount + " cancelled");
                if (stats.failedCount > 0) summaryParts.push(stats.failedCount + " failed");
                doneText.textContent = summaryParts.join(" · ");
            } else {
                doneText.textContent = "Ready to save · Converted locally in your browser";
            }
            doneCard.appendChild(doneText);
            els.statusRegion.appendChild(doneCard);
            if (state.packagingNotice) {
                const packagingCard = document.createElement("div");
                packagingCard.className = "jc-status-card jc-status-card-amber";
                packagingCard.textContent = state.packagingNotice;
                els.statusRegion.appendChild(packagingCard);
            }
        } else if (state.infoNotice) {
            const infoCard = document.createElement("div");
            infoCard.className = "jc-status-card jc-status-card-amber";
            infoCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'));
            const infoText = document.createElement("span");
            infoText.textContent = state.infoNotice;
            infoCard.appendChild(infoText);
            els.statusRegion.appendChild(infoCard);
        } else if (staged && state.selectedTarget) {
            const sameFmtNoOp = Boolean(single && isSameFormatSingle() && !hasActiveTransformForItem(single, state.selectedTarget));
            const readyLine = document.createElement("div");
            readyLine.className = "jc-status-inline";
            readyLine.appendChild(createSvgIcon(
                sameFmtNoOp
                    ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'
                    : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
                sameFmtNoOp ? "var(--jc-amber)" : "var(--jc-emerald)"
            ));
            const readySpan = document.createElement("span");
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
            const retryLine = document.createElement("div");
            retryLine.className = "jc-status-inline";
            retryLine.appendChild(createSvgIcon('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>', "var(--jc-cobalt)"));
            const retrySpan = document.createElement("span");
            retrySpan.appendChild(document.createTextNode("Select "));
            const strongFile = document.createElement("strong");
            strongFile.className = "jc-mono";
            strongFile.textContent = state.retryFileName;
            retrySpan.appendChild(strongFile);
            retrySpan.appendChild(document.createTextNode(
                " again to retry converting" + (state.preferredTarget ? " to " + state.preferredTarget.displayName : "") + "."
            ));
            retryLine.appendChild(retrySpan);
            els.statusRegion.appendChild(retryLine);
        } else if (state.preferredTarget) {
            const prefLine = document.createElement("div");
            prefLine.className = "jc-status-inline";
            prefLine.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>', "var(--jc-cobalt)"));
            const prefSpan = document.createElement("span");
            prefSpan.appendChild(document.createTextNode("Target "));
            const strongFmt = document.createElement("strong");
            strongFmt.textContent = state.preferredTarget.displayName;
            prefSpan.appendChild(strongFmt);
            prefSpan.appendChild(document.createTextNode(" pre-selected · Add one or more source " + getCategoryConfig().plural + "."));
            prefLine.appendChild(prefSpan);
            els.statusRegion.appendChild(prefLine);
        } else {
            const idleLine = document.createElement("div");
            idleLine.className = "jc-status-inline jc-status-inline-muted";
            idleLine.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'));
            const idleSpan = document.createElement("span");
            idleSpan.textContent = "Awaiting one or more " + getCategoryConfig().singular + " files.";
            idleLine.appendChild(idleSpan);
            els.statusRegion.appendChild(idleLine);
        }
    }

    function renderActions(stats) {
        const busy = isBusy();
        const batch = isBatchMode();
        const single = getSingleItem();
        const hasCompleted = stats.completedCount > 0;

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
                const firstDone = state.queue.find((q) => q.status === "completed" && q.outputUrl);
                if (firstDone) {
                    els.downloadLink.href = firstDone.outputUrl;
                    els.downloadLink.download = firstDone.outputFileName;
                    els.downloadLabel.textContent = "Download " + firstDone.outputFileName;
                }
            }
            els.convertAnotherBtn.textContent = batch ? "New batch" : "Convert another";
        } else {
            const canConvert = Boolean(
                hasStagedFiles() &&
                state.selectedTarget &&
                !getResizeValidationError() &&
                (batch || !isSameFormatSingle() || hasActiveTransformForItem(single, state.selectedTarget))
            );
            const cfg = getCategoryConfig();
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

    function render(stats, delta) {
        renderHeaderPills(stats, delta);
        renderComparisonAndStatus(stats, delta);
        renderActions(stats);
    }

    function bindEvents() {
        els.convertBtn.addEventListener("click", orchestrator.handleConvert);
        els.cancelBtn.addEventListener("click", orchestrator.handleCancelAll);
        els.otherFormatBtn.addEventListener("click", handleConvertOtherFormat);
        els.convertAnotherBtn.addEventListener("click", handleClear);
    }

    return { render, renderComparisonAndStatus, bindEvents };
}
