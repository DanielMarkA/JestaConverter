import assert from "node:assert/strict";
import { inspectSpreadsheet, convertSpreadsheet } from "../wwwroot/js/spreadsheet-core.mjs";
import { zipSync, strToU8 } from "../wwwroot/js/vendor/fflate.mjs";

const FORMATS = ["xlsx", "csv", "tsv", "json"];

const SAMPLE_CSV = [
    "Name,Role,Score,Active,Notes",
    "Ada Lovelace,Engineer,99.5,true,\"Pioneer, \"\"Analytical\"\" Engine\"",
    "Grace Hopper,Admiral,100,true,\"Line 1\nLine 2\"",
    "Alan Turing,Mathematician,98,false,Enigma"
].join("\r\n") + "\r\n";

const SAMPLE_CSV_BYTES = new TextEncoder().encode(SAMPLE_CSV);

// Build verified seed fixtures for every format from the canonical CSV
const seedByFormat = {
    csv: { bytes: SAMPLE_CSV_BYTES, fileName: "sample.csv" },
    tsv: {
        bytes: convertSpreadsheet(SAMPLE_CSV_BYTES, "sample.csv", "tsv").bytes,
        fileName: "sample.tsv"
    },
    json: {
        bytes: convertSpreadsheet(SAMPLE_CSV_BYTES, "sample.csv", "json", { firstRowHeaders: true, prettyJson: true }).bytes,
        fileName: "sample.json"
    },
    xlsx: {
        bytes: convertSpreadsheet(SAMPLE_CSV_BYTES, "sample.csv", "xlsx", { outputSheetName: "Team" }).bytes,
        fileName: "sample.xlsx"
    }
};

let passed = 0;

// 1. Verify full 4 x 3 = 12 cross-format conversion matrix
for (const src of FORMATS) {
    const seed = seedByFormat[src];
    const inspectedSrc = inspectSpreadsheet(seed.bytes, seed.fileName);
    assert.equal(inspectedSrc.formatId, src, `Expected inspect(${src}) to detect ${src}`);
    assert.equal(inspectedSrc.rowCount, 4, `Expected 4 rows for ${src}`);
    assert.equal(inspectedSrc.columnCount, 5, `Expected 5 columns for ${src}`);

    for (const dst of FORMATS) {
        if (src === dst) {
            continue;
        }
        const converted = convertSpreadsheet(seed.bytes, seed.fileName, dst, {
            firstRowHeaders: true,
            prettyJson: true
        });
        assert.equal(converted.sourceFormatId, src);
        assert.equal(converted.targetFormatId, dst);
        assert.ok(converted.bytes.byteLength > 0, `${src} -> ${dst} produced empty bytes`);

        const reInspected = inspectSpreadsheet(converted.bytes, `out.${dst}`);
        assert.equal(reInspected.formatId, dst, `Expected output of ${src} -> ${dst} to inspect as ${dst}`);
        assert.equal(reInspected.rowCount, 4, `Expected 4 rows after ${src} -> ${dst}`);
        assert.equal(reInspected.columnCount, 5, `Expected 5 cols after ${src} -> ${dst}`);
        assert.equal(reInspected.previewRows[0][0], "Name", `Header mismatch on ${src} -> ${dst}`);
        assert.equal(reInspected.previewRows[1][0], "Ada Lovelace", `Row 1 mismatch on ${src} -> ${dst}`);
        assert.equal(reInspected.previewRows[1][4], 'Pioneer, "Analytical" Engine', `Quoted field mismatch on ${src} -> ${dst}`);
        passed++;
        console.log(`PASS ${src.toUpperCase()} -> ${dst.toUpperCase()} (${converted.bytes.byteLength} B, ${reInspected.rowCount}x${reInspected.columnCount})`);
    }
}

// 2. Verify JSON 2D array mode (firstRowHeaders: false)
{
    const res = convertSpreadsheet(SAMPLE_CSV_BYTES, "sample.csv", "json", {
        firstRowHeaders: false,
        prettyJson: false
    });
    const parsed = JSON.parse(new TextDecoder().decode(res.bytes));
    assert.ok(Array.isArray(parsed) && Array.isArray(parsed[0]));
    assert.equal(parsed.length, 4);
    assert.equal(parsed[1][2], 99.5);
    assert.equal(parsed[1][3], true);
    passed++;
    console.log("PASS JSON 2D array mode & type preservation");
}

