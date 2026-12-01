import { unzipSync, zipSync, strFromU8, strToU8 } from "./vendor/fflate.mjs";

import "./browser-contracts.js";

const { limits } = globalThis.jestaBrowserContracts;
export const MAX_INPUT_BYTES = limits.maxFileSizeBytes;
export const MAX_OUTPUT_BYTES = limits.maxOutputBytes;
export const MAX_XLSX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
export const MAX_ROWS = 100_000;
export const MAX_CELLS = 2_000_000;
const PREVIEW_MAX_ROWS = 20;
const PREVIEW_MAX_COLS = 16;

export const SPREADSHEET_FORMATS = {
    xlsx: {
        id: "xlsx",
        displayName: "XLSX",
        extension: ".xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    },
    csv: {
        id: "csv",
        displayName: "CSV",
        extension: ".csv",
        mimeType: "text/csv;charset=utf-8"
    },
    tsv: {
        id: "tsv",
        displayName: "TSV",
        extension: ".tsv",
        mimeType: "text/tab-separated-values;charset=utf-8"
    },
    json: {
        id: "json",
        displayName: "JSON",
        extension: ".json",
        mimeType: "application/json;charset=utf-8"
    }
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

function hasZipSignature(bytes) {
    return bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
        (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08);
}

function looksLikeBinary(bytes) {
    const sampleLen = Math.min(bytes.length, 8192);
    for (let i = 0; i < sampleLen; i++) {
        if (bytes[i] === 0x00) {
            return true;
        }
    }
    return false;
}

function decodeUtf8Text(bytes) {
    if (looksLikeBinary(bytes)) {
        throw createEngineError(
            "UnsupportedFormat",
            "This file appears to be binary rather than a text spreadsheet.",
            "Choose a valid XLSX, CSV, TSV, or JSON file."
        );
    }

    let text;
    try {
        const decoder = new TextDecoder("utf-8", { fatal: true });
        text = decoder.decode(bytes);
    } catch {
        throw createEngineError(
            "InvalidInput",
            "This file is not valid UTF-8 text.",
            "Re-save the file as UTF-8 CSV, TSV, or JSON, or upload an XLSX workbook."
        );
    }

    if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
    }
    return text;
}

function escapeXml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function unescapeXml(value) {
    if (!value || value.indexOf("&") < 0) {
        return value || "";
    }
    return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (match, entity) => {
        if (entity === "amp") return "&";
        if (entity === "lt") return "<";
        if (entity === "gt") return ">";
        if (entity === "quot") return "\"";
        if (entity === "apos") return "'";
        if (entity.startsWith("#x")) {
            const code = parseInt(entity.slice(2), 16);
            return Number.isFinite(code) ? String.fromCodePoint(code) : match;
        }
        if (entity.startsWith("#")) {
            const code = parseInt(entity.slice(1), 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : match;
        }
        return match;
    });
}

function parseXmlAttributes(attrText) {
    const attrs = {};
    if (!attrText) {
        return attrs;
    }
    const regex = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
    let m;
    while ((m = regex.exec(attrText)) !== null) {
        attrs[m[1]] = unescapeXml(m[2]);
    }
    return attrs;
}

function columnLettersToIndex(letters) {
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
        idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
}

function indexToColumnLetters(index) {
    let n = index + 1;
    let letters = "";
    while (n > 0) {
        const rem = (n - 1) % 26;
        letters = String.fromCharCode(65 + rem) + letters;
        n = Math.floor((n - 1) / 26);
    }
    return letters;
}

function sanitizeSheetName(name) {
    const cleaned = String(name || "")
        .replace(/[\\/?*[\]:]/g, " ")
        .trim()
        .slice(0, 31)
        .trim();
    return cleaned || "Sheet1";
}

function parseSharedStrings(xml) {
    const strings = [];
    if (!xml) {
        return strings;
    }
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let siMatch;
    while ((siMatch = siRegex.exec(xml)) !== null) {
        const inner = siMatch[1];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch;
        let combined = "";
        while ((tMatch = tRegex.exec(inner)) !== null) {
            combined += unescapeXml(tMatch[1]);
        }
        strings.push(combined);
    }
    return strings;
}

function parseWorksheetXml(xml, sharedStrings) {
    const rows = [];
    let totalCells = 0;
    let maxColCount = 0;

    const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
    let rowMatch;
    let implicitRowIdx = 0;

    while ((rowMatch = rowRegex.exec(xml)) !== null) {
        const rowAttrs = parseXmlAttributes(rowMatch[1]);
        const rowNumber = rowAttrs.r ? parseInt(rowAttrs.r, 10) - 1 : implicitRowIdx;
        implicitRowIdx = rowNumber + 1;

        if (rows.length >= MAX_ROWS || rowNumber >= MAX_ROWS) {
            throw createEngineError(
                "InputTooLarge",
                `Spreadsheet exceeds the maximum of ${MAX_ROWS.toLocaleString()} rows.`,
                "Split the workbook into smaller sheets before converting."
            );
        }

        const rowBody = rowMatch[2];
        const rowValues = [];
        const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
        let cellMatch;
        let implicitColIdx = 0;

        while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
            const cellAttrs = parseXmlAttributes(cellMatch[1]);
            const cellBody = cellMatch[2] || "";
            let colIdx = implicitColIdx;

            if (cellAttrs.r) {
                const refMatch = /^([A-Z]+)[0-9]+$/i.exec(cellAttrs.r);
                if (refMatch) {
                    colIdx = columnLettersToIndex(refMatch[1].toUpperCase());
                }
            }
            implicitColIdx = colIdx + 1;

            const cellType = cellAttrs.t || "";
            let value = "";

            if (cellType === "inlineStr") {
                const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
                let tMatch;
                while ((tMatch = tRegex.exec(cellBody)) !== null) {
                    value += unescapeXml(tMatch[1]);
                }
            } else {
                const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cellBody);
                const rawVal = vMatch ? unescapeXml(vMatch[1]) : "";
                if (cellType === "s") {
                    const strIdx = parseInt(rawVal, 10);
                    value = Number.isFinite(strIdx) && strIdx >= 0 && strIdx < sharedStrings.length
                        ? sharedStrings[strIdx]
                        : "";
                } else if (cellType === "b") {
                    value = rawVal === "1" || rawVal.toLowerCase() === "true";
                } else if (cellType === "str" || cellType === "e") {
                    value = rawVal;
                } else if (rawVal !== "") {
                    const num = Number(rawVal);
                    value = Number.isFinite(num) ? num : rawVal;
                } else {
                    value = "";
                }
            }

            while (rowValues.length < colIdx) {
                rowValues.push("");
            }
            rowValues[colIdx] = value;

            totalCells++;
            if (totalCells > MAX_CELLS) {
                throw createEngineError(
                    "InputTooLarge",
                    `Spreadsheet exceeds the maximum of ${MAX_CELLS.toLocaleString()} cells.`,
                    "Trim unused columns or split the sheet before converting."
                );
            }
        }

        if (rowValues.length > maxColCount) {
            maxColCount = rowValues.length;
        }

        // Preserve sparse blank rows only up to current row index if compact
        while (rows.length < rowNumber) {
            rows.push([]);
        }
        rows.push(rowValues);
    }

    // Normalize row lengths to maxColCount
    for (let i = 0; i < rows.length; i++) {
        while (rows[i].length < maxColCount) {
            rows[i].push("");
        }
    }

    return { rows, columnCount: maxColCount };
}

