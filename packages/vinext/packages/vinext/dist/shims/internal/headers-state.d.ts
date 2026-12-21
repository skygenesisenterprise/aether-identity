import { RenderRequestApiKind } from "../../server/cache-proof.js";
import { HeadersContext } from "../headers.js";
//#region src/shims/internal/headers-state.d.ts
export type HeadersAccessPhase = "render" | "action" | "route-handler";
/**
 * Whether the current render has used a dynamic API. Unlike
 * `dynamicUsageDetected`, nothing clears it, and one object is shared by every
 * child scope of the request, so usage inside isolated scopes (such as the
 * layout probe) stays visible to later readers.
 */
export type RenderDynamicLatch = {
  dynamic: boolean;
  listeners: Set<() => void>;
};
export declare function createRenderDynamicLatch(): RenderDynamicLatch;
export type VinextHeadersShimState = {
  headersContext: HeadersContext | null;
  dynamicUsageDetected: boolean;
  renderDynamicLatch: RenderDynamicLatch;
  renderRequestApiUsage: Set<RenderRequestApiKind>;
  connectionProbe: ConnectionProbeState | null;
  /** Error recorded by throwIfInsideCacheScope for dev diagnostics, persists even if caught by user code. */
  invalidDynamicUsageError: unknown;
  pendingSetCookies: string[];
  draftModeCookieHeader: string | null;
  phase: HeadersAccessPhase;
};
export type ConnectionProbeState = {
  active: boolean;
  dynamicUsageTarget: VinextHeadersShimState;
  interrupted: boolean;
  interrupt: () => void;
};
export type ConnectionProbeResult<T> = {
  completed: true;
  result: T;
} | {
  completed: false;
};
export declare const headersShimAls: import("async_hooks").AsyncLocalStorage<VinextHeadersShimState>;
export declare function getHeadersShimState(): VinextHeadersShimState;
/**
 * Dynamic usage flag — set when a component calls connection(), cookies(),
 * headers(), or noStore() during rendering. When true, ISR caching is
 * bypassed and the response gets Cache-Control: no-store.
 */
/**
 * Mark the current render as requiring dynamic (uncached) rendering.
 * Called by connection(), cookies(), headers(), and noStore().
 */
export declare function markDynamicUsage(): void;
/** Whether the current render has used a dynamic API at any point so far. */
export declare function isRenderDynamicLatched(): boolean;
/**
 * Call `listener` once when the current render first uses a dynamic API.
 * Returns an unsubscribe function. The listener never runs if the render is
 * already latched; check `isRenderDynamicLatched()` first.
 */
export declare function onRenderDynamicLatched(listener: () => void): () => void;
/**
 * Record an invalid dynamic API use on `state`, keeping the first one, like
 * Next.js's `workStore.invalidDynamicUsageError ??= error`.
 */
export declare function recordInvalidDynamicUsageError(state: VinextHeadersShimState, error: unknown): void;
export declare function markRenderRequestApiUsage(kind: RenderRequestApiKind): void;
export declare function throwIfStaticGenerationAccessError(): void;
/** Whether `error` is the error a `dynamic = "error"` render throws on a dynamic API read. */
export declare function isStaticGenerationAccessError(error: unknown): error is Error;
/** Whether work is executing inside a cache boundary that owns its reuse. */
export declare function isInsideAnyCacheScope(): boolean;
/** The error a dynamic request API throws inside a public "use cache". */
export declare function createUseCacheAccessError(apiName: string): Error;
/**
 * Throw if the current execution is inside a "use cache" or unstable_cache()
 * scope. Called by dynamic request APIs (headers, cookies, connection) to
 * prevent request-specific data from being frozen into cached results.
 *
 * @param apiName - The name of the API being called (e.g. "connection()")
 */
export declare function throwIfInsideCacheScope(apiName: string): void;
export declare function getHeadersAccessPhase(): HeadersAccessPhase;
//#endregion