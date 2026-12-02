import "./browser-contracts.js";
import "./wasm-bundles.js";

const { loader: MAGICK_LOADER_URL, binary: WASM_URL } = globalThis.jestaWasmBundles.magick;

// Guardrails mirroring Phase 5 ConversionWorkflowOptions
const {
    maxFileSizeBytes: MAX_INPUT_BYTES,
    maxFileSizeLabel: MAX_INPUT_LABEL,
    maxOutputBytes: MAX_OUTPUT_BYTES,
    maxImageDimension: MAX_IMAGE_DIMENSION,
    maxImagePixels: MAX_IMAGE_PIXELS
} = globalThis.jestaBrowserContracts.limits;
const MIN_QUALITY = 1;
const MAX_QUALITY = 100;
const LOSSY_QUALITY_FORMATS = new Set(["jpeg", "webp", "avif"]);

const TARGET_FORMAT_MAP = {
    png: { magickFormat: "Png", mimeType: "image/png", extension: ".png" },
    jpeg: { magickFormat: "Jpeg", mimeType: "image/jpeg", extension: ".jpg" },
    webp: { magickFormat: "WebP", mimeType: "image/webp", extension: ".webp" },
    bmp: { magickFormat: "Bmp", mimeType: "image/bmp", extension: ".bmp" },
    avif: { magickFormat: "Avif", mimeType: "image/avif", extension: ".avif" },
    gif: { magickFormat: "Gif", mimeType: "image/gif", extension: ".gif" },
    tiff: { magickFormat: "Tiff", mimeType: "image/tiff", extension: ".tiff" }
};

let initPromise = null;

function createUserError(code, userMessage, userHint) {
    return { code, userMessage, userHint };
}

function normalizeDetectedFormat(rawFormat) {
    if (!rawFormat) {
        return null;
    }

    const upper = String(rawFormat).trim().toUpperCase();
    if (upper === "PNG" || upper === "PNG8" || upper === "PNG24" || upper === "PNG32" || upper === "PNG00" || upper === "PNG48" || upper === "PNG64") {
        return "png";
    }
    if (upper === "JPEG" || upper === "JPG" || upper === "JPE" || upper === "PJPEG") {
        return "jpeg";
    }
    if (upper === "WEBP") {
        return "webp";
    }
    if (upper === "BMP" || upper === "BMP2" || upper === "BMP3") {
        return "bmp";
    }
    if (upper === "AVIF") {
        return "avif";
    }
    if (upper === "GIF" || upper === "GIF87") {
        return "gif";
    }
    if (upper === "TIFF" || upper === "TIF" || upper === "TIFF64") {
        return "tiff";
    }

    return null;
}

async function ensureInitialized() {
    if (initPromise) {
        return initPromise;
    }

    self.postMessage({ type: "engine-status", status: "loading" });

    initPromise = (async () => {
        try {
            // Import during initialization so the message listener can receive the first request.
            const [magick, response] = await Promise.all([
                import(MAGICK_LOADER_URL),
                fetch(WASM_URL, { credentials: "same-origin" })
            ]);
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const wasmBytes = new Uint8Array(await response.arrayBuffer());
            await magick.initializeImageMagick(wasmBytes);
            self.postMessage({ type: "engine-status", status: "ready" });
            return magick;
        } catch (err) {
            initPromise = null;
            self.postMessage({ type: "engine-status", status: "error" });
            throw createUserError(
                "EngineInitFailed",
                "The local image conversion engine could not be initialized.",
                "Reload the page and try again."
            );
        }
    })();

    return initPromise;
}