function normalizeZipPath(target) {
    let cleaned = String(target || "").replace(/\\/g, "/");
    if (cleaned.startsWith("/")) {
        cleaned = cleaned.slice(1);
    } else if (!cleaned.startsWith("xl/")) {
        cleaned = "xl/" + cleaned;
    }
    return cleaned;
}

function parseXlsx(bytes, requestedSheetName) {
    let files;
    let uncompressedTotal = 0;

    try {
        files = unzipSync(bytes, {
            filter(file) {
                uncompressedTotal += file.originalSize || 0;
                if (uncompressedTotal > MAX_XLSX_UNCOMPRESSED_BYTES) {
                    throw createEngineError(
                        "InputTooLarge",
                        "This XLSX archive expands beyond the 100 MB safety limit.",
                        "Try a smaller workbook."
                    );
                }
                return true;
            }
        });
    } catch (err) {
        if (err && err.code) {
            throw err;
        }
        throw createEngineError(
            "InvalidInput",
            "Could not read this XLSX workbook.",
            "The file may be corrupted or password-protected."
        );
    }

    const keys = Object.keys(files);
    const findEntry = (path) => {
        const lower = path.toLowerCase();
        for (let i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === lower) {
                return files[keys[i]];
            }
        }
        return null;
    };

    const workbookEntry = findEntry("xl/workbook.xml");
    if (!workbookEntry) {
        throw createEngineError(
            "UnsupportedFormat",
            "This ZIP file is not a valid Excel (.xlsx) workbook.",
            "Choose a standard .xlsx spreadsheet file."
        );
    }

    const workbookXml = strFromU8(workbookEntry);
    const relsEntry = findEntry("xl/_rels/workbook.xml.rels");
    const relsXml = relsEntry ? strFromU8(relsEntry) : "";

    const relMap = {};
    const relRegex = /<Relationship\b([^>]*?)\/?>/g;
    let relMatch;
    while ((relMatch = relRegex.exec(relsXml)) !== null) {
        const attrs = parseXmlAttributes(relMatch[1]);
        if (attrs.Id && attrs.Target) {
            relMap[attrs.Id] = normalizeZipPath(attrs.Target);
        }
    }

    const sheets = [];
    const sheetRegex = /<sheet\b([^>]*?)\/?>/g;
    let sheetMatch;
    while ((sheetMatch = sheetRegex.exec(workbookXml)) !== null) {
        const attrs = parseXmlAttributes(sheetMatch[1]);
        const rId = attrs["r:id"] || attrs.id;
        const targetPath = (rId && relMap[rId]) || `xl/worksheets/sheet${sheets.length + 1}.xml`;
        sheets.push({
            name: attrs.name || `Sheet${sheets.length + 1}`,
            path: targetPath
        });
    }

    if (sheets.length === 0) {
        throw createEngineError(
            "InvalidInput",
            "This XLSX workbook contains no worksheets.",
            "Add at least one worksheet and try again."
        );
    }

    let selectedSheet = sheets[0];
    if (requestedSheetName) {
        const match = sheets.find((s) => s.name === requestedSheetName);
        if (match) {
            selectedSheet = match;
        }
    }

    const sheetEntry = findEntry(selectedSheet.path);
    if (!sheetEntry) {
        throw createEngineError(
            "InvalidInput",
            `Worksheet "${selectedSheet.name}" could not be found in this workbook.`,
            "Re-save the file in Excel or LibreOffice and try again."
        );
    }

    const sharedStringsEntry = findEntry("xl/sharedStrings.xml");
    const sharedStrings = sharedStringsEntry ? parseSharedStrings(strFromU8(sharedStringsEntry)) : [];

    const parsed = parseWorksheetXml(strFromU8(sheetEntry), sharedStrings);
    return {
        formatId: "xlsx",
        rows: parsed.rows,
        columnCount: parsed.columnCount,
        sheets: sheets.map((s) => s.name),
        activeSheet: selectedSheet.name
    };
}

