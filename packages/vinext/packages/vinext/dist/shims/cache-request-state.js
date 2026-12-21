import { getOrCreateAls } from "./internal/als-registry.js";
import { getRequestContext, isInsideUnifiedScope, runWithUnifiedStateMutation } from "./unified-request-context.js";
import { parseCacheLifeProfiles } from "../utils/cache-life-profiles.js";
import { getCdnCacheAdapter } from "./cdn-cache.js";
import { getHeadersAccessPhase } from "./internal/headers-state.js";
import { _recordUseCacheRootParamRead, _registerCacheContextAccessor, getRegisteredCacheContext } from "./internal/cache-context-accessor.js";
//#region src/shims/cache-request-state.ts
/**
* The built-in profiles merged with next.config `cacheLife`, baked in at
* build time like Next.js's `process.env.__NEXT_CACHE_LIFE` define.
*/
const cacheLifeProfiles = parseCacheLifeProfiles(process.env.__VINEXT_CACHE_LIFE_PROFILES);
const FALLBACK_KEY = Symbol.for("vinext.cache.fallback");
const globalState = globalThis;
const cacheAls = getOrCreateAls("vinext.cache.als");
const ACTION_DID_NOT_REVALIDATE = 0;
const ACTION_DID_REVALIDATE_STATIC_AND_DYNAMIC = 1;
const ACTION_DID_REVALIDATE_DYNAMIC_ONLY = 2;
const fallbackState = globalState[FALLBACK_KEY] ??= {
	actionRevalidationKind: ACTION_DID_NOT_REVALIDATE,
	isOnDemandRevalidate: false,
	pendingCdnTagInvalidations: [],
	pendingRevalidatedTags: /* @__PURE__ */ new Set(),
	pendingRevalidations: /* @__PURE__ */ new Set(),
	requestScopedCacheLife: null,
	unstableCacheRevalidation: "foreground"
};
function getCacheState() {
	if (isInsideUnifiedScope()) return getRequestContext();
	return cacheAls.getStore() ?? fallbackState;
}
function _runWithCacheState(fn) {
	if (isInsideUnifiedScope()) return runWithUnifiedStateMutation((context) => {
		context.actionRevalidationKind = ACTION_DID_NOT_REVALIDATE;
		context.requestScopedCacheLife = null;
		context.unstableCacheRevalidation = "foreground";
	}, fn);
	const state = {
		actionRevalidationKind: ACTION_DID_NOT_REVALIDATE,
		isOnDemandRevalidate: false,
		pendingCdnTagInvalidations: [],
		pendingRevalidatedTags: /* @__PURE__ */ new Set(),
		pendingRevalidations: /* @__PURE__ */ new Set(),
		requestScopedCacheLife: null,
		unstableCacheRevalidation: "foreground"
	};
	return cacheAls.run(state, fn);
}
function _initRequestScopedCacheState() {
	const state = getCacheState();
	state.actionRevalidationKind = ACTION_DID_NOT_REVALIDATE;
	state.requestScopedCacheLife = null;
}
/**
* Whether the current request is an authorized on-demand revalidation, so the
* data caches must skip their reads (not their writes). Mirrors Next.js's
* `workStore.isOnDemandRevalidate` checks in use-cache-wrapper, patch-fetch
* and unstable-cache.
*
* @internal
*/
function _isOnDemandRevalidate() {
	return getCacheState().isOnDemandRevalidate === true;
}
function markActionRevalidation(kind) {
	if (getHeadersAccessPhase() !== "action") return;
	const state = getCacheState();
	state.actionRevalidationKind = state.actionRevalidationKind === 1 ? 1 : kind;
}
function getAndClearActionRevalidationKind() {
	const state = getCacheState();
	const kind = state.actionRevalidationKind;
	state.actionRevalidationKind = ACTION_DID_NOT_REVALIDATE;
	return kind;
}
function hasRequestScopedCacheState() {
	if (isInsideUnifiedScope() || cacheAls.getStore() !== void 0) return true;
	const phase = getHeadersAccessPhase();
	return phase === "action" || phase === "route-handler";
}
/** @internal */
function _markPendingRevalidatedTag(tag) {
	if (!hasRequestScopedCacheState()) return;
	getCacheState().pendingRevalidatedTags.add(tag);
}
/** @internal */
function _hasPendingRevalidatedTag(tags) {
	if (!hasRequestScopedCacheState()) return false;
	const pendingTags = getCacheState().pendingRevalidatedTags;
	return tags.some((tag) => pendingTags.has(tag));
}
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
function _queuePendingRevalidation(promise) {
	if (!hasRequestScopedCacheState()) return false;
	getCacheState().pendingRevalidations.add(promise);
	promise.catch(() => {});
	return true;
}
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
function _queuePendingCdnTagInvalidation(tag, durations, dataInvalidation) {
	const phase = getHeadersAccessPhase();
	if (phase !== "action" && phase !== "route-handler") return false;
	if (isInsideUnifiedScope() && getRequestContext().afterContext.responseClosed) return false;
	getCacheState().pendingCdnTagInvalidations.push({
		tag,
		durations,
		dataInvalidation
	});
	return true;
}
/**
* Ask the CDN adapter to invalidate `tags`, logging rather than rethrowing a
* failure. The data cache is already invalidated by then, so a failed edge
* purge leaves edge-cached responses stale until they expire, and failing the
* request would not change that. It would only report a committed Server
* Action write as a failure.
*
* @internal
*/
async function _revalidateCdnTags(tags, durations) {
	try {
		await getCdnCacheAdapter().revalidateTag(tags, durations);
	} catch (error) {
		console.error("[vinext] CDN cache invalidation failed; edge-cached responses may stay stale until they expire:", error);
	}
}
async function flushCdnTagInvalidations(invalidations) {
	if (invalidations.length === 0) return;
	const settled = await Promise.allSettled(invalidations.map(({ dataInvalidation }) => dataInvalidation));
	const batches = /* @__PURE__ */ new Map();
	invalidations.forEach(({ tag, durations }, index) => {
		if (settled[index].status === "rejected") return;
		const key = durations === void 0 ? "" : JSON.stringify(durations);
		let batch = batches.get(key);
		if (!batch) {
			batch = {
				durations,
				tags: /* @__PURE__ */ new Set()
			};
			batches.set(key, batch);
		}
		batch.tags.add(tag);
	});
	await Promise.all([...batches.values()].map(({ durations, tags }) => _revalidateCdnTags([...tags], durations)));
}
/**
* Await and clear every cache invalidation queued in the current request,
* then send the deferred CDN purges in batches. Clearing before awaiting also
* lets a later drain observe work enqueued by an async continuation while
* this batch is settling.
*
* @internal
*/
async function _drainPendingRevalidations() {
	const state = getCacheState();
	let didReject = false;
	let firstRejection;
	while (state.pendingRevalidations.size > 0 || state.pendingCdnTagInvalidations.length > 0) {
		const pending = [...state.pendingRevalidations];
		state.pendingRevalidations.clear();
		const cdnInvalidations = state.pendingCdnTagInvalidations.splice(0);
		const results = await Promise.allSettled(pending);
		for (const result of results) if (result.status === "rejected" && !didReject) {
			didReject = true;
			firstRejection = result.reason;
		}
		await flushCdnTagInvalidations(cdnInvalidations);
	}
	if (didReject) throw firstRejection;
}
function mergeCacheLife(current, config) {
	if (current === null) return { ...config };
	if (config.stale !== void 0) current.stale = current.stale !== void 0 ? Math.min(current.stale, config.stale) : config.stale;
	if (config.revalidate !== void 0) current.revalidate = current.revalidate !== void 0 ? Math.min(current.revalidate, config.revalidate) : config.revalidate;
	if (config.expire !== void 0) current.expire = current.expire !== void 0 ? Math.min(current.expire, config.expire) : config.expire;
	return current;
}
function _setRequestScopedCacheLife(config) {
	const state = getCacheState();
	state.requestScopedCacheLife = mergeCacheLife(state.requestScopedCacheLife, config);
}
function _peekRequestScopedCacheLife() {
	const config = getCacheState().requestScopedCacheLife;
	return config === null ? null : { ...config };
}
function _consumeRequestScopedCacheLife() {
	const state = getCacheState();
	const config = state.requestScopedCacheLife;
	state.requestScopedCacheLife = null;
	return config;
}
/**
* Capture access to the current request's cache-life slot for work that may
* finish after the AsyncLocalStorage request scope has returned. RSC response
* bodies are consumed by the server runtime later, so resolving the active
* store from a stream-finalization callback can otherwise read a detached
* context and lose cacheLife claims made while rendering the body.
*/
function _captureRequestScopedCacheLifeAccessors() {
	const state = getCacheState();
	return {
		consume() {
			const config = state.requestScopedCacheLife;
			state.requestScopedCacheLife = null;
			return config;
		},
		peek() {
			const config = state.requestScopedCacheLife;
			return config === null ? null : { ...config };
		}
	};
}
/**
* Run `fn` with the request's cache settings, including its revalidation mode,
* but its own record of cache lives, so work
* done on the request's behalf after the fact leaves the request untouched.
*/
function runWithDetachedCacheObservations(fn) {
	if (isInsideUnifiedScope()) return runWithUnifiedStateMutation((context) => {
		context.requestScopedCacheLife = null;
	}, fn);
	return cacheAls.run({
		...getCacheState(),
		requestScopedCacheLife: null
	}, fn);
}
function shouldServeStaleUnstableCacheEntry() {
	return getCacheState().unstableCacheRevalidation === "background";
}
//#endregion
export { ACTION_DID_REVALIDATE_DYNAMIC_ONLY, ACTION_DID_REVALIDATE_STATIC_AND_DYNAMIC, _captureRequestScopedCacheLifeAccessors, _consumeRequestScopedCacheLife, _drainPendingRevalidations, _hasPendingRevalidatedTag, _initRequestScopedCacheState, _isOnDemandRevalidate, _markPendingRevalidatedTag, _peekRequestScopedCacheLife, _queuePendingCdnTagInvalidation, _queuePendingRevalidation, _recordUseCacheRootParamRead, _registerCacheContextAccessor, _revalidateCdnTags, _runWithCacheState, _setRequestScopedCacheLife, cacheLifeProfiles, getAndClearActionRevalidationKind, getRegisteredCacheContext, markActionRevalidation, runWithDetachedCacheObservations, shouldServeStaleUnstableCacheEntry };
