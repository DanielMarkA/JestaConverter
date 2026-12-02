export function createConverterOrchestrator(queue, render, renderProgress, recordHistoryEntry, renderHistoryNotice) {
        var {
            state,
            getCategoryConfig,
            isDocumentCategory,
            isMediaCategory,
            isAllStagedDocImages,
            isBatchMode,
            getSingleItem,
            hasStagedFiles,
            setBatchArtifact,
            revokeAllQueueOutputs,
            isBusy,
            getResizeValidationError,
            isSameFormatSingle,
            hasActiveTransformForItem,
            buildConvertOptionsForItem
        } = queue;

        async function saveHistory(owner, entry, isPartial = false) {
            var historySave = { issue: null };
            owner.historySave = historySave;
            var saved = await recordHistoryEntry(entry);
            if (owner.historySave !== historySave) {
                return;
            }
            if (!saved) {
                historySave.issue = entry.outputBlob ? "unsaved-output" : "unsaved-entry";
            } else if (isPartial) {
                historySave.issue = "partial-pdf";
            }
            if (historySave.issue) {
                renderHistoryNotice();
            }
        }

        function buildOutputFileName(originalName, targetFormat, suffixOpts) {
            var dotIndex = originalName.lastIndexOf(".");
            var baseName = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;
            var suffix = "";
            if (suffixOpts && suffixOpts.sameFormat) {
                if (suffixOpts.resized && suffixOpts.width && suffixOpts.height) {
                    suffix = "-" + suffixOpts.width + "x" + suffixOpts.height;
                } else {
                    suffix = "-optimized";
                }
            }
            return baseName + suffix + targetFormat.extension;
        }

        function handleCombinedImagesToPdf() {
            var engine = window.JestaConverterEngine;
            if (!engine || typeof engine.imagesToPdf !== "function") {
                return;
            }
            revokeAllQueueOutputs();
            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = null;
            state.isConverting = true;
            state.batchCancelAllRequested = false;
            state.convertingIndex = 1;
            state.convertingTotal = state.queue.length;
            state.convertingFileName = "combined.pdf";
            state.activeAbortController = typeof AbortController === "function" ? new AbortController() : null;
            var itemsToPack = state.queue.slice();
            for (var i = 0; i < itemsToPack.length; i++) {
                itemsToPack[i].status = "converting";
            }
            render();

            var signal = state.activeAbortController ? state.activeAbortController.signal : undefined;
            var startedAt = performance.now();
            var totalSource = itemsToPack.reduce(function (sum, it) { return sum + it.size; }, 0);
            var outFileName = "jestaconverter-" + itemsToPack.length + "-pages.pdf";

            engine.imagesToPdf(itemsToPack, { pageSize: state.documentOptions.pageSize }, signal)
                .then(function (result) {
                    var durationMs = typeof result.durationMs === "number" ? result.durationMs : (performance.now() - startedAt);
                    setBatchArtifact("pdf", result.blob, outFileName, itemsToPack.length, durationMs);
                    for (var j = 0; j < itemsToPack.length; j++) {
                        itemsToPack[j].status = "completed";
                    }

                    saveHistory(state.batchArtifact, {
                        sourceFileName: itemsToPack.length + " images",
                        sourceFormatId: "images",
                        sourceFormatName: itemsToPack.length + " images",
                        targetFormatId: "pdf",
                        targetFormatName: "PDF",
                        width: null,
                        height: null,
                        sourceSizeBytes: totalSource,
                        outputSizeBytes: result.blob.size,
                        outputFileName: outFileName,
                        durationMs: durationMs,
                        status: "completed",
                        outputBlob: result.blob
                    });
                })
                .catch(function (err) {
                    var cancelled = err && err.name === "AbortError";
                    for (var k = 0; k < itemsToPack.length; k++) {
                        itemsToPack[k].status = cancelled ? "cancelled" : "failed";
                    }
                    state.errorMessage = cancelled ? "PDF creation was cancelled." : ((err && err.userMessage) || "Could not combine images into PDF.");
                    state.errorHint = cancelled ? null : ((err && err.userHint) || "Verify all staged files are valid PNG or JPEG images.");
                })
                .finally(function () {
                    state.isConverting = false;
                    state.convertingIndex = 0;
                    state.convertingTotal = 0;
                    state.convertingFileName = "";
                    state.activeAbortController = null;
                    state.batchCompletedRun = true;
                    render();
                });
        }

        function handleConvert() {
            if (!hasStagedFiles() || !state.selectedTarget || isBusy()) {
                return;
            }
            if (isDocumentCategory() && isBatchMode() && isAllStagedDocImages() && state.selectedTarget.id === "pdf") {
                handleCombinedImagesToPdf();
                return;
            }
            if (getResizeValidationError()) {
                return;
            }
            if (!isBatchMode() && isSameFormatSingle() && !hasActiveTransformForItem(getSingleItem(), state.selectedTarget)) {
                return;
            }

            var engine = window.JestaConverterEngine;
            if (!engine || typeof engine.convert !== "function") {
                state.errorMessage = "Local WASM conversion engine is unavailable. Reload the page and try again.";
                state.errorHint = null;
                render();
                return;
            }

            revokeAllQueueOutputs();
            state.errorMessage = null;
            state.errorHint = null;
            state.infoNotice = null;
            state.isConverting = true;
            state.batchCancelAllRequested = false;
            state.convertingIndex = 0;
            state.convertingTotal = state.queue.length;
            state.convertingFileName = "";
            render();

            var currentTarget = state.selectedTarget;
            var itemsToRun = state.queue.slice();

            (function runNext(idx) {
                if (idx >= itemsToRun.length) {
                    finalizeRun();
                    return;
                }

                var item = itemsToRun[idx];
                if (state.batchCancelAllRequested) {
                    item.status = "cancelled";
                    runNext(idx + 1);
                    return;
                }

                // In batch mode, skip items that are already in the target format (or unsupported pair in Documents) when no transform is requested.
                if (isDocumentCategory()) {
                    var docCompat = (getCategoryConfig() && getCategoryConfig().compatibleTargets) || {};
                    var allowedForItem = docCompat[item.format.id] || [];
                    if (allowedForItem.indexOf(currentTarget.id) < 0) {
                        item.status = "skipped";
                        item.errorMessage = item.format.displayName + " → " + currentTarget.displayName + " unsupported";
                        runNext(idx + 1);
                        return;
                    }
                } else if (item.format.id === currentTarget.id && !hasActiveTransformForItem(item, currentTarget)) {
                    item.status = "skipped";
                    item.errorMessage = "Already " + currentTarget.displayName;
                    runNext(idx + 1);
                    return;
                }

                state.convertingIndex = idx + 1;
                state.convertingFileName = item.name;
                item.status = "converting";
                state.activeAbortController = typeof AbortController === "function" ? new AbortController() : null;
                render();

                var startedAt = performance.now();
                var signal = state.activeAbortController ? state.activeAbortController.signal : undefined;
                var convertOptions = buildConvertOptionsForItem(item, currentTarget);

                Promise.resolve()
                    .then(function () {
                        if (engine.usesPdfRenderer(state.category, item.format.id, currentTarget.id)) {
                            return engine.renderPdfToImages(item.file, currentTarget, convertOptions, signal).then(async function (pdfRes) {
                                if (!pdfRes || !pdfRes.pages || pdfRes.pages.length === 0) {
                                    throw new Error("PDF rendering produced no pages.");
                                }
                                if (pdfRes.pages.length === 1) {
                                    var p0 = pdfRes.pages[0];
                                    return {
                                        blob: p0.blob,
                                        fileName: p0.fileName,
                                        width: p0.width,
                                        height: p0.height,
                                        durationMs: pdfRes.durationMs
                                    };
                                }
                                var zipEntries = pdfRes.pages.map(function (pg) {
                                    return { name: pg.fileName, blob: pg.blob };
                                });
                                var baseDoc = item.name.replace(/\.[^.]+$/, "");
                                var pack = await window.JestaZipBuilder.packageOutputs(zipEntries, undefined, signal);
                                if (pack.blob) {
                                    return {
                                        blob: pack.blob,
                                        fileName: baseDoc + "-" + pdfRes.pages.length + "-pages.zip",
                                        durationMs: pdfRes.durationMs
                                    };
                                }
                                return {
                                    ...pdfRes.pages[0],
                                    durationMs: pdfRes.durationMs,
                                    extraPages: pdfRes.pages.slice(1),
                                    packagingNotice: pack.notice
                                };
                            });
                        }
                        var onProgress = isMediaCategory()
                            ? function (ratio) {
                                state.mediaProgress = Math.round(ratio * 100);
                                if (state.isConverting) {
                                    renderProgress();
                                }
                            }
                            : null;
                        state.mediaProgress = isMediaCategory() ? 0 : null;
                        return engine.convert(item, currentTarget, signal, convertOptions, state.category, onProgress);
                    })
                    .then(function (result) {
                        if (!result || !result.blob) {
                            throw new Error("Conversion did not produce output data.");
                        }
                        var outputUrl = URL.createObjectURL(result.blob);
                        var outputWidth = Number(result.width) || item.width;
                        var outputHeight = Number(result.height) || item.height;
                        var isSameFmt = item.format.id === currentTarget.id;
                        var outputFileName = (isDocumentCategory() && result.fileName)
                            ? result.fileName
                            : buildOutputFileName(item.name, currentTarget, {
                                sameFormat: isSameFmt,
                                resized: Boolean(outputWidth && item.width && (outputWidth !== item.width || outputHeight !== item.height)),
                                width: outputWidth,
                                height: outputHeight
                            });
                        var durationMs = typeof result.durationMs === "number" ? result.durationMs : (performance.now() - startedAt);

                        item.status = "completed";
                        item.outputBlob = result.blob;
                        item.outputUrl = outputUrl;
                        item.outputFileName = outputFileName;
                        item.outputSizeBytes = result.blob.size;
                        item.outputWidth = outputWidth;
                        item.outputHeight = outputHeight;
                        item.durationMs = durationMs;
                        if (result.extraPages) {
                            state.packagingNotice = result.packagingNotice;
                            item.extraOutputs = result.extraPages.map(function (page) {
                                return { blob: page.blob, url: URL.createObjectURL(page.blob), filename: page.fileName };
                            });
                            item.outputSizeBytes += item.extraOutputs.reduce(function (sum, file) { return sum + file.blob.size; }, 0);
                        }

                        saveHistory(item, {
                            sourceFileName: item.name,
                            sourceFormatId: item.format.id,
                            sourceFormatName: item.format.displayName,
                            targetFormatId: currentTarget.id,
                            targetFormatName: currentTarget.displayName,
                            width: outputWidth,
                            height: outputHeight,
                            sourceSizeBytes: item.size,
                            outputSizeBytes: result.blob.size,
                            outputFileName: outputFileName,
                            durationMs: durationMs,
                            status: "completed",
                            outputBlob: result.blob
                        }, Boolean(result.extraPages?.length));
                    })
                    .catch(function (err) {
                        if (err && err.name === "AbortError") {
                            item.status = "cancelled";
                            saveHistory(item, {
                                sourceFileName: item.name,
                                sourceFormatId: item.format.id,
                                sourceFormatName: item.format.displayName,
                                targetFormatId: currentTarget.id,
                                targetFormatName: currentTarget.displayName,
                                width: item.width,
                                height: item.height,
                                sourceSizeBytes: item.size,
                                outputSizeBytes: null,
                                outputFileName: null,
                                durationMs: performance.now() - startedAt,
                                status: "cancelled",
                                outputBlob: null
                            });
                        } else {
                            item.status = "failed";
                            item.errorMessage = (err && err.userMessage) || "Conversion failed.";
                            if (!isBatchMode()) {
                                state.errorMessage = item.errorMessage;
                                state.errorHint = (err && err.userHint) || "Your original file was not modified. Retry or pick another target format.";
                            }
                            saveHistory(item, {
                                sourceFileName: item.name,
                                sourceFormatId: item.format.id,
                                sourceFormatName: item.format.displayName,
                                targetFormatId: currentTarget.id,
                                targetFormatName: currentTarget.displayName,
                                width: item.width,
                                height: item.height,
                                sourceSizeBytes: item.size,
                                outputSizeBytes: null,
                                outputFileName: null,
                                durationMs: performance.now() - startedAt,
                                status: "failed",
                                errorMessage: item.errorMessage,
                                outputBlob: null
                            });
                        }
                    })
                    .finally(function () {
                        state.activeAbortController = null;
                        render();
                        runNext(idx + 1);
                    });
            })(0);

            async function finalizeRun() {
                try {
                    var completedItems = state.queue.filter(function (q) {
                        return q.status === "completed" && q.outputBlob instanceof Blob;
                    });
                    if (isBatchMode() && completedItems.length >= 2 && !state.packagingNotice) {
                        state.isPackaging = true;
                        state.activeAbortController = new AbortController();
                        render();
                        var zipEntries = completedItems.map(function (q) {
                            return { name: q.outputFileName, blob: q.outputBlob };
                        });
                        var pack = await window.JestaZipBuilder.packageOutputs(zipEntries, undefined, state.activeAbortController.signal);
                        if (pack.blob) {
                            var filename = "jestaconverter-" + completedItems.length + "-" + getCategoryConfig().plural + ".zip";
                            setBatchArtifact("zip", pack.blob, filename, completedItems.length);
                        } else {
                            state.packagingNotice = pack.notice;
                        }
                    }
                } catch (error) {
                    state.packagingNotice = error?.name === "AbortError"
                        ? "ZIP packaging was cancelled. Download files individually from the queue."
                        : "The ZIP could not be created. Download files individually from the queue.";
                } finally {
                    state.isPackaging = false;
                    state.activeAbortController = null;
                    state.isConverting = false;
                    state.convertingIndex = 0;
                    state.convertingTotal = 0;
                    state.convertingFileName = "";
                    state.batchCompletedRun = true;
                    render();
                }
            }
        }

        function handleCancelAll() {
            state.batchCancelAllRequested = true;
            if (state.activeAbortController) {
                state.activeAbortController.abort();
            }
        }

        function handleCancelSingleItem(itemId) {
            var active = state.queue.find(function (q) { return q.id === itemId && q.status === "converting"; });
            if (active && state.activeAbortController) {
                // Abort only the active worker; do NOT set batchCancelAllRequested so the queue continues.
                state.activeAbortController.abort();
            }
        }

        return {
            handleConvert,
            handleCancelAll,
            handleCancelSingleItem
        };
    }
