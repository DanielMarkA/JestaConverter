(function () {
    "use strict";

    var limits = globalThis.jestaBrowserContracts.limits;
    var DEFAULTS_KEY = "jc-workbench-defaults";
    var DEFAULT_SETTINGS = {
        defaultQuality: limits.defaultQuality,
        stripMetadata: false
    };

    var els = {
        limitsPill: document.getElementById("jc-settings-limits-pill"),
        historyLimit: document.getElementById("jc-history-limit"),
        themeButtons: Array.prototype.slice.call(document.querySelectorAll("[data-theme-pref]")),
        themeSystemDesc: document.getElementById("jc-theme-system-desc"),
        qualityInput: document.getElementById("jc-default-quality"),
        qualityVal: document.getElementById("jc-default-quality-val"),
        stripMetaInput: document.getElementById("jc-default-strip-meta"),
        defaultsResetBtn: document.getElementById("jc-defaults-reset-btn"),
        defaultsSaved: document.getElementById("jc-defaults-saved"),
        statEntries: document.getElementById("jc-stat-entries"),
        statOutputs: document.getElementById("jc-stat-outputs"),
        statBytes: document.getElementById("jc-stat-bytes"),
        statQuota: document.getElementById("jc-stat-quota"),
        storageRefreshBtn: document.getElementById("jc-storage-refresh-btn"),
        clearIdle: document.getElementById("jc-clear-idle"),
        clearRequestBtn: document.getElementById("jc-clear-request-btn"),
        clearConfirm: document.getElementById("jc-clear-confirm"),
        clearConfirmTitle: document.getElementById("jc-clear-confirm-title"),
        clearCancelBtn: document.getElementById("jc-clear-cancel-btn"),
        clearConfirmBtn: document.getElementById("jc-clear-confirm-btn"),
        storageNotice: document.getElementById("jc-storage-notice"),
        storageNoticeText: document.getElementById("jc-storage-notice-text"),
        storageNoticeDismiss: document.getElementById("jc-storage-notice-dismiss"),
        swStatus: document.getElementById("jc-sw-status"),
        magickStatus: document.getElementById("jc-magick-status"),
        ffmpegStatus: document.getElementById("jc-ffmpeg-status"),
        cacheNames: document.getElementById("jc-cache-names"),
        cacheWarmBtn: document.getElementById("jc-cache-warm-btn"),
        cacheResetBtn: document.getElementById("jc-cache-reset-btn"),
        cacheConfirm: document.getElementById("jc-cache-confirm"),
        cacheCancelBtn: document.getElementById("jc-cache-cancel-btn"),
        cacheConfirmBtn: document.getElementById("jc-cache-confirm-btn"),
        cacheNotice: document.getElementById("jc-cache-notice"),
        cacheNoticeText: document.getElementById("jc-cache-notice-text"),
        cacheNoticeDismiss: document.getElementById("jc-cache-notice-dismiss")
    };

    var saveNoticeTimer = null;
    var cachedEntryCount = 0;

    function formatBytes(bytes) {
        if (typeof bytes !== "number" || !isFinite(bytes) || bytes < 0) {
            return "0 B";
        }
        if (bytes < 1024) {
            return bytes + " B";
        }
        var kb = bytes / 1024;
        if (kb < 1024) {
            return kb.toFixed(kb < 10 ? 2 : 1) + " KB";
        }
        var mb = kb / 1024;
        if (mb < 1024) {
            return mb.toFixed(mb < 10 ? 2 : 1) + " MB";
        }
        return (mb / 1024).toFixed(2) + " GB";
    }

    function renderThemeState() {
        var state = window.jestaTheme && typeof window.jestaTheme.getState === "function"
            ? window.jestaTheme.getState()
            : { preference: "system", systemPrefersDark: false };

        els.themeButtons.forEach(function (btn) {
            var pref = btn.getAttribute("data-theme-pref");
            var selected = pref === state.preference;
            btn.setAttribute("aria-checked", String(selected));
            btn.tabIndex = selected ? 0 : -1;
        });

        if (els.themeSystemDesc) {
            els.themeSystemDesc.textContent =
                "Matches your OS preference automatically. Currently resolved to " +
                (state.systemPrefersDark ? "Darkroom Slate." : "Daylight Workbench.");
        }
    }

    function bindThemeControls() {
        var order = ["system", "light", "dark"];
        els.themeButtons.forEach(function (btn) {
            btn.addEventListener("click", function () {
                var pref = btn.getAttribute("data-theme-pref") || "system";
                if (window.jestaTheme) {
                    window.jestaTheme.set(pref);
                }
                renderThemeState();
            });

            btn.addEventListener("keydown", function (event) {
                var current = btn.getAttribute("data-theme-pref") || "system";
                var idx = order.indexOf(current);
                var nextIdx = -1;
                if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                    nextIdx = (idx + 1) % order.length;
                } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                    nextIdx = (idx - 1 + order.length) % order.length;
                } else if (event.key === "Home") {
                    nextIdx = 0;
                } else if (event.key === "End") {
                    nextIdx = order.length - 1;
                }
                if (nextIdx >= 0) {
                    event.preventDefault();
                    var nextPref = order[nextIdx];
                    if (window.jestaTheme) {
                        window.jestaTheme.set(nextPref);
                    }
                    renderThemeState();
                    var targetBtn = els.themeButtons.find(function (b) {
                        return b.getAttribute("data-theme-pref") === nextPref;
                    });
                    if (targetBtn) {
                        targetBtn.focus();
                    }
                }
            });
        });

        window.addEventListener("storage", function (event) {
            if (!event || event.key === "jc-theme" || event.key === null) {
                renderThemeState();
            }
        });

        renderThemeState();
    }

    function loadDefaults() {
        try {
            var raw = window.localStorage.getItem(DEFAULTS_KEY);
            if (!raw) {
                return { defaultQuality: DEFAULT_SETTINGS.defaultQuality, stripMetadata: DEFAULT_SETTINGS.stripMetadata };
            }
            var parsed = JSON.parse(raw);
            var q = parseInt(parsed.defaultQuality, 10);
            return {
                defaultQuality: isFinite(q) ? Math.min(100, Math.max(10, q)) : DEFAULT_SETTINGS.defaultQuality,
                stripMetadata: Boolean(parsed.stripMetadata)
            };
        } catch (e) {
            return { defaultQuality: DEFAULT_SETTINGS.defaultQuality, stripMetadata: DEFAULT_SETTINGS.stripMetadata };
        }
    }

    function saveDefaults(next) {
        try {
            window.localStorage.setItem(DEFAULTS_KEY, JSON.stringify(next));
        } catch (e) {
        }
        els.defaultsSaved.hidden = false;
        clearTimeout(saveNoticeTimer);
        saveNoticeTimer = setTimeout(function () {
            els.defaultsSaved.hidden = true;
        }, 2400);
    }

    function bindDefaultsControls() {
        var current = loadDefaults();
        els.qualityInput.value = String(current.defaultQuality);
        els.qualityVal.textContent = current.defaultQuality + "%";
        els.stripMetaInput.checked = current.stripMetadata;

        els.qualityInput.addEventListener("input", function () {
            var val = Math.min(100, Math.max(10, parseInt(els.qualityInput.value, 10) || DEFAULT_SETTINGS.defaultQuality));
            els.qualityVal.textContent = val + "%";
            current.defaultQuality = val;
            saveDefaults(current);
        });

        els.stripMetaInput.addEventListener("change", function () {
            current.stripMetadata = Boolean(els.stripMetaInput.checked);
            saveDefaults(current);
        });

        els.defaultsResetBtn.addEventListener("click", function () {
            current = { defaultQuality: DEFAULT_SETTINGS.defaultQuality, stripMetadata: DEFAULT_SETTINGS.stripMetadata };
            els.qualityInput.value = String(current.defaultQuality);
            els.qualityVal.textContent = current.defaultQuality + "%";
            els.stripMetaInput.checked = current.stripMetadata;
            try {
                window.localStorage.removeItem(DEFAULTS_KEY);
            } catch (e) {
            }
            els.defaultsSaved.textContent = "Workbench defaults reset.";
            els.defaultsSaved.hidden = false;
            clearTimeout(saveNoticeTimer);
            saveNoticeTimer = setTimeout(function () {
                els.defaultsSaved.hidden = true;
                els.defaultsSaved.textContent = "Saved locally to this browser.";
            }, 2400);
        });
    }

    function refreshStorageTelemetry() {
        if (!window.JestaLocalHistory || typeof window.JestaLocalHistory.list !== "function") {
            return Promise.resolve();
        }
        return window.JestaLocalHistory.list().then(function (entries) {
            var list = entries || [];
            var downloadable = 0;
            var totalBytes = 0;
            for (var i = 0; i < list.length; i++) {
                if (list[i].status === "completed" && list[i].hasOutputBlob) {
                    downloadable++;
                    if (typeof list[i].outputSizeBytes === "number") {
                        totalBytes += list[i].outputSizeBytes;
                    }
                }
            }

            cachedEntryCount = list.length;
            els.statEntries.textContent = String(list.length);
            els.statOutputs.textContent = String(downloadable);
            els.statBytes.textContent = formatBytes(totalBytes);
            els.clearRequestBtn.disabled = list.length === 0;

            if (window.jestaShell) {
                window.jestaShell.updateHistoryCount(list.length);
            }
        }).then(function () {
            if (navigator.storage && typeof navigator.storage.estimate === "function") {
                return navigator.storage.estimate().then(function (est) {
                    if (est && typeof est.usage === "number" && typeof est.quota === "number" && est.quota > 0) {
                        els.statQuota.textContent = formatBytes(est.usage) + " cached app & engines (of " + formatBytes(est.quota) + " browser quota)";
                    }
                }).catch(function () {});
            }
        }).catch(function () {});
    }

    function bindStorageControls() {
        els.storageRefreshBtn.addEventListener("click", refreshStorageTelemetry);

        els.clearRequestBtn.addEventListener("click", function () {
            els.storageNotice.hidden = true;
            els.clearConfirmTitle.textContent =
                "Clear " + cachedEntryCount + " session " + (cachedEntryCount === 1 ? "entry" : "entries") + "?";
            els.clearIdle.hidden = true;
            els.clearConfirm.hidden = false;
            els.clearCancelBtn.focus();
        });

        els.clearCancelBtn.addEventListener("click", function () {
            els.clearConfirm.hidden = true;
            els.clearIdle.hidden = false;
        });

        els.clearConfirmBtn.addEventListener("click", function () {
            if (!window.JestaLocalHistory) {
                return;
            }
            els.clearConfirmBtn.disabled = true;
            els.clearConfirmBtn.textContent = "Clearing…";
            window.JestaLocalHistory.clear().then(function () {
                els.clearConfirm.hidden = true;
                els.clearIdle.hidden = false;
                els.storageNoticeText.textContent = "Local session history and output blobs were cleared.";
                els.storageNotice.hidden = false;
                return refreshStorageTelemetry();
            }).finally(function () {
                els.clearConfirmBtn.disabled = false;
                els.clearConfirmBtn.textContent = "Confirm clear";
            });
        });

        els.storageNoticeDismiss.addEventListener("click", function () {
            els.storageNotice.hidden = true;
        });

        if (window.JestaLocalHistory && typeof window.JestaLocalHistory.onChange === "function") {
            window.JestaLocalHistory.onChange(refreshStorageTelemetry);
        }

        refreshStorageTelemetry();
    }

    var offlineBusy = false;

    function requestOfflineCache(type) {
        return new Promise(function (resolve, reject) {
            var controller = navigator.serviceWorker && navigator.serviceWorker.controller;
            if (!controller) {
                reject(new Error("Offline cache is not active."));
                return;
            }
            var channel = new MessageChannel();
            function close() {
                clearTimeout(timeout);
                channel.port1.close();
            }
            var timeout = setTimeout(function () {
                close();
                reject(new Error("Offline cache request timed out."));
            }, type === "offline-status" ? 5000 : 120000);
            channel.port1.onmessage = function (event) {
                close();
                if (event.data && event.data.ok) {
                    resolve(event.data.status);
                } else {
                    reject(new Error("Offline cache request failed."));
                }
            };
            try {
                controller.postMessage({ type: type }, [channel.port2]);
            } catch (error) {
                close();
                channel.port2.close();
                reject(error);
            }
        });
    }

    function renderOfflineStatus(status) {
        els.swStatus.textContent = status.shell ? "Available offline" : "App cache incomplete";
        els.magickStatus.textContent = status.magick
            ? (status.shell ? "Downloaded · Images ready offline" : "Downloaded")
            : "Not downloaded";
        els.ffmpegStatus.textContent = status.ffmpeg
            ? (status.shell ? "Downloaded · Audio and video ready offline" : "Downloaded")
            : "Not downloaded";
        els.cacheNames.textContent = String(status.cacheCount);
        els.cacheWarmBtn.disabled = offlineBusy || (status.magick && status.ffmpeg);
        els.cacheResetBtn.disabled = offlineBusy;
    }

    function refreshOfflineStatus() {
        if (offlineBusy) {
            return;
        }
        if (!("serviceWorker" in navigator) || !("caches" in window)) {
            els.swStatus.textContent = "Offline cache not supported";
        } else if (!navigator.serviceWorker.controller) {
            els.swStatus.textContent = "Waiting for offline setup";
        } else {
            return requestOfflineCache("offline-status").then(function (status) {
                if (!offlineBusy) {
                    renderOfflineStatus(status);
                }
            }).catch(function () {
                if (!offlineBusy) {
                    els.swStatus.textContent = "Offline cache unavailable";
                    renderUnavailableCache();
                }
            });
        }
        renderUnavailableCache();
    }

    function renderUnavailableCache() {
        els.magickStatus.textContent = "Unavailable";
        els.ffmpegStatus.textContent = "Unavailable";
        els.cacheNames.textContent = "Unavailable";
        els.cacheResetBtn.disabled = true;
        els.cacheWarmBtn.disabled = true;
    }

    function bindOfflineControls() {
        els.cacheWarmBtn.addEventListener("click", function () {
            updateOfflineCache("offline-warm");
        });

        els.cacheResetBtn.addEventListener("click", function () {
            els.cacheNotice.hidden = true;
            els.cacheConfirm.hidden = false;
            els.cacheCancelBtn.focus();
        });

        els.cacheCancelBtn.addEventListener("click", function () {
            els.cacheConfirm.hidden = true;
            els.cacheResetBtn.focus();
        });

        els.cacheConfirmBtn.addEventListener("click", function () {
            updateOfflineCache("offline-reset");
        });

        async function updateOfflineCache(type) {
            if (offlineBusy) {
                return;
            }
            var warming = type === "offline-warm";
            offlineBusy = true;
            els.cacheResetBtn.disabled = true;
            els.cacheWarmBtn.disabled = true;
            els.cacheCancelBtn.disabled = true;
            els.cacheConfirmBtn.disabled = true;
            els.cacheNoticeText.textContent = warming ? "Downloading ImageMagick and FFmpeg…" : "Resetting offline cache…";
            els.cacheNotice.hidden = false;
            try {
                await requestOfflineCache(type);
                els.cacheConfirm.hidden = true;
                els.cacheNoticeText.textContent = warming
                    ? "Both engines are downloaded for offline conversion."
                    : "App cache refreshed. The engines will download again on next use.";
            } catch {
                els.cacheNoticeText.textContent = warming
                    ? "Could not finish downloading engines. Check your connection or available browser storage, then try again."
                    : "Could not reset the offline cache. Check your connection and try again.";
            } finally {
                els.cacheNotice.hidden = false;
                els.cacheCancelBtn.disabled = false;
                els.cacheConfirmBtn.disabled = false;
                offlineBusy = false;
                await refreshOfflineStatus();
                refreshStorageTelemetry();
            }
        }

        els.cacheNoticeDismiss.addEventListener("click", function () {
            els.cacheNotice.hidden = true;
        });

        if (navigator.serviceWorker) {
            navigator.serviceWorker.addEventListener("controllerchange", refreshOfflineStatus);
        }
        window.addEventListener("pageshow", refreshOfflineStatus);
        refreshOfflineStatus();
    }

    els.limitsPill.textContent = "Max " + limits.maxFileSizeLabel + " / " + limits.maxMediaFileSizeLabel + " media";
    if (els.historyLimit) {
        els.historyLimit.textContent = "IndexedDB · Max " + limits.maxHistoryEntries + " entries";
    }

    bindThemeControls();
    bindDefaultsControls();
    bindStorageControls();
    bindOfflineControls();
})();
