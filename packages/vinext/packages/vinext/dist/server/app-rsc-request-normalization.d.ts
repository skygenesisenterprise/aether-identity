import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { normalizeMountedSlotsHeader } from "./app-mounted-slots-header.js";
//#region src/server/app-rsc-request-normalization.d.ts
export type NormalizedRscRequest = {
  /** Parsed URL. Callers may mutate `url.search` after middleware runs. */
  url: URL;
  /** Normalized pathname with basePath stripped. Used for all internal routing. */
  pathname: string;
  /** Original encoded request pathname with basePath stripped. */
  requestPathname: string;
  /** True when the request selects the RSC payload with `RSC: 1`. */
  isRscRequest: boolean;
  /** Sanitized X-Vinext-Interception-Context header (null bytes stripped). null when absent. */
  interceptionContextHeader: string | null;
  /** Exact graph-owned interception identity for supplemental slot refreshes. */
  interceptionIdHeader: string | null;
  /** Normalized x-vinext-mounted-slots header (deduplicated, sorted). null when absent or blank. */
  mountedSlotsHeader: string | null;
  /** Semantic RSC payload mode. HTML requests always normalize to "navigation". */
  renderMode: AppRscRenderMode;
  /** Whether the incoming pathname included the configured basePath. */
  hadBasePath: boolean;
};
/**
 * Normalize an App Router RSC request.
 *
 * Performs all security-sensitive and compatibility-sensitive preprocessing before
 * route matching. The ordering of steps is security-critical — changing it introduces
 * vulnerabilities:
 *
 *   1. Parse URL
 *   2. Protocol-relative URL guard — on the raw pathname, BEFORE normalizePath collapses
 *      `//` to `/`. Literal repeated slashes / backslashes get Next.js's 308 to the
 *      collapsed path; encoded leading `%2F` / `%5C` get a 404. If the guard ran after
 *      normalization, `//evil.com` → `/evil.com`
 *      would bypass the check and reach the trailing-slash redirector, which echoes the
 *      path into a `Location` header that browsers interpret as protocol-relative.
 *   3. Strict percent-decode each segment — throws on malformed sequences (→ 400). Must
 *      run before basePath check so %2F-encoded slashes cannot create fake basePath prefixes.
 *   4. Collapse double-slashes, resolve `.` and `..` segments (normalizePath)
 *   5. basePath check + strip — 404 when pathname lacks the basePath prefix.
 *      `/__vinext/` bypasses this for internal prerender endpoints.
 *   6. RSC detection: `RSC: 1`, as in Next.js. A `.rsc` suffix is an ordinary
 *      part of the pathname. The internal `_rsc` cache-busting query is
 *      validated separately so full-route Flight responses do not share the
 *      canonical HTML URL in caches that ignore Vary.
 *   7. Sanitize X-Vinext-Interception-Context — strip null bytes (header injection)
 *   8. Normalize x-vinext-mounted-slots — dedup and sort for canonical cache keys
 *   9. Read semantic render mode for refresh/action payload rendering
 *
 * @returns A 400 or 404 Response for invalid or out-of-scope inputs,
 *          or a NormalizedRscRequest for valid requests.
 */
export declare function normalizeRscRequest(request: Request, basePath: string, allowOutsideBasePath?: boolean, assetPrefix?: string): Response | NormalizedRscRequest;
//#endregion
export { normalizeMountedSlotsHeader };