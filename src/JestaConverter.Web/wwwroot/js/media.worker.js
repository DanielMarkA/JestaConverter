import createFFmpegCore from "./wasm/ffmpeg-core.mjs";
import { inspectMedia, convertAudioWithCore, convertVideoWithCore, VIDEO_TARGET_FORMATS } from "./media-core.mjs";

const FFMPEG_WASM_URL = "/js/wasm/ffmpeg-core.wasm";
let corePromise = null;

function ensureFfmpegCore() {
    if (!corePromise) {
        self.postMessage({ type: "engine-status", status: "loading" });
        corePromise = createFFmpegCore({
            locateFile(path) {
                if (path.endsWith(".wasm")) {
                    return FFMPEG_WASM_URL;
                }
                return path;
            }
        }).then((core) => {
            self.postMessage({ type: "engine-status", status: "ready" });
            return core;
        }).catch((err) => {
            corePromise = null;
            self.postMessage({ type: "engine-status", status: "error" });
            throw err;
        });
    }
    return corePromise;
}

function serializeError(err) {
    if (err && typeof err === "object" && err.code && err.userMessage) {
        return {
            code: err.code,
            userMessage: err.userMessage,
            userHint: err.userHint || null
        };
    }
    return {
        code: "ConversionFailed",
        userMessage: (err && err.message) || "The media file could not be processed locally.",
        userHint: "Verify the file is a valid audio or video file and try again."
    };
}

self.addEventListener("message", async (event) => {
    const msg = event.data;
    if (!msg || !msg.id) {
        return;
    }

    try {
        const bytes = new Uint8Array(msg.bytes);

        if (msg.type === "inspect") {
            // Fast byte-signature inspection without loading the 31 MB FFmpeg WASM binary yet!
            const result = inspectMedia(bytes, msg.fileName);
            self.postMessage({ id: msg.id, ok: true, result });
            return;
        }

        if (msg.type === "convert") {
            const core = await ensureFfmpegCore();
            const isVideoMode = msg.mediaMode === "video" || Boolean(VIDEO_TARGET_FORMATS[msg.targetFormatId]);
            const convertFn = isVideoMode ? convertVideoWithCore : convertAudioWithCore;
            const result = convertFn(
                core,
                bytes,
                msg.fileName,
                msg.targetFormatId,
                msg.options || {},
                (progress) => {
                    self.postMessage({ type: "progress", id: msg.id, progress });
                }
            );
            const outBuffer = result.bytes.buffer.slice(
                result.bytes.byteOffset,
                result.bytes.byteOffset + result.bytes.byteLength
            );
            self.postMessage(
                {
                    id: msg.id,
                    ok: true,
                    result: {
                        bytes: outBuffer,
                        sourceFormatId: result.sourceFormatId,
                        sourceKind: result.sourceKind,
                        targetFormatId: result.targetFormatId,
                        mimeType: result.mimeType,
                        durationMs: result.durationMs
                    }
                },
                [outBuffer]
            );
            return;
        }

        self.postMessage({
            id: msg.id,
            ok: false,
            error: {
                code: "InvalidRequest",
                userMessage: "Unknown media worker command.",
                userHint: null
            }
        });
    } catch (err) {
        self.postMessage({
            id: msg.id,
            ok: false,
            error: serializeError(err)
        });
    }
});
