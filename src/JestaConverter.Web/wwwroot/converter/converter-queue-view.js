import { formatBytes } from "./converter-formatters.js";

function createQueueDownload(output, label) {
    const link = document.createElement("a");
    link.className = "jc-queue-action-btn jc-queue-action-download";
    link.href = output.url;
    link.download = output.filename;
    link.textContent = label;
    link.setAttribute("aria-label", "Download " + output.filename);
    return link;
}

export function createQueueView(queue, orchestrator) {
    const els = {
        sourceLabel: document.getElementById("jc-source-label"),
        replaceBtn: document.getElementById("jc-replace-btn"),
        clearBtn: document.getElementById("jc-clear-btn"),
        dropWell: document.getElementById("jc-drop-well"),
        fileInput: document.getElementById("jc-file-input"),
        wellEmpty: document.getElementById("jc-well-empty"),
        dropHeading: document.getElementById("jc-drop-heading"),
        dropSub: document.getElementById("jc-drop-sub"),
        dropCtaWrap: document.querySelector("#jc-well-empty .jc-drop-cta-wrap"),
        idleTypePill: document.getElementById("jc-idle-type-pill"),
        idleLimitPill: document.getElementById("jc-idle-limit-pill"),
        wellValidating: document.getElementById("jc-well-validating"),
        validatingHeading: document.getElementById("jc-validating-heading"),
        validatingSub: document.getElementById("jc-validating-sub"),
        dropScrim: document.getElementById("jc-drop-scrim"),
        dropScrimLabel: document.getElementById("jc-drop-scrim-label"),
        queueTableWrap: document.getElementById("jc-queue-table-wrap"),
        queueTbody: document.getElementById("jc-queue-tbody")
    };

    const {
        state,
        getCategoryConfig,
        isSpreadsheetCategory,
        isDocumentCategory,
        isAudioCategory,
        isVideoCategory,
        isBatchMode,
        getSingleItem,
        hasStagedFiles,
        isBusy,
        getBatchStats,
        handleFilesSelected,
        handleRemoveItem,
        requestClear,
        handleClear
    } = queue;

    function isTouchDropContext() {
        if (typeof window.matchMedia !== "function") {
            return false;
        }
        return window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(hover: none)").matches;
    }

    function getQueueRowSignature(item, isFirst, busy) {
        return [
            item.name,
            item.size,
            item.format ? item.format.displayName : "",
            item.status,
            item.errorMessage || "",
            item.outputSizeBytes != null ? item.outputSizeBytes : "",
            item.outputUrl || "",
            item.outputFileName || "",
            Array.isArray(item.extraOutputs) ? item.extraOutputs.length : 0,
            isFirst && state.batchArtifact?.kind === "pdf" ? state.batchArtifact.filename : "",
            busy ? 1 : 0
        ].join("|");
    }

    function createQueueRow(item, signature, busy) {
        const tr = document.createElement("tr");
        tr.setAttribute("role", "row");
        tr.dataset.itemId = String(item.id);
        tr.dataset.rowSignature = signature;

        const nameTd = document.createElement("td");
        nameTd.className = "jc-mono";
        nameTd.textContent = item.name;
        nameTd.title = item.name;
        if (item.status === "failed" && item.errorMessage) {
            const errDiv = document.createElement("div");
            errDiv.className = "jc-queue-row-error";
            errDiv.textContent = item.errorMessage;
            nameTd.appendChild(errDiv);
        }
        tr.appendChild(nameTd);

        const fmtTd = document.createElement("td");
        fmtTd.className = "jc-mono";
        fmtTd.textContent = item.format ? item.format.displayName : "—";
        tr.appendChild(fmtTd);

        const sizeTd = document.createElement("td");
        sizeTd.className = "jc-mono";
        if (item.status === "completed" && item.outputSizeBytes != null) {
            sizeTd.textContent = formatBytes(item.size) + " → " + formatBytes(item.outputSizeBytes);
        } else {
            sizeTd.textContent = formatBytes(item.size);
        }
        tr.appendChild(sizeTd);

        const statusTd = document.createElement("td");
        const pill = document.createElement("span");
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

        const actTd = document.createElement("td");
        actTd.className = "jc-queue-col-action";
        const actWrap = document.createElement("div");
        actWrap.className = "jc-queue-cell-actions";

        if (item.status === "converting") {
            const cancelBtn = document.createElement("button");
            cancelBtn.type = "button";
            cancelBtn.className = "jc-queue-action-btn jc-queue-action-danger";
            cancelBtn.textContent = "Cancel";
            cancelBtn.setAttribute("aria-label", "Cancel " + item.name);
            cancelBtn.addEventListener("click", () => {
                orchestrator.handleCancelSingleItem(item.id);
            });
            actWrap.appendChild(cancelBtn);
        } else if (item.status === "completed") {
            const outputs = [];
            if (item.outputUrl) {
                outputs.push({ url: item.outputUrl, filename: item.outputFileName });
            } else if (item === state.queue[0] && state.batchArtifact?.kind === "pdf") {
                outputs.push(state.batchArtifact);
            }
            outputs.push(...(item.extraOutputs || []));
            if (outputs.length > 1) {
                // Keep the row compact while making each fallback download keyboard-accessible.
                const details = document.createElement("details");
                details.className = "jc-save-pages-details";
                const summary = document.createElement("summary");
                summary.textContent = "Save pages";
                details.appendChild(summary);
                const list = document.createElement("div");
                list.className = "jc-save-pages-list";
                for (const output of outputs) {
                    const line = document.createElement("div");
                    line.appendChild(createQueueDownload(output, output.filename));
                    list.appendChild(line);
                }
                details.appendChild(list);
                actWrap.appendChild(details);
            } else if (outputs.length === 1) {
                actWrap.appendChild(createQueueDownload(outputs[0], "Save"));
            }
        }

        if (!busy) {
            const rmBtn = document.createElement("button");
            rmBtn.type = "button";
            rmBtn.className = "jc-queue-action-btn";
            rmBtn.textContent = "×";
            rmBtn.title = "Remove from queue";
            rmBtn.setAttribute("aria-label", "Remove " + item.name);
            rmBtn.addEventListener("click", () => {
                handleRemoveItem(item.id);
            });
            actWrap.appendChild(rmBtn);
        }

        actTd.appendChild(actWrap);
        tr.appendChild(actTd);
        for (const cell of tr.cells) {
            cell.setAttribute("role", "cell");
        }
        return tr;
    }

    function renderQueueTable() {
        const tableWrap = els.queueTableWrap || document.getElementById("jc-queue-table-wrap");
        const tbody = els.queueTbody || document.getElementById("jc-queue-tbody");
        const hasItems = Array.isArray(state.queue) && state.queue.length > 0;
        if (tableWrap) {
            tableWrap.hidden = !hasItems;
        }
        if (!tbody) {
            return;
        }
        if (!hasItems) {
            tbody.replaceChildren();
            return;
        }

        const busy = isBusy();
        const existingById = new Map();
        for (const row of Array.from(tbody.children)) {
            if (row.dataset?.itemId) {
                existingById.set(row.dataset.itemId, row);
            }
        }

        const nextRows = state.queue.map((item, idx) => {
            const key = String(item.id);
            const sig = getQueueRowSignature(item, idx === 0, busy);
            const existing = existingById.get(key);
            if (existing && existing.dataset.rowSignature === sig) {
                return existing;
            }
            return createQueueRow(item, sig, busy);
        });

        const unchangedOrder = tbody.children.length === nextRows.length &&
            nextRows.every((row, index) => tbody.children[index] === row);
        if (!unchangedOrder) {
            tbody.replaceChildren(...nextRows);
        }
    }

    function render(stats) {
        const currentStats = stats || getBatchStats();
        const cfg = getCategoryConfig();
        const isSheet = isSpreadsheetCategory();
        const isDoc = isDocumentCategory();
        const isAudio = isAudioCategory();
        const isVideo = isVideoCategory();
        const single = getSingleItem();
        const batch = isBatchMode();
        const staged = hasStagedFiles();
        const busy = isBusy();

        if (els.fileInput) {
            els.fileInput.disabled = busy;
            if (els.fileInput.accept !== cfg.accept) {
                els.fileInput.accept = cfg.accept;
            }
        }
        if (els.clearBtn) els.clearBtn.disabled = busy;
        if (els.replaceBtn) {
            els.replaceBtn.disabled = busy;
            els.replaceBtn.setAttribute("aria-disabled", busy ? "true" : "false");
        }

        if (els.sourceLabel) {
            if (batch) {
                els.sourceLabel.textContent = currentStats.totalCount + " " + cfg.plural + " queued";
            } else if (single) {
                els.sourceLabel.textContent = single.name;
            } else {
                els.sourceLabel.textContent = cfg.name || cfg.label;
            }
            els.sourceLabel.hidden = false;
        }
        if (els.replaceBtn) els.replaceBtn.hidden = !staged;
        if (els.clearBtn) els.clearBtn.hidden = !staged;

        if (batch) {
            if (els.replaceBtn) els.replaceBtn.textContent = "Add files";
            if (els.clearBtn) els.clearBtn.textContent = "Clear all";
        } else if (single) {
            if (els.replaceBtn) els.replaceBtn.textContent = "Add more";
            if (els.clearBtn) els.clearBtn.textContent = "Clear";
        }

        els.dropWell.classList.add("jc-checkerboard-subtle");
        els.dropWell.classList.remove("jc-checkerboard");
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

        const touchOnly = isTouchDropContext();
        if (els.dropSub) {
            els.dropSub.hidden = staged;
            els.dropSub.textContent = touchOnly ? "Tap anywhere here to browse" : "Click anywhere here to browse";
        }
        if (els.dropCtaWrap) {
            els.dropCtaWrap.hidden = staged;
        }

        els.dropHeading.textContent = state.dragDepth > 0
            ? "Release to add files to queue"
            : (staged
                ? (touchOnly ? ("Tap to add more " + cfg.plural) : ("Drop more " + cfg.plural + " or click to browse"))
                : (state.retryFileName ? "Choose the original file to retry" : (touchOnly ? "Choose files to convert" : "Drag & drop files")));

        if (els.idleTypePill) {
            const typeLabel = cfg.id === "audio"
                ? "Audio"
                : (cfg.singular ? cfg.singular.charAt(0).toUpperCase() + cfg.singular.slice(1) : cfg.label);
            els.idleTypePill.textContent = typeLabel;
        }
        if (els.idleLimitPill) {
            els.idleLimitPill.textContent = cfg.maxFileSizeLabel;
        }

        renderQueueTable();
    }

    function bindEvents() {
        if (els.fileInput) {
            els.fileInput.addEventListener("change", (event) => {
                state.dragDepth = 0;
                const files = event.target.files;
                if (files && files.length > 0) {
                    handleFilesSelected(files);
                }
            });
        }

        els.dropWell.addEventListener("dragenter", (event) => {
            event.preventDefault();
            if (isBusy()) {
                return;
            }
            state.dragDepth++;
            render(getBatchStats());
        });

        els.dropWell.addEventListener("dragover", (event) => {
            event.preventDefault();
            if (!isBusy() && state.dragDepth === 0) {
                state.dragDepth = 1;
                render(getBatchStats());
            }
        });

        els.dropWell.addEventListener("dragleave", (event) => {
            event.preventDefault();
            state.dragDepth = Math.max(0, state.dragDepth - 1);
            render(getBatchStats());
        });

        els.dropWell.addEventListener("drop", (event) => {
            event.preventDefault();
            state.dragDepth = 0;
            render(getBatchStats());
            if (isBusy()) {
                return;
            }
            const dt = event.dataTransfer;
            if (dt && dt.files && dt.files.length > 0) {
                handleFilesSelected(dt.files);
            }
        });

        if (els.replaceBtn && els.fileInput) {
            els.replaceBtn.addEventListener("click", () => {
                if (!isBusy()) {
                    els.fileInput.click();
                }
            });
        }

        if (els.clearBtn) {
            els.clearBtn.addEventListener("click", requestClear);
        }
    }

    function resetFileInput() {
        if (els.fileInput) {
            els.fileInput.value = "";
        }
    }

    return { render, bindEvents, resetFileInput };
}
