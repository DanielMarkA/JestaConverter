/**
 * @typedef {{id: number, type: "inspect" | "convert", bytes: ArrayBuffer,
 *   fileName: string, targetFormatId?: string, options?: object, mediaMode?: "audio" | "video"}} FileRequest
 * @typedef {{id: number, ok: true, result: object} |
 *   {id: number, ok: false, error: {code: string, userMessage: string, userHint: string | null}}} WorkerResponse
 */

/** Post metadata, or transfer the exact byte range of a conversion result. */
export function postResult(id, result) {
    if (!(result.bytes instanceof Uint8Array)) {
        self.postMessage({ id, ok: true, result });
        return;
    }
    const view = result.bytes;
    const bytes = view.byteOffset === 0 && view.byteLength === view.buffer.byteLength
        ? view.buffer
        : view.slice().buffer;
    self.postMessage({ id, ok: true, result: { ...result, bytes } }, [bytes]);
}

export function postFailure(id, error, fallbackMessage, fallbackHint) {
    const structured = error?.code && error?.userMessage;
    self.postMessage({
        id,
        ok: false,
        error: structured
            ? { code: error.code, userMessage: error.userMessage, userHint: error.userHint || null }
            : { code: "ConversionFailed", userMessage: fallbackMessage, userHint: fallbackHint }
    });
}

export function postInvalidRequest(id, engine) {
    postFailure(id, { code: "InvalidRequest", userMessage: `Unknown ${engine} worker command.` });
}
