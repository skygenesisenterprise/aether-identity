import { FetchCacheMode, FetchCacheState, addCollectedRequestTags, getCurrentFetchSoftTags, runWithDetachedFetchObservations } from "./fetch-cache-state.js";
//#region src/shims/fetch-cache.d.ts
type NextFetchOptions = {
  revalidate?: number | false;
  tags?: string[];
};
declare global {
  interface RequestInit {
    next?: NextFetchOptions;
  }
}
/** @internal Reset dedup state — exposed for test isolation only. */
export declare function _resetPendingRefetches(): void;
export declare function peekDynamicFetchObservations(): string[];
export declare function consumeDynamicFetchObservations(): string[];
/**
 * Get tags collected during the current render pass.
 * Useful for associating page-level cache entries with all the
 * fetch tags used during rendering.
 */
export declare function getCollectedFetchTags(): string[];
/**
 * Set path-derived implicit tags for fetch cache reads in the current render.
 *
 * These are intentionally not persisted on fetch entries. They mirror Next.js
 * `softTags`: `revalidatePath()` should make a fetch miss while rendering the
 * affected route, without permanently coupling a shared fetch entry to one path.
 */
export declare function setCurrentFetchSoftTags(tags: string[]): void;
export declare function setCurrentFetchCacheMode(mode: FetchCacheMode | null): void;
export declare function setCurrentFetchRevalidate(revalidate: number | null): void;
export declare function setCurrentForceDynamicFetchDefault(enabled: boolean): void;
/** Mark the current Pages Router render as a preview/draft render. */
export declare function setCurrentFetchDraftMode(enabled: boolean): void;
export declare function setRefreshStaleFetchesInForeground(enabled: boolean): void;
/**
 * Install the patched fetch and reset per-request tag state.
 * Returns a cleanup function that clears tags.
 *
 * @deprecated Prefer `runWithFetchCache()` which uses `AsyncLocalStorage.run()`
 * for proper per-request isolation in concurrent environments.
 *
 * Usage:
 *   const cleanup = withFetchCache();
 *   try { await render(); } finally { cleanup(); }
 */
export declare function withFetchCache(): () => void;
/**
 * Run an async function with patched fetch caching enabled.
 * Uses `AsyncLocalStorage.run()` for proper per-request isolation
 * of collected fetch tags in concurrent server environments.
 */
export declare function runWithFetchCache<T>(fn: () => Promise<T>): Promise<T>;
/**
 * Activate per-render fetch memoization without resetting request fetch tags.
 * Next.js request memoization is scoped to React render work, not the whole
 * request pipeline, so route handlers and middleware stay observable.
 *
 * ALS scope lifetime: when `fn` returns synchronously (e.g. wrapping a
 * `renderToReadableStream` call), the ALS scope established here only covers
 * the synchronous portion. Any fetch work that happens later during async
 * stream consumption falls back to the parent ALS store, which is fine when
 * the parent already activated dedupe (the common dispatch case) but means
 * standalone callers must keep the dedupe scope alive across consumption.
 */
export declare function runWithFetchDedupe<T>(fn: () => T): T;
export declare function runWithFetchDedupe<T>(fn: () => Promise<T>): Promise<T>;
/**
 * Install the patched fetch without creating a standalone ALS scope.
 *
 * `runWithFetchCache()` is the standalone helper: it installs the patch and
 * creates an isolated per-request tag store. The unified request context owns
 * that isolation itself via `currentRequestTags`, so callers inside
 * `runWithRequestContext()` only need the process-global fetch monkey-patch.
 */
export declare function ensureFetchPatch(): void;
/**
 * Get the original (unpatched) fetch function.
 * Useful for internal code that should bypass caching.
 */
export declare function getOriginalFetch(): typeof globalThis.fetch;
//#endregion
export { type FetchCacheMode, type FetchCacheState, addCollectedRequestTags, getCurrentFetchSoftTags, runWithDetachedFetchObservations };