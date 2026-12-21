import { VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, VINEXT_PRERENDER_SECRET_HEADER, VINEXT_REVALIDATE_HOST_HEADER } from "../utils/protocol-headers.js";
import "./app-rsc-vary.js";
import { VINEXT_CACHEABILITY_PROBE_QUERY_PARAM } from "./headers.js";
import { badRequestResponse, notFoundResponse, notFoundStaticAssetResponse } from "./http-error-responses.js";
import { cloneRequestWithHeaders, cloneRequestWithUrl, filterInternalHeaders, guardProtocolRelativeUrl } from "./request-pipeline.js";
import { assetPrefixPathname, isNextStaticPath } from "../utils/asset-prefix.js";
import { runWithExecutionContext } from "../shims/request-context.js";
import "./server-globals.js";
import { getCdnCacheAdapter } from "../shims/cdn-cache.js";
import { applyCdnResponseIdentityHeaders, validateCdnRequest } from "./cache-control.js";
import { readImageOptimizationSignal } from "./image-optimization.js";
import { traceFrameworkRequest } from "./request-tracing.js";
import { createStaticAssetRequest, resolveStaticAssetSignal } from "./worker-utils.js";
import { readTrustedPrerenderRouteParams, serializePrerenderRouteParamsHeader } from "./prerender-route-params.js";
import { resolveClientBuildFile } from "./client-build-files.js";
import { createWorkerRevalidationContext } from "./worker-revalidation-context.js";
import { createWorkerPrerenderDiscoveryContext, createWorkerPrerenderReadinessResponse } from "./worker-prerender-discovery.js";
import { registerConfiguredImageOptimizer } from "virtual:vinext-image-adapters";
import { registerConfiguredCacheAdapters } from "virtual:vinext-cache-adapters";
import rscHandler, { __assetPrefix, __basePath, __cacheabilityManifest, __clientBuildFiles, __ensureHybridPagesApplication, __ensureInstrumentation, __imageAllowedWidths, __imageConfig, __prerenderSecret } from "virtual:vinext-rsc-entry";
//#region src/server/app-router-entry.ts
const __workerBasePath = typeof __basePath === "string" ? __basePath : "";
const __workerClientBuildFiles = new Set(Array.isArray(__clientBuildFiles) ? __clientBuildFiles : []);
const __workerAssetPathPrefix = assetPrefixPathname(typeof __assetPrefix === "string" ? __assetPrefix : "");
function isPotentialCompletedAdmissionRequest(request) {
	if (request.method !== "GET" && request.method !== "HEAD") return false;
	if (request.headers.has("next-action") || request.headers.has("x-rsc-action")) return false;
	return true;
}
var app_router_entry_default = {
	__ensureInstrumentation,
	async fetch(request, env, ctx) {
		const handleFetch = async () => {
			await __ensureInstrumentation(ctx);
			const url = new URL(request.url);
			return traceFrameworkRequest({
				callback: async () => applyCdnResponseIdentityHeaders(await handleRequest(request, env, ctx), request),
				getStatus: (response) => response?.status,
				headers: request.headers,
				isRsc: request.headers.get("RSC") === "1",
				method: request.method,
				target: url.pathname + url.search
			});
		};
		return ctx ? runWithExecutionContext(ctx, handleFetch) : handleFetch();
	}
};
async function handleRequest(request, env, platformCtx) {
	const requestCtx = platformCtx?.trustedRevalidateOrigin ? platformCtx : createWorkerRevalidationContext(platformCtx, (internalRequest, internalCtx) => handleRequest(internalRequest, env, internalCtx));
	registerConfiguredCacheAdapters(env);
	const cdnCacheAdapter = getCdnCacheAdapter();
	const assets = platformCtx?.assets ?? cdnCacheAdapter.assets ?? env?.ASSETS;
	let ctx = createWorkerPrerenderDiscoveryContext(requestCtx, request, __prerenderSecret);
	const readinessResponse = createWorkerPrerenderReadinessResponse(ctx, request);
	if (readinessResponse) {
		if (readinessResponse.status === 204) await __ensureHybridPagesApplication(ctx);
		return await validateCdnRequest(request) ?? readinessResponse;
	}
	let finalizeCacheabilityResponse;
	if (request.headers.has("X-Vinext-Cacheability-Probe")) {
		const cacheability = await import("./cacheability-request.js");
		const probeContext = cacheability.createWorkerCacheabilityContext(ctx, request, __prerenderSecret, cdnCacheAdapter.responseVary);
		if (probeContext !== ctx) {
			ctx = probeContext;
			finalizeCacheabilityResponse = cacheability.finalizeWorkerCacheabilityResponse;
			const probeUrl = new URL(request.url);
			if (probeUrl.searchParams.has("__vinext_cacheability_probe")) {
				probeUrl.searchParams.delete(VINEXT_CACHEABILITY_PROBE_QUERY_PARAM);
				request = cloneRequestWithUrl(request, probeUrl.href);
			}
		}
	}
	const requiresCompletedResponseAdmission = cdnCacheAdapter.requiresCompletedResponseAdmission === true;
	if (!finalizeCacheabilityResponse && (__cacheabilityManifest || requiresCompletedResponseAdmission) && isPotentialCompletedAdmissionRequest(request)) {
		const cacheability = await import("./cacheability-request.js");
		const admissionContext = cacheability.createWorkerCacheabilityAdmissionContext(ctx, request, __cacheabilityManifest, process.env.__VINEXT_BUILD_ID, requiresCompletedResponseAdmission, cdnCacheAdapter.responseVary);
		if (admissionContext !== ctx) {
			ctx = admissionContext;
			finalizeCacheabilityResponse = cacheability.finalizeWorkerCacheabilityResponse;
		}
	}
	registerConfiguredImageOptimizer(env);
	const cdnValidationResponse = await validateCdnRequest(request);
	if (cdnValidationResponse) return cdnValidationResponse;
	const url = new URL(request.url);
	const protocolRelativeGuard = guardProtocolRelativeUrl(url.pathname, url.search);
	if (protocolRelativeGuard) return protocolRelativeGuard;
	try {
		decodeURIComponent(url.pathname);
	} catch {
		return badRequestResponse();
	}
	if (assets && (request.method === "GET" || request.method === "HEAD")) {
		const clientBuildFile = resolveClientBuildFile(url.pathname, __workerBasePath, __workerClientBuildFiles);
		if (clientBuildFile) return await assets.fetch(createStaticAssetRequest(clientBuildFile, request));
	}
	const missingBuildAsset = isNextStaticPath(url.pathname, __workerBasePath, __workerAssetPathPrefix);
	{
		const trustedPrerenderRouteParams = ctx.hostRuntime === "node" ? readTrustedPrerenderRouteParams(request) : null;
		const filteredHeaders = ctx.isInternalPagesRevalidation ? new Headers(request.headers) : filterInternalHeaders(request.headers);
		filteredHeaders.delete(VINEXT_PRERENDER_SECRET_HEADER);
		filteredHeaders.delete(VINEXT_REVALIDATE_HOST_HEADER);
		const prerenderRouteParamsHeader = serializePrerenderRouteParamsHeader(trustedPrerenderRouteParams);
		if (prerenderRouteParamsHeader !== null) filteredHeaders.set(VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, prerenderRouteParamsHeader);
		request = cloneRequestWithHeaders(request, filteredHeaders);
	}
	const handleFn = () => rscHandler(request, ctx);
	const result = await (ctx ? runWithExecutionContext(ctx, handleFn) : handleFn());
	if (result instanceof Response) {
		let response = result;
		const imageSignal = assets ? readImageOptimizationSignal(response) : null;
		if (imageSignal && assets) {
			const { fetchSignalledPublicFile, serveWorkerImageOptimization } = await import("./worker-image-optimization.js");
			response = await serveWorkerImageOptimization(request, imageSignal, __imageAllowedWidths, __imageConfig, {
				assets,
				basePath: __workerBasePath,
				assetPathPrefix: __workerAssetPathPrefix,
				clientBuildFiles: __workerClientBuildFiles,
				fetchPublicFile: async (sourceRequest) => {
					const sourceResult = await runWithExecutionContext(requestCtx, () => rscHandler(sourceRequest, requestCtx));
					return sourceResult instanceof Response ? fetchSignalledPublicFile(sourceResult, sourceRequest, assets) : null;
				}
			});
		} else if (assets) {
			const assetResponse = await resolveStaticAssetSignal(response, { fetchAsset: (path, requestHeaders) => Promise.resolve(assets.fetch(createStaticAssetRequest(path, request, requestHeaders))) });
			if (assetResponse) response = assetResponse;
		}
		return finalizeCacheabilityResponse ? finalizeCacheabilityResponse(response, ctx) : response;
	}
	if (result === null || result === void 0) {
		const response = missingBuildAsset ? notFoundStaticAssetResponse() : notFoundResponse();
		return finalizeCacheabilityResponse ? finalizeCacheabilityResponse(response, ctx) : response;
	}
	const response = new Response(String(result), { status: 200 });
	return finalizeCacheabilityResponse ? finalizeCacheabilityResponse(response, ctx) : response;
}
//#endregion
export { app_router_entry_default as default };
