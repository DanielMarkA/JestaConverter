import { inspectDocument, convertDocument, imagesToPdf } from "./document-core.mjs";
import { postResult, postFailure, postInvalidRequest } from "./worker-response.mjs";

/**
 * @typedef {import("./worker-response.mjs").FileRequest |
 *   {id: number, type: "images-to-pdf", images: {name: string, bytes: ArrayBuffer}[], options?: object}} DocumentRequest
 * @typedef {Awaited<ReturnType<typeof inspectDocument>> | Awaited<ReturnType<typeof convertDocument>> |
 *   Awaited<ReturnType<typeof imagesToPdf>>} DocumentResult
 */

self.postMessage({ type: "engine-status", status: "ready" });

self.addEventListener("message", async (event) => {
    /** @type {DocumentRequest | undefined} */
    const msg = event.data;
    if (!msg?.id) return;

    try {
        /** @type {DocumentResult} */
        let result;
        switch (msg.type) {
            case "inspect":
                result = await inspectDocument(new Uint8Array(msg.bytes), msg.fileName);
                break;
            case "convert":
                result = await convertDocument(new Uint8Array(msg.bytes), msg.fileName, msg.targetFormatId, msg.options || {});
                break;
            case "images-to-pdf":
                result = await imagesToPdf((msg.images || []).map(({ name, bytes }) => ({
                    name, bytes: new Uint8Array(bytes)
                })), msg.options || {});
                break;
            default:
                postInvalidRequest(msg.id, "document");
                return;
        }
        postResult(msg.id, result);
    } catch (error) {
        postFailure(msg.id, error, "The document could not be processed locally.",
            "Verify the file is a valid PDF, DOCX, Markdown, TXT, PNG, or JPEG file.");
    }
});