function inspectBytesPreDecode(bytes, MagickImageInfo) {
    if (!bytes || bytes.byteLength === 0) {
        throw createUserError(
            "EmptyFile",
            "The selected file is empty.",
            `Choose a non-empty PNG, JPEG, WebP, BMP, AVIF, GIF, or TIFF image up to ${MAX_INPUT_LABEL}.`
        );
    }

    if (bytes.byteLength > MAX_INPUT_BYTES) {
        throw createUserError(
            "InputTooLarge",
            `The selected file exceeds the ${MAX_INPUT_LABEL} limit.`,
            "Select a smaller file or compress it before staging."
        );
    }

    let info;
    try {
        info = MagickImageInfo.create(bytes);
    } catch {
        throw createUserError(
            "UnsupportedOrCorrupt",
            "Unsupported or corrupted image file.",
            `Choose a valid PNG, JPEG, WebP, BMP, AVIF, GIF, or TIFF file up to ${MAX_INPUT_LABEL}.`
        );
    }

    const formatId = normalizeDetectedFormat(info.format);
    if (!formatId) {
        throw createUserError(
            "UnsupportedFormat",
            "Unsupported image format.",
            "Supported formats are PNG, JPEG, WebP, BMP, AVIF, GIF, and TIFF."
        );
    }

    const width = Number(info.width) || 0;
    const height = Number(info.height) || 0;
    if (width <= 0 || height <= 0) {
        throw createUserError(
            "InvalidDimensions",
            "The image dimensions could not be verified.",
            "The file may be damaged or incomplete."
        );
    }

    if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
        throw createUserError(
            "DimensionLimitExceeded",
            `Image dimensions exceed the ${MAX_IMAGE_DIMENSION.toLocaleString()} px side limit.`,
            "Resize the image before converting."
        );
    }

    if (width * height > MAX_IMAGE_PIXELS) {
        throw createUserError(
            "PixelLimitExceeded",
            "Image exceeds the 100 megapixel safety limit.",
            "Resize the image to stay within browser memory limits."
        );
    }

    return { formatId, width, height };
}

async function handleInspect(bytesBuffer) {
    const { MagickImageInfo } = await ensureInitialized();
    const bytes = new Uint8Array(bytesBuffer);
    return inspectBytesPreDecode(bytes, MagickImageInfo);
}

function normalizeConvertOptions(rawOptions, targetId, inspected) {
    const opts = rawOptions && typeof rawOptions === "object" ? rawOptions : {};

    let quality = null;
    if (LOSSY_QUALITY_FORMATS.has(targetId) && opts.quality !== undefined && opts.quality !== null && opts.quality !== "") {
        const parsedQuality = Math.round(Number(opts.quality));
        if (!Number.isFinite(parsedQuality) || parsedQuality < MIN_QUALITY || parsedQuality > MAX_QUALITY) {
            throw createUserError(
                "InvalidQuality",
                `Quality must be between ${MIN_QUALITY} and ${MAX_QUALITY}.`,
                "Adjust the quality slider and try again."
            );
        }
        quality = parsedQuality;
    }

    let resize = null;
    let resizeChanged = false;
    if (opts.resize && typeof opts.resize === "object") {
        const hasWidth = opts.resize.width !== undefined && opts.resize.width !== null && opts.resize.width !== "";
        const hasHeight = opts.resize.height !== undefined && opts.resize.height !== null && opts.resize.height !== "";

        if (hasWidth || hasHeight) {
            let targetWidth = hasWidth ? Math.round(Number(opts.resize.width)) : null;
            let targetHeight = hasHeight ? Math.round(Number(opts.resize.height)) : null;

            if (hasWidth && (!Number.isFinite(targetWidth) || targetWidth <= 0)) {
                throw createUserError(
                    "InvalidResizeDimensions",
                    "Resize width must be a positive whole number.",
                    "Enter a width between 1 and 16,384 pixels."
                );
            }
            if (hasHeight && (!Number.isFinite(targetHeight) || targetHeight <= 0)) {
                throw createUserError(
                    "InvalidResizeDimensions",
                    "Resize height must be a positive whole number.",
                    "Enter a height between 1 and 16,384 pixels."
                );
            }

            if (targetWidth === null && targetHeight !== null) {
                targetWidth = Math.max(1, Math.round((inspected.width / inspected.height) * targetHeight));
            } else if (targetHeight === null && targetWidth !== null) {
                targetHeight = Math.max(1, Math.round((inspected.height / inspected.width) * targetWidth));
            }

            if (targetWidth > MAX_IMAGE_DIMENSION || targetHeight > MAX_IMAGE_DIMENSION) {
                throw createUserError(
                    "DimensionLimitExceeded",
                    `Resize dimensions exceed the ${MAX_IMAGE_DIMENSION.toLocaleString()} px side limit.`,
                    "Choose smaller target dimensions."
                );
            }

            if (targetWidth * targetHeight > MAX_IMAGE_PIXELS) {
                throw createUserError(
                    "PixelLimitExceeded",
                    "Resize dimensions exceed the 100 megapixel safety limit.",
                    "Choose smaller target dimensions to stay within browser memory limits."
                );
            }

            resize = { width: targetWidth, height: targetHeight };
            resizeChanged = targetWidth !== inspected.width || targetHeight !== inspected.height;
        }
    }

    const stripMetadata = Boolean(opts.stripMetadata);
    const hasTransform = resizeChanged || stripMetadata || quality !== null;

    return {
        quality,
        resize,
        resizeChanged,
        stripMetadata,
        hasTransform
    };
}

