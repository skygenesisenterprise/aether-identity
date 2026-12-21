import { NavigationContext } from "../shims/navigation-context-state.js";
import "../shims/navigation.js";
import { AppOutgoingElements } from "./app-elements-wire.js";
import "./app-elements.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { AppPageFontPreload, AppPageSpecialError } from "./app-page-execution.js";
import { AppPageMiddlewareContext } from "./app-page-response.js";
import { RootParams } from "../shims/root-params.js";
import { AppPageSsrHandler } from "./app-page-stream.js";
import { AppRenderErrorContextOverrides } from "./app-rsc-error-handler.js";
import { AppPageRenderObservationState } from "./app-page-render-observation.js";
import { AppPageCacheSetter } from "./isr-cache.js";
import { ReactNode } from "react";
import { ReactFormState } from "react-dom/client";
//#region src/server/app-page-render.d.ts
type AppPageBoundaryOnError = (error: unknown, requestInfo: unknown, errorContext: unknown) => unknown;
type AppPageDebugLogger = (event: string, detail: string) => void;
type AppPageRequestCacheLife = {
  revalidate?: number;
  expire?: number;
  stale?: number;
};
type AppPageRenderableElement = ReactNode | Readonly<Record<string, ReactNode>>;
type AppPageSpecialErrorRenderOptions = {
  /**
   * The document may be stored in place of the page's, so like a cache
   * candidate's render it must not carry the request's query.
   */
  isCacheCandidate?: boolean;
  /**
   * The page's own document, in which parallel slot boundaries caught the
   * error, to send in place of a fallback page.
   */
  caughtDocument?: Response;
};
type PreparedAppPageElement = {
  element: AppPageRenderableElement;
  response?: never;
} | {
  element?: never;
  response: Response;
};
type RenderAppPageLifecycleOptionsBase = {
  basePath?: string;
  bypassInterceptionContextCache?: boolean;
  /**
   * Allow-list of OpenTelemetry propagation keys to emit as `<meta>` tags in
   * the SSR head. From `experimental.clientTraceMetadata` in `next.config`.
   * Undefined or empty disables emission.
   */
  clientTraceMetadata?: readonly string[];
  /**
   * Maximum total length (in characters) of the preload `Link` header emitted
   * during SSR. `0` disables emission. From `reactMaxHeadersLength` in
   * `next.config`.
   */
  reactMaxHeadersLength?: number;
  cleanPathname: string;
  clearRequestContext: () => void;
  consumeDynamicUsage: () => boolean;
  peekDynamicUsage?: () => boolean;
  consumeRenderObservationState?: () => AppPageRenderObservationState;
  /** Read and clear any invalid dynamic usage error recorded during render (dev-only). */
  consumeInvalidDynamicUsageError?: () => unknown;
  createRscOnErrorHandler: (pathname: string, routePath: string, overrides?: AppRenderErrorContextOverrides) => AppPageBoundaryOnError;
  getFontLinks: () => string[];
  getFontPreloads: () => AppPageFontPreload[];
  getFontStyles: () => string[];
  getNavigationContext: () => NavigationContext | null;
  getPageTags: () => string[];
  getRequestCacheLife: () => AppPageRequestCacheLife | null;
  peekRequestCacheLife?: () => AppPageRequestCacheLife | null;
  getDraftModeCookieHeader: () => string | null | undefined;
  handlerStart: number;
  dynamicStaleTimeSeconds?: number;
  isDynamicError: boolean;
  isDraftMode: boolean;
  isEdgeRuntime?: boolean;
  isForceDynamic: boolean;
  isForceStatic: boolean;
  /**
   * Whether Next.js would classify the route as static or SSG from its config
   * (`isAppPageStaticEligible`). Other routes are never full-page cached.
   */
  isStaticEligible: boolean;
  /**
   * Production render that may be stored under a query-free key: SSR
   * `useSearchParams()` waits until the render is known to be dynamic, and
   * bails out to client rendering otherwise.
   */
  isCacheCandidate?: boolean;
  isProgressiveActionRender?: boolean;
  isPrerender?: boolean;
  /** PPR routes send every RSC response as a 200. */
  isRoutePPREnabled?: boolean;
  isSpeculativePrerender?: boolean;
  /** Wait for the whole document before its first byte, as a prerender does. */
  renderWholeDocument?: boolean;
  isProduction: boolean;
  omitPendingDynamicCacheState?: boolean;
  isRscRequest: boolean;
  traceOperation?: "prerender" | "render";
  onRenderComplete?: (completion: Promise<void>) => void;
  isrDebug?: AppPageDebugLogger;
  isrHtmlKey: (pathname: string) => string;
  isrRscKey: (pathname: string, mountedSlotsHeader?: string | null, renderMode?: AppRscRenderMode, interceptionContext?: string | null, interceptionId?: string | null) => string;
  isrSet: AppPageCacheSetter;
  interceptionContext?: string | null;
  interceptionId?: string | null;
  loadSsrHandler: () => Promise<AppPageSsrHandler>;
  middlewareContext: AppPageMiddlewareContext;
  navigationParams: Record<string, unknown>;
  params: Record<string, unknown>;
  pprFallbackShellSignal?: AbortSignal;
  pprFallbackShellReactSignal?: AbortSignal;
  abortPprFallbackShell?: () => void;
  rootParams?: RootParams;
  peekRenderObservationState?: () => AppPageRenderObservationState;
  expireSeconds?: number;
  formState?: ReactFormState | null;
  revalidateSeconds: number | null;
  renderErrorBoundaryResponse: (error: unknown, errorOrigin: "rsc" | "ssr") => Promise<Response | null>;
  renderPageSpecialError: (specialError: AppPageSpecialError, renderOptions?: AppPageSpecialErrorRenderOptions) => Promise<Response>;
  renderToReadableStream: (element: ReactNode | AppOutgoingElements, options: {
    onError: AppPageBoundaryOnError;
    signal?: AbortSignal;
  }) => ReadableStream<Uint8Array>;
  prerenderToReadableStream?: (element: ReactNode | AppOutgoingElements, options: {
    onError: AppPageBoundaryOnError;
    signal?: AbortSignal;
  }) => Promise<{
    prelude: ReadableStream<Uint8Array>;
  }>;
  routePattern: string;
  scriptNonce?: string;
  mountedSlotsHeader?: string | null;
  renderedPathAndSearch?: string | null;
  renderMode?: AppRscRenderMode;
  waitUntil?: (promise: Promise<void>) => void;
};
type RenderAppPageLifecycleOptions = RenderAppPageLifecycleOptionsBase & ({
  element: AppPageRenderableElement;
  prepareElement?: never;
} | {
  element?: never;
  prepareElement: () => Promise<PreparedAppPageElement>;
});
/**
 * A render that is known dynamic is never cacheable: a route Next.js can't make
 * static, draft mode, `force-dynamic`, `revalidate = 0`, or a dynamic API read
 * before the response left the render. Responses that leave the render before
 * its response policy, such as error boundaries and special errors, get the
 * same header as the normal render. One not yet known dynamic is never stored
 * either, and its body can still reach a dynamic API after its headers leave,
 * so it is sent like a dynamic render (see resolveUnstoredEarlyResponseCacheControl
 * for the responses that aren't).
 */
export declare function applyIneligibleRouteCachePolicy(response: Response, options: Pick<RenderAppPageLifecycleOptions, "dynamicStaleTimeSeconds" | "isDraftMode" | "isDynamicError" | "isForceDynamic" | "isForceStatic" | "isPrerender" | "isProduction" | "isProgressiveActionRender" | "isRscRequest" | "isStaticEligible" | "middlewareContext" | "peekDynamicUsage" | "revalidateSeconds" | "scriptNonce">, requestCacheLife?: AppPageRequestCacheLife | null): Response;
export declare function renderAppPageLifecycle(options: RenderAppPageLifecycleOptions): Promise<Response>;
//#endregion