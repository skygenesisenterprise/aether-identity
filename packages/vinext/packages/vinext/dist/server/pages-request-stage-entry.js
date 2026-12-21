import { VINEXT_PRERENDER_SECRET_HEADER, VINEXT_REVALIDATE_HOST_HEADER } from "../utils/protocol-headers.js";
import { applyMiddlewareResponseHeadersToRequest } from "../utils/middleware-request-headers.js";
import { requestContextFromRequest } from "../config/request-context.js";
import { hasBasePath, stripBasePath } from "../utils/base-path.js";
import { VINEXT_CACHEABILITY_PROBE_QUERY_PARAM, VINEXT_EXPECTED_WORKER_VERSION_HEADER } from "./headers.js";
import { notFoundStaticAssetResponse } from "./http-error-responses.js";
import { attachRequestCfMetadata, cloneRequestWithUrl, filterInternalHeaders, guardProtocolRelativeUrl, haveSameHeaders, stripRequestUrlFragment, withRequestHeaders } from "./request-pipeline.js";
import { assetPrefixPathname, isNextStaticPath } from "../utils/asset-prefix.js";
import { normalizePathnameForRouteMatchStrict } from "../routing/utils.js";
import { runWithExecutionContext } from "../shims/request-context.js";
import { normalizeDefaultLocalePathname, shouldRestoreLocaleRootTrailingSlash } from "./pages-i18n.js";
import { isNextDataPathname } from "./pages-data-route.js";
import { getExplicitCdnCacheAdapter } from "../shims/cdn-cache-state.js";
import { CACHEABILITY_REQUEST_STATE } from "../shims/cacheability-classification.js";
import { applyCdnResponseIdentityHeaders, captureCdnResponsePolicyOverrides, reconcileCdnResponseHeadersAfterOuterPolicy, validateCdnRequest } from "./cache-control.js";
import { registerLazyDataCacheHandler } from "../shims/cache-handler.js";
import { DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES, handleConfiguredImageOptimization, isImageOptimizationPath, isImageSourceBodyStatus } from "./image-optimization.js";
import { traceFrameworkRequest } from "./request-tracing.js";
import { resolveResponseStageCachePolicy } from "./config-headers.js";
import { createStaticAssetRequest } from "./worker-utils.js";
import { fetchWorkerFilesystemRoute, runPagesRequest, wrapMiddlewareWithBasePath } from "./pages-request-pipeline.js";
import { resolveClientBuildFile } from "./client-build-files.js";
import { createWorkerRevalidationContext } from "./worker-revalidation-context.js";
import { createWorkerPrerenderDiscoveryContext, createWorkerPrerenderReadinessResponse, isWorkerPrerenderDiscoveryPath } from "./worker-prerender-discovery.js";
import { getPagesResponseStageCacheDisposition } from "./pages-response-stage.js";
import { adapterUsesSharedCacheIdentity, pagesCacheIdentityOrigin, pagesPageSharesAcrossHosts } from "./shared-cache-identity.js";
import { createSharedPagesPageCacheIdentity } from "./worker-stages.js";
import { consumePagesResponseStagePolicyOwner, prependResponseStageAdditiveHeaders, withResponseStageVary, withoutResponseStageVary } from "./response-stage-policy.js";
import * as configuredCdnCacheAdapters from "virtual:vinext-cdn-cache-adapter";
import { registerConfiguredImageOptimizer } from "virtual:vinext-image-adapters";
import * as pagesEntry from "virtual:vinext-pages-request-entry";
//#region src/server/pages-request-stage-entry.ts
/**
* Request-stage entry point for vinext Pages Router.
*
* The public pages-router-entry delegates here. Multi-stage hosts import the
* named request handler directly and provide their response-stage dispatcher.
*/
/**
* Whether middleware's request-header overrides changed the request. Next.js
* also copies ordinary middleware response headers onto the request; like a
* client's own headers, those do not opt the render out of the shared stage.
*/
function hasRequestHeaderOverrides(originalHeaders, requestHeaders, middlewareResponseHeaders) {
	const expectedHeaders = middlewareResponseHeaders ? applyMiddlewareResponseHeadersToRequest(originalHeaders, middlewareResponseHeaders) : originalHeaders;
	return !haveSameHeaders(expectedHeaders, requestHeaders);
}
function captureOuterResponsePolicyHeaders(stagedHeaders, transportedPolicyHeaders) {
	return captureCdnResponsePolicyOverrides(stagedHeaders, new Headers(transportedPolicyHeaders ?? []));
}
const { authorizeOnDemandRevalidate, hasMiddleware, hasRequestAwareDocument, matchApiRoute, matchPageRoute, normalizeDataRequest, publicFiles, clientBuildFiles, runMiddleware, vinextConfig } = pagesEntry;
const pagesRequestStageBuildId = pagesEntry.buildId ?? null;
const pagesRequestStagePrerenderSecret = pagesEntry.prerenderSecret ?? null;
const basePath = vinextConfig?.basePath ?? "";
const assetPathPrefix = assetPrefixPathname(vinextConfig?.assetPrefix ?? "");
const trailingSlash = vinextConfig?.trailingSlash ?? false;
const localeRootTrailingSlashConfig = {
	trailingSlash,
	skipProxyUrlNormalize: vinextConfig?.skipProxyUrlNormalize
};
const skipTrailingSlashRedirect = vinextConfig?.skipTrailingSlashRedirect ?? false;
const i18nConfig = vinextConfig?.i18n ?? null;
const configRedirects = vinextConfig?.redirects ?? [];
const configRewrites = vinextConfig?.rewrites ?? {
	beforeFiles: [],
	afterFiles: [],
	fallback: []
};
const configHeaders = vinextConfig?.headers ?? [];
const imageConfig = vinextConfig?.images ? {
	qualities: vinextConfig.images.qualities,
	localPatterns: vinextConfig.images.localPatterns,
	dangerouslyAllowSVG: vinextConfig.images.dangerouslyAllowSVG,
	dangerouslyAllowLocalIP: vinextConfig.images.dangerouslyAllowLocalIP,
	contentDispositionType: vinextConfig.images.contentDispositionType,
	contentSecurityPolicy: vinextConfig.images.contentSecurityPolicy,
	minimumCacheTTL: vinextConfig.images.minimumCacheTTL,
	maximumResponseBody: vinextConfig.images.maximumResponseBody
} : void 0;
/**
* Whether the request stage serves this request as a client build file
* outside `_next/static`. Such responses resolve no route, so the Worker
* keeps their ASSETS cache policy out of route cacheability admission.
*/
function isPagesClientBuildFileRequest(request, env, ctx) {
	return (request.method === "GET" || request.method === "HEAD") && resolveAssetFetcher(ctx?.assets, env, "worker") !== void 0 && resolveClientBuildFile(new URL(request.url).pathname, basePath, clientBuildFiles) !== null;
}
function resolveAssetFetcher(assets, env, defaultHostRuntime) {
	return assets ?? getExplicitCdnCacheAdapter()?.assets ?? (defaultHostRuntime === "worker" ? env?.ASSETS : void 0);
}
/** Run the request-time stage with a host-owned response dispatcher. */
function handleRequestStage(request, env, ctx, dispatchResponseStage) {
	const originalRequest = request;
	return handleRequest(request, env, ctx, (stageRequest, props, options) => dispatchResponseStage(stageRequest, props, options), false, "node", ctx?.assets).then((response) => applyCdnResponseIdentityHeaders(response, originalRequest));
}
/** Preserve the direct single-entry Worker path without retaining it in request-only builds. */
function handleRequestStageLocally(request, env, ctx, dispatchResponseStage) {
	const originalRequest = request;
	return handleRequest(request, env, ctx, (stageRequest, props, _options, stageEnv, stageCtx) => dispatchResponseStage(stageRequest, stageEnv, stageCtx, props), true, "worker", ctx?.assets).then((response) => applyCdnResponseIdentityHeaders(response, originalRequest));
}
function handleRequest(request, env, platformCtx, dispatchResponseStage, forceCacheBypass, defaultHostRuntime, assets) {
	request = stripRequestUrlFragment(request);
	const url = new URL(request.url);
	const trace = async () => {
		await pagesEntry.__ensureInstrumentation?.(platformCtx);
		return traceFrameworkRequest({
			callback: () => handleRequestImpl(request, env, platformCtx, dispatchResponseStage, forceCacheBypass, defaultHostRuntime, assets),
			getStatus: (response) => response?.status,
			headers: request.headers,
			method: request.method,
			target: url.pathname + url.search
		});
	};
	return platformCtx && typeof platformCtx.waitUntil === "function" && (!forceCacheBypass || !Reflect.has(platformCtx, CACHEABILITY_REQUEST_STATE)) ? runWithExecutionContext(platformCtx, trace) : trace();
}
async function handleRequestImpl(request, env, platformCtx, dispatchResponseStage, forceCacheBypass, defaultHostRuntime, assets) {
	let sharedResponseHeaders = null;
	let sharedOuterPolicyHeaders = null;
	let ctx = createWorkerRevalidationContext(platformCtx, (internalRequest, internalCtx) => handleRequest(internalRequest, env, internalCtx, dispatchResponseStage, forceCacheBypass, defaultHostRuntime, assets), defaultHostRuntime);
	configuredCdnCacheAdapters.registerConfiguredCacheAdapters(env);
	assets = resolveAssetFetcher(assets, env, defaultHostRuntime);
	if (configuredCdnCacheAdapters.hasConfiguredDataCache) registerLazyDataCacheHandler(async () => {
		(await import("virtual:vinext-cache-adapters")).registerConfiguredCacheAdapters(env);
	});
	registerConfiguredImageOptimizer(env);
	try {
		ctx = createWorkerPrerenderDiscoveryContext(ctx, request, pagesEntry.prerenderSecret);
		const readinessResponse = createWorkerPrerenderReadinessResponse(ctx, request);
		let didValidateCdnRequest = false;
		if (readinessResponse) {
			const validationResponse = await validateCdnRequest(request);
			if (validationResponse) return validationResponse;
			didValidateCdnRequest = true;
			if (readinessResponse.status !== 204) return readinessResponse;
		}
		let probeMode = null;
		let probeRoute = null;
		if (request.headers.has("X-Vinext-Cacheability-Probe")) {
			const { readWorkerCacheabilityProbeMode, readWorkerCacheabilityProbeRoute } = await import("./cacheability-request.js");
			probeMode = readWorkerCacheabilityProbeMode(request, pagesEntry.prerenderSecret);
			if (probeMode) {
				probeRoute = readWorkerCacheabilityProbeRoute(request);
				const probeUrl = new URL(request.url);
				probeUrl.searchParams.delete(VINEXT_CACHEABILITY_PROBE_QUERY_PARAM);
				request = cloneRequestWithUrl(request, probeUrl.href);
			}
		}
		let responseStageDispatched = false;
		const trackedDispatchResponseStage = (stageRequest, props, options, stageEnv, stageCtx) => {
			responseStageDispatched = true;
			return dispatchResponseStage(stageRequest, props, options, stageEnv, stageCtx);
		};
		if (!didValidateCdnRequest) {
			const cdnValidationResponse = await validateCdnRequest(request);
			if (cdnValidationResponse) return cdnValidationResponse;
		}
		const filteredHeaders = ctx.isInternalPagesRevalidation ? new Headers(request.headers) : filterInternalHeaders(request.headers);
		filteredHeaders.delete(VINEXT_PRERENDER_SECRET_HEADER);
		filteredHeaders.delete(VINEXT_REVALIDATE_HOST_HEADER);
		if (readinessResponse?.status === 204) {
			const expectedWorkerVersion = request.headers.get(VINEXT_EXPECTED_WORKER_VERSION_HEADER);
			if (expectedWorkerVersion) filteredHeaders.set(VINEXT_EXPECTED_WORKER_VERSION_HEADER, expectedWorkerVersion);
		}
		request = withRequestHeaders(request, filteredHeaders);
		const url = new URL(request.url);
		let pathname = url.pathname;
		if (ctx.isPrerenderPathDiscovery && isWorkerPrerenderDiscoveryPath(pathname)) return trackedDispatchResponseStage(request, {
			buildId: pagesEntry.buildId,
			cacheability: {
				policyHeaders: null,
				probeMode: null,
				resolvedRoutePathname: pathname
			},
			kind: "pages-prerender-discovery",
			protocolVersion: 6,
			requestHost: url.host,
			stagedHeaders: null
		}, { cache: "bypass" }, env, ctx);
		const protocolRelativeGuard = guardProtocolRelativeUrl(pathname, url.search);
		if (protocolRelativeGuard) return protocolRelativeGuard;
		try {
			normalizePathnameForRouteMatchStrict(pathname);
		} catch {
			return new Response("Bad Request", { status: 400 });
		}
		if (assets && (request.method === "GET" || request.method === "HEAD")) {
			const clientBuildFile = resolveClientBuildFile(pathname, basePath, clientBuildFiles);
			if (clientBuildFile) return await assets.fetch(createStaticAssetRequest(clientBuildFile, request));
		}
		const missingBuildAsset = isNextStaticPath(pathname, basePath, assetPathPrefix);
		const hadBasePath = !basePath || hasBasePath(pathname, basePath);
		const restoreLocaleRootTrailingSlash = shouldRestoreLocaleRootTrailingSlash(pathname, localeRootTrailingSlashConfig);
		{
			const stripped = stripBasePath(pathname, basePath);
			if (stripped !== pathname) {
				const strippedUrl = new URL(request.url);
				strippedUrl.pathname = stripped;
				request = cloneRequestWithUrl(request, strippedUrl.toString());
				pathname = stripped;
			}
		}
		const middlewareRequest = request;
		const originalRenderUrl = pathname + new URL(request.url).search;
		const dataNorm = normalizeDataRequest(request);
		if (dataNorm.notFoundResponse && !vinextConfig?.skipProxyUrlNormalize) return dataNorm.notFoundResponse;
		const isDataReq = dataNorm.isDataReq;
		if (isDataReq && dataNorm.normalizedPathname) {
			request = dataNorm.request;
			pathname = dataNorm.normalizedPathname;
		}
		const responseStagePolicyPathname = i18nConfig ? normalizeDefaultLocalePathname(pathname, i18nConfig, {
			hostname: url.hostname,
			restoreRootTrailingSlash: restoreLocaleRootTrailingSlash
		}) : pathname;
		const responseStagePolicyHeaders = resolveResponseStageCachePolicy({
			basePathState: {
				basePath,
				hadBasePath
			},
			configHeaders,
			pathname: responseStagePolicyPathname,
			requestContext: requestContextFromRequest(request)
		});
		let speculativeRenderRequest = null;
		let middlewareResponseHeaders;
		const deps = {
			assetPrefix: vinextConfig?.assetPrefix,
			basePath,
			trailingSlash,
			skipTrailingSlashRedirect,
			i18nConfig,
			configRedirects,
			configRewrites,
			configHeaders,
			hadBasePath,
			isDataReq,
			isDataRequest: isDataReq,
			hasMiddleware,
			ctx,
			recordCacheability: forceCacheBypass,
			restoreLocaleRootTrailingSlash,
			middlewareRequest: isDataReq && vinextConfig?.skipProxyUrlNormalize ? middlewareRequest : void 0,
			dataNotFoundResponse: vinextConfig?.skipProxyUrlNormalize ? dataNorm.notFoundResponse : null,
			authorizeOnDemandRevalidate: typeof authorizeOnDemandRevalidate === "function" ? authorizeOnDemandRevalidate : void 0,
			matchApiRoute: typeof matchApiRoute === "function" ? matchApiRoute : null,
			matchPageRoute: typeof matchPageRoute === "function" ? matchPageRoute : null,
			runMiddleware: typeof runMiddleware === "function" ? async (middlewareInput, middlewareCtx, middlewareOptions) => {
				const result = await wrapMiddlewareWithBasePath(runMiddleware, basePath, hadBasePath)(middlewareInput, middlewareCtx, middlewareOptions);
				middlewareResponseHeaders = void 0;
				if (result.responseHeaders) {
					middlewareResponseHeaders = new Headers();
					for (const [key, value] of result.responseHeaders) middlewareResponseHeaders.append(key, value);
				}
				return result;
			} : null,
			renderPage: (req, resolvedUrl, options, stagedHeaders) => {
				if (options?.renderErrorPageOnMiss === false && req.body !== null && !req.bodyUsed) speculativeRenderRequest = req;
				const stageRequest = speculativeRenderRequest === req && req.body !== null && !req.bodyUsed ? attachRequestCfMetadata(req.clone(), req) : req;
				const matchedPage = typeof matchPageRoute === "function" ? matchPageRoute(resolvedUrl, req) : null;
				const cache = forceCacheBypass || probeMode ? "bypass" : getPagesResponseStageCacheDisposition({
					authorizeOnDemandRevalidate: typeof authorizeOnDemandRevalidate === "function" ? authorizeOnDemandRevalidate : void 0,
					hasRequestAwareDocument: hasRequestAwareDocument === true,
					request: req,
					requestHeadersChanged: hasRequestHeaderOverrides(filteredHeaders, req.headers, middlewareResponseHeaders),
					routeDataKind: matchedPage?.route.dataKind,
					stagedHeaders
				});
				const isSharedStaticPage = cache === "shared" && matchedPage?.route.dataKind === "static";
				const sharedAcrossHosts = (cache === "shared" || probeMode !== null) && pagesPageSharesAcrossHosts(matchedPage?.route) && adapterUsesSharedCacheIdentity();
				const transportedPolicyHeaders = isSharedStaticPage ? withoutResponseStageVary(responseStagePolicyHeaders) : withResponseStageVary(responseStagePolicyHeaders, stagedHeaders?.get("Vary"));
				const responseStageProps = () => ({
					buildId: pagesEntry.buildId,
					cacheability: {
						policyHeaders: transportedPolicyHeaders,
						probeMode,
						...isDataReq ? { representation: "pages-data" } : {},
						resolvedRoutePathname: new URL(resolvedUrl, req.url).pathname
					},
					kind: "pages-page",
					protocolVersion: 6,
					requestHost: new URL(req.url).host,
					renderOptions: isDataReq ? {
						...options,
						originalUrl: originalRenderUrl
					} : options ?? null,
					resolvedUrl,
					sharedAcrossHosts,
					stagedHeaders: isSharedStaticPage ? null : [...stagedHeaders ?? new Headers()]
				});
				const isHeadRequest = req.method.toUpperCase() === "HEAD";
				const props = responseStageProps();
				const responsePromise = trackedDispatchResponseStage(stageRequest, props, cache === "shared" && sharedAcrossHosts ? {
					cache,
					cacheIdentity: createSharedPagesPageCacheIdentity(stageRequest, props, pagesCacheIdentityOrigin(stageRequest.url, i18nConfig))
				} : { cache }, env, ctx).then((response) => {
					const consumed = consumePagesResponseStagePolicyOwner(response);
					if (cache === "shared") {
						if (isSharedStaticPage && stagedHeaders) prependResponseStageAdditiveHeaders(consumed.response.headers, stagedHeaders);
						sharedResponseHeaders = new Headers(consumed.response.headers);
						sharedOuterPolicyHeaders = !(consumed.owner === "request-time" || consumed.owner === null && matchedPage?.route.dataKind === "server") ? captureOuterResponsePolicyHeaders(stagedHeaders ?? new Headers(), transportedPolicyHeaders) : null;
					}
					return consumed.response;
				});
				if (!isHeadRequest) return responsePromise;
				return responsePromise.then(async (response) => {
					await response.body?.cancel();
					return new Response(null, {
						headers: response.headers,
						status: response.status,
						statusText: response.statusText
					});
				});
			},
			handleApi: (req, apiUrl, _ctx, stagedHeaders) => {
				const transportedPolicyHeaders = withResponseStageVary(responseStagePolicyHeaders, stagedHeaders.get("Vary"));
				const responseStageProps = () => ({
					apiUrl,
					buildId: pagesEntry.buildId,
					cacheability: {
						policyHeaders: transportedPolicyHeaders,
						probeMode,
						resolvedRoutePathname: new URL(apiUrl, req.url).pathname
					},
					kind: "pages-api",
					protocolVersion: 6,
					requestHost: new URL(req.url).host,
					stagedHeaders: [...stagedHeaders]
				});
				const cache = forceCacheBypass || probeMode ? "bypass" : getPagesResponseStageCacheDisposition({
					authorizeOnDemandRevalidate: typeof authorizeOnDemandRevalidate === "function" ? authorizeOnDemandRevalidate : void 0,
					request: req,
					requestHeadersChanged: hasRequestHeaderOverrides(filteredHeaders, req.headers, middlewareResponseHeaders),
					stagedHeaders
				});
				const dispatched = trackedDispatchResponseStage(req, responseStageProps(), { cache }, env, ctx);
				return cache === "shared" ? dispatched.then((response) => {
					sharedResponseHeaders = new Headers(response.headers);
					sharedOuterPolicyHeaders = null;
					return response;
				}) : dispatched;
			},
			serveFilesystemRoute: async (requestPathname, _stagedHeaders, phase, resolvedUrl, filesystemRequest, resolvedPathnameHasBasePath) => {
				if (!assets) return false;
				if (resolvedPathnameHasBasePath && isImageOptimizationPath(requestPathname)) {
					const imageUrl = new URL(resolvedUrl, request.url);
					const imageRequest = cloneRequestWithUrl(request, imageUrl.href);
					const allowedWidths = [...vinextConfig?.images?.deviceSizes ?? DEFAULT_DEVICE_SIZES, ...vinextConfig?.images?.imageSizes ?? DEFAULT_IMAGE_SIZES];
					const { fetchWorkerImageSource } = await import("./worker-image-optimization.js");
					return handleConfiguredImageOptimization(imageRequest, (sourceUrl, sourceImageRequest) => fetchWorkerImageSource(sourceUrl, sourceImageRequest, {
						assets,
						basePath,
						assetPathPrefix,
						clientBuildFiles,
						fetchPublicFile: (sourceRequest) => resolvePublicImageSource(sourceRequest, assets)
					}), allowedWidths, imageConfig);
				}
				return fetchWorkerFilesystemRoute(filesystemRequest, requestPathname, phase, (assetRequest) => Promise.resolve(assets.fetch(assetRequest)), publicFiles, basePath, assetPathPrefix, resolvedPathnameHasBasePath);
			}
		};
		const resolvePublicImageSource = async (sourceRequest, sourceAssets) => {
			const sourceUrl = new URL(sourceRequest.url);
			if (guardProtocolRelativeUrl(sourceUrl.pathname, sourceUrl.search)) return null;
			const sourceHadBasePath = !basePath || hasBasePath(sourceUrl.pathname, basePath);
			const sourcePathname = stripBasePath(sourceUrl.pathname, basePath);
			if (isNextDataPathname(sourcePathname)) return null;
			let sourceAsset = null;
			const sourceResult = await runPagesRequest(attachRequestCfMetadata(new Request(new URL(sourcePathname + sourceUrl.search, sourceUrl), { signal: sourceRequest.signal }), sourceRequest), {
				...deps,
				hadBasePath: sourceHadBasePath,
				restoreLocaleRootTrailingSlash: shouldRestoreLocaleRootTrailingSlash(sourceUrl.pathname, localeRootTrailingSlashConfig),
				isDataReq: false,
				isDataRequest: false,
				middlewareRequest: void 0,
				dataNotFoundResponse: null,
				recordCacheability: false,
				runMiddleware: typeof runMiddleware === "function" ? wrapMiddlewareWithBasePath(runMiddleware, basePath, sourceHadBasePath) : null,
				renderPage: null,
				handleApi: null,
				serveFilesystemRoute: async (candidate, _stagedHeaders, phase, _resolvedUrl, filesystemRequest, candidateHasBasePath) => {
					if (isImageOptimizationPath(candidate)) return false;
					const asset = await fetchWorkerFilesystemRoute(filesystemRequest, candidate, phase, (assetRequest) => Promise.resolve(sourceAssets.fetch(assetRequest)), publicFiles, basePath, assetPathPrefix, candidateHasBasePath);
					if (asset === false) return false;
					sourceAsset = asset;
					return new Response(null);
				}
			});
			if (sourceResult.type !== "response") return null;
			await sourceResult.response.body?.cancel().catch(() => {});
			if (isImageSourceBodyStatus(sourceResult.response.status) && sourceAsset !== null) {
				const { withStagedCacheControl } = await import("./worker-image-optimization.js");
				return withStagedCacheControl(sourceAsset, sourceResult.response.headers.get("Cache-Control"));
			}
			await sourceAsset?.body?.cancel().catch(() => {});
			return null;
		};
		const result = await runPagesRequest(request, deps);
		if (result.type === "response") {
			let response = result.response;
			if (sharedResponseHeaders && sharedOuterPolicyHeaders) reconcileCdnResponseHeadersAfterOuterPolicy(response.headers, sharedOuterPolicyHeaders);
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
		return missingBuildAsset ? notFoundStaticAssetResponse() : new Response("This page could not be found", { status: 404 });
	} catch (error) {
		console.error("[vinext] Worker error:", error);
		return new Response("Internal Server Error", { status: 500 });
	}
}
//#endregion
export { handleRequestStage, handleRequestStageLocally, isPagesClientBuildFileRequest, pagesRequestStageBuildId, pagesRequestStagePrerenderSecret };
