import { unzipSync, strFromU8, strToU8 } from "./vendor/fflate.mjs";
import { PDFDocument, StandardFonts, rgb } from "./vendor/pdf-lib.mjs";
import "./browser-contracts.js";

const { limits, documentPairs } = globalThis.jestaBrowserContracts;
export const MAX_DOC_INPUT_BYTES = limits.maxFileSizeBytes;
export const MAX_DOC_OUTPUT_BYTES = limits.maxOutputBytes;
export const MAX_DOCX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
export const MAX_PDF_RENDER_PAGES = limits.maxPdfRenderPages;

export const PAGE_SIZES = {
    a4: { width: 595.28, height: 841.89, label: "A4" },
    letter: { width: 612, height: 792, label: "US Letter" }
};

export const DOCUMENT_SOURCE_FORMATS = {
    pdf: { id: "pdf", displayName: "PDF", extension: ".pdf", mimeType: "application/pdf" },
    docx: { id: "docx", displayName: "DOCX", extension: ".docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    md: { id: "md", displayName: "Markdown", extension: ".md", mimeType: "text/markdown;charset=utf-8" },
    txt: { id: "txt", displayName: "TXT", extension: ".txt", mimeType: "text/plain;charset=utf-8" },
    png: { id: "png", displayName: "PNG", extension: ".png", mimeType: "image/png" },
    jpeg: { id: "jpeg", displayName: "JPEG", extension: ".jpg", mimeType: "image/jpeg" }
};

export const DOCUMENT_TARGET_FORMATS = {
    pdf: { id: "pdf", displayName: "PDF", extension: ".pdf", mimeType: "application/pdf", detail: ".pdf · Portable document" },
    html: { id: "html", displayName: "HTML", extension: ".html", mimeType: "text/html;charset=utf-8", detail: ".html · Standalone web page" },
    txt: { id: "txt", displayName: "TXT", extension: ".txt", mimeType: "text/plain;charset=utf-8", detail: ".txt · Plain text" },
    png: { id: "png", displayName: "PNG", extension: ".png", mimeType: "image/png", detail: ".png · Lossless page images" },
    jpeg: { id: "jpeg", displayName: "JPEG", extension: ".jpg", mimeType: "image/jpeg", detail: ".jpg · Compact page images" }
};

export const DOCUMENT_COMPATIBLE_TARGETS = documentPairs;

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

function hasPdfSignature(bytes) {
    return bytes.length >= 5 &&
        bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

function hasZipSignature(bytes) {
    return bytes.length >= 4 &&
        bytes[0] === 0x50 && bytes[1] === 0x4b &&
        (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
        (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08);
}

function hasPngSignature(bytes) {
    return bytes.length >= 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
}

function hasJpegSignature(bytes) {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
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
            "This file appears to be binary rather than a supported document.",
            "Choose a PDF, DOCX, Markdown (.md), TXT, PNG, or JPEG file."
        );
    }
    let text;
    try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
        throw createEngineError(
            "InvalidInput",
            "This text file is not valid UTF-8.",
            "Re-save the file as UTF-8 and try again."
        );
    }
    if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
    }
    return text;
}

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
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

function toWinAnsiSafe(str) {
    return String(str || "")
        .replace(/\t/g, "    ")
        .replace(/\u00a0/g, " ")
        .replace(/[\u2018\u2019\u201a]/g, "'")
        .replace(/[\u201c\u201d\u201e]/g, "\"")
        .replace(/[\u2013\u2014]/g, "-")
        .replace(/\u2026/g, "...")
        .replace(/[\u2022\u25cf\u25e6]/g, "*")
        .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
}

function countWords(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) {
        return 0;
    }
    return trimmed.split(/\s+/).length;
}

// --- DOCX Parser (OOXML WordprocessingML via fflate) ---

