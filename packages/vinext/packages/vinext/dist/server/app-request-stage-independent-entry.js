import { VINEXT_PRERENDER_SECRET_HEADER, VINEXT_REVALIDATE_HOST_HEADER } from "../utils/protocol-headers.js";
import "./app-rsc-vary.js";
import { VINEXT_CACHEABILITY_PROBE_QUERY_PARAM, VINEXT_EXPECTED_WORKER_VERSION_HEADER } from "./headers.js";
import { badRequestResponse } from "./http-error-responses.js";
import { cloneRequestWithHeaders, cloneRequestWithUrl, filterInternalHeaders, guardProtocolRelativeUrl } from "./request-pipeline.js";
import { assetPrefixPathname } from "../utils/asset-prefix.js";
import { runWithExecutionContext } from "../shims/request-context.js";
import "./server-globals.js";
import { getExplicitCdnCacheAdapter } from "../shims/cdn-cache-state.js";
import { applyCdnResponseIdentityHeaders, validateCdnRequest } from "./cache-control.js";
import { registerLazyDataCacheHandler } from "../shims/cache-handler.js";
import { readImageOptimizationSignal } from "./image-optimization.js";
import { consumeFrameworkRequestRoute, traceFrameworkRequest } from "./request-tracing.js";
import { createStaticAssetRequest, resolveStaticAssetSignal } from "./worker-utils.js";
import { readTrustedPrerenderStateFromHeaders } from "./prerender-route-params.js";
import { resolveClientBuildFile } from "./client-build-files.js";
import { createWorkerRevalidationContext } from "./worker-revalidation-context.js";
import { createWorkerPrerenderDiscoveryContext, createWorkerPrerenderReadinessResponse } from "./worker-prerender-discovery.js";
import requestRscHandler, { __assetPrefix, __basePath, __clientBuildFiles, __ensureHybridPagesApplication, __ensureInstrumentation, __imageAllowedWidths, __imageConfig, __prerenderSecret } from "virtual:vinext-app-request-entry";
import * as configuredCdnCacheAdapters from "virtual:vinext-cdn-cache-adapter";
import { registerConfiguredImageOptimizer } from "virtual:vinext-image-adapters";
//#region src/server/app-request-stage-independent-entry.ts
const clientBuildFiles = new Set(__clientBuildFiles);
const assetPathPrefix = assetPrefixPathname(__assetPrefix);
const rejectResponseStage = () => Promise.resolve(new Response(null, { status: 404 }));
function handleRequestStage(request, env, ctx, dispatchResponseStage) {
	const originalRequest = request;
	const handleStage = async () => {
		await __ensureInstrumentation(ctx);
		const url = new URL(request.url);
		return traceFrameworkRequest({
			callback: () => handleRequest(request, env, ctx, dispatchResponseStage, ctx?.assets).then((response) => applyCdnResponseIdentityHeaders(response, originalRequest)),
			getStatus: (response) => response?.status,
			headers: request.headers,
			isRsc: request.headers.get("RSC") === "1",
			method: request.method,
			target: url.pathname + url.search
		});
	};
	return ctx ? runWithExecutionContext(ctx, handleStage) : handleStage();
}
async function handleRequest(request, env, platformCtx, dispatchResponseStage, assets) {
	let ctx = platformCtx?.trustedRevalidateOrigin ? platformCtx : createWorkerRevalidationContext(platformCtx, (internalRequest, internalCtx) => handleRequest(internalRequest, env, internalCtx, dispatchResponseStage, assets), "node");
	configuredCdnCacheAdapters.registerConfiguredCacheAdapters(env);
	assets ??= getExplicitCdnCacheAdapter()?.assets;
	if (configuredCdnCacheAdapters.hasConfiguredDataCache) registerLazyDataCacheHandler(async () => {
		(await import("virtual:vinext-cache-adapters")).registerConfiguredCacheAdapters(env);
	});
	registerConfiguredImageOptimizer(env);
	const requestCtx = ctx;
	ctx = createWorkerPrerenderDiscoveryContext(ctx, request, __prerenderSecret);
	const readinessResponse = createWorkerPrerenderReadinessResponse(ctx, request);
	let didValidateCdnRequest = false;
	if (readinessResponse) {
		const validationResponse = await validateCdnRequest(request);
		if (validationResponse) return validationResponse;
		didValidateCdnRequest = true;
		if (readinessResponse.status !== 204) return readinessResponse;
		await __ensureHybridPagesApplication(ctx);
	}
	let probeMode = null;
	let probeRoute = null;
	if (request.headers.has("X-Vinext-Cacheability-Probe")) {
		const { readWorkerCacheabilityProbeMode, readWorkerCacheabilityProbeRoute } = await import("./cacheability-request.js");
		probeMode = readWorkerCacheabilityProbeMode(request, __prerenderSecret);
		if (probeMode) {
			probeRoute = readWorkerCacheabilityProbeRoute(request);
			const probeUrl = new URL(request.url);
			probeUrl.searchParams.delete(VINEXT_CACHEABILITY_PROBE_QUERY_PARAM);
			request = cloneRequestWithUrl(request, probeUrl.href);
		}
	}
	if (!didValidateCdnRequest) {
		const cdnValidationResponse = await validateCdnRequest(request);
		if (cdnValidationResponse) return cdnValidationResponse;
	}
	const url = new URL(request.url);
	const protocolRelativeGuard = guardProtocolRelativeUrl(url.pathname, url.search);
	if (protocolRelativeGuard) return protocolRelativeGuard;
	try {
		decodeURIComponent(url.pathname);
	} catch {
		return badRequestResponse();
	}
	if (assets && (request.method === "GET" || request.method === "HEAD")) {
		const clientBuildFile = resolveClientBuildFile(url.pathname, __basePath, clientBuildFiles);
		if (clientBuildFile) return await assets.fetch(createStaticAssetRequest(clientBuildFile, request));
	}
	const trustedPrerenderState = readTrustedPrerenderStateFromHeaders(request.headers, __prerenderSecret);
	const filteredHeaders = ctx.isInternalPagesRevalidation ? new Headers(request.headers) : filterInternalHeaders(request.headers);
	filteredHeaders.delete(VINEXT_PRERENDER_SECRET_HEADER);
	filteredHeaders.delete(VINEXT_REVALIDATE_HOST_HEADER);
	if (readinessResponse?.status === 204) {
		const expectedWorkerVersion = request.headers.get(VINEXT_EXPECTED_WORKER_VERSION_HEADER);
		if (expectedWorkerVersion) filteredHeaders.set(VINEXT_EXPECTED_WORKER_VERSION_HEADER, expectedWorkerVersion);
	}
	request = cloneRequestWithHeaders(request, filteredHeaders);
	let responseStageDispatched = false;
	const trackedDispatchResponseStage = (stageRequest, props, options) => {
		responseStageDispatched = true;
		const response = dispatchResponseStage(stageRequest, props, options);
		return props.kind === "app-full-request" ? response.then(consumeFrameworkRequestRoute) : response;
	};
	const handle = () => requestRscHandler(request, ctx, trackedDispatchResponseStage, probeMode, ctx.isPrerenderPathDiscovery === true, trustedPrerenderState);
	let response = await runWithExecutionContext(ctx, handle);
	const imageSignal = assets ? readImageOptimizationSignal(response) : null;
	if (imageSignal && assets) {
		const { fetchSignalledPublicFile, serveWorkerImageOptimization } = await import("./worker-image-optimization.js");
		response = await serveWorkerImageOptimization(request, imageSignal, __imageAllowedWidths, __imageConfig, {
			assets,
			basePath: __basePath,
			assetPathPrefix,
			clientBuildFiles,
			fetchPublicFile: async (sourceRequest) => fetchSignalledPublicFile(await runWithExecutionContext(requestCtx, () => requestRscHandler(sourceRequest, requestCtx, rejectResponseStage, null, false, null)), sourceRequest, assets)
		});
	} else if (assets) {
		const assetResponse = await resolveStaticAssetSignal(response, { fetchAsset: (path, requestHeaders) => Promise.resolve(assets.fetch(createStaticAssetRequest(path, request, requestHeaders))) });
		if (assetResponse) response = assetResponse;
	}
	if (probeMode && probeRoute && !responseStageDispatched) {
		const { finalizeRequestStageCacheabilityProbe } = await import("./cacheability-request.js");
		response = finalizeRequestStageCacheabilityProbe(response, {
			mode: probeMode,
			responseStageDispatched,
			route: probeRoute
		});
	}
	return response;
}
//#endregion
export { handleRequestStage };
