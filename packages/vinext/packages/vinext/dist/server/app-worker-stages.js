import { VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { APP_RSC_RENDER_MODE_NAVIGATION } from "./app-rsc-render-mode.js";
import { cacheabilityManifestPageState, cacheabilityRequestIdentity, cacheabilityRoutePathname } from "./cacheability-manifest.js";
import { keepOnlyValidatedRscCacheBustingSearchParam } from "./app-rsc-cache-busting.js";
import { isTrustedPrerenderState } from "./prerender-route-params.js";
import { VINEXT_CACHE_IDENTITY_ORIGIN, withCacheIdentityOrigin } from "./multi-stage.js";
//#region src/server/app-worker-stages.ts
const APP_WORKER_RESPONSE_STAGE_PROTOCOL_VERSION = 13;
const APP_METADATA_RESPONSE_STAGE_NO_MATCH_HEADER = "x-vinext-app-metadata-stage-no-match";
const STATIC_FILE_SIGNAL_TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Normalize a shared App page HEAD request onto its method-invariant GET representation. */
function prepareSharedAppPageDispatch(request, cache) {
	return cache !== "bypass" && request.method.toUpperCase() === "HEAD" ? new Request(request, { method: "GET" }) : request;
}
function sharedAppCacheIdentity(requestUrl, init, props) {
	return {
		props: {
			...props,
			requestOrigin: VINEXT_CACHE_IDENTITY_ORIGIN
		},
		request: new Request(withCacheIdentityOrigin(requestUrl), init)
	};
}
/**
* Build the cache identity of a shared App Router dispatch: the dispatched
* request and props under the cache identity origin.
*/
function createSharedAppCacheIdentity(request, props) {
	return sharedAppCacheIdentity(request.url, {
		headers: new Headers(request.headers),
		method: request.method
	}, props);
}
/**
* Build the query-free cache identity of a shared App page dispatch. The user
* query leaves both the URL and `resolvedUrl`; an RSC request's validated
* `_rsc` and the render mode stay because they select the representation. HTML identities also drop the RSC selector headers.
*/
function createSharedAppPageCacheIdentity(request, props) {
	const queryFree = withoutAppPageDispatchQuery(request.url, props);
	const headers = new Headers(request.headers);
	if (!props.isRscRequest) for (const name of VINEXT_RSC_VARY_HEADER.split(",")) headers.delete(name.trim());
	return {
		...sharedAppCacheIdentity(queryFree.url, {
			headers,
			method: request.method
		}, queryFree.props),
		queryFree: true
	};
}
/**
* Build the query-free cache identity of a shared Route Handler or metadata
* route dispatch. Next.js keys a route handler by its pathname: the query and
* the RSC selectors pick no representation of a handler's response, and a
* handler that reads the request's URL or headers is dynamic, so admission
* refuses its response. Keeping them in the identity would only let a client
* store one entry per query or selector value. The method, path and route
* props stay; the selector headers and the props derived from them leave.
*/
function createSharedAppRouteCacheIdentity(request, props) {
	const url = new URL(request.url);
	url.search = "";
	const headers = new Headers(request.headers);
	for (const name of VINEXT_RSC_VARY_HEADER.split(",")) headers.delete(name.trim());
	const searchIndex = props.resolvedUrl.indexOf("?");
	return {
		...sharedAppCacheIdentity(url.toString(), {
			headers,
			method: request.method
		}, {
			...props,
			...props.kind === "app-metadata" ? {} : {
				interceptionContext: null,
				interceptionId: null
			},
			isRscRequest: false,
			mountedSlotsHeader: null,
			renderMode: APP_RSC_RENDER_MODE_NAVIGATION,
			resolvedUrl: searchIndex === -1 ? props.resolvedUrl : props.resolvedUrl.slice(0, searchIndex)
		}),
		queryFree: true
	};
}
/**
* Build the cache identity of a shared hybrid Pages page dispatch: the
* dispatched request and props under `origin`, so every host that names it
* shares one entry.
*/
function createSharedHybridPagesCacheIdentity(request, props, origin) {
	return {
		props: {
			...props,
			requestOrigin: origin,
			requestUrl: withCacheIdentityOrigin(props.requestUrl, origin)
		},
		regenerateFromDispatch: true,
		request: new Request(withCacheIdentityOrigin(request.url, origin), {
			headers: new Headers(request.headers),
			method: request.method
		})
	};
}
/**
* Drop the user query from an App page dispatch URL and its `resolvedUrl`,
* keeping an RSC request's validated `_rsc`, the rule the query-free cache
* identity uses.
*/
function withoutAppPageDispatchQuery(requestUrl, props) {
	const url = new URL(requestUrl);
	keepOnlyValidatedRscCacheBustingSearchParam(url, props.isRscRequest);
	const searchIndex = props.resolvedUrl.indexOf("?");
	return {
		props: {
			...props,
			resolvedUrl: searchIndex === -1 ? props.resolvedUrl : props.resolvedUrl.slice(0, searchIndex)
		},
		url: url.toString()
	};
}
/**
* Whether the Workers Cache request-stage projection gives a shared App page
* dispatch the `static-candidate` state, so its dispatch drops the user query.
* It is decided from the inputs completed-response admission uses: the
* header-canonicalized request's representation, the pathname after rewrites
* and the matched route pattern.
*/
function isStaticCandidateAppPageDispatch(projection, request, props) {
	const identity = cacheabilityRequestIdentity(request, props.cacheability.representation);
	if (!identity) return false;
	return cacheabilityManifestPageState(projection, {
		kind: "app-page",
		pattern: props.routePattern
	}, identity.representation, cacheabilityRoutePathname(props.cacheability.resolvedRoutePathname, identity.representation)) === "static-candidate";
}
function isAppPageParams(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	for (const param of Object.values(value)) {
		if (typeof param === "string") continue;
		if (!Array.isArray(param) || param.some((item) => typeof item !== "string")) return false;
	}
	return true;
}
function isCanonicalHttpOrigin(value) {
	if (typeof value !== "string") return false;
	try {
		const url = new URL(value);
		return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value;
	} catch {
		return false;
	}
}
function isAppWorkerResponseStageProps(value) {
	if (!value || typeof value !== "object") return false;
	const props = value;
	if (props.protocolVersion !== 13 || props.buildId !== null && typeof props.buildId !== "string" || !isResponseStageCacheability(props.cacheability) || props.draftModeCookie !== null && typeof props.draftModeCookie !== "string" || props.middlewareCookieOverlay !== null && typeof props.middlewareCookieOverlay !== "string" || !isCanonicalHttpOrigin(props.requestOrigin) || props.scriptNonce !== null && typeof props.scriptNonce !== "string") return false;
	if (props.kind === "app-full-request") return typeof props.headRequest === "boolean" && typeof props.prerenderDiscovery === "boolean" && typeof props.staticFileSignalToken === "string" && STATIC_FILE_SIGNAL_TOKEN_RE.test(props.staticFileSignalToken) && (props.trustedPrerenderState === null || isTrustedPrerenderState(props.trustedPrerenderState));
	if (props.kind === "hybrid-pages") {
		const hybrid = props;
		const appRouteMatch = hybrid.appRouteMatch;
		return typeof hybrid.allowRscDocumentFallback === "boolean" && (appRouteMatch === null || typeof appRouteMatch === "object" && typeof appRouteMatch.isDynamic === "boolean" && typeof appRouteMatch.pattern === "string" && appRouteMatch.pattern.startsWith("/")) && typeof hybrid.canonicalPathname === "string" && hybrid.canonicalPathname.startsWith("/") && typeof hybrid.cleanPathname === "string" && hybrid.cleanPathname.startsWith("/") && typeof hybrid.isDataRequest === "boolean" && typeof hybrid.isRscRequest === "boolean" && (hybrid.matchKind === "dynamic" || hybrid.matchKind === "static") && (hybrid.preHandlerHeaders === null || isSerializedHeaders(hybrid.preHandlerHeaders)) && (hybrid.resourceKind === "api" || hybrid.resourceKind === "page") && typeof hybrid.requestUrl === "string" && typeof hybrid.resolvedUrl === "string" && hybrid.resolvedUrl.startsWith("/") && typeof hybrid.sharedAcrossHosts === "boolean";
	}
	if (props.kind === "app-metadata" || props.kind === "app-not-found") {
		const special = props;
		return typeof special.canonicalPathname === "string" && special.canonicalPathname.startsWith("/") && typeof special.cleanPathname === "string" && special.cleanPathname.startsWith("/") && typeof special.isRscRequest === "boolean" && (special.mountedSlotsHeader === null || typeof special.mountedSlotsHeader === "string") && typeof special.resolvedUrl === "string" && special.resolvedUrl.startsWith("/") && (props.kind !== "app-metadata" || typeof props.routePathname === "string" && props.routePathname.startsWith("/")) && (special.renderMode === "navigation" || special.renderMode === "prefetch-empty" || special.renderMode === "prefetch-dynamic-shell" || special.renderMode === "prefetch-loading-shell");
	}
	return (props.kind === "app-page" || props.kind === "app-route-handler") && typeof props.bypassInterceptionContextCache === "boolean" && typeof props.cachePathname === "string" && props.cachePathname.startsWith("/") && typeof props.canUseCanonicalLoadingShell === "boolean" && typeof props.canonicalPathname === "string" && props.canonicalPathname.startsWith("/") && typeof props.cleanPathname === "string" && props.cleanPathname.startsWith("/") && (props.forceDynamic === void 0 || typeof props.forceDynamic === "boolean") && (props.interceptionContext === null || typeof props.interceptionContext === "string") && (props.interceptionId === null || typeof props.interceptionId === "string") && typeof props.isRscRequest === "boolean" && (props.matchKind === "interception" || props.matchKind === "raw-request" || props.matchKind === "request" || props.matchKind === "resolved") && (props.mountedSlotsHeader === null || typeof props.mountedSlotsHeader === "string") && isAppPageParams(props.params) && typeof props.resolvedUrl === "string" && props.resolvedUrl.startsWith("/") && typeof props.routePattern === "string" && props.routePattern.startsWith("/") && typeof props.routePathname === "string" && props.routePathname.startsWith("/") && (props.renderMode === "navigation" || props.renderMode === "prefetch-empty" || props.renderMode === "prefetch-dynamic-shell" || props.renderMode === "prefetch-loading-shell");
}
function isSerializedHeaders(value) {
	return Array.isArray(value) && value.every((entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && typeof entry[1] === "string");
}
function isResponseStageCacheability(value) {
	if (!value || typeof value !== "object") return false;
	const cacheability = value;
	return (cacheability.probeMode === null || cacheability.probeMode === "probe" || cacheability.probeMode === "identity") && (cacheability.policyHeaders === null || Array.isArray(cacheability.policyHeaders) && cacheability.policyHeaders.every((entry) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && typeof entry[1] === "string")) && (cacheability.representation === void 0 || cacheability.representation === "app-route" || cacheability.representation === "html" || cacheability.representation === "pages-data" || cacheability.representation === "rsc-full" || cacheability.representation === "rsc-loading-shell") && typeof cacheability.resolvedRoutePathname === "string" && cacheability.resolvedRoutePathname.startsWith("/");
}
//#endregion
export { APP_METADATA_RESPONSE_STAGE_NO_MATCH_HEADER, APP_WORKER_RESPONSE_STAGE_PROTOCOL_VERSION, createSharedAppCacheIdentity, createSharedAppPageCacheIdentity, createSharedAppRouteCacheIdentity, createSharedHybridPagesCacheIdentity, isAppWorkerResponseStageProps, isStaticCandidateAppPageDispatch, prepareSharedAppPageDispatch, withoutAppPageDispatchQuery };
