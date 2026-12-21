import { VINEXT_MOUNTED_SLOTS_HEADER, VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { NEXT_CACHE_TAGS_HEADER, NEXT_ROUTER_STALE_TIME_HEADER, VINEXT_DYNAMIC_STALE_TIME_HEADER, VINEXT_PARAMS_HEADER, VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, VINEXT_STALE_TIME_PENDING_HEADER, VINEXT_TIMING_HEADER } from "./headers.js";
import { NEVER_CACHE_CONTROL, NO_STORE_CACHE_CONTROL, STATIC_CACHE_CONTROL, buildRevalidateCacheControl } from "./cache-control.js";
import { setCacheStateHeaders } from "./cache-headers.js";
import { applyPrerenderCacheLifeHeader } from "./prerender-cache-life-header.js";
import { markFrameworkLinkHeaders } from "./app-response-header-provenance.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import { VINEXT_RSC_CONTENT_TYPE, applyRscCompatibilityIdHeader, applyRscDeploymentIdHeader } from "./app-rsc-cache-busting.js";
//#region src/server/app-page-response.ts
function applyTimingHeader(headers, timing) {
	if (!timing) return;
	const handlerStart = Math.round(Date.now() - (performance.now() - timing.handlerStart));
	const compileMs = timing.compileEnd !== void 0 ? Math.round(timing.compileEnd - timing.handlerStart) : -1;
	const renderMs = timing.responseKind === "html" && timing.renderEnd !== void 0 && timing.compileEnd !== void 0 ? Math.round(timing.renderEnd - timing.compileEnd) : -1;
	headers.set(VINEXT_TIMING_HEADER, `${handlerStart},${compileMs},${renderMs}`);
}
function applyDynamicStaleTimeHeader(headers, dynamicStaleTimeSeconds) {
	if (dynamicStaleTimeSeconds !== void 0 && Number.isInteger(dynamicStaleTimeSeconds) && dynamicStaleTimeSeconds >= 0) headers.set(VINEXT_DYNAMIC_STALE_TIME_HEADER, String(dynamicStaleTimeSeconds));
}
/**
* Only ever set from a *completed* render's cacheLife (cache replay,
* prerender seed, or a layout probe's early redirect) — `use cache` scopes
* keep resolving after headers commit, so a streaming response can never
* carry it.
*/
function applyClientStaleTimeHeader(headers, staleTimeSeconds) {
	if (staleTimeSeconds === void 0) return;
	headers.set(NEXT_ROUTER_STALE_TIME_HEADER, String(Math.floor(staleTimeSeconds)));
}
function applyPrerenderCacheTagsHeader(headers, cacheTags) {
	if (cacheTags && cacheTags.length > 0) headers.set(NEXT_CACHE_TAGS_HEADER, cacheTags.join(","));
}
/**
* Next.js sends `private, no-cache, no-store, max-age=0, must-revalidate` for
* an App page response it knows is dynamic. Dev responses never cache, so they
* keep vinext's dev `no-store` header.
*/
function resolveUncacheableCacheControl(isProduction) {
	return isProduction ? NEVER_CACHE_CONTROL : NO_STORE_CACHE_CONTROL;
}
function resolveAppPageRscResponsePolicy(options) {
	if (options.isDraftMode) return { cacheControl: resolveUncacheableCacheControl(options.isProduction) };
	if (options.isStaticEligible === false) return { cacheControl: resolveUncacheableCacheControl(options.isProduction) };
	if (options.isForceDynamic || options.dynamicUsedDuringBuild) return { cacheControl: resolveUncacheableCacheControl(options.isProduction) };
	if (options.revalidateSeconds === 0) return { cacheControl: resolveUncacheableCacheControl(options.isProduction) };
	if ((options.isForceStatic || options.isDynamicError) && (options.revalidateSeconds === null || options.revalidateSeconds === Infinity)) return {
		cacheControl: STATIC_CACHE_CONTROL,
		cacheState: "STATIC"
	};
	if (options.revalidateSeconds === Infinity) return {
		cacheControl: STATIC_CACHE_CONTROL,
		cacheState: options.isProduction ? "MISS" : "STATIC"
	};
	if (options.revalidateSeconds) return {
		cacheControl: buildRevalidateCacheControl(options.revalidateSeconds, options.expireSeconds),
		cacheState: options.isProduction ? "MISS" : void 0
	};
	return {};
}
function resolveAppPageHtmlResponsePolicy(options) {
	if (options.isDraftMode) return {
		cacheControl: resolveUncacheableCacheControl(options.isProduction),
		shouldWriteToCache: false
	};
	if (options.isStaticEligible === false) return {
		cacheControl: resolveUncacheableCacheControl(options.isProduction),
		shouldWriteToCache: false
	};
	if (options.isForceDynamic) return {
		cacheControl: resolveUncacheableCacheControl(options.isProduction),
		shouldWriteToCache: false
	};
	if (options.hasScriptNonce) return {
		cacheControl: NO_STORE_CACHE_CONTROL,
		shouldWriteToCache: false
	};
	if (options.isProgressiveActionRender) return {
		cacheControl: NO_STORE_CACHE_CONTROL,
		shouldWriteToCache: false
	};
	if (options.revalidateSeconds === 0) return {
		cacheControl: resolveUncacheableCacheControl(options.isProduction),
		shouldWriteToCache: false
	};
	if ((options.isForceStatic || options.isDynamicError) && (options.revalidateSeconds === null || options.revalidateSeconds === Infinity)) return {
		cacheControl: STATIC_CACHE_CONTROL,
		cacheState: options.isProduction ? "MISS" : "STATIC",
		shouldWriteToCache: options.isProduction
	};
	if (options.dynamicUsedDuringRender) return {
		cacheControl: resolveUncacheableCacheControl(options.isProduction),
		shouldWriteToCache: false
	};
	if (options.revalidateSeconds !== null && options.revalidateSeconds > 0 && options.revalidateSeconds !== Infinity) return {
		cacheControl: buildRevalidateCacheControl(options.revalidateSeconds, options.expireSeconds),
		cacheState: options.isProduction ? "MISS" : void 0,
		shouldWriteToCache: options.isProduction
	};
	if (options.revalidateSeconds === Infinity) return {
		cacheControl: STATIC_CACHE_CONTROL,
		cacheState: options.isProduction ? "MISS" : "STATIC",
		shouldWriteToCache: options.isProduction
	};
	return { shouldWriteToCache: false };
}
/**
* Mirror Next.js' edge-runtime marker (set in edge-ssr-app.ts). Only routes
* whose resolved segment config is `runtime = "edge"` should advertise it —
* nodejs-runtime routes must not, otherwise downstream consumers can't tell
* the configured runtime from the response. Centralized so every response
* construction site can opt in without re-deriving the header name.
*/
function applyEdgeRuntimeHeader(headers, isEdgeRuntime) {
	if (isEdgeRuntime) headers.set("x-edge-runtime", "1");
}
function buildAppPageRscResponse(body, options) {
	const headers = new Headers({
		"Content-Type": VINEXT_RSC_CONTENT_TYPE,
		Vary: VINEXT_RSC_VARY_HEADER
	});
	applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
	if (options.params && Object.keys(options.params).length > 0) headers.set(VINEXT_PARAMS_HEADER, encodeURIComponent(JSON.stringify(options.params)));
	if (options.mountedSlotsHeader) headers.set(VINEXT_MOUNTED_SLOTS_HEADER, options.mountedSlotsHeader);
	applyDynamicStaleTimeHeader(headers, options.dynamicStaleTimeSeconds);
	if (options.staleTimePending) headers.set(VINEXT_STALE_TIME_PENDING_HEADER, "1");
	if (options.policy.cacheControl) headers.set("Cache-Control", options.policy.cacheControl);
	if (options.policy.cacheState) setCacheStateHeaders(headers, options.policy.cacheState);
	mergeMiddlewareResponseHeaders(headers, options.middlewareContext.headers);
	if (options.renderedPathAndSearch) headers.set(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, encodeURIComponent(options.renderedPathAndSearch));
	applyRscCompatibilityIdHeader(headers);
	applyRscDeploymentIdHeader(headers);
	applyPrerenderCacheLifeHeader(headers, options.requestCacheLife);
	applyPrerenderCacheTagsHeader(headers, options.cacheTags);
	applyTimingHeader(headers, options.timing);
	return new Response(body, {
		status: options.middlewareContext.status ?? 200,
		headers
	});
}
function buildAppPageHtmlResponse(body, options) {
	const headers = new Headers({
		"Content-Type": "text/html; charset=utf-8",
		Vary: VINEXT_RSC_VARY_HEADER
	});
	applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
	if (options.policy.cacheControl) headers.set("Cache-Control", options.policy.cacheControl);
	if (options.policy.cacheState) setCacheStateHeaders(headers, options.policy.cacheState);
	if (options.draftCookie) headers.append("Set-Cookie", options.draftCookie);
	mergeMiddlewareResponseHeaders(headers, options.middlewareContext.headers);
	if (options.linkHeader) headers.append("Link", options.linkHeader);
	applyPrerenderCacheLifeHeader(headers, options.requestCacheLife);
	applyPrerenderCacheTagsHeader(headers, options.cacheTags);
	applyTimingHeader(headers, options.timing);
	const response = new Response(body, {
		status: options.middlewareContext.status ?? 200,
		headers
	});
	markFrameworkLinkHeaders(response.headers, options.linkHeader);
	return response;
}
//#endregion
export { applyClientStaleTimeHeader, applyEdgeRuntimeHeader, buildAppPageHtmlResponse, buildAppPageRscResponse, mergeMiddlewareResponseHeaders, resolveAppPageHtmlResponsePolicy, resolveAppPageRscResponsePolicy, resolveUncacheableCacheControl };
