export const MAX_MEDIA_INPUT_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_MEDIA_OUTPUT_BYTES = 150 * 1024 * 1024; // 150 MB

export const AUDIO_TARGET_FORMATS = {
    mp3: { id: "mp3", displayName: "MP3", extension: ".mp3", mimeType: "audio/mpeg", lossy: true, detail: ".mp3 · Universal lossy" },
    wav: { id: "wav", displayName: "WAV", extension: ".wav", mimeType: "audio/wav", lossy: false, detail: ".wav · Uncompressed PCM" },
    ogg: { id: "ogg", displayName: "OGG", extension: ".ogg", mimeType: "audio/ogg", lossy: true, detail: ".ogg · Vorbis audio" },
    flac: { id: "flac", displayName: "FLAC", extension: ".flac", mimeType: "audio/flac", lossy: false, detail: ".flac · Lossless" },
    m4a: { id: "m4a", displayName: "M4A", extension: ".m4a", mimeType: "audio/mp4", lossy: true, detail: ".m4a · AAC audio" }
};

export const VIDEO_TARGET_FORMATS = {
    mp4: { id: "mp4", displayName: "MP4", extension: ".mp4", mimeType: "video/mp4", detail: ".mp4 · H.264 universal" },
    webm: { id: "webm", displayName: "WebM", extension: ".webm", mimeType: "video/webm", detail: ".webm · VP8 web video" },
    mkv: { id: "mkv", displayName: "MKV", extension: ".mkv", mimeType: "video/x-matroska", detail: ".mkv · Matroska container" },
    mov: { id: "mov", displayName: "MOV", extension: ".mov", mimeType: "video/quicktime", detail: ".mov · QuickTime H.264" },
    gif: { id: "gif", displayName: "GIF", extension: ".gif", mimeType: "image/gif", detail: ".gif · Animated clip" }
};

export const MEDIA_SOURCE_FORMATS = {
    mp3: { id: "mp3", displayName: "MP3", extension: ".mp3", mimeType: "audio/mpeg", kind: "audio" },
    wav: { id: "wav", displayName: "WAV", extension: ".wav", mimeType: "audio/wav", kind: "audio" },
    ogg: { id: "ogg", displayName: "OGG", extension: ".ogg", mimeType: "audio/ogg", kind: "audio" },
    flac: { id: "flac", displayName: "FLAC", extension: ".flac", mimeType: "audio/flac", kind: "audio" },
    m4a: { id: "m4a", displayName: "M4A", extension: ".m4a", mimeType: "audio/mp4", kind: "audio" },
    mp4: { id: "mp4", displayName: "MP4", extension: ".mp4", mimeType: "video/mp4", kind: "video" },
    webm: { id: "webm", displayName: "WebM", extension: ".webm", mimeType: "video/webm", kind: "video" },
    mkv: { id: "mkv", displayName: "MKV", extension: ".mkv", mimeType: "video/x-matroska", kind: "video" },
    mov: { id: "mov", displayName: "MOV", extension: ".mov", mimeType: "video/quicktime", kind: "video" }
};

function createEngineError(code, userMessage, userHint) {
    const err = new Error(userMessage);
    err.code = code;
    err.userMessage = userMessage;
    err.userHint = userHint || null;
    return err;
}

function getFileExtension(fileName) {
    if (!fileName || typeof fileName !== "string") {
        return "";
    }
    const idx = fileName.lastIndexOf(".");
    return idx >= 0 ? fileName.slice(idx).toLowerCase() : "";
}

function readAscii(bytes, start, len) {
    let out = "";
    const end = Math.min(bytes.length, start + len);
    for (let i = start; i < end; i++) {
        out += String.fromCharCode(bytes[i]);
    }
    return out;
}

