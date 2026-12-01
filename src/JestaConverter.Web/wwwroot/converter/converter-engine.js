(function () {
    "use strict";

    var WORKER_URLS = {
        image: "/js/converter.worker.js",
        spreadsheet: "/js/spreadsheet.worker.js",
        document: "/js/document.worker.js",
        audio: "/js/media.worker.js"
    };
    var PDFJS_MODULE_URL = "/js/vendor/pdf.min.mjs";
    var PDFJS_WORKER_URL = "/js/vendor/pdf.worker.min.mjs";
    var MAX_PDF_RENDER_PAGES = 50;
    var pdfJsModulePromise = null;
    var DEFAULT_TIMEOUT_MS = 60000; // 60 s mirroring Phase 5 ConversionTimeout
    var MEDIA_TIMEOUT_MS = 180000; // 180 s for local FFmpeg audio transcoding
    var VIDEO_TIMEOUT_MS = 300000; // 300 s for local FFmpeg video transcoding

    function createAbortError() {
        var err = new Error("Operation cancelled.");
        err.name = "AbortError";
        return err;
    }

    function createTimeoutError() {
        var err = new Error("Conversion timed out.");
        err.code = "Timeout";
        err.userMessage = "Conversion timed out after 60 seconds.";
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

    function buildOutputFileName(originalName, targetFormat) {
        var dotIndex = originalName.lastIndexOf(".");
        var baseName = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;
        return baseName + targetFormat.extension;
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

    function createWorkerChannel(workerUrl) {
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

            worker.addEventListener("error", function () {
                terminateWorker(createWorkerCrashError());
            });

            worker.addEventListener("messageerror", function () {
                terminateWorker(createWorkerCrashError());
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
                    abortCleanup: abortCleanup,
                    onProgress: onProgress || null
                };

                payload.id = id;
                w.postMessage(payload, transferables || []);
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

    var channels = {
        image: createWorkerChannel(WORKER_URLS.image),
        spreadsheet: createWorkerChannel(WORKER_URLS.spreadsheet),
        document: createWorkerChannel(WORKER_URLS.document),
        audio: createWorkerChannel(WORKER_URLS.audio)
    };

    function getChannel(category) {
        if (category === "video") {
            return channels.audio;
        }
        return channels[category] || channels.image;
    }

    function inspect(file, signal, category, options) {
        if (signal && signal.aborted) {
            return Promise.reject(createAbortError());
        }

        var channel = getChannel(category);
        return readFileBuffer(file).then(function (buffer) {
            if (signal && signal.aborted) {
                throw createAbortError();
            }
            return channel.send(
                {
                    type: "inspect",
                    bytes: buffer,
                    fileName: file.name || "",
                    options: options || null
                },
                [buffer],
                signal,
                DEFAULT_TIMEOUT_MS
            );
        });
    }

    function convert(stagedFile, targetFormat, signal, options, category, onProgress) {
        if (signal && signal.aborted) {
            return Promise.reject(createAbortError());
        }

        var channel = getChannel(category);
        var timeoutMs = category === "video"
            ? VIDEO_TIMEOUT_MS
            : (category === "audio" ? MEDIA_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);
        return readFileBuffer(stagedFile.file).then(function (buffer) {
            if (signal && signal.aborted) {
                throw createAbortError();
            }
            return channel.send(
                {
                    type: "convert",
                    bytes: buffer,
                    fileName: stagedFile.name || "",
                    targetFormatId: targetFormat.id,
                    mediaMode: category,
                    options: options || null
                },
                [buffer],
                signal,
                timeoutMs,
                onProgress
            );
        }).then(function (result) {
            var blob = new Blob([result.bytes], { type: result.mimeType || targetFormat.mimeType });
            return {
                blob: blob,
                fileName: buildOutputFileName(stagedFile.name, targetFormat),
                durationMs: result.durationMs,
                width: result.width,
                height: result.height,
                rowCount: result.rowCount,
                columnCount: result.columnCount,
                appliedOptions: result.appliedOptions || null
            };
        });
    }

    function loadPdfJs() {
        if (!pdfJsModulePromise) {
            pdfJsModulePromise = import(PDFJS_MODULE_URL).then(function (mod) {
                if (mod && mod.GlobalWorkerOptions) {
                    mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
                }
                return mod;
            });
        }
        return pdfJsModulePromise;
    }

    function canvasToBlob(canvas, mimeType, quality) {
        return new Promise(function (resolve, reject) {
            canvas.toBlob(function (blob) {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error("Could not encode rendered PDF page."));
                }
            }, mimeType, quality);
        });
    }

    function renderPdfToImages(file, targetFormat, options, signal) {
        if (signal && signal.aborted) {
            return Promise.reject(createAbortError());
        }

        var startedAt = performance.now();
        var scale = (options && Number(options.scale)) || 2;
        scale = Math.min(3, Math.max(1, scale));
        var quality = (options && Number(options.quality)) ? (Number(options.quality) / 100) : 0.9;
        var mimeType = targetFormat.mimeType || "image/png";
        var ext = targetFormat.extension || ".png";
        var baseName = file.name ? file.name.replace(/\.[^.]+$/, "") : "document";

        return Promise.all([readFileBuffer(file), loadPdfJs()]).then(function (pair) {
            if (signal && signal.aborted) {
                throw createAbortError();
            }
            var buffer = pair[0];
            var pdfjsLib = pair[1];
            var loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
            return loadingTask.promise;
        }).then(function (pdfDoc) {
            var totalPages = pdfDoc.numPages || 0;
            if (totalPages <= 0) {
                var emptyErr = new Error("PDF has no pages.");
                emptyErr.userMessage = "This PDF contains no pages to render.";
                throw emptyErr;
            }
            if (totalPages > MAX_PDF_RENDER_PAGES) {
                var limitErr = new Error("PDF exceeds page limit.");
                limitErr.userMessage = "This PDF has " + totalPages + " pages, exceeding the " + MAX_PDF_RENDER_PAGES + "-page browser render limit.";
                limitErr.userHint = "Split the PDF into smaller sections before rendering to images.";
                throw limitErr;
            }

            var renderedPages = [];
            var chain = Promise.resolve();

            for (var p = 1; p <= totalPages; p++) {
                (function (pageNum) {
                    chain = chain.then(function () {
                        if (signal && signal.aborted) {
                            throw createAbortError();
                        }
                        return pdfDoc.getPage(pageNum).then(function (page) {
                            var viewport = page.getViewport({ scale: scale });
                            var canvas = document.createElement("canvas");
                            canvas.width = Math.max(1, Math.round(viewport.width));
                            canvas.height = Math.max(1, Math.round(viewport.height));
                            var ctx = canvas.getContext("2d", { alpha: mimeType === "image/png" });
                            if (mimeType === "image/jpeg") {
                                ctx.fillStyle = "#ffffff";
                                ctx.fillRect(0, 0, canvas.width, canvas.height);
                            }
                            return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
                                return canvasToBlob(canvas, mimeType, mimeType === "image/jpeg" ? quality : undefined);
                            }).then(function (blob) {
                                // Free canvas memory immediately after encoding
                                canvas.width = 0;
                                canvas.height = 0;
                                var pageName = totalPages === 1
                                    ? (baseName + ext)
                                    : (baseName + "-page-" + String(pageNum).padStart(String(totalPages).length, "0") + ext);
                                renderedPages.push({
                                    pageNumber: pageNum,
                                    fileName: pageName,
                                    blob: blob,
                                    width: Math.round(viewport.width),
                                    height: Math.round(viewport.height)
                                });
                            });
                        });
                    });
                })(p);
            }

            return chain.then(function () {
                if (typeof pdfDoc.destroy === "function") {
                    try {
                        pdfDoc.destroy();
                    } catch (e) {
                    }
                }
                return {
                    pages: renderedPages,
                    pageCount: renderedPages.length,
                    durationMs: Math.max(1, Math.round(performance.now() - startedAt))
                };
            });
        });
    }

    function imagesToPdf(files, options, signal) {
        if (signal && signal.aborted) {
            return Promise.reject(createAbortError());
        }
        var channel = getChannel("document");
        var readPromises = files.map(function (item) {
            var rawFile = item.file || item;
            var name = item.name || rawFile.name || "image";
            return readFileBuffer(rawFile).then(function (buffer) {
                return { name: name, bytes: buffer };
            });
        });

        return Promise.all(readPromises).then(function (loaded) {
            if (signal && signal.aborted) {
                throw createAbortError();
            }
            var transferables = loaded.map(function (item) { return item.bytes; });
            return channel.send(
                {
                    type: "images-to-pdf",
                    images: loaded,
                    options: options || {}
                },
                transferables,
                signal,
                DEFAULT_TIMEOUT_MS
            );
        }).then(function (result) {
            var blob = new Blob([result.bytes], { type: "application/pdf" });
            return {
                blob: blob,
                pageCount: result.pageCount,
                durationMs: result.durationMs
            };
        });
    }

    function onStatusChange(listener, category) {
        return getChannel(category).onStatusChange(listener);
    }

    function getStatus(category) {
        return getChannel(category).getStatus();
    }

    function terminate(category) {
        if (category && channels[category]) {
            channels[category].terminate(createAbortError());
            return;
        }
        var keys = Object.keys(channels);
        for (var i = 0; i < keys.length; i++) {
            channels[keys[i]].terminate(createAbortError());
        }
    }

    window.addEventListener("pagehide", function () {
        terminate();
    });

    window.JestaConverterEngine = {
        inspect: inspect,
        convert: convert,
        renderPdfToImages: renderPdfToImages,
        imagesToPdf: imagesToPdf,
        onStatusChange: onStatusChange,
        getStatus: getStatus,
        terminate: terminate
    };
})();
