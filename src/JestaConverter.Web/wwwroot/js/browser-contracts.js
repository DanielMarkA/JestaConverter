(function (root) {
    "use strict";

    var megabyte = 1024 * 1024;
    var maxFileMegabytes = 50;
    var maxMediaMegabytes = 100;
    root.jestaBrowserContracts = Object.freeze({
        limits: Object.freeze({
            maxFileSizeBytes: maxFileMegabytes * megabyte,
            maxFileSizeLabel: maxFileMegabytes + " MB",
            maxMediaFileSizeBytes: maxMediaMegabytes * megabyte,
            maxMediaFileSizeLabel: maxMediaMegabytes + " MB",
            maxOutputBytes: 100 * megabyte,
            maxMediaOutputBytes: 150 * megabyte,
            maxImageDimension: 16384,
            maxImagePixels: 100000000,
            maxBatchFiles: 50,
            maxHistoryEntries: 100,
            maxPdfRenderPages: 50,
            maxPdfCanvasPixels: 16777216,
            maxPdfOutputBytes: 100 * megabyte,
            defaultQuality: 85
        }),
        documentPairs: Object.freeze({
            pdf: Object.freeze(["png", "jpeg"]),
            docx: Object.freeze(["pdf", "html", "txt"]),
            md: Object.freeze(["pdf", "html", "txt"]),
            txt: Object.freeze(["pdf", "html"]),
            png: Object.freeze(["pdf"]),
            jpeg: Object.freeze(["pdf"])
        })
    });
})(globalThis);
