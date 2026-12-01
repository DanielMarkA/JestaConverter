import { inspectDocument, convertDocument, imagesToPdf } from "./document-core.mjs";

function serializeError(err) {
    if (err && typeof err === "object" && err.code && err.userMessage) {
        return {
            code: err.code,
            userMessage: err.userMessage,
            userHint: err.userHint || null
        };
    }
    return {
        code: "ConversionFailed",
        userMessage: (err && err.message) || "The document could not be processed locally.",
        userHint: "Verify the file is a valid PDF, DOCX, Markdown, TXT, PNG, or JPEG file."
    };
}

self.postMessage({ type: "engine-status", status: "ready" });

self.addEventListener("message", async (event) => {
    const msg = event.data;
    if (!msg || !msg.id) {
        return;
    }

    try {
        if (msg.type === "inspect") {
            const bytes = new Uint8Array(msg.bytes);
            const result = await inspectDocument(bytes, msg.fileName);
            self.postMessage({ id: msg.id, ok: true, result });
            return;
        }

        if (msg.type === "convert") {
            const bytes = new Uint8Array(msg.bytes);
            const result = await convertDocument(bytes, msg.fileName, msg.targetFormatId, msg.options || {});
            const outBuffer = result.bytes.buffer.slice(
                result.bytes.byteOffset,
                result.bytes.byteOffset + result.bytes.byteLength
            );
            self.postMessage(
                {
                    id: msg.id,
                    ok: true,
                    result: {
                        bytes: outBuffer,
                        sourceFormatId: result.sourceFormatId,
                        targetFormatId: result.targetFormatId,
                        mimeType: result.mimeType,
                        pageCount: result.pageCount || null,
                        durationMs: result.durationMs
                    }
                },
                [outBuffer]
            );
            return;
        }

        if (msg.type === "images-to-pdf") {
            const images = (msg.images || []).map((img) => ({
                name: img.name,
                bytes: new Uint8Array(img.bytes)
            }));
            const result = await imagesToPdf(images, msg.options || {});
            const outBuffer = result.bytes.buffer.slice(
                result.bytes.byteOffset,
                result.bytes.byteOffset + result.bytes.byteLength
            );
            self.postMessage(
                {
                    id: msg.id,
                    ok: true,
                    result: {
                        bytes: outBuffer,
                        mimeType: result.mimeType,
                        pageCount: result.pageCount,
                        durationMs: result.durationMs
                    }
                },
                [outBuffer]
            );
            return;
        }

        self.postMessage({
            id: msg.id,
            ok: false,
            error: {
                code: "InvalidRequest",
                userMessage: "Unknown document worker command.",
                userHint: null
            }
        });
    } catch (err) {
        self.postMessage({
            id: msg.id,
            ok: false,
            error: serializeError(err)
        });
    }
});
