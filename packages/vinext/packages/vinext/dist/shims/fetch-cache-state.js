import { getOrCreateAls } from "./internal/als-registry.js";
import { getRequestContext, isInsideUnifiedScope, runWithUnifiedStateMutation } from "./unified-request-context.js";
//#region src/shims/fetch-cache-state.ts
/**
* Request-scoped fetch cache state, kept apart from the fetch patching in
* fetch-cache.ts so modules that only read or update it, like next/cache,
* don't pull the patched fetch and its Node.js builtins into client graphs
* that import them.
*/
const _FALLBACK_KEY = Symbol.for("vinext.fetchCache.fallback");
const fetchCacheAls = getOrCreateAls("vinext.fetchCache.als");
function createFetchCacheState() {
	return {
		currentRequestTags: [],
		currentFetchSoftTags: [],
		currentFetchCacheMode: null,
		currentFetchRevalidate: null,
		currentForceDynamicFetchDefault: false,
		isDraftMode: false,
		dynamicFetchUrls: /* @__PURE__ */ new Set(),
		refreshStaleFetchesInForeground: false,
		isFetchDedupeActive: false,
		currentFetchDedupeEntries: /* @__PURE__ */ new Map(),
		nextFetchId: 1
	};
}
/**
* Process-wide state used only while the deprecated `withFetchCache()` is
* active, which marks it with `isFetchDedupeActive`.
*/
const fallbackFetchCacheState = globalThis[_FALLBACK_KEY] ??= createFetchCacheState();
function getFetchCacheState() {
	if (isInsideUnifiedScope()) return getRequestContext();
	const store = fetchCacheAls.getStore();
	if (store) return store;
	if (fallbackFetchCacheState.isFetchDedupeActive) return fallbackFetchCacheState;
	return createFetchCacheState();
}
/**
* Reset the fallback state for a new request.  Used by `withFetchCache()`
* in single-threaded contexts where ALS.run() isn't used.
*/
function resetFallbackFetchCacheState(isFetchDedupeActive) {
	Object.assign(fallbackFetchCacheState, createFetchCacheState(), { isFetchDedupeActive });
}
/**
* Append cache tags to the current request's collected tags.
*
* Mirrors Next.js's `propagateCacheLifeAndTagsToRevalidateStore`: tags declared
* inside a `"use cache"` function (via `cacheTag()`, persisted on the data cache
* entry) must also bubble up to the surrounding page / route-handler ISR entry
* so `revalidateTag()` / `revalidatePath()` can evict the rendered output, not
* just the inner data cache entry. Without this, a cached `"use cache"` result
* keeps being served from a stale page/route entry after its tag is revalidated
* (issue #1453). Tags are already encoded by the caller; deduped to match the
* tagged-fetch path. A no-op for empty input.
*/
function addCollectedRequestTags(tags) {
	if (tags.length === 0) return;
	const reqTags = getFetchCacheState().currentRequestTags;
	for (const tag of tags) if (!reqTags.includes(tag)) reqTags.push(tag);
}
/**
* Read the path-derived soft tags for the current render.
*
* Used by the "use cache" runtime to pass soft tags to the cache handler
* so that `revalidatePath()` invalidates "use cache" entries during the
* affected route's next request, even when the entry carries no hard tags.
*/
function getCurrentFetchSoftTags() {
	return getFetchCacheState().currentFetchSoftTags;
}
/**
* Run `fn` with the request's fetch settings but its own record of the tags and
* URLs its fetches touch, so work done on the request's behalf after the fact
* (a background regeneration) leaves the request's response untouched.
*/
function runWithDetachedFetchObservations(fn) {
	if (isInsideUnifiedScope()) return runWithUnifiedStateMutation((uCtx) => {
		uCtx.currentRequestTags = [];
		uCtx.dynamicFetchUrls = /* @__PURE__ */ new Set();
	}, fn);
	return fetchCacheAls.run({
		...getFetchCacheState(),
		currentRequestTags: [],
		dynamicFetchUrls: /* @__PURE__ */ new Set()
	}, fn);
}
//#endregion
export { addCollectedRequestTags, fallbackFetchCacheState, fetchCacheAls, getCurrentFetchSoftTags, getFetchCacheState, resetFallbackFetchCacheState, runWithDetachedFetchObservations };
