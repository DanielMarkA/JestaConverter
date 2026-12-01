const fs = require("fs");
const path = require("path");

const pkgDir = path.join(__dirname, "..", "node_modules", "@imagemagick", "magick-wasm", "dist");
const outDir = path.join(__dirname, "..", "wwwroot", "js", "wasm");

fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(path.join(pkgDir, "index.js"), path.join(outDir, "magick-wasm.js"));
fs.copyFileSync(path.join(pkgDir, "x86", "magick.wasm"), path.join(outDir, "magick.wasm"));

const fflateSrc = path.join(__dirname, "..", "node_modules", "fflate", "esm", "browser.js");
const vendorDir = path.join(__dirname, "..", "wwwroot", "js", "vendor");
fs.mkdirSync(vendorDir, { recursive: true });
fs.copyFileSync(fflateSrc, path.join(vendorDir, "fflate.mjs"));

console.log(`Synced magick-wasm.js, magick.wasm to ${outDir} and fflate.mjs to ${vendorDir}`);
