import { computeDelta } from "./converter-formatters.js";
import { createConverterQueue } from "./converter-queue.js";
import { createConverterOrchestrator } from "./converter-orchestrator.js";
import { createQueueView } from "./converter-queue-view.js";
import { createFormatPicker } from "./converter-format-picker.js";
import { createOptionsPanel } from "./converter-options-panel.js";
import { createStatusView } from "./converter-status-view.js";

const els = {
    historyCount: document.getElementById("jc-history-count"),
    pageTitle: document.getElementById("jc-page-title"),
    categoryTabs: document.getElementById("jc-category-tabs"),
    workspacePanel: document.getElementById("jc-workspace-panel"),
    tabImage: document.getElementById("jc-tab-image"),
    tabSpreadsheet: document.getElementById("jc-tab-spreadsheet"),
    tabDocument: document.getElementById("jc-tab-document"),
    tabAudio: document.getElementById("jc-tab-audio"),
    tabVideo: document.getElementById("jc-tab-video")
};

let queueView;
let formatPicker;
let optionsPanel;
let statusView;

const queue = createConverterQueue(render, () => {
    if (queueView) {
        queueView.resetFileInput();
    }
});

const {
    caps,
    state,
    getCategoryConfig,
    isMediaCategory,
    findFormatAcrossAllCategories,
    revokeAllQueueUrls,
    isBusy,
    switchCategory,
    getBatchStats
} = queue;

const orchestrator = createConverterOrchestrator(
    queue,
    render,
    () => {
        if (statusView) {
            statusView.renderComparisonAndStatus(getBatchStats(), null);
        }
    },
    recordHistoryEntry
);

queueView = createQueueView(queue, orchestrator);
formatPicker = createFormatPicker(queue, render);
optionsPanel = createOptionsPanel(queue, render);
statusView = createStatusView(queue, orchestrator);

