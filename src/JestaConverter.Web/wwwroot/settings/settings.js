(function () {
    "use strict";

    var DEFAULTS_KEY = "jc-workbench-defaults";
    var DEFAULT_SETTINGS = {
        defaultQuality: 85,
        stripMetadata: false
    };

    var els = {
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
        ffmpegStatus: document.getElementById("jc-ffmpeg-status"),
        cacheNames: document.getElementById("jc-cache-names"),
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
            var val = Math.min(100, Math.max(10, parseInt(els.qualityInput.value, 10) || 85));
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

    function refreshOfflineStatus() {
        if (!("serviceWorker" in navigator)) {
            els.swStatus.textContent = "Not supported in this browser";
        } else {
            navigator.serviceWorker.getRegistration().then(function (reg) {
                if (reg && reg.active) {
                    els.swStatus.textContent = "Active · Offline-ready";
                } else if (reg) {
                    els.swStatus.textContent = "Installing…";
                } else {
                    els.swStatus.textContent = "Not registered yet";
                }
            }).catch(function () {
                els.swStatus.textContent = "Unavailable";
            });
        }

        if (!("caches" in window)) {
            els.ffmpegStatus.textContent = "Cache API unavailable";
            els.cacheNames.textContent = "None";
            return;
        }

        window.caches.keys().then(function (keys) {
            var jcKeys = keys.filter(function (k) { return k.indexOf("jestaconverter-") === 0; });
            els.cacheNames.textContent = jcKeys.length > 0
                ? jcKeys.length + (jcKeys.length === 1 ? " offline cache active" : " offline caches active")
                : "None cached yet";
            return window.caches.match("/js/wasm/ffmpeg-core.wasm");
        }).then(function (match) {
            els.ffmpegStatus.textContent = match
                ? "Cached locally (offline Audio & Video ready)"
                : "Not downloaded yet (lazy-loads on first Audio/Video run)";
        }).catch(function () {
            els.ffmpegStatus.textContent = "Unavailable";
        });
    }

    function bindOfflineControls() {
        els.cacheResetBtn.addEventListener("click", function () {
            if (!("caches" in window)) {
                return;
            }
            els.cacheNotice.hidden = true;
            els.cacheConfirm.hidden = false;
            els.cacheCancelBtn.focus();
        });

        els.cacheCancelBtn.addEventListener("click", function () {
            els.cacheConfirm.hidden = true;
            els.cacheResetBtn.focus();
        });

        els.cacheConfirmBtn.addEventListener("click", function () {
            if (!("caches" in window)) {
                return;
            }
            els.cacheResetBtn.disabled = true;
            els.cacheCancelBtn.disabled = true;
            els.cacheConfirmBtn.disabled = true;
            els.cacheConfirmBtn.textContent = "Resetting…";
            window.caches.keys().then(function (keys) {
                var jcKeys = keys.filter(function (k) { return k.indexOf("jestaconverter-") === 0; });
                return Promise.all(jcKeys.map(function (k) { return window.caches.delete(k); }));
            }).then(function () {
                els.cacheConfirm.hidden = true;
                els.cacheNoticeText.textContent = "Offline caches cleared. Reload to fetch fresh assets.";
                els.cacheNotice.hidden = false;
                refreshOfflineStatus();
            }).finally(function () {
                els.cacheResetBtn.disabled = false;
                els.cacheCancelBtn.disabled = false;
                els.cacheConfirmBtn.disabled = false;
                els.cacheConfirmBtn.textContent = "Confirm reset";
            });
        });

        els.cacheNoticeDismiss.addEventListener("click", function () {
            els.cacheNotice.hidden = true;
        });

        refreshOfflineStatus();
    }

    bindThemeControls();
    bindDefaultsControls();
    bindStorageControls();
    bindOfflineControls();
})();