function parseDelimitedText(text, delimiter) {
    const rows = [];
    let currentRow = [];
    let currentField = "";
    let inQuotes = false;
    let totalCells = 0;
    let maxColCount = 0;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        if (inQuotes) {
            if (ch === "\"") {
                if (i + 1 < text.length && text[i + 1] === "\"") {
                    currentField += "\"";
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                currentField += ch;
            }
            continue;
        }

        if (ch === "\"" && currentField.length === 0) {
            inQuotes = true;
        } else if (ch === delimiter) {
            currentRow.push(currentField);
            currentField = "";
            totalCells++;
            if (totalCells > MAX_CELLS) {
                throw createEngineError(
                    "InputTooLarge",
                    `File exceeds the maximum of ${MAX_CELLS.toLocaleString()} cells.`,
                    "Split the file into smaller parts before converting."
                );
            }
        } else if (ch === "\r" || ch === "\n") {
            if (ch === "\r" && i + 1 < text.length && text[i + 1] === "\n") {
                i++;
            }
            currentRow.push(currentField);
            currentField = "";
            totalCells++;
            if (currentRow.length > maxColCount) {
                maxColCount = currentRow.length;
            }
            rows.push(currentRow);
            currentRow = [];

            if (rows.length > MAX_ROWS) {
                throw createEngineError(
                    "InputTooLarge",
                    `File exceeds the maximum of ${MAX_ROWS.toLocaleString()} rows.`,
                    "Split the file into smaller parts before converting."
                );
            }
        } else {
            currentField += ch;
        }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField);
        if (currentRow.length > maxColCount) {
            maxColCount = currentRow.length;
        }
        rows.push(currentRow);
    }

    // Remove trailing completely empty line if the file ended with a newline
    if (rows.length > 1) {
        const last = rows[rows.length - 1];
        if (last.length === 1 && last[0] === "") {
            rows.pop();
        }
    }

    for (let r = 0; r < rows.length; r++) {
        while (rows[r].length < maxColCount) {
            rows[r].push("");
        }
    }

    return { rows, columnCount: maxColCount };
}

