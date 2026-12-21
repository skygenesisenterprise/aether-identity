import { NavigationContext } from "../shims/navigation-context-state.js";
import "../shims/navigation.js";
import { AppPageFontPreload } from "./app-page-execution.js";
import { RootParams } from "../shims/root-params.js";
import { AppPageSsrHandler } from "./app-page-stream.js";
import { createAppPageRenderObservation } from "./app-page-render-observation.js";
import { CacheControlMetadata } from "../shims/cache-handler.js";
import { ReactNode } from "react";
//#region src/server/app-page-cache-render.d.ts
type AppPageRenderableElement = ReactNode | Record<string, ReactNode>;
type AppPageCacheRoute = {
  pattern: string;
  routeSegments: readonly string[];
};
export type RenderAppPageCacheArtifactsOptions = {
  basePath?: string;
  captureRscData: boolean;
  cleanPathname: string;
  clientTraceMetadata?: readonly string[];
  element: AppPageRenderableElement;
  getFontLinks: () => string[];
  getFontPreloads: () => AppPageFontPreload[];
  getFontStyles: () => string[];
  getNavigationContext: () => NavigationContext | null;
  loadSsrHandler: () => Promise<AppPageSsrHandler>;
  mountedSlotsHeader?: string | null;
  /** Start mirroring Flight into Next.js's `self.__next_f` once this returns true. */
  mirrorNextFlight?: () => boolean;
  navigationParams: Record<string, unknown>;
  isCapturedRscError?: (error: unknown) => boolean;
  onError: (error: unknown, requestInfo: unknown, errorContext: unknown) => unknown;
  onSsrError?: (error: unknown) => unknown;
  reactMaxHeadersLength?: number;
  /**
   * Render the document of a special error that rejected the shell, or return
   * null to fail the render with it.
   */
  renderShellSpecialError?: (error: unknown,
  /** The page's own document, in which parallel slot boundaries caught it. */
  caughtDocument?: {
    html: string;
    linkHeader?: string;
  }) => Promise<AppPageCacheSpecialErrorDocument | null>;
  /** The parallel slot not-found boundaries that catch a shell error. See handleSsr. */
  resolveCaughtNotFoundBoundaries?: (error: unknown) => readonly string[] | null;
  renderToReadableStream: (element: AppPageRenderableElement, options: {
    onError: (error: unknown, requestInfo: unknown, errorContext: unknown) => unknown;
  }) => ReadableStream<Uint8Array>;
  rootParams?: RootParams;
  route: AppPageCacheRoute;
  waitForAllReady?: boolean;
  isForceStatic?: boolean;
};
type AppPageCacheSpecialErrorDocument = {
  /** Response headers stored with the entries, such as a redirect's `location`. */
  headers?: Record<string, string>;
  html: string;
  /** The renderer's own `Link` header, without middleware's. */
  linkHeader?: string;
  status: number;
};
export type RenderAppPageCacheArtifactsResult = {
  cacheControl?: CacheControlMetadata;
  headers?: Record<string, string>;
  html: string;
  htmlRenderObservation: ReturnType<typeof createAppPageRenderObservation>;
  linkHeader?: string;
  rscData?: ArrayBuffer;
  rscRenderObservation?: ReturnType<typeof createAppPageRenderObservation>;
  /** The status of a render whose shell ended in a special error. */
  status?: number;
  tags: string[];
  /** The render used a dynamic API, so its output must not be stored. */
  usedDynamicApi: boolean;
};
/**
 * Render an App page element to HTML (and optionally its RSC payload) for cache
 * storage. Combines the RSC stream, SSR handler, observation consumption, and
 * cache-tag construction used by both normal ISR revalidation and PPR fallback
 * shell regeneration.
 */
export declare function renderAppPageCacheArtifacts(options: RenderAppPageCacheArtifactsOptions): Promise<RenderAppPageCacheArtifactsResult>;
//#endregion