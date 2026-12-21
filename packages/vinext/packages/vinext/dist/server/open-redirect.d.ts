//#region src/server/open-redirect.d.ts
/**
 * Returns true if a request pathname looks like a protocol-relative open
 * redirect, in either literal or percent-encoded form.
 *
 * A pathname is considered "open redirect shaped" when its first segment,
 * after decoding backslashes and encoded delimiters, would cause a browser
 * to resolve a `Location` containing the pathname as protocol-relative.
 */
export declare function isOpenRedirectShaped(rawPathname: string): boolean;
/**
 * What a request entry answers for a raw path containing a backslash or a
 * repeated slash: Next.js's 308, or a 404 when the collapsed path would still
 * be open-redirect shaped or the raw target is not origin-form.
 */
export type RepeatedSlashRedirect = {
  status: 308;
  location: string;
} | {
  status: 404;
};
/**
 * Returns Next.js's redirect for a raw request path containing a backslash or
 * a repeated slash, or `null` when the path needs no change.
 *
 * Ported from Next.js's request entry (`base-server.ts` / `resolve-routes.ts`,
 * via `normalizeRepeatedSlashes` in `shared/lib/utils.ts`): backslashes in the
 * path become `/`, runs of slashes collapse to one and the query is kept.
 * `next start` then builds the Location with `url.format(parseUrl(...))` in
 * `router-server.ts`, so the result is serialized through a WHATWG URL here
 * too (`/a/%2e%2e//b` → `/b`, `?q="x"` → `?q=%22x%22`, as observed). It runs
 * before basePath handling, so `//` → `/`, `/docs//` → `/docs/` and
 * `//evil.com` → `/evil.com`. Percent-encoded `%2F`/`%5C` are not touched and
 * keep falling through to `isOpenRedirectShaped` (404), as in Next.js.
 *
 * The Location is always same-origin. A collapsed path that still starts
 * with an encoded slash or backslash (`//%2Fevil.com`, `/.//%2Fevil.com`) is
 * never echoed into a Location or routed: it gets a 404 instead.
 *
 * A raw Node request target that is not origin-form (`GET http://evil.example/x`,
 * which Node's parser accepts, or `OPTIONS *`) also gets a 404. Next.js never
 * routes these either: it 308s absolute-form targets to their own URL (the
 * `//` after the scheme trips the same check) and 500s `OPTIONS *`. Routing
 * them would let the request line choose the origin of `request.url` that
 * middleware and handlers see, bypassing the Host trust policy. Request-based
 * entries pass a pathname. Where srvx builds `request.url` from the raw target
 * (Nitro's Node server), `isSrvxAbsoluteFormTarget` 404s these instead.
 *
 * @param rawUrl - The raw request target: pathname plus optional `?query`
 */
export declare function getRepeatedSlashRedirect(rawUrl: string): RepeatedSlashRedirect | null;
/**
 * Build the Response for a raw request path containing a backslash or a
 * repeated slash, or a non-origin-form target. See `getRepeatedSlashRedirect`.
 */
export declare function repeatedSlashRedirectResponse(rawUrl: string): Response | null;
/**
 * Node `ServerResponse` counterpart of `repeatedSlashRedirectResponse`, for
 * entries that see the raw request target (dev and `vinext start`). Returns
 * true when a response was sent.
 */
export declare function sendRepeatedSlashRedirect(rawUrl: string, res: {
  writeHead(status: number, headers?: Record<string, string>): unknown;
  end(body: string): unknown;
}): boolean;
//#endregion