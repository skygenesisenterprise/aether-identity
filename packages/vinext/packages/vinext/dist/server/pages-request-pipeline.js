import { PRERENDER_REVALIDATE_HEADER } from "../utils/protocol-headers.js";
import { requestContextFromRequest } from "../config/request-context.js";
import { isExternalUrl } from "../utils/external-url.js";
import { restoreBasePath } from "../utils/base-path.js";
import { VINEXT_PRERENDER_REWRITTEN_HEADER } from "./headers.js";
import { methodNotAllowedResponse, notFoundStaticAssetResponse, sanitizeMethodNotAllowedHeaders } from "./http-error-responses.js";
import { cloneRequestWithUrl, normalizeTrailingSlash } from "./request-pipeline.js";
import { applyMiddlewareRequestHeaders, encodeRedirectLocation, matchRedirect, matchRewrite, preserveRedirectDestinationQuery, proxyExternalRequest } from "../config/config-matchers.js";
import { assetPrefixPathname, isAssetPrefixBuildAsset, isNextStaticPath } from "../utils/asset-prefix.js";
import { normalizePathnameForRouteMatchStrict } from "../routing/utils.js";
import { patternToNextFormat } from "../routing/route-validation.js";
import { detectPathnameLocale, normalizeDefaultLocalePathname, stripI18nLocaleForApiRoute } from "./pages-i18n.js";
import { buildMiddlewarePrefetchSkipResponse } from "./pages-data-route.js";
import { markRouteCacheabilityDynamic } from "../shims/cacheability-classification.js";
import { isOnDemandRevalidateRequest } from "./revalidation-request.js";
import { mergeRewriteQuery } from "../utils/query.js";
import { isImageOptimizationPath } from "./image-optimization.js";
import { setFrameworkRequestRoute } from "./request-tracing.js";
import { withExternalRewriteResponseHeaders } from "./middleware-response-headers.js";
import { applyConfigHeadersToHeaderRecord } from "./config-headers.js";
import { finalizeMissingStaticAssetResponse, mergeHeaders, mergeStaticFileHeaders } from "./worker-utils.js";
import { publicFileRouteKey } from "../utils/public-file-path.js";
//#region src/server/pages-request-pipeline.ts
function ruleUsesUnkeyedRequestCondition(rule) {
	return [...rule.has ?? [], ...rule.missing ?? []].some((condition) => condition.type === "header" || condition.type === "cookie" || condition.type === "host");
}
function markConditionalRewriteCacheability(rewrite) {
	if (ruleUsesUnkeyedRequestCondition(rewrite)) markRouteCacheabilityDynamic("next.config rewrite depends on request headers, cookies, or hostnames");
}
function markConditionalRedirectCacheability(redirect) {
	if (ruleUsesUnkeyedRequestCondition(redirect)) markRouteCacheabilityDynamic("next.config redirect depends on request headers, cookies, or hostnames");
}
function headersFromRecord(record) {
	const headers = new Headers();
	for (const [name, value] of Object.entries(record)) if (Array.isArray(value)) for (const item of value) headers.append(name, item);
	else headers.set(name, value);
	return headers;
}
/**
* Whether a filesystem route may serve `requestPathname` from the client
* build directory. Like Next.js, only a public file or a build asset resolves
* there: the directory also holds build metadata and private artifacts. A
* direct GET/HEAD reaches this route only for a public file, since servers
* answer existing build assets before middleware.
*/
function isServableFilesystemRoute(requestPathname, phase, method, publicFiles, basePath = "", assetPathPrefix = "", pathnameHasBasePath = true) {
	const assetUrl = new URL("http://localhost");
	assetUrl.pathname = requestPathname;
	const decodedAssetUrl = new URL(assetUrl);
	let publicFileKey;
	let servedPathname;
	let servedFileKey;
	try {
		decodedAssetUrl.pathname = decodeURIComponent(assetUrl.pathname);
		publicFileKey = normalizePathnameForRouteMatchStrict(assetUrl.pathname);
		servedPathname = decodeURIComponent(requestPathname);
		servedFileKey = publicFileRouteKey(servedPathname);
	} catch {
		return false;
	}
	const decodedPathname = decodedAssetUrl.pathname;
	if (!pathnameHasBasePath && !isAssetPrefixBuildAsset(decodedPathname, assetPathPrefix)) return false;
	const isPublicFile = pathnameHasBasePath && publicFiles.has(publicFileKey) && publicFiles.has(servedFileKey);
	if (!isPublicFile && (requestPathname === "/api" || requestPathname.startsWith("/api/"))) return false;
	if (phase === "direct" && (method === "GET" || method === "HEAD") && !isPublicFile) return false;
	return isPublicFile || isNextStaticPath(decodedPathname, basePath, assetPathPrefix) && isNextStaticPath(servedPathname, basePath, assetPathPrefix);
}
async function fetchWorkerFilesystemRoute(request, requestPathname, phase, fetchAsset, publicFiles, basePath = "", assetPathPrefix = "", pathnameHasBasePath = true) {
	const isRetrievalMethod = request.method === "GET" || request.method === "HEAD";
	const assetUrl = new URL(request.url);
	assetUrl.pathname = requestPathname;
	assetUrl.search = "";
	if (!isServableFilesystemRoute(requestPathname, phase, request.method, publicFiles, basePath, assetPathPrefix, pathnameHasBasePath)) return false;
	const response = await fetchAsset(isRetrievalMethod ? new Request(assetUrl, request) : new Request(assetUrl, {
		method: "HEAD",
		headers: request.headers
	}));
	if (response.status === 404) return false;
	if (!isRetrievalMethod) {
		if (response.body && !response.body.locked) response.body.cancel().catch(() => {});
		return methodNotAllowedResponse("GET, HEAD");
	}
	return response;
}
/**
* Wrap an adapter's `runMiddleware` callback so middleware receives the original
* (pre-basePath-stripping) URL. Adapters strip the basePath before handing the
* request to `runPagesRequest`, but Next.js passes the un-stripped URL to the
* middleware adapter so `request.nextUrl.basePath` reflects whether the URL
* actually had the basePath prefix. Requests outside the basePath
* (`hadBasePath === false`) are passed through untouched so middleware sees
* `nextUrl.basePath === ""` and can redirect them into the basePath
* (see the middleware-base-path e2e test / #1830).
*
* Shared by the Node prod server (prod-server.ts) and the generated Pages
* Router worker entry (deploy.ts) to keep the two adapters in sync.
*/
function wrapMiddlewareWithBasePath(runMiddleware, basePath, hadBasePath) {
	if (!hadBasePath || !basePath) return runMiddleware;
	return (request, ctx, opts) => {
		const mwUrl = new URL(request.url);
		mwUrl.pathname = restoreBasePath(mwUrl.pathname, basePath);
		return runMiddleware(cloneRequestWithUrl(request, mwUrl.toString()), ctx, opts);
	};
}
/**
* Run the Pages Router request pipeline.
*
* ASSUMPTION: request already has internal headers filtered and basePath stripped.
* The adapter is responsible for that pre-processing before calling runPagesRequest.
* The adapter also handles: open-redirect guard, _next/static 404, image optimization,
* _next/data normalization and classification: adapters must rewrite the data
* URL to its page pathname and set `isDataReq` (the source of truth here), Node
* decode/normalize/400, public-file serving.
* runPagesRequest receives a "clean" request with basePath-stripped URL.
*/
async function runPagesRequest(request, deps) {
	const { basePath, trailingSlash, skipTrailingSlashRedirect, i18nConfig, configRedirects, configRewrites, configHeaders, hadBasePath, isDataReq, isDataRequest } = deps;
	const conditionalRedirectCacheability = deps.recordCacheability === false ? void 0 : markConditionalRedirectCacheability;
	const conditionalRewriteCacheability = deps.recordCacheability === false ? void 0 : markConditionalRewriteCacheability;
	const proxyExternal = (currentReq, externalUrl) => deps.proxyExternal ? deps.proxyExternal(currentReq, externalUrl) : proxyExternalRequest(currentReq, externalUrl);
	const url = new URL(request.url);
	let pathname = url.pathname;
	const search = url.search;
	const revalidateHeader = request.headers.get(PRERENDER_REVALIDATE_HEADER);
	const isOnDemandRevalidate = deps.authorizeOnDemandRevalidate ? deps.authorizeOnDemandRevalidate(revalidateHeader) : isOnDemandRevalidateRequest(revalidateHeader);
	const requestConfigPathname = deps.configMatchPathname ?? pathname;
	const basePathState = {
		basePath,
		hadBasePath
	};
	{
		const trailingSlashRedirect = isDataReq || skipTrailingSlashRedirect ? null : normalizeTrailingSlash(pathname, hadBasePath ? basePath : "", trailingSlash, search);
		if (trailingSlashRedirect) return {
			type: "response",
			response: trailingSlashRedirect
		};
	}
	const reqCtx = requestContextFromRequest(request);
	const requestHostname = i18nConfig ? url.hostname : "";
	const requestConfigMatchPathname = i18nConfig ? normalizeDefaultLocalePathname(requestConfigPathname, i18nConfig, { hostname: requestHostname }) : requestConfigPathname;
	const requestHeaderMatchPathname = i18nConfig ? normalizeDefaultLocalePathname(requestConfigPathname, i18nConfig, {
		hostname: requestHostname,
		restoreRootTrailingSlash: deps.restoreLocaleRootTrailingSlash
	}) : requestConfigPathname;
	if (configRedirects.length) {
		const redirect = matchRedirect(requestConfigMatchPathname, configRedirects, reqCtx, basePathState, conditionalRedirectCacheability);
		if (redirect) {
			const location = encodeRedirectLocation(preserveRedirectDestinationQuery(redirect.destination, deps.rawSearch ?? search, redirect.destinationQuery));
			return {
				type: "response",
				response: new Response(null, {
					status: redirect.statusCode,
					headers: { Location: location }
				})
			};
		}
	}
	const originalResolvedUrl = pathname + search;
	let resolvedUrl = originalResolvedUrl;
	let resolvedPathnameIsRequestPathname = true;
	let resolvedPathnameHasBasePath = hadBasePath;
	const currentBasePathState = () => ({
		basePath,
		hadBasePath: resolvedPathnameHasBasePath
	});
	const middlewareHeaders = {};
	let middlewareCookies = [];
	const mergeConfigHeadersIntoEarlyResponse = (response) => {
		if (configHeaders.length === 0) return response;
		const matchedConfigHeaders = {};
		applyConfigHeadersToHeaderRecord(matchedConfigHeaders, {
			configHeaders,
			pathname: requestHeaderMatchPathname,
			requestContext: reqCtx,
			basePathState,
			middlewareHeaders: response.headers,
			recordCacheability: deps.recordCacheability
		});
		return mergeHeaders(response, matchedConfigHeaders);
	};
	let middlewareStatus;
	const serveFilesystemRoute = async (requestPathname, phase) => {
		if (!deps.serveFilesystemRoute) return null;
		const served = await deps.serveFilesystemRoute(requestPathname, middlewareHeaders, phase, resolvedUrl, request, resolvedPathnameHasBasePath);
		if (served instanceof Response) {
			const isStaticMethodNotAllowed = served.status === 405 && served.headers.get("allow") === "GET, HEAD";
			const response = (resolvedPathnameHasBasePath && isImageOptimizationPath(requestPathname) ? mergeHeaders : mergeStaticFileHeaders)(served, middlewareHeaders, isStaticMethodNotAllowed || !served.ok || served.status === 206 ? void 0 : middlewareStatus);
			if (isStaticMethodNotAllowed) sanitizeMethodNotAllowedHeaders(response.headers, "GET, HEAD");
			return {
				type: "response",
				response
			};
		}
		return served ? { type: "handled" } : null;
	};
	if (!isOnDemandRevalidate && typeof deps.runMiddleware === "function") {
		const result = await deps.runMiddleware(deps.middlewareRequest ?? request, deps.ctx ?? null, {
			isDataRequest,
			isStaleDataRequest: isDataRequest && !!deps.dataNotFoundResponse,
			restoreLocaleRootTrailingSlash: deps.restoreLocaleRootTrailingSlash
		});
		if (deps.recordCacheability !== false && result.pathnameEligible) markRouteCacheabilityDynamic("middleware can match this pathname");
		if (result.waitUntilPromises && result.waitUntilPromises.length > 0) {
			const ctx = deps.ctx;
			if (ctx && typeof ctx.waitUntil === "function") for (const p of result.waitUntilPromises) ctx.waitUntil(p);
			else Promise.allSettled(result.waitUntilPromises);
		}
		if (!result.continue) {
			if (result.redirectUrl) {
				const redirectHeaders = { Location: result.redirectUrl };
				if (result.responseHeaders) for (const [key, value] of result.responseHeaders) {
					const existing = redirectHeaders[key];
					if (existing === void 0) redirectHeaders[key] = value;
					else if (Array.isArray(existing)) existing.push(value);
					else redirectHeaders[key] = [existing, value];
				}
				const headers = new Headers();
				for (const [k, v] of Object.entries(redirectHeaders)) if (Array.isArray(v)) for (const item of v) headers.append(k, item);
				else headers.set(k, v);
				return {
					type: "response",
					response: mergeConfigHeadersIntoEarlyResponse(new Response(null, {
						status: result.redirectStatus ?? 307,
						headers
					}))
				};
			}
			if (result.response) return {
				type: "response",
				response: mergeConfigHeadersIntoEarlyResponse(result.response)
			};
		}
		if (result.responseHeaders) for (const [key, value] of result.responseHeaders) if (key === "set-cookie") {
			const existing = middlewareHeaders[key];
			if (Array.isArray(existing)) existing.push(value);
			else if (existing) middlewareHeaders[key] = [existing, value];
			else middlewareHeaders[key] = [value];
		} else middlewareHeaders[key] = value;
		const stagedCookies = middlewareHeaders["set-cookie"];
		if (Array.isArray(stagedCookies)) middlewareCookies = [...stagedCookies];
		if (result.rewriteUrl) {
			resolvedUrl = result.rewriteUrl;
			resolvedPathnameIsRequestPathname = false;
			resolvedPathnameHasBasePath = result.rewriteHadBasePath ?? true;
		}
		middlewareStatus = result.status ?? result.rewriteStatus;
	}
	if (deps.dataNotFoundResponse && resolvedUrl === originalResolvedUrl) return {
		type: "response",
		response: mergeHeaders(deps.dataNotFoundResponse, middlewareHeaders, middlewareStatus)
	};
	const { postMwReqCtx, request: postMwReq } = applyMiddlewareRequestHeaders(middlewareHeaders, request);
	request = postMwReq;
	const pathnameForResolvedUrl = (value) => value.split("#", 1)[0].split("?", 1)[0];
	const rewriteRequestContext = () => ({
		...postMwReqCtx,
		query: new URL(resolvedUrl, url).searchParams
	});
	let resolvedPathname = pathnameForResolvedUrl(resolvedUrl);
	const matchResolvedPathname = (p) => i18nConfig ? normalizeDefaultLocalePathname(p, i18nConfig, { hostname: requestHostname }) : p;
	const configSourcePathname = () => resolvedPathnameIsRequestPathname ? requestConfigMatchPathname : matchResolvedPathname(resolvedPathname);
	const matchedPathnameForRoute = (routePattern) => {
		const matchedPathname = routePattern ? patternToNextFormat(routePattern) : resolvedPathname;
		if (!i18nConfig) return matchedPathname;
		const resolvedLocale = detectPathnameLocale(resolvedPathname, i18nConfig.locales);
		if (resolvedLocale) return matchedPathname === "/" ? `/${resolvedLocale}` : `/${resolvedLocale}${matchedPathname}`;
		return matchResolvedPathname(matchedPathname);
	};
	const buildMiddlewarePrefetchSkipResult = (match) => {
		if (!match) return null;
		if (match.route.dataKind !== "server" || !isDataRequest || !deps.hasMiddleware || request.headers.get("x-middleware-prefetch") !== "1") return null;
		return {
			type: "response",
			response: mergeHeaders(buildMiddlewarePrefetchSkipResponse(matchedPathnameForRoute(match.route.pattern)), middlewareHeaders, void 0),
			defaultContentType: "application/json"
		};
	};
	if (configHeaders.length) applyConfigHeadersToHeaderRecord(middlewareHeaders, {
		configHeaders,
		pathname: requestHeaderMatchPathname,
		requestContext: reqCtx,
		basePathState,
		recordCacheability: deps.recordCacheability
	});
	const proxyConfigRewrite = async (destination) => ({
		type: "response",
		response: withExternalRewriteResponseHeaders(await proxyExternal(request, destination), new Headers(), middlewareCookies)
	});
	if (isExternalUrl(resolvedUrl)) return {
		type: "response",
		response: withExternalRewriteResponseHeaders(await proxyExternal(request, resolvedUrl), headersFromRecord(middlewareHeaders), middlewareCookies)
	};
	let configRewriteFired = false;
	for (const rewrite of configRewrites.beforeFiles ?? []) {
		const rewritten = matchRewrite(configSourcePathname(), [rewrite], rewriteRequestContext(), currentBasePathState(), configSourcePathname(), conditionalRewriteCacheability);
		if (rewritten) {
			if (isExternalUrl(rewritten)) return proxyConfigRewrite(rewritten);
			resolvedUrl = mergeRewriteQuery(resolvedUrl, rewritten);
			resolvedPathname = pathnameForResolvedUrl(resolvedUrl);
			resolvedPathnameIsRequestPathname = false;
			resolvedPathnameHasBasePath = !basePath || rewrite.basePath !== false;
			configRewriteFired = true;
		}
	}
	const initialFilesystemResult = await serveFilesystemRoute(resolvedPathname, resolvedPathnameIsRequestPathname ? "direct" : "beforeFiles");
	if (initialFilesystemResult) return initialFilesystemResult;
	const isMissingBuildAsset = () => isNextStaticPath(resolvedPathname, "", assetPrefixPathname(deps.assetPrefix ?? ""));
	const isOutsideBasePathUnclaimed = () => basePath && !resolvedPathnameHasBasePath;
	const outOfBasePathNotFound = () => ({
		type: "response",
		response: isMissingBuildAsset() ? notFoundStaticAssetResponse(headersFromRecord(middlewareHeaders)) : mergeHeaders(new Response("This page could not be found", {
			status: 404,
			headers: { "Content-Type": "text/html; charset=utf-8" }
		}), middlewareHeaders)
	});
	const handleResolvedApiRoute = async () => {
		if (isOutsideBasePathUnclaimed()) return null;
		const apiLookupUrl = stripI18nLocaleForApiRoute(resolvedUrl, i18nConfig);
		const apiLookupPathname = apiLookupUrl.split("?")[0];
		if (!apiLookupPathname.startsWith("/api/") && apiLookupPathname !== "/api") return null;
		const apiMatch = deps.matchApiRoute ? await deps.matchApiRoute(apiLookupUrl, request) : null;
		if (deps.matchApiRoute && !apiMatch) return null;
		if (apiMatch) setFrameworkRequestRoute(matchedPathnameForRoute(apiMatch.route.pattern));
		if (typeof deps.handleApi === "function") {
			let apiRequest = request;
			if (basePath && hadBasePath) {
				const apiRequestUrl = new URL(request.url);
				apiRequestUrl.pathname = restoreBasePath(apiRequestUrl.pathname, basePath);
				apiRequest = cloneRequestWithUrl(request, apiRequestUrl.toString());
			}
			const response = await deps.handleApi(apiRequest, apiLookupUrl, deps.ctx ?? null, headersFromRecord(middlewareHeaders));
			const merged = mergeHeaders(response, deps.handleApiAppliesStagedHeaders ? {} : middlewareHeaders, middlewareStatus);
			if (merged !== response) merged.__vinextStreamedApiResponse = response.__vinextStreamedApiResponse;
			return {
				type: "response",
				defaultContentType: "application/octet-stream",
				response: merged
			};
		}
		return {
			type: "api",
			apiUrl: apiLookupUrl,
			configRewriteFired,
			stagedHeaders: middlewareHeaders,
			requestHeaders: request.headers,
			middlewareStatus
		};
	};
	const apiResult = await handleResolvedApiRoute();
	if (apiResult) return apiResult;
	let pageMatch = !isOutsideBasePathUnclaimed() && deps.matchPageRoute ? deps.matchPageRoute(resolvedPathname, request) : null;
	let resolvedPathnameChanged = false;
	if (!pageMatch || pageMatch.route.isDynamic) for (const rewrite of configRewrites.afterFiles ?? []) {
		const rewritten = matchRewrite(configSourcePathname(), [rewrite], rewriteRequestContext(), currentBasePathState(), configSourcePathname(), conditionalRewriteCacheability);
		if (rewritten) {
			if (isExternalUrl(rewritten)) return proxyConfigRewrite(rewritten);
			resolvedUrl = mergeRewriteQuery(resolvedUrl, rewritten);
			resolvedPathname = pathnameForResolvedUrl(resolvedUrl);
			resolvedPathnameIsRequestPathname = false;
			resolvedPathnameHasBasePath = !basePath || rewrite.basePath !== false;
			configRewriteFired = true;
			resolvedPathnameChanged = true;
			const afterFilesFilesystemResult = await serveFilesystemRoute(resolvedPathname, "afterFiles");
			if (afterFilesFilesystemResult) return afterFilesFilesystemResult;
			const afterFilesApiResult = await handleResolvedApiRoute();
			if (afterFilesApiResult) return afterFilesApiResult;
			pageMatch = deps.matchPageRoute ? deps.matchPageRoute(resolvedPathname, request) : null;
			if (pageMatch) break;
		}
	}
	const refreshDataRewriteHeader = () => {
		if ((isDataReq || isDataRequest) && resolvedUrl !== originalResolvedUrl && !isExternalUrl(resolvedUrl)) middlewareHeaders["x-nextjs-rewrite"] = resolvedUrl;
		else delete middlewareHeaders["x-nextjs-rewrite"];
	};
	refreshDataRewriteHeader();
	if (typeof deps.renderPage === "function") {
		let renderPageMatch = pageMatch;
		if ((isOutsideBasePathUnclaimed() || isDataReq || isDataRequest) && !renderPageMatch && configRewrites.fallback?.length) for (const rewrite of configRewrites.fallback) {
			const fallbackRewrite = matchRewrite(configSourcePathname(), [rewrite], rewriteRequestContext(), currentBasePathState(), configSourcePathname(), conditionalRewriteCacheability);
			if (!fallbackRewrite) continue;
			if (isExternalUrl(fallbackRewrite)) return proxyConfigRewrite(fallbackRewrite);
			resolvedUrl = mergeRewriteQuery(resolvedUrl, fallbackRewrite);
			resolvedPathname = pathnameForResolvedUrl(resolvedUrl);
			resolvedPathnameIsRequestPathname = false;
			resolvedPathnameHasBasePath = !basePath || rewrite.basePath !== false;
			configRewriteFired = true;
			const fallbackFilesystemResult = await serveFilesystemRoute(resolvedPathname, "fallback");
			if (fallbackFilesystemResult) return fallbackFilesystemResult;
			const fallbackApiResult = await handleResolvedApiRoute();
			if (fallbackApiResult) return fallbackApiResult;
			renderPageMatch = deps.matchPageRoute ? deps.matchPageRoute(resolvedPathname, request) : null;
			refreshDataRewriteHeader();
			if (renderPageMatch) break;
		}
		const prefetchSkipResult = buildMiddlewarePrefetchSkipResult(renderPageMatch);
		if (prefetchSkipResult) return prefetchSkipResult;
		if (isOutsideBasePathUnclaimed()) return outOfBasePathNotFound();
		const shouldDeferErrorPageOnMiss = !isDataReq && !isDataRequest && !!deps.matchPageRoute && !renderPageMatch;
		const initialRenderOptions = shouldDeferErrorPageOnMiss ? { renderErrorPageOnMiss: false } : isDataReq ? { isDataReq: true } : void 0;
		const stagedHeaders = headersFromRecord(middlewareHeaders);
		if (renderPageMatch) setFrameworkRequestRoute(matchedPathnameForRoute(renderPageMatch.route.pattern));
		let response = await deps.renderPage(request, resolvedUrl, initialRenderOptions, stagedHeaders);
		let matchedFallbackRewrite = false;
		if (response.status === 404 && shouldDeferErrorPageOnMiss && configRewrites.fallback?.length) for (const rewrite of configRewrites.fallback) {
			const fallbackRewrite = matchRewrite(configSourcePathname(), [rewrite], rewriteRequestContext(), currentBasePathState(), configSourcePathname(), conditionalRewriteCacheability);
			if (!fallbackRewrite) continue;
			if (isExternalUrl(fallbackRewrite)) return proxyConfigRewrite(fallbackRewrite);
			resolvedUrl = mergeRewriteQuery(resolvedUrl, fallbackRewrite);
			resolvedPathname = pathnameForResolvedUrl(resolvedUrl);
			resolvedPathnameIsRequestPathname = false;
			resolvedPathnameHasBasePath = !basePath || rewrite.basePath !== false;
			configRewriteFired = true;
			const fallbackFilesystemResult = await serveFilesystemRoute(resolvedPathname, "fallback");
			if (fallbackFilesystemResult) return fallbackFilesystemResult;
			const fallbackApiResult = await handleResolvedApiRoute();
			if (fallbackApiResult) return fallbackApiResult;
			renderPageMatch = deps.matchPageRoute ? deps.matchPageRoute(resolvedPathname, request) : null;
			if (renderPageMatch) setFrameworkRequestRoute(matchedPathnameForRoute(renderPageMatch.route.pattern));
			response = await deps.renderPage(request, resolvedUrl, void 0, stagedHeaders);
			matchedFallbackRewrite = true;
			if (response.status !== 404) break;
		}
		if (!renderPageMatch && response.status === 404 && isMissingBuildAsset()) return {
			type: "response",
			response: finalizeMissingStaticAssetResponse(mergeHeaders(response, middlewareHeaders, middlewareStatus), true)
		};
		if (response.status === 404 && shouldDeferErrorPageOnMiss && !matchedFallbackRewrite) response = await deps.renderPage(request, resolvedUrl, void 0, stagedHeaders);
		const matchedPathHeaders = { ...middlewareHeaders };
		if ((isDataReq || isDataRequest) && deps.hasMiddleware && !renderPageMatch && response.status === 404 && (middlewareStatus === void 0 || middlewareStatus === 200 || middlewareStatus === 404)) {
			const headers = new Headers(response.headers);
			headers.set("content-type", "application/json");
			headers.set("x-nextjs-matched-path", matchResolvedPathname(pathname));
			const notFoundResponse = new Response("{}", {
				status: 200,
				headers
			});
			return {
				type: "response",
				response: mergeHeaders(notFoundResponse, matchedPathHeaders, void 0),
				defaultContentType: "application/json"
			};
		}
		if ((isDataReq || isDataRequest) && renderPageMatch && (middlewareStatus ?? response.status) === 200) matchedPathHeaders["x-nextjs-matched-path"] = matchedPathnameForRoute(renderPageMatch?.route.pattern);
		if (typeof process !== "undefined" && process.env?.VINEXT_PRERENDER === "1") matchedPathHeaders[VINEXT_PRERENDER_REWRITTEN_HEADER] = resolvedUrl === originalResolvedUrl ? "0" : "1";
		const merged = mergeHeaders(response, matchedPathHeaders, middlewareStatus);
		if (merged !== response) merged.__vinextStreamedHtmlResponse = response.__vinextStreamedHtmlResponse;
		return {
			type: "response",
			response: merged,
			defaultContentType: "text/html; charset=utf-8"
		};
	}
	let devPageMatch = isOutsideBasePathUnclaimed() ? null : resolvedPathnameChanged ? deps.matchPageRoute ? deps.matchPageRoute(resolvedPathname, request) : null : pageMatch;
	if (!devPageMatch && configRewrites.fallback?.length) for (const rewrite of configRewrites.fallback) {
		const fallbackRewrite = matchRewrite(configSourcePathname(), [rewrite], rewriteRequestContext(), currentBasePathState(), configSourcePathname(), conditionalRewriteCacheability);
		if (!fallbackRewrite) continue;
		if (isExternalUrl(fallbackRewrite)) return proxyConfigRewrite(fallbackRewrite);
		resolvedUrl = mergeRewriteQuery(resolvedUrl, fallbackRewrite);
		resolvedPathname = pathnameForResolvedUrl(resolvedUrl);
		resolvedPathnameIsRequestPathname = false;
		resolvedPathnameHasBasePath = !basePath || rewrite.basePath !== false;
		configRewriteFired = true;
		const fallbackFilesystemResult = await serveFilesystemRoute(resolvedPathname, "fallback");
		if (fallbackFilesystemResult) return fallbackFilesystemResult;
		const fallbackApiResult = await handleResolvedApiRoute();
		if (fallbackApiResult) return fallbackApiResult;
		devPageMatch = deps.matchPageRoute?.(resolvedPathname, request) ?? null;
		if (devPageMatch) break;
	}
	const prefetchSkipResult = buildMiddlewarePrefetchSkipResult(devPageMatch);
	if (prefetchSkipResult) return prefetchSkipResult;
	if (isOutsideBasePathUnclaimed()) return outOfBasePathNotFound();
	refreshDataRewriteHeader();
	if (devPageMatch) setFrameworkRequestRoute(matchedPathnameForRoute(devPageMatch.route.pattern));
	return {
		type: "render",
		resolvedUrl,
		renderOptions: isDataReq ? { isDataReq: true } : void 0,
		stagedHeaders: middlewareHeaders,
		requestHeaders: request.headers,
		middlewareStatus,
		isDataReq
	};
}
//#endregion
export { fetchWorkerFilesystemRoute, isServableFilesystemRoute, runPagesRequest, wrapMiddlewareWithBasePath };
