import { ExecutionContextLike } from "./request-context.js";
import { RootParamsState } from "./root-params.js";
import { FetchCacheState } from "./fetch-cache-state.js";
import { VinextHeadersShimState } from "./internal/headers-state.js";
import { CacheState } from "./cache-request-state.js";
import { RouterState } from "./router-state.js";
import { markFullyBufferedBody, preserveFullyBufferedBodyMetadata } from "../server/fully-buffered-response.js";
import { PrivateCacheState } from "./cache-runtime.js";
import { HeadState } from "./head-state.js";
import { I18nState } from "./i18n-state.js";
import { NavigationState } from "./navigation-state.js";
import "./request-state-types.js";
//#region src/shims/unified-request-context.d.ts
/**
 * Flat union of all per-request state previously spread across
 * VinextHeadersShimState, NavigationState, CacheState, PrivateCacheState,
 * FetchCacheState, and ExecutionContextLike.
 *
 * Each field group is documented with its source shim module.
 */
export type UnifiedRequestContext = {
  /** Cloudflare Workers ExecutionContext, or null on Node.js dev. */
  executionContext: ExecutionContextLike | null;
  /**
   * The host's client-connection signal for the incoming request, before any
   * clone follows it. Null for requests vinext creates itself (regeneration).
   */
  requestSignal: AbortSignal | null;
  /** Per-request cache for cacheForRequest(). Keyed by factory function reference. */
  requestCache: WeakMap<(...args: any[]) => any, unknown>;
  /** Shared lifecycle state for work deferred until the response closes. */
  afterContext: AfterRequestContext;
  /**
   * Draft-mode state of the headers context this request last cleared. The
   * render can outlive its headers context (cleared once the response body
   * closes), and so do after() callbacks; cache bypasses keep reading this.
   */
  draftModeAtHeadersClear: boolean;
} & VinextHeadersShimState & I18nState & NavigationState & CacheState & PrivateCacheState & FetchCacheState & RouterState & HeadState & RootParamsState;
export type AfterRequestContext = {
  callbacks: Array<() => unknown>;
  responseClosed: boolean;
  pendingCallbacks: number;
  pendingPromises: number;
  completion: Promise<void> | null;
  resolveCompletion: (() => void) | null;
  /** Where promise-form `after()` work goes instead of the request's `waitUntil`. */
  waitUntil?: (promise: Promise<unknown>) => void;
  /** Reports a failed `after()` task, besides logging it. */
  onTaskError?: (error: unknown) => void;
  /** Discards `after()` callbacks registered from now on. */
  cancelled?: boolean;
};
/**
 * Create a fresh `UnifiedRequestContext` with defaults for all fields.
 * Pass partial overrides for the fields you need to pre-populate.
 */
export declare function createRequestContext(opts?: Partial<UnifiedRequestContext>): UnifiedRequestContext;
/** Queue a callback until response close, or start it immediately once closed. */
export declare function queueAfterCallback(ctx: UnifiedRequestContext, callback: () => unknown): void;
/** Track promise-form after() work that can register a callback before settling. */
export declare function trackAfterPromise<T>(ctx: UnifiedRequestContext, promise: Promise<T>): Promise<T>;
/** Bind a callback to every AsyncLocalStorage context active at registration. */
export declare function bindRequestContextSnapshot<T>(ctx: UnifiedRequestContext, callback: () => T): () => T;
/**
 * Release function-form `after()` work once the response body has closed.
 * All queued callbacks start together, matching Next.js' unbounded PromiseQueue.
 */
export declare function closeAfterResponse(ctx: UnifiedRequestContext): Promise<void>;
/**
 * Whether this request has function-form `after()` work that still needs to
 * observe the response body closing.
 *
 * Promise-form `after(promise)` is included because its continuation can
 * register a function-form `after()` before the promise settles. Function-form
 * work needs the body's close observed because its contract is "run once the
 * response has been sent". `resolveCompletion` stays non-null for as long as
 * any callback is queued or in flight, so checking it alongside the explicit
 * counters keeps this correct on re-entry after callbacks have started.
 */
export declare function requiresResponseCloseTracking(ctx: UnifiedRequestContext): boolean;
/**
 * Wrap a response so deferred `after()` callbacks start on stream completion
 * or cancellation. Skipped only when the body is marked fully buffered (see
 * `markFullyBufferedBody`) and nothing is currently registered — that lets
 * the runtime send it with an accurate `Content-Length` instead of chunked
 * transfer encoding.
 */
export declare function closeAfterResponseWithBody(response: Response, ctx: UnifiedRequestContext): Response;
/**
 * Run `fn` within a unified request context scope.
 * All shim modules will read/write their state from `ctx` for the
 * duration of the call, including async continuations.
 */
export declare function runWithRequestContext<T>(ctx: UnifiedRequestContext, fn: () => Promise<T>): Promise<T>;
export declare function runWithRequestContext<T>(ctx: UnifiedRequestContext, fn: () => T | Promise<T>): T | Promise<T>;
/**
 * Return the state's render dynamic latch. A state created before an HMR update
 * (a unified context, or the headers shim's fallback state, which persists on
 * globalThis) may predate the latch, so create it on first access, starting it
 * latched if the state has already recorded dynamic usage so that usage isn't
 * lost. Scopes cloned from a state must call this on the parent first so the
 * child shares the latch.
 *
 * @internal
 */
export declare function ensureRenderDynamicLatch(state: Pick<VinextHeadersShimState, "dynamicUsageDetected" | "renderDynamicLatch">): VinextHeadersShimState["renderDynamicLatch"];
/**
 * Run `fn` in a nested unified scope derived from the current request context.
 * Used by legacy runWith* wrappers to reset or override one sub-state while
 * preserving proper async isolation for continuations created inside `fn`.
 * The child scope is a shallow clone of the parent store, so untouched fields
 * keep sharing their existing references while overridden slices can be reset.
 *
 * @internal
 */
export declare function runWithUnifiedStateMutation<T>(mutate: (ctx: UnifiedRequestContext) => void, fn: () => Promise<T>): Promise<T>;
export declare function runWithUnifiedStateMutation<T>(mutate: (ctx: UnifiedRequestContext) => void, fn: () => T | Promise<T>): T | Promise<T>;
/**
 * Bind `fn` to the current request context, so it reads this request's state
 * even when it's called from another async context, such as a response
 * stream's pull.
 */
export declare function bindRequestContext<T>(fn: () => T): () => T;
/**
 * Get the current unified request context.
 * Returns the ALS store when inside a `runWithRequestContext()` scope,
 * or a fresh detached context otherwise. Unlike the legacy per-shim fallback
 * singletons, this detached value is ephemeral — mutations do not persist
 * across calls. This is intentional to prevent state leakage outside request
 * scopes.
 *
 * Only direct callers observe this detached fallback. Shim `_getState()`
 * helpers should continue to gate on `isInsideUnifiedScope()` and fall back
 * to their standalone ALS/fallback singletons outside the unified scope.
 * If called inside a standalone `runWithExecutionContext()` scope, the
 * detached context still reflects that inherited `executionContext`.
 */
export declare function getRequestContext(): UnifiedRequestContext;
/**
 * Check whether the current execution is inside a `runWithRequestContext()` scope.
 * Shim modules use this to decide whether to read from the unified store
 * or fall back to their own standalone ALS.
 */
export declare function isInsideUnifiedScope(): boolean;
//#endregion
export { markFullyBufferedBody, preserveFullyBufferedBodyMetadata };