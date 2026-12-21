import { NavigationContext } from "../shims/navigation-context-state.js";
import { RootParams } from "../shims/root-params.js";
import { InitialNavigationCacheMetadata } from "./app-ssr-stream.js";
import { AppSsrRenderResult } from "./app-page-stream.js";
import "../shims/navigation-server.js";
import { ReactFormState } from "react-dom/client";
//#region src/server/app-ssr-entry.d.ts
export type FontPreload = {
  href: string;
  type: string;
};
export type FontData = {
  links?: string[];
  styles?: string[];
  preloads?: FontPreload[];
};
export declare function handleSsr(rscStream: ReadableStream<Uint8Array>, navContext: NavigationContext | null, fontData?: FontData, options?: {
  scriptNonce?: string;
  /** Pre-split side stream for embed+capture fusion. When provided,
   *  rscStream is fed directly to createFromReadableStream (no internal tee).
   *  The embed transform accumulates raw bytes. */
  sideStream?: ReadableStream<Uint8Array>;
  /** Out-parameter: filled with accumulated raw RSC bytes when sideStream is consumed. */
  capturedRscDataRef?: {
    value: Promise<ArrayBuffer> | null;
  };
  pprFallbackShellSignal?: AbortSignal;
  /** Aborts a streaming render whose document is given up. */
  signal?: AbortSignal;
  /**
   * Pattern of the route this render shows, whose client references load
   * before it starts, or null for a render without a route (a route-miss
   * 404). Omitted, every client reference loads first.
   */
  preloadRoutePattern?: string | null;
  formState?: ReactFormState | null;
  basePath?: string;
  /**
   * Allow-list of OpenTelemetry propagation keys (from
   * `experimental.clientTraceMetadata`) to render as `<meta>` tags in the
   * SSR head. Undefined or empty disables emission entirely.
   */
  clientTraceMetadata?: readonly string[];
  /** Private marker used to identify only this render's injected trace tags. */
  clientTraceMetadataMarker?: string;
  /**
   * Maximum total length (in characters) of the preload `Link` header React
   * emits during SSR. `0` disables emission. From `reactMaxHeadersLength` in
   * `next.config`. Undefined falls back to React's own default.
   */
  reactMaxHeadersLength?: number;
  rootParams?: RootParams;
  /** Dev-only: original server error to surface in the browser overlay. */
  initialDevServerError?: unknown;
  /** Report an SSR/Fizz render failure through instrumentation. */
  onSsrError?: (error: unknown) => unknown;
  /** Mirror inline Flight chunks into Next.js's `self.__next_f` transport, or start
   *  mirroring once a function returns true. */
  mirrorNextFlight?: boolean | (() => boolean);
  /** When true, wait for the full React tree (including Suspense boundaries)
   *  to resolve before returning the HTML stream. Used for static prerender
   *  and ISR cache writes to avoid caching fallback content. */
  waitForAllReady?: boolean;
  /** Render is producing a static/prerendered HTML artifact. */
  isStaticGeneration?: boolean;
  /** `dynamic = "force-static"` suppresses the useSearchParams bailout. */
  isForceStatic?: boolean;
  /**
   * Production render that may be stored under a query-free key. SSR
   * `useSearchParams()` waits on a per-request gate, and the navigation
   * payload leaves the query for the browser to read.
   */
  isCacheCandidate?: boolean;
  fallbackToErrorDocumentOnShellError?: boolean;
  /**
   * Whether the RSC render threw the given shell error. As in Next.js, in
   * dev the error document carries only an error that the HTML render alone
   * threw, for the overlay: the browser reports the others itself.
   */
  isServerComponentError?: (error: unknown) => boolean;
  /**
   * The parallel slot not-found boundaries that catch the error that
   * rejected the shell, or null when none catches it. The document then
   * renders again from the same payload with them caught.
   */
  resolveCaughtNotFoundBoundaries?: (error: unknown) => readonly string[] | null;
  dynamicStaleTimeSeconds?: number;
  getInitialNavigationCacheMetadata?: () => InitialNavigationCacheMetadata;
}): Promise<AppSsrRenderResult>;
declare const _default: {
  fetch(request: Request): Promise<Response>;
};
//#endregion
export { _default as default };