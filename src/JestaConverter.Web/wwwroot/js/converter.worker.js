import {
    initializeImageMagick,
    ImageMagick,
    MagickImageInfo,
    MagickFormat
} from "/js/wasm/magick-wasm.js";

const WASM_URL = "/js/wasm/magick.wasm";

// Guardrails mirroring Phase 5 ConversionWorkflowOptions
const MAX_INPUT_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_OUTPUT_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_IMAGE_DIMENSION = 16384; // 16,384 px max width or height
const MAX_IMAGE_PIXELS = 100_000_000; // 100 MP

const TARGET_FORMAT_MAP = {
    png: { magickFormat: MagickFormat.Png, mimeType: "image/png", extension: ".png" },
    jpeg: { magickFormat: MagickFormat.Jpeg, mimeType: "image/jpeg", extension: ".jpg" },
    webp: { magickFormat: MagickFormat.WebP, mimeType: "image/webp", extension: ".webp" },
    bmp: { magickFormat: MagickFormat.Bmp, mimeType: "image/bmp", extension: ".bmp" }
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

    return null;
}

async function ensureInitialized() {
    if (initPromise) {
        return initPromise;
    }

    self.postMessage({ type: "engine-status", status: "loading" });

    initPromise = (async () => {
        try {
            const response = await fetch(WASM_URL, { credentials: "same-origin" });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const wasmBytes = new Uint8Array(await response.arrayBuffer());
            await initializeImageMagick(wasmBytes);
            self.postMessage({ type: "engine-status", status: "ready" });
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

function inspectBytesPreDecode(bytes) {
    if (!bytes || bytes.byteLength === 0) {
        throw createUserError(
            "EmptyFile",
            "The selected file is empty.",
            "Choose a non-empty PNG, JPEG, WebP, or BMP image up to 50 MB."
        );
    }

    if (bytes.byteLength > MAX_INPUT_BYTES) {
        throw createUserError(
            "InputTooLarge",
            "The selected file exceeds the 50 MB limit.",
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
            "Choose a valid PNG, JPEG, WebP, or BMP file up to 50 MB."
        );
    }

    const formatId = normalizeDetectedFormat(info.format);
    if (!formatId) {
        throw createUserError(
            "UnsupportedFormat",
            "Unsupported image format.",
            "Only PNG, JPEG, WebP, and BMP images are supported."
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
    await ensureInitialized();
    const bytes = new Uint8Array(bytesBuffer);
    return inspectBytesPreDecode(bytes);
}

async function handleConvert(bytesBuffer, targetFormatId) {
    const targetSpec = TARGET_FORMAT_MAP[String(targetFormatId || "").toLowerCase()];
    if (!targetSpec) {
        throw createUserError(
            "UnsupportedTarget",
            "The selected target format is not supported.",
            "Choose PNG, JPEG, WebP, or BMP."
        );
    }

    await ensureInitialized();
    const inputBytes = new Uint8Array(bytesBuffer);
    const inspected = inspectBytesPreDecode(inputBytes);

    if (inspected.formatId === String(targetFormatId).toLowerCase()) {
        throw createUserError(
            "SameFormatNotAllowed",
            "Source and target formats are the same.",
            "Choose a different target format."
        );
    }

    const startedAt = performance.now();
    let outputBytes;

    try {
        outputBytes = ImageMagick.read(inputBytes, (image) => {
            return image.write(targetSpec.magickFormat, (data) => {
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
            "Converted output exceeds the 100 MB safety limit.",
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
        width: inspected.width,
        height: inspected.height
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
            const result = await handleConvert(msg.bytes, msg.targetFormatId);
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
