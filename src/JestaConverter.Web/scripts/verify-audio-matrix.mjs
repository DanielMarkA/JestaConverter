import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// @ffmpeg/core ESM build targets Web Workers and reads self.location.href
if (typeof globalThis.self === "undefined") {
    globalThis.self = { location: { href: import.meta.url } };
}

import createFFmpegCore from "../wwwroot/js/wasm/ffmpeg-core.mjs";
import { inspectMedia, convertAudioWithCore } from "../wwwroot/js/media-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = path.join(__dirname, "..", "wwwroot", "js", "wasm", "ffmpeg-core.wasm");
const wasmBinary = fs.readFileSync(wasmPath);

const core = await createFFmpegCore({ wasmBinary });

function buildSampleWavBytes(durationSec = 0.4, sampleRate = 22050) {
    const numSamples = Math.floor(sampleRate * durationSec);
    const wav = new Uint8Array(44 + numSamples * 2);
    const dv = new DataView(wav.buffer);
    const writeAscii = (offset, str) => {
        for (let i = 0; i < str.length; i++) {
            wav[offset + i] = str.charCodeAt(i);
        }
    };
    writeAscii(0, "RIFF");
    dv.setUint32(4, 36 + numSamples * 2, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    writeAscii(36, "data");
    dv.setUint32(40, numSamples * 2, true);
    for (let i = 0; i < numSamples; i++) {
        dv.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * 440 * i / sampleRate) * 16000), true);
    }
    return wav;
}

const FORMATS = ["mp3", "wav", "ogg", "flac", "m4a"];
const baseWav = buildSampleWavBytes();

// Seed every audio format from the canonical WAV
const seeds = {
    wav: { bytes: baseWav, fileName: "tone.wav" }
};
for (const fmt of FORMATS) {
    if (fmt === "wav") continue;
    const res = convertAudioWithCore(core, baseWav, "tone.wav", fmt, { bitrateKbps: 192 });
    seeds[fmt] = { bytes: res.bytes, fileName: `tone.${fmt}` };
}

let passed = 0;

// 1. Verify full 5 x 4 = 20 cross-format audio matrix
for (const src of FORMATS) {
    const seed = seeds[src];
    const inspectedSrc = inspectMedia(seed.bytes, seed.fileName);
    assert.equal(inspectedSrc.formatId, src, `Expected inspect(${src}) to detect ${src}`);

    for (const dst of FORMATS) {
        if (src === dst) continue;
        const converted = convertAudioWithCore(core, seed.bytes, seed.fileName, dst, { bitrateKbps: 192 });
        assert.equal(converted.sourceFormatId, src);
        assert.equal(converted.targetFormatId, dst);
        assert.ok(converted.bytes.byteLength > 0, `${src} -> ${dst} produced empty output`);

        const reInspected = inspectMedia(converted.bytes, `out.${dst}`);
        assert.equal(reInspected.formatId, dst, `Expected ${src} -> ${dst} output to detect as ${dst}`);
        passed++;
        console.log(`PASS ${src.toUpperCase()} -> ${dst.toUpperCase()} (${converted.bytes.byteLength} B, ${converted.durationMs} ms)`);
    }
}

// 2. Verify bitrate option effect (MP3 128k < MP3 320k)
{
    const longWav = buildSampleWavBytes(1.5, 44100);
    const mp3Low = convertAudioWithCore(core, longWav, "long.wav", "mp3", { bitrateKbps: 128 });
    const mp3High = convertAudioWithCore(core, longWav, "long.wav", "mp3", { bitrateKbps: 320 });
    assert.ok(mp3Low.bytes.byteLength < mp3High.bytes.byteLength, "128k MP3 should be smaller than 320k MP3");
    passed++;
    console.log(`PASS Bitrate control (128k=${mp3Low.bytes.byteLength} B < 320k=${mp3High.bytes.byteLength} B)`);
}

// 3. Verify sample-rate option (48 kHz WAV)
{
    const wav48 = convertAudioWithCore(core, seeds.mp3.bytes, "tone.mp3", "wav", { sampleRate: 48000 });
    const dv = new DataView(wav48.bytes.buffer, wav48.bytes.byteOffset, wav48.bytes.byteLength);
    assert.equal(dv.getUint32(24, true), 48000, "Expected 48000 Hz sample rate in WAV header");
    passed++;
    console.log(`PASS Sample-rate control (48000 Hz WAV verified)`);
}

// 4. Guardrails: corrupt bytes, empty file
{
    assert.throws(() => inspectMedia(new TextEncoder().encode("not audio"), "fake.mp3"), (e) => e.code === "UnsupportedFormat");
    assert.throws(() => inspectMedia(new Uint8Array(0), "empty.mp3"), (e) => e.code === "InvalidInput");
    passed++;
    console.log("PASS Guardrails (corrupt audio bytes, empty file)");
}

console.log(`\nAll ${passed} audio matrix & guardrail checks passed.`);
