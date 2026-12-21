import { VINEXT_CACHEABILITY_PROBE_HEADER, VINEXT_CACHEABILITY_PROBE_QUERY_PARAM } from "./headers.js";
import { notFoundResponse } from "./http-error-responses.js";
import { cloneRequestWithHeaders, cloneRequestWithUrl, stripRequestUrlFragment } from "./request-pipeline.js";
import { runWithExecutionContext } from "../shims/request-context.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { validateCdnRequest } from "./cache-control.js";
import { createWorkerRevalidationContext } from "./worker-revalidation-context.js";
import { createWorkerPrerenderDiscoveryContext, createWorkerPrerenderReadinessResponse } from "./worker-prerender-discovery.js";
import { isSrvxAbsoluteFormTarget } from "./srvx-request-target.js";
import { handleRequestStageLocally, isPagesClientBuildFileRequest, pagesRequestStageBuildId, pagesRequestStagePrerenderSecret } from "./pages-request-stage-entry.js";
import { renderPagesResponse } from "./pages-response-stage-entry.js";
import { registerConfiguredCacheAdapters } from "virtual:vinext-cache-adapters";
import { __ensureInstrumentation } from "virtual:vinext-pages-request-entry";
import { __ensureInstrumentation as __ensureInstrumentation$1 } from "virtual:vinext-pages-response-entry";
import __cacheabilityManifest from "virtual:vinext-cacheability-manifest";
//#region src/server/pages-router-entry.ts
/** Router-specific single-entry Worker facade for vinext Pages Router. */
async function handleSingleStageRequest(request, env, platformCtx) {
	const ctxWithRevalidation = createWorkerRevalidationContext(platformCtx, (internalRequest, internalCtx) => handleSingleStageRequest(internalRequest, env, internalCtx), "worker");
	registerConfiguredCacheAdapters(env);
	const adapter = getCdnCacheAdapter();
	let ctx = createWorkerPrerenderDiscoveryContext(ctxWithRevalidation, request, pagesRequestStagePrerenderSecret);
	const readinessResponse = createWorkerPrerenderReadinessResponse(ctx, request);
	if (readinessResponse) {
		if (readinessResponse.status === 204) await Promise.all([__ensureInstrumentation(ctx), __ensureInstrumentation$1(ctx)]);
		return await validateCdnRequest(request) ?? readinessResponse;
	}
	const isClientBuildFile = isPagesClientBuildFileRequest(request, env, ctx);
	let finalize;
	if (!isClientBuildFile && request.headers.has("X-Vinext-Cacheability-Probe")) {
		const cacheability = await import("./cacheability-request.js");
		const probeContext = cacheability.createWorkerCacheabilityContext(ctx, request, pagesRequestStagePrerenderSecret, adapter.responseVary);
		if (probeContext !== ctx) {
			ctx = probeContext;
			finalize = cacheability.finalizeWorkerCacheabilityResponse;
			const probeUrl = new URL(request.url);
			probeUrl.searchParams.delete(VINEXT_CACHEABILITY_PROBE_QUERY_PARAM);
			request = cloneRequestWithUrl(request, probeUrl.toString());
			const headers = new Headers(request.headers);
			headers.delete(VINEXT_CACHEABILITY_PROBE_HEADER);
			request = cloneRequestWithHeaders(request, headers);
		}
	}
	const requiresCompletedResponseAdmission = adapter.requiresCompletedResponseAdmission === true;
	if (!finalize && !isClientBuildFile && (__cacheabilityManifest || requiresCompletedResponseAdmission)) {
		const cacheability = await import("./cacheability-request.js");
		const admissionContext = cacheability.createWorkerCacheabilityAdmissionContext(ctx, request, __cacheabilityManifest, pagesRequestStageBuildId, requiresCompletedResponseAdmission, adapter.responseVary);
		if (admissionContext !== ctx) {
			ctx = admissionContext;
			finalize = cacheability.finalizeWorkerCacheabilityResponse;
		}
	}
	const response = await handleRequestStageLocally(request, env, ctx, (stageRequest, stageEnv, stageCtx, props) => renderPagesResponse(stageRequest, stageEnv, stageCtx, props));
	return finalize ? finalize(response, ctx) : response;
}
var pages_router_entry_default = { fetch(request, env, ctx) {
	if (isSrvxAbsoluteFormTarget(request)) return Promise.resolve(notFoundResponse());
	const strippedRequest = stripRequestUrlFragment(request);
	const handle = () => handleSingleStageRequest(strippedRequest, env, ctx);
	return ctx && typeof ctx.waitUntil === "function" ? runWithExecutionContext(ctx, handle) : handle();
} };
//#endregion
export { pages_router_entry_default as default };
