import { inspectSpreadsheet, convertSpreadsheet } from "./spreadsheet-core.mjs";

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
        userMessage: (err && err.message) || "The spreadsheet could not be processed locally.",
        userHint: "Verify the file is a valid XLSX, CSV, TSV, or JSON spreadsheet."
    };
}

self.postMessage({ type: "engine-status", status: "ready" });

self.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || !msg.id) {
        return;
    }

    try {
        const bytes = new Uint8Array(msg.bytes);

        if (msg.type === "inspect") {
            const result = inspectSpreadsheet(bytes, msg.fileName, msg.options || {});
            self.postMessage({ id: msg.id, ok: true, result });
            return;
        }

        if (msg.type === "convert") {
            const result = convertSpreadsheet(bytes, msg.fileName, msg.targetFormatId, msg.options || {});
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
                        rowCount: result.rowCount,
                        columnCount: result.columnCount,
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
                userMessage: "Unknown worker command.",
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