export function detectMediaFormat(bytes, fileName) {
    if (!bytes || bytes.length < 4) {
        return null;
    }

    const ext = getFileExtension(fileName);

    // WAV: RIFF....WAVE
    if (bytes.length >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WAVE") {
        return MEDIA_SOURCE_FORMATS.wav;
    }

    // FLAC: fLaC
    if (readAscii(bytes, 0, 4) === "fLaC") {
        return MEDIA_SOURCE_FORMATS.flac;
    }

    // OGG: OggS
    if (readAscii(bytes, 0, 4) === "OggS") {
        return MEDIA_SOURCE_FORMATS.ogg;
    }

    // MP3: ID3 tag or MPEG audio frame sync
    if (readAscii(bytes, 0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0x00)) {
        return MEDIA_SOURCE_FORMATS.mp3;
    }

    // ISO BMFF (M4A / MP4 / MOV): ....ftyp
    if (bytes.length >= 12 && readAscii(bytes, 4, 4) === "ftyp") {
        const majorBrand = readAscii(bytes, 8, 4).toLowerCase();
        if (majorBrand === "m4a " || ext === ".m4a") {
            return MEDIA_SOURCE_FORMATS.m4a;
        }
        if (majorBrand === "qt  " || ext === ".mov") {
            return MEDIA_SOURCE_FORMATS.mov;
        }
        return MEDIA_SOURCE_FORMATS.mp4;
    }

    // EBML (WebM / MKV): 1A 45 DF A3
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
        const headerStr = readAscii(bytes, 0, Math.min(bytes.length, 64)).toLowerCase();
        if (headerStr.includes("webm") || ext === ".webm") {
            return MEDIA_SOURCE_FORMATS.webm;
        }
        return MEDIA_SOURCE_FORMATS.mkv;
    }

    // GIF (for re-inspection of GIF output): GIF87a / GIF89a
    if (bytes.length >= 6 && (readAscii(bytes, 0, 6) === "GIF89a" || readAscii(bytes, 0, 6) === "GIF87a")) {
        return { id: "gif", displayName: "GIF", extension: ".gif", mimeType: "image/gif", kind: "image" };
    }

    return null;
}

export function inspectMedia(bytes, fileName) {
    if (!bytes || bytes.byteLength === 0) {
        throw createEngineError("InvalidInput", "The selected media file is empty.", "Choose a non-empty audio or video file.");
    }
    if (bytes.byteLength > MAX_MEDIA_INPUT_BYTES) {
        throw createEngineError(
            "InputTooLarge",
            "File exceeds the 100 MB local browser media limit.",
            "Choose a smaller audio or video file."
        );
    }

    const detected = detectMediaFormat(bytes, fileName);
    if (!detected) {
        throw createEngineError(
            "UnsupportedFormat",
            "Unsupported or unrecognized audio/video file signature.",
            "Choose a valid MP3, WAV, OGG, FLAC, M4A, MP4, WebM, MKV, or MOV file."
        );
    }

    return {
        formatId: detected.id,
        displayName: detected.displayName,
        kind: detected.kind,
        mimeType: detected.mimeType
    };
}

export function buildAudioFfmpegArgs(inputPath, outputPath, targetFormatId, options = {}) {
    const bitrateNum = Number(options && options.bitrateKbps);
    const bitrateKbps = [96, 128, 192, 256, 320].includes(bitrateNum) ? bitrateNum : 192;
    const sampleRateNum = Number(options && options.sampleRate);
    const sampleRate = [44100, 48000].includes(sampleRateNum) ? sampleRateNum : null;

    const args = ["-y", "-i", inputPath, "-vn"];
    if (sampleRate) {
        args.push("-ar", String(sampleRate));
    }

    if (targetFormatId === "mp3") {
        args.push("-c:a", "libmp3lame", "-b:a", `${bitrateKbps}k`);
    } else if (targetFormatId === "wav") {
        args.push("-c:a", "pcm_s16le");
    } else if (targetFormatId === "ogg") {
        const vorbisQualityMap = { 96: "2", 128: "4", 192: "6", 256: "8", 320: "9" };
        args.push("-c:a", "libvorbis", "-q:a", vorbisQualityMap[bitrateKbps] || "6");
    } else if (targetFormatId === "flac") {
        args.push("-c:a", "flac");
    } else if (targetFormatId === "m4a") {
        args.push("-c:a", "aac", "-b:a", `${bitrateKbps}k`, "-movflags", "+faststart");
    } else {
        throw createEngineError("UnsupportedConversion", `Audio target "${targetFormatId}" is not supported.`, null);
    }

    args.push(outputPath);
    return args;
}

