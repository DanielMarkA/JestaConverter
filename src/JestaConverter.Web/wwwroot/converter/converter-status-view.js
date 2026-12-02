import {
    formatBytes,
    formatDimensions,
    formatDuration,
    createSvgIcon
} from "./converter-formatters.js";

export function createStatusView(queue, orchestrator) {
    const els = {
        deltaPill: document.getElementById("jc-delta-pill"),
        sourceSizeLabel: document.getElementById("jc-source-size-label"),
        sourceSizeValue: document.getElementById("jc-source-size-value"),
        outputSizeLabel: document.getElementById("jc-output-size-label"),
        outputSizeValue: document.getElementById("jc-output-size-value"),
        meterFill: document.getElementById("jc-meter-fill"),
        meterDetail: document.getElementById("jc-meter-detail"),
        statusRegion: document.getElementById("jc-status-region"),
        historyStatus: document.getElementById("jc-history-status"),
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
        caps,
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
        confirmCategorySwitch,
        cancelCategorySwitch,
        handleClear,
        cancelClear
    } = queue;

    function renderHeaderPills(stats, delta) {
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
            ? stats.totalCount + " files"
            : (single ? single.format.displayName : "Source");
        els.sourceSizeValue.textContent = staged
            ? formatBytes(hasCompleted && batch ? stats.completedSourceBytes : stats.totalSourceBytes)
            : "—";
        els.sourceSizeValue.className = "jc-size-value" + (staged ? "" : " jc-meta-muted");

        els.outputSizeLabel.textContent = state.selectedTarget ? state.selectedTarget.displayName : "Output";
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
            els.meterDetail.hidden = false;
            els.meterDetail.textContent = resizedPrefix + delta.detailText + (dur ? " · Converted in " + dur : "");
        } else if (state.isConverting) {
            els.meterDetail.hidden = false;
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
            if (isMediaCategory() && state.mediaEngineStatus === "idle") {
                els.meterDetail.hidden = false;
                els.meterDetail.textContent = "First Audio/Video run downloads the ~31 MB local engine (cached offline afterward).";
            } else {
                els.meterDetail.hidden = true;
                els.meterDetail.textContent = "";
            }
        } else {
            els.meterFill.style.width = "0%";
            els.meterDetail.hidden = false;
            els.meterDetail.textContent = "Original files are never modified or uploaded.";
        }

        els.statusRegion.innerHTML = "";
        if (state.pendingClearConfirm && staged && !state.isConverting && !state.isValidating) {
            const clearCard = document.createElement("div");
            clearCard.className = "jc-status-card jc-status-card-amber jc-switch-confirm";
            clearCard.setAttribute("role", "alertdialog");
            clearCard.setAttribute("aria-label", "Confirm clear queue");
            const clearWrap = document.createElement("div");
            clearWrap.className = "jc-min-w-0";
            const clearMsg = document.createElement("div");
            clearMsg.className = "jc-status-title";
            clearMsg.textContent = stats.completedCount > 0
                ? ("Clear " + stats.totalCount + (stats.totalCount === 1 ? " queued file" : " queued files") + " and discard converted outputs?")
                : ("Clear all " + stats.totalCount + " queued files?");
            clearWrap.appendChild(clearMsg);
            const clearActions = document.createElement("div");
            clearActions.className = "jc-switch-confirm-actions";
            const confirmClearBtn = document.createElement("button");
            confirmClearBtn.type = "button";
            confirmClearBtn.id = "jc-confirm-clear-btn";
            confirmClearBtn.className = "jc-btn-secondary jc-btn-sm";
            confirmClearBtn.textContent = "Clear queue";
            confirmClearBtn.addEventListener("click", handleClear);
            const keepClearBtn = document.createElement("button");
            keepClearBtn.type = "button";
            keepClearBtn.id = "jc-cancel-clear-btn";
            keepClearBtn.className = "jc-clear-action";
            keepClearBtn.textContent = "Keep files";
            keepClearBtn.addEventListener("click", cancelClear);
            clearActions.appendChild(confirmClearBtn);
            clearActions.appendChild(keepClearBtn);
            clearWrap.appendChild(clearActions);
            clearCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'));
            clearCard.appendChild(clearWrap);
            els.statusRegion.appendChild(clearCard);
        } else if (state.pendingCategorySwitch && staged && !state.isConverting && !state.isValidating) {
            const nextCfg = caps.getCategory(state.pendingCategorySwitch);
            const nextLabel = (nextCfg && nextCfg.name) || state.pendingCategorySwitch;
            const switchCard = document.createElement("div");
            switchCard.className = "jc-status-card jc-status-card-amber jc-switch-confirm";
            switchCard.setAttribute("role", "alertdialog");
            switchCard.setAttribute("aria-label", "Confirm category switch");
            const msgWrap = document.createElement("div");
            msgWrap.className = "jc-min-w-0";
            const msg = document.createElement("div");
            msg.className = "jc-status-title";
            msg.textContent = "Switch to " + nextLabel + " and clear " + stats.totalCount + (stats.totalCount === 1 ? " queued file?" : " queued files?");
            msgWrap.appendChild(msg);
            const actionsRow = document.createElement("div");
            actionsRow.className = "jc-switch-confirm-actions";
            const confirmBtn = document.createElement("button");
            confirmBtn.type = "button";
            confirmBtn.id = "jc-confirm-switch-btn";
            confirmBtn.className = "jc-btn-secondary jc-btn-sm";
            confirmBtn.textContent = "Switch & clear queue";
            confirmBtn.addEventListener("click", confirmCategorySwitch);
            const keepBtn = document.createElement("button");
            keepBtn.type = "button";
            keepBtn.id = "jc-cancel-switch-btn";
            keepBtn.className = "jc-clear-action";
            keepBtn.textContent = "Keep queue";
            keepBtn.addEventListener("click", cancelCategorySwitch);
            actionsRow.appendChild(confirmBtn);
            actionsRow.appendChild(keepBtn);
            msgWrap.appendChild(actionsRow);
            switchCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'));
            switchCard.appendChild(msgWrap);
            els.statusRegion.appendChild(switchCard);
        } else if (state.errorMessage) {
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
            const hasBatchIssues = Boolean(batch && (stats.failedCount > 0 || stats.cancelledCount > 0));
            const doneCard = document.createElement("div");
            doneCard.className = "jc-status-card " + (hasBatchIssues ? "jc-status-card-amber" : "jc-status-card-emerald");
            doneCard.appendChild(createSvgIcon(
                hasBatchIssues
                    ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'
                    : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
            ));
            const textWrap = document.createElement("div");
            textWrap.className = "jc-min-w-0";
            const doneText = document.createElement("div");
            if (hasBatchIssues) {
                doneText.className = "jc-status-title";
            }
            if (batch) {
                const summaryParts = [stats.completedCount + " of " + stats.totalCount + " converted locally"];
                if (stats.skippedCount > 0) summaryParts.push(stats.skippedCount + " skipped");
                if (stats.cancelledCount > 0) summaryParts.push(stats.cancelledCount + " cancelled");
                if (stats.failedCount > 0) summaryParts.push(stats.failedCount + " failed");
                doneText.textContent = summaryParts.join(" · ");
            } else {
                doneText.textContent = "Ready to save · Converted locally in your browser";
            }
            textWrap.appendChild(doneText);
            if (batch && stats.failedCount > 0) {
                const firstFailed = state.queue.find((q) => q.status === "failed");
                if (firstFailed && firstFailed.errorMessage) {
                    const failHint = document.createElement("div");
                    failHint.className = "jc-status-hint";
                    failHint.textContent = firstFailed.name + ": " + firstFailed.errorMessage;
                    textWrap.appendChild(failHint);
                }
            }
            doneCard.appendChild(textWrap);
            els.statusRegion.appendChild(doneCard);
            if (state.packagingNotice || (stats.completedCount > 1 && !state.batchArtifact)) {
                const packagingCard = document.createElement("div");
                packagingCard.className = "jc-status-card jc-status-card-amber";
                packagingCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'));
                const packSpan = document.createElement("span");
                packSpan.textContent = state.packagingNotice || "The ZIP archive is unavailable for this batch. Download each converted file from the queue.";
                packagingCard.appendChild(packSpan);
                els.statusRegion.appendChild(packagingCard);
            }
        } else if (batch && stats.failedCount > 0) {
            const firstFailed = state.queue.find((q) => q.status === "failed");
            const failCard = document.createElement("div");
            failCard.className = "jc-status-card jc-status-card-danger";
            failCard.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'));
            const failWrap = document.createElement("div");
            failWrap.className = "jc-min-w-0";
            const failTitle = document.createElement("div");
            failTitle.className = "jc-status-title";
            failTitle.textContent = stats.failedCount + " of " + stats.totalCount + " files failed to convert.";
            failWrap.appendChild(failTitle);
            if (firstFailed && firstFailed.errorMessage) {
                const failHint = document.createElement("div");
                failHint.className = "jc-status-hint";
                failHint.textContent = firstFailed.name + ": " + firstFailed.errorMessage;
                failWrap.appendChild(failHint);
            }
            failCard.appendChild(failWrap);
            els.statusRegion.appendChild(failCard);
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

    function renderHistoryNotice() {
        if (isBusy() || state.pendingClearConfirm || state.pendingCategorySwitch) {
            els.historyStatus.replaceChildren();
            return;
        }
        const issues = [...state.queue, state.batchArtifact].map((result) => result?.historySave?.issue);
        const unsavedOutputs = issues.filter((issue) => issue === "unsaved-output").length;
        const unsavedEntries = issues.filter((issue) => issue === "unsaved-entry").length;
        const partialPdfs = issues.filter((issue) => issue === "partial-pdf").length;
        const messages = [];
        if (unsavedOutputs > 0) {
            messages.push(unsavedOutputs === 1
                ? "A converted result couldn’t be saved to History. Download it here to keep it."
                : `${unsavedOutputs} converted results couldn’t be saved to History. Download them here to keep them.`);
        }
        if (unsavedEntries > 0) {
            messages.push(unsavedEntries === 1
                ? "A conversion attempt couldn’t be recorded in History."
                : `${unsavedEntries} conversion attempts couldn’t be recorded in History.`);
        }
        if (partialPdfs > 0) {
            messages.push(partialPdfs === 1
                ? "Only the first page of the PDF was saved to History. Use Save pages in the queue to download the rest."
                : `Only the first page of each of ${partialPdfs} PDFs was saved to History. Use Save pages in the queue to download the rest.`);
        }
        const message = messages.join(" ");
        if (message === els.historyStatus.textContent) {
            return;
        }
        if (!message) {
            els.historyStatus.replaceChildren();
            return;
        }
        const card = document.createElement("div");
        card.className = "jc-status-card jc-status-card-amber";
        card.appendChild(createSvgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'));
        const text = document.createElement("span");
        text.textContent = message;
        card.appendChild(text);
        els.historyStatus.replaceChildren(card);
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
                els.downloadLink.hidden = false;
                els.downloadLink.href = state.batchArtifact.url;
                els.downloadLink.download = state.batchArtifact.filename;
                els.downloadLabel.textContent = state.batchArtifact.kind === "pdf"
                    ? ("Download " + state.batchArtifact.filename)
                    : ("Download all as ZIP (" + state.batchArtifact.count + ")");
            } else if (stats.completedCount === 1) {
                const firstDone = state.queue.find((q) => q.status === "completed" && q.outputUrl);
                if (firstDone) {
                    els.downloadLink.hidden = false;
                    els.downloadLink.href = firstDone.outputUrl;
                    els.downloadLink.download = firstDone.outputFileName;
                    els.downloadLabel.textContent = "Download " + firstDone.outputFileName;
                } else {
                    els.downloadLink.hidden = true;
                    els.downloadLink.removeAttribute("href");
                }
            } else {
                // Multi-file completion without a ZIP/PDF bundle must not pretend to download the batch via firstDone.
                els.downloadLink.hidden = true;
                els.downloadLink.removeAttribute("href");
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
        renderHistoryNotice();
        renderActions(stats);
    }

    function bindEvents() {
        els.convertBtn.addEventListener("click", orchestrator.handleConvert);
        els.cancelBtn.addEventListener("click", orchestrator.handleCancelAll);
        els.otherFormatBtn.addEventListener("click", handleConvertOtherFormat);
        els.convertAnotherBtn.addEventListener("click", handleClear);
    }

    return { render, renderComparisonAndStatus, renderHistoryNotice, bindEvents };
}
