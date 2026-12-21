//#region src/utils/middleware-request-headers.d.ts
type MiddlewareHeaderValue = string | string[];
type MiddlewareHeaderSource = Headers | Record<string, MiddlewareHeaderValue>;
/**
 * Return truthy forwarded values that Next.js does not consume through the
 * override list. Its subsequent generic middleware-header merge exposes these
 * under their literal protocol-header names on both the request and response.
 */
export declare function getUnconsumedMiddlewareRequestHeaders(source: MiddlewareHeaderSource): Map<string, string>;
/**
 * `baseHeaders` with only Next.js's generic merge of ordinary middleware
 * response headers applied, without the request-header protocol.
 */
export declare function applyMiddlewareResponseHeadersToRequest(baseHeaders: Headers, middlewareHeaders: MiddlewareHeaderSource): Headers;
/**
 * Whether middleware changed the headers seen by downstream application code
 * through its request-header protocol. Ordinary response headers are copied to
 * the request as well, but like a client's own headers they do not opt a
 * render out of the shared response stage.
 */
export declare function hasMiddlewareRequestHeaderOverrides(source: MiddlewareHeaderSource | null): boolean;
export declare function encodeMiddlewareRequestHeaders(targetHeaders: Headers, requestHeaders: Headers): void;
/**
 * A non-empty `x-middleware-override-headers` value lists the complete
 * post-middleware header set, so any name absent from it was deleted by
 * middleware. Never re-add absent headers from the base request — that would
 * resurrect credentials the app explicitly stripped before an external
 * rewrite. Next.js treats the empty value emitted for `new Headers()` as no
 * override. Any unconsumed `x-middleware-request-*` values and every other
 * truthy middleware response header are subsequently copied to the request
 * under their literal names, replacing values the client sent.
 */
export declare function buildRequestHeadersFromMiddlewareResponse(baseHeaders: Headers, middlewareHeaders: MiddlewareHeaderSource): Headers | null;
export declare function shouldKeepMiddlewareHeader(key: string): boolean;
//#endregion