export function convertAudioWithCore(core, bytes, fileName, targetFormatId, options = {}, onProgress = null) {
    const target = AUDIO_TARGET_FORMATS[targetFormatId];
    if (!target) {
        throw createEngineError(
            "UnsupportedConversion",
            `Target format "${targetFormatId}" is not supported.`,
            "Choose MP3, WAV, OGG, FLAC, or M4A."
        );
    }

    const inspected = inspectMedia(bytes, fileName);
    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    const runTag = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const inputPath = `in-${runTag}${MEDIA_SOURCE_FORMATS[inspected.formatId].extension}`;
    const outputPath = `out-${runTag}${target.extension}`;

    const logLines = [];
    if (typeof core.setLogger === "function") {
        core.setLogger(({ message }) => {
            if (message) {
                logLines.push(message);
                if (logLines.length > 40) {
                    logLines.shift();
                }
            }
        });
    }
    if (typeof core.setProgress === "function") {
        core.setProgress(({ progress }) => {
            if (typeof onProgress === "function" && Number.isFinite(progress)) {
                onProgress(Math.min(1, Math.max(0, progress)));
            }
        });
    }

    try {
        core.FS.writeFile(inputPath, bytes);
        const args = buildAudioFfmpegArgs(inputPath, outputPath, target.id, options);
        const exitCode = core.exec(...args);
        if (exitCode !== 0) {
            const tail = logLines.slice(-4).join(" ").trim();
            const noAudioStream = /does not contain any stream|Output file does not contain any stream/i.test(tail);
            throw createEngineError(
                "ConversionFailed",
                noAudioStream
                    ? "This file does not contain an audio track to extract."
                    : `FFmpeg failed to encode ${target.displayName} (exit code ${exitCode}).`,
                noAudioStream
                    ? "Choose a video or audio file that has an audio stream."
                    : "The source media may be damaged or use an unsupported codec."
            );
        }

        const outBytes = core.FS.readFile(outputPath);
        if (!outBytes || outBytes.byteLength === 0) {
            throw createEngineError("ConversionFailed", "Audio conversion produced empty output.", null);
        }
        if (outBytes.byteLength > MAX_MEDIA_OUTPUT_BYTES) {
            throw createEngineError(
                "OutputTooLarge",
                "Converted audio exceeded the 150 MB local safety limit.",
                "Try a compressed format like MP3, OGG, or M4A."
            );
        }

        const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;
        return {
            bytes: outBytes,
            sourceFormatId: inspected.formatId,
            sourceKind: inspected.kind,
            targetFormatId: target.id,
            mimeType: target.mimeType,
            durationMs: Math.max(1, Math.round(elapsed))
        };
    } finally {
        try { core.FS.unlink(inputPath); } catch {}
        try { core.FS.unlink(outputPath); } catch {}
        if (typeof core.setProgress === "function") {
            core.setProgress(() => {});
        }
    }
}

