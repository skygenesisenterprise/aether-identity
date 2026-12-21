//#region src/server/worker-revalidation-context.ts
function deriveExecutionContext(base, dispatchPagesRevalidate, isInternalPagesRevalidation, defaultHostRuntime) {
	return {
		waitUntil(promise) {
			if (typeof base?.waitUntil === "function") base.waitUntil(promise);
			else Promise.resolve(promise).catch(() => {});
		},
		...typeof base?.passThroughOnException === "function" ? { passThroughOnException() {
			base.passThroughOnException?.();
		} } : {},
		hostRuntime: base?.hostRuntime ?? defaultHostRuntime,
		...base?.cache === void 0 ? {} : { cache: base.cache },
		...base?.assets === void 0 ? {} : { assets: base.assets },
		...base?.trustedRevalidateOrigin === void 0 ? {} : { trustedRevalidateOrigin: base.trustedRevalidateOrigin },
		...base?.middlewareOrigin === void 0 ? {} : { middlewareOrigin: base.middlewareOrigin },
		dispatchPagesRevalidate,
		isInternalPagesRevalidation
	};
}
/**
* Add a request-local, in-process Pages revalidation dispatcher to a Worker
* execution context. Re-entering with the derived internal context preserves
* the authenticated protocol headers while keeping ordinary inbound requests
* on the normal header-scrubbing path.
*/
function createWorkerRevalidationContext(base, handleInternalRequest, defaultHostRuntime = "worker") {
	if (typeof base?.dispatchPagesRevalidate === "function") return base;
	const dispatchPagesRevalidate = (request) => handleInternalRequest(request, deriveExecutionContext(base, dispatchPagesRevalidate, true, defaultHostRuntime));
	return deriveExecutionContext(base, dispatchPagesRevalidate, false, defaultHostRuntime);
}
//#endregion
export { createWorkerRevalidationContext };