function normalizeJsonCellValue(val) {
    if (val === null || val === undefined) {
        return "";
    }
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
        return val;
    }
    return JSON.stringify(val);
}

function parseJsonSpreadsheet(text, includeHeaders = true) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw createEngineError(
            "InvalidInput",
            "This file is not valid JSON.",
            "Fix any syntax errors and try again."
        );
    }

    // Support top-level array, or object with a single array property (e.g. { "rows": [...] })
    let data = parsed;
    if (!Array.isArray(data) && data && typeof data === "object") {
        const arrayKeys = Object.keys(data).filter((k) => Array.isArray(data[k]));
        if (arrayKeys.length === 1) {
            data = data[arrayKeys[0]];
        } else {
            data = [data];
        }
    }

    if (!Array.isArray(data)) {
        throw createEngineError(
            "InvalidInput",
            "JSON must be an array of objects, a 2D array of rows, or an object.",
            "Wrap tabular records in a JSON array like [{\"name\": \"Ada\", \"score\": 99}]."
        );
    }

    if (data.length === 0) {
        return { rows: [], columnCount: 0, isObjectArray: false };
    }

    if (data.length > MAX_ROWS) {
        throw createEngineError(
            "InputTooLarge",
            `JSON array exceeds the maximum of ${MAX_ROWS.toLocaleString()} rows.`,
            "Split the dataset before converting."
        );
    }

    const firstItem = data[0];
    if (Array.isArray(firstItem)) {
        const rows = [];
        let maxColCount = 0;
        let totalCells = 0;
        for (let i = 0; i < data.length; i++) {
            const item = Array.isArray(data[i]) ? data[i] : [data[i]];
            const row = item.map(normalizeJsonCellValue);
            totalCells += row.length;
            if (totalCells > MAX_CELLS) {
                throw createEngineError(
                    "InputTooLarge",
                    `JSON data exceeds the maximum of ${MAX_CELLS.toLocaleString()} cells.`,
                    "Reduce the dataset size before converting."
                );
            }
            if (row.length > maxColCount) {
                maxColCount = row.length;
            }
            rows.push(row);
        }
        for (let r = 0; r < rows.length; r++) {
            while (rows[r].length < maxColCount) {
                rows[r].push("");
            }
        }
        return { rows, columnCount: maxColCount, isObjectArray: false };
    }

    if (firstItem && typeof firstItem === "object") {
        const keyOrder = [];
        const keySet = new Set();
        for (let i = 0; i < data.length; i++) {
            const rowObj = data[i];
            if (rowObj && typeof rowObj === "object" && !Array.isArray(rowObj)) {
                const objKeys = Object.keys(rowObj);
                for (let k = 0; k < objKeys.length; k++) {
                    if (!keySet.has(objKeys[k])) {
                        keySet.add(objKeys[k]);
                        keyOrder.push(objKeys[k]);
                    }
                }
            }
        }

        const rows = [];
        if (includeHeaders) {
            rows.push(keyOrder.slice());
        }

        let totalCells = keyOrder.length;
        for (let i = 0; i < data.length; i++) {
            const rowObj = data[i] && typeof data[i] === "object" ? data[i] : {};
            const row = new Array(keyOrder.length);
            for (let k = 0; k < keyOrder.length; k++) {
                row[k] = normalizeJsonCellValue(rowObj[keyOrder[k]]);
            }
            totalCells += row.length;
            if (totalCells > MAX_CELLS) {
                throw createEngineError(
                    "InputTooLarge",
                    `JSON data exceeds the maximum of ${MAX_CELLS.toLocaleString()} cells.`,
                    "Reduce the dataset size before converting."
                );
            }
            rows.push(row);
        }

        return { rows, columnCount: keyOrder.length, isObjectArray: true };
    }

    // Array of primitives → single column
    const rows = data.map((v) => [normalizeJsonCellValue(v)]);
    return { rows, columnCount: 1, isObjectArray: false };
}

