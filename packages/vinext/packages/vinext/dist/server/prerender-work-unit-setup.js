import { runInWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { workUnitAsyncStorage } from "../shims/internal/work-unit-async-storage.js";
import { isRouteCacheabilityProbe } from "../shims/cacheability-classification.js";
import { NO_STORE_CACHE_CONTROL } from "./cache-control.js";
//#region src/server/prerender-work-unit-setup.ts
/**
* Sets up the work unit async storage for App Router rendering.
*
* During ordinary Cache Components requests, wraps execution in a RequestStore.
* During build prerendering and authenticated cacheability probes, wraps
* execution in a PrerenderStore so dynamic APIs can suspend and the render
* owner can interrupt the attempt without exposing catchable framework errors
* to user code.
*
* Used by: app-rsc-entry.ts handler template.
*
*/
function runWithPrerenderWorkUnit(fn, options) {
	return runInWorkStoreScope(() => runWithWorkUnit(fn, options));
}
function runWithWorkUnit(fn, options) {
	if (process.env.VINEXT_PRERENDER === "1" || isRouteCacheabilityProbe()) {
		if (options?.cacheComponents !== true) return workUnitAsyncStorage.run({ type: "prerender-legacy" }, fn);
		return runWithPrerenderWorkUnitOwner(fn, options);
	}
	if (options?.cacheComponents === true) return workUnitAsyncStorage.run({ type: "request" }, fn);
	return fn();
}
async function runWithPrerenderWorkUnitOwner(fn, options) {
	const controller = new AbortController();
	const route = typeof options?.route === "function" ? options.route() : options?.route;
	let signalBailout;
	const bailout = new Promise((resolve) => {
		signalBailout = () => resolve({ kind: "bailout" });
	});
	const render = workUnitAsyncStorage.run({
		type: "prerender",
		renderSignal: controller.signal,
		route,
		signalPrerenderBailout: signalBailout
	}, fn);
	try {
		const result = await Promise.race([render.then((response) => ({
			kind: "response",
			response
		})), bailout]);
		if (result.kind === "response") return result.response;
		render.then((response) => response.body?.cancel()).catch(() => {});
		return new Response(null, { headers: { "Cache-Control": NO_STORE_CACHE_CONTROL } });
	} finally {
		controller.abort();
	}
}
//#endregion
export { runWithPrerenderWorkUnit };