function parseDocxParagraph(pXml) {
    const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pXml);
    const styleVal = styleMatch ? styleMatch[1] : "";
    let headingLevel = 0;
    const hMatch = /^Heading([1-6])$/i.exec(styleVal);
    if (hMatch) {
        headingLevel = parseInt(hMatch[1], 10);
    } else if (/^Title$/i.test(styleVal)) {
        headingLevel = 1;
    } else if (/^Subtitle$/i.test(styleVal)) {
        headingLevel = 2;
    }

    const isListItem = /<w:numPr\b/i.test(pXml);
    const runs = [];
    const runRegex = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g;
    let rMatch;

    while ((rMatch = runRegex.exec(pXml)) !== null) {
        const runBody = rMatch[1];
        const rPrMatch = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(runBody);
        const rPr = rPrMatch ? rPrMatch[1] : "";
        const bold = /<w:b\b(?![^>]*w:val="(?:0|false)")/i.test(rPr);
        const italic = /<w:i\b(?![^>]*w:val="(?:0|false)")/i.test(rPr);

        let text = "";
        const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
        let tMatch;
        while ((tMatch = tokenRegex.exec(runBody)) !== null) {
            if (tMatch[1] !== undefined) {
                text += unescapeXml(tMatch[1]);
            } else if (tMatch[0].startsWith("<w:tab")) {
                text += "\t";
            } else {
                text += "\n";
            }
        }

        if (text) {
            runs.push({ text, bold, italic });
        }
    }

    const plainText = runs.map((r) => r.text).join("");
    return {
        type: headingLevel > 0 ? "heading" : (isListItem ? "listItem" : "paragraph"),
        level: headingLevel,
        runs,
        text: plainText
    };
}

function parseDocxBytes(bytes) {
    let files;
    let uncompressedTotal = 0;

    try {
        files = unzipSync(bytes, {
            filter(file) {
                uncompressedTotal += file.originalSize || 0;
                if (uncompressedTotal > MAX_DOCX_UNCOMPRESSED_BYTES) {
                    throw createEngineError(
                        "InputTooLarge",
                        "This DOCX archive expands beyond the 100 MB safety limit.",
                        "Try a smaller Word document."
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
            "Could not open this DOCX document.",
            "The file may be corrupted or password-protected."
        );
    }

    const keys = Object.keys(files);
    let docEntry = null;
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === "word/document.xml") {
            docEntry = files[keys[i]];
            break;
        }
    }

    if (!docEntry) {
        throw createEngineError(
            "UnsupportedFormat",
            "This ZIP file is not a valid Word (.docx) document.",
            "Choose a standard .docx document."
        );
    }

    const xml = strFromU8(docEntry);
    const bodyMatch = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/.exec(xml);
    const bodyXml = bodyMatch ? bodyMatch[1] : xml;

    const blocks = [];
    // Parse top-level paragraphs and tables in document order
    const blockRegex = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
    let m;
    while ((m = blockRegex.exec(bodyXml)) !== null) {
        const chunk = m[0];
        if (chunk.startsWith("<w:tbl")) {
            const tableRows = [];
            const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
            let trMatch;
            while ((trMatch = trRegex.exec(chunk)) !== null) {
                const cells = [];
                const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
                let tcMatch;
                while ((tcMatch = tcRegex.exec(trMatch[1])) !== null) {
                    const cellParas = [];
                    const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
                    let pMatch;
                    while ((pMatch = pRegex.exec(tcMatch[1])) !== null) {
                        const parsedP = parseDocxParagraph(pMatch[0]);
                        if (parsedP.text.trim()) {
                            cellParas.push(parsedP.text.trim());
                        }
                    }
                    cells.push(cellParas.join(" "));
                }
                if (cells.length > 0) {
                    tableRows.push(cells);
                }
            }
            if (tableRows.length > 0) {
                blocks.push({ type: "table", rows: tableRows });
            }
        } else {
            const para = parseDocxParagraph(chunk);
            if (para.text.trim()) {
                blocks.push(para);
            }
        }
    }

    return blocks;
}

// --- Markdown Parser ---

function parseMarkdownToBlocks(text) {
    const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed) {
            i++;
            continue;
        }

        // Fenced code block
        if (trimmed.startsWith("```")) {
            const codeLines = [];
            i++;
            while (i < lines.length && !lines[i].trim().startsWith("```")) {
                codeLines.push(lines[i]);
                i++;
            }
            if (i < lines.length) {
                i++;
            }
            blocks.push({ type: "code", text: codeLines.join("\n") });
            continue;
        }

        // Horizontal rule
        if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
            blocks.push({ type: "hr" });
            i++;
            continue;
        }

        // Heading
        const hMatch = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
        if (hMatch) {
            blocks.push({ type: "heading", level: hMatch[1].length, text: hMatch[2] });
            i++;
            continue;
        }

        // Blockquote
        if (trimmed.startsWith(">")) {
            const quoteLines = [];
            while (i < lines.length && lines[i].trim().startsWith(">")) {
                quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
                i++;
            }
            blocks.push({ type: "blockquote", text: quoteLines.join(" ") });
            continue;
        }

        // List item
        const ulMatch = /^[-*+]\s+(.+)$/.exec(trimmed);
        if (ulMatch) {
            blocks.push({ type: "listItem", ordered: false, text: ulMatch[1] });
            i++;
            continue;
        }
        const olMatch = /^(\d+)\.\s+(.+)$/.exec(trimmed);
        if (olMatch) {
            blocks.push({ type: "listItem", ordered: true, number: olMatch[1], text: olMatch[2] });
            i++;
            continue;
        }

        // Paragraph (group consecutive plain lines)
        const paraLines = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !lines[i].trim().startsWith("```") &&
            !/^#{1,6}\s+/.test(lines[i].trim()) &&
            !lines[i].trim().startsWith(">") &&
            !/^[-*+]\s+/.test(lines[i].trim()) &&
            !/^\d+\.\s+/.test(lines[i].trim()) &&
            !/^(?:---+|\*\*\*+|___+)$/.test(lines[i].trim())
        ) {
            paraLines.push(lines[i].trim());
            i++;
        }
        blocks.push({ type: "paragraph", text: paraLines.join(" ") });
    }

    return blocks;
}

