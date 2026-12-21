import { RenderObservation } from "./cache-proof.js";
import { AppRscRenderMode } from "./app-rsc-render-mode.js";
import { AppPageRenderObservationState } from "./app-page-render-observation.js";
import { AppPageCacheSetter } from "./isr-cache.js";
import { CdnAppPageDocument } from "../shims/cdn-cache.js";
import { AppPageRscRenderStatus } from "./app-page-rsc-render-status.js";
//#region src/server/app-page-cache-finalizer.d.ts
type AppPageDebugLogger = (event: string, detail: string) => void;
type AppPageRscCacheKeyBuilder = (pathname: string, mountedSlotsHeader?: string | null, renderMode?: AppRscRenderMode, interceptionContext?: string | null, interceptionId?: string | null) => string;
type AppPageRequestCacheLife = {
  revalidate?: number;
  expire?: number;
  stale?: number;
};
type BuildAppPageCacheRenderObservation = (input: {
  cacheTags: readonly string[];
  state: AppPageRenderObservationState;
}) => RenderObservation;
type FinalizeAppPageCacheabilityEvaluationOptions = {
  capturedDynamicUsageBeforeContextCleanup?: () => boolean;
  consumeDynamicUsage: () => boolean;
  consumeRenderObservationState?: () => AppPageRenderObservationState;
  getPageTags: () => string[];
  getRequestCacheLife?: () => AppPageRequestCacheLife | null;
  expireSeconds?: number;
  /**
   * `false` for routes Next.js classifies as dynamic (ƒ), which are never
   * cacheable even when a cacheLife resolves during the render.
   */
  isStaticEligible: boolean;
  /** An RSC render's status, from its document's shell. */
  resolveRscRenderStatus?: () => Promise<AppPageRscRenderStatus>;
  revalidateSeconds: number | null;
  /** Hands the CDN adapter the page's document to store beside the response. */
  captureAdmittedDocument?: (document: CdnAppPageDocument | null) => void;
};
type FinalizeAppPageHtmlCacheResponseOptions = {
  bypassInterceptionContextCache?: boolean;
  capturedDynamicUsageBeforeContextCleanup?: () => boolean;
  capturedRscDataPromise: Promise<ArrayBuffer> | null;
  cleanPathname: string;
  /** Private marker surrounding this render's injected client trace metadata. */
  clientTraceMetadataMarker?: string;
  consumeDynamicUsage: () => boolean;
  consumeRenderObservationState?: () => AppPageRenderObservationState;
  createHtmlRenderObservation: BuildAppPageCacheRenderObservation;
  createRscRenderObservation: BuildAppPageCacheRenderObservation;
  getPageTags: () => string[];
  getRequestCacheLife?: () => AppPageRequestCacheLife | null;
  isrDebug?: AppPageDebugLogger;
  isrHtmlKey: (pathname: string) => string;
  isrRscKey: AppPageRscCacheKeyBuilder;
  isrSet: AppPageCacheSetter;
  interceptionContext?: string | null;
  interceptionId?: string | null;
  omitPendingDynamicCacheState?: boolean;
  preserveClientResponseHeaders?: boolean;
  expireSeconds?: number;
  isStaticEligible: boolean;
  revalidateSeconds: number | null;
  linkHeader: string | null;
  /**
   * The status and headers stored with both entries, for a render that ended
   * in a special error: 404/403/401, or 307/308 with its `location`.
   */
  status?: number;
  headers?: Record<string, string>;
  waitUntil?: (promise: Promise<void>) => void;
};
type ScheduleAppPageRscCacheWriteOptions = {
  bypassInterceptionContextCache?: boolean;
  /** Hands the CDN adapter the page's document to store beside the response. */
  captureAdmittedDocument?: (document: CdnAppPageDocument | null) => void;
  capturedRscDataPromise: Promise<ArrayBuffer> | null;
  cleanPathname: string;
  consumeDynamicUsage: () => boolean;
  consumeRenderObservationState?: () => AppPageRenderObservationState;
  /** Observes the document the render's status resolution rendered, if any. */
  createHtmlRenderObservation?: BuildAppPageCacheRenderObservation;
  createRscRenderObservation: BuildAppPageCacheRenderObservation;
  dynamicUsedDuringBuild: boolean;
  getPageTags: () => string[];
  getRequestCacheLife?: () => AppPageRequestCacheLife | null;
  isrDebug?: AppPageDebugLogger;
  isrHtmlKey?: (pathname: string) => string;
  isrRscKey: AppPageRscCacheKeyBuilder;
  isrSet: AppPageCacheSetter;
  interceptionContext?: string | null;
  interceptionId?: string | null;
  mountedSlotsHeader?: string | null;
  omitPendingDynamicCacheState?: boolean;
  renderMode?: AppRscRenderMode;
  /**
   * The render's status, from its document's shell, and the page's document
   * when it rendered one to store. Without it the render is a 200.
   */
  resolveRscRenderStatus?: () => Promise<AppPageRscRenderStatus>;
  preserveClientResponseHeaders?: boolean;
  expireSeconds?: number;
  isStaticEligible: boolean;
  revalidateSeconds: number | null;
  waitUntil?: (promise: Promise<void>) => void;
};
/**
 * Complete probe/admission classification for an App Page response that does
 * not enter the ISR cache-write path. Ordinary requests pass through unchanged.
 */
export declare function finalizeAppPageCacheabilityEvaluationResponse(response: Response, options: FinalizeAppPageCacheabilityEvaluationOptions): Response;
export declare function finalizeAppPageHtmlCacheResponse(response: Response, options: FinalizeAppPageHtmlCacheResponseOptions): Response;
export declare function finalizeAppPageRscCacheResponse(response: Response, options: ScheduleAppPageRscCacheWriteOptions): Response;
export declare function scheduleAppPageRscCacheWrite(options: ScheduleAppPageRscCacheWriteOptions): boolean;
//#endregion