import { getOrCreateAls } from "./als-registry.js";
import { ensureRenderDynamicLatch, getRequestContext, isInsideUnifiedScope } from "../unified-request-context.js";
//#region src/shims/internal/headers-state.ts
function createRenderDynamicLatch() {
	return {
		dynamic: false,
		listeners: /* @__PURE__ */ new Set()
	};
}
const _FALLBACK_KEY = Symbol.for("vinext.nextHeadersShim.fallback");
const _g = globalThis;
const headersShimAls = getOrCreateAls("vinext.nextHeadersShim.als");
const _fallbackState = _g[_FALLBACK_KEY] ??= {
	headersContext: null,
	dynamicUsageDetected: false,
	renderDynamicLatch: createRenderDynamicLatch(),
	renderRequestApiUsage: /* @__PURE__ */ new Set(),
	connectionProbe: null,
	invalidDynamicUsageError: null,
	pendingSetCookies: [],
	draftModeCookieHeader: null,
	phase: "render"
};
function getHeadersShimState() {
	if (isInsideUnifiedScope()) return getRequestContext();
	return headersShimAls.getStore() ?? _fallbackState;
}
/**
* Dynamic usage flag — set when a component calls connection(), cookies(),
* headers(), or noStore() during rendering. When true, ISR caching is
* bypassed and the response gets Cache-Control: no-store.
*/
/**
* Mark the current render as requiring dynamic (uncached) rendering.
* Called by connection(), cookies(), headers(), and noStore().
*/
function markDynamicUsage() {
	const state = getHeadersShimState();
	if (state.headersContext?.forceStatic) return;
	state.dynamicUsageDetected = true;
	const latches = [ensureRenderDynamicLatch(state)];
	forEachConnectionProbeTarget(state, (target) => {
		target.dynamicUsageDetected = true;
		latches.push(ensureRenderDynamicLatch(target));
	});
	for (const latch of latches) latchRenderDynamic(latch);
}
function latchRenderDynamic(latch) {
	if (latch.dynamic) return;
	latch.dynamic = true;
	const listeners = [...latch.listeners];
	latch.listeners.clear();
	for (const listener of listeners) try {
		listener();
	} catch (error) {
		console.error(error);
	}
}
/** Whether the current render has used a dynamic API at any point so far. */
function isRenderDynamicLatched() {
	return ensureRenderDynamicLatch(getHeadersShimState()).dynamic;
}
/**
* Call `listener` once when the current render first uses a dynamic API.
* Returns an unsubscribe function. The listener never runs if the render is
* already latched; check `isRenderDynamicLatched()` first.
*/
function onRenderDynamicLatched(listener) {
	const latch = ensureRenderDynamicLatch(getHeadersShimState());
	if (latch.dynamic) return () => {};
	latch.listeners.add(listener);
	return () => {
		latch.listeners.delete(listener);
	};
}
function forEachConnectionProbeTarget(state, visit) {
	let target = state.connectionProbe?.dynamicUsageTarget ?? null;
	const seen = /* @__PURE__ */ new Set([state]);
	while (target && !seen.has(target)) {
		seen.add(target);
		visit(target);
		target = target.connectionProbe?.dynamicUsageTarget ?? null;
	}
}
function propagateInvalidDynamicUsageError(state, error) {
	forEachConnectionProbeTarget(state, (target) => {
		if (target.invalidDynamicUsageError == null) target.invalidDynamicUsageError = error;
	});
}
/**
* Record an invalid dynamic API use on `state`, keeping the first one, like
* Next.js's `workStore.invalidDynamicUsageError ??= error`.
*/
function recordInvalidDynamicUsageError(state, error) {
	state.invalidDynamicUsageError ??= error;
	propagateInvalidDynamicUsageError(state, error);
}
function markRenderRequestApiUsage(kind) {
	getHeadersShimState().renderRequestApiUsage.add(kind);
}
function throwIfStaticGenerationAccessError() {
	const accessError = getHeadersShimState().headersContext?.accessError;
	if (accessError) throw accessError;
}
/** Whether `error` is the error a `dynamic = "error"` render throws on a dynamic API read. */
function isStaticGenerationAccessError(error) {
	const accessError = getHeadersShimState().headersContext?.accessError;
	return accessError !== void 0 && error === accessError;
}
/** Symbol used by cache-runtime.ts to store the "use cache" ALS on globalThis */
const _USE_CACHE_ALS_KEY = Symbol.for("vinext.cacheRuntime.contextAls");
/** Symbol used by cache.ts to store the unstable_cache ALS on globalThis */
const _UNSTABLE_CACHE_ALS_KEY = Symbol.for("vinext.unstableCache.als");
function _getGlobalCacheScopeStore(key) {
	const value = Reflect.get(globalThis, key);
	if (!value || typeof value !== "object") return null;
	const getStore = Reflect.get(value, "getStore");
	if (typeof getStore !== "function") return null;
	return getStore.call(value);
}
function _getUseCacheGuardContext() {
	const store = _getGlobalCacheScopeStore(_USE_CACHE_ALS_KEY);
	if (!store || typeof store !== "object") return null;
	return store;
}
function _isInsidePublicUseCache() {
	const ctx = _getUseCacheGuardContext();
	return ctx !== null && ctx.variant !== "private";
}
function _isInsideUnstableCache() {
	return _getGlobalCacheScopeStore(_UNSTABLE_CACHE_ALS_KEY) === true;
}
/** Whether work is executing inside a cache boundary that owns its reuse. */
function isInsideAnyCacheScope() {
	return _getUseCacheGuardContext() !== null || _isInsideUnstableCache();
}
/** The error a dynamic request API throws inside a public "use cache". */
function createUseCacheAccessError(apiName) {
	return /* @__PURE__ */ new Error(`\`${apiName}\` cannot be called inside "use cache". If you need this data inside a cached function, call \`${apiName}\` outside and pass the required data as an argument.`);
}
/**
* Throw if the current execution is inside a "use cache" or unstable_cache()
* scope. Called by dynamic request APIs (headers, cookies, connection) to
* prevent request-specific data from being frozen into cached results.
*
* @param apiName - The name of the API being called (e.g. "connection()")
*/
function throwIfInsideCacheScope(apiName) {
	if (_isInsidePublicUseCache()) {
		const error = createUseCacheAccessError(apiName);
		try {
			const cacheCtx = _getUseCacheGuardContext();
			if (cacheCtx) cacheCtx.invalidDynamicUsageError = error;
			const ctx = getRequestContext();
			if (ctx) ctx.invalidDynamicUsageError = error;
			propagateInvalidDynamicUsageError(getHeadersShimState(), error);
		} catch {}
		throw error;
	}
	if (_isInsideUnstableCache()) {
		const error = /* @__PURE__ */ new Error(`\`${apiName}\` cannot be called inside a function cached with \`unstable_cache()\`. If you need this data inside a cached function, call \`${apiName}\` outside and pass the required data as an argument.`);
		try {
			const ctx = getRequestContext();
			if (ctx) ctx.invalidDynamicUsageError = error;
			propagateInvalidDynamicUsageError(getHeadersShimState(), error);
		} catch {}
		throw error;
	}
}
function getHeadersAccessPhase() {
	return getHeadersShimState().phase;
}
//#endregion
export { createRenderDynamicLatch, createUseCacheAccessError, getHeadersAccessPhase, getHeadersShimState, headersShimAls, isInsideAnyCacheScope, isRenderDynamicLatched, isStaticGenerationAccessError, markDynamicUsage, markRenderRequestApiUsage, onRenderDynamicLatched, recordInvalidDynamicUsageError, throwIfInsideCacheScope, throwIfStaticGenerationAccessError };
