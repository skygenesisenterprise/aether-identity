import { CdnCacheableHeaderInput, isNonCacheableCacheControl } from "../shims/cdn-cache.js";
//#region src/server/cache-control.d.ts
export declare const NEVER_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";
/** The policy Next.js sends on every Server Action response. */
export declare const SERVER_ACTION_CACHE_CONTROL = "no-cache, no-store, max-age=0, must-revalidate";
export declare const BROWSER_REVALIDATE_CACHE_CONTROL = "public, max-age=0, must-revalidate";
export declare const STATIC_CACHE_CONTROL = "s-maxage=31536000, stale-while-revalidate";
export declare const NO_STORE_CACHE_CONTROL = "no-store, must-revalidate";
export declare function shouldUseNextDeployCacheControl(): boolean;
/**
 * Whether an existing response explicitly opted out of storage. Adapters may
 * inspect the provider-specific policy headers they own; the generic fallback
 * only understands the framework-owned `Cache-Control` header.
 */
export declare function hasExplicitNonCacheableResponsePolicy(headers: Headers, baseline?: Headers): boolean;
/** Whether a response header controls core or the active CDN adapter. */
export declare function isCdnResponsePolicyHeader(name: string): boolean;
/** Whether a response declares any core- or adapter-owned cache policy. */
export declare function hasCdnResponsePolicy(headers: Headers): boolean;
/** Read the effective shared-cache policy without interpreting provider headers in core. */
export declare function readCdnResponseCacheControl(headers: Headers | undefined): string | null;
/** Name the lowercased policy header whose value `readCdnResponseCacheControl` read. */
export declare function readCdnResponsePolicyHeaderName(headers: Headers): string | null;
/** Ask the active adapter whether one policy header explicitly disables storage. */
export declare function isNonCacheableCdnResponsePolicy(name: string, value: string): boolean;
/** Capture only cache-policy provenance from an outer composition stage. */
export declare function captureCdnResponsePolicyHeaders(headers: Headers): Headers;
/** Capture policy values that were added above an already-transported baseline. */
export declare function captureCdnResponsePolicyOverrides(headers: Headers, baseline: Headers): Headers;
/** Delegate provider-specific request routing validation to the CDN adapter. */
export declare function validateCdnRequest(request: Request): Promise<Response | null>;
/**
 * Route a cacheable response's headers through the active CDN cache adapter and
 * apply the result to `headers`. The default adapter yields a single
 * `Cache-Control` identical to `input.cacheControl` (no behavior change); edge
 * adapters may instead emit provider-specific cache and invalidation headers.
 *
 * The adapter owns its provider-specific output: returning a value sets it,
 * while returning `null` removes it. Core only clears the generic header it
 * owns before applying that map.
 */
export declare function applyCdnResponseHeaders(headers: Headers, input: CdnCacheableHeaderInput): void;
/**
 * Reconcile request-stage policy composed above a reusable response artifact.
 * A newly applied private policy must clear any cacheable provider headers that
 * belonged to the inner artifact before the final response leaves the gateway.
 * `outerPolicyHeaders` contains only policy set by the uncached request stage,
 * so an identical inner value cannot hide explicit outer provenance.
 */
export declare function reconcileCdnResponseHeadersAfterOuterPolicy(headers: Headers, outerPolicyHeaders: Headers): void;
/** Apply adapter-owned build identity to an HTML or RSC page response. */
export declare function applyCdnResponseIdentityHeaders(response: Response, request: Request): Response;
/** Apply adapter-owned build identity to an already-classified response. */
export declare function applyCdnResponseBuildIdentityHeaders(response: Response): Response;
/**
 * Matches Next.js's `getCacheControlHeader` stale window semantics while
 * preserving vinext's legacy unbounded SWR header when no expire ceiling is
 * available yet.
 *
 * Next.js source:
 * https://github.com/vercel/next.js/blob/canary/packages/next/src/server/lib/cache-control.ts
 */
export declare function buildRevalidateCacheControl(revalidateSeconds: number | false, expireSeconds?: number): string;
/**
 * Builds Cache-Control for ISR cache reads. HIT responses and STALE responses
 * with stored expire metadata use the same route policy because Next.js derives
 * this header from cache-control metadata, not from the cache hit/stale state.
 * STALE entries without expire metadata keep vinext's legacy `s-maxage=0`
 * fallback so older cache entries are not treated as newly fresh downstream.
 */
export declare function buildCachedRevalidateCacheControl(cacheState: "HIT" | "STALE", revalidateSeconds: number | false, expireSeconds?: number): string;
//#endregion
export { isNonCacheableCacheControl };