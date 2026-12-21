import { RenderObservation } from "./cache-proof.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { OnRequestErrorContext } from "./instrumentation.js";
import { PRERENDER_REVALIDATE_HEADER, PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER } from "../utils/protocol-headers.js";
import { normalizeMountedSlotsHeader } from "./app-mounted-slots-header.js";
import { CacheControlMetadata, CacheHandlerValue, CachedAppPageValue, CachedPagesValue, IncrementalCacheValue } from "../shims/cache-handler.js";
import { getRevalidateSecret, isOnDemandRevalidateRequest, isRevalidateSecret } from "./revalidation-request.js";
//#region src/server/isr-cache.d.ts
export type ISRCacheEntry = {
  value: CacheHandlerValue;
  isStale: boolean;
  /** The entry crossed its hard expire boundary and must not be served. */
  isExpired?: boolean;
};
/**
 * Get a cache entry with staleness information.
 *
 * Returns { value, isStale: false } for fresh entries,
 * { value, isStale: true } for stale-but-usable entries,
 * { value, isStale: true, isExpired: true } for entries that must be retained
 * as regeneration input but not served, or null for cache misses.
 */
export declare function isrGet(key: string): Promise<ISRCacheEntry | null>;
/**
 * Assemble cache-control metadata, omitting the dimensions the producing
 * render made no claim about. Shared by every ISR writer so `expire`/`stale`
 * are never invented from `revalidate`.
 */
export declare function isrCacheControl(revalidateSeconds: number | false, claims?: {
  expireSeconds?: number;
  staleSeconds?: number;
}): CacheControlMetadata;
/**
 * The route-level `expireTime` only bounds a finite revalidate. Like Next.js,
 * a `revalidate = false` entry keeps no expire of its own and stays until it
 * is invalidated; only a cacheLife expire can bound it.
 * https://github.com/vercel/next.js/blob/v16.2.7/packages/next/src/build/index.ts#L3035-L3058
 */
export declare function resolveRouteExpireSeconds(revalidateSeconds: number | false | null, expireSeconds: number | undefined): number | undefined;
/**
 * Write policy for one ISR entry: the cache metadata the producing render
 * resolved, plus the tags that can invalidate it. Routers differ only in which
 * `cacheControl` dimensions they populate — App pages carry the client-router
 * `stale` bound, Pages Router and route handlers do not.
 */
export type IsrWritePolicy = {
  cacheControl: CacheControlMetadata;
  tags?: string[];
};
/**
 * Store a value in the ISR cache under the given write policy.
 */
export declare function isrSet(key: string, data: IncrementalCacheValue | null, policy: IsrWritePolicy): Promise<void>;
export type AppPageCacheSetter = (key: string, data: CachedAppPageValue, policy: IsrWritePolicy) => Promise<void>;
export declare function isrSetPrerenderedAppPage(key: string, data: CachedAppPageValue, metadata: {
  expireSeconds?: number;
  revalidateSeconds?: number;
  /** Client reuse bound from the prerender's `cacheLife`. */
  staleSeconds?: number;
  /**
   * Implicit/path tags to attach to the seeded entry. Required so that
   * `revalidatePath()` (and `revalidateTag()`) can invalidate prerender-seeded
   * cache entries — without tags the entry is unreachable by tag-based
   * invalidation and remains stale until natural `revalidateAt` expiry.
   * See cloudflare/vinext#1486.
   */
  tags?: string[];
}): Promise<void>;
/** Coalesce same-key synchronous on-demand revalidations. */
export declare function coalesceOnDemandRevalidation<T>(key: string, renderFn: () => Promise<T>): Promise<T>;
/**
 * Coalesce same-key on-demand revalidations whose render answers with a
 * Response, or null for no match. Every caller gets its own copy of the one
 * render's response. `method` is the request method the response answers.
 */
