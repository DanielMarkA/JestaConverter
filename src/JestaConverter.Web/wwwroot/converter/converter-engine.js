(function () {
    "use strict";

    var WORKER_URL = "/js/converter.worker.js";
    var DEFAULT_TIMEOUT_MS = 60000; // 60 s mirroring Phase 5 ConversionTimeout

    var worker = null;
    var nextRequestId = 1;
    var activeRequest = null; // { id, resolve, reject, timeoutId, abortCleanup }
    var engineStatus = "idle"; // "idle" | "loading" | "ready" | "error"
    var statusListeners = [];

    function setEngineStatus(nextStatus) {
        if (engineStatus === nextStatus) {
            return;
        }
        engineStatus = nextStatus;
        for (var i = 0; i < statusListeners.length; i++) {
            try {
                statusListeners[i](engineStatus);
            } catch (e) {
            }
        }
    }

    function createAbortError() {
        var err = new Error("Operation cancelled.");
        err.name = "AbortError";
        return err;
    }

    function createTimeoutError() {
        var err = new Error("Conversion timed out.");
        err.code = "Timeout";
        err.userMessage = "Conversion timed out after 60 seconds.";
        err.userHint = "Try a smaller image or another target format.";
        return err;
    }

    function createWorkerCrashError() {
        var err = new Error("Worker crashed.");
        err.code = "WorkerError";
        err.userMessage = "The local conversion engine stopped unexpectedly.";
        err.userHint = "A fresh engine will start automatically on your next attempt.";
        return err;
    }

    function buildOutputFileName(originalName, targetFormat) {
        var dotIndex = originalName.lastIndexOf(".");
        var baseName = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;
        return baseName + targetFormat.extension;
    }

    function clearActiveRequest() {
        if (!activeRequest) {
            return;
        }
        if (activeRequest.timeoutId) {
            clearTimeout(activeRequest.timeoutId);
        }
        if (activeRequest.abortCleanup) {
            activeRequest.abortCleanup();
        }
        activeRequest = null;
    }

    function terminateWorker(reasonError) {
        if (worker) {
            try {
                worker.terminate();
            } catch (e) {
            }
            worker = null;
        }

        if (activeRequest) {
            var req = activeRequest;
            clearActiveRequest();
            req.reject(reasonError || createAbortError());
        }

        // Next call will lazily spin up a fresh worker and re-initialize from cached WASM.
        setEngineStatus("idle");
    }

    function ensureWorker() {
        if (worker) {
            return worker;
        }

        worker = new Worker(WORKER_URL, { type: "module" });

        worker.addEventListener("message", function (event) {
            var data = event.data;
            if (!data) {
                return;
            }

            if (data.type === "engine-status") {
                setEngineStatus(data.status);
                return;
            }

            if (activeRequest && data.id === activeRequest.id) {
                var req = activeRequest;
                clearActiveRequest();
                if (data.ok) {
                    req.resolve(data.result);
                } else {
                    var err = new Error((data.error && data.error.userMessage) || "Local engine error.");
                    err.code = data.error && data.error.code;
                    err.userMessage = (data.error && data.error.userMessage) || "The image could not be processed.";
                    err.userHint = (data.error && data.error.userHint) || null;
                    req.reject(err);
                }
            }
        });

        worker.addEventListener("error", function () {
            terminateWorker(createWorkerCrashError());
        });

        worker.addEventListener("messageerror", function () {
            terminateWorker(createWorkerCrashError());
        });

        return worker;
    }

    function sendToWorker(payload, transferables, signal, timeoutMs) {
        if (signal && signal.aborted) {
            return Promise.reject(createAbortError());
        }

        if (activeRequest) {
            terminateWorker(createAbortError());
        }

        return new Promise(function (resolve, reject) {
            var id = nextRequestId++;
            var w = ensureWorker();

            var timeoutId = setTimeout(function () {
                terminateWorker(createTimeoutError());
            }, timeoutMs || DEFAULT_TIMEOUT_MS);

            var abortCleanup = null;
            if (signal) {
                var onAbort = function () {
                    // True cancellation: immediately terminate the active worker.
                    terminateWorker(createAbortError());
                };
                signal.addEventListener("abort", onAbort, { once: true });
                abortCleanup = function () {
                    signal.removeEventListener("abort", onAbort);
                };
            }

            activeRequest = {
                id: id,
                resolve: resolve,
                reject: reject,
                timeoutId: timeoutId,
                abortCleanup: abortCleanup
            };

            payload.id = id;
            w.postMessage(payload, transferables || []);
        });
    }

    function readFileBuffer(file) {
        if (typeof file.arrayBuffer === "function") {
            return file.arrayBuffer();
        }
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () {
                resolve(reader.result);
            };
            reader.onerror = function () {
                reject(new Error("Could not read file bytes."));
            };
            reader.readAsArrayBuffer(file);
        });
    }

    function inspect(file, signal) {
        if (signal && signal.aborted) {
            return Promise.reject(createAbortError());
        }

        return readFileBuffer(file).then(function (buffer) {
            if (signal && signal.aborted) {
                throw createAbortError();
            }
            return sendToWorker({ type: "inspect", bytes: buffer }, [buffer], signal, DEFAULT_TIMEOUT_MS);
        });
    }

    function convert(stagedFile, targetFormat, signal, options) {
        if (signal && signal.aborted) {
            return Promise.reject(createAbortError());
        }

        return readFileBuffer(stagedFile.file).then(function (buffer) {
            if (signal && signal.aborted) {
                throw createAbortError();
            }
            return sendToWorker(
                {
                    type: "convert",
                    bytes: buffer,
                    targetFormatId: targetFormat.id,
                    options: options || null
                },
                [buffer],
                signal,
                DEFAULT_TIMEOUT_MS
            );
        }).then(function (result) {
            var blob = new Blob([result.bytes], { type: result.mimeType || targetFormat.mimeType });
            return {
                blob: blob,
                fileName: buildOutputFileName(stagedFile.name, targetFormat),
                durationMs: result.durationMs,
                width: result.width,
                height: result.height,
                appliedOptions: result.appliedOptions || null
            };
        });
    }

    function onStatusChange(listener) {
        if (typeof listener !== "function") {
            return function () {};
        }
        statusListeners.push(listener);
        listener(engineStatus);
        return function () {
            var idx = statusListeners.indexOf(listener);
            if (idx >= 0) {
                statusListeners.splice(idx, 1);
            }
        };
    }

    function getStatus() {
        return engineStatus;
    }

    window.addEventListener("pagehide", function () {
        if (worker) {
            try {
                worker.terminate();
            } catch (e) {
            }
            worker = null;
        }
    });

    window.JestaConverterEngine = {
        inspect: inspect,
        convert: convert,
        onStatusChange: onStatusChange,
        getStatus: getStatus,
        terminate: function () {
            terminateWorker(createAbortError());
        }
    };
})();
