import { CacheLifeConfig } from "../utils/cache-life-profiles.js";
import { _recordUseCacheRootParamRead, _registerCacheContextAccessor, getRegisteredCacheContext } from "./internal/cache-context-accessor.js";
//#region src/shims/cache-request-state.d.ts
/**
 * The built-in profiles merged with next.config `cacheLife`, baked in at
 * build time like Next.js's `process.env.__NEXT_CACHE_LIFE` define.
 */
export declare const cacheLifeProfiles: Record<string, CacheLifeConfig>;
export type UnstableCacheRevalidationMode = "foreground" | "background";
export type ActionRevalidationKind = 0 | 1 | 2;
type TagInvalidationDurations = {
  expire?: number;
} | undefined;
/** A CDN purge waiting for the request boundary, after its data-cache invalidation. */
export type PendingCdnTagInvalidation = Readonly<{
  tag: string;
  durations: TagInvalidationDurations;
  dataInvalidation: Promise<void>;
}>;
export type CacheState = {
  actionRevalidationKind: ActionRevalidationKind;
  /**
   * The request is an authorized on-demand revalidation (`res.revalidate()`).
   * Like Next.js's `workStore.isOnDemandRevalidate`, the data caches then skip
   * their reads but still execute and store fresh results. Set once when the
   * request context is created; nested scopes inherit it.
   */
  isOnDemandRevalidate: boolean;
  pendingCdnTagInvalidations: PendingCdnTagInvalidation[];
  pendingRevalidatedTags: Set<string>;
  pendingRevalidations: Set<Promise<void>>;
  requestScopedCacheLife: CacheLifeConfig | null;
  unstableCacheRevalidation: UnstableCacheRevalidationMode;
};
export declare const ACTION_DID_REVALIDATE_STATIC_AND_DYNAMIC = 1;
export declare const ACTION_DID_REVALIDATE_DYNAMIC_ONLY = 2;
export declare function _runWithCacheState<T>(fn: () => Promise<T>): Promise<T>;
export declare function _runWithCacheState<T>(fn: () => T | Promise<T>): T | Promise<T>;
export declare function _initRequestScopedCacheState(): void;
/**
 * Whether the current request is an authorized on-demand revalidation, so the
 * data caches must skip their reads (not their writes). Mirrors Next.js's
 * `workStore.isOnDemandRevalidate` checks in use-cache-wrapper, patch-fetch
 * and unstable-cache.
 *
 * @internal
 */
export declare function _isOnDemandRevalidate(): boolean;
export declare function markActionRevalidation(kind: ActionRevalidationKind): void;
export declare function getAndClearActionRevalidationKind(): ActionRevalidationKind;
/** @internal */
export declare function _markPendingRevalidatedTag(tag: string): void;
/** @internal */
export declare function _hasPendingRevalidatedTag(tags: readonly string[]): boolean;
/**
 * Record a cache invalidation that must finish before the current action or
 * route-handler request is finalized. The public revalidation APIs remain
 * synchronous, matching Next.js, while the request boundary owns the await.
 *
 * Returns false outside a request-like phase so standalone calls can retain
 * their historical background-work behavior without accumulating promises in
 * the process-global fallback state.
 *
 * @internal
 */
export declare function _queuePendingRevalidation(promise: Promise<void>): boolean;
/**
 * Defer the CDN purge for `tag` to the current Server Action or Route Handler
 * boundary, so the request sends one adapter call per cacheLife profile like
 * Next.js' `executeRevalidates`. Edge purges are rate limited (Workers Cache
 * allows 5 requests a minute per account), so per-call purges run out fast.
 *
 * Only those two phases defer: their executors always drain before the
 * request finishes. Once the response has closed, `after()` callbacks run
 * past the last drain, so they purge immediately too. Everywhere else returns
 * false and the caller purges immediately.
 *
 * @internal
 */
export declare function _queuePendingCdnTagInvalidation(tag: string, durations: TagInvalidationDurations, dataInvalidation: Promise<void>): boolean;
/**
 * Ask the CDN adapter to invalidate `tags`, logging rather than rethrowing a
 * failure. The data cache is already invalidated by then, so a failed edge
 * purge leaves edge-cached responses stale until they expire, and failing the
 * request would not change that. It would only report a committed Server
 * Action write as a failure.
 *
 * @internal
 */
export declare function _revalidateCdnTags(tags: string | string[], durations?: {
  expire?: number;
}): Promise<void>;
/**
 * Await and clear every cache invalidation queued in the current request,
 * then send the deferred CDN purges in batches. Clearing before awaiting also
 * lets a later drain observe work enqueued by an async continuation while
 * this batch is settling.
 *
 * @internal
 */
export declare function _drainPendingRevalidations(): Promise<void>;
export declare function _setRequestScopedCacheLife(config: CacheLifeConfig): void;
export declare function _peekRequestScopedCacheLife(): CacheLifeConfig | null;
export declare function _consumeRequestScopedCacheLife(): CacheLifeConfig | null;
/**
 * Capture access to the current request's cache-life slot for work that may
 * finish after the AsyncLocalStorage request scope has returned. RSC response
 * bodies are consumed by the server runtime later, so resolving the active
 * store from a stream-finalization callback can otherwise read a detached
 * context and lose cacheLife claims made while rendering the body.
 */
export declare function _captureRequestScopedCacheLifeAccessors(): {
  consume: () => CacheLifeConfig | null;
  peek: () => CacheLifeConfig | null;
};
/**
 * Run `fn` with the request's cache settings, including its revalidation mode,
 * but its own record of cache lives, so work
 * done on the request's behalf after the fact leaves the request untouched.
 */
export declare function runWithDetachedCacheObservations<T>(fn: () => Promise<T>): Promise<T>;
export declare function shouldServeStaleUnstableCacheEntry(): boolean;
//#endregion
export { type CacheLifeConfig, _recordUseCacheRootParamRead, _registerCacheContextAccessor, getRegisteredCacheContext };