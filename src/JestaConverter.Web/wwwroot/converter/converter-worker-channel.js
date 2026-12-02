(function () {
    "use strict";

    function createAbortError() {
        var err = new Error("Operation cancelled.");
        err.name = "AbortError";
        return err;
    }

    function createTimeoutError(timeoutMs) {
        var err = new Error("Conversion timed out.");
        err.code = "Timeout";
        err.userMessage = "Conversion timed out after " + (timeoutMs / 1000) + " seconds.";
        err.userHint = "Try a smaller file or another target format.";
        return err;
    }

    function createWorkerCrashError() {
        var err = new Error("Worker crashed.");
        err.code = "WorkerError";
        err.userMessage = "The local conversion engine stopped unexpectedly.";
        err.userHint = "A fresh engine will start automatically on your next attempt.";
        return err;
    }

    function createWorkerChannel(workerUrl, offlineReady) {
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

            setEngineStatus("idle");
        }

        function ensureWorker() {
            if (worker) {
                return worker;
            }

            worker = new Worker(workerUrl, { type: "module" });

            worker.addEventListener("message", function (event) {
                var data = event.data;
                if (!data) {
                    return;
                }

                if (data.type === "engine-status") {
                    setEngineStatus(data.status);
                    return;
                }

                if (data.type === "progress" && activeRequest && data.id === activeRequest.id) {
                    if (typeof activeRequest.onProgress === "function") {
                        try {
                            activeRequest.onProgress(data.progress);
                        } catch (e) {
                        }
                    }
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
                        err.userMessage = (data.error && data.error.userMessage) || "The file could not be processed.";
                        err.userHint = (data.error && data.error.userHint) || null;
                        req.reject(err);
                    }
                }
            });

            var currentWorker = worker;
            worker.addEventListener("error", function () {
                if (worker === currentWorker) terminateWorker(createWorkerCrashError());
            });

            worker.addEventListener("messageerror", function () {
                if (worker === currentWorker) terminateWorker(createWorkerCrashError());
            });

            return worker;
        }

        function send(payload, transferables, signal, timeoutMs, onProgress) {
            if (signal && signal.aborted) {
                return Promise.reject(createAbortError());
            }

            if (activeRequest) {
                terminateWorker(createAbortError());
            }

            return new Promise(function (resolve, reject) {
                var id = nextRequestId++;

                var timeoutId = setTimeout(function () {
                    terminateWorker(createTimeoutError(timeoutMs));
                }, timeoutMs);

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
                    abortCleanup: abortCleanup,
                    onProgress: onProgress || null
                };

                function dispatch() {
                    if (activeRequest?.id !== id) return;
                    try {
                        ensureWorker().postMessage({ ...payload, id }, transferables || []);
                    } catch (error) {
                        terminateWorker(error);
                    }
                }

                if (offlineReady) {
                    offlineReady.then(dispatch);
                } else {
                    dispatch();
                }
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

        return {
            send: send,
            terminate: terminateWorker,
            onStatusChange: onStatusChange,
            getStatus: function () {
                return engineStatus;
            }
        };
    }

    window.JestaWorkerTransport = { createWorkerChannel, createAbortError, createTimeoutError };
})();
