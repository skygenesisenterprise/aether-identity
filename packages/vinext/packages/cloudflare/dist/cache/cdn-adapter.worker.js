import { VINEXT_CDN_BUILD_ID_HEADER, getVinextCdnBuildIdentity } from "./cdn-build-id.js";
import { isCanonicalAppPage } from "./app-page-parts.js";
import { SHARED_RESPONSE_STAGE_HEADER, finalizeGatewayResponse } from "./browser-cache-policy.js";
import { hasCacheMethod, invalidateOrPurge } from "./workers-cache-invalidation.js";
import { VINEXT_PRERENDER_READINESS_PATH, VINEXT_RSC_VARY_HEADER } from "vinext/internal/server/headers";
import { createCanonicalRscRequestHeaders, createCanonicalRscRequestUrl, stripRscCacheBustingSearchParam } from "vinext/internal/server/app-rsc-cache-busting";
import { isNonCacheableCacheControl, splitCacheControlDirectives } from "vinext/shims/cdn-cache";
import { WorkerEntrypoint } from "cloudflare:workers";
import "vinext/internal/server/cloudflare-workers-tracing";
import { loadVinextRequestStage } from "vinext/server/request-stage";
import { loadVinextResponseStage } from "vinext/server/response-stage";
import { traceCachedResponseStart } from "vinext/internal/server/response-start-tracing";
//#region src/cache/cdn-adapter.worker.ts
const CACHED_RESPONSE_STAGE_EXPORT = "VinextCachedResponse";
const UNCACHED_RESPONSE_STAGE_EXPORT = "VinextUncachedResponse";
const AUTHORIZATION_TRANSPORT_HEADER = "x-vinext-internal-authorization";
const REQUEST_CACHE_CONTROL_TRANSPORT_HEADER = "x-vinext-internal-request-cache-control";
const REQUEST_CF_TRANSPORT_HEADER = "x-vinext-internal-request-cf";
const REQUEST_PRAGMA_TRANSPORT_HEADER = "x-vinext-internal-request-pragma";
const RENDER_WHOLE_DOCUMENT_TRANSPORT_HEADER = "x-vinext-internal-render-whole-document";
const DISPATCH_TRANSPORT_HEADER = "x-vinext-internal-dispatch";
/** The stage props a host-free cache identity replaces. */
const HOST_BEARING_PROPS = /* @__PURE__ */ new Set([
	"requestHost",
	"requestOrigin",
	"requestUrl"
]);
const WARMUP_USER_AGENT = "vinext-cloudflare-cdn-warm";
const RESPONSE_STAGE_WIRE_CACHE = {
	bypass: "vinext-cloudflare-v1:bypass",
	shared: "vinext-cloudflare-v1:shared"
};
/**
* The statuses of a part Workers Cache just rendered for its entry, inline or
* as a background refresh of a stale one.
* https://developers.cloudflare.com/workers/cache/debugging/
*/
const RENDERED_ENTRY_CACHE_STATUSES = /* @__PURE__ */ new Set([
	"EXPIRED",
	"MISS",
	"UPDATING"
]);
const FRAMEWORK_RESPONSE_VARY_FIELDS = new Set(VINEXT_RSC_VARY_HEADER.split(",").map((name) => name.trim().toLowerCase()));
function isResponseStageReadinessRequest(request) {
	return request.url.includes(VINEXT_PRERENDER_READINESS_PATH) && new URL(request.url).pathname === VINEXT_PRERENDER_READINESS_PATH;
}
function responseStageUnavailable() {
	return new Response(null, {
		status: 503,
		headers: { "Cache-Control": "no-store" }
	});
}
/** Stamp the entrypoint that actually produced a response, before Workers Cache stores it. */
function stampResponseStageBuildIdentity(response) {
	const buildIdentity = getVinextCdnBuildIdentity();
	if (!buildIdentity) return response;
	try {
		response.headers.set(VINEXT_CDN_BUILD_ID_HEADER, buildIdentity);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		headers.set(VINEXT_CDN_BUILD_ID_HEADER, buildIdentity);
		const webSocket = response.webSocket;
		if (!webSocket && (response.status < 200 || response.status > 599)) {
			const unavailable = responseStageUnavailable();
			unavailable.headers.set(VINEXT_CDN_BUILD_ID_HEADER, buildIdentity);
			return unavailable;
		}
		const init = {
			headers,
			status: response.status,
			statusText: response.statusText
		};
		if (webSocket) init.webSocket = webSocket;
		return new Response(response.body, init);
	}
}
/** Reject a response routed to an entrypoint from another propagating build. */
function validateResponseStageBuildIdentity(response) {
	const expectedBuildIdentity = getVinextCdnBuildIdentity();
	if (!expectedBuildIdentity || response.headers.get("X-Vinext-Build-Id") === expectedBuildIdentity) return response;
	response.body?.cancel().catch(() => {});
	return responseStageUnavailable();
}
function stripUntrustedTransportHeaders(request) {
	if (!request.headers.has(AUTHORIZATION_TRANSPORT_HEADER) && !request.headers.has(REQUEST_CACHE_CONTROL_TRANSPORT_HEADER) && !request.headers.has(REQUEST_CF_TRANSPORT_HEADER) && !request.headers.has(REQUEST_PRAGMA_TRANSPORT_HEADER) && !request.headers.has(RENDER_WHOLE_DOCUMENT_TRANSPORT_HEADER) && !request.headers.has(DISPATCH_TRANSPORT_HEADER)) return request;
	const headers = new Headers(request.headers);
	headers.delete(AUTHORIZATION_TRANSPORT_HEADER);
	headers.delete(REQUEST_CACHE_CONTROL_TRANSPORT_HEADER);
	headers.delete(REQUEST_CF_TRANSPORT_HEADER);
	headers.delete(REQUEST_PRAGMA_TRANSPORT_HEADER);
	headers.delete(RENDER_WHOLE_DOCUMENT_TRANSPORT_HEADER);
	headers.delete(DISPATCH_TRANSPORT_HEADER);
	return withRequestCf(new Request(request, { headers }), request);
}
/** Give a request built from another the platform's `request.cf` of that one. */
function withRequestCf(request, source) {
	const requestCf = Reflect.get(source, "cf");
	if (requestCf !== void 0) Object.defineProperty(request, "cf", {
		configurable: true,
		enumerable: true,
		value: requestCf
	});
	return request;
}
function withWorkerHostRuntime(context, env) {
	const candidateAssets = env && typeof env === "object" && Reflect.has(env, "ASSETS") ? Reflect.get(env, "ASSETS") : void 0;
	const assets = candidateAssets && (typeof candidateAssets === "object" || typeof candidateAssets === "function") && Reflect.has(candidateAssets, "fetch") && typeof Reflect.get(candidateAssets, "fetch") === "function" ? candidateAssets : context?.assets;
	return {
		...assets === void 0 ? {} : { assets },
		...context?.cache === void 0 ? {} : { cache: context.cache },
		...context?.exports === void 0 ? {} : { exports: context.exports },
		hostRuntime: "worker",
		...typeof context?.passThroughOnException === "function" ? { passThroughOnException: () => context.passThroughOnException?.() } : {},
		...context?.props === void 0 ? {} : { props: context.props },
		...typeof context?.waitUntil === "function" ? { waitUntil: (promise) => context.waitUntil?.(promise) } : {}
	};
}
function hasFetch(value) {
	return value !== null && (typeof value === "object" || typeof value === "function") && "fetch" in value && typeof value.fetch === "function";
}
function getResponseStageBinding(context, exportName, serializedInvocation) {
	const binding = context.exports?.[exportName];
	if (typeof binding !== "function") return null;
	const target = binding({ props: JSON.parse(serializedInvocation) });
	return hasFetch(target) ? target : null;
}
async function createCacheFacingRequest(request, serializedInvocation, identityRequest, dispatchRestore) {
	const authorization = request.headers.get("Authorization");
	let serializedRequestCf = null;
	const requestCf = Reflect.get(request, "cf");
	if (requestCf !== void 0) try {
		const json = JSON.stringify(requestCf);
		if (json !== void 0) serializedRequestCf = encodeURIComponent(json);
	} catch {}
	const authorizationIdentity = authorization === null ? "absent" : `present:${authorization.length}:${authorization}`;
	const frameworkVaryIdentity = JSON.stringify([...FRAMEWORK_RESPONSE_VARY_FIELDS].map((name) => [name, identityRequest.headers.get(name)]));
	const responseStageBuildIdentity = getVinextCdnBuildIdentity() ?? "";
	const bytes = new TextEncoder().encode(`${identityRequest.url}\0${serializedInvocation}\0${authorizationIdentity}\0${frameworkVaryIdentity}\0${responseStageBuildIdentity}`);
	const key = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	const url = new URL(request.url);
	url.searchParams.set("__vinext_cache_key", key);
	const headers = new Headers(request.headers);
	const requestCacheControl = headers.get("Cache-Control");
	const requestPragma = headers.get("Pragma");
	headers.delete("Cache-Control");
	headers.delete("Pragma");
	headers.delete("Authorization");
	headers.delete(AUTHORIZATION_TRANSPORT_HEADER);
	headers.delete(REQUEST_CACHE_CONTROL_TRANSPORT_HEADER);
	headers.delete(REQUEST_CF_TRANSPORT_HEADER);
	headers.delete(REQUEST_PRAGMA_TRANSPORT_HEADER);
	headers.delete(DISPATCH_TRANSPORT_HEADER);
	if (authorization !== null) headers.set(AUTHORIZATION_TRANSPORT_HEADER, encodeURIComponent(authorization));
	if (dispatchRestore !== null) headers.set(DISPATCH_TRANSPORT_HEADER, encodeURIComponent(JSON.stringify(dispatchRestore)));
	if (serializedRequestCf !== null) headers.set(REQUEST_CF_TRANSPORT_HEADER, serializedRequestCf);
	if (requestCacheControl !== null) headers.set(REQUEST_CACHE_CONTROL_TRANSPORT_HEADER, encodeURIComponent(requestCacheControl));
	if (requestPragma !== null) headers.set(REQUEST_PRAGMA_TRANSPORT_HEADER, encodeURIComponent(requestPragma));
	return new Request(url, {
		cf: { vary: { default: { action: "passthrough" } } },
		headers,
		method: request.method,
		redirect: "manual"
	});
}
function restoreResponseStageRequest(request, requestUrl, requestMethod) {
	const headers = new Headers(request.headers);
	const serializedAuthorization = headers.get(AUTHORIZATION_TRANSPORT_HEADER);
	const serializedRequestCacheControl = headers.get(REQUEST_CACHE_CONTROL_TRANSPORT_HEADER);
	const serializedRequestCf = headers.get(REQUEST_CF_TRANSPORT_HEADER);
	const serializedRequestPragma = headers.get(REQUEST_PRAGMA_TRANSPORT_HEADER);
	headers.delete("Cache-Control");
	headers.delete("Pragma");
	headers.delete("Authorization");
	headers.delete(AUTHORIZATION_TRANSPORT_HEADER);
	headers.delete(REQUEST_CACHE_CONTROL_TRANSPORT_HEADER);
	headers.delete(REQUEST_CF_TRANSPORT_HEADER);
	headers.delete(REQUEST_PRAGMA_TRANSPORT_HEADER);
	headers.delete(RENDER_WHOLE_DOCUMENT_TRANSPORT_HEADER);
	headers.delete(DISPATCH_TRANSPORT_HEADER);
	if (serializedAuthorization !== null) try {
		headers.set("Authorization", decodeURIComponent(serializedAuthorization));
	} catch {}
	let requestCf;
	if (serializedRequestCf !== null) try {
		requestCf = JSON.parse(decodeURIComponent(serializedRequestCf));
	} catch {}
	if (serializedRequestCacheControl !== null) try {
		headers.set("Cache-Control", decodeURIComponent(serializedRequestCacheControl));
	} catch {}
	if (serializedRequestPragma !== null) try {
		headers.set("Pragma", decodeURIComponent(serializedRequestPragma));
	} catch {}
	const restored = new Request(new Request(requestUrl, request), {
		headers,
		method: requestMethod
	});
	let didAccessRequestCf = false;
	if (requestCf !== void 0) Object.defineProperty(restored, "cf", {
		configurable: true,
		enumerable: true,
		get() {
			didAccessRequestCf = true;
			return requestCf;
		}
	});
	return {
		didAccessRequestCf: () => didAccessRequestCf,
		request: restored
	};
}
function isAppPageDocumentInvocation(invocation) {
	const props = invocation.props;
	return props !== null && typeof props === "object" && Reflect.get(props, "kind") === "app-page" && Reflect.get(props, "isRscRequest") === false;
}
/** A Pages page render, as an HTML document or a `_next/data` payload. */
function isPagesPageInvocation(invocation) {
	const props = invocation.props;
	if (props === null || typeof props !== "object") return false;
	const kind = Reflect.get(props, "kind");
	return kind === "pages-page" || kind === "hybrid-pages" && Reflect.get(props, "resourceKind") === "page";
}
/**
* Workers Cache revalidates an entry that has a validator with a conditional
* request, and serves the stale entry meanwhile or fills an expired one.
*/
function revalidatesStoredEntry(request) {
	return request.headers.has("If-None-Match") || request.headers.has("If-Modified-Since");
}
/**
* No client waits on a deployment warm-up, on a revalidation, as with the
* Response Store's, or on the gateway's fill of a page's document.
*/
function rendersWholeDocument(request) {
	return request.headers.get("user-agent") === WARMUP_USER_AGENT || request.headers.has(RENDER_WHOLE_DOCUMENT_TRANSPORT_HEADER) || revalidatesStoredEntry(request);
}
/**
* A conditional revalidation of a Pages page skips getStaticPaths(), so only a
* successful render may be stored with a validator. Bot renders carry an ETag
* whatever their status. A 304 answers a revalidation of a stored 200, and a
* response a shared cache may not store keeps its validators.
*/
function withPagesRevalidationValidator(response) {
	if (response.status === 200) return withRevalidationValidator(response);
	const policy = selectedCachePolicy(response);
	if (response.status === 304 || policy !== null && forbidsSharedStorage(policy) || !response.headers.has("ETag") && !response.headers.has("Last-Modified")) return response;
	const headers = new Headers(response.headers);
	headers.delete("ETag");
	headers.delete("Last-Modified");
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
/**
* `no-cache` and a field-qualified `private` still let a shared cache store the
* response (RFC 9111 sections 5.2.2.4 and 5.2.2.7).
*/
function forbidsSharedStorage(policy) {
	return splitCacheControlDirectives(policy).some((directive) => {
		const normalized = directive.toLowerCase();
		return normalized === "private" || normalized.split("=", 1)[0].trim() === "no-store";
	});
}
function selectedCachePolicy(response) {
	return response.headers.get("Cloudflare-CDN-Cache-Control") ?? response.headers.get("CDN-Cache-Control") ?? response.headers.get("Cache-Control");
}
/** Give a cacheable document a validator, so Workers Cache revalidates it conditionally. */
function withRevalidationValidator(response) {
	if (response.headers.has("ETag") || response.headers.has("Last-Modified")) return response;
	const policy = selectedCachePolicy(response);
	if (policy === null || isNonCacheableCacheControl(policy)) return response;
	const headers = new Headers(response.headers);
	headers.set("Last-Modified", (/* @__PURE__ */ new Date()).toUTCString());
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
function preventResponseCaching(response) {
	const headers = new Headers(response.headers);
	headers.set("Cache-Control", "no-store");
	headers.delete("CDN-Cache-Control");
	headers.delete("Cloudflare-CDN-Cache-Control");
	headers.delete("Cache-Tag");
	return new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	});
}
/**
* Cloudflare consumes its private cache policy before returning a cached
* entrypoint response. Strip it here as well for uncached/local fallbacks so
* the outer gateway never forwards an inner shared-cache policy after adding
* request-specific middleware or routing headers.
*/
function markSharedResponseStage(response, provenanceToken, responseStageProps, exposeEntrypointCacheStatus = false) {
	const headers = new Headers(response.headers);
	const cacheStatus = exposeEntrypointCacheStatus ? headers.get("CF-Cache-Status") : null;
	headers.set(SHARED_RESPONSE_STAGE_HEADER, cacheStatus ? `${provenanceToken}:${encodeURIComponent(cacheStatus)}` : provenanceToken);
	return traceCachedResponseStart(new Response(response.body, {
		headers,
		status: response.status,
		statusText: response.statusText
	}), cacheStatus, responseStageProps);
}
function hasTaggedCustomVary(response) {
	if (!response.headers.get("Cache-Tag")) return false;
	return (response.headers.get("Vary") ?? "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean).some((name) => !FRAMEWORK_RESPONSE_VARY_FIELDS.has(name));
}
/**
* Workers Cache purges and invalidations only reach the calling entrypoint's
* cache, so route both through the cache-bearing response entrypoint.
*/
function withResponseStageCache(context) {
	const factory = context.exports?.[CACHED_RESPONSE_STAGE_EXPORT];
	if (typeof factory !== "function") return context;
	const fallback = context.cache;
	return {
		...context,
		cache: {
			purge(options) {
				const target = factory({ props: {} });
				if (hasCacheMethod(target, "purge")) return target.purge(options);
				return hasCacheMethod(fallback, "purge") ? fallback.purge(options) : void 0;
			},
			invalidate(options) {
				const target = factory({ props: {} });
				const targetCanUpdate = hasCacheMethod(target, "invalidate") || hasCacheMethod(target, "purge");
				return invalidateOrPurge(targetCanUpdate ? target : fallback, options);
			}
		}
	};
}
function getResponseStageInvocation(value, expectedCache) {
	if (!value || typeof value !== "object") return null;
	const expectedResponseStageBuildIdentity = Reflect.get(value, "expectedResponseStageBuildIdentity");
	if (expectedResponseStageBuildIdentity !== void 0 && typeof expectedResponseStageBuildIdentity !== "string") return null;
	const options = Reflect.get(value, "options");
	if (!options || typeof options !== "object") return null;
	const wireCache = Reflect.get(options, "cache");
	let cache;
	if (expectedResponseStageBuildIdentity !== void 0 && wireCache === RESPONSE_STAGE_WIRE_CACHE.shared) cache = "shared";
	else if (expectedResponseStageBuildIdentity !== void 0 && wireCache === RESPONSE_STAGE_WIRE_CACHE.bypass) cache = "bypass";
	else if (expectedResponseStageBuildIdentity === void 0 && getVinextCdnBuildIdentity() === null && (wireCache === "shared" || wireCache === "bypass")) cache = wireCache;
	else return null;
	if (expectedCache !== void 0 && cache !== expectedCache) return null;
	const requestUrl = Reflect.get(value, "requestUrl");
	if (typeof requestUrl !== "string") return null;
	const requestMethod = Reflect.get(value, "requestMethod");
	if (typeof requestMethod !== "string" || requestMethod.length === 0) return null;
	try {
		new URL(requestUrl);
	} catch {
		return null;
	}
	const restoresDispatch = Reflect.get(value, "restoresDispatch");
	if (restoresDispatch !== void 0 && restoresDispatch !== true) return null;
	return {
		...typeof expectedResponseStageBuildIdentity === "string" ? { expectedResponseStageBuildIdentity } : {},
		options: {
			...options,
			cache
		},
		props: Reflect.get(value, "props"),
		requestMethod,
		requestUrl,
		...restoresDispatch ? { restoresDispatch } : {}
	};
}
/**
* The dispatch of the other part of the page a canonical App page part belongs
* to. Next.js keeps a page's document and RSC payload in one entry, so the two
* dispatches differ only in the RSC request selectors, the URL's `_rsc` and the
* request type in the props. The request keeps the client's other headers,
* minus those that would make the fetch conditional or partial. No client
* waits on a document fetched this way, so it is rendered whole, marked by a
* header that, unlike the props, does not key its entry.
*/
function otherPagePartDispatch(request, props) {
	const isRscRequest = isCanonicalAppPage(props, true);
	if (!isRscRequest && !isCanonicalAppPage(props, false)) return null;
	const headers = new Headers(request.headers);
	for (const name of FRAMEWORK_RESPONSE_VARY_FIELDS) headers.delete(name);
	for (const name of [
		"If-Match",
		"If-Modified-Since",
		"If-None-Match",
		"If-Range",
		"If-Unmodified-Since",
		"Range"
	]) headers.delete(name);
	if (isRscRequest) {
		const url = new URL(request.url);
		stripRscCacheBustingSearchParam(url);
		headers.delete("x-deployment-id");
		headers.set("Accept", "text/html");
		headers.set(RENDER_WHOLE_DOCUMENT_TRANSPORT_HEADER, "1");
		return {
			props: {
				...props,
				isRscRequest: false
			},
			request: withRequestCf(new Request(url, { headers }), request)
		};
	}
	for (const [name, value] of createCanonicalRscRequestHeaders()) headers.set(name, value);
	return {
		props: {
			...props,
			isRscRequest: true,
			renderMode: "navigation"
		},
		request: withRequestCf(new Request(new URL(createCanonicalRscRequestUrl(request.url), request.url), { headers }), request)
	};
}
function isPlainObject(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function pathAndSearch(url) {
	return `${url.pathname}${url.search}`;
}
/**
* What a shared dispatch's host-free identity replaced: the request URL, and
* the top-level props that name the host. Null when the identity is anything
* else, so the dispatch keys itself, host and all.
*/
function getDispatchRestore(request, props, identity) {
	if (identity.request.method !== request.method || pathAndSearch(new URL(identity.request.url)) !== pathAndSearch(new URL(request.url))) return null;
	const dispatched = JSON.parse(JSON.stringify(props) ?? "null");
	const keyed = JSON.parse(JSON.stringify(identity.props) ?? "null");
	if (!isPlainObject(dispatched) || !isPlainObject(keyed)) return null;
	if (Object.keys(keyed).some((name) => !Object.hasOwn(dispatched, name))) return null;
	const replaced = {};
	for (const [name, value] of Object.entries(dispatched)) {
		if (JSON.stringify(value) === JSON.stringify(keyed[name])) continue;
		if (!HOST_BEARING_PROPS.has(name)) return null;
		replaced[name] = value;
	}
	return {
		props: replaced,
		requestUrl: request.url
	};
}
/**
* Rebuild the dispatch a host-free invocation keys from the restore header
* the gateway sent. Null when an identity invocation has no valid restore.
*/
function restoreDispatchInvocation(request, invocation) {
	if (!invocation.restoresDispatch) return invocation;
	const serialized = request.headers.get(DISPATCH_TRANSPORT_HEADER);
	if (serialized === null || !isPlainObject(invocation.props)) return null;
	let restore;
	try {
		restore = JSON.parse(decodeURIComponent(serialized));
	} catch {
		return null;
	}
	if (!isPlainObject(restore) || !isPlainObject(restore.props)) return null;
	if (Object.keys(restore.props).some((name) => !HOST_BEARING_PROPS.has(name))) return null;
	const requestUrl = restore.requestUrl;
	if (typeof requestUrl !== "string") return null;
	let url;
	try {
		url = new URL(requestUrl);
	} catch {
		return null;
	}
	if (pathAndSearch(url) !== pathAndSearch(new URL(invocation.requestUrl))) return null;
	const { restoresDispatch: _restoresDispatch, ...dispatch } = invocation;
	return {
		...dispatch,
		props: {
			...invocation.props,
			...restore.props
		},
		requestUrl
	};
}
async function invokeResponseStage(request, env, context, invocation) {
	const dispatchResponseStage = (stageRequest, props, options) => invokeResponseStage(stageRequest, env, context, {
		options,
		props,
		requestMethod: stageRequest.method,
		requestUrl: stageRequest.url
	});
	const dispatchRequestStage = async (stageRequest) => {
		const { handleRequestStage } = await loadVinextRequestStage();
		return handleRequestStage(stageRequest, env, context, dispatchResponseStage);
	};
	const { handleResponseStage } = await loadVinextResponseStage();
	return handleResponseStage(request, env, context, invocation.props, dispatchRequestStage, invocation.options);
}
/** Cache-bearing entrypoint. Workers Cache HITs bypass this class entirely. */
var VinextCachedResponse = class extends WorkerEntrypoint {
	async fetch(request) {
		const context = withWorkerHostRuntime(this.ctx, this.env);
		const invocation = getResponseStageInvocation(context.props, "shared");
		if (!invocation) return stampResponseStageBuildIdentity(new Response("Invalid vinext response-stage invocation", {
			status: 400,
			headers: { "Cache-Control": "no-store" }
		}));
		if (invocation.expectedResponseStageBuildIdentity !== void 0 && invocation.expectedResponseStageBuildIdentity !== getVinextCdnBuildIdentity()) return stampResponseStageBuildIdentity(responseStageUnavailable());
		const dispatch = restoreDispatchInvocation(request, invocation);
		if (!dispatch) return stampResponseStageBuildIdentity(new Response("Invalid vinext response-stage invocation", {
			status: 400,
			headers: { "Cache-Control": "no-store" }
		}));
		const restored = restoreResponseStageRequest(request, dispatch.requestUrl, dispatch.requestMethod);
		const isAppPageDocument = isAppPageDocumentInvocation(dispatch);
		const isPagesPage = isPagesPageInvocation(dispatch);
		const response = await invokeResponseStage(restored.request, this.env, context, isAppPageDocument && rendersWholeDocument(request) ? {
			...dispatch,
			options: {
				...dispatch.options,
				renderWholeDocument: true
			}
		} : isPagesPage && revalidatesStoredEntry(request) ? {
			...dispatch,
			options: {
				...dispatch.options,
				regeneratesStoredEntry: true
			}
		} : dispatch);
		return stampResponseStageBuildIdentity(restored.didAccessRequestCf() || hasTaggedCustomVary(response) ? preventResponseCaching(response) : isAppPageDocument ? withRevalidationValidator(response) : isPagesPage ? withPagesRevalidationValidator(response) : response);
	}
	async purge(options) {
		const cache = Reflect.get(this.ctx, "cache");
		if (!hasCacheMethod(cache, "purge")) return void 0;
		return cache.purge(options);
	}
	async invalidate(options) {
		return invalidateOrPurge(Reflect.get(this.ctx, "cache"), options);
	}
};
/** Uncached response entrypoint retained for deployment readiness probes. */
var VinextUncachedResponse = class extends WorkerEntrypoint {
	async fetch(request) {
		const context = withResponseStageCache(withWorkerHostRuntime(this.ctx, this.env));
		const invocation = getResponseStageInvocation(context.props, "bypass");
		if (!invocation) return stampResponseStageBuildIdentity(new Response("Invalid vinext response-stage invocation", {
			status: 400,
			headers: { "Cache-Control": "no-store" }
		}));
		if (invocation.expectedResponseStageBuildIdentity !== void 0 && invocation.expectedResponseStageBuildIdentity !== getVinextCdnBuildIdentity()) return stampResponseStageBuildIdentity(responseStageUnavailable());
		return stampResponseStageBuildIdentity(await invokeResponseStage(request, this.env, context, invocation));
	}
};
/** Uncached gateway: request routing and middleware always execute here. */
var cdn_adapter_worker_default = { async fetch(request, env, context) {
	request = stripUntrustedTransportHeaders(request);
	const sharedResponses = /* @__PURE__ */ new Map();
	const stageContext = withResponseStageCache(withWorkerHostRuntime(context, env));
	const createInvocation = (stageRequest, props, options) => {
		const expectedResponseStageBuildIdentity = getVinextCdnBuildIdentity();
		const { cacheIdentity: _cacheIdentity, ...stageOptions } = options;
		return {
			...expectedResponseStageBuildIdentity === null ? {} : { expectedResponseStageBuildIdentity },
			options: stageOptions,
			props,
			requestMethod: stageRequest.method,
			requestUrl: stageRequest.url
		};
	};
	/** Fetch a response stage through its named entrypoint, the cached one for a shared dispatch. */
	const fetchResponseStageEntrypoint = async (stageRequest, props, options) => {
		const invocation = createInvocation(stageRequest, props, options);
		const usesSharedCache = options.cache === "shared";
		const { cacheIdentity } = options;
		const dispatchRestore = usesSharedCache && cacheIdentity ? getDispatchRestore(stageRequest, props, cacheIdentity) : null;
		const keyedRequest = dispatchRestore ? cacheIdentity.request : stageRequest;
		const serializedInvocation = JSON.stringify({
			...invocation,
			...dispatchRestore ? {
				props: cacheIdentity.props,
				requestMethod: keyedRequest.method,
				requestUrl: keyedRequest.url,
				restoresDispatch: true
			} : {},
			options: invocation.expectedResponseStageBuildIdentity === void 0 ? invocation.options : {
				...invocation.options,
				cache: RESPONSE_STAGE_WIRE_CACHE[options.cache]
			}
		});
		const binding = getResponseStageBinding(stageContext, usesSharedCache ? CACHED_RESPONSE_STAGE_EXPORT : UNCACHED_RESPONSE_STAGE_EXPORT, serializedInvocation);
		if (!binding) return responseStageUnavailable();
		const entrypointRequest = usesSharedCache ? await createCacheFacingRequest(stageRequest, serializedInvocation, keyedRequest, dispatchRestore) : stageRequest;
		return validateResponseStageBuildIdentity(await binding.fetch(entrypointRequest));
	};
	/**
	* Fetch the other part of a canonical App page part Workers Cache just
	* rendered, so its entry is filled or refreshed too. Workers Cache stores
	* only what its entrypoint returns, so the other part renders on its own.
	* A deployment warm-up already requests both parts, and this fetch reaches
	* the entrypoint directly, so it never fetches another part itself.
	*/
	const storeOtherPagePart = (stageRequest, props, options, cacheStatus) => {
		if (cacheStatus === null || !RENDERED_ENTRY_CACHE_STATUSES.has(cacheStatus) || stageRequest.headers.get("user-agent") === WARMUP_USER_AGENT || typeof stageContext.waitUntil !== "function") return;
		stageContext.waitUntil((async () => {
			const otherPart = otherPagePartDispatch(stageRequest, props);
			if (!otherPart) return;
			const { cacheIdentity, ...otherOptions } = options;
			const otherIdentity = cacheIdentity ? otherPagePartDispatch(cacheIdentity.request, cacheIdentity.props) : null;
			await (await fetchResponseStageEntrypoint(otherPart.request, otherPart.props, otherIdentity ? {
				...otherOptions,
				cacheIdentity: otherIdentity
			} : otherOptions)).body?.pipeTo(new WritableStream());
		})().catch((error) => {
			console.error("[vinext] Workers Cache could not store a page's other part:", error);
		}));
	};
	const dispatchResponseStage = async (stageRequest, props, options) => {
		const usesSharedCache = options.cache === "shared";
		try {
			if (!usesSharedCache && !isResponseStageReadinessRequest(stageRequest)) return stampResponseStageBuildIdentity(await invokeResponseStage(stageRequest, env, stageContext, createInvocation(stageRequest, props, options)));
			const response = await fetchResponseStageEntrypoint(stageRequest, props, options);
			if (!usesSharedCache) return response;
			storeOtherPagePart(stageRequest, props, options, response.headers.get("CF-Cache-Status"));
			const shared = markSharedResponseStage(response, crypto.randomUUID(), props, true);
			sharedResponses.set(shared.headers.get(SHARED_RESPONSE_STAGE_HEADER), { headers: new Headers(shared.headers) });
			return shared;
		} catch (error) {
			if (isResponseStageReadinessRequest(stageRequest)) return responseStageUnavailable();
			throw error;
		}
	};
	const { handleRequestStage } = await loadVinextRequestStage();
	return finalizeGatewayResponse(await handleRequestStage(request, env, stageContext, dispatchResponseStage), sharedResponses);
} };
//#endregion
export { VinextCachedResponse, VinextUncachedResponse, cdn_adapter_worker_default as default };
