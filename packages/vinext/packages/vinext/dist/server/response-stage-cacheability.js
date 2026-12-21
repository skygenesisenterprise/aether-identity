import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { VINEXT_PARAMS_HEADER, VINEXT_RENDERED_PATH_AND_SEARCH_HEADER } from "./headers.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { CACHEABILITY_REQUEST_STATE } from "../shims/cacheability-classification.js";
//#region src/server/response-stage-cacheability.ts
/**
* Run a response-stage render behind completed-response cache admission.
*
* Adapter registration and cacheability state live here so a shared transport
* hit can avoid loading the response stage and its application graph entirely.
*/
async function withResponseStageCacheability(options, render) {
	options.registerCacheAdapters();
	const adapter = getCdnCacheAdapter();
	let context = options.context;
	let cacheability;
	if (options.probeMode) {
		cacheability = await import("./cacheability-request.js");
		context = cacheability.createWorkerCacheabilityProbeContext(context, options.probeMode, adapter.responseVary, options.resolvedRoutePathname);
	} else if (options.cache === "shared" && (options.rawManifest != null || adapter.requiresCompletedResponseAdmission === true)) {
		cacheability = await import("./cacheability-request.js");
		context = cacheability.createWorkerCacheabilityAdmissionContext(context, options.request, options.rawManifest, options.buildId, adapter.requiresCompletedResponseAdmission === true, adapter.responseVary, options.resolvedRoutePathname, options.representation, { applyCompletedResponsePolicy: true });
	}
	const stripsRequestScopedHeaders = options.recomposesRequestScopedHeaders === true && options.cache === "shared" && !options.probeMode;
	if (!cacheability) {
		const rendered = await render(context);
		return stripsRequestScopedHeaders ? withoutRequestScopedHeaders(rendered, options.keepsParamsHeader === true) : rendered;
	}
	if (options.policyHeadersAppliedBeforeRender) cacheability.recordResponseStageCachePolicy(context, options.policyHeaders);
	const state = Reflect.get(context, CACHEABILITY_REQUEST_STATE);
	if (options.probeMode && options.forceDynamic && !options.policyHeaders?.length && state) state.patternDynamicReason = "dynamic = \"force-dynamic\"";
	const renderedResponse = await render(context);
	const rendered = stripsRequestScopedHeaders ? withoutRequestScopedHeaders(renderedResponse, options.keepsParamsHeader === true) : renderedResponse;
	const response = options.policyHeadersAppliedBeforeRender ? rendered : cacheability.applyResponseStageCachePolicy(rendered, context, options.policyHeaders);
	const complete = (candidate) => cacheability.finalizeWorkerCacheabilityResponse(candidate, context);
	const route = state?.route;
	if (!options.probeMode && state?.admission?.policy !== "manifest" && (route?.kind === "app-page" || route?.kind === "pages-page") && !(route.kind === "pages-page" && state?.outcome?.cacheable === false)) {
		const deferred = adapter.deferCompletedPageResponseAdmission?.(response, complete);
		if (deferred) return deferred;
	}
	return complete(response);
}
function withoutRequestScopedHeaders(response, keepsParams) {
	const dropsParams = !keepsParams && response.headers.has("X-Vinext-Params");
	if (!dropsParams && !response.headers.has("X-Vinext-Rendered-Path-And-Search")) return response;
	const headers = new Headers(response.headers);
	if (dropsParams) headers.delete(VINEXT_PARAMS_HEADER);
	headers.delete(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER);
	return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}));
}
//#endregion
export { withResponseStageCacheability };
