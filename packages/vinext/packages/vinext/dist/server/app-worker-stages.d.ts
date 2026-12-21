import { CacheabilityManifest } from "./cacheability-manifest.js";
import { VinextResponseStageCacheability, VinextResponseStageDispatchOptions, VinextResponseStageTransport } from "./multi-stage.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { TrustedPrerenderState } from "./prerender-route-params.js";
//#region src/server/app-worker-stages.d.ts
export declare const APP_WORKER_RESPONSE_STAGE_PROTOCOL_VERSION = 13;
export declare const APP_METADATA_RESPONSE_STAGE_NO_MATCH_HEADER = "x-vinext-app-metadata-stage-no-match";
type AppPageParams = Record<string, string | string[]>;
type AppWorkerResponseStageEnvelope = {
  buildId: string | null;
  cacheability: VinextResponseStageCacheability;
  draftModeCookie: string | null;
  middlewareCookieOverlay: string | null;
  protocolVersion: typeof APP_WORKER_RESPONSE_STAGE_PROTOCOL_VERSION;
  /** Canonical public request origin used to partition and validate shared renders. */
  requestOrigin: string;
  scriptNonce: string | null;
};
type AppFullRequestWorkerResponseStageProps = AppWorkerResponseStageEnvelope & {
  kind: "app-full-request";
  /**
   * The public request is HEAD. It is dispatched as GET so a transport that
   * applies HEAD semantics cannot drop the static-file signal's body.
   */
  headRequest: boolean;
  prerenderDiscovery: boolean;
  staticFileSignalToken: string;
  trustedPrerenderState: TrustedPrerenderState | null;
};
export type AppMatchedWorkerResponseStageProps = AppWorkerResponseStageEnvelope & {
  kind: "app-page" | "app-route-handler";
  bypassInterceptionContextCache: boolean;
  /** Origin-cache pathname; differs from cleanPathname after an internal rewrite. */
  cachePathname: string;
  canUseCanonicalLoadingShell: boolean;
  canonicalPathname: string;
  cleanPathname: string;
  forceDynamic?: boolean;
  interceptionContext: string | null;
  interceptionId: string | null;
  isRscRequest: boolean;
  matchKind: "interception" | "raw-request" | "request" | "resolved";
  mountedSlotsHeader: string | null;
  params: AppPageParams;
  resolvedUrl: string;
  routePattern: string;
  routePathname: string;
  renderMode: AppRscRenderMode;
};
type AppNotFoundWorkerResponseStageProps = AppWorkerResponseStageEnvelope & {
  kind: "app-not-found";
  canonicalPathname: string;
  cleanPathname: string;
  isRscRequest: boolean;
  mountedSlotsHeader: string | null;
  renderMode: AppRscRenderMode;
  resolvedUrl: string;
};
type AppMetadataWorkerResponseStageProps = AppWorkerResponseStageEnvelope & {
  kind: "app-metadata";
  canonicalPathname: string;
  cleanPathname: string;
  isRscRequest: boolean;
  mountedSlotsHeader: string | null;
  renderMode: AppRscRenderMode;
  resolvedUrl: string;
  routePathname: string;
};
export type HybridPagesWorkerResponseStageProps = AppWorkerResponseStageEnvelope & {
  kind: "hybrid-pages";
  allowRscDocumentFallback: boolean;
  appRouteMatch: {
    isDynamic: boolean;
    pattern: string;
  } | null;
  canonicalPathname: string;
  cleanPathname: string;
  isDataRequest: boolean;
  isRscRequest: boolean;
  matchKind: "dynamic" | "static";
  /** Complete response-header snapshot installed before request-time Pages user code runs. */
  preHandlerHeaders: Array<[string, string]> | null;
  resourceKind: "api" | "page";
  requestUrl: string;
  resolvedUrl: string;
  /**
   * The shared cache entry answers every host, as Next.js keys a static page
   * by its path, so a getInitialProps render of a page without
   * getStaticProps, which reads the request, is not stored.
   */
  sharedAcrossHosts: boolean;
};
export type AppWorkerResponseStageProps = AppFullRequestWorkerResponseStageProps | AppMatchedWorkerResponseStageProps | AppMetadataWorkerResponseStageProps | AppNotFoundWorkerResponseStageProps | HybridPagesWorkerResponseStageProps;
export type DispatchAppWorkerResponseStage = VinextResponseStageTransport<AppWorkerResponseStageProps>;
export type RenderAppWorkerResponseStageLocally = (request: Request, props: AppWorkerResponseStageProps) => Promise<Response>;
/** Normalize a shared App page HEAD request onto its method-invariant GET representation. */
export declare function prepareSharedAppPageDispatch(request: Request, cache: VinextResponseStageDispatchOptions["cache"]): Request;
type SharedAppCacheIdentity = NonNullable<VinextResponseStageDispatchOptions["cacheIdentity"]>;
/** App Router dispatches whose shared cache entry every host can reuse. */
export type SharedAppCacheIdentityProps = Exclude<AppWorkerResponseStageProps, {
  kind: "app-full-request" | "hybrid-pages";
}>;
/**
 * Build the cache identity of a shared App Router dispatch: the dispatched
 * request and props under the cache identity origin.
 */
export declare function createSharedAppCacheIdentity(request: Request, props: SharedAppCacheIdentityProps): SharedAppCacheIdentity;
/**
 * Build the query-free cache identity of a shared App page dispatch. The user
 * query leaves both the URL and `resolvedUrl`; an RSC request's validated
 * `_rsc` and the render mode stay because they select the representation. HTML identities also drop the RSC selector headers.
 */
export declare function createSharedAppPageCacheIdentity(request: Request, props: AppMatchedWorkerResponseStageProps): SharedAppCacheIdentity;
/**
 * Build the query-free cache identity of a shared Route Handler or metadata
 * route dispatch. Next.js keys a route handler by its pathname: the query and
 * the RSC selectors pick no representation of a handler's response, and a
 * handler that reads the request's URL or headers is dynamic, so admission
 * refuses its response. Keeping them in the identity would only let a client
 * store one entry per query or selector value. The method, path and route
 * props stay; the selector headers and the props derived from them leave.
 */
export declare function createSharedAppRouteCacheIdentity(request: Request, props: AppMatchedWorkerResponseStageProps | AppMetadataWorkerResponseStageProps): SharedAppCacheIdentity;
/**
 * Build the cache identity of a shared hybrid Pages page dispatch: the
 * dispatched request and props under `origin`, so every host that names it
 * shares one entry.
 */
export declare function createSharedHybridPagesCacheIdentity(request: Request, props: HybridPagesWorkerResponseStageProps, origin: string): SharedAppCacheIdentity;
/**
 * Drop the user query from an App page dispatch URL and its `resolvedUrl`,
 * keeping an RSC request's validated `_rsc`, the rule the query-free cache
 * identity uses.
 */
export declare function withoutAppPageDispatchQuery(requestUrl: string, props: AppMatchedWorkerResponseStageProps): {
  props: AppMatchedWorkerResponseStageProps;
  url: string;
};
/**
 * Whether the Workers Cache request-stage projection gives a shared App page
 * dispatch the `static-candidate` state, so its dispatch drops the user query.
 * It is decided from the inputs completed-response admission uses: the
 * header-canonicalized request's representation, the pathname after rewrites
 * and the matched route pattern.
 */
export declare function isStaticCandidateAppPageDispatch(projection: CacheabilityManifest, request: Request, props: AppMatchedWorkerResponseStageProps): boolean;
export declare function isAppWorkerResponseStageProps(value: unknown): value is AppWorkerResponseStageProps;
//#endregion