import { VinextCacheabilityProbeMode } from "./multi-stage.js";
import { NextHeader, NextI18nConfig, NextRedirect, NextRewrite } from "../config/next-config.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { ImageConfig } from "./image-optimization.js";
import { ExecutionContextLike } from "../shims/request-context.js";
import { AppMiddlewareContext, ApplyAppMiddlewareResult } from "./app-middleware.js";
import { RootParams } from "../shims/root-params.js";
import { AppPagePprFallbackCacheShell } from "./app-ppr-fallback-shell.js";
import { AppPageNavigationParamSlot } from "./app-page-navigation-params.js";
import { PagesRouteDataKind } from "./pages-route-data-kind.js";
import { AppPrerenderRootParamNamesMap, AppPrerenderStaticParamsMap } from "./app-prerender-endpoints.js";
import { TrustedPrerenderState } from "./prerender-route-params.js";
import { AppRouteTreePrefetchRoute, PrefetchInliningConfig } from "./app-route-tree-prefetch.js";
import { DispatchAppWorkerResponseStage, RenderAppWorkerResponseStageLocally } from "./app-worker-stages.js";
import { ReactFormState } from "react-dom/client";
//#region src/server/app-rsc-handler.d.ts
type AppPageParams = Record<string, string | string[]>;
type StaticParamsMap = AppPrerenderStaticParamsMap;
type RootParamNamesMap = AppPrerenderRootParamNamesMap;
type AppRscMiddlewareContext = AppMiddlewareContext;
type RunAppMiddlewareOptions = {
  cleanPathname: string;
  context: AppRscMiddlewareContext;
  externalRewriteRequest: Request;
  hadBasePath: boolean;
  isDataRequest: boolean;
  middlewareRequest?: Request;
  request: Request;
  /** `shouldRestoreLocaleRootTrailingSlash` for the raw request pathname. */
  restoreLocaleRootTrailingSlash?: boolean;
  validateExternalRewriteRequest: () => Promise<Response | null>;
};
export type AppRscHandlerRoute = {
  __loadPage?: unknown;
  __loadRouteHandler?: unknown;
  canUseCanonicalLoadingShell?: boolean;
  forceDynamic?: boolean;
  isDynamic: boolean;
  layouts?: readonly unknown[];
  layoutTreePositions?: readonly number[];
  params?: readonly string[];
  page?: unknown;
  pattern: string;
  rootParamNames?: readonly string[];
  routeHandler?: unknown;
  routeSegments: readonly string[];
  slots?: Readonly<Record<string, NonNullable<AppRouteTreePrefetchRoute["slots"]>[string] & AppPageNavigationParamSlot>> | null;
};
type AppRscRouteMatch<TRoute> = {
  /**
   * For an interception match, the source route and params the interception
   * context names, when they differ from the rendered `route` and `params`:
   * a sibling intercept opened from a deeper source renders the intercepting
   * route itself, while the deeper source is what gets authorized.
   */
  authorizationParams?: AppPageParams;
  authorizationRoute?: TRoute;
  interceptionSourceIsConcrete?: boolean;
  params: AppPageParams;
  route: TRoute;
};
type DispatchMatchedPageOptions<TRoute> = {
  bypassInterceptionContextCache: boolean;
  cachePathname: string;
  cleanPathname: string;
  displayPathname: string;
  formState: ReactFormState | null;
  actionError?: unknown;
  actionFailed?: boolean;
  handlerStart: number;
  interceptionContext: string | null;
  interceptionId: string | null;
  interceptionPathname: string;
  isProgressiveActionRender: boolean;
  isRscRequest: boolean;
  middlewareContext: AppRscMiddlewareContext;
  mountedSlotsHeader: string | null;
  params: AppPageParams;
  pprFallbackCacheShells?: readonly {
    fallbackParamNames: readonly string[];
    params: AppPageParams;
    pathname: string;
  }[] | null;
  pprFallbackShell?: {
    fallbackParamNames: readonly string[];
    routePattern: string;
  };
  renderedConcreteUrlPaths?: ReadonlySet<string>;
  /**
   * Called on a dynamicParams = false miss. When it returns true, routing
   * resumes with the fallback rewrites, so the miss renders no 404.
   */
  resumeRoutingAfterMiss?: () => boolean;
  skipStaticParamsValidation?: boolean;
  staticParamsValidationParams?: AppPageParams;
  rootParams?: RootParams;
  request: Request;
  renderedPathAndSearch?: string | null;
  route: TRoute;
  scriptNonce?: string;
  searchParams: URLSearchParams;
  renderMode: AppRscRenderMode;
  /** Render the document whole before its first byte (a regeneration or warm-up). */
  renderWholeDocument?: boolean;
};
type DispatchMatchedRouteHandlerOptions<TRoute> = {
  /**
   * Legacy transported cache-bypass bit. Also covers request/cache route-identity
   * divergence so the response cannot be published under another route's key.
   */
  bypassInterceptionContextCache: boolean;
  cachePathname: string;
  cleanPathname: string;
  middlewareContext: AppRscMiddlewareContext;
  /**
   * `null` for non-dynamic routes. Mirrors Next.js' route handler context
   * shape: user code that does `params ? await params : null` resolves to
   * `null` for routes without dynamic segments. Dynamic routes receive the
   * matched params object.
   */
  params: AppPageParams | null;
  /** Render the not-found page Next.js serves for an unmatched URL. */
  renderNotFound: () => Promise<Response>;
  /**
   * Called on a dynamicParams = false miss. When it returns true, routing
   * resumes with the fallback rewrites, so the miss renders no 404.
   */
  resumeRoutingAfterMiss?: () => boolean;
  request: Request;
  route: TRoute;
  searchParams: URLSearchParams;
};
type HandleProgressiveActionRequestOptions<TRoute> = {
  actionId: string | null;
  cleanPathname: string;
  contentType: string;
  middlewareContext: AppRscMiddlewareContext;
  request: Request;
  routeMatch: AppRscRouteMatch<TRoute> | null;
};
/**
 * Side-effect headers captured during a progressive (no-JS) server action's
 * non-redirect execution. Forwarded onto the page render response so that
 * `cookies().set(...)` and revalidation kinds reach the browser. See
 * `app-server-action-execution.ts` and issue #1483 for the full rationale.
 */
