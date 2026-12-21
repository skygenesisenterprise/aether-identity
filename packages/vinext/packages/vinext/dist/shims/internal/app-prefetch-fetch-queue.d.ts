//#region src/shims/internal/app-prefetch-fetch-queue.d.ts
export declare function releaseAppPrefetchFetchSlot(response: Response): void;
/**
 * Low-priority App Router prefetches share a small request queue. The consumer
 * must either snapshot the returned Response with snapshotRscResponse() or call
 * releaseAppPrefetchFetchSlot() when it drops the response without consuming it.
 *
 * `isWanted` is checked when a queued request reaches a free slot. Returning
 * false drops it without fetching, like a cancelled Next.js prefetch task. A
 * navigation that promotes the request skips the check.
 */
export declare function scheduleAppPrefetchFetch(fetcher: (signal: AbortSignal) => Promise<Response>, priority: "low" | "high", isWanted?: () => boolean): Promise<Response>;
/** Cancel a prefetch request that is still waiting for a slot; never aborts one in flight. */
export declare function cancelQueuedAppPrefetchFetch(promise: Promise<Response>): void;
/** Cancel a queued or in-flight prefetch request. No-op once it has settled. */
export declare function cancelAppPrefetchFetch(promise: Promise<Response> | undefined): void;
/**
 * Start a still-queued prefetch request immediately.
 *
 * A navigation that reuses an in-flight prefetch awaits that prefetch's
 * promise. When the request is only queued, the navigation would otherwise wait
 * for unrelated prefetch response bodies to finish before its own request even
 * starts — indefinitely if one of those streams stalls. A promoted request is
 * no longer a prefetch, it is the navigation, so it bypasses the concurrency
 * cap instead of waiting for a slot.
 *
 * No-op when the request has already started or was never queued.
 *
 * Also records a claim, live while `isCurrent` returns true, until the returned
 * function releases it; see `isAppPrefetchFetchClaimed`.
 */
export declare function promoteAppPrefetchFetch(promise: Promise<Response> | undefined, isCurrent?: () => boolean): () => void;
/**
 * Whether a current navigation is waiting on this prefetch. A staged prefetch
 * (route tree, then payload) hands navigation a promise that wraps its queued
 * requests, so promotion cannot reach them; they check this instead before
 * dropping themselves.
 *
 * `claimedBy` limits this to claims made up to that `getAppPrefetchFetchClaimSequence()`.
 */
export declare function isAppPrefetchFetchClaimed(promise: Promise<Response> | undefined, claimedBy?: number): boolean;
/** The sequence number of the latest claim on any prefetch. */
export declare function getAppPrefetchFetchClaimSequence(): number;
//#endregion