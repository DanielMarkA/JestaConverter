(function () {
    "use strict";

    var LIMITS = {
        maxFileSizeBytes: 50 * 1024 * 1024,
        maxFileSizeLabel: "50 MB",
        maxMediaFileSizeBytes: 100 * 1024 * 1024,
        maxMediaFileSizeLabel: "100 MB",
        maxImageDimension: 16384,
        maxImagePixels: 100000000,
        maxBatchFiles: 50,
        maxHistoryEntries: 100,
        maxPdfRenderPages: 50,
        defaultQuality: 85
    };

    function allExceptSelf(formatIds) {
        var map = {};
        for (var i = 0; i < formatIds.length; i++) {
            var src = formatIds[i];
            map[src] = [];
            for (var j = 0; j < formatIds.length; j++) {
                if (formatIds[j] !== src) {
                    map[src].push(formatIds[j]);
                }
            }
        }
        return map;
    }

    var IMAGE_FORMATS = [
        { id: "png", displayName: "PNG", extension: ".png", mimeType: "image/png", detail: ".png · Lossless" },
        { id: "jpeg", displayName: "JPEG", extension: ".jpg", mimeType: "image/jpeg", detail: ".jpg · Lossy", lossy: true },
        { id: "webp", displayName: "WebP", extension: ".webp", mimeType: "image/webp", detail: ".webp · Modern", lossy: true },
        { id: "bmp", displayName: "BMP", extension: ".bmp", mimeType: "image/bmp", detail: ".bmp · Uncompressed" },
        { id: "avif", displayName: "AVIF", extension: ".avif", mimeType: "image/avif", detail: ".avif · High-efficiency", lossy: true },
        { id: "gif", displayName: "GIF", extension: ".gif", mimeType: "image/gif", detail: ".gif · Indexed" },
        { id: "tiff", displayName: "TIFF", extension: ".tiff", mimeType: "image/tiff", detail: ".tiff · Archival" }
    ];

    var SPREADSHEET_FORMATS = [
        { id: "xlsx", displayName: "XLSX", extension: ".xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", detail: ".xlsx · Excel workbook" },
        { id: "csv", displayName: "CSV", extension: ".csv", mimeType: "text/csv;charset=utf-8", detail: ".csv · Comma-separated" },
        { id: "tsv", displayName: "TSV", extension: ".tsv", mimeType: "text/tab-separated-values;charset=utf-8", detail: ".tsv · Tab-separated" },
        { id: "json", displayName: "JSON", extension: ".json", mimeType: "application/json;charset=utf-8", detail: ".json · Structured records" }
    ];

    var DOCUMENT_SOURCE_FORMATS = [
        { id: "pdf", displayName: "PDF", extension: ".pdf", mimeType: "application/pdf", detail: ".pdf · Portable document" },
        { id: "docx", displayName: "DOCX", extension: ".docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", detail: ".docx · Word document" },
        { id: "md", displayName: "Markdown", extension: ".md", mimeType: "text/markdown;charset=utf-8", detail: ".md · Plain markup" },
        { id: "txt", displayName: "TXT", extension: ".txt", mimeType: "text/plain;charset=utf-8", detail: ".txt · Plain text" },
        { id: "png", displayName: "PNG", extension: ".png", mimeType: "image/png", detail: ".png · Image to PDF" },
        { id: "jpeg", displayName: "JPEG", extension: ".jpg", mimeType: "image/jpeg", detail: ".jpg · Image to PDF" }
    ];

    var DOCUMENT_TARGET_FORMATS = [
        { id: "pdf", displayName: "PDF", extension: ".pdf", mimeType: "application/pdf", detail: ".pdf · Portable document" },
        { id: "html", displayName: "HTML", extension: ".html", mimeType: "text/html;charset=utf-8", detail: ".html · Standalone web page" },
        { id: "txt", displayName: "TXT", extension: ".txt", mimeType: "text/plain;charset=utf-8", detail: ".txt · Plain text" },
        { id: "png", displayName: "PNG", extension: ".png", mimeType: "image/png", detail: ".png · PDF pages as images" },
        { id: "jpeg", displayName: "JPEG", extension: ".jpg", mimeType: "image/jpeg", detail: ".jpg · PDF pages as images", lossy: true }
    ];

    var AUDIO_TARGET_FORMATS = [
        { id: "mp3", displayName: "MP3", extension: ".mp3", mimeType: "audio/mpeg", detail: ".mp3 · Universal lossy", lossy: true },
        { id: "wav", displayName: "WAV", extension: ".wav", mimeType: "audio/wav", detail: ".wav · Uncompressed PCM" },
        { id: "ogg", displayName: "OGG", extension: ".ogg", mimeType: "audio/ogg", detail: ".ogg · Vorbis audio", lossy: true },
        { id: "flac", displayName: "FLAC", extension: ".flac", mimeType: "audio/flac", detail: ".flac · Lossless" },
        { id: "m4a", displayName: "M4A", extension: ".m4a", mimeType: "audio/mp4", detail: ".m4a · AAC audio", lossy: true }
    ];

    var AUDIO_SOURCE_FORMATS = AUDIO_TARGET_FORMATS.map(function (f) {
        return { id: f.id, displayName: f.displayName, extension: f.extension, mimeType: f.mimeType, detail: f.detail, kind: "audio" };
    }).concat([
        { id: "mp4", displayName: "MP4", extension: ".mp4", mimeType: "video/mp4", detail: ".mp4 · Extract audio", kind: "video" },
        { id: "webm", displayName: "WebM", extension: ".webm", mimeType: "video/webm", detail: ".webm · Extract audio", kind: "video" },
        { id: "mkv", displayName: "MKV", extension: ".mkv", mimeType: "video/x-matroska", detail: ".mkv · Extract audio", kind: "video" },
        { id: "mov", displayName: "MOV", extension: ".mov", mimeType: "video/quicktime", detail: ".mov · Extract audio", kind: "video" }
    ]);

    var AUDIO_COMPATIBLE_TARGETS = allExceptSelf(["mp3", "wav", "ogg", "flac", "m4a"]);
    AUDIO_COMPATIBLE_TARGETS.mp4 = ["mp3", "wav", "ogg", "flac", "m4a"];
    AUDIO_COMPATIBLE_TARGETS.webm = ["mp3", "wav", "ogg", "flac", "m4a"];
    AUDIO_COMPATIBLE_TARGETS.mkv = ["mp3", "wav", "ogg", "flac", "m4a"];
    AUDIO_COMPATIBLE_TARGETS.mov = ["mp3", "wav", "ogg", "flac", "m4a"];

    var VIDEO_SOURCE_FORMATS = [
        { id: "mp4", displayName: "MP4", extension: ".mp4", mimeType: "video/mp4", detail: ".mp4 · H.264 universal", kind: "video" },
        { id: "webm", displayName: "WebM", extension: ".webm", mimeType: "video/webm", detail: ".webm · VP8 web video", kind: "video" },
        { id: "mkv", displayName: "MKV", extension: ".mkv", mimeType: "video/x-matroska", detail: ".mkv · Matroska container", kind: "video" },
        { id: "mov", displayName: "MOV", extension: ".mov", mimeType: "video/quicktime", detail: ".mov · QuickTime H.264", kind: "video" }
    ];

    var VIDEO_TARGET_FORMATS = VIDEO_SOURCE_FORMATS.concat([
        { id: "gif", displayName: "GIF", extension: ".gif", mimeType: "image/gif", detail: ".gif · Animated clip" }
    ]);

    var VIDEO_COMPATIBLE_TARGETS = {
        mp4: ["webm", "mkv", "mov", "gif"],
        webm: ["mp4", "mkv", "mov", "gif"],
        mkv: ["mp4", "webm", "mov", "gif"],
        mov: ["mp4", "webm", "mkv", "gif"]
    };

    var CATEGORIES = [
        {
            id: "image",
            name: "Images",
            title: "Image Converter",
            tagline: "Lossless & lossy conversion, resize, quality control, metadata strip, and batch ZIP.",
            engine: "ImageMagick WASM",
            sourceLabel: "Source image",
            singular: "image",
            plural: "images",
            maxFileSizeBytes: LIMITS.maxFileSizeBytes,
            maxFileSizeLabel: LIMITS.maxFileSizeLabel,
            accept: ".png,.jpg,.jpeg,.webp,.bmp,.avif,.gif,.tif,.tiff,image/png,image/jpeg,image/webp,image/bmp,image/avif,image/gif,image/tiff",
            sourceFormats: IMAGE_FORMATS,
            targetFormats: IMAGE_FORMATS,
            compatibleTargets: allExceptSelf(["png", "jpeg", "webp", "bmp", "avif", "gif", "tiff"]),
            utilities: ["Resize", "Quality", "Strip EXIF", "Batch ZIP"]
        },
        {
            id: "spreadsheet",
            name: "Spreadsheets",
            title: "Spreadsheet Converter",
            tagline: "Convert Excel workbooks and delimited tables locally with sheet selection and preview.",
            engine: "Pure-JS Spreadsheet Engine",
            sourceLabel: "Source spreadsheet",
            singular: "spreadsheet",
            plural: "spreadsheets",
            maxFileSizeBytes: LIMITS.maxFileSizeBytes,
            maxFileSizeLabel: LIMITS.maxFileSizeLabel,
            accept: ".xlsx,.csv,.tsv,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/tab-separated-values,application/json",
            sourceFormats: SPREADSHEET_FORMATS,
            targetFormats: SPREADSHEET_FORMATS,
            compatibleTargets: allExceptSelf(["xlsx", "csv", "tsv", "json"]),
            utilities: ["Sheet picker", "Header row", "Pretty JSON", "Batch ZIP"]
        },
        {
            id: "document",
            name: "Documents",
            title: "Document Converter",
            tagline: "Convert DOCX, Markdown, TXT, and images to PDF/HTML/TXT, or render PDF pages to PNG/JPEG.",
            engine: "PDF.js & pdf-lib",
            sourceLabel: "Source document",
            singular: "document",
            plural: "documents",
            maxFileSizeBytes: LIMITS.maxFileSizeBytes,
            maxFileSizeLabel: LIMITS.maxFileSizeLabel,
            accept: ".pdf,.docx,.md,.markdown,.txt,.png,.jpg,.jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain,image/png,image/jpeg",
            sourceFormats: DOCUMENT_SOURCE_FORMATS,
            targetFormats: DOCUMENT_TARGET_FORMATS,
            compatibleTargets: {
                pdf: ["png", "jpeg"],
                docx: ["pdf", "html", "txt"],
                md: ["pdf", "html", "txt"],
                txt: ["pdf", "html"],
                png: ["pdf"],
                jpeg: ["pdf"]
            },
            utilities: ["PDF to PNG/JPEG", "DOCX/MD to PDF", "Multi-page ZIP"]
        },
        {
            id: "audio",
            name: "Audio",
            title: "Audio Converter",
            tagline: "Transcode between MP3, WAV, OGG, FLAC, and M4A — or extract audio tracks from video files.",
            engine: "FFmpeg WASM (lazy-loaded)",
            sourceLabel: "Source audio or video",
            singular: "audio file",
            plural: "audio files",
            maxFileSizeBytes: LIMITS.maxMediaFileSizeBytes,
            maxFileSizeLabel: LIMITS.maxMediaFileSizeLabel,
            accept: ".mp3,.wav,.ogg,.flac,.m4a,.mp4,.webm,.mkv,.mov,audio/*,video/mp4,video/webm,video/quicktime",
            sourceFormats: AUDIO_SOURCE_FORMATS,
            targetFormats: AUDIO_TARGET_FORMATS,
            compatibleTargets: AUDIO_COMPATIBLE_TARGETS,
            utilities: ["Bitrate control", "Extract from video", "Audio preview"]
        },
        {
            id: "video",
            name: "Video",
            title: "Video Converter",
            tagline: "Transcode MP4, WebM, MKV, and MOV containers or export animated GIF clips locally.",
            engine: "FFmpeg WASM (lazy-loaded)",
            sourceLabel: "Source video",
            singular: "video",
            plural: "videos",
            maxFileSizeBytes: LIMITS.maxMediaFileSizeBytes,
            maxFileSizeLabel: LIMITS.maxMediaFileSizeLabel,
            accept: ".mp4,.webm,.mkv,.mov,video/mp4,video/webm,video/quicktime,video/x-matroska",
            sourceFormats: VIDEO_SOURCE_FORMATS,
            targetFormats: VIDEO_TARGET_FORMATS,
            compatibleTargets: VIDEO_COMPATIBLE_TARGETS,
            utilities: ["CRF quality", "Resolution cap", "Mute audio", "Animated GIF"]
        }
    ];

    var CATEGORY_BY_ID = {};
    for (var i = 0; i < CATEGORIES.length; i++) {
        CATEGORY_BY_ID[CATEGORIES[i].id] = CATEGORIES[i];
    }

    function getCategory(id) {
        return CATEGORY_BY_ID[id] || null;
    }

    function getCategories() {
        return CATEGORIES.slice();
    }

    function getPairsForCategory(id) {
        var category = getCategory(id);
        if (!category) {
            return [];
        }
        var targetById = {};
        for (var t = 0; t < category.targetFormats.length; t++) {
            targetById[category.targetFormats[t].id] = category.targetFormats[t];
        }

        var pairs = [];
        for (var s = 0; s < category.sourceFormats.length; s++) {
            var src = category.sourceFormats[s];
            var allowed = category.compatibleTargets[src.id] || [];
            for (var k = 0; k < allowed.length; k++) {
                var target = targetById[allowed[k]];
                if (target) {
                    pairs.push({
                        categoryId: category.id,
                        source: src,
                        target: target
                    });
                }
            }
        }
        return pairs;
    }

    function getSummary() {
        var uniqueFormats = {};
        var pairCount = 0;
        for (var c = 0; c < CATEGORIES.length; c++) {
            var cat = CATEGORIES[c];
            for (var s = 0; s < cat.sourceFormats.length; s++) {
                uniqueFormats[cat.sourceFormats[s].id] = true;
            }
            for (var t = 0; t < cat.targetFormats.length; t++) {
                uniqueFormats[cat.targetFormats[t].id] = true;
            }
            pairCount += getPairsForCategory(cat.id).length;
        }
        return {
            categoryCount: CATEGORIES.length,
            formatCount: Object.keys(uniqueFormats).length,
            pairCount: pairCount
        };
    }

    window.jestaCapabilities = {
        LIMITS: LIMITS,
        CATEGORIES: CATEGORIES,
        getCategory: getCategory,
        getCategories: getCategories,
        getPairsForCategory: getPairsForCategory,
        getSummary: getSummary
    };
})();
