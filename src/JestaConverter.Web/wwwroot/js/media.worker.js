import "./wasm-bundles.js";
import { inspectMedia, convertAudioWithCore, convertVideoWithCore, VIDEO_TARGET_FORMATS } from "./media-core.mjs";
import { postResult, postFailure, postInvalidRequest } from "./worker-response.mjs";

/**
 * @typedef {import("./worker-response.mjs").FileRequest} MediaRequest
 * @typedef {ReturnType<typeof inspectMedia> | ReturnType<typeof convertAudioWithCore> |
 *   ReturnType<typeof convertVideoWithCore>} MediaResult
 */

const { loader: FFMPEG_LOADER_URL, binary: FFMPEG_WASM_URL } = globalThis.jestaWasmBundles.ffmpeg;
let corePromise = null;

function ensureFfmpegCore() {
    if (!corePromise) {
        self.postMessage({ type: "engine-status", status: "loading" });
        corePromise = import(FFMPEG_LOADER_URL).then(({ default: createFFmpegCore }) =>
            createFFmpegCore({ locateFile: (path) => path.endsWith(".wasm") ? FFMPEG_WASM_URL : path })
        ).then((core) => {
            self.postMessage({ type: "engine-status", status: "ready" });
            return core;
        }).catch((error) => {
            corePromise = null;
            self.postMessage({ type: "engine-status", status: "error" });
            throw error;
        });
    }
    return corePromise;
}

self.addEventListener("message", async (event) => {
    /** @type {MediaRequest | undefined} */
    const msg = event.data;
    if (!msg?.id) return;

    try {
        const bytes = new Uint8Array(msg.bytes);
        /** @type {MediaResult} */
        let result;
        if (msg.type === "inspect") {
            result = inspectMedia(bytes, msg.fileName);
        } else if (msg.type === "convert") {
            const isVideo = msg.mediaMode ? msg.mediaMode === "video" : Object.hasOwn(VIDEO_TARGET_FORMATS, msg.targetFormatId);
            const convert = isVideo ? convertVideoWithCore : convertAudioWithCore;
            const core = await ensureFfmpegCore();
            result = convert(core, bytes, msg.fileName, msg.targetFormatId, msg.options || {},
                (progress) => self.postMessage({ type: "progress", id: msg.id, progress }));
        } else {
            postInvalidRequest(msg.id, "media");
            return;
        }
        postResult(msg.id, result);
    } catch (error) {
        postFailure(msg.id, error, "The media file could not be processed locally.",
            "Verify the file is a valid audio or video file and try again.");
    }
});