type ProgressiveActionSideEffects = {
  pendingCookies: string[];
  draftCookie: string | null | undefined;
  /** Numeric revalidation kind: `0` (none), `1` (static+dynamic), etc. */
  revalidationKind: number;
};
type ProgressiveActionFormStateResult = ({
  formState: ReactFormState | null;
  kind: "form-state";
} & ProgressiveActionSideEffects) | ({
  actionError: unknown;
  actionFailed: true;
  formState: null;
  kind: "form-state";
} & ProgressiveActionSideEffects);
type HandleServerActionRequestOptions<TRoute> = {
  actionId: string | null;
  cleanPathname: string;
  contentType: string;
  interceptionContext: string | null;
  isRscRequest: boolean;
  middlewareContext: AppRscMiddlewareContext;
  mountedSlotsHeader: string | null;
  request: Request;
  scriptNonce?: string;
  routeMatch: AppRscRouteMatch<TRoute> | null;
  routePathname: string;
  dispatchRedirectTargetRequest: (request: Request) => Promise<Response>;
  sourceConfigHeaders: Headers | null;
  searchParams: URLSearchParams;
};
type RenderNotFoundOptions<TRoute> = {
  isRscRequest: boolean;
  matchedParams?: AppPageParams;
  middlewareContext: AppRscMiddlewareContext;
  request: Request;
  route: TRoute | null;
  scriptNonce?: string;
};
type RenderPagesFallbackOptions = {
  allowRscDocumentFallback?: boolean;
  appRouteMatch?: {
    route: {
      isDynamic: boolean;
      pattern: string;
    };
  } | null;
  dispatchPagesResponseStage?: (request: Request, resourceKind: "api" | "page", dataKind?: PagesRouteDataKind, hasRequestAwareDocument?: boolean, runsInitialProps?: boolean) => Promise<Response>;
  isDataRequest?: boolean;
  isRscRequest: boolean;
  initialResponseHeaders?: Headers;
  matchKind?: "dynamic" | "static";
  middlewareContext: AppRscMiddlewareContext;
  pathname?: string;
  pagesDataRequest?: Request | null;
  request: Request;
  /** The basePath `request.url` still carries, removed before the page renders. */
  requestBasePath?: string;
  /** The shared cache entry answers every host; a request-time render is not stored. */
  sharedAcrossHosts?: boolean;
  url: URL;
};
type NavigationContextValue = {
  params: AppPageParams;
  pathname: string;
  searchParams: URLSearchParams;
};
export type CreateAppRscHandlerOptions<TRoute extends AppRscHandlerRoute> = {
  assetPrefix?: string;
  basePath: string;
  buildId: string | null;
  /**
   * Serialized request-stage projection of the Workers Cache manifest. Shared
   * App page dispatches whose manifest state is `static-candidate` drop the
   * user query. Null outside a `vinext deploy` artifact.
   */
  cacheabilityRequestProjection?: string | null;
  clearRequestContext: () => void;
  configHeaders: NextHeader[];
  configRedirects: NextRedirect[];
  configRewrites: {
    afterFiles: NextRewrite[];
    beforeFiles: NextRewrite[];
    fallback: NextRewrite[];
  };
  draftModeSecret: string;
  /**
   * Dev-only key the hybrid Pages handler seals x-vinext-mw-ctx with. Null
   * outside `vite dev`, so a forwarded middleware context is never honored.
   */
  devForwardedMiddlewareContextKey?: string | null;
  dispatchMatchedPage: (options: DispatchMatchedPageOptions<TRoute>) => Promise<Response>;
  dispatchMatchedRouteHandler: (options: DispatchMatchedRouteHandlerOptions<TRoute>) => Promise<Response>;
  /**
   * Hydrate a matched route's lazily-loaded page/route-handler modules before
   * any synchronous read of `route.page` / `route.routeHandler`. Idempotent and
   * dedup'd. Provided by the generated RSC entry; absent in older entries.
   */
  ensureRouteLoaded?: (route: TRoute) => unknown;
  /**
   * Whether a loaded page rejects these params under `dynamicParams = false`.
   * Absent in the request-only stage, which has no route modules and sends
   * route tree prefetches to the full graph.
   */
  isDynamicParamsMiss?: (route: TRoute, params: AppPageParams) => Promise<boolean>;
  ensureInstrumentation?: (ctx: ExecutionContextLike | null) => Promise<void>;
  /**
   * Register cache adapters configured via the vinext() `cache` option. Wired
   * from the generated RSC entry (which can import `virtual:vinext-cache-adapters`)
   * so config-driven cache handlers apply to App Router on EVERY runtime — the
   * Node server and dev included, not just the Cloudflare worker entry.
   */
  registerCacheAdapters: (env?: Record<string, unknown>) => void;
  /** Request-only entries dynamically load the response graph for local bypasses. */
  renderResponseStageLocally?: RenderAppWorkerResponseStageLocally;
  handleProgressiveActionRequest?: (options: HandleProgressiveActionRequestOptions<TRoute>) => Promise<Response | ProgressiveActionFormStateResult | null>;
  handleMetadataRouteRequest?: (cleanPathname: string, routePathname: string) => Promise<Response | null>;
  isMetadataRoutePath?: (cleanPathname: string) => boolean | Promise<boolean>;
  getPrerenderMetadataRoutePaths?: () => Promise<unknown>;
  createPprFallbackShells?: (route: Pick<AppRscHandlerRoute, "params" | "pattern" | "rootParamNames">, params: AppPageParams) => AppPagePprFallbackCacheShell[];
  handleServerActionRequest?: (options: HandleServerActionRequestOptions<TRoute>) => Promise<Response | null>;
  i18nConfig: NextI18nConfig | null;
  imageConfig?: ImageConfig;
  isMetadataRoute?: (pathname: string) => boolean;
  isDev: boolean;
  hasInterceptionId: (interceptionId: string) => boolean;
  loadPrerenderPagesRoutes?: () => Promise<unknown>;
  matchInterceptRoute?: (pathname: string, sourcePathname: string, interceptionId?: string | null) => AppRscRouteMatch<TRoute> | null;
  matchRoute: (pathname: string) => AppRscRouteMatch<TRoute> | null;
  matchRequestRoute?: (pathname: string) => AppRscRouteMatch<TRoute> | null;
  /** `matchRequestRoute` without its decoded static page substitution. */
  matchRawRequestRoute?: (pathname: string) => AppRscRouteMatch<TRoute> | null;
  runMiddleware?: (options: RunAppMiddlewareOptions) => Promise<ApplyAppMiddlewareResult>;
  publicFiles: ReadonlySet<string>;
  prefetchInlining?: PrefetchInliningConfig;
  renderNotFound: (options: RenderNotFoundOptions<TRoute>) => Promise<Response | null>;
  renderPagesFallback?: (options: RenderPagesFallbackOptions) => Promise<Response | null>;
  rootParamNamesByPattern?: RootParamNamesMap;
  setNavigationContext: (context: NavigationContextValue) => void;
  /** next.config `skipProxyUrlNormalize`. */
  skipProxyUrlNormalize?: boolean;
  /** next.config `skipTrailingSlashRedirect`: serve both slash forms without a 308. */
  skipTrailingSlashRedirect?: boolean;
  staticParamsMap: StaticParamsMap;
  trailingSlash: boolean;
  validateDevRequestOrigin?: (request: Request) => Response | null;
};
export type AppRscRequestHandler = (request: Request, ctx: unknown, allowInternalRscDocumentFallback?: boolean, dispatchResponseStage?: DispatchAppWorkerResponseStage, responseStageProbeMode?: VinextCacheabilityProbeMode | null, trustedPrerenderState?: TrustedPrerenderState | null) => Promise<Response>;
/** Build the request-only handler without retaining the response renderer graph. */
export declare function createAppRscRequestHandler<TRoute extends AppRscHandlerRoute>(options: CreateAppRscHandlerOptions<TRoute>): AppRscRequestHandler;
//#endregion