function parsePlainTextToBlocks(text) {
    const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const parts = normalized.split(/\n{2,}/);
    const blocks = [];
    for (let i = 0; i < parts.length; i++) {
        const p = parts[i].trim();
        if (p) {
            blocks.push({ type: "paragraph", text: p });
        }
    }
    return blocks;
}

function stripMarkdownInline(str) {
    return String(str || "")
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/__([^_]+)__/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/_([^_]+)_/g, "$1");
}

function renderMarkdownInlineHtml(str) {
    let html = escapeHtml(str);
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, url) => {
        const trimmedUrl = String(url || "").trim();
        if (/^(?:https?:|mailto:|#)/i.test(trimmedUrl)) {
            return `<a href="${trimmedUrl}" rel="noopener noreferrer">${label}</a>`;
        }
        return label;
    });
    return html;
}

// --- Serializers: Blocks -> TXT, HTML, PDF ---

function blocksToPlainText(blocks, isMarkdown = false) {
    const out = [];
    for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.type === "hr") {
            out.push("---");
        } else if (b.type === "table") {
            for (let r = 0; r < b.rows.length; r++) {
                out.push(b.rows[r].join("\t"));
            }
        } else if (b.type === "listItem") {
            const txt = isMarkdown ? stripMarkdownInline(b.text) : b.text;
            out.push((b.ordered ? `${b.number || "1"}. ` : "- ") + txt);
        } else if (b.type === "code") {
            out.push(b.text);
        } else {
            const txt = isMarkdown ? stripMarkdownInline(b.text) : b.text;
            out.push(txt);
        }
    }
    return out.join("\n\n") + (out.length > 0 ? "\n" : "");
}

