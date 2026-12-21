import { NavigationContext } from "../shims/navigation-context-state.js";
import "../shims/navigation.js";
import { AppOutgoingElements } from "./app-elements-wire.js";
import "./app-elements.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { AppPageFontPreload } from "./app-page-execution.js";
import { AppPageMiddlewareContext } from "./app-page-response.js";
import { AppPageFallbackRouteHead, AppPagePreparedRouteHead } from "./app-page-head.js";
import { RootParams } from "../shims/root-params.js";
import { AppPageSsrHandler } from "./app-page-stream.js";
import { AppRenderErrorContextOverrides } from "./app-rsc-error-handler.js";
import { AppPageCacheSetter, ISRCacheEntry } from "./isr-cache.js";
import { PprFallbackShellState } from "../shims/ppr-fallback-shell.js";
import { FetchCacheMode } from "../shims/fetch-cache-state.js";
import "../shims/fetch-cache.js";
import { AppPagePprFallbackCacheShell } from "./app-ppr-fallback-shell.js";
import { WarmPprFallbackShellCachesOptions } from "./app-ppr-fallback-shell-render.js";
import { AppPageInterceptState, ValidateAppPageDynamicParamsOptions } from "./app-page-request.js";
import { ReactNode } from "react";
import { ReactFormState } from "react-dom/client";
//#region src/server/app-page-dispatch.d.ts
type AppPageParams = Record<string, string | string[]>;
type AppPageElement = ReactNode | Readonly<Record<string, ReactNode>>;
export type AppPageRenderableElement = ReactNode | AppOutgoingElements;
export type AppPageBoundaryOnError = (error: unknown, requestInfo: unknown, errorContext: unknown) => unknown;
type AppPageDebugLogger = (event: string, detail: string) => void;
type AppPageCacheGetter = (key: string) => Promise<ISRCacheEntry | null>;
type AppPageBackgroundRegenerationErrorContext = {
  routerKind: "App Router";
  routePath: string;
  routeType: "render";
  shouldReport?: (error: unknown) => boolean;
};
type AppPageBackgroundRegenerator = (key: string, renderFn: () => Promise<void>, errorContext?: AppPageBackgroundRegenerationErrorContext) => void;
type AppPageDispatchIntercept<TPage = unknown> = {
  interceptionId?: string | null;
  interceptionGraphId?: string | null;
  interceptLayouts?: readonly unknown[] | null;
  interceptLayoutSegments?: readonly (readonly string[])[] | null;
  interceptBranchSegments?: readonly string[] | null;
  interceptLoadings?: readonly unknown[] | null;
  interceptLoadingTreePositions?: readonly number[] | null;
  interceptNotFoundBranchSegments?: readonly string[] | null;
  interceptNotFounds?: readonly unknown[] | null;
  interceptNotFoundTreePositions?: readonly number[] | null;
  notFound?: unknown;
  notFoundTreePosition?: number | null;
  interceptForbiddens?: readonly unknown[] | null;
  interceptForbiddenTreePositions?: readonly number[] | null;
  interceptUnauthorizeds?: readonly unknown[] | null;
  interceptUnauthorizedTreePositions?: readonly number[] | null;
  interceptErrors?: readonly unknown[] | null;
  interceptErrorTreePositions?: readonly number[] | null;
  matchedParams: AppPageParams;
  sourceMatchedParams?: AppPageParams;
  page: TPage;
  slotId?: string | null;
  slotKey: string;
  sourceRouteIndex: number;
  sourcePageSegments?: readonly string[] | null;
  targetPatternParts?: readonly string[];
  targetRouteGraphId?: string | null;
};
type AppPageDispatchInterceptOptions<TPage = unknown> = {
  interceptionId?: string | null;
  interceptGraphId?: string | null;
  interceptionContext: string | null;
  interceptLayouts?: readonly unknown[] | null;
  interceptLayoutSegments?: readonly (readonly string[])[] | null;
  interceptBranchSegments?: readonly string[] | null;
  interceptLoadings?: readonly unknown[] | null;
  interceptLoadingTreePositions?: readonly number[] | null;
  interceptNotFoundBranchSegments?: readonly string[] | null;
  interceptNotFound?: unknown;
  interceptNotFoundTreePosition?: number | null;
  interceptForbiddens?: readonly unknown[] | null;
  interceptForbiddenTreePositions?: readonly number[] | null;
  interceptUnauthorizeds?: readonly unknown[] | null;
  interceptUnauthorizedTreePositions?: readonly number[] | null;
  interceptErrors?: readonly unknown[] | null;
  interceptErrorTreePositions?: readonly number[] | null;
  interceptNotFounds?: readonly unknown[] | null;
  interceptNotFoundTreePositions?: readonly number[] | null;
  interceptPage: TPage;
  interceptParams: AppPageParams;
  interceptSlotId?: string | null;
  interceptSlotKey: string;
  interceptSourceMatchedUrl?: string | null;
  interceptSourcePageSegments?: readonly string[] | null;
  interceptTargetPatternParts?: readonly string[] | null;
  interceptTargetRouteGraphId?: string | null;
};
type AppPageModule = {
  default?: unknown;
  dynamic?: unknown;
  revalidate?: unknown;
};
type AppPageDispatchSlot = {
  configLayouts?: readonly (AppPageModule | null | undefined)[] | null;
  configLayoutTreePositions?: readonly number[] | null;
  default?: AppPageModule | null;
  layout?: AppPageModule | null;
  layoutIndex?: number;
  loading?: AppPageModule | null;
  loadings?: readonly (AppPageModule | null | undefined)[] | null;
  name?: string;
  ownerTreePosition?: number | null;
  page?: AppPageModule | null;
  routeSegments?: readonly string[] | null;
  slotPatternParts?: readonly string[] | null;
  slotParamNames?: readonly string[] | null;
};
export type AppPageDispatchRoute = {
  error?: AppPageModule | null;
  errors?: readonly (AppPageModule | null | undefined)[];
  forbidden?: AppPageModule | null;
  forbiddenTreePosition?: number | null;
  forbiddens?: readonly (AppPageModule | null | undefined)[];
  isDynamic: boolean;
  layouts: readonly AppPageModule[];
  layoutTreePositions?: readonly number[];
  loading?: AppPageModule | null;
  loadings?: readonly (AppPageModule | null | undefined)[];
  loadingTreePositions?: readonly number[];
  notFound?: AppPageModule | null;
  notFounds?: readonly (AppPageModule | null | undefined)[];
  params: readonly string[];
  pattern: string;
  routeSegments: readonly string[];
  segmentForbiddens?: readonly (AppPageModule | null | undefined)[];
  segmentForbiddenTreePositions?: readonly number[];
  segmentNotFounds?: readonly (AppPageModule | null | undefined)[];
  segmentNotFoundTreePositions?: readonly number[];
  segmentUnauthorizeds?: readonly (AppPageModule | null | undefined)[];
  segmentUnauthorizedTreePositions?: readonly number[];
  slots?: Readonly<Record<string, AppPageDispatchSlot>>;
  unauthorized?: AppPageModule | null;
  unauthorizedTreePosition?: number | null;
  unauthorizeds?: readonly (AppPageModule | null | undefined)[];
};
export type AppPagePprRuntime<TRoute extends AppPageDispatchRoute> = {
  beginFinalRender(state: AppPagePprState): void;
  getState(): AppPagePprState | null;
  run<T>(shell: NonNullable<DispatchAppPageOptions<TRoute>["pprFallbackShell"]>, fn: () => T): T;
  tryServe(options: DispatchAppPageOptions<TRoute>, currentRevalidateSeconds: number | null, isDraftMode: boolean, isForceStatic: boolean, isForceDynamic: boolean): Promise<Response | null>;
  warm(options: WarmPprFallbackShellCachesOptions): Promise<void>;
};
export type AppPagePprState = PprFallbackShellState;
export type DispatchAppPageOptions<TRoute extends AppPageDispatchRoute> = {
  /** Configured basePath (e.g. "/blog"). Used to prefix redirect Locations. */
  basePath?: string;
  /** Bypass shared RSC caches when the client-supplied interception context was not verified. */
  bypassInterceptionContextCache?: boolean;
  /**
   * Allow-list of OpenTelemetry propagation keys (from
   * `experimental.clientTraceMetadata`) to surface as `<meta>` tags in the
   * SSR head. Undefined or empty disables emission entirely.
   */
  clientTraceMetadata?: readonly string[];
  /**
   * Maximum total length (in characters) of the preload `Link` header emitted
   * during SSR. `0` disables emission. From `reactMaxHeadersLength` in
   * `next.config`. Undefined falls back to the React default downstream.
   */
  reactMaxHeadersLength?: number;
  buildPageElement: (route: TRoute, params: AppPageParams, opts: AppPageDispatchInterceptOptions | undefined, searchParams: URLSearchParams, options?: {
    isForceStatic?: boolean;
    isUncacheableRender?: boolean;
    routeTreeOnlyPrefetchShell?: boolean;
    /** Layouts the navigating client holds, which the render may leave out. */
    mountedLayouts?: ReadonlySet<string> | null;
    observeMetadataSearchParamsAccess?: boolean;
    observePageSearchParamsAccess?: boolean;
    serveStreamingMetadata?: boolean;
    placeStreamedMetadataInHead?: boolean;
    /** Receives the route's head once the render starts resolving it. */
    onHeadPrepared?: (head: AppPagePreparedRouteHead) => void;
  }) => Promise<AppPageElement>;
  cleanPathname: string;
  displayPathname?: string;
  clearRequestContext: () => void;
  createRscOnErrorHandler: (pathname: string, routePath: string, overrides?: AppRenderErrorContextOverrides) => AppPageBoundaryOnError;
  draftModeSecret: string;
  dynamicConfig?: string;
  dynamicStaleTimeSeconds?: number;
  dynamicParamsConfig?: boolean;
  /**
   * Hydrate a source route's lazy page/route-handler modules before reading
   * `route.page` (e.g. for fetch-cache-mode resolution) on intercept and ISR
   * revalidation targets obtained via `getSourceRoute`. Idempotent.
   */
  ensureRouteLoaded?: (route: TRoute) => unknown;
  fetchCache?: FetchCacheMode | null;
  findIntercept: (pathname: string) => AppPageDispatchIntercept | null;
  /** This request's intercept, which dispatch resolves once before rendering. */
  interceptState?: AppPageInterceptState<TRoute, unknown>;
  formState?: ReactFormState | null;
  actionError?: unknown;
  actionFailed?: boolean;
  generateStaticParams?: ValidateAppPageDynamicParamsOptions["generateStaticParams"];
  getFontLinks: () => string[];
  getFontPreloads: () => AppPageFontPreload[];
  getFontStyles: () => string[];
  getNavigationContext: () => NavigationContext | null;
  getSourceRoute: (sourceRouteIndex: number) => TRoute | undefined;
  /**
   * Whether `generateStaticParams` is exported at or below the route's last
   * dynamic segment (`hasAppPageGenerateStaticParamsAtLastDynamicSegment`).
   */
  hasGenerateStaticParams: boolean;
  /** Whether any segment of the route exports `generateStaticParams`. */
  hasAnyGenerateStaticParams: boolean;
  hasPageDefaultExport: boolean;
  hasPageModule: boolean;
  handlerStart: number;
  htmlLimitedBots?: string;
  interceptionContext: string | null;
  isEdgeRuntime?: boolean;
  /**
   * Whether the route's loader tree resolves `runtime = "edge"` (or
   * `"experimental-edge"`), which disables static generation outside
   * `cacheComponents`. Every parallel branch merges at each node, as
   * in Next.js's Turbopack build (`collectAppPageStaticGenerationRuntimes`).
   */
  isStaticGenerationEdgeRuntime?: boolean;
  isProgressiveActionRender?: boolean;
  isProduction: boolean;
  isRscRequest: boolean;
  isrDebug?: AppPageDebugLogger;
  isrGet: AppPageCacheGetter;
  isrFallbackShellHtmlKey: (pathname: string) => string;
  isrHtmlKey: (pathname: string) => string;
  isrRscKey: (pathname: string, mountedSlotsHeader?: string | null, renderMode?: AppRscRenderMode, interceptionContext?: string | null, interceptionId?: string | null) => string;
  isrSet: AppPageCacheSetter;
  loadSsrHandler: () => Promise<AppPageSsrHandler>;
  middlewareContext: AppPageMiddlewareContext;
  mountedSlotsHeader?: string | null;
  params: AppPageParams;
  pprFallbackCacheShells?: readonly AppPagePprFallbackCacheShell[] | null;
  pprFallbackShell?: {
    fallbackParamNames: readonly string[];
    routePattern: string;
  };
  pprRuntime?: AppPagePprRuntime<TRoute>;
  /**
   * Set of concrete URL paths that were pre-rendered at build time for this
   * route. When the exact cache entry for a known pregenerated path is absent
   * (evicted, stale-empty, cold start, read error), the fallback shell must
   * NOT be served — the route is a valid generated route whose cache merely
   * has a transient gap. Falls through to a fresh render instead.
   */
  renderedConcreteUrlPaths?: ReadonlySet<string>;
  /**
   * Called on a dynamicParams = false miss. When it returns true, routing
   * resumes with the fallback rewrites, so the miss renders no 404.
   */
  resumeRoutingAfterMiss?: () => boolean;
  skipStaticParamsValidation?: boolean;
  staticParamsValidationParams?: AppPageParams;
  rootParams?: RootParams;
  probeLayoutAt: (layoutIndex: number) => unknown;
  expireSeconds?: number;
  renderErrorBoundaryPage: (error: unknown, errorOrigin?: "rsc" | "ssr") => Promise<Response | null>;
  renderHttpAccessFallbackPage: (statusCode: number, opts: {
    boundaryComponent?: unknown;
    boundaryModule?: AppPageModule | null;
    /** Boundary whose metadata the head uses, when not `boundaryModule`. */
    headBoundaryModule?: AppPageModule | null;
    /** Layouts whose metadata the head uses, when more than `layouts`. */
    headLayouts?: readonly AppPageModule[];
    intercept?: AppPageDispatchInterceptOptions | null;
    /** The document may be stored, so it must not carry the request's query. */
    isCacheCandidate?: boolean;
    layouts?: readonly AppPageModule[];
    matchedParams: AppPageParams;
    /** The route's render threw the signal, so the document keeps the route's head. */
    routeHead?: AppPageFallbackRouteHead;
    /** Render the root not-found as if no route matched, as Next.js routing does. */
    routeMiss?: boolean;
  }, middlewareContext: AppPageMiddlewareContext | null) => Promise<Response | null>;
  renderToReadableStream: (element: AppPageRenderableElement, options: {
    onError: AppPageBoundaryOnError;
    signal?: AbortSignal;
  }) => ReadableStream<Uint8Array>;
  prerenderToReadableStream?: (element: AppPageRenderableElement, options: {
    onError: AppPageBoundaryOnError;
    signal?: AbortSignal;
  }) => Promise<{
    prelude: ReadableStream<Uint8Array>;
  }>;
  request: Request;
  revalidateSeconds: number | null;
  renderedPathAndSearch?: string | null;
  resolveRouteFetchCacheMode?: (route: TRoute) => FetchCacheMode | null;
  resolveRouteRevalidateSeconds?: (route: TRoute) => number | null;
  resolveRouteDynamicConfig?: (route: TRoute) => string | null | undefined;
  /**
   * `isAppPageStaticEligible` for another route, from that route's own segment
   * config, `generateStaticParams`, dynamism and runtime. A direct intercepted
   * RSC response renders its source route, so it takes the source's
   * cacheability.
   */
  resolveRouteStaticEligible: (route: TRoute) => boolean;
  rootForbiddenModule?: AppPageModule | null;
  rootNotFoundModule?: AppPageModule | null;
  rootUnauthorizedModule?: AppPageModule | null;
  route: TRoute;
  runWithSuppressedHookWarning<T>(probe: () => Promise<T>): Promise<T>;
  scheduleBackgroundRegeneration: AppPageBackgroundRegenerator;
  scriptNonce?: string;
  searchParams: URLSearchParams;
  setNavigationContext: (context: {
    params: AppPageParams;
    pathname: string;
    searchParams: URLSearchParams;
  }) => void;
  renderMode?: AppRscRenderMode;
  /**
   * Render the document whole before its first byte, with streamed metadata in
   * `<head>`, as a background regeneration does. The adapter sets this for a
   * render no client is waiting on, such as its regeneration or a warm-up.
   */
  renderWholeDocument?: boolean;
};
export declare function shouldReadAppPageCache(options: {
  isProgressiveActionRender: boolean;
  isDraftMode: boolean;
  isForceDynamic: boolean;
  isProduction: boolean;
  isRscRequest: boolean;
  revalidateSeconds: number | null;
  scriptNonce?: string;
}): boolean;
export declare function hasSearchParams(searchParams: URLSearchParams | null | undefined): boolean;
export declare function dispatchAppPage<TRoute extends AppPageDispatchRoute>(options: DispatchAppPageOptions<TRoute>): Promise<Response>;
//#endregion