//#region src/cache/workers-cache-invalidation.ts
/**
* Whether `revalidateTag` marks its tags stale rather than expiring them.
*
* Next.js marks a tag stale whenever durations are passed, and expires it
* immediately when they are absent (`updateTag`, `revalidatePath`, the legacy
* single-argument `revalidateTag`) or `expire` is 0.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/lib/incremental-cache/file-system-cache.ts
*/
function isStaleTagInvalidation(durations) {
	return durations !== void 0 && !(typeof durations.expire === "number" && durations.expire <= 0);
}
function hasCacheMethod(value, name) {
	return value !== null && (typeof value === "object" || typeof value === "function") && name in value && typeof Reflect.get(value, name) === "function";
}
/**
* Mark matching Workers Cache responses stale so the edge keeps serving them
* while it refetches in the background. Local Miniflare does not implement
* `invalidate()` yet, so it falls back to a hard purge there. Returns
* `undefined` when the cache supports neither.
*/
function invalidateOrPurge(cache, options) {
	if (hasCacheMethod(cache, "invalidate")) return cache.invalidate(options);
	return hasCacheMethod(cache, "purge") ? cache.purge(options) : void 0;
}
//#endregion
export { hasCacheMethod, invalidateOrPurge, isStaleTagInvalidation };
