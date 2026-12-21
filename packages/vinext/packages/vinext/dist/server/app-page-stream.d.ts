import { NavigationContext } from "../shims/navigation-context-state.js";
import "../shims/navigation.js";
import { AppPageFontPreload } from "./app-page-execution.js";
import { RootParams } from "../shims/root-params.js";
import { InitialNavigationCacheMetadata } from "./app-ssr-stream.js";
import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { ReactFormState } from "react-dom/client";
//#region src/server/app-page-stream.d.ts
export type AppPageFontData = {
  links: string[];
  preloads: readonly AppPageFontPreload[];
  styles: string[];
};
type CreateAppPageFontDataOptions = {
  getLinks: () => string[];
  getPreloads: () => AppPageFontPreload[];
  getStyles: () => string[];
};
export type AppSsrRenderResult = {
  htmlStream: ReadableStream<Uint8Array>;
  metadataReady: Promise<void>;
  renderComplete?: Promise<void>;
  capturedRscData: Promise<ArrayBuffer> | null;
  shellErrorRecovered?: boolean;
  /**
   * The special error that rejected the shell, when parallel slot not-found
   * boundaries caught it in a second render of the same payload. The document
   * is that error's, with its status.
   */
  caughtShellError?: unknown;
  /**
   * Preload `Link` header value emitted by React during SSR (via `onHeaders`),
   * already capped to `reactMaxHeadersLength`. Empty/undefined when React
   * emitted no preload headers (or emission was disabled with `0`).
   */
  linkHeader?: string;
};
export declare function isAppSsrRenderResult(value: unknown): value is AppSsrRenderResult;
/**
 * Combine the React-emitted preload `Link` header with vinext's font preload
 * `Link` header, capping the result to `reactMaxHeadersLength`.
 *
 * React already caps its own portion, but vinext emits font preloads through a
 * separate channel. Mirroring Next.js — where every preload flows through a
 * single capped `onHeaders` callback — we cap the *combined* header here,
 * keeping only whole entries that fit and dropping the rest once the limit is
 * exceeded. `0` disables emission entirely (matches React); `undefined` falls
 * back to the React default of 6000.
 *
 * React's hints (scripts/modules/styles) come first so that under a tight cap
 * the render-critical entries survive and trailing font preloads are dropped
 * first.
 */
