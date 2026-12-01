import assert from "node:assert/strict";
import { inspectDocument, convertDocument, imagesToPdf } from "../wwwroot/js/document-core.mjs";
import { zipSync, strToU8 } from "../wwwroot/js/vendor/fflate.mjs";
import { PDFDocument } from "../wwwroot/js/vendor/pdf-lib.mjs";

let passed = 0;

// 1. Minimal valid 1x1 PNG fixture
const SAMPLE_PNG = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
    0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
    0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
    0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
    0x44, 0xae, 0x42, 0x60, 0x82
]);

// 2. Minimal valid DOCX fixture (OOXML WordprocessingML)
const SAMPLE_DOCX = zipSync({
    "word/document.xml": strToU8(
        `<?xml version="1.0" encoding="UTF-8"?>` +
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` +
        `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Quarterly Report</w:t></w:r></w:p>` +
        `<w:p><w:r><w:t>Hello </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>JestaConverter</w:t></w:r><w:r><w:t> — smart “quotes” &amp; summary…</w:t></w:r></w:p>` +
        `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Metric</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Value</w:t></w:r></w:p></w:tc></w:tr>` +
        `<w:tr><w:tc><w:p><w:r><w:t>Users</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>1200</w:t></w:r></w:p></w:tc></w:tr></w:tbl>` +
        `</w:body></w:document>`
    )
});

// 3. Markdown fixture with headings, bold, code, safe & unsafe links, smart punctuation
const SAMPLE_MD = new TextEncoder().encode([
    "# Project Brief",
    "",
    "This is **bold**, *italic*, and `inline code` with smart “quotes” — em-dash…",
    "",
    "- First bullet",
    "- Second bullet with [Safe Link](https://example.com) and [Bad Link](javascript:alert(1))",
    "",
    "```js",
    "console.log('hello');",
    "```"
].join("\n"));

const SAMPLE_TXT = new TextEncoder().encode("First paragraph of plain text.\n\nSecond paragraph with “smart quotes” and — em-dash.");

// Test DOCX -> TXT, HTML, PDF
{
    const info = await inspectDocument(SAMPLE_DOCX, "report.docx");
    assert.equal(info.formatId, "docx");
    assert.ok(info.wordCount >= 8);

    const txtRes = await convertDocument(SAMPLE_DOCX, "report.docx", "txt");
    const txtOut = new TextDecoder().decode(txtRes.bytes);
    assert.ok(txtOut.includes("Quarterly Report"));
    assert.ok(txtOut.includes("Metric\tValue"));
    passed++;
    console.log(`PASS DOCX -> TXT (${txtRes.bytes.byteLength} B)`);

    const htmlRes = await convertDocument(SAMPLE_DOCX, "report.docx", "html");
    const htmlOut = new TextDecoder().decode(htmlRes.bytes);
    assert.ok(htmlOut.includes("<h1>Quarterly Report</h1>"));
    assert.ok(htmlOut.includes("<strong>JestaConverter</strong>"));
    assert.ok(htmlOut.includes("<table>"));
    passed++;
    console.log(`PASS DOCX -> HTML (${htmlRes.bytes.byteLength} B)`);

    const pdfRes = await convertDocument(SAMPLE_DOCX, "report.docx", "pdf", { pageSize: "a4" });
    const pdfInfo = await inspectDocument(pdfRes.bytes, "report.pdf");
    assert.equal(pdfInfo.formatId, "pdf");
    assert.equal(pdfInfo.pageCount, 1);
    passed++;
    console.log(`PASS DOCX -> PDF (${pdfRes.bytes.byteLength} B, ${pdfInfo.pageCount} page)`);
}

// Test Markdown -> TXT, HTML, PDF
{
    const info = await inspectDocument(SAMPLE_MD, "brief.md");
    assert.equal(info.formatId, "md");

    const txtRes = await convertDocument(SAMPLE_MD, "brief.md", "txt");
    const txtOut = new TextDecoder().decode(txtRes.bytes);
    assert.ok(txtOut.includes("Project Brief"));
    assert.ok(!txtOut.includes("**bold**"));
    passed++;
    console.log(`PASS Markdown -> TXT (${txtRes.bytes.byteLength} B)`);

    const htmlRes = await convertDocument(SAMPLE_MD, "brief.md", "html");
    const htmlOut = new TextDecoder().decode(htmlRes.bytes);
    assert.ok(htmlOut.includes("<h1>Project Brief</h1>"));
    assert.ok(htmlOut.includes("<strong>bold</strong>"));
    assert.ok(htmlOut.includes('href="https://example.com"'));
    assert.ok(!htmlOut.includes("javascript:alert"), "XSS javascript: link must be stripped");
    passed++;
    console.log(`PASS Markdown -> HTML + XSS link sanitization (${htmlRes.bytes.byteLength} B)`);

    const pdfRes = await convertDocument(SAMPLE_MD, "brief.md", "pdf", { pageSize: "letter" });
    const pdfInfo = await inspectDocument(pdfRes.bytes, "brief.pdf");
    assert.equal(pdfInfo.formatId, "pdf");
    assert.equal(pdfInfo.pageCount, 1);
    passed++;
    console.log(`PASS Markdown -> PDF (${pdfRes.bytes.byteLength} B, ${pdfInfo.pageCount} page)`);
}

// Test TXT -> HTML, PDF
{
    const info = await inspectDocument(SAMPLE_TXT, "notes.txt");
    assert.equal(info.formatId, "txt");

    const htmlRes = await convertDocument(SAMPLE_TXT, "notes.txt", "html");
    const htmlOut = new TextDecoder().decode(htmlRes.bytes);
    assert.ok(htmlOut.includes("<p>First paragraph of plain text.</p>"));
    passed++;
    console.log(`PASS TXT -> HTML (${htmlRes.bytes.byteLength} B)`);

    const pdfRes = await convertDocument(SAMPLE_TXT, "notes.txt", "pdf");
    const pdfInfo = await inspectDocument(pdfRes.bytes, "notes.pdf");
    assert.equal(pdfInfo.formatId, "pdf");
    assert.equal(pdfInfo.pageCount, 1);
    passed++;
    console.log(`PASS TXT -> PDF (${pdfRes.bytes.byteLength} B, ${pdfInfo.pageCount} page)`);
}

// Test Single & Multi-Image PNG -> PDF
{
    const singlePdf = await convertDocument(SAMPLE_PNG, "shot.png", "pdf", { pageSize: "fit" });
    const singleInfo = await inspectDocument(singlePdf.bytes, "shot.pdf");
    assert.equal(singleInfo.pageCount, 1);
    passed++;
    console.log(`PASS PNG -> PDF single-page (${singlePdf.bytes.byteLength} B)`);

    const multiPdf = await imagesToPdf([
        { name: "page1.png", bytes: SAMPLE_PNG },
        { name: "page2.png", bytes: SAMPLE_PNG },
        { name: "page3.png", bytes: SAMPLE_PNG }
    ], { pageSize: "a4" });
    const multiDoc = await PDFDocument.load(multiPdf.bytes);
    assert.equal(multiDoc.getPageCount(), 3);
    passed++;
    console.log(`PASS Multi-image -> 3-page A4 PDF (${multiPdf.bytes.byteLength} B)`);
}

// Test Guardrails: non-DOCX ZIP, corrupt PDF, unsupported pair
{
    const fakeZip = zipSync({ "hello.txt": strToU8("not a docx") });
    await assert.rejects(() => inspectDocument(fakeZip, "fake.docx"), (e) => e.code === "UnsupportedFormat");

    const fakePdf = new TextEncoder().encode("%PDF-1.4 corrupted garbage");
    await assert.rejects(() => inspectDocument(fakePdf, "broken.pdf"), (e) => e.code === "InvalidInput");

    await assert.rejects(() => convertDocument(SAMPLE_TXT, "notes.txt", "txt"), (e) => e.code === "UnsupportedConversion");
    passed++;
    console.log("PASS Guardrails (non-DOCX ZIP, corrupt PDF, unsupported conversion pair)");
}

console.log(`\nAll ${passed} document matrix & guardrail checks passed.`);
