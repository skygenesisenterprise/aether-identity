import { AppElements } from "./app-elements-wire.js";
import "./app-elements.js";
import { CachedRscResponse } from "../shims/app-router-navigation.js";
//#region src/server/app-visited-response-cache.d.ts
type VisitedResponseCacheNavigationKind = "navigate" | "refresh" | "traverse";
export type VisitedResponseCacheEntry = {
  createdAt: number;
  elements?: AppElements;
  expiresAt: number;
  /**
   * Stored by initial hydration, which Next.js keeps out of its route cache
   * (outside Cache Components), so a visible Link still prefetches the URL.
   */
  fromHydration?: true;
  mountedSlotsHeader: string | null;
  /**
   * A history restore revoked navigation reuse. The entry stays only as the
   * BFCache that a full prefetch reads (see `findVisitedResponseForFullPrefetch`).
   */
  navigationReuseRevoked?: true;
  params: Record<string, string | string[]>;
  response: CachedRscResponse;
  reuseAfterHistoryRestore: boolean;
};
export declare const VISITED_RESPONSE_CACHE_TTL: number;
export declare const MAX_TRAVERSAL_CACHE_TTL: number;
export declare function hasNavigationResponseHistoryLifetime(snapshot: CachedRscResponse): boolean;
export declare function createVisitedResponseCacheEntry(options: {
  elements?: AppElements;
  fallbackTtlMs?: number;
  fromHydration?: boolean;
  now: number;
  mountedSlotsHeader?: string | null;
  params: Record<string, string | string[]>;
  response: CachedRscResponse;
  reuseAfterHistoryRestore?: boolean;
}): VisitedResponseCacheEntry;
export declare function isVisitedResponseCacheEntryFresh(entry: VisitedResponseCacheEntry, options: {
  navigationKind: VisitedResponseCacheNavigationKind;
  now: number;
}): boolean;
export declare function findVisitedResponseCacheEntry(cache: Map<string, VisitedResponseCacheEntry>, rscUrl: string, interceptionContext: string | null): {
  cacheKey: string;
  entry: VisitedResponseCacheEntry;
} | null;
export declare function deleteVisitedResponseCacheEntry(cache: Map<string, VisitedResponseCacheEntry>, rscUrl: string, interceptionContext: string | null): boolean;
export declare function deleteAllVisitedResponseCacheEntries(cache: Map<string, VisitedResponseCacheEntry>, rscUrl: string, interceptionContext: string | null): number;
export declare function revokeHistoryRestoreNavigationReuse(cache: Map<string, VisitedResponseCacheEntry>): void;
/**
 * Next.js fulfills a full prefetch from the BFCache, which holds the data of
 * every navigation, while it is within the static stale time of that
 * navigation (`attemptToFulfillDynamicSegmentFromBFCache`). Navigation reuse
 * that a history restore revoked does not matter here.
 *
 * Next.js dates a BFCache entry from its navigation, even one that committed an
 * older prefetched payload. Its re-prefetch of an expired route still waits for
 * a fresh route tree first, so a navigation made then fetches fresh data
 * (`client-cache.experimental.test.ts`, "re-use the cache for 5 minutes").
 * vinext seeds the full prefetch synchronously, so dating it from the
 * navigation would replay that expired payload. It dates from when the payload
 * arrived instead, which only costs a request Next.js might have saved.
 *
 * The match follows direct visited reuse: an entry with committed elements
 * replays them, because its raw response may be skip-pruned against the tree
 * it was requested from; otherwise the request-time or response-declared slot
 * context must match.
 */
export declare function findVisitedResponseForFullPrefetch(cache: Map<string, VisitedResponseCacheEntry>, rscUrls: readonly string[], interceptionContext: string | null, mountedSlotsHeader: string | null): {
  navigatedAt: number;
  navigationFreshUntil: number | null;
  response: CachedRscResponse;
} | null;
//#endregion