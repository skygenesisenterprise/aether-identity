//#region src/server/middleware-response-headers.d.ts
export declare function mergeVaryHeader(target: Headers, value: string): void;
/**
 * Merge middleware response headers into a target Headers object.
 *
 * Set-Cookie and Vary are accumulated (append) since multiple sources can
 * contribute values. All other headers use set() so middleware owns singular
 * response headers like Cache-Control.
 */
export declare function mergeMiddlewareResponseHeaders(target: Headers, middlewareHeaders: Headers | null): void;
export type MiddlewareResponseMergeOptions = {
  /**
   * Keep the response's WWW-Authenticate and Proxy-Authenticate after
   * middleware's, as Next.js does for App route handlers. Pages API handlers
   * write to the Node response that already holds middleware's headers, so
   * their callers opt out.
   */
  appendResponseChallenges?: boolean;
};
/**
 * Merge middleware response headers onto an already-built response's headers.
 *
 * Next.js writes middleware response headers before the handler runs and then
 * appends the handler response's Set-Cookie, WWW-Authenticate and
 * Proxy-Authenticate values, so middleware values come first and the
 * response's own are kept. A handler's cookie for the same name (a logout
 * deletion or session rotation) is then the one the browser applies last.
 */
export declare function mergeMiddlewareResponseHeadersOntoResponse(target: Headers, middlewareHeaders: Headers | null, options?: MiddlewareResponseMergeOptions): void;
/**
 * Build the response for an external rewrite from the headers routing staged
 * before proxying.
 *
 * Next.js writes the staged config and middleware headers to its outgoing
 * response and then proxies, and the proxy sets each upstream header over
 * them. Its Set-Cookie patch keeps middleware's cookies ahead of the
 * upstream's, so an upstream cookie replaces a staged config cookie while
 * middleware's are kept. Without an upstream Set-Cookie the staged cookies
 * stay as they are.
 */
export declare function withExternalRewriteResponseHeaders(upstream: Response, staged: Headers, middlewareCookies: readonly string[]): Response;
//#endregion