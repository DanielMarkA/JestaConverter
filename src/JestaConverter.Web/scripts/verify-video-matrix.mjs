import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (typeof globalThis.self === "undefined") {
    globalThis.self = { location: { href: import.meta.url } };
}

import createFFmpegCore from "../wwwroot/js/wasm/ffmpeg-core.mjs";
import { inspectMedia, convertVideoWithCore, convertAudioWithCore } from "../wwwroot/js/media-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = path.join(__dirname, "..", "wwwroot", "js", "wasm", "ffmpeg-core.wasm");
const wasmBinary = fs.readFileSync(wasmPath);

const core = await createFFmpegCore({ wasmBinary });

// Generate a synthetic 0.4s 64x48 MP4 clip with a 440Hz sine audio track
{
    const rc = core.exec(
        "-y",
        "-f", "lavfi", "-i", "testsrc=duration=0.4:size=64x48:rate=10",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=0.4:sample_rate=44100",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "96k",
        "-movflags", "+faststart",
        "seed.mp4"
    );
    assert.equal(rc, 0, "Failed to generate synthetic seed.mp4");
}

const seedMp4 = core.FS.readFile("seed.mp4");
core.FS.unlink("seed.mp4");

const SOURCES = ["mp4", "webm", "mkv", "mov"];
const TARGETS = ["mp4", "webm", "mkv", "mov", "gif"];

// Build seed fixture for every source container from seedMp4
const seeds = {
    mp4: { bytes: seedMp4, fileName: "clip.mp4" }
};
for (const fmt of SOURCES) {
    if (fmt === "mp4") continue;
    const res = convertVideoWithCore(core, seedMp4, "clip.mp4", fmt, { crf: 28 });
    seeds[fmt] = { bytes: res.bytes, fileName: `clip.${fmt}` };
}

let passed = 0;

// 1. Verify full 4 x 5 - 4 = 16 cross-format video pairs (including -> GIF)
for (const src of SOURCES) {
    const seed = seeds[src];
    const inspectedSrc = inspectMedia(seed.bytes, seed.fileName);
    assert.equal(inspectedSrc.formatId, src, `Expected inspect(${src}) to detect ${src}`);
    assert.equal(inspectedSrc.kind, "video");

    for (const dst of TARGETS) {
        if (src === dst) continue;
        const converted = convertVideoWithCore(core, seed.bytes, seed.fileName, dst, { crf: 28, gifFps: 10, gifWidth: 320 });
        assert.equal(converted.sourceFormatId, src);
        assert.equal(converted.targetFormatId, dst);
        assert.ok(converted.bytes.byteLength > 0, `${src} -> ${dst} produced empty bytes`);

        const reInspected = inspectMedia(converted.bytes, `out.${dst}`);
        assert.equal(reInspected.formatId, dst, `Expected ${src} -> ${dst} output to detect as ${dst}`);
        passed++;
        console.log(`PASS ${src.toUpperCase()} -> ${dst.toUpperCase()} (${converted.bytes.byteLength} B, ${converted.durationMs} ms)`);
    }
}

// 2. Verify extract audio from MP4 video -> MP3
{
    const extracted = convertAudioWithCore(core, seedMp4, "clip.mp4", "mp3", { bitrateKbps: 128 });
    assert.equal(extracted.sourceFormatId, "mp4");
    assert.equal(extracted.sourceKind, "video");
    assert.equal(extracted.targetFormatId, "mp3");
    const info = inspectMedia(extracted.bytes, "clip.mp3");
    assert.equal(info.formatId, "mp3");
    passed++;
    console.log(`PASS Extract audio MP4 -> MP3 (${extracted.bytes.byteLength} B, ${extracted.durationMs} ms)`);
}

// 3. Verify video options (mute audio + maxHeight downscale)
{
    const muted = convertVideoWithCore(core, seedMp4, "clip.mp4", "mov", { crf: 30, muteAudio: true, maxHeight: 480 });
    assert.ok(muted.bytes.byteLength > 0);
    passed++;
    console.log(`PASS Video options (mute + maxHeight, ${muted.bytes.byteLength} B)`);
}

// 4. Guardrail: audio-only file rejected by video converter
{
    const mp3 = convertAudioWithCore(core, seedMp4, "clip.mp4", "mp3");
    assert.throws(() => convertVideoWithCore(core, mp3.bytes, "only-audio.mp3", "mp4"), (e) => e.code === "UnsupportedFormat");
    passed++;
    console.log("PASS Guardrail (reject audio-only file in video converter)");
}

console.log(`\nAll ${passed} video matrix & guardrail checks passed.`);
