import { NegotiatedEncoding } from "./accept-encoding.js";
import { IncomingMessage } from "node:http";
//#region src/server/response-compression.d.ts
/**
 * Whether a Content-Type is compressible, matching `compressible()`. This
 * covers `text/x-component` (RSC payloads) through the `text/` rule.
 */
export declare function isCompressibleContentType(contentType: string | null | undefined): boolean;
/** Whether a Cache-Control value forbids content codings (`no-transform`). */
export declare function hasNoTransform(cacheControl: string | null | undefined): boolean;
/** Responses whose known length is below this many bytes are sent uncompressed. */
export declare const COMPRESS_THRESHOLD = 1024;
export type ResponseCompressionHeaders = {
  contentType: string | null | undefined;
  cacheControl: string | null | undefined;
  contentEncoding: string | null | undefined;
  /**
   * Body length in bytes when it is known before the headers are written (a
   * Content-Length header, or a buffered or empty body). Undefined for
   * streamed bodies, which are compressed regardless of size.
   */
  contentLength: number | undefined;
};
export type ResponseCompression = {
  /** Whether the response must carry `Vary: Accept-Encoding`. */
  varyAcceptEncoding: boolean;
  /** The coding to apply. `identity` sends the body as is. */
  encoding: NegotiatedEncoding;
};
/**
 * Decide how to compress a response, in the middleware's order: the
 * Content-Type filter and `Cache-Control: no-transform` skip compression
 * without `Vary`; every other response gets `Vary: Accept-Encoding`, then is
 * sent uncompressed when it is under the size threshold, already encoded, or
 * a HEAD response, or when the client accepts no supported coding.
 *
 * Unlike the middleware, which offers only gzip and deflate, negotiation also
 * offers zstd and br (see negotiateEncoding).
 */
export declare function resolveResponseCompression(req: IncomingMessage, compress: boolean, headers: ResponseCompressionHeaders): ResponseCompression;
/** Parse a Content-Length header value the way the middleware compares it. */
export declare function parseContentLengthHeader(value: string | null | undefined): number | undefined;
//#endregion