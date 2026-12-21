import { IncomingMessage } from "node:http";
import { Http2ServerRequest } from "node:http2";
//#region src/server/remove-request-headers.d.ts
/**
 * Remove headers from every view of a Node request.
 *
 * Node keeps each client header in req.rawHeaders as well as req.headers, and
 * srvx (plugin-rsc's dev request adapter) answers Headers reads from rawHeaders
 * once anything iterates them, so later handlers must not find a removed
 * header in either. On HTTP/1, Node builds req.headers and req.headersDistinct
 * lazily from rawHeaders and the header count it parsed, so both must exist
 * before rawHeaders gets shorter. HTTP/2 compatibility requests (Vite with
 * `server.https`) have no headersDistinct.
 */
export declare function removeRequestHeaders(req: IncomingMessage | Http2ServerRequest, names: ReadonlySet<string>): void;
//#endregion