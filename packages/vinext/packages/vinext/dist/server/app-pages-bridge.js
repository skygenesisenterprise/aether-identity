import { stripBasePath } from "../utils/base-path.js";
import { cloneRequestWithHeaders, cloneRequestWithUrl } from "./request-pipeline.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { isLocaleRedirect, markLocaleRedirect } from "./pages-i18n.js";
import { beginRouteCacheability, markRouteCacheabilityDynamic } from "../shims/cacheability-classification.js";
import { mergeHeaders } from "./worker-utils.js";
import { pagesRouteHasPriorityOverAppRoute } from "./hybrid-route-priority.js";
//#region src/server/app-pages-bridge.ts
function applyPagesMiddlewareContext(response, middlewareContext) {
	if (!middlewareContext.headers && middlewareContext.status === null) return response;
	const middlewareHeaders = {};
	if (middlewareContext.headers) {
		for (const [key, value] of middlewareContext.headers) if (key.toLowerCase() !== "set-cookie") middlewareHeaders[key] = value;
		const cookies = middlewareContext.headers.getSetCookie();
		if (cookies.length > 0) middlewareHeaders["set-cookie"] = cookies;
	}
	return mergeHeaders(response, middlewareHeaders, middlewareContext.status ?? void 0);
}
/**
* Fallback handler to route App Router requests to the Pages Router when no App Router route matches.
*/
async function renderPagesFallback(options, dependencies) {
	const { allowRscDocumentFallback = false, appRouteMatch = null, isDataRequest = false, isRscRequest, initialResponseHeaders, matchKind, middlewareContext, pathname = options.url.pathname, pagesDataRequest = null, request, requestBasePath = "", sharedAcrossHosts = false, url } = options;
	const { loadPagesEntry, buildRequestHeaders, applyRouteHandlerMiddlewareContext, getDraftModeCookieHeader } = dependencies;
	if (isRscRequest && !allowRscDocumentFallback) return null;
	const pagesEntry = await loadPagesEntry();
	const pagesRequestHeaders = middlewareContext.requestHeaders ? buildRequestHeaders(request.headers, middlewareContext.requestHeaders) : null;
	const matchRequest = pagesRequestHeaders ? new Request(request.url, {
		headers: pagesRequestHeaders,
		method: request.method
	}) : request;
	const claimPagesRequest = () => pagesRequestHeaders ? cloneRequestWithHeaders(request, pagesRequestHeaders) : request;
	const queryIndex = pathname.indexOf("?");
	const pagesPathname = queryIndex === -1 ? pathname : pathname.slice(0, queryIndex);
	const pagesUrl = pagesPathname + (queryIndex === -1 ? url.search || "" : pathname.slice(queryIndex));
	if (pagesPathname.startsWith("/api/") || pagesPathname === "/api") {
		if (typeof pagesEntry.handleApiRoute !== "function") return null;
		const hasApiMatcher = typeof pagesEntry.matchApiRoute === "function";
		const apiMatch = hasApiMatcher ? pagesEntry.matchApiRoute?.(pagesUrl, matchRequest) ?? null : null;
		if (hasApiMatcher && apiMatch === null) return null;
		if (apiMatch !== null && matchKind === "static" && apiMatch.route.isDynamic) return null;
		if (apiMatch !== null && matchKind === "dynamic" && !apiMatch.route.isDynamic) return null;
		if (appRouteMatch !== null) {
			if (apiMatch === null || !pagesRouteHasPriorityOverAppRoute(apiMatch.route, appRouteMatch.route)) return null;
		}
		if (apiMatch !== null) beginRouteCacheability("pages-api", apiMatch.route.pattern);
		const executionContext = getRequestExecutionContext();
		const apiArgs = [
			claimPagesRequest(),
			pagesUrl,
			executionContext ?? void 0,
			executionContext?.trustedRevalidateOrigin,
			executionContext?.hostRuntime ?? "node"
		];
		const pagesApiResponse = await (initialResponseHeaders ? pagesEntry.handleApiRoute(...apiArgs, initialResponseHeaders) : pagesEntry.handleApiRoute(...apiArgs));
		const draftCookie = getDraftModeCookieHeader();
		return applyDraftModeCookie(applyRouteHandlerMiddlewareContext(pagesApiResponse, middlewareContext, { appendResponseChallenges: false }), draftCookie);
	}
	if (typeof pagesEntry.renderPage !== "function") return null;
	const hasPageMatcher = typeof pagesEntry.matchPageRoute === "function";
	const pageMatch = hasPageMatcher ? pagesEntry.matchPageRoute?.(pagesUrl, matchRequest) ?? null : null;
	if (hasPageMatcher && pageMatch === null) return null;
	if (pageMatch !== null && matchKind === "static" && pageMatch.route.isDynamic) return null;
	if (pageMatch !== null && matchKind === "dynamic" && !pageMatch.route.isDynamic) return null;
	if (appRouteMatch !== null && (pageMatch === null || !pagesRouteHasPriorityOverAppRoute(pageMatch.route, appRouteMatch.route))) return null;
	if (pageMatch !== null) {
		beginRouteCacheability("pages-page", pageMatch.route.pattern);
		const runtimeDataKind = sharedAcrossHosts ? pagesEntry.getRuntimePageDataKind?.(pagesUrl, matchRequest) : void 0;
		if (runtimeDataKind === "server" || runtimeDataKind === "initial") markRouteCacheabilityDynamic("getInitialProps render shares a cache entry across hosts");
	}
	const pagesRequest = claimPagesRequest();
	const renderRequestUrl = new URL(pagesDataRequest?.url ?? pagesRequest.url);
	if (!pagesDataRequest) renderRequestUrl.pathname = stripBasePath(renderRequestUrl.pathname, requestBasePath);
	const renderArgs = [
		renderRequestUrl.href === pagesRequest.url ? pagesRequest : cloneRequestWithUrl(pagesRequest, renderRequestUrl.href),
		pagesUrl,
		{},
		getRequestExecutionContext() ?? void 0,
		middlewareContext.requestHeaders
	];
	const pagesRes = isDataRequest ? await (initialResponseHeaders ? pagesEntry.renderPage(...renderArgs, { isDataReq: true }, initialResponseHeaders) : pagesEntry.renderPage(...renderArgs, { isDataReq: true })) : await (initialResponseHeaders ? pagesEntry.renderPage(...renderArgs, void 0, initialResponseHeaders) : pagesEntry.renderPage(...renderArgs));
	if (pagesRes.status === 404 && pageMatch === null) return null;
	const response = applyDraftModeCookie(applyPagesMiddlewareContext(pagesRes, middlewareContext), getDraftModeCookieHeader());
	return isLocaleRedirect(pagesRes) ? markLocaleRedirect(response) : response;
}
/**
* Append a middleware-emitted `__prerender_bypass` Set-Cookie header to a Pages
* Router fallback response. Returns the response unchanged when there is no
* draft cookie to add. App Router route handlers/page renders surface this same
* cookie via `finalizeRouteHandlerResponse`/the page response builder; this
* keeps draft-mode parity for requests that fall through to the Pages Router.
*/
function applyDraftModeCookie(response, draftCookie) {
	if (!draftCookie) return response;
	const headers = new Headers(response.headers);
	headers.append("Set-Cookie", draftCookie);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
}
//#endregion
export { renderPagesFallback };
