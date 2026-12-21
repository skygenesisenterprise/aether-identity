import { Writable } from "node:stream";
//#region src/server/node-response-signal.d.ts
export declare class ResponseAborted extends Error {
  readonly name = "ResponseAborted";
}
/**
 * Creates an AbortSignal tied to the closing of a ServerResponse.
 *
 * The incoming request cannot be used: once its body has been fully read the
 * readable side is done, so a later client disconnect fires nothing on it
 * (and its `close` event also fires on normal requests). If `finish` fires
 * first, `res.end()` completed and the following `close` is our own teardown;
 * if `close` fires first, the client disconnected before we finished.
 */
export declare function signalFromNodeResponse(response: Writable): AbortSignal;
//#endregion