// 3. Verify JSON object-array native types round-trip into XLSX & back
{
    const jsonBytes = new TextEncoder().encode(JSON.stringify([
        { City: "Manila", Pop: 1846513, Capital: true },
        { City: "Cebu", Pop: 964169, Capital: false }
    ]));
    const xlsxRes = convertSpreadsheet(jsonBytes, "cities.json", "xlsx", { outputSheetName: "PH Cities" });
    const inspected = inspectSpreadsheet(xlsxRes.bytes, "cities.xlsx");
    assert.deepEqual(inspected.sheets, ["PH Cities"]);
    const backJson = convertSpreadsheet(xlsxRes.bytes, "cities.xlsx", "json");
    const parsed = JSON.parse(new TextDecoder().decode(backJson.bytes));
    assert.deepEqual(parsed, [
        { City: "Manila", Pop: 1846513, Capital: true },
        { City: "Cebu", Pop: 964169, Capital: false }
    ]);
    passed++;
    console.log("PASS JSON -> XLSX -> JSON type & sheet-name round-trip");
}

// 4. Verify multi-sheet XLSX selection
{
    const nsMain = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const nsRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const nsPkgRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    const multiXlsx = zipSync({
        "xl/workbook.xml": strToU8(
            `<workbook xmlns="${nsMain}" xmlns:r="${nsRel}"><sheets>` +
            `<sheet name="Summary" sheetId="1" r:id="rId1"/>` +
            `<sheet name="Details" sheetId="2" r:id="rId2"/>` +
            `</sheets></workbook>`
        ),
        "xl/_rels/workbook.xml.rels": strToU8(
            `<Relationships xmlns="${nsPkgRel}">` +
            `<Relationship Id="rId1" Target="worksheets/sheet1.xml"/>` +
            `<Relationship Id="rId2" Target="worksheets/sheet2.xml"/>` +
            `</Relationships>`
        ),
        "xl/sharedStrings.xml": strToU8(`<sst xmlns="${nsMain}"><si><t>Metric</t></si><si><t>Item</t></si><si><t>Widget</t></si></sst>`),
        "xl/worksheets/sheet1.xml": strToU8(`<worksheet xmlns="${nsMain}"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row></sheetData></worksheet>`),
        "xl/worksheets/sheet2.xml": strToU8(`<worksheet xmlns="${nsMain}"><sheetData><row r="1"><c r="A1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c></row></sheetData></worksheet>`)
    });

    const info = inspectSpreadsheet(multiXlsx, "multi.xlsx");
    assert.deepEqual(info.sheets, ["Summary", "Details"]);
    assert.equal(info.activeSheet, "Summary");

    const sheet2Csv = convertSpreadsheet(multiXlsx, "multi.xlsx", "csv", { sheetName: "Details" });
    const csvText = new TextDecoder().decode(sheet2Csv.bytes).trim();
    assert.equal(csvText, "Item\r\nWidget");
    passed++;
    console.log("PASS Multi-sheet XLSX sharedStrings + sheet selection");
}

// 5. Guardrails: reject non-XLSX ZIP, binary file disguised as CSV, malformed JSON, same-format
{
    const plainZip = zipSync({ "hello.txt": strToU8("hi") });
    assert.throws(() => inspectSpreadsheet(plainZip, "archive.xlsx"), (e) => e.code === "UnsupportedFormat");

    const binaryBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    assert.throws(() => inspectSpreadsheet(binaryBytes, "fake.csv"), (e) => e.code === "UnsupportedFormat");

    const badJson = new TextEncoder().encode("{ not valid json");
    assert.throws(() => inspectSpreadsheet(badJson, "broken.json"), (e) => e.code === "InvalidInput");

    assert.throws(() => convertSpreadsheet(SAMPLE_CSV_BYTES, "sample.csv", "csv"), (e) => e.code === "UnsupportedConversion");
    passed++;
    console.log("PASS Guardrails (non-XLSX ZIP, binary CSV, malformed JSON, same-format)");
}

console.log(`\nAll ${passed} spreadsheet matrix & guardrail checks passed.`);
