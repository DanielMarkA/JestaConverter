import { inspectSpreadsheet, convertSpreadsheet } from "./spreadsheet-core.mjs";
import { postResult, postFailure, postInvalidRequest } from "./worker-response.mjs";

/**
 * @typedef {import("./worker-response.mjs").FileRequest} SpreadsheetRequest
 * @typedef {ReturnType<typeof inspectSpreadsheet> | ReturnType<typeof convertSpreadsheet>} SpreadsheetResult
 */

self.postMessage({ type: "engine-status", status: "ready" });

self.addEventListener("message", (event) => {
    /** @type {SpreadsheetRequest | undefined} */
    const msg = event.data;
    if (!msg?.id) return;

    try {
        const bytes = new Uint8Array(msg.bytes);
        /** @type {SpreadsheetResult} */
        let result;
        switch (msg.type) {
            case "inspect":
                result = inspectSpreadsheet(bytes, msg.fileName, msg.options || {});
                break;
            case "convert":
                result = convertSpreadsheet(bytes, msg.fileName, msg.targetFormatId, msg.options || {});
                break;
            default:
                postInvalidRequest(msg.id, "spreadsheet");
                return;
        }
        postResult(msg.id, result);
    } catch (error) {
        postFailure(msg.id, error, "The spreadsheet could not be processed locally.",
            "Verify the file is a valid XLSX, CSV, TSV, or JSON spreadsheet.");
    }
});