export function buildVideoFfmpegArgs(inputPath, outputPath, targetFormatId, options = {}) {
    const crfNum = Number(options && options.crf);
    const crf = [18, 20, 24, 28, 30, 32].includes(crfNum) ? crfNum : 24;
    const maxHeightNum = Number(options && options.maxHeight);
    const maxHeight = [480, 720, 1080].includes(maxHeightNum) ? maxHeightNum : null;
    const muteAudio = Boolean(options && options.muteAudio);

    if (targetFormatId === "gif") {
        const fpsNum = Number(options && options.gifFps);
        const fps = [10, 12, 15, 20, 24].includes(fpsNum) ? fpsNum : 12;
        const widthNum = Number(options && options.gifWidth);
        const width = [320, 360, 480, 640].includes(widthNum) ? widthNum : 480;
        const filter = `fps=${fps},scale='min(${width},iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`;
        return ["-y", "-i", inputPath, "-an", "-vf", filter, outputPath];
    }

    const args = ["-y", "-i", inputPath];
    if (maxHeight) {
        args.push("-vf", `scale=-2:'min(ih,${maxHeight})'`);
    }

    if (targetFormatId === "mp4" || targetFormatId === "mov") {
        args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-pix_fmt", "yuv420p");
        if (muteAudio) {
            args.push("-an");
        } else {
            args.push("-c:a", "aac", "-b:a", "128k");
        }
        args.push("-movflags", "+faststart");
    } else if (targetFormatId === "mkv") {
        args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", String(crf), "-pix_fmt", "yuv420p");
        if (muteAudio) {
            args.push("-an");
        } else {
            args.push("-c:a", "aac", "-b:a", "128k");
        }
    } else if (targetFormatId === "webm") {
        args.push("-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "5", "-crf", String(Math.max(10, crf)), "-b:v", "1M");
        if (muteAudio) {
            args.push("-an");
        } else {
            args.push("-c:a", "libvorbis", "-q:a", "5");
        }
    } else {
        throw createEngineError("UnsupportedConversion", `Video target "${targetFormatId}" is not supported.`, null);
    }

    args.push(outputPath);
    return args;
}

export function convertVideoWithCore(core, bytes, fileName, targetFormatId, options = {}, onProgress = null) {
    const target = VIDEO_TARGET_FORMATS[targetFormatId];
    if (!target) {
        throw createEngineError(
            "UnsupportedConversion",
            `Target format "${targetFormatId}" is not supported.`,
            "Choose MP4, WebM, MKV, MOV, or GIF."
        );
    }

    const inspected = inspectMedia(bytes, fileName);
    if (inspected.kind !== "video") {
        throw createEngineError(
            "UnsupportedFormat",
            "Video conversion requires a video file (MP4, WebM, MKV, or MOV).",
            "Switch to the Audio or Images tab for other file types."
        );
    }

    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    const runTag = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const inputPath = `in-${runTag}${MEDIA_SOURCE_FORMATS[inspected.formatId].extension}`;
    const outputPath = `out-${runTag}${target.extension}`;

    const logLines = [];
    if (typeof core.setLogger === "function") {
        core.setLogger(({ message }) => {
            if (message) {
                logLines.push(message);
                if (logLines.length > 40) {
                    logLines.shift();
                }
            }
        });
    }
    if (typeof core.setProgress === "function") {
        core.setProgress(({ progress }) => {
            if (typeof onProgress === "function" && Number.isFinite(progress)) {
                onProgress(Math.min(1, Math.max(0, progress)));
            }
        });
    }

    try {
        core.FS.writeFile(inputPath, bytes);
        const args = buildVideoFfmpegArgs(inputPath, outputPath, target.id, options);
        const exitCode = core.exec(...args);
        if (exitCode !== 0) {
            throw createEngineError(
                "ConversionFailed",
                `FFmpeg failed to encode ${target.displayName} (exit code ${exitCode}).`,
                "The source video may be damaged or use an unsupported codec."
            );
        }

        const outBytes = core.FS.readFile(outputPath);
        if (!outBytes || outBytes.byteLength === 0) {
            throw createEngineError("ConversionFailed", "Video conversion produced empty output.", null);
        }
        if (outBytes.byteLength > MAX_MEDIA_OUTPUT_BYTES) {
            throw createEngineError(
                "OutputTooLarge",
                "Converted video exceeded the 150 MB local safety limit.",
                "Try a lower resolution or higher compression preset."
            );
        }

        const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;
        return {
            bytes: outBytes,
            sourceFormatId: inspected.formatId,
            sourceKind: inspected.kind,
            targetFormatId: target.id,
            mimeType: target.mimeType,
            durationMs: Math.max(1, Math.round(elapsed))
        };
    } finally {
        try { core.FS.unlink(inputPath); } catch {}
        try { core.FS.unlink(outputPath); } catch {}
        if (typeof core.setProgress === "function") {
            core.setProgress(() => {});
        }
    }
}
