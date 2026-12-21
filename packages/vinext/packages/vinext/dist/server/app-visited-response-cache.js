import { parseRscRequestPath, stripRscCacheBustingSearchParam } from "./app-rsc-cache-busting.js";
import { AppElementsWire } from "./app-elements-wire.js";
import "./app-elements.js";
import { resolveCachedRscResponseExpiresAt } from "../shims/app-router-navigation.js";
//#region src/server/app-visited-response-cache.ts
const VISITED_RESPONSE_CACHE_TTL = 3e5;
const MAX_TRAVERSAL_CACHE_TTL = 18e5;
function hasNavigationResponseHistoryLifetime(snapshot) {
	const dynamicStaleTime = snapshot.completedDynamicStaleTimeSeconds ?? snapshot.dynamicStaleTimeSeconds;
	return dynamicStaleTime !== void 0 ? dynamicStaleTime > 0 : snapshot.serverStaleTime !== void 0;
}
function createVisitedResponseCacheEntry(options) {
	return {
		createdAt: options.now,
		...options.elements ? { elements: options.elements } : {},
		expiresAt: resolveCachedRscResponseExpiresAt(options.now, options.response, options.fallbackTtlMs ?? 3e5),
		...options.fromHydration === true ? { fromHydration: true } : {},
		mountedSlotsHeader: options.mountedSlotsHeader ?? null,
		params: options.params,
		response: options.response,
		reuseAfterHistoryRestore: options.reuseAfterHistoryRestore === true
	};
}
function isVisitedResponseCacheEntryFresh(entry, options) {
	if (options.navigationKind === "refresh") return false;
	if (options.navigationKind === "traverse") return options.now - entry.createdAt < MAX_TRAVERSAL_CACHE_TTL;
	return entry.expiresAt > options.now;
}
function normalizeVisitedResponseCacheLookupUrl(rscUrl) {
	try {
		const url = parseRscRequestPath(rscUrl);
		stripRscCacheBustingSearchParam(url);
		return `${url.pathname}${url.search}`;
	} catch {
		return null;
	}
}
function findVisitedResponseCacheEntry(cache, rscUrl, interceptionContext) {
	const exactCacheKey = AppElementsWire.encodeCacheKey(rscUrl, interceptionContext);
	const exactEntry = cache.get(exactCacheKey);
	if (exactEntry) return {
		cacheKey: exactCacheKey,
		entry: exactEntry
	};
	const normalizedTarget = normalizeVisitedResponseCacheLookupUrl(rscUrl);
	if (normalizedTarget === null) return null;
	for (const [cacheKey, entry] of cache) {
		const source = AppElementsWire.decodeCacheKey(cacheKey);
		if (source.interceptionContext !== interceptionContext) continue;
		if (normalizeVisitedResponseCacheLookupUrl(source.rscUrl) !== normalizedTarget) continue;
		return {
			cacheKey,
			entry
		};
	}
	return null;
}
function deleteVisitedResponseCacheEntry(cache, rscUrl, interceptionContext) {
	const match = findVisitedResponseCacheEntry(cache, rscUrl, interceptionContext);
	if (!match) return false;
	return cache.delete(match.cacheKey);
}
function deleteAllVisitedResponseCacheEntries(cache, rscUrl, interceptionContext) {
	let deleted = 0;
	while (deleteVisitedResponseCacheEntry(cache, rscUrl, interceptionContext)) deleted++;
	return deleted;
}
function revokeHistoryRestoreNavigationReuse(cache) {
	for (const entry of cache.values()) {
		if (entry.reuseAfterHistoryRestore) continue;
		entry.navigationReuseRevoked = true;
	}
}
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
function findVisitedResponseForFullPrefetch(cache, rscUrls, interceptionContext, mountedSlotsHeader) {
	for (const rscUrl of rscUrls) {
		const match = findVisitedResponseCacheEntry(cache, rscUrl, interceptionContext);
		if (match === null) continue;
		const { entry } = match;
		if (entry.elements === void 0 && entry.mountedSlotsHeader !== mountedSlotsHeader && (entry.response.mountedSlotsHeader ?? null) !== mountedSlotsHeader) continue;
		const navigationFresh = entry.fromHydration !== true && entry.navigationReuseRevoked !== true && (entry.elements !== void 0 || entry.mountedSlotsHeader === mountedSlotsHeader) && isVisitedResponseCacheEntryFresh(entry, {
			navigationKind: "navigate",
			now: Date.now()
		});
		return {
			navigatedAt: entry.response.receivedAt ?? entry.createdAt,
			navigationFreshUntil: navigationFresh ? entry.expiresAt : null,
			response: entry.elements === void 0 ? entry.response : {
				...entry.response,
				preparedElements: entry.elements
			}
		};
	}
	return null;
}
//#endregion
export { MAX_TRAVERSAL_CACHE_TTL, VISITED_RESPONSE_CACHE_TTL, createVisitedResponseCacheEntry, deleteAllVisitedResponseCacheEntries, deleteVisitedResponseCacheEntry, findVisitedResponseCacheEntry, findVisitedResponseForFullPrefetch, hasNavigationResponseHistoryLifetime, isVisitedResponseCacheEntryFresh, revokeHistoryRestoreNavigationReuse };
