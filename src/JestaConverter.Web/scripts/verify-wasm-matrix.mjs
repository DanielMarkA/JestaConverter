import fs from "node:fs";

const WIDTH = 32;
const HEIGHT = 24;

/**
 * Load the bundled ESM magick-wasm.js directly from wwwroot.
 * A data URL import is used because package.json sets "type": "commonjs" for sync-wasm.js.
 */
async function loadBundledMagickWasm() {
    const jsUrl = new URL("../wwwroot/js/wasm/magick-wasm.js", import.meta.url);
    const source = fs.readFileSync(jsUrl, "utf8");
    const encoded = Buffer.from(source, "utf8").toString("base64");
    return import(`data:text/javascript;base64,${encoded}`);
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

function formatRow(cols, widths) {
    return cols.map((col, idx) => String(col).padEnd(widths[idx])).join(" | ");
}

async function main() {
    const {
        initializeImageMagick,
        ImageMagick,
        MagickImageInfo,
        MagickFormat,
        MagickColors,
        MagickGeometry
    } = await loadBundledMagickWasm();

    const wasmBytes = fs.readFileSync(new URL("../wwwroot/js/wasm/magick.wasm", import.meta.url));
    await initializeImageMagick(wasmBytes);

    const formats = [
        { id: "png", magickFormat: MagickFormat.Png },
        { id: "jpeg", magickFormat: MagickFormat.Jpeg },
        { id: "webp", magickFormat: MagickFormat.WebP },
        { id: "bmp", magickFormat: MagickFormat.Bmp },
        { id: "avif", magickFormat: MagickFormat.Avif },
        { id: "gif", magickFormat: MagickFormat.Gif },
        { id: "tiff", magickFormat: MagickFormat.Tiff }
    ];

    const sourceBuffers = new Map();
    for (const fmt of formats) {
        const bytes = ImageMagick.read(MagickColors.CornflowerBlue, WIDTH, HEIGHT, (img) =>
            img.write(fmt.magickFormat, (d) => new Uint8Array(d))
        );
        sourceBuffers.set(fmt.id, bytes);
    }

    const results = [];
    let hasFailure = false;

    for (const src of formats) {
        for (const dst of formats) {
            if (src.id === dst.id) {
                continue;
            }

            const pairLabel = `${src.id} -> ${dst.id}`;
            try {
                const srcBytes = sourceBuffers.get(src.id);
                const srcInfo = MagickImageInfo.create(srcBytes);
                const detectedSrc = normalizeDetectedFormat(srcInfo.format);

                if (detectedSrc !== src.id || srcInfo.width !== WIDTH || srcInfo.height !== HEIGHT) {
                    throw new Error(
                        `Source inspection mismatch: format=${srcInfo.format} (${detectedSrc}), dims=${srcInfo.width}x${srcInfo.height}`
                    );
                }

                const outputBytes = ImageMagick.read(srcBytes, (img) =>
                    img.write(dst.magickFormat, (d) => new Uint8Array(d))
                );

                if (!outputBytes || outputBytes.byteLength === 0) {
                    throw new Error("Conversion produced empty output");
                }

                const outInfo = MagickImageInfo.create(outputBytes);
                const detectedOut = normalizeDetectedFormat(outInfo.format);

                if (detectedOut !== dst.id || outInfo.width !== WIDTH || outInfo.height !== HEIGHT) {
                    throw new Error(
                        `Output inspection mismatch: format=${outInfo.format} (${detectedOut}), dims=${outInfo.width}x${outInfo.height}`
                    );
                }

                results.push({
                    check: pairLabel,
                    status: "PASS",
                    source: `${srcInfo.format} ${srcInfo.width}x${srcInfo.height} (${srcBytes.byteLength} B)`,
                    output: `${outInfo.format} ${outInfo.width}x${outInfo.height} (${outputBytes.byteLength} B)`
                });
            } catch (err) {
                hasFailure = true;
                results.push({
                    check: pairLabel,
                    status: "FAIL",
                    source: src.id,
                    output: err instanceof Error ? err.message : String(err)
                });
            }
        }
    }

    // Guardrail check: corrupt / non-image bytes must be rejected by MagickImageInfo.create
    const corruptBytes = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x48, 0x65, 0x6c, 0x6c, 0x6f]);
    let corruptThrew = false;
    let corruptDetail = "";
    try {
        MagickImageInfo.create(corruptBytes);
        corruptDetail = "Expected MagickImageInfo.create to throw, but it succeeded";
    } catch (err) {
        corruptThrew = true;
        corruptDetail = `Threw as expected (${err instanceof Error ? err.message.split("\n")[0] : String(err)})`;
    }

    if (!corruptThrew) {
        hasFailure = true;
    }

    results.push({
        check: "guardrail: corrupt bytes",
        status: corruptThrew ? "PASS" : "FAIL",
        source: `${corruptBytes.byteLength} B non-image`,
        output: corruptDetail
    });

    // Utility check 1: Quality compression (JPEG 95 vs JPEG 20)
    try {
        // Generate a textured PNG so JPEG compression quality produces a clear size delta
        const texturedPng = ImageMagick.read(MagickColors.CornflowerBlue, 128, 128, (img) => {
            img.addNoise(1);
            return img.write(MagickFormat.Png, (d) => new Uint8Array(d));
        });
        const highQ = ImageMagick.read(texturedPng, (img) => {
            img.quality = 95;
            return img.write(MagickFormat.Jpeg, (d) => new Uint8Array(d));
        });
        const lowQ = ImageMagick.read(texturedPng, (img) => {
            img.quality = 20;
            return img.write(MagickFormat.Jpeg, (d) => new Uint8Array(d));
        });
        if (lowQ.byteLength >= highQ.byteLength) {
            throw new Error(`Expected quality 20 (${lowQ.byteLength} B) < quality 95 (${highQ.byteLength} B)`);
        }
        results.push({
            check: "utility: quality (jpeg)",
            status: "PASS",
            source: `128x128 noisy PNG (${texturedPng.byteLength} B)`,
            output: `q95=${highQ.byteLength} B -> q20=${lowQ.byteLength} B`
        });
    } catch (err) {
        hasFailure = true;
        results.push({
            check: "utility: quality (jpeg)",
            status: "FAIL",
            source: "128x128 noisy PNG",
            output: err instanceof Error ? err.message : String(err)
        });
    }

    // Utility check 2: Resize with MagickGeometry
    try {
        const pngSrc = sourceBuffers.get("png");
        const resized = ImageMagick.read(pngSrc, (img) => {
            const geom = new MagickGeometry(16, 10);
            geom.ignoreAspectRatio = true;
            img.resize(geom);
            return img.write(MagickFormat.Png, (d) => new Uint8Array(d));
        });
        const resizedInfo = MagickImageInfo.create(resized);
        if (resizedInfo.width !== 16 || resizedInfo.height !== 10) {
            throw new Error(`Expected 16x10, got ${resizedInfo.width}x${resizedInfo.height}`);
        }
        results.push({
            check: "utility: resize (16x10)",
            status: "PASS",
            source: `PNG ${WIDTH}x${HEIGHT}`,
            output: `PNG ${resizedInfo.width}x${resizedInfo.height} (${resized.byteLength} B)`
        });
    } catch (err) {
        hasFailure = true;
        results.push({
            check: "utility: resize (16x10)",
            status: "FAIL",
            source: `PNG ${WIDTH}x${HEIGHT}`,
            output: err instanceof Error ? err.message : String(err)
        });
    }

    // Utility check 3: Strip metadata (EXIF / comment)
    try {
        const withMeta = ImageMagick.read(sourceBuffers.get("jpeg"), (img) => {
            img.setAttribute("comment", "jestaconverter-metadata-marker");
            return img.write(MagickFormat.Jpeg, (d) => new Uint8Array(d));
        });
        const stripped = ImageMagick.read(withMeta, (img) => {
            img.strip();
            return img.write(MagickFormat.Jpeg, (d) => new Uint8Array(d));
        });
        const strippedComment = ImageMagick.read(stripped, (img) => img.getAttribute("comment"));
        if (strippedComment) {
            throw new Error(`Expected metadata comment to be stripped, found: ${strippedComment}`);
        }
        results.push({
            check: "utility: strip metadata",
            status: "PASS",
            source: `JPEG with comment (${withMeta.byteLength} B)`,
            output: `Stripped JPEG (${stripped.byteLength} B, comment=null)`
        });
    } catch (err) {
        hasFailure = true;
        results.push({
            check: "utility: strip metadata",
            status: "FAIL",
            source: "JPEG with comment",
            output: err instanceof Error ? err.message : String(err)
        });
    }

    // Utility check 4: Browser ZIP archive builder (PKZIP STORE + CRC-32 + deduplication)
    try {
        const zipSrc = fs.readFileSync(new URL("../wwwroot/js/zip-builder.js", import.meta.url), "utf8");
        const zipExports = {};
        const zipFn = new Function("module", "exports", "globalThis", zipSrc);
        const mod = { exports: zipExports };
        zipFn(mod, zipExports, {});
        const zipApi = mod.exports;

        const pngBytes = sourceBuffers.get("png");
        const webpBytes = sourceBuffers.get("webp");
        const zipBytes = zipApi.createZipUint8Array([
            { name: "photo.png", bytes: pngBytes },
            { name: "photo.png", bytes: webpBytes }
        ]);

        // Verify Local File Header (PK\x03\x04) and EOCD (PK\x05\x06) with 2 entries + deduplicated name
        const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
        const localSig = view.getUint32(0, true);
        const eocdOffset = zipBytes.byteLength - 22;
        const eocdSig = view.getUint32(eocdOffset, true);
        const totalEntries = view.getUint16(eocdOffset + 10, true);
        const zipText = Buffer.from(zipBytes).toString("latin1");

        if (localSig !== 0x04034b50 || eocdSig !== 0x06054b50 || totalEntries !== 2) {
            throw new Error(`Invalid ZIP structure: localSig=0x${localSig.toString(16)}, eocdSig=0x${eocdSig.toString(16)}, entries=${totalEntries}`);
        }
        if (!zipText.includes("photo.png") || !zipText.includes("photo (2).png")) {
            throw new Error("Expected deduplicated filenames 'photo.png' and 'photo (2).png' in ZIP headers");
        }
        results.push({
            check: "utility: batch zip builder",
            status: "PASS",
            source: `2 images (${pngBytes.byteLength + webpBytes.byteLength} B)`,
            output: `Valid PKZIP (${zipBytes.byteLength} B, 2 entries, deduplicated)`
        });
    } catch (err) {
        hasFailure = true;
        results.push({
            check: "utility: batch zip builder",
            status: "FAIL",
            source: "2 images",
            output: err instanceof Error ? err.message : String(err)
        });
    }

    const headers = ["Check", "Status", "Input", "Output / Detail"];
    const rows = results.map((r) => [r.check, r.status, r.source, r.output]);
    const widths = headers.map((h, i) =>
        Math.max(h.length, ...rows.map((r) => String(r[i]).length))
    );

    const separator = widths.map((w) => "-".repeat(w)).join("-+-");
    console.log(formatRow(headers, widths));
    console.log(separator);
    for (const row of rows) {
        console.log(formatRow(row, widths));
    }

    const passedCount = results.filter((r) => r.status === "PASS").length;
    const pairCount = formats.length * (formats.length - 1);
    console.log(`\nSummary: ${passedCount}/${results.length} checks passed (${pairCount} cross-format pairs + 1 guardrail + 4 utilities).`);

    process.exit(hasFailure ? 1 : 0);
}

main().catch((err) => {
    console.error("Fatal error during WASM verification:", err);
    process.exit(1);
});
