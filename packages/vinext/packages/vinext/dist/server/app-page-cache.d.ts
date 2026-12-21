import { RenderObservation } from "./cache-proof.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { CacheControlMetadata, CachedAppPageValue } from "../shims/cache-handler.js";
import { AppPageCacheSetter, ISRCacheEntry } from "./isr-cache.js";
import { finalizeAppPageHtmlCacheResponse, finalizeAppPageRscCacheResponse, scheduleAppPageRscCacheWrite } from "./app-page-cache-finalizer.js";
//#region src/server/app-page-cache.d.ts
type AppPageDebugLogger = (event: string, detail: string) => void;
type AppPageCacheGetter = (key: string) => Promise<ISRCacheEntry | null>;
type AppPageBackgroundRegenerator = (key: string, renderFn: () => Promise<void>) => void;
type AppPageRscCacheKeyBuilder = (pathname: string, mountedSlotsHeader?: string | null, renderMode?: AppRscRenderMode, interceptionContext?: string | null, interceptionId?: string | null) => string;
export type AppPageCacheOutcomeMetric = Readonly<{
  artifact: "html" | "rsc";
  /**
   * Internal cache lookup key for debugging and tests. Runtime telemetry sinks should hash or
   * redact this value before export to avoid high-cardinality or user-derived labels.
   */
  cacheKey: string;
  outcome: "hit" | "miss" | "stale";
  reason: "empty-entry" | "expired" | "no-entry" | "non-app-page-entry" | "query-variant-unproven" | "read-error" | "served" | "stale-empty-entry";
}>;
type AppPageCacheOutcomeRecorder = (metric: AppPageCacheOutcomeMetric) => void;
type AppPageCacheRenderResult = {
  cacheControl?: CacheControlMetadata;
  /** Response headers stored with both entries, such as a redirect's `location`. */
  headers?: Record<string, string>;
  html: string;
  htmlRenderObservation: RenderObservation;
  linkHeader?: string;
  rscData: ArrayBuffer;
  rscRenderObservation: RenderObservation;
  /** The status of a render whose shell ended in a special error. */
  status?: number;
  /**
   * The route-level revalidate of the route this render regenerated, or null
   * when it has none and the render's cacheLife sets it. Undefined keeps the
   * matched route's read seed, as when the render regenerated that route.
   */
  revalidateSeconds?: number | null;
  tags: string[];
  usedDynamicApi: boolean;
};
type BuildAppPageCachedResponseOptions = {
  cacheControl?: CacheControlMetadata;
  cacheState: "HIT" | "STALE";
  expireSeconds?: number;
  isEdgeRuntime?: boolean;
  isRoutePPREnabled?: boolean;
  isRscRequest: boolean;
  middlewareHeaders?: Headers | null;
  middlewareStatus?: number | null;
  mountedSlotsHeader?: string | null;
  /** The current request's route params, which the client reads on RSC responses. */
  params?: Record<string, string | string[]>;
  /** The current request's path and query, which the client reads on RSC responses. */
  renderedPathAndSearch?: string | null;
  revalidateSeconds: number;
};
type ReadAppPageCacheResponseOptions = {
  cleanPathname: string;
  clearRequestContext: () => void;
  isEdgeRuntime?: boolean;
  isRoutePPREnabled?: boolean;
  isRscRequest: boolean;
  isrDebug?: AppPageDebugLogger;
  isrGet: AppPageCacheGetter;
  isrHtmlKey: (pathname: string) => string;
  isrRscKey: AppPageRscCacheKeyBuilder;
  isrSet: AppPageCacheSetter;
  interceptionContext?: string | null;
  interceptionId?: string | null;
  hasRequestSearchParams?: boolean;
  middlewareHeaders?: Headers | null;
  middlewareStatus?: number | null;
  mountedSlotsHeader?: string | null;
  /**
   * Resolves the current request's route params for a cached RSC response.
   * Called only once an entry can answer the request, since resolving them
   * may load route modules.
   */
  resolveParams?: () => Promise<Record<string, string | string[]>>;
  recordCacheOutcome?: AppPageCacheOutcomeRecorder;
  renderedPathAndSearch?: string | null;
  renderMode?: AppRscRenderMode;
  expireSeconds?: number;
  revalidateSeconds: number;
  /**
   * Whether this is an RSC request Next.js renders dynamically under PPR (one
   * that is not a prefetch, for a path not generated at build time), and so
   * never regenerates the page's document.
   */
  isDynamicRscRequest?: boolean;
  /**
   * Renders the page for its cache entries. `renderDocument` asks for the
   * document as an HTML request renders it, to be stored beside the RSC payload.
   */
  renderFreshPageForCache: (options: {
    renderDocument: boolean;
  }) => Promise<AppPageCacheRenderResult>;
  scheduleBackgroundRegeneration: AppPageBackgroundRegenerator;
};
type ReadAppPageFallbackShellCacheResponseOptions = {
  clearRequestContext: () => void;
  expireSeconds?: number;
  fallbackPathname: string;
  isEdgeRuntime?: boolean;
  isrDebug?: AppPageDebugLogger;
  isrGet: AppPageCacheGetter;
  isrFallbackShellHtmlKey: (pathname: string) => string;
  middlewareHeaders?: Headers | null;
  middlewareStatus?: number | null;
  revalidateSeconds: number;
  rewriteHtml: (html: string) => string;
};
export declare function buildAppPageCacheTags(pathname: string, extraTags: readonly string[]): string[];
export declare function buildAppRouteCacheTags(pathname: string, extraTags: readonly string[], routeSegments: readonly string[]): string[];
export declare function buildAppPageCachedResponse(cachedValue: CachedAppPageValue, options: BuildAppPageCachedResponseOptions): Response | null;
export declare function readAppPageCacheResponse(options: ReadAppPageCacheResponseOptions): Promise<Response | null>;
export declare function readAppPageFallbackShellCacheResponse(options: ReadAppPageFallbackShellCacheResponseOptions): Promise<Response | null>;
//#endregion
export { finalizeAppPageHtmlCacheResponse, finalizeAppPageRscCacheResponse, scheduleAppPageRscCacheWrite };