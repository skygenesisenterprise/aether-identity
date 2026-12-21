//#region src/server/static-file-signal.d.ts
export type StaticFileSignalContext = {
  headers: Headers | null;
  status: number | null;
};
/**
 * Create the only response shape that host runtimes may resolve as an asset.
 * `requestHeaders` are the request headers after middleware's overrides, which
 * the asset fetch uses in place of the original request's headers.
 */
export declare function createStaticFileSignal(pathname: string, context: StaticFileSignalContext, requestHeaders?: Headers | null): Response;
/** Whether this response was created by vinext's public-file router. */
export declare function isStaticFileSignal(response: Response): boolean;
/** Return the encoded asset pathname only for a framework-created signal. */
export declare function readStaticFileSignal(response: Response): string | null;
/** Return the post-middleware request headers a framework-created signal carries. */
export declare function readStaticFileSignalRequestHeaders(response: Response): Headers | null;
/**
 * Encode a framework-authenticated signal for a standards-only stage transport.
 * Post-middleware request headers travel in the body, which has no platform
 * size limit, rather than in a response header. Their marker header carries
 * the real status, since the body needs a status that allows one.
 */
export declare function serializeStaticFileSignalForTransport(response: Response, token: string): Response;
/** Restore and consume a signal returned by the trusted response-stage wrapper. */
export declare function restoreStaticFileSignalFromTransport(response: Response, token: string): Promise<Response>;
//#endregion