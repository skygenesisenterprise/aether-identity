import { closeAfterResponse, createRequestContext, runWithRequestContext } from "../shims/unified-request-context.js";
import "../utils/protocol-headers.js";
import { VINEXT_INTERCEPTION_ID_HEADER, VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { VINEXT_MOUNTED_LAYOUTS_HEADER, VINEXT_PARAMS_HEADER } from "./headers.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { runInWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { beginRouteCacheability, isRouteCacheabilityIdentityProbe, isRouteCacheabilityProbe, markRouteCacheabilityPatternDynamic, readRouteCacheabilityState } from "../shims/cacheability-classification.js";
import { APP_RSC_RENDER_MODE_PREFETCH_DYNAMIC_SHELL } from "./app-rsc-render-mode.js";
import { coalesceOnDemandResponse } from "./isr-cache.js";
import { consumeDynamicUsage, consumeInvalidDynamicUsageError, getActiveDraftModeState, getAndClearPendingCookies, getDraftModeCookieHeader, getHeadersContext, isDraftModeRequest, peekDynamicUsage, peekRenderRequestApiUsage, runStaticParamsCheckDetached, runWithConnectionProbe, runWithDetachedDynamicUsage, setHeadersContext } from "../shims/headers.js";
import { _captureRequestScopedCacheLifeAccessors, _isOnDemandRevalidate } from "../shims/cache-request-state.js";
import { ensureFetchPatch, getCollectedFetchTags, peekDynamicFetchObservations, runWithFetchDedupe, setCurrentFetchCacheMode, setCurrentFetchRevalidate, setCurrentFetchSoftTags, setCurrentForceDynamicFetchDefault, setRefreshStaleFetchesInForeground } from "../shims/fetch-cache.js";
import { cacheabilityManifestPageState } from "./cacheability-manifest.js";
import { isAppPageStaticEligible } from "./app-segment-config.js";
import { getFrameworkLinkHeader } from "./app-response-header-provenance.js";
import { traceResponseStart } from "./response-start-tracing.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import { VINEXT_RSC_CONTENT_TYPE, applyRscCompatibilityIdHeader, applyRscDeploymentIdHeader } from "./app-rsc-cache-busting.js";
import { setRootParams } from "../shims/root-params.js";
import { parseMountedLayoutsHeader } from "./app-mounted-layouts.js";
import { resolveUncacheableCacheControl } from "./app-page-response.js";
import { buildRscRedirectFlightStream } from "./app-rsc-redirect-flight.js";
import { buildAppPageSpecialErrorResponse, resolveAppPageCaughtNotFoundBoundaries, resolveAppPageShellSpecialError, resolveAppPageSpecialError, resolveAppPageSpecialErrorStoredHeaders } from "./app-page-execution.js";
import { resolveAppPageLayoutHttpAccessBoundary, resolveAppPageParentHttpAccessBoundary, resolveAppPageRootHttpAccessBoundaryTreePosition } from "./app-page-boundary.js";
import { resolveAppPageNavigationParams } from "./app-page-navigation-params.js";
import { createAppPageRscErrorTracker } from "./app-page-stream.js";
import { isAppClientReference } from "./app-render-dependency.js";
import { resolveAppPageTraceOperation } from "./app-page-tracing.js";
import { getDefaultHttpAccessFallbackModule } from "./default-http-access-fallback-modules.js";
import { shouldServeStreamingMetadata } from "./streaming-metadata.js";
import { consumeAppPageRenderObservationState, discardAppPageRenderState } from "./app-page-render-observation.js";
import { buildAppPageTags } from "./implicit-tags.js";
import { resolveAppPageMethodResponse } from "./app-page-method.js";
import { resolveAppPageInterceptSegmentConfig } from "./app-page-intercept-segment-config.js";
import { buildAppPageElement, resolveAppPageIntercept, resolveAppPageInterceptState, resolveAppPageInterceptionRerenderTarget, validateAppPageRouteDynamicParams } from "./app-page-request.js";
import { applyIneligibleRouteCachePolicy, renderAppPageLifecycle } from "./app-page-render.js";
import { markRouteMissResponse } from "./route-miss-response.js";
//#region src/server/app-page-dispatch.ts
function getActiveLoadingTreePositions(route) {
	const positions = [];
	for (const [index, loadingModule] of (route.loadings ?? []).entries()) {
		if (!loadingModule?.default) continue;
		const treePosition = route.loadingTreePositions?.[index];
		if (treePosition !== void 0) positions.push(treePosition);
	}
	if (positions.length === 0 && route.loading?.default) positions.push(route.routeSegments.length);
	return positions;
}
function getAppPageLayoutProbeCount(route, loadingTreePositions) {
	const firstLoadingTreePosition = loadingTreePositions.reduce((first, position) => first === null || position < first ? position : first, null);
	if (firstLoadingTreePosition === null) return route.layouts.length;
	const firstSuspendedLayoutIndex = (route.layoutTreePositions ?? []).findIndex((position) => position > firstLoadingTreePosition);
	return firstSuspendedLayoutIndex === -1 ? route.layouts.length : firstSuspendedLayoutIndex;
}
function resolveAppPageRouteBoundaryModule(route, statusCode) {
	if (statusCode === 403) return route.forbidden ?? null;
	if (statusCode === 401) return route.unauthorized ?? null;
	if (statusCode === 404) return route.notFound ?? null;
	return null;
}
function shouldReadAppPageCache(options) {
	return options.isProduction && !options.isProgressiveActionRender && !options.isDraftMode && !options.isForceDynamic && (options.isRscRequest || !options.scriptNonce) && (options.revalidateSeconds === null || options.revalidateSeconds > 0);
}
function resolveAppPageCacheReadRevalidateSeconds(options) {
	if (options.revalidateSeconds === null && (options.isForceStatic || options.isDynamicError)) return Infinity;
	return options.revalidateSeconds ?? 0;
}
function hasSearchParams(searchParams) {
	return searchParams !== null && searchParams !== void 0 && searchParams.size > 0;
}
async function runAppPageRevalidationContext(options, renderFn) {
	const { createStaticGenerationHeadersContext } = await import("./app-static-generation.js");
	const headersContext = createStaticGenerationHeadersContext({
		draftModeEnabled: false,
		draftModeSecret: options.draftModeSecret,
		dynamicConfig: options.dynamicConfig,
		routeKind: "page",
		routePattern: options.routePattern
	});
	const requestContext = createRequestContext({
		headersContext,
		currentFetchCacheMode: options.currentFetchCacheMode ?? null,
		currentFetchRevalidate: options.currentFetchRevalidate ?? null,
		currentForceDynamicFetchDefault: options.dynamicConfig === "force-dynamic",
		executionContext: getRequestExecutionContext(),
		rootParams: options.rootParams ?? null,
		unstableCacheRevalidation: "foreground"
	});
	const revalidation = runWithRequestContext(requestContext, () => runInWorkStoreScope(async () => {
		ensureFetchPatch();
		setRefreshStaleFetchesInForeground(process.env.VINEXT_PRERENDER === "1");
		setCurrentFetchSoftTags(buildAppPageTags(options.cleanPathname, [], options.routeSegments));
		options.setNavigationContext({
			pathname: options.displayPathname ?? options.cleanPathname,
			searchParams: new URLSearchParams(),
			params: options.params
		});
		return await runWithFetchDedupe(renderFn);
	}));
	try {
		return await revalidation;
	} finally {
		await closeAfterResponse(requestContext);
	}
}
function toInterceptOptions(interceptionContext, intercept) {
	return {
		interceptionId: intercept.interceptionId ?? null,
		interceptGraphId: intercept.interceptionGraphId ?? null,
		interceptionContext,
		interceptLayouts: intercept.interceptLayouts,
		interceptLayoutSegments: intercept.interceptLayoutSegments,
		interceptBranchSegments: intercept.interceptBranchSegments,
		interceptLoadings: intercept.interceptLoadings,
		interceptLoadingTreePositions: intercept.interceptLoadingTreePositions,
		interceptNotFoundBranchSegments: intercept.interceptNotFoundBranchSegments,
		interceptNotFound: intercept.notFound,
		interceptNotFoundTreePosition: intercept.notFoundTreePosition,
		interceptForbiddens: intercept.interceptForbiddens,
		interceptForbiddenTreePositions: intercept.interceptForbiddenTreePositions,
		interceptUnauthorizeds: intercept.interceptUnauthorizeds,
		interceptUnauthorizedTreePositions: intercept.interceptUnauthorizedTreePositions,
		interceptErrors: intercept.interceptErrors,
		interceptErrorTreePositions: intercept.interceptErrorTreePositions,
		interceptNotFounds: intercept.interceptNotFounds,
		interceptNotFoundTreePositions: intercept.interceptNotFoundTreePositions,
		interceptPage: intercept.page,
		interceptParams: intercept.matchedParams,
		interceptSlotId: intercept.slotId ?? null,
		interceptSlotKey: intercept.slotKey,
		interceptSourceMatchedUrl: interceptionContext,
		interceptSourcePageSegments: intercept.sourcePageSegments ?? null,
		interceptTargetPatternParts: intercept.targetPatternParts ?? null,
		interceptTargetRouteGraphId: intercept.targetRouteGraphId ?? null
	};
}
/**
* Workers Cache never admits a path its deploy manifest gives no state: a
* listed path that used a dynamic API, or an unlisted path of a route without
* on-demand ISR. Next.js serves those per request, so they render normally,
* with real values. Without a manifest, admission uses the `runtime` policy
* and every path keeps candidate mode, as on core.
*/
function hasNoManifestAdmissionState(routePattern) {
	const admission = readRouteCacheabilityState()?.admission;
	return admission?.policy === "manifest" && admission.representation !== void 0 && admission.routePathname !== void 0 && cacheabilityManifestPageState(admission.manifest, {
		kind: "app-page",
		pattern: routePattern
	}, admission.representation, admission.routePathname) === null;
}
async function dispatchAppPage(options) {
	const dispatch = () => runWithFetchDedupe(async () => dispatchAppPageInner(await withResolvedIntercept(options)));
	let response;
	if (!options.pprFallbackShell || !options.pprRuntime) response = await dispatch();
	else response = await options.pprRuntime.run(options.pprFallbackShell, dispatch);
	return options.isRscRequest ? response : traceResponseStart(response);
}
/**
* Resolves the request's intercept once, for the render and its cache reads.
*
* Next.js renders an interception as its own route even when its source is the
* matched route (`app/shots/[id]` beside `app/shots/@modal/(.)[id]`, from
* `/shots/1` to `/shots/2`). vinext renders that through the matched route's
* own page render, so the interception's segment config replaces the route's
* before that render reads it.
*/
async function withResolvedIntercept(options) {
	const interceptState = await resolveAppPageInterceptState({
		cleanPathname: options.cleanPathname,
		currentRoute: options.route,
		findIntercept: options.findIntercept,
		getSourceRoute: options.getSourceRoute,
		interceptState: options.interceptState,
		isRscRequest: options.isRscRequest
	});
	if (interceptState.kind !== "current-route") return {
		...options,
		interceptState
	};
	const config = resolveAppPageInterceptSegmentConfig(options.route, toInterceptOptions(options.interceptionContext, interceptState.intercept));
	return {
		...options,
		interceptState,
		dynamicConfig: config.dynamicConfig,
		dynamicStaleTimeSeconds: config.dynamicStaleTimeSeconds,
		fetchCache: config.fetchCacheMode,
		hasAnyGenerateStaticParams: config.hasAnyGenerateStaticParams,
		hasGenerateStaticParams: config.hasGenerateStaticParams,
		isEdgeRuntime: config.isEdgeRuntime,
		isStaticGenerationEdgeRuntime: config.isStaticGenerationEdgeRuntime,
		revalidateSeconds: config.revalidateSeconds
	};
}
async function dispatchAppPageInner(options) {
	const route = options.route;
	beginRouteCacheability("app-page", route.pattern);
	if (isRouteCacheabilityIdentityProbe()) {
		options.clearRequestContext();
		return new Response(null, { status: 204 });
	}
	const dynamicConfig = options.dynamicConfig;
	const interceptionId = options.isRscRequest ? options.request.headers.get(VINEXT_INTERCEPTION_ID_HEADER) : null;
	const isForceStatic = dynamicConfig === "force-static";
	const isDynamicError = dynamicConfig === "error";
	const isForceDynamic = dynamicConfig === "force-dynamic";
	const isNextStaticEligible = isAppPageStaticEligible({
		dynamicConfig,
		hasGenerateStaticParams: options.hasGenerateStaticParams,
		isDynamicRoute: route.isDynamic,
		isStaticGenerationEdgeRuntime: options.isStaticGenerationEdgeRuntime === true,
		revalidateSeconds: options.revalidateSeconds
	});
	const isStaticEligible = options.pprRuntime !== void 0 || isNextStaticEligible;
	const hasStaticRevalidateDefault = options.isProduction && options.pprRuntime === void 0 && isNextStaticEligible;
	const currentRevalidateSeconds = options.revalidateSeconds ?? (hasStaticRevalidateDefault || options.hasAnyGenerateStaticParams ? Infinity : null);
	if (isRouteCacheabilityProbe()) {
		const isRouteStaticEligible = options.pprRuntime !== void 0 || isAppPageStaticEligible({
			dynamicConfig: options.dynamicConfig,
			hasGenerateStaticParams: options.hasGenerateStaticParams,
			isDynamicRoute: route.isDynamic,
			isStaticGenerationEdgeRuntime: options.isStaticGenerationEdgeRuntime === true,
			revalidateSeconds: options.revalidateSeconds ?? null
		});
		const patternDynamicReason = isForceDynamic ? "dynamic = \"force-dynamic\"" : currentRevalidateSeconds === 0 ? "revalidate = 0" : !isRouteStaticEligible ? "route is not statically generated" : null;
		if (patternDynamicReason) markRouteCacheabilityPatternDynamic(patternDynamicReason);
	}
	const isPrerender = process.env.VINEXT_PRERENDER === "1";
	let traceOperation = isPrerender ? "prerender" : "render";
	const serveStreamingMetadata = shouldServeStreamingMetadata(options.request.headers.get("user-agent") ?? "", options.htmlLimitedBots);
	const placeGeneratedMetadataInBody = (!isPrerender || options.pprFallbackShell !== void 0) && serveStreamingMetadata;
	const isPrefetchDynamicShell = options.renderMode === APP_RSC_RENDER_MODE_PREFETCH_DYNAMIC_SHELL;
	const isDraftMode = getActiveDraftModeState() ?? isDraftModeRequest(options.request, options.draftModeSecret);
	const requestHeadersContext = getHeadersContext();
	const shouldUseEmptySearchParams = isForceStatic || isPrefetchDynamicShell;
	const hasRequestSearchParams = !shouldUseEmptySearchParams && hasSearchParams(options.searchParams);
	const pageSearchParams = shouldUseEmptySearchParams ? new URLSearchParams() : options.searchParams;
	setCurrentFetchSoftTags(buildAppPageTags(options.cleanPathname, [], route.routeSegments));
	setCurrentFetchCacheMode(options.fetchCache ?? null);
	setCurrentFetchRevalidate(currentRevalidateSeconds);
	setCurrentForceDynamicFetchDefault(isForceDynamic);
	if (options.hasPageModule && !options.hasPageDefaultExport) {
		options.clearRequestContext();
		return applyIneligibleRouteCachePolicy(new Response("Page has no default export", { status: 500 }), {
			isDraftMode,
			isDynamicError,
			isForceDynamic,
			isForceStatic,
			isPrerender,
			isProduction: options.isProduction,
			isProgressiveActionRender: options.isProgressiveActionRender === true,
			isRscRequest: options.isRscRequest,
			isStaticEligible,
			middlewareContext: options.middlewareContext,
			peekDynamicUsage,
			revalidateSeconds: currentRevalidateSeconds,
			scriptNonce: options.scriptNonce
		});
	}
	const methodResponse = resolveAppPageMethodResponse({
		isStaticEligible: isNextStaticEligible,
		middlewareHeaders: options.middlewareContext.headers,
		request: options.request
	});
	if (methodResponse) {
		options.clearRequestContext();
		return methodResponse;
	}
	if (isForceStatic || isDynamicError) {
		const { createStaticGenerationHeadersContext } = await import("./app-static-generation.js");
		setHeadersContext(createStaticGenerationHeadersContext({
			draftModeEnabled: isDraftMode,
			draftModeSecret: options.draftModeSecret,
			dynamicConfig,
			routeKind: "page",
			routePattern: route.pattern
		}));
		const staticNavigationParams = resolveAppPageNavigationParams(route, options.params, options.cleanPathname, null);
		options.setNavigationContext({
			pathname: options.displayPathname ?? options.cleanPathname,
			searchParams: new URLSearchParams(),
			params: staticNavigationParams
		});
	}
	const isCacheEligibleRender = options.bypassInterceptionContextCache !== true && shouldReadAppPageCache({
		isDraftMode,
		isForceDynamic,
		isProgressiveActionRender: options.isProgressiveActionRender === true,
		isProduction: options.isProduction,
		isRscRequest: options.isRscRequest,
		revalidateSeconds: currentRevalidateSeconds,
		scriptNonce: options.scriptNonce
	});
	const isNeverStoredPath = options.pprRuntime === void 0 && hasNoManifestAdmissionState(route.pattern);
	const isStoredRender = !isRouteCacheabilityProbe() && isCacheEligibleRender && !isNeverStoredPath;
	const isOnDemandRevalidate = _isOnDemandRevalidate();
	const shouldReadCache = isStoredRender && !isOnDemandRevalidate;
	const isCacheCandidate = isCacheEligibleRender && isStaticEligible && options.pprFallbackShell === void 0 && !isNeverStoredPath;
	const routeTreeOnlyPrefetchShell = options.pprFallbackShell === void 0 && (options.pprRuntime === void 0 || !options.isProduction);
	const isUncacheableRender = !(isCacheEligibleRender && isStaticEligible) && routeTreeOnlyPrefetchShell;
	const mountedLayouts = isUncacheableRender && options.isRscRequest && (options.renderMode ?? "navigation") === "navigation" && options.interceptionContext === null && options.isProgressiveActionRender !== true ? parseMountedLayoutsHeader(options.request.headers.get(VINEXT_MOUNTED_LAYOUTS_HEADER)) : null;
	if (shouldReadCache && isStaticEligible) {
		traceOperation = resolveAppPageTraceOperation({
			hasRequestSearchParams,
			isDynamicError,
			isForceStatic,
			isKnownPrerenderedRoute: options.renderedConcreteUrlPaths !== void 0,
			isPrerender
		});
		const { readAppPageCacheResponse } = await import("./app-page-cache.js");
		const reportedSsrRevalidationErrors = /* @__PURE__ */ new Set();
		let revalidationRscErrorTracker = null;
		const resolveCacheRenderTarget = async () => {
			const revalidationTarget = await resolveAppPageInterceptionRerenderTarget({
				cleanPathname: options.cleanPathname,
				currentParams: options.params,
				currentRoute: route,
				findIntercept: options.findIntercept,
				getRouteParamNames(sourceRoute) {
					return sourceRoute.params;
				},
				getSourceRoute(sourceRouteIndex) {
					return options.getSourceRoute(sourceRouteIndex);
				},
				interceptState: options.interceptState,
				isRscRequest: options.isRscRequest,
				toInterceptOpts(intercept) {
					return toInterceptOptions(options.interceptionContext, intercept);
				}
			});
			await options.ensureRouteLoaded?.(revalidationTarget.route);
			revalidationTarget.navigationParams = resolveAppPageNavigationParams(revalidationTarget.route, revalidationTarget.navigationParams, options.cleanPathname, revalidationTarget.interceptOpts);
			return revalidationTarget;
		};
		const cachedPageResponse = await readAppPageCacheResponse({
			cleanPathname: options.cleanPathname,
			clearRequestContext: options.clearRequestContext,
			hasRequestSearchParams,
			isEdgeRuntime: options.isEdgeRuntime,
			isRoutePPREnabled: options.pprRuntime !== void 0,
			isRscRequest: options.isRscRequest,
			isrDebug: options.isrDebug,
			isrGet: options.isrGet,
			isrHtmlKey: options.isrHtmlKey,
			isrRscKey: options.isrRscKey,
			isrSet: options.isrSet,
			interceptionContext: options.interceptionContext,
			interceptionId,
			middlewareHeaders: options.middlewareContext.headers,
			middlewareStatus: options.middlewareContext.status,
			mountedSlotsHeader: options.mountedSlotsHeader,
			async resolveParams() {
				return (await resolveCacheRenderTarget()).navigationParams;
			},
			renderedPathAndSearch: options.renderedPathAndSearch,
			renderMode: options.renderMode,
			expireSeconds: options.expireSeconds,
			revalidateSeconds: resolveAppPageCacheReadRevalidateSeconds({
				isDynamicError,
				isForceStatic,
				revalidateSeconds: currentRevalidateSeconds
			}),
			isDynamicRscRequest: options.pprRuntime !== void 0 && options.isRscRequest && options.request.headers.get("Next-Router-Prefetch") !== "1" && options.renderedConcreteUrlPaths?.has(options.cleanPathname) !== true,
			renderFreshPageForCache: async ({ renderDocument }) => {
				const revalidationTarget = await resolveCacheRenderTarget();
				const revalidationInterceptConfig = revalidationTarget.interceptOpts ? resolveAppPageInterceptSegmentConfig(revalidationTarget.route, revalidationTarget.interceptOpts) : null;
				const revalidationDynamicConfig = revalidationInterceptConfig ? revalidationInterceptConfig.dynamicConfig : options.resolveRouteDynamicConfig?.(revalidationTarget.route) ?? (revalidationTarget.route === route ? dynamicConfig : void 0);
				const revalidationConfigRevalidateSeconds = revalidationInterceptConfig ? revalidationTarget.route === route ? currentRevalidateSeconds : revalidationInterceptConfig.revalidateSeconds : options.resolveRouteRevalidateSeconds?.(revalidationTarget.route) ?? (revalidationTarget.route === route ? currentRevalidateSeconds : null);
				const revalidationRouteRevalidateSeconds = revalidationTarget.route === route ? void 0 : revalidationConfigRevalidateSeconds ?? (revalidationDynamicConfig === "force-static" || revalidationDynamicConfig === "error" || options.isProduction && options.pprRuntime === void 0 && (revalidationInterceptConfig?.isStaticEligible ?? options.resolveRouteStaticEligible(revalidationTarget.route)) ? Infinity : null);
				const revalidationRouteHead = {
					observeSearchParams: revalidationDynamicConfig !== "force-static",
					searchParams: new URLSearchParams(),
					streamMetadata: false,
					value: null
				};
				return runAppPageRevalidationContext({
					cleanPathname: options.cleanPathname,
					displayPathname: options.displayPathname,
					currentFetchCacheMode: revalidationInterceptConfig ? revalidationInterceptConfig.fetchCacheMode : options.resolveRouteFetchCacheMode?.(revalidationTarget.route) ?? (revalidationTarget.route === route ? options.fetchCache ?? null : null),
					currentFetchRevalidate: revalidationConfigRevalidateSeconds,
					draftModeSecret: options.draftModeSecret,
					dynamicConfig: revalidationDynamicConfig,
					params: revalidationTarget.navigationParams,
					rootParams: options.rootParams,
					routePattern: revalidationTarget.route.pattern,
					routeSegments: revalidationTarget.route.routeSegments,
					setNavigationContext: options.setNavigationContext
				}, async () => {
					const { renderAppPageCacheArtifacts } = await import("./app-page-cache-render.js");
					const revalidatedElement = await options.buildPageElement(revalidationTarget.route, revalidationTarget.params, revalidationTarget.interceptOpts, new URLSearchParams(), {
						isForceStatic: revalidationDynamicConfig === "force-static",
						observeMetadataSearchParamsAccess: revalidationDynamicConfig !== "force-static",
						observePageSearchParamsAccess: revalidationDynamicConfig !== "force-static",
						routeTreeOnlyPrefetchShell,
						serveStreamingMetadata: placeGeneratedMetadataInBody,
						placeStreamedMetadataInHead: true,
						onHeadPrepared(head) {
							revalidationRouteHead.value = head;
						}
					});
					const baseRevalidatedOnError = options.createRscOnErrorHandler(options.cleanPathname, revalidationTarget.route.pattern, { revalidateReason: "stale" });
					const baseRevalidatedOnSsrError = options.createRscOnErrorHandler(options.cleanPathname, revalidationTarget.route.pattern, {
						renderSource: "server-rendering",
						revalidateReason: "stale"
					});
					const rscErrorTracker = createAppPageRscErrorTracker(baseRevalidatedOnError);
					revalidationRscErrorTracker = rscErrorTracker;
					const rendered = await renderAppPageCacheArtifacts({
						basePath: options.basePath,
						captureRscData: true,
						cleanPathname: options.cleanPathname,
						clientTraceMetadata: options.clientTraceMetadata,
						element: revalidatedElement,
						getFontLinks: options.getFontLinks,
						getFontPreloads: options.getFontPreloads,
						getFontStyles: options.getFontStyles,
						getNavigationContext: options.getNavigationContext,
						loadSsrHandler: options.loadSsrHandler,
						mountedSlotsHeader: options.mountedSlotsHeader,
						mirrorNextFlight: () => rscErrorTracker.getCapturedSpecialError() !== null,
						navigationParams: revalidationTarget.navigationParams,
						isCapturedRscError: rscErrorTracker.isCapturedError,
						onError: rscErrorTracker.onRenderError,
						onSsrError(error) {
							reportedSsrRevalidationErrors.add(error);
							return baseRevalidatedOnSsrError(error, void 0, void 0);
						},
						reactMaxHeadersLength: options.reactMaxHeadersLength,
						resolveCaughtNotFoundBoundaries: renderDocument ? (error) => resolveAppPageCaughtNotFoundBoundaries(error, rscErrorTracker.getCapturedSpecialErrors(error)) : void 0,
						async renderShellSpecialError(error, caughtDocument) {
							const specialError = resolveAppPageShellSpecialError(error, rscErrorTracker.getCapturedSpecialErrors(error));
							if (!specialError) return null;
							if (options.isRscRequest && specialError.fromMetadata === true) return null;
							if (renderDocument && caughtDocument) return {
								headers: resolveAppPageSpecialErrorStoredHeaders(specialError, options.basePath),
								html: caughtDocument.html,
								linkHeader: caughtDocument.linkHeader,
								status: specialError.statusCode
							};
							if (!renderDocument || options.isRscRequest) return {
								headers: resolveAppPageSpecialErrorStoredHeaders(specialError, options.basePath),
								html: "",
								status: specialError.statusCode
							};
							if (revalidationTarget.route !== route) return null;
							const document = await renderPageSpecialError(options, specialError, false, revalidationTarget.interceptOpts, true, void 0, revalidationRouteHead);
							if (document.status !== specialError.statusCode) return null;
							return {
								headers: resolveAppPageSpecialErrorStoredHeaders(specialError, options.basePath),
								html: await document.text(),
								linkHeader: getFrameworkLinkHeader(document.headers) ?? void 0,
								status: specialError.statusCode
							};
						},
						renderToReadableStream: options.renderToReadableStream,
						rootParams: options.rootParams,
						route: revalidationTarget.route,
						waitForAllReady: true,
						isForceStatic: revalidationDynamicConfig === "force-static"
					});
					options.clearRequestContext();
					return {
						headers: rendered.headers,
						html: rendered.html,
						htmlRenderObservation: rendered.htmlRenderObservation,
						linkHeader: rendered.linkHeader,
						rscData: rendered.rscData,
						rscRenderObservation: rendered.rscRenderObservation,
						tags: rendered.tags,
						cacheControl: rendered.cacheControl,
						revalidateSeconds: revalidationRouteRevalidateSeconds,
						status: rendered.status,
						usedDynamicApi: rendered.usedDynamicApi
					};
				});
			},
			scheduleBackgroundRegeneration(key, renderFn) {
				options.scheduleBackgroundRegeneration(key, renderFn, {
					routerKind: "App Router",
					routePath: route.pattern,
					routeType: "render",
					shouldReport: (error) => !reportedSsrRevalidationErrors.has(error) && !revalidationRscErrorTracker?.isCapturedError(error)
				});
			}
		});
		if (cachedPageResponse) return cachedPageResponse;
	}
	if (options.skipStaticParamsValidation !== true && !isDraftMode) {
		const dynamicParamsResponse = await runStaticParamsCheckDetached(() => validateAppPageRouteDynamicParams({
			dynamicConfig,
			dynamicParamsConfig: options.dynamicParamsConfig,
			fetchCache: options.fetchCache,
			routeSegments: route.routeSegments,
			generateStaticParams: options.generateStaticParams,
			isDynamicRoute: route.isDynamic,
			isProduction: options.isProduction,
			params: options.staticParamsValidationParams ?? options.params
		}));
		if (dynamicParamsResponse) {
			const navigationContext = options.getNavigationContext();
			if (navigationContext) options.setNavigationContext({
				...navigationContext,
				params: {},
				searchParams: options.searchParams
			});
			setRootParams(null);
			setHeadersContext(requestHeadersContext);
			setCurrentFetchSoftTags([]);
			setCurrentFetchCacheMode(null);
			setCurrentFetchRevalidate(null);
			setCurrentForceDynamicFetchDefault(false);
			if (options.resumeRoutingAfterMiss?.()) return new Response(null, { status: 404 });
			const renderedNotFound = await options.renderHttpAccessFallbackPage(404, {
				matchedParams: {},
				routeMiss: true
			}, options.middlewareContext);
			const cachePolicy = {
				dynamicStaleTimeSeconds: options.dynamicStaleTimeSeconds,
				isDraftMode,
				isDynamicError,
				isForceDynamic,
				isForceStatic,
				isPrerender,
				isProduction: options.isProduction,
				isProgressiveActionRender: options.isProgressiveActionRender === true,
				isRscRequest: options.isRscRequest,
				isStaticEligible,
				middlewareContext: options.middlewareContext,
				peekDynamicUsage,
				revalidateSeconds: currentRevalidateSeconds,
				scriptNonce: options.scriptNonce
			};
			if (renderedNotFound) return markRouteMissResponse(applyIneligibleRouteCachePolicy(renderedNotFound, cachePolicy));
			options.clearRequestContext();
			return markRouteMissResponse(applyIneligibleRouteCachePolicy(dynamicParamsResponse, cachePolicy));
		}
	}
	const fallbackShellResponse = options.pprRuntime ? await options.pprRuntime.tryServe(options, currentRevalidateSeconds, isDraftMode, isForceStatic, isForceDynamic) : null;
	if (fallbackShellResponse) return fallbackShellResponse;
	let interceptConfig = null;
	let isInterceptKnownDynamic = false;
	let isInterceptRequestIndependent = false;
	const renderedRouteHead = {
		observeSearchParams: !isForceStatic,
		searchParams: pageSearchParams,
		streamMetadata: placeGeneratedMetadataInBody && options.renderWholeDocument !== true,
		value: null
	};
	const onHeadPrepared = (head) => {
		renderedRouteHead.value = head;
	};
	const interceptResult = await resolveAppPageIntercept({
		async buildPageElement(interceptRoute, interceptParams, interceptOpts, interceptSearchParams) {
			interceptConfig ??= resolveAppPageInterceptSegmentConfig(interceptRoute, interceptOpts);
			const interceptDynamicConfig = interceptConfig.dynamicConfig;
			if (interceptDynamicConfig === "force-static" || interceptDynamicConfig === "error") {
				const { createStaticGenerationHeadersContext } = await import("./app-static-generation.js");
				setHeadersContext(createStaticGenerationHeadersContext({
					draftModeEnabled: isDraftMode,
					draftModeSecret: options.draftModeSecret,
					dynamicConfig: interceptDynamicConfig,
					routeKind: "page",
					routePattern: interceptRoute.pattern
				}));
			} else setHeadersContext(requestHeadersContext);
			isInterceptKnownDynamic = interceptDynamicConfig === "force-dynamic" || interceptConfig.revalidateSeconds === 0;
			isInterceptRequestIndependent = interceptDynamicConfig === "force-static" || interceptDynamicConfig === "error";
			setCurrentFetchCacheMode(interceptConfig.fetchCacheMode);
			setCurrentFetchRevalidate(interceptConfig.revalidateSeconds);
			setCurrentForceDynamicFetchDefault(interceptDynamicConfig === "force-dynamic");
			return options.buildPageElement(interceptRoute, interceptParams, interceptOpts, interceptSearchParams, {
				isForceStatic: interceptDynamicConfig === "force-static",
				observeMetadataSearchParamsAccess: interceptDynamicConfig !== "force-static",
				observePageSearchParamsAccess: interceptDynamicConfig !== "force-static",
				isUncacheableRender,
				routeTreeOnlyPrefetchShell,
				serveStreamingMetadata: placeGeneratedMetadataInBody,
				placeStreamedMetadataInHead: options.renderWholeDocument === true,
				onHeadPrepared
			});
		},
		cleanPathname: options.cleanPathname,
		currentRoute: route,
		findIntercept(pathname) {
			return options.findIntercept(pathname);
		},
		getRouteParamNames(sourceRoute) {
			return sourceRoute.params;
		},
		getSourceRoute(sourceRouteIndex) {
			return options.getSourceRoute(sourceRouteIndex);
		},
		interceptState: options.interceptState,
		isRscRequest: options.isRscRequest,
		resolveNavigationParams(sourceRoute, navigationParams, pathname, interceptOpts) {
			return resolveAppPageNavigationParams(sourceRoute, navigationParams, pathname, interceptOpts);
		},
		renderInterceptResponse(sourceRoute, interceptElement, navigationParams) {
			const interceptOnError = options.createRscOnErrorHandler(options.cleanPathname, sourceRoute.pattern);
			const interceptStream = options.renderToReadableStream(interceptElement, { onError: interceptOnError });
			const interceptHeaders = new Headers({
				"Content-Type": VINEXT_RSC_CONTENT_TYPE,
				Vary: VINEXT_RSC_VARY_HEADER
			});
			if (Object.keys(navigationParams).length > 0) interceptHeaders.set(VINEXT_PARAMS_HEADER, encodeURIComponent(JSON.stringify(navigationParams)));
			if (!(options.pprRuntime !== void 0 || interceptConfig?.isStaticEligible === true) || isDraftMode || isInterceptKnownDynamic || options.isProduction && !isInterceptRequestIndependent) interceptHeaders.set("Cache-Control", resolveUncacheableCacheControl(options.isProduction));
			mergeMiddlewareResponseHeaders(interceptHeaders, options.middlewareContext.headers);
			applyRscCompatibilityIdHeader(interceptHeaders);
			applyRscDeploymentIdHeader(interceptHeaders);
			return new Response(interceptStream, {
				status: options.middlewareContext.status ?? 200,
				headers: interceptHeaders
			});
		},
		async resolveSearchParams(sourceRoute, searchParams, interceptOpts) {
			await options.ensureRouteLoaded?.(sourceRoute);
			interceptConfig = resolveAppPageInterceptSegmentConfig(sourceRoute, interceptOpts);
			return interceptConfig.dynamicConfig === "force-static" ? new URLSearchParams() : searchParams;
		},
		searchParams: options.searchParams,
		setNavigationContext: options.setNavigationContext,
		toInterceptOpts(intercept) {
			return toInterceptOptions(options.interceptionContext, intercept);
		}
	});
	if (interceptResult.response) return interceptResult.response;
	const buildCurrentPageElement = () => buildAppPageElement({
		buildPageElement() {
			renderedRouteHead.value = null;
			if (options.actionFailed) throw options.actionError;
			return options.buildPageElement(route, options.params, interceptResult.interceptOpts, pageSearchParams, {
				isForceStatic,
				observeMetadataSearchParamsAccess: !isForceStatic,
				observePageSearchParamsAccess: !isForceStatic,
				isUncacheableRender,
				routeTreeOnlyPrefetchShell,
				mountedLayouts: interceptResult.interceptOpts ? null : mountedLayouts,
				serveStreamingMetadata: placeGeneratedMetadataInBody,
				placeStreamedMetadataInHead: options.renderWholeDocument === true,
				onHeadPrepared
			});
		},
		renderErrorBoundaryPage(buildError) {
			return options.renderErrorBoundaryPage(buildError);
		},
		renderSpecialError(specialError) {
			return renderPageSpecialError(options, specialError, serveStreamingMetadata, interceptResult.interceptOpts, false, void 0, renderedRouteHead);
		},
		resolveSpecialError: resolveAppPageSpecialError
	});
	const fallbackShellState = options.pprRuntime?.getState() ?? null;
	if (fallbackShellState && process.env.VINEXT_PRERENDER === "1" && !options.isRscRequest) {
		const warmupBuildResult = await buildCurrentPageElement();
		if (warmupBuildResult.response) return warmupBuildResult.response;
		await options.pprRuntime.warm({
			element: warmupBuildResult.element,
			onError: options.createRscOnErrorHandler(options.cleanPathname, route.pattern),
			renderToReadableStream: options.renderToReadableStream,
			state: fallbackShellState
		});
		discardAppPageRenderState();
	}
	const navigationParams = resolveAppPageNavigationParams(route, options.params, options.cleanPathname, interceptResult.interceptOpts);
	const activeFallbackShellState = options.pprRuntime?.getState() ?? null;
	const pprFallbackShellSignal = activeFallbackShellState?.abortController.signal;
	const pprFallbackShellReactSignal = activeFallbackShellState?.reactAbortController.signal;
	const isSpeculativePrerender = isPrerender && options.request.headers.get("x-vinext-prerender-speculative") === "1";
	const requestCacheLife = _captureRequestScopedCacheLifeAccessors();
	const onDemandCacheWrites = isOnDemandRevalidate ? [] : null;
	const lifecycleOptions = {
		basePath: options.basePath,
		bypassInterceptionContextCache: options.bypassInterceptionContextCache,
		clientTraceMetadata: options.clientTraceMetadata,
		reactMaxHeadersLength: options.reactMaxHeadersLength,
		cleanPathname: options.cleanPathname,
		clearRequestContext: options.clearRequestContext,
		consumeDynamicUsage,
		peekDynamicUsage,
		consumeInvalidDynamicUsageError,
		consumeRenderObservationState: consumeAppPageRenderObservationState,
		createRscOnErrorHandler(pathname, routePath, overrides) {
			return options.createRscOnErrorHandler(pathname, routePath, overrides);
		},
		async prepareElement() {
			const pageBuildResult = await buildCurrentPageElement();
			if (pageBuildResult.response) return { response: pageBuildResult.response };
			options.setNavigationContext({
				pathname: options.displayPathname ?? options.cleanPathname,
				searchParams: pageSearchParams,
				params: navigationParams
			});
			return { element: pageBuildResult.element };
		},
		getDraftModeCookieHeader,
		getFontLinks: options.getFontLinks,
		getFontPreloads: options.getFontPreloads,
		getFontStyles: options.getFontStyles,
		getNavigationContext: options.getNavigationContext,
		getPageTags() {
			return buildAppPageTags(options.cleanPathname, getCollectedFetchTags(), route.routeSegments);
		},
		getRequestCacheLife() {
			return requestCacheLife.consume();
		},
		peekRequestCacheLife() {
			return requestCacheLife.peek();
		},
		handlerStart: options.handlerStart,
		omitPendingDynamicCacheState: hasRequestSearchParams && !(isCacheCandidate && !options.isRscRequest),
		formState: options.formState ?? null,
		isProgressiveActionRender: options.isProgressiveActionRender === true,
		isDynamicError,
		isDraftMode,
		isForceDynamic,
		isForceStatic,
		isEdgeRuntime: options.isEdgeRuntime === true,
		isStaticEligible,
		isCacheCandidate,
		isPrerender,
		isRoutePPREnabled: options.pprRuntime !== void 0,
		isSpeculativePrerender,
		renderWholeDocument: options.renderWholeDocument === true && !options.isRscRequest,
		isProduction: options.isProduction,
		isRscRequest: options.isRscRequest,
		traceOperation,
		isrDebug: options.isrDebug,
		isrHtmlKey: options.isrHtmlKey,
		isrRscKey: options.isrRscKey,
		isrSet: options.isrSet,
		interceptionContext: options.interceptionContext,
		interceptionId,
		expireSeconds: options.expireSeconds,
		loadSsrHandler: options.loadSsrHandler,
		middlewareContext: options.middlewareContext,
		navigationParams,
		params: options.params,
		pprFallbackShellSignal,
		pprFallbackShellReactSignal,
		renderedPathAndSearch: options.renderedPathAndSearch,
		abortPprFallbackShell: activeFallbackShellState ? () => {
			options.pprRuntime.beginFinalRender(activeFallbackShellState);
		} : void 0,
		rootParams: options.rootParams,
		peekRenderObservationState() {
			return {
				dynamicFetches: peekDynamicFetchObservations(),
				requestApis: peekRenderRequestApiUsage()
			};
		},
		dynamicStaleTimeSeconds: options.dynamicStaleTimeSeconds,
		revalidateSeconds: currentRevalidateSeconds,
		mountedSlotsHeader: options.mountedSlotsHeader,
		renderMode: options.renderMode ?? "navigation",
		renderErrorBoundaryResponse(renderError, errorOrigin) {
			return options.renderErrorBoundaryPage(renderError, errorOrigin);
		},
		renderPageSpecialError(specialError, renderOptions) {
			return renderPageSpecialError(options, specialError, serveStreamingMetadata, interceptResult.interceptOpts, renderOptions?.isCacheCandidate === true, renderOptions?.caughtDocument, renderedRouteHead);
		},
		renderToReadableStream: options.renderToReadableStream,
		prerenderToReadableStream: options.prerenderToReadableStream,
		routePattern: route.pattern,
		scriptNonce: options.scriptNonce,
		waitUntil(cachePromise) {
			onDemandCacheWrites?.push(cachePromise);
			getRequestExecutionContext()?.waitUntil(cachePromise);
		}
	};
	const renderResponse = async () => {
		const response = await renderAppPageLifecycle(lifecycleOptions);
		if (onDemandCacheWrites) await Promise.all(onDemandCacheWrites);
		return response;
	};
	if (isOnDemandRevalidate && isStoredRender && isStaticEligible && !(options.isRscRequest && options.mountedSlotsHeader)) {
		const cacheKey = options.isRscRequest ? options.isrRscKey(options.cleanPathname, null, options.renderMode, options.interceptionContext, interceptionId) : options.isrHtmlKey(options.cleanPathname);
		return coalesceOnDemandResponse(`${options.request.method}:${cacheKey}`, options.request.method, renderResponse);
	}
	return renderResponse();
}
/**
* A signal the route's own render threw keeps the route's head, reusing the
* one that render prepared. A progressive server action's signal doesn't:
* Next.js answers it with a not-found tree in place of the page
* (`createNotFoundLoaderTree`), so the page's metadata never applies.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/app-render.tsx
*/
function resolveFallbackRouteHead(options, renderedRouteHead) {
	if (options.actionFailed || !renderedRouteHead) return null;
	const { value, ...render } = renderedRouteHead;
	return {
		...render,
		prepared: value
	};
}
/**
* The outermost layout above every loading boundary whose subtree throws the
* HTTP access fallback with `statusCode`. The document's shell rejected with
* one that a component nothing tags threw: one a layout renders, the page
* renders or a template. This runs only on that error path, as a layout's own
* component tags what it throws.
*/
async function findAppPageLayoutSubtreeSpecialErrorIndex(options, statusCode, limit) {
	const layoutCount = Math.min(limit, getAppPageLayoutProbeCount(options.route, getActiveLoadingTreePositions(options.route)));
	if (layoutCount === 0) return null;
	return await runWithDetachedDynamicUsage(() => options.runWithSuppressedHookWarning(async () => {
		for (let layoutIndex = 0; layoutIndex < layoutCount; layoutIndex++) {
			const outcome = await runWithConnectionProbe(async () => {
				try {
					await options.probeLayoutAt(layoutIndex);
					return false;
				} catch (error) {
					const specialError = resolveAppPageSpecialError(error);
					return specialError?.kind === "http-access-fallback" && specialError.statusCode === statusCode;
				}
			});
			if (outcome.completed && outcome.result) return layoutIndex;
		}
		return null;
	}));
}
/**
* The fallback for a special error a layout threw, or a parallel slot that
* layout renders: the boundary above the layout catches it. With
* `insideLayout`, the layout re-renders around its own segment's boundary
* instead. Without a segment boundary, Next.js' built-in not-found,
* forbidden or unauthorized page renders inside the root layout, or without
* it when the root layout, or a slot beside it outside `insideLayout`, threw.
*/
function renderLayoutBoundaryFallback(options, statusCode, layoutIndex, fallbackOptions) {
	const { route } = options;
	const layoutTreePositions = route.layoutTreePositions ?? [];
	const boundaryModules = statusCode === 403 ? route.segmentForbiddens : statusCode === 401 ? route.segmentUnauthorizeds : route.segmentNotFounds;
	const boundaryTreePositions = statusCode === 403 ? route.segmentForbiddenTreePositions : statusCode === 401 ? route.segmentUnauthorizedTreePositions : route.segmentNotFoundTreePositions;
	const insideLayout = fallbackOptions.insideLayout === true;
	const ownLayoutTreePosition = layoutTreePositions[layoutIndex];
	const layoutTreePosition = ownLayoutTreePosition === void 0 || !insideLayout ? ownLayoutTreePosition : ownLayoutTreePosition + 1;
	const renderedLayoutCount = insideLayout ? layoutIndex + 1 : layoutIndex;
	const boundary = layoutTreePosition === void 0 ? null : resolveAppPageLayoutHttpAccessBoundary({
		boundaryModules: boundaryModules ?? [],
		boundaryTreePositions: boundaryTreePositions ?? [],
		layoutTreePosition
	});
	const boundaryModule = boundary?.module ?? getDefaultHttpAccessFallbackModule(statusCode);
	if (!boundaryModule) return Promise.resolve(null);
	const boundaryTreePosition = Math.max(boundary?.treePosition ?? 0, resolveAppPageRootHttpAccessBoundaryTreePosition(route.routeSegments, layoutTreePositions, layoutTreePosition));
	const headBoundary = resolveAppPageLayoutHttpAccessBoundary({
		boundaryModules: boundaryModules ?? [],
		boundaryTreePositions: boundaryTreePositions ?? [],
		layoutTreePosition: Number.POSITIVE_INFINITY
	});
	return options.renderHttpAccessFallbackPage(statusCode, {
		boundaryComponent: boundaryModule.default,
		boundaryModule,
		headBoundaryModule: headBoundary?.module ?? boundaryModule,
		headLayouts: fallbackOptions.headLayouts,
		...fallbackOptions.intercept ? { intercept: fallbackOptions.intercept } : {},
		...fallbackOptions.isCacheCandidate ? { isCacheCandidate: true } : {},
		layouts: route.layouts.filter((_, index) => index < renderedLayoutCount && (layoutTreePositions[index] ?? 0) <= boundaryTreePosition),
		matchedParams: options.params,
		...fallbackOptions.routeHead ? { routeHead: fallbackOptions.routeHead } : {}
	}, null);
}
/**
* The fallback for a page's `notFound()` / `forbidden()` / `unauthorized()`.
* Next.js wraps each segment's children in its boundaries, with or without a
* layout, so the route's deepest boundary catches the signal and replaces
* every layout below its segment. Without one, the built-in not-found,
* forbidden or unauthorized page renders inside the root layout. Returns
* `null` for routes without segment data.
* https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/create-component-tree.tsx
*/
function renderPageSegmentBoundaryFallback(options, statusCode, intercept, isCacheCandidate, routeHead) {
	const { route } = options;
	const boundaryModules = statusCode === 403 ? route.segmentForbiddens : statusCode === 401 ? route.segmentUnauthorizeds : route.segmentNotFounds;
	const boundaryTreePositions = statusCode === 403 ? route.segmentForbiddenTreePositions : statusCode === 401 ? route.segmentUnauthorizedTreePositions : route.segmentNotFoundTreePositions;
	if (!boundaryTreePositions) return null;
	const boundary = resolveAppPageLayoutHttpAccessBoundary({
		boundaryModules: boundaryModules ?? [],
		boundaryTreePositions,
		layoutTreePosition: Number.POSITIVE_INFINITY
	});
	const boundaryModule = boundary?.module ?? getDefaultHttpAccessFallbackModule(statusCode);
	if (!boundaryModule) return Promise.resolve(null);
	const layoutTreePositions = route.layoutTreePositions ?? [];
	const boundaryTreePosition = Math.max(boundary?.treePosition ?? 0, resolveAppPageRootHttpAccessBoundaryTreePosition(route.routeSegments, layoutTreePositions, Number.POSITIVE_INFINITY));
	return options.renderHttpAccessFallbackPage(statusCode, {
		boundaryComponent: boundaryModule.default,
		boundaryModule,
		headLayouts: route.layouts,
		intercept,
		...isCacheCandidate ? { isCacheCandidate } : {},
		layouts: route.layouts.filter((_, index) => (layoutTreePositions[index] ?? 0) <= boundaryTreePosition),
		matchedParams: options.params,
		...routeHead ? { routeHead } : {}
	}, null);
}
async function renderPageSpecialError(options, specialError, serveStreamingMetadata, intercept, isCacheCandidate = false, caughtDocument, renderedRouteHead = null) {
	const routeHead = resolveFallbackRouteHead(options, renderedRouteHead);
	return buildAppPageSpecialErrorResponse({
		basePath: options.basePath,
		buildRscRedirectFlightStream: (rscOptions) => buildRscRedirectFlightStream({
			renderToReadableStream: options.renderToReadableStream,
			digest: rscOptions.digest
		}),
		clearRequestContext: options.clearRequestContext,
		getAndClearPendingCookies,
		serveStreamingMetadata,
		isEdgeRuntime: options.isEdgeRuntime,
		isRscRequest: options.isRscRequest,
		middlewareContext: options.middlewareContext,
		async renderFallbackPage(statusCode) {
			if (caughtDocument) return caughtDocument;
			if (specialError.kind === "http-access-fallback") {
				let layoutIndex = specialError.layoutIndex ?? null;
				if (specialError.unattributed === true) layoutIndex = await findAppPageLayoutSubtreeSpecialErrorIndex(options, statusCode, layoutIndex ?? (specialError.slotLayoutIndex === void 0 ? options.route.layouts.length : specialError.slotLayoutIndex + 1)) ?? layoutIndex;
				if (layoutIndex !== null) return renderLayoutBoundaryFallback(options, statusCode, layoutIndex, {
					headLayouts: options.route.layouts.slice(0, layoutIndex),
					intercept,
					isCacheCandidate,
					routeHead
				});
			}
			if (specialError.kind === "http-access-fallback" && specialError.slotLayoutIndex !== void 0) return renderLayoutBoundaryFallback(options, statusCode, specialError.slotLayoutIndex, {
				headLayouts: options.route.layouts,
				insideLayout: specialError.slotLayoutIndex === 0 && (statusCode === 404 || isAppClientReference(options.route.layouts[0]?.default)),
				intercept,
				isCacheCandidate,
				routeHead
			});
			const pageBoundaryFallback = renderPageSegmentBoundaryFallback(options, statusCode, intercept, isCacheCandidate, routeHead);
			if (pageBoundaryFallback) return pageBoundaryFallback;
			const routeBoundaryModule = resolveAppPageRouteBoundaryModule(options.route, statusCode);
			const layoutCount = options.route.layouts.length;
			const { module: parentBoundaryModule, layoutIndex: boundaryLayoutIndex } = resolveAppPageParentHttpAccessBoundary({
				layoutIndex: layoutCount,
				rootForbiddenModule: options.rootForbiddenModule,
				rootNotFoundModule: options.rootNotFoundModule,
				rootUnauthorizedModule: options.rootUnauthorizedModule,
				routeForbiddenModules: options.route.forbiddens,
				routeNotFoundModules: options.route.notFounds,
				routeUnauthorizedModules: options.route.unauthorizeds,
				statusCode
			});
			const useLayoutAlignedBoundary = boundaryLayoutIndex !== null && (routeBoundaryModule === null || routeBoundaryModule === parentBoundaryModule);
			const fallbackOptions = {
				intercept,
				...isCacheCandidate ? { isCacheCandidate } : {},
				matchedParams: options.params,
				...routeHead ? { routeHead } : {}
			};
			if (useLayoutAlignedBoundary && boundaryLayoutIndex !== null) {
				fallbackOptions.layouts = options.route.layouts.slice(0, boundaryLayoutIndex + 1);
				if (parentBoundaryModule) {
					fallbackOptions.boundaryComponent = parentBoundaryModule.default;
					fallbackOptions.boundaryModule = parentBoundaryModule;
				}
			}
			return options.renderHttpAccessFallbackPage(statusCode, fallbackOptions, null);
		},
		request: options.request,
		specialError
	});
}
//#endregion
export { dispatchAppPage, hasSearchParams, shouldReadAppPageCache };
