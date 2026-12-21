import { preserveFullyBufferedBodyMetadata } from "./fully-buffered-response.js";
import { hasBasePath, stripBasePath } from "../utils/base-path.js";
import { VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { sanitizeMethodNotAllowedHeaders } from "./http-error-responses.js";
import { isStaticFileSignal } from "./static-file-signal.js";
import { normalizeDefaultLocalePathname } from "./pages-i18n.js";
import { isNonCacheableCacheControl } from "../shims/cdn-cache.js";
import { captureRouteCacheabilityResponsePolicy } from "../shims/cacheability-classification.js";
import { NO_STORE_CACHE_CONTROL, applyCdnResponseHeaders, captureCdnResponsePolicyHeaders, hasExplicitNonCacheableResponsePolicy, isCdnResponsePolicyHeader } from "./cache-control.js";
import { copyLinkHeaderProvenance, hasPostConfigLinkHeaders } from "./app-response-header-provenance.js";
import { mergeVaryHeader } from "./middleware-response-headers.js";
import "./app-rsc-cache-busting.js";
//#region src/server/app-rsc-response-finalizer.ts
const HAS_CONFIG_HEADERS = process.env.__VINEXT_HAS_CONFIG_HEADERS !== "false";
const configHeadersAlreadyApplied = /* @__PURE__ */ new WeakSet();
const applicationResponses = /* @__PURE__ */ new WeakSet();
const routeHandlerResponses = /* @__PURE__ */ new WeakMap();
function normalizeExplicitNonCacheablePolicy(headers) {
	if (!hasExplicitNonCacheableResponsePolicy(headers)) return;
	const cacheControl = headers.get("Cache-Control");
	applyCdnResponseHeaders(headers, {
		cacheControl: cacheControl && isNonCacheableCacheControl(cacheControl) ? cacheControl : NO_STORE_CACHE_CONTROL,
		browserCacheControl: cacheControl ?? void 0
	});
}
/** Mark a response whose final target pipeline has already applied config headers. */
function markAppRscResponseConfigHeadersApplied(response) {
	configHeadersAlreadyApplied.add(response);
	return response;
}
const streamedActionRedirects = /* @__PURE__ */ new WeakSet();
/** Mark a Server Action redirect that streams its target's render, and so keeps its policy. */
function markStreamedActionRedirectResponse(response) {
	streamedActionRedirects.add(response);
	return response;
}
function isStreamedActionRedirectResponse(response) {
	return streamedActionRedirects.has(response);
}
/**
* Mark a response that a page, Route Handler, Server Action or Pages route
* produced. Next.js stages next.config headers before application code runs,
* so the redirects these return carry them. Redirects that routing answers
* itself (next.config redirects, trailing slash, middleware) go out without.
*/
function markAppRscApplicationResponse(response) {
	applicationResponses.add(response);
	return response;
}
/** Mark a response a Route Handler produced, so its own headers meet config as in Next.js. */
function markAppRscRouteHandlerResponse(response, runtime) {
	routeHandlerResponses.set(response, runtime);
	return markAppRscApplicationResponse(response);
}
/** Response.redirect() creates immutable headers; copy them only when needed. */
function withMutableHeaders(response) {
	const probe = "x-vinext-mutable-headers-probe";
	const probeValue = response.headers.get(probe);
	try {
		if (probeValue === null) response.headers.delete(probe);
		else response.headers.set(probe, probeValue);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		copyLinkHeaderProvenance(response.headers, headers);
		return preserveFullyBufferedBodyMetadata(response, new Response(response.body, {
			headers,
			status: response.status,
			statusText: response.statusText
		}));
	}
}
/** Whether a response's final target pipeline has already applied config headers. */
function isAppRscResponseConfigHeadersApplied(response) {
	return configHeadersAlreadyApplied.has(response);
}
/** Apply only the matching next.config headers for an App Router request. */
async function applyAppRscConfigHeaders(headers, request, options) {
	if (!HAS_CONFIG_HEADERS || !options.configHeaders.length) return;
	const url = new URL(request.url);
	let pathname = url.pathname;
	const hadBasePath = !options.basePath || hasBasePath(pathname, options.basePath);
	pathname = stripBasePath(pathname, options.basePath);
	const matchPathname = options.i18nConfig ? normalizeDefaultLocalePathname(pathname, options.i18nConfig, {
		hostname: url.hostname,
		restoreRootTrailingSlash: options.restoreLocaleRootTrailingSlash
	}) : pathname;
	const { applyConfigHeadersToResponse } = await import("./config-headers.js");
	applyConfigHeadersToResponse(headers, {
		configHeaders: options.configHeaders,
		pathname: matchPathname,
		requestContext: options.requestContext,
		basePathState: {
			basePath: options.basePath,
			hadBasePath
		},
		appendToPostConfigLink: hasPostConfigLinkHeaders(headers),
		middlewareHeaders: options.middlewareHeaders,
		recordCacheability: options.recordCacheability,
		routeHandlerRuntime: options.routeHandlerRuntime,
		overwriteExisting: options.overwriteExisting ?? isCdnResponsePolicyHeader
	});
}
/**
* Apply App Router response finalization that must happen outside individual
* route dispatchers.
*
* Called once per request in the outer handler() wrapper, after all route
* handling, so that every response path (page, route handler, server action,
* metadata, not-found) gets headers applied consistently.
*
* Skips 3xx responses that routing answered itself, as Next.js does not
* apply config headers to those. A 3xx that application code returned is
* finalized like any other response.
*/
async function finalizeAppRscResponse(response, request, options) {
	const routeHandlerRuntime = routeHandlerResponses.get(response);
	if (response.status >= 300 && response.status < 400) {
		if (!applicationResponses.has(response) || configHeadersAlreadyApplied.has(response)) return response;
		response = withMutableHeaders(response);
	}
	if (!isStaticFileSignal(response)) {
		const varyHeader = response.headers.get("Vary");
		if (varyHeader === null) response.headers.set("Vary", VINEXT_RSC_VARY_HEADER);
		else if (varyHeader !== VINEXT_RSC_VARY_HEADER) mergeVaryHeader(response.headers, VINEXT_RSC_VARY_HEADER);
	}
	if (!response.headers.has("Cache-Control")) {
		applyCdnResponseHeaders(response.headers, { cacheControl: "" });
		captureRouteCacheabilityResponsePolicy(captureCdnResponsePolicyHeaders(response.headers));
		if (isStaticFileSignal(response)) response.headers.delete("Cache-Control");
	}
	if (configHeadersAlreadyApplied.has(response)) {
		normalizeExplicitNonCacheablePolicy(response.headers);
		return response;
	}
	await applyAppRscConfigHeaders(response.headers, request, {
		...options,
		routeHandlerRuntime
	});
	normalizeExplicitNonCacheablePolicy(response.headers);
	if (response.status === 405 && response.headers.get("Allow") === "GET, HEAD") sanitizeMethodNotAllowedHeaders(response.headers, "GET, HEAD");
	return response;
}
//#endregion
export { applyAppRscConfigHeaders, finalizeAppRscResponse, isAppRscResponseConfigHeadersApplied, isStreamedActionRedirectResponse, markAppRscApplicationResponse, markAppRscResponseConfigHeadersApplied, markAppRscRouteHandlerResponse, markStreamedActionRedirectResponse };