function coercePrimitive(val) {
    if (typeof val === "number" || typeof val === "boolean") {
        return val;
    }
    if (val === null || val === undefined) {
        return "";
    }
    const str = String(val);
    const trimmed = str.trim();
    if (trimmed === "") {
        return "";
    }
    if (trimmed === "true") {
        return true;
    }
    if (trimmed === "false") {
        return false;
    }
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
        const n = Number(trimmed);
        if (Number.isFinite(n) && String(n) === trimmed) {
            return n;
        }
    }
    return str;
}

function serializeDelimited(rows, delimiter) {
    const lines = new Array(rows.length);
    for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const fields = new Array(row.length);
        for (let c = 0; c < row.length; c++) {
            const raw = row[c] === null || row[c] === undefined ? "" : String(row[c]);
            const needsQuote = raw.indexOf(delimiter) >= 0 ||
                raw.indexOf("\"") >= 0 ||
                raw.indexOf("\n") >= 0 ||
                raw.indexOf("\r") >= 0;
            fields[c] = needsQuote ? "\"" + raw.replace(/"/g, "\"\"") + "\"" : raw;
        }
        lines[r] = fields.join(delimiter);
    }
    return strToU8(lines.join("\r\n") + (rows.length > 0 ? "\r\n" : ""));
}

function serializeJson(rows, options) {
    const firstRowHeaders = options.firstRowHeaders !== false;
    const pretty = options.prettyJson !== false;
    let payload;

    if (firstRowHeaders && rows.length > 0) {
        const rawHeaders = rows[0];
        const headers = [];
        const used = {};
        for (let c = 0; c < rawHeaders.length; c++) {
            const base = String(rawHeaders[c] ?? "").trim() || `Column ${c + 1}`;
            if (!used[base]) {
                used[base] = 1;
                headers.push(base);
            } else {
                used[base]++;
                headers.push(`${base} (${used[base]})`);
            }
        }

        payload = [];
        for (let r = 1; r < rows.length; r++) {
            const obj = {};
            const row = rows[r];
            for (let c = 0; c < headers.length; c++) {
                obj[headers[c]] = coercePrimitive(c < row.length ? row[c] : "");
            }
            payload.push(obj);
        }
    } else {
        payload = rows.map((row) => row.map(coercePrimitive));
    }

    const jsonText = pretty ? JSON.stringify(payload, null, 2) + "\n" : JSON.stringify(payload);
    return strToU8(jsonText);
}

