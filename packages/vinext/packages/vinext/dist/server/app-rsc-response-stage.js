import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { closeAfterResponse, closeAfterResponseWithBody, createRequestContext, runWithRequestContext } from "../shims/unified-request-context.js";
import { PRERENDER_REVALIDATE_HEADER, VINEXT_REVALIDATE_HOST_HEADER } from "../utils/protocol-headers.js";
import "./headers.js";
import { cloneRequestWithHeaders, cloneRequestWithUrl, filterInternalHeaders } from "./request-pipeline.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { runOutsideWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { isOnDemandRevalidateRequest } from "./revalidation-request.js";
import { applyEffectiveRequestCookieHeader, getDraftModeCookieHeader, headersContextFromRequest, restoreDraftModeTransition } from "../shims/headers.js";
import { ensureFetchPatch, setCurrentFetchSoftTags } from "../shims/fetch-cache.js";
import { traceFindPageComponents } from "./pages-execution-tracing.js";
import { getRenderedConcreteUrlPathsForRoute } from "./pregenerated-concrete-paths.js";
import { VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM, hasRscCacheBustingSearchParam, stripRscCacheBustingSearchParam } from "./app-rsc-cache-busting.js";
import { pickRootParams, setRootParams } from "../shims/root-params.js";
import { traceAppPageRender } from "./app-page-tracing.js";
import { buildPageCacheTags } from "./implicit-tags.js";
import "./app-worker-stages.js";
import { normalizeRscRequest } from "./app-rsc-request-normalization.js";
import { runWithPrerenderWorkUnit } from "./prerender-work-unit-setup.js";
import { stripInheritedResponseStageCookies } from "./response-stage-policy.js";
//#region src/server/app-rsc-response-stage.ts
function haveSamePageParams(first, second) {
	const firstKeys = Object.keys(first);
	const secondKeys = Object.keys(second);
	if (firstKeys.length !== secondKeys.length) return false;
	for (const key of firstKeys) {
		const firstValue = first[key];
		const secondValue = second[key];
		if (Array.isArray(firstValue)) {
			if (!Array.isArray(secondValue) || firstValue.length !== secondValue.length || firstValue.some((value, index) => value !== secondValue[index])) return false;
		} else if (firstValue !== secondValue) return false;
	}
	return true;
}
function hasProperty(value, key) {
	return key in value;
}
function isEdgeRouteHandler(handler) {
	if (!handler || typeof handler !== "object" || !hasProperty(handler, "runtime")) return false;
	return handler.runtime === "edge" || handler.runtime === "experimental-edge";
}
function isExecutionContextLike(value) {
	return !!value && typeof value === "object" && hasProperty(value, "waitUntil") && typeof value.waitUntil === "function";
}
function requestWithoutRscCacheBustingSearchParam(request) {
	const url = new URL(request.url);
	if (!hasRscCacheBustingSearchParam(url)) return request;
	stripRscCacheBustingSearchParam(url);
	return cloneRequestWithUrl(request, url.toString());
}
function pathnameForResolvedUrl(resolvedUrl) {
	return resolvedUrl.split("#", 1)[0].split("?", 1)[0];
}
function rematchAppWorkerResponseStageRoute(options, normalized, props) {
	let match = null;
	if (props.matchKind === "interception") {
		if (normalized.interceptionContextHeader !== null) match = options.matchInterceptRoute?.(props.routePathname, normalized.interceptionContextHeader, props.interceptionId) ?? null;
	} else if (props.matchKind === "raw-request") match = options.matchRawRequestRoute?.(props.routePathname) ?? null;
	else if (props.matchKind === "request") match = options.matchRequestRoute?.(props.routePathname) ?? null;
	else match = options.matchRoute(props.routePathname);
	if (!match) return null;
	if (match.route.pattern !== props.routePattern || !haveSamePageParams(match.params, props.params)) return null;
	return match;
}
async function renderAppWorkerResponseStage(options, rawRequest, ctx, props, stageOptions) {
	if (props.protocolVersion !== 13 || props.buildId !== options.buildId) return new Response("Incompatible vinext App response stage", { status: 409 });
	if (props.kind === "app-full-request") return new Response("Invalid vinext App response stage", { status: 400 });
	const rawRequestSignal = rawRequest.signal;
	options.registerCacheAdapters();
	const executionContext = isExecutionContextLike(ctx) ? ctx : getRequestExecutionContext() ?? null;
	await options.ensureInstrumentation?.(executionContext);
	const filteredHeaders = executionContext?.isInternalPagesRevalidation ? new Headers(rawRequest.headers) : filterInternalHeaders(rawRequest.headers);
	filteredHeaders.delete(VINEXT_REVALIDATE_HOST_HEADER);
	const request = cloneRequestWithHeaders(rawRequest, filteredHeaders);
	if (props.kind === "hybrid-pages") try {
		if (new URL(props.requestUrl).origin !== new URL(request.url).origin) return new Response("Invalid vinext App response stage", { status: 400 });
	} catch {
		return new Response("Invalid vinext App response stage", { status: 400 });
	}
	const liveNormalized = normalizeRscRequest(request, options.basePath, true);
	if (liveNormalized instanceof Response) return new Response("Invalid vinext App response stage", { status: 400 });
	const normalized = props.kind === "hybrid-pages" ? liveNormalized : {
		...liveNormalized,
		interceptionContextHeader: props.kind === "app-page" || props.kind === "app-route-handler" ? props.interceptionContext : liveNormalized.interceptionContextHeader,
		interceptionIdHeader: props.kind === "app-page" || props.kind === "app-route-handler" ? props.interceptionId : liveNormalized.interceptionIdHeader,
		isRscRequest: props.isRscRequest,
		mountedSlotsHeader: props.mountedSlotsHeader,
		renderMode: props.renderMode
	};
	const match = props.kind === "hybrid-pages" || props.kind === "app-metadata" || props.kind === "app-not-found" ? null : rematchAppWorkerResponseStageRoute(options, normalized, props);
	if (props.kind !== "hybrid-pages" && props.kind !== "app-metadata" && props.kind !== "app-not-found" && !match) return new Response("Invalid vinext App response stage", { status: 400 });
	const route = match?.route ?? null;
	if (route) {
		if (options.ensureRouteLoaded) await traceFindPageComponents(route.pattern, () => options.ensureRouteLoaded(route));
		if (props.kind === "app-page" && route.routeHandler || props.kind === "app-route-handler" && !route.routeHandler) return new Response("Invalid vinext App response stage", { status: 400 });
	}
	const headersContext = headersContextFromRequest(request, { draftModeSecret: options.draftModeSecret });
	const requestContext = createRequestContext({
		headersContext,
		executionContext,
		isOnDemandRevalidate: isOnDemandRevalidateRequest(request.headers.get(PRERENDER_REVALIDATE_HEADER)),
		requestSignal: executionContext?.requestSignal ?? rawRequestSignal,
		unstableCacheRevalidation: "background"
	});
	const middlewareContext = {
		headers: null,
		requestHeaders: null,
		status: null
	};
	const renderNotFound = async () => {
		options.setNavigationContext({
			pathname: props.canonicalPathname,
			searchParams: new URL(props.resolvedUrl, request.url).searchParams,
			params: {}
		});
		setRootParams({});
		return await traceAppPageRender("/404", "render", () => options.renderNotFound({
			isRscRequest: normalized.isRscRequest,
			middlewareContext,
			request,
			route: null,
			scriptNonce: props.scriptNonce ?? void 0
		})) ?? new Response("Not Found", { status: 404 });
	};
	const responsePromise = runWithRequestContext(requestContext, () => runWithPrerenderWorkUnit(async () => {
		if (props.middlewareCookieOverlay !== null) applyEffectiveRequestCookieHeader(props.middlewareCookieOverlay);
		if (props.draftModeCookie !== null) restoreDraftModeTransition(props.draftModeCookie);
		ensureFetchPatch();
		if (props.kind === "app-metadata") {
			if (!options.handleMetadataRouteRequest) return new Response("Invalid vinext App response stage", { status: 400 });
			let response = await options.handleMetadataRouteRequest(props.cleanPathname, props.routePathname) ?? new Response(null, {
				status: 204,
				headers: { ["x-vinext-app-metadata-stage-no-match"]: "1" }
			});
			const draftCookie = getDraftModeCookieHeader();
			if (draftCookie) {
				const headers = new Headers(response.headers);
				headers.append("Set-Cookie", draftCookie);
				response = preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
					headers,
					status: response.status,
					statusText: response.statusText
				}));
			}
			return response;
		}
		if (props.kind === "app-not-found") return renderNotFound();
		if (props.kind === "hybrid-pages") {
			if (!options.renderPagesFallback) return new Response("Invalid vinext App response stage", { status: 400 });
			const resolvedPathname = pathnameForResolvedUrl(props.resolvedUrl);
			if ((resolvedPathname === "/api" || resolvedPathname.startsWith("/api/") ? "api" : "page") !== props.resourceKind) return new Response("Invalid vinext App response stage", { status: 400 });
			const pageRequest = props.isDataRequest ? cloneRequestWithUrl(request, new URL(props.resolvedUrl, request.url).toString()) : request;
			const preHandlerHeaders = props.preHandlerHeaders === null ? void 0 : new Headers(props.preHandlerHeaders);
			preHandlerHeaders?.delete("Content-Length");
			const renderPagesFallback = options.renderPagesFallback;
			let pagesResponse = await runOutsideWorkStoreScope(() => renderPagesFallback({
				allowRscDocumentFallback: props.allowRscDocumentFallback,
				appRouteMatch: props.appRouteMatch ? { route: {
					isDynamic: props.appRouteMatch.isDynamic,
					pattern: props.appRouteMatch.pattern
				} } : null,
				isDataRequest: props.isDataRequest,
				isRscRequest: props.isRscRequest,
				matchKind: props.matchKind,
				middlewareContext,
				initialResponseHeaders: preHandlerHeaders,
				pathname: props.resolvedUrl,
				pagesDataRequest: props.isDataRequest ? request : null,
				request: pageRequest,
				sharedAcrossHosts: props.sharedAcrossHosts,
				url: new URL(props.requestUrl)
			}));
			if (!pagesResponse) return new Response("Invalid vinext App response stage", { status: 404 });
			if (preHandlerHeaders) pagesResponse = stripInheritedResponseStageCookies(pagesResponse, preHandlerHeaders);
			return pagesResponse;
		}
		if (!route) return new Response("Invalid vinext App response stage", { status: 400 });
		const searchParams = new URL(props.resolvedUrl, request.url).searchParams;
		const renderParams = props.params;
		options.setNavigationContext({
			pathname: props.canonicalPathname,
			searchParams,
			params: renderParams
		});
		const rootParams = pickRootParams(renderParams, route.rootParamNames);
		setRootParams(rootParams);
		if (props.kind === "app-route-handler") {
			setCurrentFetchSoftTags(buildPageCacheTags(props.cleanPathname, [], [...route.routeSegments], "route"));
			const userlandRequest = requestWithoutRscCacheBustingSearchParam(request);
			const routeHandlerRequest = isEdgeRouteHandler(route.routeHandler) ? userlandRequest : request;
			const routeHandlerUrl = new URL(routeHandlerRequest.url);
			const internalRscValues = isEdgeRouteHandler(route.routeHandler) ? [] : routeHandlerUrl.searchParams.getAll(VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM);
			routeHandlerUrl.search = searchParams.toString();
			for (const internalRscValue of internalRscValues) routeHandlerUrl.searchParams.append(VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM, internalRscValue);
			return options.dispatchMatchedRouteHandler({
				bypassInterceptionContextCache: props.bypassInterceptionContextCache,
				cachePathname: props.cachePathname,
				cleanPathname: props.cleanPathname,
				middlewareContext,
				params: route.isDynamic ? renderParams : null,
				renderNotFound,
				request: cloneRequestWithUrl(routeHandlerRequest, routeHandlerUrl.toString()),
				route,
				searchParams
			});
		}
		let pprFallbackCacheShells = [];
		if (options.createPprFallbackShells && request.method === "GET" && !normalized.isRscRequest && route.params) pprFallbackCacheShells = options.createPprFallbackShells({
			params: route.params,
			pattern: route.pattern,
			rootParamNames: route.rootParamNames
		}, renderParams);
		return options.dispatchMatchedPage({
			bypassInterceptionContextCache: props.bypassInterceptionContextCache,
			cachePathname: props.cachePathname,
			cleanPathname: props.cleanPathname,
			displayPathname: props.canonicalPathname,
			formState: null,
			handlerStart: process.env.NODE_ENV !== "production" ? performance.now() : 0,
			interceptionContext: normalized.interceptionContextHeader,
			interceptionId: normalized.interceptionIdHeader,
			interceptionPathname: props.matchKind === "resolved" ? props.cleanPathname : normalized.requestPathname,
			isProgressiveActionRender: false,
			isRscRequest: normalized.isRscRequest,
			middlewareContext,
			mountedSlotsHeader: normalized.mountedSlotsHeader,
			params: renderParams,
			pprFallbackCacheShells,
			renderedConcreteUrlPaths: getRenderedConcreteUrlPathsForRoute(route.pattern),
			rootParams,
			request,
			renderedPathAndSearch: props.resolvedUrl,
			route,
			searchParams,
			scriptNonce: props.scriptNonce ?? void 0,
			renderMode: normalized.renderMode,
			renderWholeDocument: stageOptions?.renderWholeDocument === true
		});
	}, {
		cacheComponents: options.createPprFallbackShells !== void 0,
		route: () => props.canonicalPathname
	}));
	let response;
	try {
		response = await responsePromise;
	} catch (error) {
		await closeAfterResponse(requestContext);
		throw error;
	}
	return closeAfterResponseWithBody(response, requestContext);
}
//#endregion
export { renderAppWorkerResponseStage };