export declare function coalesceOnDemandResponse<R extends Response | null>(key: string, method: string, renderFn: () => Promise<R>): Promise<R>;
/**
 * Trigger a background regeneration for a cache key.
 *
 * If a regeneration for this key is already in progress, this is a no-op.
 * The renderFn should produce the new cache value and call isrSet internally.
 *
 * On Cloudflare Workers the regeneration promise is registered with
 * `ctx.waitUntil()` via the ALS-backed ExecutionContext, keeping the isolate
 * alive until the regeneration completes even after the Response is returned.
 *
 * When `errorContext` is provided and the render function fails, the error
 * is reported via `reportRequestError` (instrumentation hook) with
 * `revalidateReason: "stale"`, unless `shouldReport` suppresses an error that
 * an inner render boundary already reported.
 */
export declare function triggerBackgroundRegeneration(key: string, renderFn: () => Promise<void>, errorContext?: {
  routerKind: OnRequestErrorContext["routerKind"];
  routePath: string;
  routeType: OnRequestErrorContext["routeType"];
  shouldReport?: (error: unknown) => boolean;
}): void;
/**
 * Build a CachedPagesValue for the Pages Router ISR cache.
 */
export declare function buildPagesCacheValue(html: string, pageData: object, status?: number): CachedPagesValue;
/**
 * Build a CachedAppPageValue for the App Router ISR cache.
 */
export declare function buildAppPageCacheValue(html: string, rscData?: ArrayBuffer, status?: number, renderObservation?: RenderObservation, headers?: CachedAppPageValue["headers"]): CachedAppPageValue;
/**
 * Compute an ISR cache key for a given router type and pathname.
 * Long pathnames are hashed to stay within KV key-length limits (512 bytes).
 */
export declare function isrCacheKey(router: string, pathname: string, buildId?: string): string;
/** Build and request time share the same locale-stripped Pages pathname identity. */
export declare function pagesIsrCacheKey(pathname: string, buildId?: string, i18nCacheVariant?: string | null): string;
/**
 * Compute an App Router ISR key for one cache artifact.
 *
 * App pages store HTML, RSC payloads, and route-handler responses separately.
 * The suffix mirrors Next.js's separate on-disk app artifacts while keeping the
 * Cloudflare KV key under its 512-byte limit for long pathnames.
 */
export declare function appIsrCacheKey(pathname: string, suffix: string, buildId?: string | undefined): string;
/**
 * Compute the ISR key for a PPR fallback shell artifact, such as the HTML for
 * `/en/[slug]`. Shells get their own namespace: a request for the literal path
 * `/en/%5Bslug%5D` decodes to the same pathname, and its render must not be
 * stored where every unknown `[slug]` reads its shell. The namespace is a
 * prefix of its own rather than a part after the build ID, which can contain
 * `:` and so could spell it.
 */
export declare function appIsrFallbackShellKey(pathname: string, suffix: "html" | "rsc", buildId?: string | undefined): string;
export declare function appIsrHtmlKey(pathname: string): string;
export declare function appIsrFallbackShellHtmlKey(pathname: string): string;
/**
 * Build the ISR cache key for an RSC payload.
 *
 * Variants are sequenced in order: `source:<hash>` (intercepted source context,
 * only when an interception context is present), `selector:<hash>` (a verified
 * supplemental interception edge), `slots:<hash>` (mounted parallel route slots),
 * and optionally `<render-mode-variant>` (for example,
 * `prefetch-loading-shell`). Existing cached entries under the old format will
 * become unreachable after deployment. This is acceptable because ISR entries
 * have TTLs and will be regenerated on the next request.
 */
export declare function appIsrRscKey(pathname: string, mountedSlotsHeader?: string | null, renderMode?: AppRscRenderMode, interceptionContext?: string | null, interceptionId?: string | null): string;
export declare function appIsrRouteKey(pathname: string): string;
//#endregion
export { PRERENDER_REVALIDATE_HEADER, PRERENDER_REVALIDATE_ONLY_GENERATED_HEADER, getRevalidateSecret, isOnDemandRevalidateRequest, isRevalidateSecret, normalizeMountedSlotsHeader };