function serializeXlsx(rows, sheetName) {
    const safeSheetName = sanitizeSheetName(sheetName);
    const rowXmlParts = [];

    for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const rowNum = r + 1;
        const cellParts = [];
        for (let c = 0; c < row.length; c++) {
            const rawVal = row[c];
            if (rawVal === "" || rawVal === null || rawVal === undefined) {
                continue;
            }
            const ref = indexToColumnLetters(c) + rowNum;
            const coerced = typeof rawVal === "string" ? coercePrimitive(rawVal) : rawVal;
            if (typeof coerced === "number" && Number.isFinite(coerced)) {
                cellParts.push(`<c r="${ref}"><v>${coerced}</v></c>`);
            } else if (typeof coerced === "boolean") {
                cellParts.push(`<c r="${ref}" t="b"><v>${coerced ? 1 : 0}</v></c>`);
            } else {
                const strVal = String(rawVal);
                const preserve = /^\s|\s$/.test(strVal) ? " xml:space=\"preserve\"" : "";
                cellParts.push(`<c r="${ref}" t="inlineStr"><is><t${preserve}>${escapeXml(strVal)}</t></is></c>`);
            }
        }
        rowXmlParts.push(`<row r="${rowNum}">${cellParts.join("")}</row>`);
    }

    const nsMain = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const nsRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const nsPkgRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    const nsTypes = "http://schemas.openxmlformats.org/package/2006/content-types";

    const contentTypesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="${nsTypes}">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        `</Types>`;

    const rootRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="${nsPkgRel}">` +
        `<Relationship Id="rId1" Type="${nsRel}/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`;

    const workbookXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="${nsMain}" xmlns:r="${nsRel}">` +
        `<sheets><sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
        `</workbook>`;

    const workbookRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="${nsPkgRel}">` +
        `<Relationship Id="rId1" Type="${nsRel}/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="${nsRel}/styles" Target="styles.xml"/>` +
        `</Relationships>`;

    const stylesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<styleSheet xmlns="${nsMain}">` +
        `<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>` +
        `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
        `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
        `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
        `<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>` +
        `</styleSheet>`;

    const sheetXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<worksheet xmlns="${nsMain}">` +
        `<sheetData>${rowXmlParts.join("")}</sheetData>` +
        `</worksheet>`;

    return zipSync({
        "[Content_Types].xml": strToU8(contentTypesXml),
        "_rels/.rels": strToU8(rootRelsXml),
        "xl/workbook.xml": strToU8(workbookXml),
        "xl/_rels/workbook.xml.rels": strToU8(workbookRelsXml),
        "xl/styles.xml": strToU8(stylesXml),
        "xl/worksheets/sheet1.xml": strToU8(sheetXml)
    }, { level: 6 });
}

function parseSpreadsheetBytes(bytes, fileName, options = {}) {
    if (!bytes || bytes.byteLength === 0) {
        throw createEngineError("InvalidInput", "The selected file is empty.", "Choose a non-empty spreadsheet file.");
    }
    if (bytes.byteLength > MAX_INPUT_BYTES) {
        throw createEngineError(
            "InputTooLarge",
            `File exceeds the ${limits.maxFileSizeLabel} local browser limit.`,
            "Split the file or use a smaller spreadsheet."
        );
    }

    const ext = getFileExtension(fileName);

    if (hasZipSignature(bytes)) {
        return parseXlsx(bytes, options.sheetName);
    }

    if (ext === ".xlsx") {
        throw createEngineError(
            "UnsupportedFormat",
            "This file has an .xlsx extension but does not have a valid XLSX/ZIP signature.",
            "Verify the file is a real Excel workbook and not a renamed CSV or HTML file."
        );
    }

    const text = decodeUtf8Text(bytes);
    const trimmed = text.trim();

    if (ext === ".json" || (ext !== ".csv" && ext !== ".tsv" && (trimmed.startsWith("[") || trimmed.startsWith("{")))) {
        const jsonParsed = parseJsonSpreadsheet(text, options.includeHeaders !== false);
        return {
            formatId: "json",
            rows: jsonParsed.rows,
            columnCount: jsonParsed.columnCount,
            sheets: null,
            activeSheet: null
        };
    }

    if (ext === ".tsv") {
        const tsvParsed = parseDelimitedText(text, "\t");
        return {
            formatId: "tsv",
            rows: tsvParsed.rows,
            columnCount: tsvParsed.columnCount,
            sheets: null,
            activeSheet: null
        };
    }

    if (ext === ".csv") {
        const csvParsed = parseDelimitedText(text, ",");
        return {
            formatId: "csv",
            rows: csvParsed.rows,
            columnCount: csvParsed.columnCount,
            sheets: null,
            activeSheet: null
        };
    }

    // Fallback heuristic for extensionless text files
    const firstLine = trimmed.split(/\r?\n/, 1)[0] || "";
    const tabCount = (firstLine.match(/\t/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const isTsv = tabCount > 0 && tabCount >= commaCount;
    const parsed = parseDelimitedText(text, isTsv ? "\t" : ",");
    return {
        formatId: isTsv ? "tsv" : "csv",
        rows: parsed.rows,
        columnCount: parsed.columnCount,
        sheets: null,
        activeSheet: null
    };
}

function buildPreviewRows(rows) {
    const maxR = Math.min(rows.length, PREVIEW_MAX_ROWS);
    const preview = new Array(maxR);
    for (let r = 0; r < maxR; r++) {
        const row = rows[r];
        const maxC = Math.min(row.length, PREVIEW_MAX_COLS);
        const cells = new Array(maxC);
        for (let c = 0; c < maxC; c++) {
            const val = row[c] === null || row[c] === undefined ? "" : String(row[c]);
            cells[c] = val.length > 80 ? val.slice(0, 77) + "…" : val;
        }
        preview[r] = cells;
    }
    return preview;
}

export function inspectSpreadsheet(bytes, fileName, options = {}) {
    const parsed = parseSpreadsheetBytes(bytes, fileName, options);
    const format = SPREADSHEET_FORMATS[parsed.formatId];
    return {
        formatId: parsed.formatId,
        displayName: format.displayName,
        rowCount: parsed.rows.length,
        columnCount: parsed.columnCount,
        sheets: parsed.sheets,
        activeSheet: parsed.activeSheet,
        previewRows: buildPreviewRows(parsed.rows)
    };
}

export function convertSpreadsheet(bytes, fileName, targetFormatId, options = {}) {
    const target = SPREADSHEET_FORMATS[targetFormatId];
    if (!target) {
        throw createEngineError(
            "UnsupportedConversion",
            `Target format "${targetFormatId}" is not supported.`,
            "Choose XLSX, CSV, TSV, or JSON."
        );
    }

    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    const parsed = parseSpreadsheetBytes(bytes, fileName, options);

    if (parsed.formatId === target.id) {
        throw createEngineError(
            "UnsupportedConversion",
            "Source and target formats are identical.",
            "Choose a different spreadsheet target format."
        );
    }

    let outputBytes;
    if (target.id === "csv") {
        outputBytes = serializeDelimited(parsed.rows, ",");
    } else if (target.id === "tsv") {
        outputBytes = serializeDelimited(parsed.rows, "\t");
    } else if (target.id === "json") {
        outputBytes = serializeJson(parsed.rows, options);
    } else if (target.id === "xlsx") {
        const defaultName = fileName ? fileName.replace(/\.[^.]+$/, "") : "Sheet1";
        outputBytes = serializeXlsx(parsed.rows, options.outputSheetName || parsed.activeSheet || defaultName);
    }

    if (!outputBytes || outputBytes.byteLength === 0) {
        throw createEngineError(
            "ConversionFailed",
            "Spreadsheet conversion produced an empty output.",
            "Check that the source file contains tabular data."
        );
    }

    if (outputBytes.byteLength > MAX_OUTPUT_BYTES) {
        throw createEngineError(
            "OutputTooLarge",
            `Converted file exceeded the ${MAX_OUTPUT_BYTES / (1024 * 1024)} MB local safety limit.`,
            "Try converting a smaller subset of rows."
        );
    }

    const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;

    return {
        bytes: outputBytes,
        sourceFormatId: parsed.formatId,
        targetFormatId: target.id,
        mimeType: target.mimeType,
        rowCount: parsed.rows.length,
        columnCount: parsed.columnCount,
        durationMs: Math.max(1, Math.round(elapsed))
    };
}
