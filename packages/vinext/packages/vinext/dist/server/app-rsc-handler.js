import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { closeAfterResponse, closeAfterResponseWithBody, createRequestContext, runWithRequestContext } from "../shims/unified-request-context.js";
import { PRERENDER_REVALIDATE_HEADER, VINEXT_MW_CTX_HEADER, VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, VINEXT_PRERENDER_SPECULATIVE_HEADER, VINEXT_REVALIDATE_HOST_HEADER } from "../utils/protocol-headers.js";
import { buildRequestHeadersFromMiddlewareResponse, hasMiddlewareRequestHeaderOverrides } from "../utils/middleware-request-headers.js";
import { requestContextFromRequest } from "../config/request-context.js";
import { isExternalUrl } from "../utils/external-url.js";
import { hasBasePath, restoreBasePath, stripBasePath } from "../utils/base-path.js";
import "./app-rsc-vary.js";
import { ACTION_REVALIDATED_HEADER, FLIGHT_HEADERS, VINEXT_PARAMS_HEADER, VINEXT_PRERENDER_REWRITTEN_HEADER, VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, VINEXT_ROUTE_MISS_HEADER, VINEXT_SPECIAL_ERROR_STATUS_HEADER } from "./headers.js";
import { badRequestResponse, notFoundResponse, notFoundStaticAssetResponse } from "./http-error-responses.js";
import { cloneRequestWithHeaders, cloneRequestWithUrl, filterInternalHeaders, hasUrlParserDotSegment, normalizeTrailingSlash, normalizeTrailingSlashPathname, resolvePublicFileRoute, stripRequestUrlFragment } from "./request-pipeline.js";
import { assetPrefixPathname, isNextStaticPath } from "../utils/asset-prefix.js";
import { normalizePathnameForRouteMatch, normalizePathnameForRouteMatchStrict } from "../routing/utils.js";
import { patternToNextFormat } from "../routing/route-validation.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { runOutsideWorkStoreScope } from "../shims/internal/work-store-scope.js";
import { isInterceptionMatchedUrlPath, normalizePath } from "./normalize-path.js";
import { isLocaleRedirect, normalizeDefaultLocalePathname, shouldRestoreLocaleRootTrailingSlash } from "./pages-i18n.js";
import { buildNextDataNotFoundResponse, normalizePagesDataRequest } from "./pages-data-route.js";
import { markRouteCacheabilityDynamic, preserveRouteCacheabilityResponsePolicy, resetRouteCacheability } from "../shims/cacheability-classification.js";
import { NEVER_CACHE_CONTROL, SERVER_ACTION_CACHE_CONTROL, applyCdnResponseHeaders, captureCdnResponsePolicyOverrides, isCdnResponsePolicyHeader, reconcileCdnResponseHeadersAfterOuterPolicy } from "./cache-control.js";
import { isOnDemandRevalidateRequest } from "./revalidation-request.js";
import { getActiveDraftModeState, getDraftModeCookieHeader, getEffectiveRequestCookieHeader, getHeadersContext, hasEffectiveRequestCookieChanges, headersContextFromRequest, isDraftModeEnabled, isDraftModeRequest, runStaticParamsCheckDetached, runWithHeadersContext } from "../shims/headers.js";
import { normalizePathTrailingSlash } from "../shims/url-utils.js";
import { mergeRewriteQuery } from "../utils/query.js";
import { getScriptNonceFromHeaderSources } from "./csp.js";
import { traceFindPageComponents } from "./pages-execution-tracing.js";
import { DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES, isImageOptimizationPath, markImageOptimizationSignal, resolveDevImageRedirect } from "./image-optimization.js";
import { parseCacheabilityManifest } from "./cacheability-manifest.js";
import { getRenderedConcreteUrlPathsForRoute } from "./pregenerated-concrete-paths.js";
import { openForwardedMiddlewareContext } from "./forwarded-middleware-context.js";
import { consumeResponseStageLinkProvenance, copyLinkHeaderProvenance } from "./app-response-header-provenance.js";
import { replaceFrameworkRequestRoute, resetFrameworkRequestRoute, setFrameworkRequestRoute, traceFrameworkRequest } from "./request-tracing.js";
import { mergeMiddlewareResponseHeaders, mergeMiddlewareResponseHeadersOntoResponse, withExternalRewriteResponseHeaders } from "./middleware-response-headers.js";
import { VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM, canonicalizeDynamicShellRscRequestHeaders, canonicalizeLoadingShellRscRequestHeaders, canonicalizePrewarmableRscRequestHeaders, createCanonicalRscRequestUrl, createRscRedirectLocation, createRscRequestUrl, hasRscCacheBustingSearchParam, resolveInvalidRscCacheBustingRequest, stripRscCacheBustingSearchParam } from "./app-rsc-cache-busting.js";
import { matchPrerenderRouteParamsPayload, readTrustedPrerenderRouteParams, serializePrerenderRouteParamsHeader } from "./prerender-route-params.js";
import { pickRootParams, setRootParams } from "../shims/root-params.js";
import { flattenErrorCauses } from "../utils/error-cause.js";
import { applyAppRscConfigHeaders, finalizeAppRscResponse, isAppRscResponseConfigHeadersApplied, isStreamedActionRedirectResponse, markAppRscApplicationResponse, markAppRscResponseConfigHeadersApplied, markAppRscRouteHandlerResponse, markStreamedActionRedirectResponse } from "./app-rsc-response-finalizer.js";
import { respondServerActionNotFound } from "./server-action-not-found.js";
import { isPossibleAppRouteActionRequest } from "./app-action-request.js";
import "./app-page-response.js";
import { parseNextHttpErrorDigest } from "./next-error-digest.js";
import { isAppRouteHandlerRoute } from "./app-rsc-route-matching.js";
import { resolveAppPageNavigationParams } from "./app-page-navigation-params.js";
import { traceAppPageRender } from "./app-page-tracing.js";
import { normalizeInterceptionContextHeader } from "./app-interception-context-header.js";
import { buildPageCacheTags } from "./implicit-tags.js";
import { buildPostMwRequestContext } from "./app-post-middleware-context.js";
import { createRouteTreePrefetchResponse, isRouteTreePrefetchRequest } from "./app-route-tree-prefetch.js";
import { createSharedAppCacheIdentity, createSharedAppPageCacheIdentity, createSharedAppRouteCacheIdentity, createSharedHybridPagesCacheIdentity, isStaticCandidateAppPageDispatch, prepareSharedAppPageDispatch, withoutAppPageDispatchQuery } from "./app-worker-stages.js";
import { normalizeRscRequest } from "./app-rsc-request-normalization.js";
import { hasPagesPreviewCookie } from "./pages-response-stage.js";
import { runWithPrerenderWorkUnit } from "./prerender-work-unit-setup.js";
import { adapterSharedCacheIdentity, adapterUsesSharedCacheIdentity, pagesCacheIdentityOrigin, pagesPageSharesAcrossHosts } from "./shared-cache-identity.js";
import { consumePagesResponseStagePolicyOwner, withoutResponseStageVary } from "./response-stage-policy.js";
//#region src/server/app-rsc-handler.ts
const HAS_CONFIG_HEADERS = process.env.__VINEXT_HAS_CONFIG_HEADERS !== "false";
const HAS_CONFIG_REDIRECTS = process.env.__VINEXT_HAS_CONFIG_REDIRECTS !== "false";
const HAS_CONFIG_REWRITES = process.env.__VINEXT_HAS_CONFIG_REWRITES !== "false";
/**
* Decode an interception context to the canonical source pathname it names.
* Throws for any value the client could not send back as its context header.
*/
function decodeInterceptionSourcePathname(context) {
	if (!isInterceptionMatchedUrlPath(context)) throw new Error("Invalid interception source pathname");
	if (new URL(context, "http://n").pathname !== context) throw new Error("Interception source is not a parsed URL pathname");
	const decodedSourcePathname = normalizePathnameForRouteMatchStrict(context);
	if (/[\t\n\r]/.test(decodedSourcePathname)) throw new Error("Interception source contains a stripped URL character");
	if (hasUrlParserDotSegment(decodedSourcePathname)) throw new Error("Interception source contains a URL dot segment");
	const sourcePathname = normalizePath(decodedSourcePathname);
	if (sourcePathname !== decodedSourcePathname) throw new Error("Non-canonical interception source pathname");
	return sourcePathname;
}
/**
* Whether a server-derived context satisfies the whole inbound header
* contract, so the client can send it back unchanged on its next request.
*/
function isValidInterceptionSourceContext(context) {
	if (normalizeInterceptionContextHeader(context) !== context) return false;
	try {
		decodeInterceptionSourcePathname(context);
		return true;
	} catch {
		return false;
	}
}
function ruleUsesUnkeyedRequestCondition(rule) {
	return [...rule.has ?? [], ...rule.missing ?? []].some((condition) => condition.type === "header" || condition.type === "cookie" || condition.type === "host");
}
function markConditionalRewriteCacheability(rewrite) {
	if (ruleUsesUnkeyedRequestCondition(rewrite)) markRouteCacheabilityDynamic("next.config rewrite depends on request headers, cookies, or hostnames");
}
function markConditionalRedirectCacheability(redirect) {
	if (ruleUsesUnkeyedRequestCondition(redirect)) markRouteCacheabilityDynamic("next.config redirect depends on request headers, cookies, or hostnames");
}
function haveSameRequestCookies(first, second) {
	if (first.size !== second.size) return false;
	for (const [name, value] of first) if (second.get(name) !== value) return false;
	return true;
}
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
function rewriteCachePathname(sourcePathname, resolvedPathname) {
	return `${sourcePathname}?__vinext_rewrite=${encodeURIComponent(resolvedPathname)}`;
}
function requestOptsOutOfWorkerResponseStage(request, options, scriptNonce, allowInternalRscDocumentFallback) {
	if (request.method !== "GET" && request.method !== "HEAD") return true;
	if (allowInternalRscDocumentFallback || scriptNonce !== void 0) return true;
	if (isDraftModeRequest(request, options.draftModeSecret) || isDraftModeEnabled()) return true;
	if (isOnDemandRevalidateRequest(request.headers.get("x-prerender-revalidate"))) return true;
	if (request.headers.has("x-vinext-prerender-route-params")) return true;
	return false;
}
let parsedCacheabilityRequestProjection;
function readCacheabilityRequestProjection(options) {
	const raw = options.cacheabilityRequestProjection;
	if (!raw || !options.buildId) return null;
	if (parsedCacheabilityRequestProjection?.raw !== raw || parsedCacheabilityRequestProjection.buildId !== options.buildId) parsedCacheabilityRequestProjection = {
		buildId: options.buildId,
		manifest: parseCacheabilityManifest(raw, options.buildId),
		raw
	};
	return parsedCacheabilityRequestProjection.manifest;
}
function isSameInterceptionSource(a, b) {
	return b != null && (a.authorizationRoute ?? a.route) === b.route && haveSamePageParams(a.authorizationParams ?? a.params, b.params);
}
function applyMiddlewareContextToResponse(response, middlewareContext, appendToPostConfigLink = false) {
	if (!middlewareContext.headers && middlewareContext.status == null) return response;
	const headers = new Headers(response.headers);
	const responseLink = appendToPostConfigLink ? headers.get("link") : null;
	mergeMiddlewareResponseHeadersOntoResponse(headers, middlewareContext.headers);
	const middlewareLink = middlewareContext.headers?.get("link");
	if (responseLink && middlewareLink) headers.set("link", `${middlewareLink}, ${responseLink}`);
	return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
		status: response.status === 304 ? 304 : middlewareContext.status ?? response.status,
		statusText: response.statusText,
		headers
	}));
}
/**
* These headers describe the current routed request, not the shared RSC
* bytes, so they are composed above a transported response stage: a cache HIT
* cannot replay another query/path and never loses dynamic params. An
* intercepted response's params include its target's, which this match lacks,
* so the response stage keeps them under an interception context, in its
* cache identity.
*/
function withRoutedRscHeaders(response, navigationParams, resolvedUrl, keepsRenderedParams) {
	const headers = new Headers(response.headers);
	if (!keepsRenderedParams || !headers.has("X-Vinext-Params")) {
		if (Object.keys(navigationParams).length > 0) headers.set(VINEXT_PARAMS_HEADER, encodeURIComponent(JSON.stringify(navigationParams)));
		else headers.delete(VINEXT_PARAMS_HEADER);
	}
	headers.set(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, encodeURIComponent(resolvedUrl));
	return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}));
}
/**
* Next.js answers a Link's segment prefetch of a page whose notFound(),
* forbidden() or unauthorized() it stored with a 200, so its router renders
* the page's fallback without loading the document. A shared response stage
* gives that prefetch the navigation's response, so the request's own headers
* decide the status here.
*/
function withStoredSpecialErrorStatus(response, isSegmentPrefetch) {
	const marker = response.headers.get(VINEXT_SPECIAL_ERROR_STATUS_HEADER);
	if (marker === null) return response;
	const headers = new Headers(response.headers);
	headers.delete(VINEXT_SPECIAL_ERROR_STATUS_HEADER);
	const storedStatus = Number(marker);
	const isStoredSpecialError = storedStatus === 401 || storedStatus === 403 || storedStatus === 404;
	const status = response.status === 304 || !isStoredSpecialError ? response.status : isSegmentPrefetch ? 200 : storedStatus;
	return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
		headers,
		status,
		statusText: status === response.status ? response.statusText : ""
	}));
}
/** Send a routing-level not-found from a dispatch as an unmatched route's 404. */
function withRouteMissCacheControl(response) {
	if (!response.headers.has("x-vinext-route-miss")) return response;
	replaceFrameworkRequestRoute("/404");
	let unmarkedResponse = response;
	try {
		response.headers.delete(VINEXT_ROUTE_MISS_HEADER);
		response.headers.delete(VINEXT_PARAMS_HEADER);
	} catch {
		const headers = new Headers(response.headers);
		headers.delete(VINEXT_ROUTE_MISS_HEADER);
		headers.delete(VINEXT_PARAMS_HEADER);
		unmarkedResponse = preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		}));
		copyLinkHeaderProvenance(response.headers, unmarkedResponse.headers);
		if (isAppRscResponseConfigHeadersApplied(response)) markAppRscResponseConfigHeadersApplied(unmarkedResponse);
	}
	return withUnmatchedRouteCacheControl(unmarkedResponse);
}
function hasProperty(value, key) {
	return key in value;
}
function isEdgeRouteHandler(handler) {
	if (!handler || typeof handler !== "object" || !hasProperty(handler, "runtime")) return false;
	return handler.runtime === "edge" || handler.runtime === "experimental-edge";
}
function isExecutionContextLike(value) {
	if (!value || typeof value !== "object") return false;
	return hasProperty(value, "waitUntil") && typeof value.waitUntil === "function";
}
function isForwardedActionContext(value) {
	return value !== null && typeof value === "object" && hasProperty(value, "actionForwarded") && value.actionForwarded === true;
}
async function applyRewrite(options, cleanPathname, recordCacheability = true) {
	if (!HAS_CONFIG_REWRITES || !options.rewrites.length) return null;
	const sourcePathname = options.paramsPathname ?? cleanPathname;
	const configMatchers = await import("../config/config-matchers.js");
	const rewritten = configMatchers.matchRewrite(sourcePathname, options.rewrites, options.requestContext, options.basePathState, options.paramsPathname, recordCacheability ? markConditionalRewriteCacheability : void 0);
	if (!rewritten) return null;
	if (isExternalUrl(rewritten)) {
		const validationResponse = await options.validateExternalRewriteRequest();
		if (validationResponse) return validationResponse;
		const { requestWithMiddlewareContextHeaders } = await import("./app-middleware.js");
		const proxyRequest = requestWithMiddlewareContextHeaders(options.request, options.middlewareContext);
		options.clearRequestContext();
		return markAppRscResponseConfigHeadersApplied(withExternalRewriteResponseHeaders(await configMatchers.proxyExternalRequest(proxyRequest, rewritten), new Headers(), options.middlewareContext.headers?.getSetCookie() ?? []));
	}
	return rewritten;
}
function requestContextForResolvedUrl(requestContext, resolvedUrl, baseUrl) {
	return {
		cookies: requestContext.cookies,
		headers: requestContext.headers,
		host: requestContext.host,
		query: new URL(resolvedUrl, baseUrl).searchParams
	};
}
function pathnameForResolvedUrl(resolvedUrl) {
	return resolvedUrl.split("#", 1)[0].split("?", 1)[0];
}
/**
* Percent-encode the code points the URL parser encodes in a path (so `é`
* becomes `%C3%A9`) without resolving dot segments or `\`: Next.js only parses
* a rewrite destination's template, so a captured `../admin` stays verbatim.
*/
function serializeResolvedUrl(resolvedUrl, base) {
	const resolved = new URL(resolvedUrl, base);
	stripRscCacheBustingSearchParam(resolved);
	return pathnameForResolvedUrl(resolvedUrl).replace(/[\0-\x20"<>`{}^\x7F]|[^\0-\x7F]/gu, (char) => char.length === 1 && char >= "\ud800" && char <= "\udfff" ? "%EF%BF%BD" : encodeURIComponent(char)) + resolved.search + resolved.hash;
}
async function applyConfigHeadersToMiddlewareRedirect(response, options) {
	if (response.status < 300 || response.status >= 400) return response;
	if (!HAS_CONFIG_HEADERS || !options.configHeaders.length) return response;
	const { applyConfigHeadersToResponse } = await import("./config-headers.js");
	const headers = new Headers();
	applyConfigHeadersToResponse(headers, {
		configHeaders: options.configHeaders,
		pathname: options.pathname,
		requestContext: options.requestContext,
		basePathState: options.basePathState,
		middlewareHeaders: response.headers,
		recordCacheability: options.recordCacheability
	});
	if (!headers.entries().next().done) {
		mergeMiddlewareResponseHeaders(headers, response.headers);
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers
		});
	}
	return response;
}
function requestWithoutRscCacheBustingSearchParam(request) {
	const url = new URL(request.url);
	if (!hasRscCacheBustingSearchParam(url)) return request;
	stripRscCacheBustingSearchParam(url);
	return cloneRequestWithUrl(request, url.toString());
}
/** Send a response with a never-cache policy, rebuilding immutable headers. */
function withNeverCacheControl(response, cacheControl = NEVER_CACHE_CONTROL) {
	const applyNoStore = (headers) => {
		applyCdnResponseHeaders(headers, { cacheControl });
	};
	let markedResponse = response;
	try {
		applyNoStore(markedResponse.headers);
	} catch {
		const headers = new Headers(response.headers);
		applyNoStore(headers);
		markedResponse = new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		});
	}
	return markedResponse;
}
const unmatchedRouteResponses = /* @__PURE__ */ new WeakSet();
/** Send an unmatched route's 404 with the never-cache policy, as Next.js does. */
function withUnmatchedRouteCacheControl(response) {
	const markedResponse = withNeverCacheControl(response);
	unmatchedRouteResponses.add(markedResponse);
	return markedResponse;
}
const serverActionResponses = /* @__PURE__ */ new WeakSet();
function markServerActionResponse(response) {
	serverActionResponses.add(response);
	return response;
}
/**
* A fetch action's redirect that streams its target's render keeps the
* target's policy, as in Next.js. Every other action response is never cached.
*/
function withServerActionCacheControl(response) {
	if (isStreamedActionRedirectResponse(response)) return response;
	return withNeverCacheControl(response, SERVER_ACTION_CACHE_CONTROL);
}
async function handleAppRscRequest(options, request, preMiddlewareRequestContext, middlewareContext, isDataRequest, isMiddlewareDataRequest, pagesDataRequest, dispatchInternalRequest, allowInternalRscDocumentFallback, dispatchResponseStage, responseStageProbeMode = null, reportInterceptionResponseUncacheable = () => {}) {
	let interceptionResponseUncacheable = false;
	const setInterceptionResponseUncacheable = (uncacheable) => {
		interceptionResponseUncacheable = uncacheable;
		reportInterceptionResponseUncacheable(uncacheable);
	};
	const handlerStart = process.env.NODE_ENV !== "production" ? performance.now() : 0;
	if (process.env.NODE_ENV !== "production") {
		const originBlock = options.validateDevRequestOrigin?.(request);
		if (originBlock) return originBlock;
	}
	const canHandleOutsideBasePath = Boolean(options.runMiddleware) || [
		...options.configRedirects,
		...options.configRewrites.beforeFiles,
		...options.configRewrites.afterFiles,
		...options.configRewrites.fallback,
		...options.configHeaders
	].some((rule) => rule.basePath === false);
	const normalized = normalizeRscRequest(request, options.basePath, canHandleOutsideBasePath, options.assetPrefix);
	if (normalized instanceof Response) {
		if (request.headers.has("X-Vinext-Interception-Context") || request.headers.has("X-Vinext-Interception-Id")) setInterceptionResponseUncacheable(true);
		return normalized;
	}
	const { url, isRscRequest, interceptionContextHeader, interceptionIdHeader, mountedSlotsHeader, renderMode, hadBasePath } = normalized;
	setFrameworkRequestRoute(void 0, isRscRequest);
	const hasRawInterceptionContext = isRscRequest && request.headers.has("X-Vinext-Interception-Context");
	if (hasRawInterceptionContext) setInterceptionResponseUncacheable(true);
	let interceptionSourcePathname = null;
	if (isRscRequest && interceptionContextHeader !== null) try {
		interceptionSourcePathname = decodeInterceptionSourcePathname(interceptionContextHeader);
	} catch {
		options.clearRequestContext();
		setInterceptionResponseUncacheable(true);
		return badRequestResponse();
	}
	const { pathname, requestPathname } = normalized;
	let cleanPathname = pathname;
	let resolvedUrl = cleanPathname + url.search;
	const originalResolvedUrl = serializeResolvedUrl(resolvedUrl, url);
	const getResolvedSearchParams = () => new URL(resolvedUrl, url).searchParams;
	const canonicalPathname = cleanPathname;
	const basePathState = {
		basePath: options.basePath,
		hadBasePath
	};
	let cleanPathnameIsRequestPathname = true;
	const matchCleanPathname = () => cleanPathnameIsRequestPathname && options.matchRequestRoute ? options.matchRequestRoute(requestPathname) : options.matchRoute(cleanPathname);
	if (interceptionIdHeader !== null && (!isRscRequest || interceptionContextHeader === null || request.method !== "GET" && request.method !== "HEAD" || !options.hasInterceptionId(interceptionIdHeader))) {
		setInterceptionResponseUncacheable(true);
		return badRequestResponse();
	}
	if (interceptionIdHeader !== null) {
		const selectorCacheBustingRedirect = await resolveInvalidRscCacheBustingRequest({
			isRscRequest,
			request
		});
		if (selectorCacheBustingRedirect) return selectorCacheBustingRedirect;
	}
	const provesConcreteInterceptionSource = (sourceMatch, sourceContext = interceptionContextHeader) => {
		if (sourceMatch === null) return false;
		if (sourceMatch.interceptionSourceIsConcrete !== void 0) return sourceMatch.interceptionSourceIsConcrete;
		return sourceContext !== null && (options.matchRequestRoute ?? options.matchRoute)(sourceContext)?.route === (sourceMatch.authorizationRoute ?? sourceMatch.route);
	};
	if (provesConcreteInterceptionSource(hadBasePath && hasRawInterceptionContext && interceptionContextHeader !== null ? options.matchInterceptRoute?.(requestPathname, interceptionContextHeader, interceptionIdHeader) ?? null : null)) setInterceptionResponseUncacheable(false);
	if (pathname === "/__vinext/prerender/static-params" || pathname === "/__vinext/prerender/pages-static-paths" || pathname === "/__vinext/prerender/metadata-routes") {
		const { handleAppPrerenderEndpoint } = await import("./app-prerender-endpoints.js");
		const prerenderEndpointResponse = await handleAppPrerenderEndpoint(request, {
			isPrerenderEnabled() {
				return process.env.VINEXT_PRERENDER === "1" || getRequestExecutionContext()?.isPrerenderPathDiscovery === true;
			},
			getMetadataRoutePaths: options.getPrerenderMetadataRoutePaths,
			loadPagesRoutes: options.loadPrerenderPagesRoutes,
			pathname,
			rootParamNamesByPattern: options.rootParamNamesByPattern,
			staticParamsMap: options.staticParamsMap
		});
		if (prerenderEndpointResponse) return prerenderEndpointResponse;
	}
	if (!isDataRequest && !options.skipTrailingSlashRedirect) {
		const trailingSlashRedirect = options.trailingSlash && options.isMetadataRoutePath && await options.isMetadataRoutePath(cleanPathname) ? null : normalizeTrailingSlash(requestPathname, hadBasePath ? options.basePath : "", options.trailingSlash, url.search);
		if (trailingSlashRedirect) return trailingSlashRedirect;
	}
	const matchPathname = (p) => normalizeDefaultLocalePathname(p, options.i18nConfig, { hostname: url.hostname });
	const restoreLocaleRootTrailingSlash = !pagesDataRequest && shouldRestoreLocaleRootTrailingSlash(url.pathname, options);
	const headerMatchPathname = normalizeDefaultLocalePathname(requestPathname, options.i18nConfig, {
		hostname: url.hostname,
		restoreRootTrailingSlash: restoreLocaleRootTrailingSlash
	});
	const redirectPathname = matchPathname(requestPathname);
	const configMatchers = HAS_CONFIG_REDIRECTS && options.configRedirects.length ? await import("../config/config-matchers.js") : null;
	const redirect = configMatchers ? configMatchers.matchRedirect(redirectPathname, options.configRedirects, preMiddlewareRequestContext, basePathState, dispatchResponseStage ? void 0 : markConditionalRedirectCacheability) : null;
	if (configMatchers && redirect) {
		const destination = redirect.destination;
		const location = isRscRequest && request.headers.get("RSC") === "1" ? await createRscRedirectLocation(configMatchers.encodeRedirectLocation(destination), request) : configMatchers.encodeRedirectLocation(configMatchers.preserveRedirectDestinationQuery(destination, url.search, redirect.destinationQuery));
		return new Response(null, {
			status: redirect.statusCode,
			headers: { Location: location }
		});
	}
	const rscCacheBustingRedirect = hadBasePath && interceptionIdHeader === null ? await resolveInvalidRscCacheBustingRequest({
		isRscRequest,
		request
	}) : null;
	if (rscCacheBustingRedirect) return rscCacheBustingRedirect;
	let filesystemRouteEligible = hadBasePath;
	const validateClaimedOutsideBasePathRsc = async (routeClaimed = filesystemRouteEligible) => {
		if (hadBasePath || !routeClaimed) return null;
		return resolveInvalidRscCacheBustingRequest({
			isRscRequest,
			request
		});
	};
	const runMiddleware = isOnDemandRevalidateRequest(request.headers.get("x-prerender-revalidate")) ? void 0 : options.runMiddleware;
	const isolatedMiddlewareSource = runMiddleware && request.body && !request.bodyUsed ? request.clone() : null;
	const userlandRequest = requestWithoutRscCacheBustingSearchParam(request);
	const isolatedMiddlewareRequest = isolatedMiddlewareSource ? requestWithoutRscCacheBustingSearchParam(isolatedMiddlewareSource) : void 0;
	let didMiddlewareRewrite = false;
	let didMiddlewareRewritePathname = false;
	let resolvedPathnameHasBasePath = hadBasePath;
	const currentBasePathState = () => ({
		basePath: options.basePath,
		hadBasePath: resolvedPathnameHasBasePath
	});
	if (runMiddleware) {
		const middlewareResult = await runMiddleware({
			cleanPathname,
			context: middlewareContext,
			externalRewriteRequest: request,
			hadBasePath,
			isDataRequest: isMiddlewareDataRequest,
			middlewareRequest: isolatedMiddlewareRequest,
			request: userlandRequest,
			restoreLocaleRootTrailingSlash,
			validateExternalRewriteRequest: () => validateClaimedOutsideBasePathRsc(true)
		});
		if (!dispatchResponseStage && middlewareResult.pathnameEligible) markRouteCacheabilityDynamic(middlewareResult.matched ? "middleware matched this request" : "middleware is eligible for this pathname");
		if (middlewareResult.kind === "response") {
			if (request.body && !request.body.locked) request.body.cancel().catch(() => {});
			if (middlewareResult.externalRewrite) {
				const headers = new Headers();
				await applyAppRscConfigHeaders(headers, request, {
					basePath: options.basePath,
					configHeaders: options.configHeaders,
					i18nConfig: options.i18nConfig,
					restoreLocaleRootTrailingSlash,
					middlewareHeaders: middlewareContext.headers,
					recordCacheability: dispatchResponseStage === void 0,
					requestContext: preMiddlewareRequestContext
				});
				return markAppRscResponseConfigHeadersApplied(withExternalRewriteResponseHeaders(middlewareResult.response, headers, []));
			}
			middlewareContext.headers ??= new Headers(middlewareResult.response.headers);
			return applyConfigHeadersToMiddlewareRedirect(middlewareResult.response, {
				basePathState,
				configHeaders: options.configHeaders,
				pathname: headerMatchPathname,
				recordCacheability: dispatchResponseStage === void 0,
				requestContext: preMiddlewareRequestContext
			});
		}
		cleanPathname = middlewareResult.cleanPathname;
		didMiddlewareRewrite = middlewareResult.rewritten;
		if (didMiddlewareRewrite) resolvedPathnameHasBasePath = middlewareResult.rewriteHadBasePath ?? true;
		if (didMiddlewareRewrite || cleanPathname !== pathname) cleanPathnameIsRequestPathname = false;
		didMiddlewareRewritePathname = cleanPathname !== pathname;
		if (middlewareResult.search !== null) url.search = middlewareResult.search;
		resolvedUrl = cleanPathname + url.search;
	}
	const scriptNonce = getScriptNonceFromHeaderSources(request.headers, middlewareContext.headers);
	const hasMiddlewareCookieOverlay = hasEffectiveRequestCookieChanges(request.headers.get("cookie"));
	const middlewareCookieOverlay = hasMiddlewareCookieOverlay ? getEffectiveRequestCookieHeader() ?? "" : null;
	const draftModeCookie = dispatchResponseStage || options.renderResponseStageLocally ? getDraftModeCookieHeader() : null;
	const responseStageCacheability = (resolvedRouteUrl) => ({
		policyHeaders: null,
		probeMode: responseStageProbeMode,
		resolvedRoutePathname: pathnameForResolvedUrl(resolvedRouteUrl)
	});
	let responseStagePolicyPromise;
	const loadResponseStagePolicy = () => responseStagePolicyPromise ??= options.configHeaders.length ? import("./config-headers.js").then(({ resolveResponseStageCachePolicy }) => withoutResponseStageVary(resolveResponseStageCachePolicy({
		basePathState,
		configHeaders: options.configHeaders,
		pathname: headerMatchPathname,
		requestContext: preMiddlewareRequestContext
	}))) : Promise.resolve(null);
	let canUseSharedWorkerResponseStage = draftModeCookie === null && !hasMiddlewareCookieOverlay && !hasMiddlewareRequestHeaderOverrides(middlewareContext.requestHeaders ?? middlewareContext.headers) && !requestOptsOutOfWorkerResponseStage(request, options, scriptNonce, allowInternalRscDocumentFallback);
	const isOnDemandRevalidate = isOnDemandRevalidateRequest(request.headers.get(PRERENDER_REVALIDATE_HEADER));
	const transportedResponseStage = dispatchResponseStage ? async (stageRequest, props) => {
		const responseStagePolicy = await loadResponseStagePolicy();
		const cache = responseStageProbeMode || isOnDemandRevalidate || (props.kind === "app-page" || props.kind === "app-route-handler") && (props.bypassInterceptionContextCache || props.forceDynamic === true && responseStagePolicy === null) ? "bypass" : canUseSharedWorkerResponseStage ? "shared" : "bypass";
		let dispatchRequest = props.kind === "app-page" ? prepareSharedAppPageDispatch(stageRequest, cache) : stageRequest;
		let dispatchProps = props;
		let canonicalRsc = null;
		if (cache === "shared" && props.kind === "app-page" && props.isRscRequest && (props.matchKind === "request" || props.matchKind === "resolved") && props.interceptionContext === null && props.interceptionId === null && props.mountedSlotsHeader === null) {
			const headers = new Headers(dispatchRequest.headers);
			if (props.renderMode === "navigation" ? canonicalizePrewarmableRscRequestHeaders(headers) : props.renderMode === "prefetch-loading-shell" && props.canUseCanonicalLoadingShell ? canonicalizeLoadingShellRscRequestHeaders(headers) : props.renderMode === "prefetch-dynamic-shell" ? canonicalizeDynamicShellRscRequestHeaders(headers) : false) {
				canonicalRsc = {
					headers,
					navigation: props.renderMode !== "prefetch-loading-shell"
				};
				dispatchRequest = cloneRequestWithHeaders(dispatchRequest, headers);
				if (props.renderMode === "prefetch-dynamic-shell") {
					const queryFree = withoutAppPageDispatchQuery(dispatchRequest.url, {
						...props,
						renderMode: "navigation"
					});
					dispatchRequest = cloneRequestWithUrl(dispatchRequest, queryFree.url);
					dispatchProps = queryFree.props;
				}
			}
		}
		let stageProps = {
			...dispatchProps,
			cacheability: {
				...props.cacheability,
				policyHeaders: responseStagePolicy
			}
		};
		if (cache === "shared" && responseStagePolicy === null && stageProps.kind === "app-page") {
			const projection = readCacheabilityRequestProjection(options);
			if (projection && isStaticCandidateAppPageDispatch(projection, dispatchRequest, stageProps)) {
				const queryFree = withoutAppPageDispatchQuery(dispatchRequest.url, stageProps);
				dispatchRequest = cloneRequestWithUrl(dispatchRequest, queryFree.url);
				stageProps = queryFree.props;
			}
		}
		if (canonicalRsc) {
			const rscPath = canonicalRsc.navigation ? createCanonicalRscRequestUrl(dispatchRequest.url) : await createRscRequestUrl(dispatchRequest.url, canonicalRsc.headers);
			dispatchRequest = cloneRequestWithUrl(dispatchRequest, new URL(rscPath, dispatchRequest.url).toString());
		}
		const cacheIdentity = cache !== "shared" || stageProps.kind === "app-full-request" || stageProps.kind === "hybrid-pages" || !adapterUsesSharedCacheIdentity() ? void 0 : adapterSharedCacheIdentity() !== "query-free" || responseStagePolicy !== null ? createSharedAppCacheIdentity(dispatchRequest, stageProps) : stageProps.kind === "app-page" && stageProps.matchKind !== "interception" && stageProps.interceptionContext === null && stageProps.interceptionId === null && stageProps.mountedSlotsHeader === null ? createSharedAppPageCacheIdentity(dispatchRequest, stageProps) : stageProps.kind === "app-metadata" || stageProps.kind === "app-route-handler" && stageProps.matchKind !== "interception" ? createSharedAppRouteCacheIdentity(dispatchRequest, stageProps) : createSharedAppCacheIdentity(dispatchRequest, stageProps);
		let response = await dispatchResponseStage(dispatchRequest, stageProps, cacheIdentity ? {
			cache,
			cacheIdentity
		} : { cache });
		if (stageRequest.method.toUpperCase() === "HEAD" && response.body) {
			await response.body.cancel();
			response = new Response(null, {
				headers: response.headers,
				status: response.status,
				statusText: response.statusText
			});
		}
		return response;
	} : void 0;
	const responseStageRequest = (stageRequest = request) => {
		const activeHeaders = getHeadersContext()?.headers;
		if (!activeHeaders) return stageRequest;
		return cloneRequestWithHeaders(stageRequest, new Headers(activeHeaders));
	};
	const renderMetadataRouteIfMatched = async () => {
		if (!filesystemRouteEligible || (options.isMetadataRoute ? !options.isMetadataRoute(cleanPathname) : !options.handleMetadataRouteRequest)) return null;
		const metadataRoutePathname = cleanPathnameIsRequestPathname ? requestPathname : cleanPathname;
		const metadataResponseStage = transportedResponseStage ?? options.renderResponseStageLocally;
		if (metadataResponseStage) {
			const response = await metadataResponseStage(responseStageRequest(), {
				kind: "app-metadata",
				buildId: options.buildId,
				cacheability: responseStageCacheability(resolvedUrl),
				canonicalPathname,
				cleanPathname,
				draftModeCookie,
				isRscRequest,
				middlewareCookieOverlay,
				mountedSlotsHeader,
				protocolVersion: 13,
				requestOrigin: url.origin,
				renderMode,
				resolvedUrl,
				routePathname: metadataRoutePathname,
				scriptNonce: scriptNonce ?? null
			});
			if (response.headers.get("x-vinext-app-metadata-stage-no-match") === "1") {
				await response.body?.cancel();
				return null;
			}
			return response;
		}
		return options.handleMetadataRouteRequest?.(cleanPathname, metadataRoutePathname) ?? null;
	};
	const applyConfigHeadersToResponseStage = async (response, preserveExistingPolicy = false, routeHandlerRuntime) => {
		const headers = new Headers(response.headers);
		copyLinkHeaderProvenance(response.headers, headers);
		await applyAppRscConfigHeaders(headers, request, {
			basePath: options.basePath,
			configHeaders: options.configHeaders,
			i18nConfig: options.i18nConfig,
			restoreLocaleRootTrailingSlash,
			middlewareHeaders: middlewareContext.headers,
			overwriteExisting: preserveExistingPolicy ? /* @__PURE__ */ new Set() : isCdnResponsePolicyHeader,
			recordCacheability: dispatchResponseStage === void 0,
			requestContext: preMiddlewareRequestContext,
			routeHandlerRuntime
		});
		return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		}));
	};
	let preHandlerResponseHeadersPromise;
	const loadPreHandlerResponseHeaders = () => preHandlerResponseHeadersPromise ??= (async () => {
		const headers = new Headers();
		await applyAppRscConfigHeaders(headers, request, {
			basePath: options.basePath,
			configHeaders: options.configHeaders,
			i18nConfig: options.i18nConfig,
			restoreLocaleRootTrailingSlash,
			middlewareHeaders: middlewareContext.headers,
			overwriteExisting: isCdnResponsePolicyHeader,
			recordCacheability: false,
			requestContext: preMiddlewareRequestContext
		});
		mergeMiddlewareResponseHeaders(headers, middlewareContext.headers);
		return headers;
	})();
	let outerResponsePolicyPromise;
	const loadOuterResponsePolicy = () => outerResponsePolicyPromise ??= Promise.all([loadPreHandlerResponseHeaders(), loadResponseStagePolicy()]).then(([headers, responseStagePolicy]) => captureCdnResponsePolicyOverrides(headers, new Headers(responseStagePolicy ?? [])));
	const composeResponseStageResponse = async (response, routeHandlerRuntime) => {
		const transportedLink = consumeResponseStageLinkProvenance(response);
		response = transportedLink.response;
		response = await applyConfigHeadersToResponseStage(response, Boolean(dispatchResponseStage || options.renderResponseStageLocally), routeHandlerRuntime);
		response = applyMiddlewareContextToResponse(response, middlewareContext, transportedLink.appendToPostConfigLink);
		reconcileCdnResponseHeadersAfterOuterPolicy(response.headers, await loadOuterResponsePolicy());
		return markAppRscResponseConfigHeadersApplied(response);
	};
	const postMiddlewareRequestContext = buildPostMwRequestContext(userlandRequest);
	if (didMiddlewareRewrite) filesystemRouteEligible = resolvedPathnameHasBasePath;
	for (const rewrite of options.configRewrites.beforeFiles) {
		const beforeFilesRewrite = await applyRewrite({
			basePathState: currentBasePathState(),
			clearRequestContext: options.clearRequestContext,
			middlewareContext,
			request,
			requestContext: requestContextForResolvedUrl(postMiddlewareRequestContext, resolvedUrl, url),
			paramsPathname: matchPathname(cleanPathnameIsRequestPathname ? requestPathname : cleanPathname),
			rewrites: [rewrite],
			validateExternalRewriteRequest: () => validateClaimedOutsideBasePathRsc(true)
		}, matchPathname(cleanPathname), dispatchResponseStage === void 0);
		if (beforeFilesRewrite instanceof Response) return beforeFilesRewrite;
		if (beforeFilesRewrite) {
			resolvedUrl = mergeRewriteQuery(resolvedUrl, beforeFilesRewrite);
			cleanPathname = pathnameForResolvedUrl(resolvedUrl);
			cleanPathnameIsRequestPathname = false;
			resolvedPathnameHasBasePath = !options.basePath || rewrite.basePath !== false;
			filesystemRouteEligible = resolvedPathnameHasBasePath;
		}
	}
	const claimedRscCacheBustingRedirect = await validateClaimedOutsideBasePathRsc();
	if (claimedRscCacheBustingRedirect) return claimedRscCacheBustingRedirect;
	const actionId = request.headers.get("x-rsc-action") ?? request.headers.get("next-action");
	const isPostRequest = request.method.toUpperCase() === "POST";
	const contentType = request.headers.get("content-type") || "";
	const isProgressiveActionRequest = isPostRequest && !actionId && contentType.startsWith("multipart/form-data");
	const serveImageEndpointIfMatched = async () => {
		if (!filesystemRouteEligible || !resolvedPathnameHasBasePath || !isImageOptimizationPath(cleanPathnameIsRequestPathname ? requestPathname : cleanPathname)) return null;
		const imageUrl = new URL(resolvedUrl, url);
		const imageRedirect = resolveDevImageRedirect(imageUrl, [...options.imageConfig?.deviceSizes ?? DEFAULT_DEVICE_SIZES, ...options.imageConfig?.imageSizes ?? DEFAULT_IMAGE_SIZES], options.imageConfig?.qualities, {
			isDev: options.isDev,
			localPatterns: options.imageConfig?.localPatterns
		});
		const middlewareHeaders = new Headers();
		mergeMiddlewareResponseHeaders(middlewareHeaders, middlewareContext.headers);
		if (!imageRedirect) return new Response("Invalid image optimization parameters", {
			status: 400,
			headers: middlewareHeaders
		});
		const overrideHeaders = middlewareContext.requestHeaders ?? middlewareContext.headers;
		return markImageOptimizationSignal(Response.redirect(new URL(imageRedirect, url.origin).href, 302), {
			middlewareHeaders: new Headers(await loadPreHandlerResponseHeaders()),
			requestHeaders: overrideHeaders ? buildRequestHeadersFromMiddlewareResponse(request.headers, overrideHeaders) : null,
			search: imageUrl.search
		});
	};
	const imageEndpointResponse = await serveImageEndpointIfMatched();
	if (imageEndpointResponse) return imageEndpointResponse;
	const metadataRouteResponse = await renderMetadataRouteIfMatched();
	if (metadataRouteResponse) return composeResponseStageResponse(metadataRouteResponse);
	const servePublicFileIfMatched = () => {
		if (!filesystemRouteEligible) return null;
		const publicFileResponse = resolvePublicFileRoute({
			cleanPathname: cleanPathnameIsRequestPathname ? cleanPathname : normalizePathnameForRouteMatch(cleanPathname),
			middlewareContext,
			publicFiles: options.publicFiles,
			request
		});
		if (publicFileResponse) options.clearRequestContext();
		return publicFileResponse;
	};
	const publicFileResponse = servePublicFileIfMatched();
	if (publicFileResponse) return publicFileResponse;
	stripRscCacheBustingSearchParam(url);
	resolvedUrl = serializeResolvedUrl(resolvedUrl, url);
	options.setNavigationContext({
		pathname: canonicalPathname,
		searchParams: getResolvedSearchParams(),
		params: {}
	});
	const directPreActionMatch = filesystemRouteEligible ? matchCleanPathname() : null;
	const preActionRoutePathname = cleanPathnameIsRequestPathname ? requestPathname : cleanPathname;
	let interceptionSourceContext = interceptionSourcePathname !== null ? interceptionContextHeader : null;
	let interceptionSourceMatch = filesystemRouteEligible && interceptionSourcePathname !== null && interceptionContextHeader !== null ? options.matchInterceptRoute?.(preActionRoutePathname, interceptionContextHeader, interceptionIdHeader) ?? null : null;
	let hasVerifiedInterceptionSource = provesConcreteInterceptionSource(interceptionSourceMatch);
	if (interceptionIdHeader !== null && !hasVerifiedInterceptionSource) {
		options.clearRequestContext();
		setInterceptionResponseUncacheable(true);
		return badRequestResponse();
	}
	let bypassInterceptionContextCache = hasRawInterceptionContext && !hasVerifiedInterceptionSource;
	if (interceptionContextHeader !== null) setInterceptionResponseUncacheable(bypassInterceptionContextCache);
	let interceptionCacheProofInvalidated = false;
	const invalidateInterceptionCacheProof = () => {
		if (!hasRawInterceptionContext) return;
		interceptionCacheProofInvalidated = true;
		bypassInterceptionContextCache = true;
		setInterceptionResponseUncacheable(true);
	};
	if (interceptionSourceMatch !== null && interceptionContextHeader !== null && interceptionSourcePathname !== null && !isSameInterceptionSource(interceptionSourceMatch, directPreActionMatch)) {
		const sourceRequestPathname = options.skipTrailingSlashRedirect ? interceptionContextHeader : normalizeTrailingSlashPathname(interceptionContextHeader, options.trailingSlash) ?? interceptionContextHeader;
		const decodedSourceRequestPathname = options.skipTrailingSlashRedirect ? interceptionSourcePathname : normalizeTrailingSlashPathname(interceptionSourcePathname, options.trailingSlash) ?? interceptionSourcePathname;
		const adoptRewrittenInterceptionSource = (rewrittenPathname) => {
			const rewrittenInterceptionSourceMatch = isValidInterceptionSourceContext(rewrittenPathname) ? options.matchInterceptRoute?.(preActionRoutePathname, rewrittenPathname, interceptionIdHeader) ?? null : null;
			if (rewrittenInterceptionSourceMatch !== null) {
				interceptionSourceMatch = rewrittenInterceptionSourceMatch;
				interceptionSourceContext = rewrittenPathname;
			}
			const rewrittenSourceMatch = options.matchRoute(rewrittenPathname);
			return interceptionSourceMatch !== null && isSameInterceptionSource(interceptionSourceMatch, rewrittenSourceMatch);
		};
		if (configMatchers?.matchRedirect(matchPathname(sourceRequestPathname), options.configRedirects, preMiddlewareRequestContext, currentBasePathState(), dispatchResponseStage ? void 0 : markConditionalRedirectCacheability)) {
			options.clearRequestContext();
			return notFoundResponse();
		}
		let sourceRulesPathname = sourceRequestPathname;
		if (runMiddleware) {
			const sourceUrl = new URL(userlandRequest.url);
			sourceUrl.search = new URL(resolvedUrl, url).search;
			const sourceUrlPathname = resolvedPathnameHasBasePath ? restoreBasePath(sourceRequestPathname, options.basePath) : sourceRequestPathname;
			sourceUrl.pathname = sourceUrlPathname;
			if (sourceUrl.pathname !== sourceUrlPathname) {
				options.clearRequestContext();
				setInterceptionResponseUncacheable(true);
				return badRequestResponse();
			}
			const sourceRequest = userlandRequest.body ? userlandRequest.clone() : userlandRequest;
			const sourceMiddlewareRequest = cloneRequestWithUrl(sourceRequest, sourceUrl.href);
			sourceMiddlewareRequest.headers.delete(VINEXT_MW_CTX_HEADER);
			for (const header of FLIGHT_HEADERS) sourceMiddlewareRequest.headers.delete(header);
			const targetHeadersContext = getHeadersContext();
			const targetRequestHeaders = targetHeadersContext ? new Headers(targetHeadersContext.headers) : null;
			targetRequestHeaders?.delete(VINEXT_MW_CTX_HEADER);
			for (const header of FLIGHT_HEADERS) targetRequestHeaders?.delete(header);
			if (targetRequestHeaders) {
				const sourceHeaderNames = Array.from(sourceMiddlewareRequest.headers.keys());
				for (const header of sourceHeaderNames) sourceMiddlewareRequest.headers.delete(header);
				for (const [name, value] of targetRequestHeaders) sourceMiddlewareRequest.headers.append(name, value);
			}
			const sourceMiddlewareContext = {
				headers: null,
				requestHeaders: null,
				status: null
			};
			const sourceHeadersContext = headersContextFromRequest(sourceMiddlewareRequest, { draftModeSecret: options.draftModeSecret });
			let sourceMiddlewareResult;
			try {
				sourceMiddlewareResult = await runWithHeadersContext(sourceHeadersContext, () => runMiddleware({
					cleanPathname: decodedSourceRequestPathname,
					context: sourceMiddlewareContext,
					externalRewriteRequest: request,
					hadBasePath: resolvedPathnameHasBasePath,
					isDataRequest: isMiddlewareDataRequest,
					request: sourceMiddlewareRequest,
					restoreLocaleRootTrailingSlash: shouldRestoreLocaleRootTrailingSlash(normalizePathTrailingSlash(sourceUrlPathname, options.trailingSlash ?? false), options),
					validateExternalRewriteRequest: () => validateClaimedOutsideBasePathRsc(true)
				}));
			} finally {
				if (sourceMiddlewareRequest.body && !sourceMiddlewareRequest.bodyUsed && !sourceMiddlewareRequest.body.locked) sourceMiddlewareRequest.body.cancel().catch(() => {});
				if (sourceRequest !== userlandRequest && sourceRequest.body && !sourceRequest.bodyUsed && !sourceRequest.body.locked) sourceRequest.body.cancel().catch(() => {});
			}
			if (!dispatchResponseStage && sourceMiddlewareResult.pathnameEligible) markRouteCacheabilityDynamic(sourceMiddlewareResult.matched ? "middleware matched this request" : "middleware is eligible for this pathname");
			if (sourceMiddlewareResult.kind === "response") {
				if (request.body && !request.body.locked) request.body.cancel().catch(() => {});
				options.clearRequestContext();
				return sourceMiddlewareResult.response;
			}
			let sourceHeadersCompatible = true;
			if (targetRequestHeaders) {
				for (const [name, value] of targetRequestHeaders) if (sourceHeadersContext.headers.get(name) !== value) {
					sourceHeadersCompatible = false;
					break;
				}
			}
			if (!targetHeadersContext || !targetRequestHeaders || !sourceHeadersCompatible || !haveSameRequestCookies(targetHeadersContext.cookies, sourceHeadersContext.cookies)) {
				options.clearRequestContext();
				return notFoundResponse();
			}
			let addedSourceHeader = false;
			for (const [name, value] of sourceHeadersContext.headers) if (!targetRequestHeaders.has(name)) {
				targetHeadersContext.headers.set(name, value);
				addedSourceHeader = true;
			}
			if (addedSourceHeader) {
				targetHeadersContext.readonlyHeaders = void 0;
				canUseSharedWorkerResponseStage = false;
			}
			if (sourceMiddlewareResult.rewritten) {
				if (options.basePath && sourceMiddlewareResult.rewriteHadBasePath === false || sourceMiddlewareResult.search !== sourceUrl.search || !adoptRewrittenInterceptionSource(sourceMiddlewareResult.cleanPathname)) {
					options.clearRequestContext();
					return notFoundResponse();
				}
				sourceRulesPathname = sourceMiddlewareResult.cleanPathname;
			}
		}
		if (HAS_CONFIG_REWRITES && (options.configRewrites.beforeFiles.length || options.configRewrites.afterFiles.length)) {
			const { matchRewrite } = await import("../config/config-matchers.js");
			const sourceRewriteContext = requestContextForResolvedUrl(buildPostMwRequestContext(userlandRequest), resolvedUrl, url);
			const rewriteSource = (rewrites, stopAtRoute) => {
				let didRewriteSource = false;
				for (const rewrite of rewrites) {
					const destination = matchRewrite(matchPathname(sourceRulesPathname), [rewrite], sourceRewriteContext, currentBasePathState(), matchPathname(sourceRulesPathname), dispatchResponseStage === void 0 ? markConditionalRewriteCacheability : void 0);
					if (!destination) continue;
					if (isExternalUrl(destination) || destination.includes("?")) return false;
					sourceRulesPathname = pathnameForResolvedUrl(destination);
					didRewriteSource = true;
					if (stopAtRoute && options.matchRoute(sourceRulesPathname)) break;
				}
				return !didRewriteSource || adoptRewrittenInterceptionSource(sourceRulesPathname);
			};
			if (!rewriteSource(options.configRewrites.beforeFiles, false) || (interceptionSourceMatch.authorizationRoute ?? interceptionSourceMatch.route).isDynamic && !rewriteSource(options.configRewrites.afterFiles, true)) {
				options.clearRequestContext();
				return notFoundResponse();
			}
		}
	}
	if (interceptionSourceMatch !== null) {
		hasVerifiedInterceptionSource = provesConcreteInterceptionSource(interceptionSourceMatch, interceptionSourceContext);
		if (!hasVerifiedInterceptionSource) {
			if (interceptionIdHeader !== null) {
				options.clearRequestContext();
				setInterceptionResponseUncacheable(true);
				return badRequestResponse();
			}
			interceptionSourceMatch = null;
			interceptionSourceContext = null;
		}
		bypassInterceptionContextCache = hasRawInterceptionContext && !hasVerifiedInterceptionSource;
		setInterceptionResponseUncacheable(bypassInterceptionContextCache);
	}
	const interceptionPreActionMatch = filesystemRouteEligible && directPreActionMatch === null && isRscRequest && interceptionSourcePathname !== null ? interceptionSourceMatch : null;
	const preActionMatch = directPreActionMatch ?? interceptionPreActionMatch;
	const isInterceptionMatch = interceptionPreActionMatch !== null;
	const rendersRawRequestMatch = options.matchRawRequestRoute !== void 0 && (isPossibleAppRouteActionRequest(request) || isDraftModeRequest(request, options.draftModeSecret) || isDraftModeEnabled());
	const isActiveDraftMode = () => getActiveDraftModeState() ?? isDraftModeRequest(request, options.draftModeSecret);
	const usesRawRequestMatch = () => rendersRawRequestMatch && cleanPathnameIsRequestPathname && !isInterceptionMatch;
	const renderedRouteMatch = (routeMatch) => routeMatch !== null && usesRawRequestMatch() ? options.matchRawRequestRoute(requestPathname) ?? routeMatch : routeMatch;
	const renderedPreActionMatch = renderedRouteMatch(preActionMatch);
	if (renderedPreActionMatch) setRootParams(pickRootParams(renderedPreActionMatch.params, renderedPreActionMatch.route.rootParamNames));
	if (pagesDataRequest && didMiddlewareRewritePathname && preActionMatch && !preActionMatch.route.isDynamic) {
		const headers = new Headers();
		mergeMiddlewareResponseHeaders(headers, middlewareContext.headers);
		headers.set("content-type", "application/json");
		headers.set("x-nextjs-rewrite", resolvedUrl);
		options.clearRequestContext();
		return new Response("{}", { headers });
	}
	const literalRoutePattern = preActionMatch !== null && !isAppRouteHandlerRoute(preActionMatch.route) ? patternToNextFormat(preActionMatch.route.pattern) : null;
	const routeMatchPathname = cleanPathnameIsRequestPathname ? cleanPathname : normalizePathnameForRouteMatch(cleanPathname);
	const isServerActionRequest = isPostRequest && Boolean(actionId);
	const requestsLiteralRoutePattern = (isProgressiveActionRequest || isServerActionRequest) && literalRoutePattern !== null && literalRoutePattern === (routeMatchPathname.length > 1 && routeMatchPathname.endsWith("/") ? routeMatchPathname.slice(0, -1) : routeMatchPathname);
	const isFinalRouteMatch = isInterceptionMatch || requestsLiteralRoutePattern;
	const preActionMatchIsFinal = preActionMatch !== null && (isFinalRouteMatch || !preActionMatch.route.isDynamic);
	let serverActionHandled = false;
	const handleServerAction = async (routeMatch, routePathname) => {
		if (!filesystemRouteEligible || !isPostRequest || !actionId) return null;
		if (routeMatch && isAppRouteHandlerRoute(routeMatch.route)) return null;
		if (!options.handleServerActionRequest) return markServerActionResponse(respondServerActionNotFound(actionId, options.clearRequestContext));
		const sourceConfigHeaders = new Headers();
		await applyAppRscConfigHeaders(sourceConfigHeaders, request, {
			basePath: options.basePath,
			configHeaders: options.configHeaders,
			i18nConfig: options.i18nConfig,
			restoreLocaleRootTrailingSlash,
			middlewareHeaders: middlewareContext.headers,
			recordCacheability: dispatchResponseStage === void 0,
			requestContext: preMiddlewareRequestContext
		});
		const serverActionResponse = await options.handleServerActionRequest({
			actionId,
			cleanPathname,
			contentType,
			interceptionContext: interceptionSourceContext,
			isRscRequest,
			middlewareContext,
			mountedSlotsHeader,
			request,
			scriptNonce,
			routeMatch,
			routePathname,
			dispatchRedirectTargetRequest: dispatchInternalRequest,
			sourceConfigHeaders,
			searchParams: getResolvedSearchParams()
		});
		return serverActionResponse && markServerActionResponse(serverActionResponse);
	};
	let progressiveActionHandled = false;
	let progressiveActionFormState = null;
	const handleProgressiveAction = async (routeMatch, unrenderedRouteMatch) => {
		if (!filesystemRouteEligible || !isProgressiveActionRequest) return null;
		if (routeMatch && isAppRouteHandlerRoute(routeMatch.route)) return null;
		if (!options.handleProgressiveActionRequest) return unrenderedRouteMatch?.route.__loadPage && !unrenderedRouteMatch.route.__loadRouteHandler ? markServerActionResponse(respondServerActionNotFound(null, options.clearRequestContext)) : null;
		const progressiveActionResult = await options.handleProgressiveActionRequest({
			actionId,
			cleanPathname,
			contentType,
			middlewareContext,
			request,
			routeMatch
		});
		if (progressiveActionResult instanceof Response) return markServerActionResponse(markAppRscApplicationResponse(progressiveActionResult));
		if (progressiveActionResult?.kind !== "form-state") return null;
		if ("actionError" in progressiveActionResult && middlewareContext.status === null && progressiveActionHttpFallbackStatus(progressiveActionResult.actionError) === null) middlewareContext.status = 500;
		return progressiveActionResult;
	};
	if (preActionMatchIsFinal) {
		progressiveActionHandled = true;
		const progressiveActionResult = await handleProgressiveAction(renderedPreActionMatch, preActionMatch);
		if (progressiveActionResult instanceof Response) return progressiveActionResult;
		progressiveActionFormState = progressiveActionResult;
	}
	if (isServerActionRequest && preActionMatchIsFinal) {
		serverActionHandled = true;
		const serverActionResponse = await handleServerAction(renderedPreActionMatch, preActionRoutePathname);
		if (serverActionResponse) return serverActionResponse;
	}
	let match = preActionMatch;
	const renderPagesForMatchKind = async (matchKind) => {
		if (!filesystemRouteEligible) return null;
		const pagesRouteUrl = cleanPathnameIsRequestPathname ? requestPathname + resolvedUrl.slice(pathnameForResolvedUrl(resolvedUrl).length) : resolvedUrl;
		let sharedOuterPolicyNeedsReconciliation = false;
		const dispatchPagesResponseStage = dispatchResponseStage ? async (stageRequest, resourceKind, dataKind, hasRequestAwareDocument, runsInitialProps) => {
			const pagesOnDemandRevalidate = resourceKind === "page" && isOnDemandRevalidateRequest(stageRequest.headers.get("x-prerender-revalidate"));
			const cache = responseStageProbeMode || pagesOnDemandRevalidate || hasPagesPreviewCookie(stageRequest.headers.get("cookie")) || resourceKind === "page" && dataKind === "static" && hasRequestAwareDocument ? "bypass" : canUseSharedWorkerResponseStage ? "shared" : "bypass";
			const renderRequest = responseStageRequest(stageRequest);
			const sharedAcrossHosts = (cache === "shared" || responseStageProbeMode !== null) && resourceKind === "page" && pagesPageSharesAcrossHosts({
				dataKind,
				runsInitialProps
			}) && adapterUsesSharedCacheIdentity();
			const hybridProps = {
				kind: "hybrid-pages",
				buildId: options.buildId,
				cacheability: {
					...responseStageCacheability(resolvedUrl),
					policyHeaders: await loadResponseStagePolicy(),
					...isDataRequest ? { representation: "pages-data" } : {}
				},
				allowRscDocumentFallback: didMiddlewareRewritePathname || allowInternalRscDocumentFallback,
				appRouteMatch: match ? {
					isDynamic: match.route.isDynamic,
					pattern: match.route.pattern
				} : null,
				canonicalPathname,
				cleanPathname,
				draftModeCookie,
				isDataRequest,
				isRscRequest,
				matchKind,
				middlewareCookieOverlay,
				preHandlerHeaders: cache === "shared" && resourceKind === "page" && dataKind === "static" ? null : [...await loadPreHandlerResponseHeaders()],
				protocolVersion: 13,
				requestOrigin: url.origin,
				resourceKind,
				requestUrl: request.url,
				resolvedUrl: pagesRouteUrl,
				scriptNonce: scriptNonce ?? null,
				sharedAcrossHosts
			};
			let response = await dispatchResponseStage(renderRequest, hybridProps, cache === "shared" && sharedAcrossHosts ? {
				cache,
				cacheIdentity: createSharedHybridPagesCacheIdentity(renderRequest, hybridProps, pagesCacheIdentityOrigin(request.url, options.i18nConfig))
			} : { cache });
			const policyOwner = resourceKind === "page" ? consumePagesResponseStagePolicyOwner(response) : {
				owner: null,
				response
			};
			response = policyOwner.response;
			const requestTimePolicyOwner = policyOwner.owner === "request-time" || policyOwner.owner === null && dataKind === "server";
			sharedOuterPolicyNeedsReconciliation = cache === "shared" && resourceKind === "page" && !requestTimePolicyOwner;
			const responseStageHasContentLength = response.headers.has("Content-Length");
			response = await applyConfigHeadersToResponseStage(response, resourceKind === "api" || requestTimePolicyOwner);
			if (!responseStageHasContentLength) response.headers.delete("Content-Length");
			return response;
		} : void 0;
		const response = !isFinalRouteMatch && (match === null || match.route.isDynamic) ? await runOutsideWorkStoreScope(() => options.renderPagesFallback?.({
			appRouteMatch: match ?? null,
			allowRscDocumentFallback: didMiddlewareRewritePathname || allowInternalRscDocumentFallback,
			dispatchPagesResponseStage,
			isDataRequest,
			isRscRequest,
			matchKind,
			middlewareContext,
			pathname: pagesRouteUrl,
			pagesDataRequest,
			request,
			requestBasePath: hadBasePath ? options.basePath : "",
			url
		})) ?? null : null;
		if (response) preserveRouteCacheabilityResponsePolicy();
		if (!response) return null;
		if (sharedOuterPolicyNeedsReconciliation) reconcileCdnResponseHeadersAfterOuterPolicy(response.headers, await loadOuterResponsePolicy());
		const markPagesResponse = (pagesResponse) => dispatchPagesResponseStage ? markAppRscResponseConfigHeadersApplied(pagesResponse) : isLocaleRedirect(response) ? pagesResponse : markAppRscApplicationResponse(pagesResponse);
		const isRewritten = resolvedUrl !== originalResolvedUrl;
		const isPrerender = typeof process !== "undefined" && process.env?.VINEXT_PRERENDER === "1";
		if ((!pagesDataRequest || !isRewritten) && !isPrerender) return markPagesResponse(response);
		const headers = new Headers(response.headers);
		if (pagesDataRequest && isRewritten) headers.set("x-nextjs-rewrite", resolvedUrl);
		if (isPrerender) headers.set(VINEXT_PRERENDER_REWRITTEN_HEADER, isRewritten ? "1" : "0");
		return markPagesResponse(new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		}));
	};
	const staticPagesFallbackResponse = await renderPagesForMatchKind("static");
	if (staticPagesFallbackResponse) {
		options.clearRequestContext();
		return staticPagesFallbackResponse;
	}
	if (!isFinalRouteMatch && (!match || match.route.isDynamic)) for (const rewrite of options.configRewrites.afterFiles) {
		const afterFilesRewrite = await applyRewrite({
			basePathState: currentBasePathState(),
			clearRequestContext: options.clearRequestContext,
			middlewareContext,
			request,
			requestContext: requestContextForResolvedUrl(postMiddlewareRequestContext, resolvedUrl, url),
			paramsPathname: matchPathname(cleanPathnameIsRequestPathname ? requestPathname : cleanPathname),
			rewrites: [rewrite],
			validateExternalRewriteRequest: () => validateClaimedOutsideBasePathRsc(true)
		}, matchPathname(cleanPathname), dispatchResponseStage === void 0);
		if (afterFilesRewrite instanceof Response) {
			invalidateInterceptionCacheProof();
			return afterFilesRewrite;
		}
		if (!afterFilesRewrite) continue;
		resolvedUrl = mergeRewriteQuery(resolvedUrl, afterFilesRewrite);
		cleanPathname = pathnameForResolvedUrl(resolvedUrl);
		cleanPathnameIsRequestPathname = false;
		invalidateInterceptionCacheProof();
		resolvedPathnameHasBasePath = !options.basePath || rewrite.basePath !== false;
		filesystemRouteEligible = resolvedPathnameHasBasePath;
		const claimedRscCacheBustingRedirect = await validateClaimedOutsideBasePathRsc();
		if (claimedRscCacheBustingRedirect) return claimedRscCacheBustingRedirect;
		const rewrittenImageEndpointResponse = await serveImageEndpointIfMatched();
		if (rewrittenImageEndpointResponse) return rewrittenImageEndpointResponse;
		const rewrittenMetadataResponse = await renderMetadataRouteIfMatched();
		if (rewrittenMetadataResponse) return composeResponseStageResponse(rewrittenMetadataResponse);
		const rewrittenPublicFileResponse = servePublicFileIfMatched();
		if (rewrittenPublicFileResponse) return rewrittenPublicFileResponse;
		match = matchCleanPathname();
		const rewrittenStaticPagesResponse = await renderPagesForMatchKind("static");
		if (rewrittenStaticPagesResponse) {
			options.clearRequestContext();
			return rewrittenStaticPagesResponse;
		}
		const rewrittenDynamicPagesResponse = await renderPagesForMatchKind("dynamic");
		if (rewrittenDynamicPagesResponse) {
			options.clearRequestContext();
			return rewrittenDynamicPagesResponse;
		}
		if (match) break;
	}
	const dynamicPagesFallbackResponse = await renderPagesForMatchKind("dynamic");
	if (dynamicPagesFallbackResponse) {
		options.clearRequestContext();
		return dynamicPagesFallbackResponse;
	}
	let nextFallbackRewriteIndex = 0;
	const rejectedRoutes = /* @__PURE__ */ new Set();
	let shouldResumeRoutingAfterMiss = false;
	const canResumeRoutingAfterMiss = () => nextFallbackRewriteIndex < options.configRewrites.fallback.length;
	const resumeRoutingAfterMiss = () => {
		if (!canResumeRoutingAfterMiss()) return false;
		shouldResumeRoutingAfterMiss = true;
		return true;
	};
	let bypassInterceptionContextCacheBeforeMatch = bypassInterceptionContextCache;
	let interceptionResponseUncacheableBeforeMatch = interceptionResponseUncacheable;
	const finishRouting = async () => {
		if (!match) for (let rewriteIndex = nextFallbackRewriteIndex; rewriteIndex < options.configRewrites.fallback.length; rewriteIndex++) {
			const rewrite = options.configRewrites.fallback[rewriteIndex];
			const fallbackRewrite = await applyRewrite({
				basePathState: currentBasePathState(),
				clearRequestContext: options.clearRequestContext,
				middlewareContext,
				request,
				requestContext: requestContextForResolvedUrl(postMiddlewareRequestContext, resolvedUrl, url),
				paramsPathname: matchPathname(cleanPathnameIsRequestPathname ? requestPathname : cleanPathname),
				rewrites: [rewrite],
				validateExternalRewriteRequest: () => validateClaimedOutsideBasePathRsc(true)
			}, matchPathname(cleanPathname), dispatchResponseStage === void 0);
			if (fallbackRewrite instanceof Response) {
				invalidateInterceptionCacheProof();
				return fallbackRewrite;
			}
			if (!fallbackRewrite) continue;
			nextFallbackRewriteIndex = rewriteIndex + 1;
			resolvedUrl = mergeRewriteQuery(resolvedUrl, fallbackRewrite);
			cleanPathname = pathnameForResolvedUrl(resolvedUrl);
			cleanPathnameIsRequestPathname = false;
			invalidateInterceptionCacheProof();
			resolvedPathnameHasBasePath = !options.basePath || rewrite.basePath !== false;
			filesystemRouteEligible = resolvedPathnameHasBasePath;
			const claimedRscCacheBustingRedirect = await validateClaimedOutsideBasePathRsc();
			if (claimedRscCacheBustingRedirect) return claimedRscCacheBustingRedirect;
			const rewrittenImageEndpointResponse = await serveImageEndpointIfMatched();
			if (rewrittenImageEndpointResponse) return rewrittenImageEndpointResponse;
			const rewrittenMetadataResponse = await renderMetadataRouteIfMatched();
			if (rewrittenMetadataResponse) return composeResponseStageResponse(rewrittenMetadataResponse);
			const rewrittenPublicFileResponse = servePublicFileIfMatched();
			if (rewrittenPublicFileResponse) return rewrittenPublicFileResponse;
			match = matchCleanPathname();
			if (match && rejectedRoutes.has(match.route)) match = null;
			const rewrittenStaticPagesResponse = await renderPagesForMatchKind("static");
			if (rewrittenStaticPagesResponse) {
				options.clearRequestContext();
				return rewrittenStaticPagesResponse;
			}
			const rewrittenDynamicPagesResponse = await renderPagesForMatchKind("dynamic");
			if (rewrittenDynamicPagesResponse) {
				options.clearRequestContext();
				return rewrittenDynamicPagesResponse;
			}
			if (match) break;
		}
		if (interceptionCacheProofInvalidated && interceptionSourceContext !== null) {
			const finalInterceptionTargetPathname = cleanPathnameIsRequestPathname ? requestPathname : cleanPathname;
			const finalInterceptionSourceMatch = filesystemRouteEligible && match !== null ? options.matchInterceptRoute?.(finalInterceptionTargetPathname, interceptionSourceContext, interceptionIdHeader) ?? null : null;
			const hasVerifiedFinalInterceptionSource = hasVerifiedInterceptionSource && interceptionSourceMatch !== null && provesConcreteInterceptionSource(finalInterceptionSourceMatch) && finalInterceptionSourceMatch !== null && finalInterceptionSourceMatch.route === interceptionSourceMatch.route && haveSamePageParams(finalInterceptionSourceMatch.params, interceptionSourceMatch.params) && isSameInterceptionSource(finalInterceptionSourceMatch, {
				params: interceptionSourceMatch.authorizationParams ?? interceptionSourceMatch.params,
				route: interceptionSourceMatch.authorizationRoute ?? interceptionSourceMatch.route
			});
			if (interceptionIdHeader !== null && !hasVerifiedFinalInterceptionSource) {
				options.clearRequestContext();
				setInterceptionResponseUncacheable(true);
				return badRequestResponse();
			}
			if (!hasVerifiedFinalInterceptionSource) interceptionSourceContext = null;
			bypassInterceptionContextCache = !hasVerifiedFinalInterceptionSource;
			setInterceptionResponseUncacheable(bypassInterceptionContextCache);
		}
		if ((!filesystemRouteEligible || !match) && isNextStaticPath(cleanPathname, "", assetPrefixPathname(options.assetPrefix ?? ""))) {
			options.clearRequestContext();
			const headers = new Headers();
			mergeMiddlewareResponseHeaders(headers, middlewareContext.headers);
			applyCdnResponseHeaders(headers, { cacheControl: NEVER_CACHE_CONTROL });
			return notFoundStaticAssetResponse(headers);
		}
		if (!filesystemRouteEligible) {
			options.clearRequestContext();
			const headers = new Headers();
			mergeMiddlewareResponseHeaders(headers, middlewareContext.headers);
			return withUnmatchedRouteCacheControl(notFoundResponse({ headers }));
		}
		if (pagesDataRequest) {
			options.clearRequestContext();
			if (runMiddleware && (middlewareContext.status === null || middlewareContext.status === 200 || middlewareContext.status === 404)) {
				const response = buildNextDataNotFoundResponse();
				const headers = new Headers(response.headers);
				mergeMiddlewareResponseHeaders(headers, middlewareContext.headers);
				headers.set("x-nextjs-matched-path", matchPathname(canonicalPathname));
				if (resolvedUrl !== originalResolvedUrl) headers.set("x-nextjs-rewrite", resolvedUrl);
				return new Response("{}", {
					status: 200,
					headers
				});
			}
			return buildNextDataNotFoundResponse();
		}
		if (isProgressiveActionRequest && !progressiveActionHandled || isServerActionRequest && !serverActionHandled) {
			const finalRouteMatch = renderedRouteMatch(match);
			setRootParams(finalRouteMatch ? pickRootParams(finalRouteMatch.params, finalRouteMatch.route.rootParamNames) : null);
			if (isServerActionRequest) {
				const serverActionResponse = await handleServerAction(finalRouteMatch, cleanPathnameIsRequestPathname ? requestPathname : cleanPathname);
				if (serverActionResponse) return serverActionResponse;
			} else {
				const progressiveActionResult = await handleProgressiveAction(finalRouteMatch, match);
				if (progressiveActionResult instanceof Response) return progressiveActionResult;
				progressiveActionFormState = progressiveActionResult;
			}
		}
		const renderUnmatchedRoute = async () => {
			setFrameworkRequestRoute("/404", isRscRequest);
			const notFoundResponseStage = transportedResponseStage ?? options.renderResponseStageLocally;
			if (notFoundResponseStage) {
				const response = await notFoundResponseStage(responseStageRequest(), {
					kind: "app-not-found",
					buildId: options.buildId,
					cacheability: responseStageCacheability(resolvedUrl),
					canonicalPathname,
					cleanPathname,
					draftModeCookie,
					isRscRequest,
					middlewareCookieOverlay,
					mountedSlotsHeader,
					protocolVersion: 13,
					requestOrigin: url.origin,
					renderMode,
					resolvedUrl,
					scriptNonce: scriptNonce ?? null
				});
				return withUnmatchedRouteCacheControl(await composeResponseStageResponse(response));
			}
			const renderedNotFoundResponse = await traceAppPageRender("/404", "render", () => options.renderNotFound({
				isRscRequest,
				middlewareContext,
				request,
				route: null,
				scriptNonce
			}));
			if (renderedNotFoundResponse) return markAppRscApplicationResponse(withUnmatchedRouteCacheControl(renderedNotFoundResponse));
			options.clearRequestContext();
			const headers = new Headers();
			mergeMiddlewareResponseHeaders(headers, middlewareContext.headers);
			return withUnmatchedRouteCacheControl(notFoundResponse({ headers }));
		};
		if (!match) {
			if (process.env.NODE_ENV !== "production" && canonicalPathname === "/favicon.ico") {
				options.clearRequestContext();
				return new Response("", { status: 404 });
			}
			return renderUnmatchedRoute();
		}
		bypassInterceptionContextCacheBeforeMatch = bypassInterceptionContextCache;
		interceptionResponseUncacheableBeforeMatch = interceptionResponseUncacheable;
		match = renderedRouteMatch(match);
		const { route, params } = match;
		const requestPathnameDiffersFromCachePath = requestPathname !== cleanPathname;
		const rawRequestPathnameIsObservable = isInterceptionMatch || route.routeHandler != null || typeof route.__loadRouteHandler === "function";
		if ((!isInterceptionMatch || requestPathnameDiffersFromCachePath) && options.matchRequestRoute) {
			const cachePathMatch = options.matchRoute(cleanPathname);
			if (requestPathnameDiffersFromCachePath && rawRequestPathnameIsObservable || !cachePathMatch || cachePathMatch.route.pattern !== route.pattern || !haveSamePageParams(cachePathMatch.params, params)) {
				bypassInterceptionContextCache = true;
				setInterceptionResponseUncacheable(true);
			}
		}
		const cachePathname = cleanPathnameIsRequestPathname ? cleanPathname : rewriteCachePathname(canonicalPathname, cleanPathname);
		if (options.ensureRouteLoaded) await traceFindPageComponents(route.pattern, () => options.ensureRouteLoaded(route));
		const resolvedSearchParams = getResolvedSearchParams();
		const isRouteTreePrefetch = isRouteTreePrefetchRequest(request) && !route.routeHandler;
		if (isRouteTreePrefetch && !isFinalRouteMatch && canResumeRoutingAfterMiss() && !isActiveDraftMode() && options.isDynamicParamsMiss && await runStaticParamsCheckDetached(() => options.isDynamicParamsMiss(route, params))) {
			setRootParams(null);
			resumeRoutingAfterMiss();
			return new Response(null, { status: 404 });
		}
		setFrameworkRequestRoute(patternToNextFormat(route.pattern), isRscRequest);
		if (isRouteTreePrefetch) {
			const response = await createRouteTreePrefetchResponse(route, {
				buildId: options.buildId,
				prefetchInlining: options.prefetchInlining
			});
			options.clearRequestContext();
			return applyMiddlewareContextToResponse(response, middlewareContext);
		}
		const prerenderRouteParamsPayload = readTrustedPrerenderRouteParams(request);
		const prerenderRouteParamsMatch = matchPrerenderRouteParamsPayload(prerenderRouteParamsPayload, route.pattern, params);
		const prerenderRouteParams = prerenderRouteParamsMatch?.params ?? null;
		const isPrerenderFallbackShell = prerenderRouteParamsMatch?.kind === "fallback-shell";
		const renderParams = prerenderRouteParams ?? params;
		const responseStageMatchKind = isInterceptionMatch ? "interception" : cleanPathnameIsRequestPathname && options.matchRequestRoute ? usesRawRequestMatch() ? "raw-request" : "request" : "resolved";
		const responseStageRoutePathname = isInterceptionMatch ? preActionRoutePathname : cleanPathnameIsRequestPathname ? requestPathname || "/" : cleanPathname || "/";
		const matchedResponseStage = transportedResponseStage ?? options.renderResponseStageLocally;
		let runtimeFallbackShells = [];
		if (options.createPprFallbackShells && request.method === "GET" && !isRscRequest && !isPrerenderFallbackShell && route.params) runtimeFallbackShells = options.createPprFallbackShells({
			params: route.params,
			pattern: route.pattern,
			rootParamNames: route.rootParamNames
		}, params);
		options.setNavigationContext({
			pathname: canonicalPathname,
			searchParams: resolvedSearchParams,
			params: renderParams
		});
		const rootParams = pickRootParams(renderParams, route.rootParamNames);
		setRootParams(rootParams);
		if (route.routeHandler) {
			const routeHandlerRuntime = isEdgeRouteHandler(route.routeHandler) ? "edge" : "node";
			const routeHandlerRequest = routeHandlerRuntime === "edge" ? userlandRequest : request;
			const routeHandlerUrl = new URL(routeHandlerRequest.url);
			const internalRscValues = routeHandlerRuntime === "edge" ? [] : routeHandlerUrl.searchParams.getAll(VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM);
			routeHandlerUrl.search = resolvedSearchParams.toString();
			for (const internalRscValue of internalRscValues) routeHandlerUrl.searchParams.append(VINEXT_RSC_CACHE_BUSTING_SEARCH_PARAM, internalRscValue);
			if (matchedResponseStage) {
				const response = await matchedResponseStage(responseStageRequest(), {
					kind: "app-route-handler",
					buildId: options.buildId,
					cacheability: responseStageCacheability(resolvedUrl),
					bypassInterceptionContextCache,
					cachePathname,
					canUseCanonicalLoadingShell: route.canUseCanonicalLoadingShell === true,
					canonicalPathname,
					cleanPathname,
					draftModeCookie,
					forceDynamic: route.forceDynamic === true,
					interceptionContext: interceptionContextHeader,
					interceptionId: interceptionIdHeader,
					isRscRequest,
					matchKind: responseStageMatchKind,
					middlewareCookieOverlay,
					mountedSlotsHeader,
					params,
					protocolVersion: 13,
					requestOrigin: url.origin,
					renderMode,
					resolvedUrl,
					routePattern: route.pattern,
					routePathname: responseStageRoutePathname,
					scriptNonce: scriptNonce ?? null
				});
				return withRouteMissCacheControl(await composeResponseStageResponse(response, response.headers.has("x-vinext-route-miss") ? void 0 : routeHandlerRuntime));
			}
			const { setCurrentFetchSoftTags } = await import("../shims/fetch-cache.js");
			setCurrentFetchSoftTags(buildPageCacheTags(cleanPathname, [], [...route.routeSegments], "route"));
			const routeHandlerResponse = await options.dispatchMatchedRouteHandler({
				bypassInterceptionContextCache,
				cachePathname,
				cleanPathname,
				middlewareContext,
				params: route.isDynamic ? renderParams : null,
				renderNotFound() {
					options.setNavigationContext({
						pathname: canonicalPathname,
						searchParams: resolvedSearchParams,
						params: {}
					});
					setRootParams({});
					return renderUnmatchedRoute();
				},
				request: cloneRequestWithUrl(routeHandlerRequest, routeHandlerUrl.toString()),
				route,
				resumeRoutingAfterMiss,
				searchParams: resolvedSearchParams
			});
			if (routeHandlerResponse.headers.has("x-vinext-route-miss")) return markAppRscApplicationResponse(withRouteMissCacheControl(routeHandlerResponse));
			return markAppRscRouteHandlerResponse(routeHandlerResponse, routeHandlerRuntime);
		}
		const failedProgressiveActionResult = progressiveActionFormState && "actionError" in progressiveActionFormState ? progressiveActionFormState : null;
		const actionHttpFallbackStatus = failedProgressiveActionResult ? progressiveActionHttpFallbackStatus(failedProgressiveActionResult.actionError) : null;
		const normalizedProgressiveActionError = actionHttpFallbackStatus === null || actionHttpFallbackStatus === 404 ? failedProgressiveActionResult?.actionError : { digest: "NEXT_NOT_FOUND" };
		const pageResponse = withStoredSpecialErrorStatus(withRouteMissCacheControl(matchedResponseStage ? await matchedResponseStage(responseStageRequest(), {
			kind: "app-page",
			buildId: options.buildId,
			cacheability: responseStageCacheability(resolvedUrl),
			bypassInterceptionContextCache,
			cachePathname,
			canUseCanonicalLoadingShell: route.canUseCanonicalLoadingShell === true,
			canonicalPathname,
			cleanPathname,
			draftModeCookie,
			forceDynamic: route.forceDynamic === true,
			interceptionContext: interceptionSourceContext,
			interceptionId: interceptionIdHeader,
			isRscRequest,
			matchKind: responseStageMatchKind,
			middlewareCookieOverlay,
			mountedSlotsHeader,
			params,
			protocolVersion: 13,
			requestOrigin: url.origin,
			renderMode,
			resolvedUrl,
			routePattern: route.pattern,
			routePathname: responseStageRoutePathname,
			scriptNonce: scriptNonce ?? null
		}).then((response) => transportedResponseStage && isRscRequest ? withRoutedRscHeaders(response, resolveAppPageNavigationParams(route, params, cleanPathname), resolvedUrl, interceptionSourceContext !== null) : response).then(composeResponseStageResponse) : await options.dispatchMatchedPage({
			bypassInterceptionContextCache,
			cachePathname,
			cleanPathname,
			displayPathname: canonicalPathname,
			formState: progressiveActionFormState?.formState ?? null,
			actionError: normalizedProgressiveActionError,
			actionFailed: failedProgressiveActionResult !== null,
			handlerStart,
			interceptionContext: interceptionSourceContext,
			interceptionId: interceptionIdHeader,
			interceptionPathname: cleanPathnameIsRequestPathname ? requestPathname : cleanPathname,
			isProgressiveActionRender: progressiveActionFormState !== null,
			isRscRequest,
			middlewareContext,
			mountedSlotsHeader,
			params: renderParams,
			pprFallbackCacheShells: runtimeFallbackShells,
			pprFallbackShell: isPrerenderFallbackShell ? {
				fallbackParamNames: prerenderRouteParamsMatch.fallbackParamNames,
				routePattern: route.pattern
			} : void 0,
			renderedConcreteUrlPaths: getRenderedConcreteUrlPathsForRoute(route.pattern),
			resumeRoutingAfterMiss: isFinalRouteMatch || isServerActionRequest || isProgressiveActionRequest ? void 0 : resumeRoutingAfterMiss,
			skipStaticParamsValidation: isPrerenderFallbackShell,
			staticParamsValidationParams: prerenderRouteParams === null || isPrerenderFallbackShell ? void 0 : params,
			rootParams,
			request,
			renderedPathAndSearch: resolvedUrl,
			route,
			scriptNonce,
			searchParams: resolvedSearchParams,
			renderMode
		})), isRscRequest && request.headers.get("Next-Router-Prefetch") === "1" && request.headers.has("Next-Router-Segment-Prefetch"));
		if (progressiveActionFormState) return markServerActionResponse(markAppRscApplicationResponse(applyProgressiveActionSideEffects(pageResponse, progressiveActionFormState)));
		return markAppRscApplicationResponse(pageResponse);
	};
	let response = await finishRouting();
	while (shouldResumeRoutingAfterMiss) {
		await response.body?.cancel();
		shouldResumeRoutingAfterMiss = false;
		resetFrameworkRequestRoute();
		resetRouteCacheability();
		options.setNavigationContext({
			pathname: canonicalPathname,
			searchParams: getResolvedSearchParams(),
			params: {}
		});
		setRootParams(null);
		bypassInterceptionContextCache = bypassInterceptionContextCacheBeforeMatch;
		setInterceptionResponseUncacheable(interceptionResponseUncacheableBeforeMatch);
		if (match) rejectedRoutes.add(match.route);
		match = null;
		response = await finishRouting();
	}
	return response;
}
function progressiveActionHttpFallbackStatus(actionError) {
	const actionErrorDigest = actionError && typeof actionError === "object" && "digest" in actionError ? String(actionError.digest) : null;
	return actionErrorDigest ? parseNextHttpErrorDigest(actionErrorDigest)?.status ?? null : null;
}
/**
* Append `Set-Cookie` headers and the `x-action-revalidated` marker captured
* during progressive (no-JS) server action execution to the page render
* response. See issue #1483.
*
* Falls back to rebuilding the response when the headers object is immutable
* (e.g. `Response.redirect()`), so cookies set by the action ride out on a
* redirect issued during the rerender too.
*/
function applyProgressiveActionSideEffects(response, sideEffects) {
	const hasPendingCookies = sideEffects.pendingCookies.length > 0;
	const hasDraftCookie = Boolean(sideEffects.draftCookie);
	const hasRevalidationKind = sideEffects.revalidationKind !== 0;
	if (!hasPendingCookies && !hasDraftCookie && !hasRevalidationKind) return response;
	const applyTo = (headers) => {
		for (const cookie of sideEffects.pendingCookies) headers.append("Set-Cookie", cookie);
		if (sideEffects.draftCookie) headers.append("Set-Cookie", sideEffects.draftCookie);
		if (hasRevalidationKind) headers.set(ACTION_REVALIDATED_HEADER, JSON.stringify(sideEffects.revalidationKind));
	};
	try {
		applyTo(response.headers);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		applyTo(headers);
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers
		});
	}
}
/** Build the request-only handler without retaining the response renderer graph. */
function createAppRscRequestHandler(options) {
	const handleAppRscRequestLifecycle = async (hostRequest, ctx, allowInternalRscDocumentFallback = false, dispatchResponseStage, responseStageProbeMode = null, transportedPrerenderState) => {
		const rawRequestSignal = hostRequest.signal;
		const rawRequest = stripRequestUrlFragment(hostRequest);
		const mwCtx = openForwardedMiddlewareContext(rawRequest.headers.get(VINEXT_MW_CTX_HEADER), options.devForwardedMiddlewareContextKey);
		const pagesDataUrl = new URL(rawRequest.url);
		const pagesDataInScope = !options.basePath || hasBasePath(pagesDataUrl.pathname, options.basePath);
		if (pagesDataInScope) pagesDataUrl.pathname = stripBasePath(pagesDataUrl.pathname, options.basePath);
		const pagesDataCandidate = pagesDataInScope ? cloneRequestWithUrl(rawRequest, pagesDataUrl.toString()) : null;
		const pagesDataNormalization = options.renderPagesFallback && pagesDataCandidate ? normalizePagesDataRequest(pagesDataCandidate, options.buildId, "", typeof options.runMiddleware === "function" && options.trailingSlash) : null;
		if (pagesDataNormalization?.notFoundResponse) return pagesDataNormalization.notFoundResponse;
		const isPagesDataRequest = pagesDataNormalization?.isDataReq === true;
		const executionContext = isExecutionContextLike(ctx) ? ctx : getRequestExecutionContext() ?? null;
		const trustedPrerenderState = transportedPrerenderState !== void 0 ? transportedPrerenderState : process.env.VINEXT_PRERENDER === "1" && rawRequest.headers.get("x-vinext-prerender-secret") !== null ? {
			routeParams: readTrustedPrerenderRouteParams(rawRequest),
			speculative: rawRequest.headers.get(VINEXT_PRERENDER_SPECULATIVE_HEADER) === "1"
		} : null;
		const prerenderRouteParamsPayload = trustedPrerenderState?.routeParams ?? null;
		const isTrustedSpeculativePrerender = trustedPrerenderState?.speculative === true;
		const filteredHeaders = executionContext?.isInternalPagesRevalidation ? new Headers(rawRequest.headers) : filterInternalHeaders(rawRequest.headers);
		filteredHeaders.delete(VINEXT_REVALIDATE_HOST_HEADER);
		if (isForwardedActionContext(ctx)) filteredHeaders.set("x-action-forwarded", "1");
		if (mwCtx !== null) filteredHeaders.set(VINEXT_MW_CTX_HEADER, mwCtx);
		const prerenderRouteParamsHeader = serializePrerenderRouteParamsHeader(prerenderRouteParamsPayload);
		if (prerenderRouteParamsHeader !== null) filteredHeaders.set(VINEXT_PRERENDER_ROUTE_PARAMS_HEADER, prerenderRouteParamsHeader);
		if (isTrustedSpeculativePrerender) filteredHeaders.set(VINEXT_PRERENDER_SPECULATIVE_HEADER, "1");
		let appRequest = rawRequest;
		if (pagesDataNormalization?.isDataReq) {
			const appRequestUrl = new URL(pagesDataNormalization.request.url);
			appRequestUrl.pathname = restoreBasePath(appRequestUrl.pathname, options.basePath);
			appRequest = cloneRequestWithUrl(pagesDataCandidate, appRequestUrl.toString());
		}
		const request = cloneRequestWithHeaders(appRequest, filteredHeaders);
		const pagesDataRequest = pagesDataNormalization?.isDataReq ? cloneRequestWithHeaders(pagesDataCandidate, filteredHeaders) : null;
		const headersContext = headersContextFromRequest(request, { draftModeSecret: options.draftModeSecret });
		const requestContext = createRequestContext({
			headersContext,
			executionContext,
			isOnDemandRevalidate: isOnDemandRevalidateRequest(request.headers.get(PRERENDER_REVALIDATE_HEADER)),
			requestSignal: executionContext?.requestSignal ?? rawRequestSignal,
			unstableCacheRevalidation: "background"
		});
		let interceptionResponseUncacheable = false;
		const responsePromise = runWithRequestContext(requestContext, () => runWithPrerenderWorkUnit(async () => {
			if (!dispatchResponseStage) {
				const { ensureFetchPatch } = await import("../shims/fetch-cache.js");
				ensureFetchPatch();
			}
			const preMiddlewareRequestContext = requestContextFromRequest(request);
			const middlewareContext = {
				headers: null,
				requestHeaders: null,
				status: null
			};
			let response;
			try {
				response = await handleAppRscRequest(options, request, preMiddlewareRequestContext, middlewareContext, isPagesDataRequest, isPagesDataRequest, pagesDataRequest, (internalRequest) => appRscHandler(internalRequest, ctx, true, dispatchResponseStage, responseStageProbeMode, trustedPrerenderState, true), allowInternalRscDocumentFallback, dispatchResponseStage, responseStageProbeMode, (uncacheable) => {
					interceptionResponseUncacheable = uncacheable;
				});
			} catch (error) {
				if (process.env.NODE_ENV !== "production") flattenErrorCauses(error);
				throw error;
			}
			response = await finalizeAppRscResponse(response, request, {
				basePath: options.basePath,
				configHeaders: options.configHeaders,
				i18nConfig: options.i18nConfig,
				restoreLocaleRootTrailingSlash: shouldRestoreLocaleRootTrailingSlash(new URL(rawRequest.url).pathname, options),
				middlewareHeaders: middlewareContext.headers,
				recordCacheability: dispatchResponseStage === void 0,
				requestContext: preMiddlewareRequestContext
			});
			if (serverActionResponses.has(response)) return withServerActionCacheControl(response);
			return interceptionResponseUncacheable || unmatchedRouteResponses.has(response) ? withNeverCacheControl(response) : response;
		}, {
			cacheComponents: options.createPprFallbackShells !== void 0,
			route: () => new URL(request.url).pathname
		}));
		let response;
		try {
			response = await responsePromise;
		} catch (error) {
			await closeAfterResponse(requestContext);
			throw error;
		}
		const closedResponse = closeAfterResponseWithBody(response, requestContext);
		return isStreamedActionRedirectResponse(response) ? markStreamedActionRedirectResponse(closedResponse) : closedResponse;
	};
	const appRscHandler = async function appRscHandler(rawRequest, ctx, allowInternalRscDocumentFallback = false, dispatchResponseStage, responseStageProbeMode = null, transportedPrerenderState, detachedTrace = false) {
		options.registerCacheAdapters();
		await options.ensureInstrumentation?.(isExecutionContextLike(ctx) ? ctx : null);
		const traceUrl = new URL(rawRequest.url);
		return traceFrameworkRequest({
			callback: () => handleAppRscRequestLifecycle(rawRequest, ctx, allowInternalRscDocumentFallback, dispatchResponseStage, responseStageProbeMode, transportedPrerenderState),
			detached: detachedTrace,
			getStatus: (response) => response?.status,
			headers: rawRequest.headers,
			isRsc: rawRequest.headers.get("RSC") === "1",
			method: rawRequest.method,
			target: traceUrl.pathname + traceUrl.search
		});
	};
	return appRscHandler;
}
//#endregion
export { createAppRscRequestHandler };
