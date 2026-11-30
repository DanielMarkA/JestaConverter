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
        MagickColors
    } = await loadBundledMagickWasm();

    const wasmBytes = fs.readFileSync(new URL("../wwwroot/js/wasm/magick.wasm", import.meta.url));
    await initializeImageMagick(wasmBytes);

    const formats = [
        { id: "png", magickFormat: MagickFormat.Png },
        { id: "jpeg", magickFormat: MagickFormat.Jpeg },
        { id: "webp", magickFormat: MagickFormat.WebP },
        { id: "bmp", magickFormat: MagickFormat.Bmp }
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
    console.log(`\nSummary: ${passedCount}/${results.length} checks passed (12 cross-format pairs + 1 guardrail).`);

    process.exit(hasFailure ? 1 : 0);
}

main().catch((err) => {
    console.error("Fatal error during WASM verification:", err);
    process.exit(1);
});