async function handleConvert(bytesBuffer, targetFormatId, rawOptions) {
    const targetId = String(targetFormatId || "").toLowerCase();
    const targetSpec = TARGET_FORMAT_MAP[targetId];
    if (!targetSpec) {
        throw createUserError(
            "UnsupportedTarget",
            "The selected target format is not supported.",
            "Choose PNG, JPEG, WebP, BMP, AVIF, GIF, or TIFF."
        );
    }

    const { ImageMagick, MagickImageInfo, MagickFormat, MagickGeometry } = await ensureInitialized();
    const inputBytes = new Uint8Array(bytesBuffer);
    const inspected = inspectBytesPreDecode(inputBytes, MagickImageInfo);
    const normalizedOptions = normalizeConvertOptions(rawOptions, targetId, inspected);

    if (inspected.formatId === targetId && !normalizedOptions.hasTransform) {
        throw createUserError(
            "SameFormatNotAllowed",
            "Source and target formats are the same.",
            "Choose a different target format or enable a resize, quality, or metadata option."
        );
    }

    const startedAt = performance.now();
    let outputBytes;
    let outputWidth = inspected.width;
    let outputHeight = inspected.height;

    try {
        outputBytes = ImageMagick.read(inputBytes, (image) => {
            if (normalizedOptions.resizeChanged && normalizedOptions.resize) {
                const geometry = new MagickGeometry(
                    normalizedOptions.resize.width,
                    normalizedOptions.resize.height
                );
                geometry.ignoreAspectRatio = true;
                image.resize(geometry);
            }

            if (normalizedOptions.stripMetadata) {
                image.strip();
            }

            if (normalizedOptions.quality !== null) {
                image.quality = normalizedOptions.quality;
            }

            outputWidth = Number(image.width) || outputWidth;
            outputHeight = Number(image.height) || outputHeight;

            return image.write(MagickFormat[targetSpec.magickFormat], (data) => {
                // Copy out of WASM linear memory before disposal
                return new Uint8Array(data);
            });
        });
    } catch {
        throw createUserError(
            "ConversionFailed",
            "The image could not be converted.",
            "The file may be damaged or unsupported for this target format. Try another format."
        );
    }

    if (!outputBytes || outputBytes.byteLength === 0) {
        throw createUserError(
            "EmptyOutput",
            "Conversion produced an empty output file.",
            "Try converting to another target format."
        );
    }

    if (outputBytes.byteLength > MAX_OUTPUT_BYTES) {
        throw createUserError(
            "OutputTooLarge",
            `Converted output exceeds the ${MAX_OUTPUT_BYTES / (1024 * 1024)} MB safety limit.`,
            "Try a compressed format like WebP or JPEG, or resize the source image."
        );
    }

    const durationMs = performance.now() - startedAt;

    return {
        bytes: outputBytes.buffer,
        mimeType: targetSpec.mimeType,
        extension: targetSpec.extension,
        durationMs,
        sourceFormatId: inspected.formatId,
        sourceWidth: inspected.width,
        sourceHeight: inspected.height,
        width: outputWidth,
        height: outputHeight,
        appliedOptions: {
            quality: normalizedOptions.quality,
            resized: normalizedOptions.resizeChanged,
            stripMetadata: normalizedOptions.stripMetadata
        }
    };
}

self.addEventListener("message", async (event) => {
    const msg = event.data;
    if (!msg || typeof msg.id !== "number") {
        return;
    }

    try {
        if (msg.type === "warmup") {
            await ensureInitialized();
            self.postMessage({ id: msg.id, ok: true, result: { status: "ready" } });
            return;
        }

        if (msg.type === "inspect") {
            const result = await handleInspect(msg.bytes);
            self.postMessage({ id: msg.id, ok: true, result });
            return;
        }

        if (msg.type === "convert") {
            const result = await handleConvert(msg.bytes, msg.targetFormatId, msg.options);
            self.postMessage(
                { id: msg.id, ok: true, result },
                [result.bytes]
            );
            return;
        }

        self.postMessage({
            id: msg.id,
            ok: false,
            error: createUserError("UnknownCommand", "Unsupported worker operation.", "Reload the page and try again.")
        });
    } catch (err) {
        const normalized = err && err.userMessage
            ? err
            : createUserError("UnexpectedError", "An unexpected local engine error occurred.", "Try again or reload the page.");
        self.postMessage({ id: msg.id, ok: false, error: normalized });
    }
});
