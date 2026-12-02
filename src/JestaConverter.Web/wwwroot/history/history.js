(function () {
    "use strict";

    var state = {
        entries: [],
        filter: "all",
        search: "",
        confirmClear: false,
        isClearing: false,
        notice: null
    };

    var els = {
        navCount: document.getElementById("jc-history-count"),
        totalPill: document.getElementById("jc-total-pill"),
        downloadablePill: document.getElementById("jc-downloadable-pill"),
        clearHistoryBtn: document.getElementById("jc-clear-history-btn"),
        confirmBanner: document.getElementById("jc-confirm-banner"),
        confirmTitle: document.getElementById("jc-confirm-title"),
        confirmCancelBtn: document.getElementById("jc-confirm-cancel-btn"),
        confirmClearBtn: document.getElementById("jc-confirm-clear-btn"),
        noticeBanner: document.getElementById("jc-notice-banner"),
        noticeText: document.getElementById("jc-notice-text"),
        noticeDismissBtn: document.getElementById("jc-notice-dismiss-btn"),
        emptyPanel: document.getElementById("jc-empty-panel"),
        historyPanel: document.getElementById("jc-history-panel"),
        filterGroup: document.getElementById("jc-filter-group"),
        searchInput: document.getElementById("jc-search-input"),
        noMatches: document.getElementById("jc-no-matches"),
        resetFiltersBtn: document.getElementById("jc-reset-filters-btn"),
        tableWrap: document.getElementById("jc-table-wrap"),
        tbody: document.getElementById("jc-history-tbody")
    };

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

    function formatDuration(ms) {
        if (typeof ms !== "number" || !isFinite(ms) || ms < 0) {
            return "";
        }
        if (ms < 1000) {
            return Math.round(ms) + " ms";
        }
        return (ms / 1000).toFixed(2) + " s";
    }

    function formatTimestamp(ms) {
        if (!ms) {
            return "—";
        }
        try {
            return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        } catch (e) {
            return "—";
        }
    }

    function computeDelta(sourceBytes, outputBytes) {
        if (typeof sourceBytes !== "number" || sourceBytes <= 0 || typeof outputBytes !== "number") {
            return null;
        }
        var diff = outputBytes - sourceBytes;
        var pct = Math.round((Math.abs(diff) / sourceBytes) * 100);
        if (diff < 0) {
            return { label: "-" + pct + "% smaller", cls: "jc-size-delta-down" };
        }
        if (diff > 0) {
            return { label: "+" + pct + "% larger", cls: "jc-size-delta-up" };
        }
        return { label: "Same size", cls: "jc-size-delta-same" };
    }

    function getFilteredEntries() {
        var q = state.search.trim().toLowerCase();
        return state.entries.filter(function (entry) {
            if (state.filter !== "all" && entry.status !== state.filter) {
                return false;
            }
            if (!q) {
                return true;
            }
            var haystack = [
                entry.sourceFileName,
                entry.outputFileName,
                entry.sourceFormatName,
                entry.targetFormatName
            ].join(" ").toLowerCase();
            return haystack.indexOf(q) >= 0;
        });
    }

    function countByStatus(status) {
        if (status === "all") {
            return state.entries.length;
        }
        var total = 0;
        for (var i = 0; i < state.entries.length; i++) {
            if (state.entries[i].status === status) {
                total++;
            }
        }
        return total;
    }

    function renderHeader() {
        var total = state.entries.length;
        var downloadable = 0;
        for (var i = 0; i < total; i++) {
            if (state.entries[i].status === "completed" && state.entries[i].hasOutputBlob) {
                downloadable++;
            }
        }

        els.totalPill.textContent = total + (total === 1 ? " entry" : " entries");
        els.downloadablePill.hidden = downloadable === 0;
        els.downloadablePill.textContent = downloadable + " downloadable";
        els.clearHistoryBtn.hidden = total === 0;
        els.clearHistoryBtn.disabled = state.isClearing;

        els.navCount.hidden = total === 0;
        els.navCount.textContent = String(total);
        els.navCount.setAttribute("aria-label", total + " session conversions");
    }

    function renderBanners() {
        els.confirmBanner.hidden = !state.confirmClear;
        if (state.confirmClear) {
            var total = state.entries.length;
            els.confirmTitle.textContent = "Clear all " + total + " session history " + (total === 1 ? "entry" : "entries") + "?";
            els.confirmCancelBtn.disabled = state.isClearing;
            els.confirmClearBtn.disabled = state.isClearing;
            els.confirmClearBtn.textContent = state.isClearing ? "Clearing…" : "Confirm clear";
        }

        els.noticeBanner.hidden = !state.notice;
        if (state.notice) {
            els.noticeText.textContent = state.notice;
        }
    }

    function renderFilters() {
        var filters = [
            { id: "all", label: "All" },
            { id: "completed", label: "Completed" },
            { id: "failed", label: "Failed" },
            { id: "cancelled", label: "Cancelled" }
        ];

        els.filterGroup.innerHTML = "";
        filters.forEach(function (f) {
            var count = countByStatus(f.id);
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "jc-filter-btn" + (state.filter === f.id ? " jc-filter-active" : "");
            btn.setAttribute("aria-pressed", String(state.filter === f.id));

            var labelSpan = document.createElement("span");
            labelSpan.textContent = f.label;
            var countSpan = document.createElement("span");
            countSpan.className = "jc-mono jc-filter-count";
            countSpan.textContent = String(count);

            btn.appendChild(labelSpan);
            btn.appendChild(countSpan);
            btn.addEventListener("click", function () {
                state.filter = f.id;
                renderTable();
                renderFilters();
            });
            els.filterGroup.appendChild(btn);
        });
    }

    function renderStatusPill(status) {
        var pill = document.createElement("span");
        pill.className = "jc-pill";
        if (status === "completed") {
            pill.classList.add("jc-pill-emerald");
            pill.textContent = "Completed";
        } else if (status === "cancelled") {
            pill.classList.add("jc-pill-amber");
            pill.textContent = "Cancelled";
        } else {
            pill.classList.add("jc-pill-danger");
            pill.textContent = "Failed";
        }
        return pill;
    }

    function getHistoryRowSignature(entry) {
        return [
            entry.sourceFileName || "",
            entry.outputFileName || "",
            entry.sourceFormatName || "",
            entry.targetFormatName || "",
            typeof entry.sourceSizeBytes === "number" ? entry.sourceSizeBytes : "",
            typeof entry.outputSizeBytes === "number" ? entry.outputSizeBytes : "",
            entry.status || "",
            entry.hasOutputBlob ? 1 : 0,
            entry.errorMessage || "",
            entry.createdAtMs || "",
            entry.durationMs || ""
        ].join("|");
    }

    function createHistoryRow(entry, signature) {
        var tr = document.createElement("tr");
        tr.setAttribute("role", "row");
        tr.dataset.entryId = String(entry.id);
        tr.dataset.rowSignature = signature;

        // File column
        var tdFile = document.createElement("td");
        tdFile.className = "jc-file-cell";
        var filePrimary = document.createElement("div");
        filePrimary.className = "jc-file-primary jc-truncate jc-mono";
        filePrimary.textContent = entry.sourceFileName;
        filePrimary.title = entry.sourceFileName;
        tdFile.appendChild(filePrimary);

        if (entry.status === "completed" && entry.outputFileName) {
            var fileSub = document.createElement("div");
            fileSub.className = "jc-file-sub jc-truncate jc-mono";
            fileSub.textContent = "→ " + entry.outputFileName;
            fileSub.title = entry.outputFileName;
            tdFile.appendChild(fileSub);
        } else if (entry.errorMessage) {
            var fileErr = document.createElement("div");
            fileErr.className = "jc-file-error";
            fileErr.textContent = entry.errorMessage;
            tdFile.appendChild(fileErr);
        }
        tr.appendChild(tdFile);

        // Conversion column
        var tdConv = document.createElement("td");
        tdConv.className = "jc-conversion-cell";
        var convPill = document.createElement("span");
        convPill.className = "jc-pill jc-pill-neutral jc-mono";
        convPill.textContent = (entry.sourceFormatName || "?") + " → " + (entry.targetFormatName || "?");
        tdConv.appendChild(convPill);
        tr.appendChild(tdConv);

        // Size column
        var tdSize = document.createElement("td");
        tdSize.className = "jc-size-cell jc-mono";
        if (typeof entry.sourceSizeBytes === "number" && typeof entry.outputSizeBytes === "number") {
            var sizeLine = document.createElement("div");
            sizeLine.textContent = formatBytes(entry.sourceSizeBytes) + " → " + formatBytes(entry.outputSizeBytes);
            tdSize.appendChild(sizeLine);
            var delta = computeDelta(entry.sourceSizeBytes, entry.outputSizeBytes);
            if (delta) {
                var deltaEl = document.createElement("div");
                deltaEl.className = "jc-size-delta " + delta.cls;
                deltaEl.textContent = delta.label;
                tdSize.appendChild(deltaEl);
            }
        } else if (typeof entry.sourceSizeBytes === "number") {
            tdSize.textContent = formatBytes(entry.sourceSizeBytes);
        } else {
            tdSize.textContent = "—";
        }
        tr.appendChild(tdSize);

        // Status column
        var tdStatus = document.createElement("td");
        tdStatus.className = "jc-status-cell";
        tdStatus.appendChild(renderStatusPill(entry.status));
        tr.appendChild(tdStatus);

        // Time column
        var tdTime = document.createElement("td");
        tdTime.className = "jc-time-cell";
        var timePrimary = document.createElement("div");
        timePrimary.className = "jc-time-primary jc-mono";
        timePrimary.textContent = formatTimestamp(entry.createdAtMs);
        tdTime.appendChild(timePrimary);

        var dur = formatDuration(entry.durationMs);
        if (dur) {
            var timeSub = document.createElement("div");
            timeSub.className = "jc-time-sub jc-mono";
            timeSub.textContent = dur;
            tdTime.appendChild(timeSub);
        }
        tr.appendChild(tdTime);

        // Action column
        var tdAction = document.createElement("td");
        tdAction.className = "jc-col-action";
        var actionWrap = document.createElement("div");
        actionWrap.className = "jc-row-actions";

        if (entry.status === "completed" && entry.hasOutputBlob) {
            var dlBtn = document.createElement("button");
            dlBtn.type = "button";
            dlBtn.className = "jc-btn-secondary jc-btn-sm";
            dlBtn.textContent = "Download";
            dlBtn.addEventListener("click", function () {
                if (window.JestaLocalHistory) {
                    window.JestaLocalHistory.triggerDownload(entry.id);
                }
            });
            actionWrap.appendChild(dlBtn);
        } else if (entry.status === "completed") {
            var unavail = document.createElement("span");
            unavail.className = "jc-mono jc-meta-muted";
            unavail.textContent = "Unavailable";
            actionWrap.appendChild(unavail);
        } else {
            var retryLink = document.createElement("a");
            retryLink.className = "jc-btn-secondary jc-btn-sm";
            // The fragment stays in the browser; Converter resolves it from local history.
            retryLink.href = "/converter#retry=" + encodeURIComponent(entry.id);
            retryLink.textContent = "Retry";
            actionWrap.appendChild(retryLink);
        }

        var removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "jc-btn-ghost jc-btn-sm jc-history-remove-btn";
        removeBtn.textContent = "Remove";
        removeBtn.setAttribute("aria-label", "Remove " + (entry.sourceFileName || "entry") + " from history");
        removeBtn.addEventListener("click", function () {
            if (!window.JestaLocalHistory || typeof window.JestaLocalHistory.remove !== "function") {
                return;
            }
            removeBtn.disabled = true;
            window.JestaLocalHistory.remove(entry.id).then(function () {
                state.entries = state.entries.filter(function (item) { return item.id !== entry.id; });
                state.notice = "Removed " + (entry.sourceFileName || "entry") + " from session history.";
                render();
            }).catch(function () {
                removeBtn.disabled = false;
            });
        });
        actionWrap.appendChild(removeBtn);

        tdAction.appendChild(actionWrap);
        tr.appendChild(tdAction);
        for (var cell of tr.cells) {
            cell.setAttribute("role", "cell");
        }
        return tr;
    }

    function renderTable() {
        var total = state.entries.length;
        els.emptyPanel.hidden = total > 0;
        els.historyPanel.hidden = total === 0;
        if (total === 0) {
            els.tbody.replaceChildren();
            return;
        }

        var filtered = getFilteredEntries();
        els.noMatches.hidden = filtered.length > 0;
        els.tableWrap.hidden = filtered.length === 0;
        if (filtered.length === 0) {
            els.tbody.replaceChildren();
            return;
        }

        var existingById = new Map();
        Array.prototype.forEach.call(els.tbody.children, function (row) {
            if (row.dataset && row.dataset.entryId) {
                existingById.set(row.dataset.entryId, row);
            }
        });

        var nextRows = filtered.map(function (entry) {
            var key = String(entry.id);
            var sig = getHistoryRowSignature(entry);
            var existing = existingById.get(key);
            if (existing && existing.dataset.rowSignature === sig) {
                return existing;
            }
            return createHistoryRow(entry, sig);
        });

        var unchangedOrder = els.tbody.children.length === nextRows.length &&
            nextRows.every(function (row, index) { return els.tbody.children[index] === row; });
        if (!unchangedOrder) {
            els.tbody.replaceChildren.apply(els.tbody, nextRows);
        }
    }

    function render() {
        renderHeader();
        renderBanners();
        renderFilters();
        renderTable();
    }

    function loadHistory() {
        if (!window.JestaLocalHistory) {
            render();
            return;
        }
        window.JestaLocalHistory.list().then(function (entries) {
            state.entries = entries || [];
            render();
        }).catch(function () {
            state.entries = [];
            render();
        });
    }

    function bindEvents() {
        els.clearHistoryBtn.addEventListener("click", function () {
            state.notice = null;
            state.confirmClear = true;
            renderBanners();
            els.confirmCancelBtn.focus();
        });

        els.confirmCancelBtn.addEventListener("click", function () {
            state.confirmClear = false;
            renderBanners();
            if (els.clearHistoryBtn) {
                els.clearHistoryBtn.focus();
            }
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape" && state.confirmClear && !state.isClearing) {
                state.confirmClear = false;
                renderBanners();
                if (els.clearHistoryBtn) {
                    els.clearHistoryBtn.focus();
                }
            }
        });

        els.confirmClearBtn.addEventListener("click", function () {
            if (state.isClearing || !window.JestaLocalHistory) {
                return;
            }
            state.isClearing = true;
            render();

            window.JestaLocalHistory.clear().then(function () {
                state.entries = [];
                state.confirmClear = false;
                state.filter = "all";
                state.search = "";
                els.searchInput.value = "";
                state.notice = "Browser-session history and local output files were cleared.";
            }).finally(function () {
                state.isClearing = false;
                render();
            });
        });

        els.noticeDismissBtn.addEventListener("click", function () {
            state.notice = null;
            renderBanners();
        });

        els.searchInput.addEventListener("input", function (event) {
            state.search = event.target.value || "";
            renderTable();
        });

        els.resetFiltersBtn.addEventListener("click", function () {
            state.filter = "all";
            state.search = "";
            els.searchInput.value = "";
            renderFilters();
            renderTable();
        });

        if (window.JestaLocalHistory && typeof window.JestaLocalHistory.onChange === "function") {
            window.JestaLocalHistory.onChange(loadHistory);
        }
    }

    bindEvents();
    loadHistory();
})();
