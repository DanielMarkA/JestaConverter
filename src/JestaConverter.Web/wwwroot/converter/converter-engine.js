(function () {
    "use strict";

    var WORKER_URLS = {
        image: "/js/converter.worker.js",
        spreadsheet: "/js/spreadsheet.worker.js",
        document: "/js/document.worker.js",
        media: "/js/media.worker.js"
    };
    var PDFJS_MODULE_URL = "/js/vendor/pdf.min.mjs";
    var PDFJS_WORKER_URL = "/js/vendor/pdf.worker.min.mjs";
    var PDF_RENDER_TIMEOUT_MS = 120000;
    var limits = globalThis.jestaBrowserContracts.limits;
    var pdfJsModulePromise = null;
    var DEFAULT_TIMEOUT_MS = 60000; // 60 s mirroring Phase 5 ConversionTimeout
    var MEDIA_TIMEOUT_MS = 180000; // 180 s for local FFmpeg audio transcoding
    var VIDEO_TIMEOUT_MS = 300000; // 300 s for local FFmpeg video transcoding

    var { createWorkerChannel, createAbortError, createTimeoutError } = window.JestaWorkerTransport;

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

    var channels = {
        image: createWorkerChannel(WORKER_URLS.image, window.jestaOfflineReady),
        spreadsheet: createWorkerChannel(WORKER_URLS.spreadsheet),
        document: createWorkerChannel(WORKER_URLS.document),
        media: createWorkerChannel(WORKER_URLS.media, window.jestaOfflineReady)
    };

    function getChannel(category) {
        if (category === "audio" || category === "video") {
            return channels.media;
        }
        return channels[category] || channels.image;
    }

    function usesPdfRenderer(category, sourceId, targetId) {
        return category === "document" && sourceId === "pdf" && (targetId === "png" || targetId === "jpeg");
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
            }).catch(function (error) {
                pdfJsModulePromise = null;
                throw error;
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

    async function renderPdfToImages(file, targetFormat, options, signal) {
        if (signal && signal.aborted) {
            throw createAbortError();
        }

        var startedAt = performance.now();
        var scale = (options && Number(options.scale)) || 2;
        scale = Math.min(3, Math.max(1, scale));
        var quality = (options && Number(options.quality)) ? (Number(options.quality) / 100) : 0.9;
        var mimeType = targetFormat.mimeType || "image/png";
        var ext = targetFormat.extension || ".png";
        var baseName = file.name ? file.name.replace(/\.[^.]+$/, "") : "document";

        var pdfDoc;
        var loadingTask;
        var renderTask;
        var rejectStopped;
        var stopError;
        var stopped = new Promise(function (_, reject) { rejectStopped = reject; });
        function stop(error) {
            if (stopError) return;
            stopError = error;
            rejectStopped(error);
            if (renderTask) renderTask.cancel();
        }
        function onAbort() { stop(createAbortError()); }
        function checkDeadline() {
            if (stopError) throw stopError;
            if (performance.now() - startedAt >= PDF_RENDER_TIMEOUT_MS) {
                throw createTimeoutError(PDF_RENDER_TIMEOUT_MS);
            }
        }
        var timer = setTimeout(function () { stop(createTimeoutError(PDF_RENDER_TIMEOUT_MS)); }, PDF_RENDER_TIMEOUT_MS);
        if (signal) signal.addEventListener("abort", onAbort, { once: true });

        try {
            var [buffer, pdfjsLib] = await Promise.race([Promise.all([readFileBuffer(file), loadPdfJs()]), stopped]);
            checkDeadline();
            loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
            pdfDoc = await Promise.race([loadingTask.promise, stopped]);
            var totalPages = pdfDoc.numPages || 0;
            if (totalPages <= 0) {
                var emptyErr = new Error("PDF has no pages.");
                emptyErr.userMessage = "This PDF contains no pages to render.";
                throw emptyErr;
            }
            if (totalPages > limits.maxPdfRenderPages) {
                var limitErr = new Error("PDF exceeds page limit.");
                limitErr.userMessage = "This PDF has " + totalPages + " pages, exceeding the " + limits.maxPdfRenderPages + "-page browser render limit.";
                limitErr.userHint = "Split the PDF into smaller sections before rendering to images.";
                throw limitErr;
            }

            var renderedPages = [];
            var outputBytes = 0;
            for (var pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
                checkDeadline();
                var page = await Promise.race([pdfDoc.getPage(pageNumber), stopped]);
                checkDeadline();
                var viewport = page.getViewport({ scale: scale });
                var width = Math.max(1, Math.ceil(viewport.width));
                var height = Math.max(1, Math.ceil(viewport.height));
                if (!(width <= limits.maxImageDimension && height <= limits.maxImageDimension &&
                    width * height <= limits.maxPdfCanvasPixels)) {
                    var canvasError = new Error("PDF page exceeds the canvas budget.");
                    canvasError.userMessage = "Page " + pageNumber + " is too large to render at this scale.";
                    canvasError.userHint = "Choose a lower PDF render scale and try again.";
                    throw canvasError;
                }

                var canvas = document.createElement("canvas");
                try {
                    canvas.width = width;
                    canvas.height = height;
                    var ctx = canvas.getContext("2d", { alpha: mimeType === "image/png" });
                    if (!ctx) throw new Error("Could not allocate the PDF rendering canvas.");
                    renderTask = page.render({ canvasContext: ctx, viewport: viewport });
                    await Promise.race([renderTask.promise, stopped]);
                    renderTask = null;
                    checkDeadline();
                    var blob = await Promise.race([canvasToBlob(canvas, mimeType, mimeType === "image/jpeg" ? quality : undefined), stopped]);
                    checkDeadline();
                    outputBytes += blob.size;
                    if (outputBytes > limits.maxPdfOutputBytes) {
                        var outputError = new Error("PDF export exceeds the output budget.");
                        outputError.userMessage = "The exported PDF pages exceed the " + (limits.maxPdfOutputBytes / (1024 * 1024)) + " MB browser limit.";
                        outputError.userHint = "Use a lower render scale, choose JPEG, or split the PDF.";
                        throw outputError;
                    }
                    var suffix = totalPages === 1 ? "" : "-page-" + String(pageNumber).padStart(String(totalPages).length, "0");
                    renderedPages.push({ pageNumber, fileName: baseName + suffix + ext, blob, width, height });
                } finally {
                    renderTask = null;
                    canvas.width = 0;
                    canvas.height = 0;
                    page.cleanup();
                }
            }

            return {
                pages: renderedPages,
                pageCount: renderedPages.length,
                durationMs: Math.max(1, Math.round(performance.now() - startedAt))
            };
        } finally {
            clearTimeout(timer);
            if (signal) signal.removeEventListener("abort", onAbort);
            var pdfResource = pdfDoc || loadingTask;
            if (pdfResource) {
                try { await pdfResource.destroy(); } catch {}
            }
        }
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
        if (category) {
            getChannel(category).terminate(createAbortError());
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
        usesPdfRenderer: usesPdfRenderer,
        renderPdfToImages: renderPdfToImages,
        imagesToPdf: imagesToPdf,
        onStatusChange: onStatusChange,
        getStatus: getStatus,
        terminate: terminate
    };
})();
