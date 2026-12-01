(function (root) {
    "use strict";

    var MAX_ZIP_BYTES = 256 * 1024 * 1024;

    function checkBudget(size, maxBytes) {
        if (size > maxBytes) {
            var error = new Error("The ZIP exceeds the browser packaging limit.");
            error.code = "ZipTooLarge";
            throw error;
        }
    }

    var CRC_TABLE = (function () {
        var table = new Uint32Array(256);
        for (var n = 0; n < 256; n++) {
            var c = n;
            for (var k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            table[n] = c >>> 0;
        }
        return table;
    })();

    function crc32(bytes) {
        var crc = 0xffffffff;
        for (var i = 0; i < bytes.length; i++) {
            crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function encodeUtf8(str) {
        if (typeof TextEncoder !== "undefined") {
            return new TextEncoder().encode(str);
        }
        var utf8 = unescape(encodeURIComponent(str));
        var arr = new Uint8Array(utf8.length);
        for (var i = 0; i < utf8.length; i++) {
            arr[i] = utf8.charCodeAt(i);
        }
        return arr;
    }

    function getDosDateTime(date) {
        var d = date instanceof Date ? date : new Date();
        var year = Math.max(1980, d.getFullYear());
        var dosTime = ((d.getHours() & 0x1f) << 11) |
            ((d.getMinutes() & 0x3f) << 5) |
            ((d.getSeconds() >> 1) & 0x1f);
        var dosDate = (((year - 1980) & 0x7f) << 9) |
            (((d.getMonth() + 1) & 0x0f) << 5) |
            (d.getDate() & 0x1f);
        return { dosTime: dosTime, dosDate: dosDate };
    }

    function sanitizeFileName(rawName) {
        var cleaned = String(rawName || "image.bin")
            .replace(/\\/g, "/")
            .split("/")
            .pop() || "image.bin";
        cleaned = cleaned.replace(/[\x00-\x1f<>:"|?*]/g, "_").trim();
        if (!cleaned || cleaned === "." || cleaned === "..") {
            cleaned = "image.bin";
        }
        return cleaned;
    }

    function deduplicateFileName(rawName, usedNames) {
        var safe = sanitizeFileName(rawName);
        var key = safe.toLowerCase();
        if (!usedNames.has(key)) {
            usedNames.add(key);
            return safe;
        }

        var dotIndex = safe.lastIndexOf(".");
        var base = dotIndex > 0 ? safe.slice(0, dotIndex) : safe;
        var ext = dotIndex > 0 ? safe.slice(dotIndex) : "";
        var counter = 2;
        while (true) {
            var candidate = base + " (" + counter + ")" + ext;
            var candidateKey = candidate.toLowerCase();
            if (!usedNames.has(candidateKey)) {
                usedNames.add(candidateKey);
                return candidate;
            }
            counter++;
        }
    }

    function prepareEntries(entries, getSize, maxBytes) {
        if (!Array.isArray(entries) || entries.length === 0 || entries.length > 65535) {
            throw new Error("ZIP archives require between 1 and 65535 entries.");
        }

        var usedNames = new Set();
        var totalSize = 22;
        return entries.map(function (entry) {
            var nameBytes = encodeUtf8(deduplicateFileName(entry.name, usedNames));
            var size = getSize(entry);
            if (nameBytes.length > 65535) {
                throw new Error("A ZIP filename is too long.");
            }
            totalSize += 76 + 2 * nameBytes.length + size;
            checkBudget(totalSize, maxBytes);
            return { nameBytes: nameBytes, entry: entry, size: size };
        });
    }

    function createZipUint8Array(entries, maxBytes = MAX_ZIP_BYTES) {
        var prepared = prepareEntries(entries, function (entry) {
            return entry.bytes.byteLength;
        }, Math.min(maxBytes, MAX_ZIP_BYTES));
        var writer = createZipWriter(prepared);
        for (var item of prepared) {
            var bytes = item.entry.bytes;
            writer.write(item, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
        }
        return writer.finish();
    }

    function createZipWriter(prepared) {
        var now = getDosDateTime(new Date());
        var localTotalSize = 0;
        var centralTotalSize = 0;
        for (var item of prepared) {
            localTotalSize += 30 + item.nameBytes.length + item.size;
            centralTotalSize += 46 + item.nameBytes.length;
        }

        var totalSize = localTotalSize + centralTotalSize + 22;
        var output = new Uint8Array(totalSize);
        var view = new DataView(output.buffer);
        var cursor = 0;

        // Local file headers + file payloads (STORE method 0)
        function write(item, data) {
            if (data.byteLength !== item.size) {
                throw new Error("ZIP entry size changed while reading its bytes.");
            }
            item.offset = cursor;
            item.crc = crc32(data);
            view.setUint32(cursor, 0x04034b50, true); // Local file header signature
            view.setUint16(cursor + 4, 20, true); // Version needed to extract (2.0)
            view.setUint16(cursor + 6, 0x0800, true); // General purpose bit flag (UTF-8)
            view.setUint16(cursor + 8, 0, true); // Compression method: 0 (STORE)
            view.setUint16(cursor + 10, now.dosTime, true);
            view.setUint16(cursor + 12, now.dosDate, true);
            view.setUint32(cursor + 14, item.crc, true);
            view.setUint32(cursor + 18, item.size, true); // Compressed size
            view.setUint32(cursor + 22, item.size, true); // Uncompressed size
            view.setUint16(cursor + 26, item.nameBytes.length, true);
            view.setUint16(cursor + 28, 0, true); // Extra field length
            cursor += 30;

            output.set(item.nameBytes, cursor);
            cursor += item.nameBytes.length;

            output.set(data, cursor);
            cursor += item.size;
        }

        function finish() {
            var centralStart = cursor;

            // Central directory headers
            for (var cItem of prepared) {
                view.setUint32(cursor, 0x02014b50, true); // Central directory signature
                view.setUint16(cursor + 4, 20, true); // Version made by
                view.setUint16(cursor + 6, 20, true); // Version needed to extract
                view.setUint16(cursor + 8, 0x0800, true); // UTF-8 flag
                view.setUint16(cursor + 10, 0, true); // Method: STORE
                view.setUint16(cursor + 12, now.dosTime, true);
                view.setUint16(cursor + 14, now.dosDate, true);
                view.setUint32(cursor + 16, cItem.crc, true);
                view.setUint32(cursor + 20, cItem.size, true);
                view.setUint32(cursor + 24, cItem.size, true);
                view.setUint16(cursor + 28, cItem.nameBytes.length, true);
                view.setUint16(cursor + 30, 0, true); // Extra length
                view.setUint16(cursor + 32, 0, true); // Comment length
                view.setUint16(cursor + 34, 0, true); // Disk number start
                view.setUint16(cursor + 36, 0, true); // Internal file attributes
                view.setUint32(cursor + 38, 0, true); // External file attributes
                view.setUint32(cursor + 42, cItem.offset, true); // Relative offset of local header
                cursor += 46;

                output.set(cItem.nameBytes, cursor);
                cursor += cItem.nameBytes.length;
            }

            // End of central directory record (EOCD)
            view.setUint32(cursor, 0x06054b50, true);
            view.setUint16(cursor + 4, 0, true); // Disk number
            view.setUint16(cursor + 6, 0, true); // Start disk
            view.setUint16(cursor + 8, prepared.length, true); // Entries on disk
            view.setUint16(cursor + 10, prepared.length, true); // Total entries
            view.setUint32(cursor + 12, centralTotalSize, true); // Size of central directory
            view.setUint32(cursor + 16, centralStart, true); // Offset of central directory
            view.setUint16(cursor + 20, 0, true); // Comment length

            return output;
        }

        return { write: write, finish: finish };
    }

    function readBlobToUint8Array(blob) {
        if (typeof blob.arrayBuffer === "function") {
            return blob.arrayBuffer().then(function (buf) {
                return new Uint8Array(buf);
            });
        }
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () {
                resolve(new Uint8Array(reader.result));
            };
            reader.onerror = function () {
                reject(new Error("Could not read blob bytes for ZIP archive."));
            };
            reader.readAsArrayBuffer(blob);
        });
    }

    async function createZipBlob(entries, maxBytes = MAX_ZIP_BYTES, signal) {
        signal?.throwIfAborted();
        var prepared = prepareEntries(entries, function (entry) {
            if (entry.bytes instanceof Uint8Array) {
                return entry.bytes.byteLength;
            }
            if (entry.blob instanceof Blob) {
                return entry.blob.size;
            }
            throw new Error("ZIP entry must include bytes or a Blob.");
        }, Math.min(maxBytes, MAX_ZIP_BYTES));

        var writer = createZipWriter(prepared);
        for (var item of prepared) {
            var entry = item.entry;
            var bytes = entry.bytes instanceof Uint8Array ? entry.bytes : await readBlobToUint8Array(entry.blob);
            signal?.throwIfAborted();
            writer.write(item, bytes);
        }
        return new Blob([writer.finish()], { type: "application/zip" });
    }

    async function packageOutputs(entries, maxBytes, signal) {
        try {
            return { blob: await createZipBlob(entries, maxBytes, signal), notice: null };
        } catch (error) {
            if (signal?.aborted) throw error;
            var reason = error && error.code === "ZipTooLarge"
                ? "The outputs are too large to package as a ZIP."
                : "The ZIP could not be created.";
            return { blob: null, notice: reason + " Download files individually from the queue." };
        }
    }

    var api = {
        createZipUint8Array: createZipUint8Array,
        createZipBlob: createZipBlob,
        packageOutputs: packageOutputs,
        crc32: crc32,
        deduplicateFileName: deduplicateFileName
    };

    root.JestaZipBuilder = api;
    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
})(typeof globalThis !== "undefined" ? globalThis : window);