function renderCategoryHeader() {
    const cfg = getCategoryConfig();
    if (els.pageTitle) {
        els.pageTitle.textContent = cfg.title;
    }
    const busy = isBusy();
    const categoryTabs = [
        { el: els.tabImage, category: "image" },
        { el: els.tabSpreadsheet, category: "spreadsheet" },
        { el: els.tabDocument, category: "document" },
        { el: els.tabAudio, category: "audio" },
        { el: els.tabVideo, category: "video" }
    ];
    let activeTab = null;
    categoryTabs.forEach((entry) => {
        if (!entry.el) {
            return;
        }
        const isActive = state.category === entry.category;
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
}

function render() {
    const stats = getBatchStats();
    const delta = stats.completedCount > 0
        ? computeDelta(stats.completedSourceBytes, stats.completedOutputBytes)
        : null;

    renderCategoryHeader();
    queueView.render(stats);
    formatPicker.render();
    optionsPanel.render();
    statusView.render(stats, delta);
}

function initFromQuery() {
    const params = new URLSearchParams(window.location.search);
    const categoryParam = (params.get("category") || "").trim().toLowerCase();
    const targetParam = params.get("target") || params.get("to");
    const retryParam = params.get("retry");

    if (categoryParam && caps.getCategory(categoryParam)) {
        state.category = categoryParam;
    }
    const matchedTarget = findFormatAcrossAllCategories(targetParam);
    if (matchedTarget) {
        state.category = matchedTarget.category;
        state.preferredTarget = matchedTarget.format;
    } else {
        state.preferredTarget = null;
    }
    state.retryFileName = retryParam && retryParam.trim() ? retryParam.trim() : null;
}

function bindTabControls() {
    const inspTabFormat = document.getElementById("jc-insp-tab-format");
    const inspTabOptions = document.getElementById("jc-insp-tab-options");
    const inspPanelFormat = document.getElementById("jc-insp-panel-format");
    const inspPanelOptions = document.getElementById("jc-insp-panel-options");
    if (inspTabFormat && inspTabOptions && inspPanelFormat && inspPanelOptions) {
        const inspectorTabs = [inspTabFormat, inspTabOptions];
        const inspectorOrder = ["format", "options"];
        const setInspectorTab = (tab, focusTab) => {
            const isFormat = tab === "format";
            inspTabFormat.classList.toggle("active", isFormat);
            inspTabFormat.setAttribute("aria-selected", String(isFormat));
            inspTabFormat.setAttribute("aria-controls", "jc-insp-panel-format");
            inspTabFormat.tabIndex = isFormat ? 0 : -1;
            inspTabOptions.classList.toggle("active", !isFormat);
            inspTabOptions.setAttribute("aria-selected", String(!isFormat));
            inspTabOptions.setAttribute("aria-controls", "jc-insp-panel-options");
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
        };
        const onInspectorKeydown = (event) => {
            const current = event.currentTarget === inspTabOptions ? "options" : "format";
            const idx = inspectorOrder.indexOf(current);
            let nextIdx = -1;
            if (event.key === "ArrowRight") nextIdx = (idx + 1) % inspectorOrder.length;
            else if (event.key === "ArrowLeft") nextIdx = (idx - 1 + inspectorOrder.length) % inspectorOrder.length;
            else if (event.key === "Home") nextIdx = 0;
            else if (event.key === "End") nextIdx = inspectorOrder.length - 1;
            if (nextIdx < 0) return;
            event.preventDefault();
            setInspectorTab(inspectorOrder[nextIdx], true);
        };
        setInspectorTab("format");
        inspectorTabs.forEach((tabEl) => tabEl.addEventListener("keydown", onInspectorKeydown));
        inspTabFormat.addEventListener("click", () => setInspectorTab("format"));
        inspTabOptions.addEventListener("click", () => setInspectorTab("options"));
    }

    const categoryOrder = ["image", "spreadsheet", "document", "audio", "video"];
    const categoryTabEls = [els.tabImage, els.tabSpreadsheet, els.tabDocument, els.tabAudio, els.tabVideo];
    if (els.categoryTabs) {
        els.categoryTabs.addEventListener("keydown", (event) => {
            const currentEl = event.target && event.target.getAttribute ? event.target : null;
            const currentCategory = currentEl ? currentEl.getAttribute("data-category") : null;
            const idx = categoryOrder.indexOf(currentCategory);
            if (idx < 0) return;
            let nextIdx = -1;
            if (event.key === "ArrowRight") nextIdx = (idx + 1) % categoryOrder.length;
            else if (event.key === "ArrowLeft") nextIdx = (idx - 1 + categoryOrder.length) % categoryOrder.length;
            else if (event.key === "Home") nextIdx = 0;
            else if (event.key === "End") nextIdx = categoryOrder.length - 1;
            if (nextIdx < 0) return;
            event.preventDefault();
            const nextTab = categoryTabEls[nextIdx];
            if (nextTab) nextTab.focus();
            switchCategory(categoryOrder[nextIdx]);
        });
    }
    categoryTabEls.forEach((tabEl, idx) => {
        if (tabEl) {
            tabEl.addEventListener("click", () => switchCategory(categoryOrder[idx]));
        }
    });
}

function updateHistoryBadge(count) {
    if (!els.historyCount) {
        return;
    }
    const n = Number(count) || 0;
    els.historyCount.hidden = n <= 0;
    els.historyCount.textContent = String(n);
    els.historyCount.setAttribute("aria-label", n + " session conversions");
}

function refreshHistoryCount() {
    if (!window.JestaLocalHistory) {
        return;
    }
    window.JestaLocalHistory.getCount().then(updateHistoryBadge).catch(() => updateHistoryBadge(0));
}

function recordHistoryEntry(entry) {
    if (!window.JestaLocalHistory) {
        return;
    }
    window.JestaLocalHistory.add(entry).then((res) => {
        if (res && typeof res.count === "number") {
            updateHistoryBadge(res.count);
        }
    }).catch(() => {
        // Non-fatal: conversion output is still directly downloadable in-page.
    });
}

initFromQuery();
bindTabControls();
queueView.bindEvents();
formatPicker.bindEvents();
optionsPanel.bindEvents();
statusView.bindEvents();

window.addEventListener("pagehide", (event) => {
    if (!event.persisted) {
        orchestrator.handleCancelAll();
        revokeAllQueueUrls();
    }
});

if (window.JestaConverterEngine && typeof window.JestaConverterEngine.onStatusChange === "function") {
    window.JestaConverterEngine.onStatusChange((status) => {
        state.engineStatus = status;
        if (isBusy()) render();
    }, "image");
    window.JestaConverterEngine.onStatusChange((status) => {
        state.mediaEngineStatus = status;
        if (isBusy() && isMediaCategory()) render();
    }, "media");
}

if (window.JestaLocalHistory) {
    window.JestaLocalHistory.init().then((info) => {
        if (info && typeof info.count === "number") {
            updateHistoryBadge(info.count);
        }
    }).catch(() => {});
    window.JestaLocalHistory.onChange(refreshHistoryCount);
}

render();
