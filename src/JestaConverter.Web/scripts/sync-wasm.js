const fs = require("fs");
const path = require("path");

const pkgDir = path.join(__dirname, "..", "node_modules", "@imagemagick", "magick-wasm", "dist");
const ffmpegDir = path.join(__dirname, "..", "node_modules", "@ffmpeg", "core", "dist", "esm");
const outDir = path.join(__dirname, "..", "wwwroot", "js", "wasm");

fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(path.join(pkgDir, "index.js"), path.join(outDir, "magick-wasm.js"));
fs.copyFileSync(path.join(pkgDir, "x86", "magick.wasm"), path.join(outDir, "magick.wasm"));
fs.copyFileSync(path.join(ffmpegDir, "ffmpeg-core.js"), path.join(outDir, "ffmpeg-core.mjs"));
fs.copyFileSync(path.join(ffmpegDir, "ffmpeg-core.wasm"), path.join(outDir, "ffmpeg-core.wasm"));

const fflateSrc = path.join(__dirname, "..", "node_modules", "fflate", "esm", "browser.js");
const pdfLibSrc = path.join(__dirname, "..", "node_modules", "pdf-lib", "dist", "pdf-lib.esm.min.js");
const pdfJsSrc = path.join(__dirname, "..", "node_modules", "pdfjs-dist", "build", "pdf.min.mjs");
const pdfJsWorkerSrc = path.join(__dirname, "..", "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
const vendorDir = path.join(__dirname, "..", "wwwroot", "js", "vendor");
fs.mkdirSync(vendorDir, { recursive: true });
fs.copyFileSync(fflateSrc, path.join(vendorDir, "fflate.mjs"));
fs.copyFileSync(pdfLibSrc, path.join(vendorDir, "pdf-lib.mjs"));
fs.copyFileSync(pdfJsSrc, path.join(vendorDir, "pdf.min.mjs"));
fs.copyFileSync(pdfJsWorkerSrc, path.join(vendorDir, "pdf.worker.min.mjs"));

console.log(`Synced magick-wasm to ${outDir} and fflate/pdf-lib/pdfjs-dist to ${vendorDir}`);
