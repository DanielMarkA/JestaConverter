import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import "../wwwroot/js/wasm-bundles.js";

const run = promisify(execFile);
const webRoot = fileURLToPath(new URL("../wwwroot/", import.meta.url));
const outputDir = path.join(webRoot, "third-party");
const archiveName = "ffmpeg-core-0.12.10-source.tar";
const { loader, binary } = globalThis.jestaWasmBundles.ffmpeg;

// Sources from the v12.15 release recipe (Dockerfile and Makefile). Pin the
// library revisions here so the prepared download cannot drift with a branch.
const sources = [
    ["ffmpeg-wasm", "ffmpegwasm/ffmpeg.wasm", "71aa99d37c02a7b4c435275ca9ef50e612f6efa1"],
    ["ffmpeg", "FFmpeg/FFmpeg", "4729204c17f756e186d622060088371d10b34f7e"],
    ["x264", "ffmpegwasm/x264", "33cac6b77d5b9259c552156013a817ab23119612"],
    ["x265", "ffmpegwasm/x265", "2bb5520e9596f361bf0ed81b3b8da0d7fd999069"],
    ["libvpx", "ffmpegwasm/libvpx", "10b9492dcf05b652e2e4b370e205bd605d421972"],
    ["lame", "ffmpegwasm/lame", "2badea1974ae36cb8312afe99cff1e6b3b5decee"],
    ["ogg", "ffmpegwasm/Ogg", "bada45718453ac27b56773ae663f7e65112f6a6e"],
    ["theora", "ffmpegwasm/theora", "7ffd8b2ecfc2d93ae5e16028e7528e609266bfbf"],
    ["opus", "ffmpegwasm/opus", "e85ed7726db5d677c9c0677298ea0cb9c65bdd23"],
    ["vorbis", "ffmpegwasm/vorbis", "7798164043197d7e33f02de4353ce2aa5b248225"],
    ["zlib", "ffmpegwasm/zlib", "cacf7f1d4e3d44d871b605da3b647f07d718623f"],
    ["libwebp", "ffmpegwasm/libwebp", "ca332209cb5567c9b249c86788cb2dbf8847e760"],
    ["freetype2", "ffmpegwasm/freetype2", "6a2b3e4007e794bfc6c91030d0ed987f925164a8"],
    ["fribidi", "fribidi/fribidi", "f9e8e71a6fbf4a4619481284c9f484d10e559995"],
    ["harfbuzz", "harfbuzz/harfbuzz", "4a1d891c6317d2c83e5f3c2607ec5f5ccedffcde"],
    ["libass", "libass/libass", "d149636f502f5774ae1a8fb4c554b122674393b2"],
    ["zimg", "sekrit-twc/zimg", "e5b0de6bebbcbc66732ed5afaafef6b2c7dfef87"],
    ["googletest", "google/googletest", "703bd9caab50b139428cea1aaff9974ebee5742e"],
    ["emscripten", "emscripten-core/emscripten", "5c27e79dd0a9c4e27ef2326841698cdd4f6b5784"],
    ["sdl2", "libsdl-org/SDL", "55b03c7493a7abed33cf803d1380a40fa8af903f"],
];

const distributedFiles = [
    [loader, "67a48f11645f85439f3fde4f2119042c16b374b910206b7a7a24f342e28dcae3"],
    [binary, "9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7"],
];

for (const [url, expectedHash] of distributedFiles) {
    const contents = await readFile(path.join(webRoot, url.slice(1)));
    const hash = createHash("sha256").update(contents).digest("hex");
    if (hash !== expectedHash) {
        throw new Error(`FFmpeg bundle changed: ${url}. Review the matching upstream source before publishing.`);
    }
}

async function download(url, destination) {
    await run("curl", ["--fail", "--silent", "--show-error", "--location", "--retry", "2",
        "--connect-timeout", "15", "--max-time", "120", "--output", destination, url]);
}

const buildDir = fileURLToPath(new URL("../obj/", import.meta.url));
await mkdir(buildDir, { recursive: true });
const staging = await mkdtemp(path.join(buildDir, "ffmpeg-source-"));
try {
    const content = path.join(staging, "ffmpeg-core-0.12.10-source");
    await mkdir(content);
    const downloads = sources.map(([name, repo, revision]) =>
        download(`https://codeload.github.com/${repo}/tar.gz/${revision}`, path.join(content, `${name}.tar.gz`)));
    downloads.push(
        download(`https://raw.githubusercontent.com/${sources[1][1]}/${sources[1][2]}/COPYING.GPLv2`,
            path.join(content, "COPYING.GPLv2")),
        download(`https://raw.githubusercontent.com/${sources[0][1]}/${sources[0][2]}/LICENSE`,
            path.join(content, "LICENSE.ffmpeg-wasm.txt")),
    );
    const results = await Promise.allSettled(downloads);
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;

    await writeFile(path.join(content, "README.txt"), `@ffmpeg/core 0.12.10, single-threaded ESM build
Upstream release: https://github.com/ffmpegwasm/ffmpeg.wasm/releases/tag/v12.15
License: GPL-2.0-or-later (see COPYING.GPLv2). FFmpeg is copyright the
FFmpeg developers. Component copyright and license notices are in the
individual source archives.

The site serves the npm release loader (renamed from .js to .mjs) and WASM
without changing their contents. The upstream build recipe and wrapper
sources are in ffmpeg-wasm.tar.gz; extract it and see Dockerfile, Makefile,
build/, src/fftools/, and src/bind/. The single-threaded production target
is "make prd" (Docker Buildx; Emscripten 3.1.40). The Dockerfile names the
library refs; their source snapshots are listed below. The zimg archive's
test submodule is supplied separately as googletest.tar.gz.

The binary checksums identify the published npm artifacts; they are not a
claim of a bit-for-bit rebuild. Some upstream build inputs were branch refs
rather than commits; the source snapshots resolve those refs to fixed commits.

Distributed file SHA-256:
${distributedFiles.map(([url, hash]) => `${hash}  ${path.basename(url)}`).join("\n")}

Source snapshots (archive / repository / commit):
${sources.map(([name, repo, revision]) => `${name}.tar.gz  https://github.com/${repo}  ${revision}`).join("\n")}
`);

    const archive = path.join(staging, archiveName);
    await run("tar", ["-cf", archive, "-C", staging, path.basename(content)]);
    await mkdir(outputDir, { recursive: true });
    await rename(archive, path.join(outputDir, archiveName));
    console.log(`Packaged ${path.relative(process.cwd(), path.join(outputDir, archiveName))}`);
} finally {
    await rm(staging, { recursive: true, force: true });
}