export declare function buildAppPageLinkHeader(reactLinkHeader: string | undefined, fontLinkHeader: string | undefined, maxHeadersLength: number | undefined): string;
export type AppPageSsrHandler = {
  handleSsr: (rscStream: ReadableStream<Uint8Array>, navigationContext: NavigationContext | null, fontData: AppPageFontData, options?: {
    formState?: ReactFormState | null;
    scriptNonce?: string;
    basePath?: string;
    /**
     * Allow-list of OpenTelemetry propagation keys to emit as `<meta>` tags
     * in the SSR head. Sourced from `experimental.clientTraceMetadata`.
     */
    clientTraceMetadata?: readonly string[];
    /** Private marker used to identify only this render's injected trace tags. */
    clientTraceMetadataMarker?: string;
    /**
     * Maximum total length (in characters) of the preload `Link` header
     * emitted during SSR. `0` disables emission. From `reactMaxHeadersLength`
     * in `next.config`.
     */
    reactMaxHeadersLength?: number;
    rootParams?: RootParams;
    sideStream?: ReadableStream<Uint8Array>;
    capturedRscDataRef?: {
      value: Promise<ArrayBuffer> | null;
    };
    /** Abort signal for a build-time PPR fallback-shell static render. */
    pprFallbackShellSignal?: AbortSignal;
    /** Aborts a streaming render whose document is given up. */
    signal?: AbortSignal;
    /** Route whose client references load before the render; null for none. */
    preloadRoutePattern?: string | null;
    /** When true, wait for the full React tree before emitting bytes. */
    waitForAllReady?: boolean;
    /** Render is producing a static/prerendered HTML artifact. */
    isStaticGeneration?: boolean;
    /** `dynamic = "force-static"` suppresses the useSearchParams bailout. */
    isForceStatic?: boolean;
    /** Production render that may be stored under a query-free key. */
    isCacheCandidate?: boolean;
    /** Dev-only: original server error to surface in the browser overlay. */
    initialDevServerError?: unknown;
    /** Report an SSR/Fizz render failure through instrumentation. */
    onSsrError?: (error: unknown) => unknown;
    /** Mirror inline Flight chunks into Next.js's `self.__next_f` transport, or start
     *  mirroring once a function returns true. */
    mirrorNextFlight?: boolean | (() => boolean);
    /** When true, a shell render error other than a redirect, HTTP access
     *  fallback or bail-out resolves to the default `__next_error__`
     *  error-document shell (with the original flight payload and
     *  bootstrap) instead of rejecting. See handleSsr. */
    fallbackToErrorDocumentOnShellError?: boolean;
    /** Whether the RSC render threw the given shell error. See handleSsr. */
    isServerComponentError?: (error: unknown) => boolean;
    /** The parallel slot not-found boundaries that catch a shell error. See handleSsr. */
    resolveCaughtNotFoundBoundaries?: (error: unknown) => readonly string[] | null;
    dynamicStaleTimeSeconds?: number;
    getInitialNavigationCacheMetadata?: () => InitialNavigationCacheMetadata;
  }) => Promise<ReadableStream<Uint8Array> | AppSsrRenderResult>;
};
type RenderAppPageHtmlStreamOptions = {
  dynamicStaleTimeSeconds?: number;
  getInitialNavigationCacheMetadata?: () => InitialNavigationCacheMetadata;
  fontData: AppPageFontData;
  formState?: ReactFormState | null;
  navigationContext: NavigationContext | null;
  rscStream: ReadableStream<Uint8Array>;
  scriptNonce?: string;
  basePath?: string;
  /**
   * Allow-list of OpenTelemetry propagation keys (from
   * `experimental.clientTraceMetadata`) to surface as `<meta>` tags in
   * the SSR head. Undefined or empty disables emission.
   */
  clientTraceMetadata?: readonly string[];
  /** Private marker used to identify only this render's injected trace tags. */
  clientTraceMetadataMarker?: string;
  /**
   * Maximum total length (in characters) of the preload `Link` header emitted
   * during SSR. `0` disables emission. From `reactMaxHeadersLength` in
   * `next.config`.
   */
  reactMaxHeadersLength?: number;
  rootParams?: RootParams;
  ssrHandler: AppPageSsrHandler;
  /** Pre-split side stream for fused embed+capture (#981). When set,
   *  handleSsr skips its internal tee and accumulates raw RSC bytes. */
  sideStream?: ReadableStream<Uint8Array>;
  /** Out-parameter filled with accumulated raw RSC bytes after stream consumption. */
  capturedRscDataRef?: {
    value: Promise<ArrayBuffer> | null;
  };
  /** Abort signal for a build-time PPR fallback-shell static render. */
  pprFallbackShellSignal?: AbortSignal;
  /**
   * Route whose client references load before the render, or null for a
   * render without a route. Undefined loads every client reference.
   */
  preloadRoutePattern?: string | null;
  /** When true, wait for the full React tree before emitting bytes. */
  waitForAllReady?: boolean;
  /** Render is producing a static/prerendered HTML artifact. */
  isStaticGeneration?: boolean;
  /** `dynamic = "force-static"` suppresses the useSearchParams bailout. */
  isForceStatic?: boolean;
  /** Production render that may be stored under a query-free key. */
  isCacheCandidate?: boolean;
  /** Whether handleSsr answers a shell error with the error document. Off by
   *  default: a boundary render that fails keeps rejecting. */
  fallbackToErrorDocumentOnShellError?: boolean;
  /** Whether the RSC render threw the given shell error. See handleSsr. */
  isServerComponentError?: (error: unknown) => boolean;
  /** The parallel slot not-found boundaries that catch a shell error. See handleSsr. */
  resolveCaughtNotFoundBoundaries?: (error: unknown) => readonly string[] | null;
  /** Dev-only: original server error to surface in the browser overlay. */
  initialDevServerError?: unknown;
  /** Report an SSR/Fizz render failure through instrumentation. */
  onSsrError?: (error: unknown) => unknown;
  /** Mirror inline Flight chunks into Next.js's `self.__next_f` transport, or start
   *  mirroring once a function returns true. */
  mirrorNextFlight?: boolean | (() => boolean);
};
type RenderAppPageHtmlResponseOptions = {
  clearRequestContext: () => void;
  fontLinkHeader?: string;
  isEdgeRuntime?: boolean;
  middlewareHeaders?: Headers | null;
  status: number;
} & RenderAppPageHtmlStreamOptions;
type AppPageHtmlStreamRecoveryResult = {
  htmlStream: ReadableStream<Uint8Array> | null;
  response: Response | null;
  metadataReady: Promise<void>;
  renderComplete: Promise<void>;
  capturedRscData: Promise<ArrayBuffer> | null;
  shellErrorRecovered: boolean;
  /** React-emitted preload `Link` header (already capped). */
  linkHeader?: string;
};
type RenderAppPageHtmlStreamWithRecoveryOptions<TSpecialError> = {
  onShellRendered?: () => void;
  renderErrorBoundaryResponse: (error: unknown) => Promise<Response | null>;
  renderHtmlStream: () => Promise<ReadableStream<Uint8Array> | AppSsrRenderResult>;
  /**
   * The document of a special error that rejected the shell. With
   * `caughtDocument`, parallel slot boundaries caught it in the page's own
   * document, which that response sends.
   */
  renderSpecialErrorResponse: (specialError: TSpecialError, caughtDocument?: AppPageCaughtShellErrorDocument) => Promise<Response>;
  resolveSpecialError: (error: unknown) => TSpecialError | null;
};
/** The page's document, rendered with the slot boundaries that caught its shell error. */
type AppPageCaughtShellErrorDocument = {
  htmlStream: ReadableStream<Uint8Array>;
  /** React-emitted preload `Link` header (already capped). */
  linkHeader?: string;
};
type AppPageRscErrorTracker = {
  getCapturedError: () => unknown;
  /**
   * Returns the first NEXT_REDIRECT or NEXT_HTTP_ERROR_FALLBACK error captured
   * during the RSC render, if any. Whether it set the render's status depends
   * on whether it rejected the document's shell.
   */
  getCapturedSpecialError: () => unknown;
  /**
   * The special errors the RSC render threw with the digest of `error`. The
   * SSR shell rejects with its own copy, decoded from the Flight digest, which
   * loses server-side markers such as generateMetadata()'s.
   */
  getCapturedSpecialErrors: (error: unknown) => readonly unknown[];
  isCapturedError: (error: unknown) => boolean;
  onRenderError: (error: unknown, requestInfo: unknown, errorContext: unknown) => unknown;
};
export declare function createAppPageSsrErrorHandler(baseOnError: (error: unknown, requestInfo: unknown, errorContext: unknown) => unknown, isCapturedRscError: (error: unknown) => boolean): (error: unknown) => unknown;
export declare function createAppPageFontData(options: CreateAppPageFontDataOptions): AppPageFontData;
export declare function renderAppPageHtmlStream(options: RenderAppPageHtmlStreamOptions): Promise<AppSsrRenderResult>;
export declare function renderAppPageHtmlResponse(options: RenderAppPageHtmlResponseOptions): Promise<Response>;
export declare function buildAppPageHtmlDocumentResponse(htmlStream: ReadableStream<Uint8Array>, options: {
  clearRequestContext: () => void;
  fontLinkHeader?: string;
  isEdgeRuntime?: boolean;
  middlewareHeaders?: Headers | null;
  reactLinkHeader?: string;
  reactMaxHeadersLength?: number;
  status: number;
}): Response;
export declare function renderAppPageHtmlStreamWithRecovery<TSpecialError>(options: RenderAppPageHtmlStreamWithRecoveryOptions<TSpecialError>): Promise<AppPageHtmlStreamRecoveryResult>;
export declare function createAppPageRscErrorTracker(baseOnError: (error: unknown, requestInfo: unknown, errorContext: unknown) => unknown): AppPageRscErrorTracker;
//#endregion
export { deferUntilStreamConsumed };