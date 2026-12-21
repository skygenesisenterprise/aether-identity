import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
//#region src/server/app-page-response.d.ts
export type AppPageMiddlewareContext = {
  headers: Headers | null;
  status: number | null;
};
export type AppPageResponseTiming = {
  compileEnd?: number;
  handlerStart: number;
  renderEnd?: number;
  responseKind: "html" | "rsc";
};
type AppPageResponsePolicy = {
  cacheControl?: string;
  cacheState?: "MISS" | "STATIC";
};
type AppPagePrerenderCacheLife = {
  expire?: number;
  revalidate?: number;
  /** Client-router dimension — see `resolveClientStaleTimeSeconds`. */
  stale?: number;
};
type ResolveAppPageResponsePolicyBaseOptions = {
  isDraftMode: boolean;
  isDynamicError: boolean;
  isForceDynamic: boolean;
  isForceStatic: boolean;
  isProduction: boolean;
  /**
   * `false` for routes Next.js classifies as dynamic (ƒ). Their responses are
   * never cached, whatever their revalidate.
   */
  isStaticEligible: boolean;
  expireSeconds?: number;
  revalidateSeconds: number | null;
};
type ResolveAppPageRscResponsePolicyOptions = {
  dynamicUsedDuringBuild: boolean;
} & ResolveAppPageResponsePolicyBaseOptions;
type ResolveAppPageHtmlResponsePolicyOptions = {
  dynamicUsedDuringRender: boolean;
  isProgressiveActionRender?: boolean;
  hasScriptNonce: boolean;
} & ResolveAppPageResponsePolicyBaseOptions;
type AppPageHtmlResponsePolicy = {
  shouldWriteToCache: boolean;
} & AppPageResponsePolicy;
type BuildAppPageRscResponseOptions = {
  cacheTags?: readonly string[];
  dynamicStaleTimeSeconds?: number;
  /** The render is being captured for a cache write but streams before its cacheLife resolves. */
  staleTimePending?: boolean;
  isEdgeRuntime?: boolean;
  middlewareContext: AppPageMiddlewareContext;
  mountedSlotsHeader?: string | null;
  params?: Record<string, unknown>;
  policy: AppPageResponsePolicy;
  renderedPathAndSearch?: string | null;
  requestCacheLife?: AppPagePrerenderCacheLife | null;
  timing?: AppPageResponseTiming;
};
type BuildAppPageHtmlResponseOptions = {
  cacheTags?: readonly string[];
  draftCookie?: string | null;
  /** Combined preload `Link` header value (React hints + font preloads), already capped. */
  linkHeader?: string;
  isEdgeRuntime?: boolean;
  middlewareContext: AppPageMiddlewareContext;
  policy: AppPageResponsePolicy;
  requestCacheLife?: AppPagePrerenderCacheLife | null;
  timing?: AppPageResponseTiming;
};
/**
 * Only ever set from a *completed* render's cacheLife (cache replay,
 * prerender seed, or a layout probe's early redirect) — `use cache` scopes
 * keep resolving after headers commit, so a streaming response can never
 * carry it.
 */
export declare function applyClientStaleTimeHeader(headers: Headers, staleTimeSeconds: number | undefined): void;
/**
 * Next.js sends `private, no-cache, no-store, max-age=0, must-revalidate` for
 * an App page response it knows is dynamic. Dev responses never cache, so they
 * keep vinext's dev `no-store` header.
 */
export declare function resolveUncacheableCacheControl(isProduction: boolean): string;
export declare function resolveAppPageRscResponsePolicy(options: ResolveAppPageRscResponsePolicyOptions): AppPageResponsePolicy;
export declare function resolveAppPageHtmlResponsePolicy(options: ResolveAppPageHtmlResponsePolicyOptions): AppPageHtmlResponsePolicy;
/**
 * Mirror Next.js' edge-runtime marker (set in edge-ssr-app.ts). Only routes
 * whose resolved segment config is `runtime = "edge"` should advertise it —
 * nodejs-runtime routes must not, otherwise downstream consumers can't tell
 * the configured runtime from the response. Centralized so every response
 * construction site can opt in without re-deriving the header name.
 */
export declare function applyEdgeRuntimeHeader(headers: Headers, isEdgeRuntime: boolean | undefined): void;
export declare function buildAppPageRscResponse(body: ReadableStream, options: BuildAppPageRscResponseOptions): Response;
export declare function buildAppPageHtmlResponse(body: ReadableStream, options: BuildAppPageHtmlResponseOptions): Response;
//#endregion
export { mergeMiddlewareResponseHeaders };