function blocksToHtml(blocks, title, isMarkdown = false) {
    const parts = [];
    let inList = false;

    const closeList = () => {
        if (inList) {
            parts.push("</ul>");
            inList = false;
        }
    };

    const renderRuns = (block) => {
        if (Array.isArray(block.runs) && block.runs.length > 0) {
            return block.runs.map((r) => {
                let s = escapeHtml(r.text).replace(/\n/g, "<br>");
                if (r.bold) s = `<strong>${s}</strong>`;
                if (r.italic) s = `<em>${s}</em>`;
                return s;
            }).join("");
        }
        if (isMarkdown) {
            return renderMarkdownInlineHtml(block.text);
        }
        return escapeHtml(block.text).replace(/\n/g, "<br>");
    };

    for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.type === "listItem") {
            if (!inList) {
                parts.push("<ul>");
                inList = true;
            }
            parts.push(`<li>${renderRuns(b)}</li>`);
            continue;
        }
        closeList();

        if (b.type === "heading") {
            const lvl = Math.min(6, Math.max(1, b.level || 1));
            parts.push(`<h${lvl}>${renderRuns(b)}</h${lvl}>`);
        } else if (b.type === "code") {
            parts.push(`<pre><code>${escapeHtml(b.text)}</code></pre>`);
        } else if (b.type === "blockquote") {
            parts.push(`<blockquote><p>${renderRuns(b)}</p></blockquote>`);
        } else if (b.type === "hr") {
            parts.push("<hr>");
        } else if (b.type === "table") {
            const rowsHtml = b.rows.map((row, rIdx) => {
                const tag = rIdx === 0 ? "th" : "td";
                return "<tr>" + row.map((cell) => `<${tag}>${escapeHtml(cell)}</${tag}>`).join("") + "</tr>";
            }).join("");
            parts.push(`<table>${rowsHtml}</table>`);
        } else {
            parts.push(`<p>${renderRuns(b)}</p>`);
        }
    }
    closeList();

    const safeTitle = escapeHtml(title || "Document");
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.65;color:#111827;background:#ffffff;max-width:740px;margin:40px auto;padding:0 20px}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin-top:1.5em;margin-bottom:0.5em;color:#0f172a}
p,ul,blockquote,pre,table{margin:0 0 1em}
ul{padding-left:1.5em}
blockquote{border-left:3px solid #cbd5e1;margin-left:0;padding:0.25em 1em;color:#475569}
code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;background:#f1f5f9;padding:0.15em 0.35em;border-radius:4px;font-size:0.9em}
pre{background:#f8fafc;border:1px solid #e2e8f0;padding:14px;border-radius:6px;overflow-x:auto}
pre code{background:transparent;padding:0}
table{width:100%;border-collapse:collapse;font-size:0.95em}
th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left}
th{background:#f8fafc;font-weight:600}
hr{border:none;border-top:1px solid #e2e8f0;margin:24px 0}
</style>
</head>
<body>
${parts.join("\n")}
</body>
</html>
`;
}

function wrapTextToLines(text, font, fontSize, maxWidth) {
    const safeText = toWinAnsiSafe(text);
    const hardLines = safeText.split("\n");
    const wrapped = [];

    for (let h = 0; h < hardLines.length; h++) {
        const segment = hardLines[h];
        if (!segment.trim()) {
            wrapped.push("");
            continue;
        }
        const words = segment.split(/\s+/);
        let current = "";
        for (let w = 0; w < words.length; w++) {
            const word = words[w];
            const candidate = current ? `${current} ${word}` : word;
            if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
                current = candidate;
            } else {
                if (current) {
                    wrapped.push(current);
                }
                // Break overly long words if needed
                if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
                    let chunk = "";
                    for (let c = 0; c < word.length; c++) {
                        const nextChunk = chunk + word[c];
                        if (font.widthOfTextAtSize(nextChunk, fontSize) > maxWidth && chunk) {
                            wrapped.push(chunk);
                            chunk = word[c];
                        } else {
                            chunk = nextChunk;
                        }
                    }
                    current = chunk;
                } else {
                    current = word;
                }
            }
        }
        if (current) {
            wrapped.push(current);
        }
    }
    return wrapped;
}

async function blocksToPdfBytes(blocks, options = {}, isMarkdown = false) {
    const pagePreset = PAGE_SIZES[options.pageSize === "letter" ? "letter" : "a4"];
    const margin = 54;
    const maxWidth = pagePreset.width - margin * 2;

    const pdfDoc = await PDFDocument.create();
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

    let page = pdfDoc.addPage([pagePreset.width, pagePreset.height]);
    let cursorY = pagePreset.height - margin;

    const ensureSpace = (neededHeight) => {
        if (cursorY - neededHeight < margin) {
            page = pdfDoc.addPage([pagePreset.width, pagePreset.height]);
            cursorY = pagePreset.height - margin;
        }
    };

    const drawWrapped = (text, font, size, lineHeight, color, indentX = 0) => {
        const lines = wrapTextToLines(text, font, size, maxWidth - indentX);
        for (let i = 0; i < lines.length; i++) {
            ensureSpace(lineHeight);
            if (lines[i]) {
                page.drawText(lines[i], {
                    x: margin + indentX,
                    y: cursorY - size,
                    size,
                    font,
                    color
                });
            }
            cursorY -= lineHeight;
        }
    };

    const inkPrimary = rgb(0.08, 0.1, 0.14);
    const inkMuted = rgb(0.32, 0.36, 0.44);
    const ruleColor = rgb(0.82, 0.85, 0.9);

    for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.type === "heading") {
            const sizeMap = { 1: 20, 2: 16, 3: 13.5, 4: 12, 5: 11, 6: 10.5 };
            const sz = sizeMap[b.level] || 14;
            const lh = sz * 1.35;
            if (i > 0) {
                cursorY -= 6;
            }
            const txt = isMarkdown ? stripMarkdownInline(b.text) : b.text;
            drawWrapped(txt, fontBold, sz, lh, inkPrimary);
            cursorY -= 4;
        } else if (b.type === "code") {
            const sz = 9.5;
            const lh = 13.5;
            drawWrapped(b.text, fontMono, sz, lh, inkMuted, 10);
            cursorY -= 6;
        } else if (b.type === "blockquote") {
            const txt = isMarkdown ? stripMarkdownInline(b.text) : b.text;
            drawWrapped(txt, fontRegular, 10.5, 15.5, inkMuted, 14);
            cursorY -= 6;
        } else if (b.type === "listItem") {
            const txt = isMarkdown ? stripMarkdownInline(b.text) : b.text;
            const prefix = b.ordered ? `${b.number || "1"}. ` : "* ";
            drawWrapped(prefix + txt, fontRegular, 11, 16, inkPrimary, 10);
            cursorY -= 2;
        } else if (b.type === "hr") {
            ensureSpace(16);
            page.drawLine({
                start: { x: margin, y: cursorY - 8 },
                end: { x: pagePreset.width - margin, y: cursorY - 8 },
                thickness: 0.75,
                color: ruleColor
            });
            cursorY -= 16;
        } else if (b.type === "table") {
            for (let r = 0; r < b.rows.length; r++) {
                const rowText = b.rows[r].join("  |  ");
                drawWrapped(rowText, r === 0 ? fontBold : fontRegular, 10, 14.5, inkPrimary, 4);
            }
            cursorY -= 6;
        } else {
            const txt = isMarkdown ? stripMarkdownInline(b.text) : b.text;
            drawWrapped(txt, fontRegular, 11, 16, inkPrimary);
            cursorY -= 6;
        }
    }

    return await pdfDoc.save();
}

export async function imagesToPdf(imageFiles, options = {}) {
    if (!Array.isArray(imageFiles) || imageFiles.length === 0) {
        throw createEngineError("InvalidInput", "Add at least one PNG or JPEG image to build a PDF.", null);
    }

    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    const pdfDoc = await PDFDocument.create();
    const pageMode = options.pageSize || "fit"; // "fit" | "a4" | "letter"

    for (let i = 0; i < imageFiles.length; i++) {
        const item = imageFiles[i];
        const bytes = item.bytes instanceof Uint8Array ? item.bytes : new Uint8Array(item.bytes);
        if (bytes.byteLength === 0) {
            throw createEngineError("InvalidInput", `Image "${item.name || i + 1}" is empty.`, null);
        }
        let embedded;
        if (hasPngSignature(bytes)) {
            embedded = await pdfDoc.embedPng(bytes);
        } else if (hasJpegSignature(bytes)) {
            embedded = await pdfDoc.embedJpg(bytes);
        } else {
            throw createEngineError(
                "UnsupportedFormat",
                `"${item.name || "File"}" is not a PNG or JPEG image.`,
                "Convert other image formats to PNG or JPEG first, or drop PNG/JPEG files."
            );
        }

        const imgDims = embedded.scale(1);
        if (pageMode === "a4" || pageMode === "letter") {
            const preset = PAGE_SIZES[pageMode];
            const margin = 36;
            const availW = preset.width - margin * 2;
            const availH = preset.height - margin * 2;
            const scale = Math.min(availW / imgDims.width, availH / imgDims.height, 1);
            const drawW = imgDims.width * scale;
            const drawH = imgDims.height * scale;
            const page = pdfDoc.addPage([preset.width, preset.height]);
            page.drawImage(embedded, {
                x: (preset.width - drawW) / 2,
                y: (preset.height - drawH) / 2,
                width: drawW,
                height: drawH
            });
        } else {
            const page = pdfDoc.addPage([imgDims.width, imgDims.height]);
            page.drawImage(embedded, {
                x: 0,
                y: 0,
                width: imgDims.width,
                height: imgDims.height
            });
        }
    }

    const pdfBytes = await pdfDoc.save();
    if (pdfBytes.byteLength > MAX_DOC_OUTPUT_BYTES) {
        throw createEngineError("OutputTooLarge", `Generated PDF exceeded the ${MAX_DOC_OUTPUT_BYTES / (1024 * 1024)} MB safety limit.`, "Try fewer or smaller images.");
    }
    const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;

    return {
        bytes: pdfBytes,
        mimeType: "application/pdf",
        pageCount: imageFiles.length,
        durationMs: Math.max(1, Math.round(elapsed))
    };
}

// --- Public Inspect & Convert API ---

export async function inspectDocument(bytes, fileName) {
    if (!bytes || bytes.byteLength === 0) {
        throw createEngineError("InvalidInput", "The selected document is empty.", "Choose a non-empty file.");
    }
    if (bytes.byteLength > MAX_DOC_INPUT_BYTES) {
        throw createEngineError("InputTooLarge", `File exceeds the ${limits.maxFileSizeLabel} local browser limit.`, "Choose a smaller file.");
    }

    const ext = getFileExtension(fileName);

    if (hasPdfSignature(bytes)) {
        let pageCount;
        let sz;
        try {
            const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: false });
            pageCount = pdfDoc.getPageCount();
            if (pageCount <= 0) {
                throw createEngineError("InvalidInput", "This PDF has no pages.", null);
            }
            const firstPage = pdfDoc.getPage(0);
            sz = firstPage.getSize();
        } catch (err) {
            if (err && err.code) {
                throw err;
            }
            const msg = String(err && err.message || "");
            if (/encrypt/i.test(msg)) {
                throw createEngineError(
                    "InvalidInput",
                    "This PDF is password-protected or encrypted.",
                    "Remove the password before converting locally."
                );
            }
            throw createEngineError(
                "InvalidInput",
                "Could not read this PDF file.",
                "The file may be damaged or incomplete."
            );
        }

        return {
            formatId: "pdf",
            displayName: "PDF",
            pageCount,
            wordCount: null,
            previewText: `PDF document · ${pageCount} ${pageCount === 1 ? "page" : "pages"} (${Math.round(sz.width)} × ${Math.round(sz.height)} pt)`
        };
    }

    if (hasPngSignature(bytes)) {
        return {
            formatId: "png",
            displayName: "PNG",
            pageCount: 1,
            wordCount: null,
            previewText: null
        };
    }

    if (hasJpegSignature(bytes)) {
        return {
            formatId: "jpeg",
            displayName: "JPEG",
            pageCount: 1,
            wordCount: null,
            previewText: null
        };
    }

    if (hasZipSignature(bytes)) {
        const blocks = parseDocxBytes(bytes);
        const plain = blocksToPlainText(blocks, false);
        return {
            formatId: "docx",
            displayName: "DOCX",
            pageCount: null,
            wordCount: countWords(plain),
            previewText: plain.slice(0, 1500)
        };
    }

    if (ext === ".docx" || ext === ".pdf") {
        throw createEngineError(
            "UnsupportedFormat",
            `This file has a ${ext} extension but does not match a valid ${ext.slice(1).toUpperCase()} signature.`,
            "Verify the file is not corrupted or renamed."
        );
    }

    const text = decodeUtf8Text(bytes);
    const isMd = ext === ".md" || ext === ".markdown";
    return {
        formatId: isMd ? "md" : "txt",
        displayName: isMd ? "Markdown" : "TXT",
        pageCount: null,
        wordCount: countWords(text),
        previewText: text.slice(0, 1500)
    };
}

export async function convertDocument(bytes, fileName, targetFormatId, options = {}) {
    const target = DOCUMENT_TARGET_FORMATS[targetFormatId];
    if (!target) {
        throw createEngineError("UnsupportedConversion", `Target format "${targetFormatId}" is not supported.`, null);
    }

    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    const inspected = await inspectDocument(bytes, fileName);
    const allowed = DOCUMENT_COMPATIBLE_TARGETS[inspected.formatId] || [];
    if (allowed.indexOf(target.id) < 0) {
        throw createEngineError(
            "UnsupportedConversion",
            `Converting ${inspected.displayName} to ${target.displayName} is not supported.`,
            "Choose one of the compatible target formats."
        );
    }

    if (inspected.formatId === "png" || inspected.formatId === "jpeg") {
        if (target.id !== "pdf") {
            throw createEngineError("UnsupportedConversion", "Images in Documents mode convert to PDF.", null);
        }
        const pdfResult = await imagesToPdf([{ name: fileName, bytes }], options);
        return {
            bytes: pdfResult.bytes,
            sourceFormatId: inspected.formatId,
            targetFormatId: "pdf",
            mimeType: "application/pdf",
            pageCount: pdfResult.pageCount,
            durationMs: pdfResult.durationMs
        };
    }

    let blocks;
    let isMarkdown = false;
    if (inspected.formatId === "docx") {
        blocks = parseDocxBytes(bytes);
    } else if (inspected.formatId === "md") {
        isMarkdown = true;
        blocks = parseMarkdownToBlocks(decodeUtf8Text(bytes));
    } else if (inspected.formatId === "txt") {
        blocks = parsePlainTextToBlocks(decodeUtf8Text(bytes));
    } else {
        throw createEngineError(
            "UnsupportedConversion",
            "PDF to image rendering runs in the browser canvas renderer.",
            null
        );
    }

    const docTitle = fileName ? fileName.replace(/\.[^.]+$/, "") : "Document";
    let outputBytes;

    if (target.id === "txt") {
        outputBytes = strToU8(blocksToPlainText(blocks, isMarkdown));
    } else if (target.id === "html") {
        outputBytes = strToU8(blocksToHtml(blocks, docTitle, isMarkdown));
    } else if (target.id === "pdf") {
        outputBytes = await blocksToPdfBytes(blocks, options, isMarkdown);
    }

    if (!outputBytes || outputBytes.byteLength === 0) {
        throw createEngineError("ConversionFailed", "Document conversion produced empty output.", null);
    }
    if (outputBytes.byteLength > MAX_DOC_OUTPUT_BYTES) {
        throw createEngineError("OutputTooLarge", `Converted document exceeded the ${MAX_DOC_OUTPUT_BYTES / (1024 * 1024)} MB safety limit.`, null);
    }

    const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;
    return {
        bytes: outputBytes,
        sourceFormatId: inspected.formatId,
        targetFormatId: target.id,
        mimeType: target.mimeType,
        durationMs: Math.max(1, Math.round(elapsed))
    };
}
