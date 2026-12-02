(function () {
    "use strict";

    var DB_NAME = "jestaconverter-local";
    var DB_VERSION = 2;
    var META_STORE = "meta";
    var ENTRIES_STORE = "entries";
    var SESSION_COOKIE_NAME = "jc_browser_session";
    var CREATED_AT_INDEX = "by_createdAt";
    var MAX_ENTRIES = globalThis.jestaBrowserContracts.limits.maxHistoryEntries;

    var dbPromise = null;
    var sessionReadyPromise = null;
    var activeObjectUrls = new Map(); // entryId -> objectUrl
    var changeListeners = [];
    var channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("jc-local-history") : null;

    if (channel) {
        channel.addEventListener("message", function (event) {
            if (event && event.data && event.data.type === "history-changed") {
                notifyListeners();
            }
        });
    }

    function generateId() {
        if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
            return crypto.randomUUID();
        }
        return "jc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
    }

    function readSessionCookie() {
        var raw = document.cookie || "";
        var parts = raw.split(";");
        for (var i = 0; i < parts.length; i++) {
            var part = parts[i].trim();
            if (part.indexOf(SESSION_COOKIE_NAME + "=") === 0) {
                var val = part.slice(SESSION_COOKIE_NAME.length + 1).trim();
                return val ? decodeURIComponent(val) : null;
            }
        }
        return null;
    }

    function writeSessionCookie(sessionId) {
        // Session cookie (no Expires / no Max-Age): survives tab close/reopen, clears when browser closes.
        var attrs = SESSION_COOKIE_NAME + "=" + encodeURIComponent(sessionId) + "; Path=/; SameSite=Strict";
        if (window.location && window.location.protocol === "https:") {
            attrs += "; Secure";
        }
        document.cookie = attrs;
    }

    function notifyListeners() {
        for (var i = 0; i < changeListeners.length; i++) {
            try {
                changeListeners[i]();
            } catch (e) {
            }
        }
    }

    function broadcastChange() {
        notifyListeners();
        if (channel) {
            try {
                channel.postMessage({ type: "history-changed" });
            } catch (e) {
            }
        }
    }

    function revokeUrlForEntry(entryId) {
        if (!entryId) {
            return;
        }
        var url = activeObjectUrls.get(entryId);
        if (url) {
            URL.revokeObjectURL(url);
            activeObjectUrls.delete(entryId);
        }
    }

    function revokeAllUrls() {
        activeObjectUrls.forEach(function (url) {
            try {
                URL.revokeObjectURL(url);
            } catch (e) {
            }
        });
        activeObjectUrls.clear();
    }

    function openDatabase() {
        if (dbPromise) {
            return dbPromise;
        }

        if (typeof indexedDB === "undefined") {
            return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
        }

        dbPromise = new Promise(function (resolve, reject) {
            var request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onupgradeneeded = function (event) {
                var db = event.target.result;
                if (!db.objectStoreNames.contains(META_STORE)) {
                    db.createObjectStore(META_STORE, { keyPath: "key" });
                }
                if (!db.objectStoreNames.contains(ENTRIES_STORE)) {
                    var store = db.createObjectStore(ENTRIES_STORE, { keyPath: "id" });
                    store.createIndex(CREATED_AT_INDEX, "createdAtMs", { unique: false });
                } else if (event.oldVersion < 2) {
                    // Older releases allowed invalid timestamps, which an index cursor would skip.
                    var cursorRequest = request.transaction.objectStore(ENTRIES_STORE).openCursor();
                    cursorRequest.onsuccess = function () {
                        var cursor = cursorRequest.result;
                        if (!cursor) return;
                        var record = cursor.value;
                        if (!Number.isFinite(record.createdAtMs)) {
                            record.createdAtMs = 0;
                            cursor.update(record);
                        }
                        cursor.continue();
                    };
                }
            };

            request.onsuccess = function () {
                var db = request.result;
                db.onversionchange = function () {
                    db.close();
                    dbPromise = null;
                    sessionReadyPromise = null;
                };
                resolve(db);
            };

            request.onerror = function () {
                dbPromise = null;
                reject(request.error || new Error("Failed to open local history database."));
            };
        });

        return dbPromise;
    }

    function reqToPromise(request) {
        return new Promise(function (resolve, reject) {
            request.onsuccess = function () {
                resolve(request.result);
            };
            request.onerror = function () {
                reject(request.error);
            };
        });
    }

    function txDone(tx) {
        return new Promise(function (resolve, reject) {
            tx.oncomplete = function () {
                resolve();
            };
            tx.onerror = function () {
                reject(tx.error || new Error("IndexedDB transaction failed."));
            };
            tx.onabort = function () {
                reject(tx.error || new Error("IndexedDB transaction aborted."));
            };
        });
    }

    function ensureSession() {
        if (sessionReadyPromise) {
            return sessionReadyPromise;
        }

        sessionReadyPromise = openDatabase().then(function (db) {
            var cookieSessionId = readSessionCookie();

            var tx = db.transaction([META_STORE, ENTRIES_STORE], "readwrite");
            var metaStore = tx.objectStore(META_STORE);
            var entriesStore = tx.objectStore(ENTRIES_STORE);

            return reqToPromise(metaStore.get("session")).then(function (storedMeta) {
                var storedSessionId = storedMeta && storedMeta.sessionId ? storedMeta.sessionId : null;

                if (!cookieSessionId || cookieSessionId !== storedSessionId) {
                    // Browser was closed & reopened (cookie missing) or session changed -> wipe IndexedDB immediately.
                    revokeAllUrls();
                    entriesStore.clear();

                    var freshSessionId = cookieSessionId || generateId();
                    if (!cookieSessionId) {
                        writeSessionCookie(freshSessionId);
                    }
                    metaStore.put({ key: "session", sessionId: freshSessionId, updatedAtMs: Date.now() });

                    return txDone(tx).then(function () {
                        return { db: db, sessionId: freshSessionId };
                    });
                }

                return txDone(tx).then(function () {
                    return { db: db, sessionId: cookieSessionId };
                });
            });
        }).catch(function (err) {
            sessionReadyPromise = null;
            throw err;
        });

        return sessionReadyPromise;
    }

    function stripBlobForList(record) {
        return {
            id: record.id,
            createdAtMs: record.createdAtMs,
            createdAtIso: record.createdAtIso,
            category: record.category || null,
            sourceFileName: record.sourceFileName,
            sourceFormatId: record.sourceFormatId,
            sourceFormatName: record.sourceFormatName,
            targetFormatId: record.targetFormatId,
            targetFormatName: record.targetFormatName,
            width: record.width,
            height: record.height,
            sourceSizeBytes: record.sourceSizeBytes,
            outputSizeBytes: record.outputSizeBytes,
            outputFileName: record.outputFileName,
            durationMs: record.durationMs,
            status: record.status,
            errorMessage: record.errorMessage || null,
            hasOutputBlob: Boolean(record.outputBlob)
        };
    }

    function listEntries() {
        return ensureSession().then(function (ctx) {
            var tx = ctx.db.transaction(ENTRIES_STORE, "readonly");
            var store = tx.objectStore(ENTRIES_STORE);
            return new Promise(function (resolve, reject) {
                var entries = [];
                var request = store.index(CREATED_AT_INDEX).openCursor(null, "prev");
                request.onerror = function () { reject(request.error); };
                request.onsuccess = function () {
                    var cursor = request.result;
                    if (!cursor) {
                        resolve(entries);
                        return;
                    }
                    entries.push(stripBlobForList(cursor.value));
                    cursor.continue();
                };
            });
        });
    }

    function getCount() {
        return ensureSession().then(function (ctx) {
            var tx = ctx.db.transaction(ENTRIES_STORE, "readonly");
            var store = tx.objectStore(ENTRIES_STORE);
            return reqToPromise(store.count());
        });
    }

    function addEntry(input) {
        return ensureSession().then(function (ctx) {
            var nowMs = Date.now();
            var record = {
                id: input.id || generateId(),
                createdAtMs: Number.isFinite(input.createdAtMs) ? input.createdAtMs : nowMs,
                createdAtIso: input.createdAtIso || new Date(nowMs).toISOString(),
                category: input.category || null,
                sourceFileName: String(input.sourceFileName || "image"),
                sourceFormatId: String(input.sourceFormatId || ""),
                sourceFormatName: String(input.sourceFormatName || ""),
                targetFormatId: String(input.targetFormatId || ""),
                targetFormatName: String(input.targetFormatName || ""),
                width: Number(input.width) || 0,
                height: Number(input.height) || 0,
                sourceSizeBytes: typeof input.sourceSizeBytes === "number" ? input.sourceSizeBytes : null,
                outputSizeBytes: typeof input.outputSizeBytes === "number" ? input.outputSizeBytes : null,
                outputFileName: input.outputFileName ? String(input.outputFileName) : null,
                durationMs: typeof input.durationMs === "number" ? input.durationMs : null,
                status: input.status || "completed",
                errorMessage: input.errorMessage ? String(input.errorMessage) : null,
                outputBlob: input.outputBlob instanceof Blob ? input.outputBlob : null
            };

            var tx = ctx.db.transaction(ENTRIES_STORE, "readwrite");
            var store = tx.objectStore(ENTRIES_STORE);
            var done = txDone(tx);
            var evictedIds = [];
            store.put(record);
            var countRequest = store.count();
            countRequest.onsuccess = function () {
                var excess = countRequest.result - MAX_ENTRIES;
                if (excess > 0) {
                    var cursorRequest = store.index(CREATED_AT_INDEX).openKeyCursor(null, "next");
                    cursorRequest.onsuccess = function () {
                        var cursor = cursorRequest.result;
                        if (!cursor) return;
                        evictedIds.push(cursor.primaryKey);
                        store.delete(cursor.primaryKey);
                        if (evictedIds.length < excess) cursor.continue();
                    };
                }
            };

            return done.then(function () {
                for (var id of evictedIds) {
                    revokeUrlForEntry(id);
                }
                broadcastChange();
                return {
                    entry: stripBlobForList(record),
                    count: Math.min(countRequest.result, MAX_ENTRIES)
                };
            });
        });
    }

    function removeEntry(entryId) {
        return ensureSession().then(function (ctx) {
            revokeUrlForEntry(entryId);
            var tx = ctx.db.transaction(ENTRIES_STORE, "readwrite");
            var store = tx.objectStore(ENTRIES_STORE);
            store.delete(entryId);
            return txDone(tx).then(function () {
                broadcastChange();
                return getCount();
            });
        });
    }

    function clearAll() {
        revokeAllUrls();
        return ensureSession().then(function (ctx) {
            var tx = ctx.db.transaction(ENTRIES_STORE, "readwrite");
            tx.objectStore(ENTRIES_STORE).clear();
            return txDone(tx).then(function () {
                broadcastChange();
            });
        });
    }

    function getRecord(entryId) {
        return ensureSession().then(function (ctx) {
            var tx = ctx.db.transaction(ENTRIES_STORE, "readonly");
            return reqToPromise(tx.objectStore(ENTRIES_STORE).get(entryId));
        });
    }

    function getEntry(entryId) {
        return getRecord(entryId).then(function (record) {
            return record ? stripBlobForList(record) : null;
        });
    }

    function getDownloadUrl(entryId) {
        return getRecord(entryId).then(function (record) {
            if (!record || !(record.outputBlob instanceof Blob)) {
                return null;
            }
            var existing = activeObjectUrls.get(entryId);
            if (!existing) {
                existing = URL.createObjectURL(record.outputBlob);
                activeObjectUrls.set(entryId, existing);
            }
            return {
                url: existing,
                fileName: record.outputFileName || (record.sourceFileName + "." + (record.targetFormatId || "bin"))
            };
        });
    }

    function triggerDownload(entryId) {
        return getDownloadUrl(entryId).then(function (info) {
            if (!info) {
                return false;
            }
            var link = document.createElement("a");
            link.href = info.url;
            link.download = info.fileName;
            link.style.display = "none";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            return true;
        });
    }

    function onChange(listener) {
        if (typeof listener !== "function") {
            return function () {};
        }
        changeListeners.push(listener);
        return function () {
            var idx = changeListeners.indexOf(listener);
            if (idx >= 0) {
                changeListeners.splice(idx, 1);
            }
        };
    }

    window.addEventListener("pagehide", function () {
        revokeAllUrls();
    });

    window.JestaLocalHistory = {
        MAX_ENTRIES: MAX_ENTRIES,
        SESSION_COOKIE_NAME: SESSION_COOKIE_NAME,
        DB_NAME: DB_NAME,
        init: function () {
            return ensureSession().then(function (ctx) {
                return getCount().then(function (count) {
                    return { sessionId: ctx.sessionId, count: count };
                });
            });
        },
        list: listEntries,
        getEntry: getEntry,
        getCount: getCount,
        add: addEntry,
        remove: removeEntry,
        clear: clearAll,
        getDownloadUrl: getDownloadUrl,
        triggerDownload: triggerDownload,
        revokeUrl: revokeUrlForEntry,
        revokeAllUrls: revokeAllUrls,
        onChange: onChange
    };
})();
