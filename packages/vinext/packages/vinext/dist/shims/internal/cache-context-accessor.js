//#region src/shims/internal/cache-context-accessor.ts
let getCacheContext = null;
function _registerCacheContextAccessor(fn) {
	getCacheContext = fn;
}
function getRegisteredCacheContext() {
	return getCacheContext?.() ?? null;
}
/** Record a root-param dependency on the active public `"use cache"` scope. */
function _recordUseCacheRootParamRead(name) {
	const context = getRegisteredCacheContext();
	if (context && context.variant !== "private") context.readRootParamNames?.add(name);
}
//#endregion
export { _recordUseCacheRootParamRead, _registerCacheContextAccessor, getRegisteredCacheContext };
