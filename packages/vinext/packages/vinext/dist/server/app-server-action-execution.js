import { runOutsideRequestScopes } from "../shims/internal/als-registry.js";
import { deferUntilStreamConsumed } from "./defer-until-stream-consumed.js";
import { VINEXT_MW_CTX_HEADER } from "../utils/protocol-headers.js";
import { buildRequestHeadersFromMiddlewareResponse } from "../utils/middleware-request-headers.js";
import { parseEdgeRequestCookieHeader } from "../utils/parse-cookie.js";
import { isExternalUrl } from "../utils/external-url.js";
import { addBasePathToPathname, hasBasePath, stripBasePath } from "../utils/base-path.js";
import { NEXT_ROUTER_STATE_TREE_HEADER, VINEXT_RSC_VARY_HEADER } from "./app-rsc-vary.js";
import { ACTION_FORWARDED_HEADER, ACTION_REDIRECT_HEADER, ACTION_REDIRECT_STATUS_HEADER, ACTION_REDIRECT_TYPE_HEADER, ACTION_REVALIDATED_HEADER, VINEXT_MOUNTED_LAYOUTS_HEADER, VINEXT_RENDERED_PATH_AND_SEARCH_HEADER } from "./headers.js";
import { internalServerErrorResponse, payloadTooLargeResponse } from "./http-error-responses.js";
import { attachRequestCfMetadata, validateCsrfOrigin, validateServerActionPayload } from "./request-pipeline.js";
import { splitPathSegments } from "../routing/utils.js";
import { getRequestExecutionContext } from "../shims/request-context.js";
import { logRequestError } from "./request-error-log.js";
import { SERVER_ACTION_CACHE_CONTROL, applyCdnResponseHeaders } from "./cache-control.js";
import { shareIsolatePromise } from "./isolate-shared-promise.js";
import { APP_RSC_RENDER_MODE_NAVIGATION } from "./app-rsc-render-mode.js";
import { isDraftModeRequest, setHeadersContext } from "../shims/headers.js";
import { _drainPendingRevalidations, getAndClearActionRevalidationKind } from "../shims/cache-request-state.js";
import { setCurrentFetchCacheMode, setCurrentFetchRevalidate, setCurrentFetchSoftTags, setCurrentForceDynamicFetchDefault } from "../shims/fetch-cache.js";
import { readStreamAsTextWithLimit } from "../utils/text-stream.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import { VINEXT_RSC_CONTENT_TYPE, applyRscCompatibilityIdHeader, createRscRequestUrl, stripRscCacheBustingSearchParam } from "./app-rsc-cache-busting.js";
import { getSetCookieName } from "./cookie-utils.js";
import { createRootParamsUsageController, runWithRootParamsUsage } from "../shims/root-params.js";
import { markAppRscResponseConfigHeadersApplied, markStreamedActionRedirectResponse } from "./app-rsc-response-finalizer.js";
import { isServerActionNotFoundError, respondServerActionNotFound } from "./server-action-not-found.js";
import { applyEdgeRuntimeHeader } from "./app-page-response.js";
import { getNextErrorDigest, parseNextHttpErrorDigest, parseNextRedirectDigest } from "./next-error-digest.js";
import { resolveAppPageNavigationParams } from "./app-page-navigation-params.js";
import "./app-page-stream.js";
import { hasDigest } from "./app-rsc-errors.js";
import { buildAppPageTags } from "./implicit-tags.js";
import { resolveAppPageInterceptSegmentConfig } from "./app-page-intercept-segment-config.js";
import { resolveAppPageActionRerenderTarget } from "./app-page-request.js";
import { createStaticGenerationHeadersContext } from "./app-static-generation.js";
//#region src/server/app-server-action-execution.ts
/**
* Run a server-reference load or decode outside every request scope.
*
* Server reference modules are imported on the first request that names them
* — `loadServerAction()` imports the action's module, and the decoders import
* any reference the body carries — and a dynamic `import()` carries
* AsyncLocalStorage into the module's top-level evaluation. Module-scope
* `cookies()`/`headers()` would then capture that first caller's request for
* every later caller in the isolate. Next.js evaluates action modules outside
* the request store, where those calls throw.
*
* The result is awaited inside the callback because `decodeReply()` returns a
* lazy thenable that only resolves (and imports) its references once awaited.
*
* The imports are shared with every later request that names the same modules,
* and the server-reference loader cannot see this request's execution context
* once it has been left, so the request is kept alive here until they settle.
* From here a request that starts a load cannot be told apart from one that
* joins it, so each keeps its own decode alive; it awaits that decode anyway.
*/
function loadOutsideRequestScopes(load) {
	const ctx = getRequestExecutionContext();
	return shareIsolatePromise(runOutsideRequestScopes(async () => await load()), ctx);
}
/**
* Read the action a bound `$ACTION_REF_` submission names, which Next.js checks
* before decoding (`areAllActionIdsValid()`). The bound arguments are left to
* React, which resolves their references through the route-scoped manifest.
*/
function readBoundProgressiveActionId(body, referencePrefix) {
	const descriptors = body.getAll(`$ACTION_${referencePrefix}:0`);
	if (descriptors.length !== 1 || typeof descriptors[0] !== "string") return null;
	let descriptor;
	try {
		descriptor = JSON.parse(descriptors[0]);
	} catch {
		return null;
	}
	const actionId = typeof descriptor === "object" && descriptor !== null ? Reflect.get(descriptor, "id") : void 0;
	return typeof actionId === "string" ? actionId : null;
}
/**
* Scope the manifest React resolves server references through to the current
* route's Server Actions, as Next.js scopes its server module map to the
* current page. React then fails to resolve any other id wherever a payload
* carries it, so that module never loads. A denied lookup throws because React
* retries a missing `module#a#b` as module `module#a` with export `b`, which
* would reach a non-action export of an owned module.
*/
function createRouteServerManifest(manifest, validateActionReferences) {
	return new Proxy(manifest, { get(target, id, receiver) {
		if (typeof id === "string" && !validateActionReferences([id])) throw new Error(`Server reference "${id}" is not a Server Action of this route.`);
		return Reflect.get(target, id, receiver);
	} });
}
function prepareActionPageRerenderContext(options) {
	if (options.dynamicConfig === "force-static" || options.dynamicConfig === "error") {
		const rerenderRequest = createActionRerenderRequest({
			draftModeCookie: options.draftModeCookie,
			request: options.request
		});
		setHeadersContext(createStaticGenerationHeadersContext({
			draftModeEnabled: isDraftModeRequest(rerenderRequest, options.draftModeSecret),
			draftModeSecret: options.draftModeSecret,
			dynamicConfig: options.dynamicConfig,
			routeKind: "page",
			routePattern: options.routePattern
		}));
	}
	return options.dynamicConfig === "force-static" ? new URLSearchParams() : options.searchParams;
}
function createActionRerenderRequest(options) {
	if (!options.draftModeCookie) return options.request;
	const headers = new Headers(options.request.headers);
	const cookieHeader = applySetCookieMutationsToRequestCookieHeader(headers.get("cookie"), [options.draftModeCookie]);
	if (cookieHeader === null) headers.delete("cookie");
	else headers.set("cookie", cookieHeader);
	return new Request(options.request.url, { headers });
}
/**
* Matches Next.js' server action argument cap to prevent stack overflow in
* Function.prototype.apply when decoding hostile action payloads.
*/
const SERVER_ACTION_ARGS_LIMIT = 1e3;
const ACTION_DID_NOT_REVALIDATE = 0;
const ACTION_DID_REVALIDATE_STATIC_AND_DYNAMIC = 1;
const ACTION_REDIRECT_RENDER_STRIPPED_HEADERS = [
	"content-length",
	"next-action",
	"rsc",
	"x-action-forwarded",
	"x-rsc-action",
	VINEXT_MW_CTX_HEADER
];
const ACTION_REDIRECT_FORWARDED_FORBIDDEN_HEADERS = [
	"accept-encoding",
	"connection",
	"content-encoding",
	"content-length",
	"expect",
	"keep-alive",
	"keepalive",
	"set-cookie",
	"transfer-encoding"
];
const ACTION_REDIRECT_FORWARDED_PROTOCOL_HEADERS = [
	"cookie",
	"next-action",
	"rsc",
	"x-action-forwarded",
	"x-rsc-action",
	VINEXT_MW_CTX_HEADER
];
function setActionRevalidatedHeader(headers, kind) {
	if (kind === ACTION_DID_NOT_REVALIDATE) return;
	headers.set(ACTION_REVALIDATED_HEADER, JSON.stringify(kind));
}
function resolveActionRevalidationKind(hasModifiedCookies) {
	const revalidationKind = getAndClearActionRevalidationKind();
	if (hasModifiedCookies) return ACTION_DID_REVALIDATE_STATIC_AND_DYNAMIC;
	return revalidationKind;
}
function clearRejectedActionSideEffects(getAndClearPendingCookies) {
	getAndClearPendingCookies();
	getAndClearActionRevalidationKind();
}
function cloneActionRedirectHeaders(requestHeaders, sourceConfigHeaders, actionMiddlewareHeaders) {
	const headers = new Headers(requestHeaders);
	for (const header of ACTION_REDIRECT_FORWARDED_FORBIDDEN_HEADERS) headers.delete(header);
	for (const header of ACTION_REDIRECT_RENDER_STRIPPED_HEADERS) headers.delete(header);
	for (const responseHeaders of [sourceConfigHeaders, actionMiddlewareHeaders]) {
		if (!responseHeaders) continue;
		for (const [name, value] of responseHeaders) {
			const normalizedName = name.toLowerCase();
			if (ACTION_REDIRECT_FORWARDED_FORBIDDEN_HEADERS.includes(normalizedName) || ACTION_REDIRECT_FORWARDED_PROTOCOL_HEADERS.includes(normalizedName)) continue;
			headers.set(name, value);
		}
	}
	return headers;
}
function readSetCookieNameValue(setCookie) {
	const equalsIndex = setCookie.indexOf("=");
	if (equalsIndex <= 0) return null;
	const name = setCookie.slice(0, equalsIndex).trim();
	const valueEnd = setCookie.indexOf(";", equalsIndex + 1);
	const encodedValue = setCookie.slice(equalsIndex + 1, valueEnd === -1 ? void 0 : valueEnd);
	let onceDecodedValue = encodedValue;
	try {
		onceDecodedValue = decodeURIComponent(encodedValue);
	} catch {}
	let value;
	try {
		value = decodeURIComponent(onceDecodedValue);
	} catch {
		value = onceDecodedValue;
	}
	return {
		name,
		value: value === "" ? void 0 : value
	};
}
function applySetCookieMutationsToRequestCookieHeader(cookieHeader, setCookies) {
	const cookies = parseEdgeRequestCookieHeader(cookieHeader ?? "");
	const responseCookies = /* @__PURE__ */ new Map();
	for (const setCookie of setCookies) {
		const entry = readSetCookieNameValue(setCookie);
		if (!entry) continue;
		responseCookies.set(entry.name, entry.value);
	}
	for (const [name, value] of responseCookies) if (value === void 0) cookies.delete(name);
	else cookies.set(name, value);
	return cookies.size === 0 ? null : [...cookies].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join("; ");
}
async function createActionRedirectTargetRequest(options) {
	const headers = cloneActionRedirectHeaders(options.actionMiddlewareRequestHeaders ? buildRequestHeadersFromMiddlewareResponse(options.request.headers, options.actionMiddlewareRequestHeaders) ?? options.request.headers : options.request.headers, options.sourceConfigHeaders, options.actionMiddlewareHeaders);
	const cookieHeader = applySetCookieMutationsToRequestCookieHeader(headers.get("cookie"), options.pendingCookies);
	headers.set("cookie", cookieHeader ?? "");
	headers.set("RSC", "1");
	headers.delete(NEXT_ROUTER_STATE_TREE_HEADER);
	headers.delete(VINEXT_MOUNTED_LAYOUTS_HEADER);
	stripRscCacheBustingSearchParam(options.url);
	const requestPath = await createRscRequestUrl(`${options.url.pathname}${options.url.search}`, headers);
	const requestUrl = new URL(requestPath, options.url.origin);
	return attachRequestCfMetadata(new Request(requestUrl, {
		headers,
		method: "GET"
	}), options.request);
}
const ACTION_REDIRECT_MAX_INTERNAL_REDIRECTS = 20;
const FOLLOWABLE_REDIRECT_STATUSES = /* @__PURE__ */ new Set([
	301,
	302,
	303,
	307,
	308
]);
async function createActionRedirectFollowRequest(request, url) {
	stripRscCacheBustingSearchParam(url);
	const requestPath = await createRscRequestUrl(`${url.pathname}${url.search}`, request.headers);
	return attachRequestCfMetadata(new Request(new URL(requestPath, url.origin), {
		headers: request.headers,
		method: "GET"
	}), request);
}
/**
* Resolve a same-origin redirect target through the real App request pipeline.
* This mirrors the redirect-following behavior of Next.js' internal fetch while
* avoiding a network round trip back into the current Worker/dev server.
*/
async function dispatchActionRedirectTarget(options) {
	let request = options.request;
	for (let redirectCount = 0; redirectCount <= ACTION_REDIRECT_MAX_INTERNAL_REDIRECTS; redirectCount++) {
		const response = await options.dispatch(request);
		const location = response.headers.get("location");
		if (!location || !FOLLOWABLE_REDIRECT_STATUSES.has(response.status)) return response;
		response.body?.cancel().catch(() => {});
		if (redirectCount === ACTION_REDIRECT_MAX_INTERNAL_REDIRECTS) return null;
		const nextUrl = new URL(location, request.url);
		const currentUrl = new URL(request.url);
		if (nextUrl.origin !== currentUrl.origin || options.basePath !== "" && !hasBasePath(nextUrl.pathname, options.basePath)) return null;
		request = await createActionRedirectFollowRequest(request, nextUrl);
	}
	return null;
}
/** Headers the internally dispatched target must not replace on the action wrapper. */
const ACTION_REDIRECT_PROTECTED_HEADERS = [
	...ACTION_REDIRECT_FORWARDED_FORBIDDEN_HEADERS,
	"content-type",
	"location",
	ACTION_REDIRECT_HEADER,
	ACTION_REDIRECT_TYPE_HEADER,
	ACTION_REDIRECT_STATUS_HEADER,
	ACTION_REVALIDATED_HEADER
];
const ACTION_REDIRECT_SOURCE_PROTECTED_HEADERS = ACTION_REDIRECT_PROTECTED_HEADERS.filter((name) => name !== "set-cookie");
function mergeActionRedirectSourceHeaders(target, responseHeaders) {
	if (!responseHeaders) return;
	const protectedValues = ACTION_REDIRECT_SOURCE_PROTECTED_HEADERS.map((name) => [name, target.get(name)]);
	mergeMiddlewareResponseHeaders(target, responseHeaders);
	for (const [name, value] of protectedValues) if (value === null) target.delete(name);
	else target.set(name, value);
}
/**
* Copy ordinary target response headers onto the action redirect wrapper.
* Next.js uses setHeader here, so target values replace source values instead
* of using middleware-specific merge behavior such as unioning Vary.
*/
function mergeActionRedirectTargetHeaders(target, responseHeaders) {
	if (!responseHeaders) return;
	for (const [name, value] of responseHeaders) {
		if (ACTION_REDIRECT_PROTECTED_HEADERS.includes(name.toLowerCase())) continue;
		target.set(name, value);
	}
}
function withoutRscBodyHeaders(headers) {
	const nextHeaders = new Headers(headers);
	nextHeaders.delete("Content-Type");
	nextHeaders.delete("Vary");
	return nextHeaders;
}
function isReadableStreamBody(body) {
	return typeof ReadableStream !== "undefined" && body instanceof ReadableStream;
}
function createServerActionRscResponse(body, init, clearRequestContext) {
	if (!isReadableStreamBody(body)) {
		clearRequestContext();
		return new Response(body, init);
	}
	return new Response(deferUntilStreamConsumed(body, clearRequestContext), init);
}
function isRequestBodyTooLarge(error) {
	return error instanceof Error && error.message === "Request body too large";
}
/**
* Build the error thrown when a server-action request body exceeds the
* configured size limit. Matches Next.js' `Body exceeded {limit} limit.`
* message + docs link (action-handler.ts) verbatim — including the original
* config string (e.g. "2mb") — so it reads identically in logs.
*/
function createBodyExceededError(limitLabel) {
	return /* @__PURE__ */ new Error(`Body exceeded ${limitLabel} limit.\nTo configure the body size limit for Server Actions, see: https://nextjs.org/docs/app/api-reference/next-config-js/serverActions#bodysizelimit`);
}
/**
* Collapse repeated `cookies().set(name, ...)` / `cookies().delete(name)`
* calls down to the last value per name, matching Next.js'
* `MutableRequestCookiesAdapter` semantics. Next.js stores response cookies in
* a `ResponseCookies` Map keyed by name — multiple sets for the same cookie
* collapse to the final value, and emit a single Set-Cookie header.
*
* Insertion order is preserved by first occurrence (Map iteration order),
* which mirrors how `ResponseCookies` iterates its underlying Map. See
* packages/next/src/server/web/spec-extension/adapters/request-cookies.ts.
* Issue: https://github.com/cloudflare/vinext/issues/1481
*/
function dedupePendingCookies(cookies) {
	if (cookies.length <= 1) return cookies.slice();
	const byName = /* @__PURE__ */ new Map();
	const unkeyed = [];
	for (const cookie of cookies) {
		const name = getSetCookieName(cookie);
		if (name === null) {
			unkeyed.push(cookie);
			continue;
		}
		byName.set(name, cookie);
	}
	return [...unkeyed, ...byName.values()];
}
function isAppServerActionFunction(action) {
	return typeof action === "function";
}
function normalizeDevServerReferenceId(id) {
	const exportSeparator = id.indexOf("#");
	if (exportSeparator === -1) return id;
	const moduleId = id.slice(0, exportSeparator);
	const cacheTag = moduleId.indexOf("$$cache=");
	return (cacheTag === -1 ? moduleId : moduleId.slice(0, cacheTag)) + id.slice(exportSeparator);
}
function requiresRegisteredServerReferenceMatch(actionId) {
	const exportSeparator = actionId.indexOf("#");
	if (exportSeparator === -1) return true;
	return !/^[0-9a-f]{12}$/.test(actionId.slice(0, exportSeparator));
}
function matchesRegisteredServerReference(action, actionId) {
	const registeredId = Reflect.get(action, "$$id");
	if (typeof registeredId !== "string") return false;
	const normalizedRegisteredId = normalizeDevServerReferenceId(registeredId);
	const normalizedActionId = normalizeDevServerReferenceId(actionId);
	if (normalizedRegisteredId === normalizedActionId) return true;
	const registeredSeparator = normalizedRegisteredId.indexOf("#");
	const actionSeparator = normalizedActionId.indexOf("#");
	if (registeredSeparator === -1 || actionSeparator === -1) return false;
	if (normalizedRegisteredId.slice(0, registeredSeparator) !== normalizedActionId.slice(0, actionSeparator)) return false;
	const registeredExport = normalizedRegisteredId.slice(registeredSeparator + 1);
	return !/^\$\$vinext_cache_[0-9a-f]{64}$/.test(registeredExport);
}
function getServerActionFailureMessage(error) {
	return error instanceof Error && error.message ? error.message : String(error);
}
function validateServerActionArgs(args) {
	if (args.length > SERVER_ACTION_ARGS_LIMIT) throw new Error(`Server Action arguments list is too long (${args.length}). Maximum allowed is ${SERVER_ACTION_ARGS_LIMIT}.`);
}
async function readActionBodyWithLimit(request, maxBytes) {
	if (!request.body) return "";
	return readStreamAsTextWithLimit(request.body, maxBytes, () => {
		throw new Error("Request body too large");
	});
}
async function readActionFormDataWithLimit(request, maxBytes) {
	if (!request.body) return new FormData();
	const reader = request.body.getReader();
	const chunks = [];
	let totalSize = 0;
	for (;;) {
		const result = await reader.read();
		if (result.done) break;
		totalSize += result.value.byteLength;
		if (totalSize > maxBytes) {
			reader.cancel();
			throw new Error("Request body too large");
		}
		chunks.push(result.value);
	}
	const combined = new Uint8Array(totalSize);
	let offset = 0;
	for (const chunk of chunks) {
		combined.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new Response(combined, { headers: { "Content-Type": request.headers.get("content-type") || "" } }).formData();
}
function getActionRedirect(error) {
	const digest = getNextErrorDigest(error);
	if (!digest) return null;
	const redirect = parseNextRedirectDigest(digest);
	if (!redirect) return null;
	return {
		status: redirect.status,
		type: redirect.type ?? "push",
		url: redirect.url
	};
}
/**
* Prepend the configured next.config `basePath` to a server-action redirect
* target before it goes on the wire.
*
* `redirect("/foo")` called from a server action mounted at `/base/...` must
* land the browser at `/base/foo`, mirroring how Next.js threads basePath
* through `addPathPrefix(getURLFromRedirectError(err), basePath)` in
* `app-render.tsx` for SSR redirects and in `action-handler.ts` for action
* redirects.
*
* Idempotent and external-aware:
*  - Empty basePath → returned unchanged.
*  - External URLs (`http://`, `https://`, `data:`, protocol-relative `//`)
*    are returned unchanged because the framework does not own those routes.
*  - Targets that already start with the configured basePath are returned
*    unchanged so this helper can be applied at any layer without risk of
*    double-prefixing (`/base/base/foo`).
*
* Exported for tests. Used by both the progressive (no-JS form POST) and
* RSC (`ACTION_REDIRECT_HEADER`) action redirect paths below.
*
* @see https://github.com/vercel/next.js/blob/canary/packages/next/src/server/app-render/action-handler.ts
*/
function applyActionRedirectBasePath(url, basePath) {
	if (!basePath) return url;
	if (isExternalUrl(url)) return url;
	if (hasBasePath(url, basePath)) return url;
	if (!url.startsWith("/")) return url;
	const queryIndex = url.indexOf("?");
	const hashIndex = url.indexOf("#");
	const splitAt = queryIndex === -1 ? hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
	const pathname = splitAt === -1 ? url : url.slice(0, splitAt);
	const suffix = splitAt === -1 ? "" : url.slice(splitAt);
	return `${addBasePathToPathname(pathname, basePath)}${suffix}`;
}
function buildServerActionPageTags(route, pathname) {
	return buildAppPageTags(pathname, [], route.routeSegments ?? []);
}
function resolveInternalActionRedirectTarget(redirectUrl, requestUrl, basePath) {
	try {
		const parsedRequestUrl = new URL(requestUrl);
		let resolvedBase = requestUrl;
		if (!redirectUrl.startsWith("/") && !/^[a-z]+:/i.test(redirectUrl)) {
			let pathname = parsedRequestUrl.pathname;
			if (!pathname.endsWith("/")) pathname = pathname + "/";
			resolvedBase = `${parsedRequestUrl.origin}${pathname}${parsedRequestUrl.search}`;
		}
		const resolved = new URL(redirectUrl, resolvedBase);
		if (resolved.origin !== parsedRequestUrl.origin) return null;
		if (basePath && !hasBasePath(resolved.pathname, basePath)) return null;
		return resolved;
	} catch {
		return null;
	}
}
function isAncestorRouteRedirect(targetPathname, currentPathname) {
	return targetPathname !== "/" && currentPathname.startsWith(`${targetPathname}/`);
}
function isStaleChildSiblingRouteRedirect(targetPathname, currentPathname) {
	const targetSegments = splitPathSegments(targetPathname);
	const currentSegments = splitPathSegments(currentPathname);
	if (targetSegments.length === 0 || currentSegments.length <= targetSegments.length) return false;
	let commonPrefixLength = 0;
	const maxPrefixLength = Math.min(targetSegments.length, currentSegments.length);
	while (commonPrefixLength < maxPrefixLength && targetSegments[commonPrefixLength] === currentSegments[commonPrefixLength]) commonPrefixLength++;
	return commonPrefixLength > 0 && commonPrefixLength < targetSegments.length;
}
function normalizeRuntime(runtime) {
	if (runtime === "edge" || runtime === "experimental-edge") return "edge";
	return "nodejs";
}
function shouldUseForwardedActionRedirectStatus(options) {
	if (options.actionWasForwarded) return true;
	if (isAncestorRouteRedirect(options.targetPathname, options.currentPathname)) return true;
	if (isStaleChildSiblingRouteRedirect(options.targetPathname, options.currentPathname)) return true;
	if (!options.currentRoute || !options.targetRoute || !options.resolveRouteRuntime) return false;
	return normalizeRuntime(options.resolveRouteRuntime(options.currentRoute)) !== normalizeRuntime(options.resolveRouteRuntime(options.targetRoute));
}
/**
* A failed fetch action's result, as Next.js sends it: a rejected promise.
* React's Flight error channel reports the rejection through the render's
* onError and gives the client error its digest, where an Error value would
* reach the client without one.
*/
function createRejectedActionResult(error) {
	const result = Promise.reject(error);
	result.catch(() => {});
	return result;
}
/**
* In development the render's onError logs a rejected action result unless it
* already has a digest; log those here, so each failure is logged once. As in
* Next.js, a thrown string is not logged in development.
*/
function logRejectedActionResult(error) {
	if (process.env.NODE_ENV === "production" || hasDigest(error)) {
		if (typeof error === "string") console.error("[vinext] Server action error:", error);
		else logRequestError("[vinext] Server action error:", error);
	}
}
function getActionHttpFallbackStatus(error) {
	const digest = getNextErrorDigest(error);
	if (!digest) return null;
	const httpError = parseNextHttpErrorDigest(digest);
	if (!httpError || !Number.isInteger(httpError.status)) return null;
	return httpError.status;
}
function createServerActionErrorResponse(error, options) {
	options.getAndClearPendingCookies();
	logRequestError("[vinext] Server action error:", error);
	options.reportRequestError(error, {
		path: options.cleanPathname,
		method: options.request.method,
		headers: Object.fromEntries(options.request.headers.entries())
	}, {
		routerKind: "App Router",
		routePath: options.routePattern,
		routeType: "action",
		renderSource: "react-server-components-payload",
		revalidateReason: void 0
	});
	options.clearRequestContext();
	return internalServerErrorResponse(process.env.NODE_ENV === "production" ? void 0 : "Server action failed: " + getServerActionFailureMessage(error));
}
function createActionNotFoundResponse(actionId, options) {
	options.getAndClearPendingCookies();
	return respondServerActionNotFound(actionId, options.clearRequestContext);
}
function isProgressiveServerActionRequest(request, contentType, actionId) {
	return request.method.toUpperCase() === "POST" && contentType.startsWith("multipart/form-data") && !actionId;
}
async function handleProgressiveServerActionRequest(options) {
	if (!isProgressiveServerActionRequest(options.request, options.contentType, options.actionId)) return null;
	const csrfResponse = validateCsrfOrigin(options.request, options.allowedOrigins);
	if (csrfResponse) return csrfResponse;
	if (parseInt(options.request.headers.get("content-length") || "0", 10) > options.maxActionBodySize) {
		options.clearRequestContext();
		return payloadTooLargeResponse();
	}
	try {
		let body;
		try {
			body = await options.readFormDataWithLimit(options.request.clone(), options.maxActionBodySize);
		} catch (error) {
			if (isRequestBodyTooLarge(error)) {
				options.clearRequestContext();
				return payloadTooLargeResponse();
			}
			throw error;
		}
		const payloadResponse = await validateServerActionPayload(body);
		if (payloadResponse) {
			clearRejectedActionSideEffects(options.getAndClearPendingCookies);
			options.clearRequestContext();
			return payloadResponse;
		}
		let actionKey = null;
		for (const key of body.keys()) if (key.startsWith("$ACTION_ID_") || key.startsWith("$ACTION_REF_")) actionKey = key;
		let directActionId = null;
		let invalidDirectActionReference = false;
		if (actionKey?.startsWith("$ACTION_ID_")) directActionId = actionKey.slice(11);
		else if (actionKey?.startsWith("$ACTION_REF_")) {
			directActionId = readBoundProgressiveActionId(body, actionKey.slice(12));
			invalidDirectActionReference = directActionId === null;
		}
		if (invalidDirectActionReference) return createActionNotFoundResponse(null, {
			clearRequestContext: options.clearRequestContext,
			getAndClearPendingCookies: options.getAndClearPendingCookies
		});
		if (directActionId !== null && options.forwardAction) {
			const forwardResponse = await options.forwardAction(directActionId);
			if (forwardResponse) return forwardResponse;
		}
		if (directActionId !== null && !options.validateActionReferences([directActionId])) return createActionNotFoundResponse(directActionId, {
			clearRequestContext: options.clearRequestContext,
			getAndClearPendingCookies: options.getAndClearPendingCookies
		});
		const serverManifest = createRouteServerManifest(options.createServerManifest(), options.validateActionReferences);
		const action = await loadOutsideRequestScopes(() => options.decodeAction(body, serverManifest));
		if (!isAppServerActionFunction(action)) {
			if (options.hasPageRoute) return createActionNotFoundResponse(null, {
				clearRequestContext: options.clearRequestContext,
				getAndClearPendingCookies: options.getAndClearPendingCookies
			});
			return null;
		}
		if (directActionId && requiresRegisteredServerReferenceMatch(directActionId) && !matchesRegisteredServerReference(action, directActionId)) return createActionNotFoundResponse(directActionId, {
			clearRequestContext: options.clearRequestContext,
			getAndClearPendingCookies: options.getAndClearPendingCookies
		});
		const decodedActionId = Reflect.get(action, "$$id");
		if (typeof decodedActionId === "string" && decodedActionId !== directActionId && options.forwardAction) {
			const forwardResponse = await options.forwardAction(decodedActionId);
			if (forwardResponse) return forwardResponse;
		}
		let actionRedirect = null;
		let actionError = void 0;
		let actionFailed = false;
		let actionFailedWithError = false;
		let actionThrew = false;
		let actionResult;
		const rootParamsUsage = createRootParamsUsageController();
		if (options.currentRoute) setCurrentFetchSoftTags(buildServerActionPageTags(options.currentRoute, options.cleanPathname));
		const previousHeadersPhase = options.setHeadersAccessPhase("action");
		try {
			actionResult = await runWithRootParamsUsage({ kind: "server-action" }, action, rootParamsUsage);
		} catch (error) {
			actionThrew = true;
			actionRedirect = getActionRedirect(error);
			if (!actionRedirect) {
				actionError = error;
				actionFailed = true;
				actionFailedWithError = getActionHttpFallbackStatus(error) === null && !isServerActionNotFoundError(error, null);
				if (actionFailedWithError) {
					logRequestError("[vinext] Server action error:", error);
					options.reportRequestError(error, {
						path: options.cleanPathname,
						method: options.request.method,
						headers: Object.fromEntries(options.request.headers.entries())
					}, {
						routerKind: "App Router",
						routePath: options.routePattern,
						routeType: "action",
						renderSource: "react-server-components-payload",
						revalidateReason: void 0
					});
				}
			}
		} finally {
			options.setHeadersAccessPhase(previousHeadersPhase);
			if (actionThrew) rootParamsUsage.transitionToRender();
		}
		await _drainPendingRevalidations();
		if (!actionRedirect) {
			if (!actionThrew) rootParamsUsage.transitionToRender();
			const actionPendingCookies = dedupePendingCookies(options.getAndClearPendingCookies());
			const actionDraftCookie = options.getDraftModeCookieHeader();
			const revalidationKind = resolveActionRevalidationKind(actionPendingCookies.length > 0 || Boolean(actionDraftCookie));
			if (actionFailedWithError) {
				options.clearRequestContext();
				const headers = new Headers();
				mergeMiddlewareResponseHeaders(headers, options.middlewareHeaders);
				headers.set("Cache-Control", SERVER_ACTION_CACHE_CONTROL);
				for (const cookie of actionPendingCookies) headers.append("Set-Cookie", cookie);
				if (actionDraftCookie) headers.append("Set-Cookie", actionDraftCookie);
				return internalServerErrorResponse(process.env.NODE_ENV === "production" ? void 0 : "Server action failed: " + getServerActionFailureMessage(actionError), { headers });
			}
			if (actionFailed) return {
				kind: "form-state",
				formState: null,
				actionError,
				actionFailed,
				pendingCookies: actionPendingCookies,
				draftCookie: actionDraftCookie,
				revalidationKind
			};
			return {
				kind: "form-state",
				formState: await loadOutsideRequestScopes(() => options.decodeFormState(actionResult, body, serverManifest)) ?? null,
				pendingCookies: actionPendingCookies,
				draftCookie: actionDraftCookie,
				revalidationKind
			};
		}
		const actionPendingCookies = dedupePendingCookies(options.getAndClearPendingCookies());
		const actionDraftCookie = options.getDraftModeCookieHeader();
		const actionRevalidationKind = resolveActionRevalidationKind(actionPendingCookies.length > 0 || Boolean(actionDraftCookie));
		options.clearRequestContext();
		const headers = new Headers();
		const prefixedRedirectUrl = applyActionRedirectBasePath(actionRedirect.url, options.basePath ?? "");
		headers.set("Location", new URL(prefixedRedirectUrl, options.request.url).toString());
		mergeMiddlewareResponseHeaders(headers, options.middlewareHeaders);
		for (const cookie of actionPendingCookies) headers.append("Set-Cookie", cookie);
		if (actionDraftCookie) headers.append("Set-Cookie", actionDraftCookie);
		setActionRevalidatedHeader(headers, actionRevalidationKind);
		return new Response(null, {
			status: 303,
			headers
		});
	} catch (error) {
		if (isServerActionNotFoundError(error, null)) return createActionNotFoundResponse(null, {
			clearRequestContext: options.clearRequestContext,
			getAndClearPendingCookies: options.getAndClearPendingCookies
		});
		getAndClearActionRevalidationKind();
		options.getAndClearPendingCookies();
		logRequestError("[vinext] Server action payload parsing error:", error);
		options.reportRequestError(error, {
			path: options.cleanPathname,
			method: options.request.method,
			headers: Object.fromEntries(options.request.headers.entries())
		}, {
			routerKind: "App Router",
			routePath: options.routePattern,
			routeType: "action",
			renderSource: "react-server-components-payload",
			revalidateReason: void 0
		});
		options.clearRequestContext();
		return internalServerErrorResponse(process.env.NODE_ENV === "production" ? void 0 : "Server action parsing failed: " + getServerActionFailureMessage(error));
	}
}
/**
* Render the response for a fetch (client-invoked) server action whose request
* body exceeds the configured `serverActions.bodySizeLimit`.
*
* Next.js does not return a bare 413 here: it throws the body-exceeded error
* before the action runs, then — for fetch actions — emits a Flight response
* with status 500 carrying the rejected action result, so the nearest client
* error boundary catches it (see action-handler.ts, the `isFetchAction` branch
* of the generic error path). vinext mirrors that by rendering a Flight stream
* with a rejected `returnValue: { ok: false }` and no page root (the action never ran, so
* nothing was revalidated and the page render is skipped). A bare 413 plain
* response would bypass the boundary and surface the wrong status/content-type.
*/
async function renderFetchActionBodyExceededResponse(options) {
	const error = createBodyExceededError(options.maxActionBodySizeLabel);
	logRejectedActionResult(error);
	getAndClearActionRevalidationKind();
	options.getAndClearPendingCookies();
	const returnValue = {
		ok: false,
		data: createRejectedActionResult(options.sanitizeErrorForClient(error))
	};
	const temporaryReferences = options.createTemporaryReferenceSet();
	const onRenderError = options.createRscOnErrorHandler(options.request, options.cleanPathname, options.currentRouteMatch?.route.pattern ?? options.cleanPathname, {
		renderSource: "react-server-components-payload",
		routeType: "action"
	});
	const rscStream = await options.renderToReadableStream({ returnValue }, {
		temporaryReferences,
		onError: onRenderError
	});
	const headers = new Headers({
		"Content-Type": VINEXT_RSC_CONTENT_TYPE,
		Vary: VINEXT_RSC_VARY_HEADER
	});
	applyEdgeRuntimeHeader(headers, options.isEdgeRuntime);
	mergeMiddlewareResponseHeaders(headers, options.middlewareHeaders);
	applyRscCompatibilityIdHeader(headers);
	return createServerActionRscResponse(rscStream, {
		status: 500,
		headers
	}, options.clearRequestContext);
}
async function handleServerActionRscRequest(options) {
	if (options.request.method.toUpperCase() !== "POST" || !options.actionId) return null;
	const actionId = options.actionId;
	const csrfResponse = validateCsrfOrigin(options.request, options.allowedOrigins);
	if (csrfResponse) return csrfResponse;
	if (parseInt(options.request.headers.get("content-length") || "0", 10) > options.maxActionBodySize) {
		if (options.request.body) options.request.body.cancel().catch(() => {});
		return renderFetchActionBodyExceededResponse(options);
	}
	try {
		let action;
		if (options.contentType.startsWith("multipart/form-data")) {
			let loadedAction;
			try {
				loadedAction = await loadOutsideRequestScopes(() => options.loadServerAction(actionId));
			} catch (error) {
				if (isServerActionNotFoundError(error, options.actionId)) return createActionNotFoundResponse(options.actionId, {
					clearRequestContext: options.clearRequestContext,
					getAndClearPendingCookies: options.getAndClearPendingCookies
				});
				throw error;
			}
			if (!isAppServerActionFunction(loadedAction) || requiresRegisteredServerReferenceMatch(options.actionId) && !matchesRegisteredServerReference(loadedAction, options.actionId)) return createActionNotFoundResponse(options.actionId, {
				clearRequestContext: options.clearRequestContext,
				getAndClearPendingCookies: options.getAndClearPendingCookies
			});
			action = loadedAction;
		}
		let body;
		try {
			body = options.contentType.startsWith("multipart/form-data") ? await options.readFormDataWithLimit(options.request, options.maxActionBodySize) : await options.readBodyWithLimit(options.request, options.maxActionBodySize);
		} catch (error) {
			if (isRequestBodyTooLarge(error)) return renderFetchActionBodyExceededResponse(options);
			throw error;
		}
		const payloadResponse = await validateServerActionPayload(body);
		if (payloadResponse) {
			clearRejectedActionSideEffects(options.getAndClearPendingCookies);
			options.clearRequestContext();
			return payloadResponse;
		}
		if (action === void 0) {
			let loadedAction;
			try {
				loadedAction = await loadOutsideRequestScopes(() => options.loadServerAction(actionId));
			} catch (error) {
				if (isServerActionNotFoundError(error, options.actionId)) return createActionNotFoundResponse(options.actionId, {
					clearRequestContext: options.clearRequestContext,
					getAndClearPendingCookies: options.getAndClearPendingCookies
				});
				throw error;
			}
			if (!isAppServerActionFunction(loadedAction) || requiresRegisteredServerReferenceMatch(options.actionId) && !matchesRegisteredServerReference(loadedAction, options.actionId)) return createActionNotFoundResponse(options.actionId, {
				clearRequestContext: options.clearRequestContext,
				getAndClearPendingCookies: options.getAndClearPendingCookies
			});
			action = loadedAction;
		}
		const serverManifest = createRouteServerManifest(options.createServerManifest(), options.validateActionReferences);
		const temporaryReferences = options.createTemporaryReferenceSet();
		const args = await loadOutsideRequestScopes(() => options.decodeReply(body, serverManifest, { temporaryReferences }));
		let returnValue;
		let actionRedirect = null;
		let actionStatus = 200;
		let actionThrew = false;
		const actionWasForwarded = Boolean(options.request.headers.get(ACTION_FORWARDED_HEADER));
		const rootParamsUsage = createRootParamsUsageController();
		if (options.currentRouteMatch) setCurrentFetchSoftTags(buildServerActionPageTags(options.currentRouteMatch.route, options.cleanPathname));
		const previousHeadersPhase = options.setHeadersAccessPhase("action");
		try {
			try {
				validateServerActionArgs(args);
				returnValue = {
					ok: true,
					data: await runWithRootParamsUsage({ kind: "server-action" }, () => action.apply(null, args), rootParamsUsage)
				};
			} catch (error) {
				actionThrew = true;
				actionRedirect = getActionRedirect(error);
				if (actionRedirect) returnValue = {
					ok: true,
					data: void 0
				};
				else {
					const httpFallbackStatus = getActionHttpFallbackStatus(error);
					if (httpFallbackStatus !== null) {
						actionStatus = httpFallbackStatus;
						returnValue = {
							ok: false,
							data: error
						};
					} else {
						actionStatus = 500;
						logRejectedActionResult(error);
						returnValue = {
							ok: false,
							data: createRejectedActionResult(options.sanitizeErrorForClient(error))
						};
					}
				}
			}
		} finally {
			options.setHeadersAccessPhase(previousHeadersPhase);
			if (actionThrew && !actionWasForwarded) rootParamsUsage.transitionToRender();
		}
		await _drainPendingRevalidations();
		if (actionRedirect) {
			const actionPendingCookies = dedupePendingCookies(options.getAndClearPendingCookies());
			const actionDraftCookie = options.getDraftModeCookieHeader();
			const actionRevalidationKind = resolveActionRevalidationKind(actionPendingCookies.length > 0 || Boolean(actionDraftCookie));
			const redirectHeaders = new Headers({
				"Content-Type": VINEXT_RSC_CONTENT_TYPE,
				Vary: VINEXT_RSC_VARY_HEADER
			});
			applyEdgeRuntimeHeader(redirectHeaders, options.isEdgeRuntime);
			mergeActionRedirectSourceHeaders(redirectHeaders, options.sourceConfigHeaders ?? null);
			mergeActionRedirectSourceHeaders(redirectHeaders, options.middlewareHeaders);
			applyCdnResponseHeaders(redirectHeaders, { cacheControl: SERVER_ACTION_CACHE_CONTROL });
			applyRscCompatibilityIdHeader(redirectHeaders);
			const actionRedirectUrl = applyActionRedirectBasePath(actionRedirect.url, options.basePath ?? "");
			redirectHeaders.set(ACTION_REDIRECT_HEADER, actionRedirectUrl);
			redirectHeaders.set(ACTION_REDIRECT_TYPE_HEADER, actionRedirect.type);
			redirectHeaders.set(ACTION_REDIRECT_STATUS_HEADER, String(actionRedirect.status));
			for (const cookie of actionPendingCookies) redirectHeaders.append("Set-Cookie", cookie);
			if (actionDraftCookie) redirectHeaders.append("Set-Cookie", actionDraftCookie);
			setActionRevalidatedHeader(redirectHeaders, actionRevalidationKind);
			const redirectTarget = resolveInternalActionRedirectTarget(actionRedirectUrl, options.request.url, options.basePath ?? "");
			if (!redirectTarget) {
				options.clearRequestContext();
				return new Response(null, {
					status: 303,
					headers: withoutRscBodyHeaders(redirectHeaders)
				});
			}
			let targetResponse = null;
			try {
				const targetRequest = await createActionRedirectTargetRequest({
					actionMiddlewareHeaders: options.middlewareHeaders,
					actionMiddlewareRequestHeaders: options.middlewareRequestHeaders,
					pendingCookies: [
						...options.sourceConfigHeaders?.getSetCookie() ?? [],
						...options.middlewareHeaders?.getSetCookie() ?? [],
						...actionPendingCookies,
						...actionDraftCookie ? [actionDraftCookie] : []
					],
					request: options.request,
					sourceConfigHeaders: options.sourceConfigHeaders ?? null,
					url: redirectTarget
				});
				targetResponse = await dispatchActionRedirectTarget({
					basePath: options.basePath ?? "",
					dispatch: options.dispatchRedirectTargetRequest,
					request: targetRequest
				});
			} catch (error) {
				console.error("[vinext] Failed to dispatch server action redirect target:", error);
			}
			if (!targetResponse || !targetResponse.headers.get("content-type")?.startsWith("text/x-component") || !targetResponse.body) {
				targetResponse?.body?.cancel().catch(() => {});
				options.clearRequestContext();
				return new Response(null, {
					status: 303,
					headers: withoutRscBodyHeaders(redirectHeaders)
				});
			}
			mergeActionRedirectTargetHeaders(redirectHeaders, targetResponse.headers);
			const targetPathname = stripBasePath(redirectTarget.pathname, options.basePath ?? "");
			const targetMatch = options.matchRoute(targetPathname);
			const currentMatch = options.currentRouteMatch;
			const redirectResponseStatus = shouldUseForwardedActionRedirectStatus({
				actionWasForwarded,
				currentPathname: options.cleanPathname,
				currentRoute: currentMatch?.route ?? null,
				resolveRouteRuntime: options.resolveRouteRuntime,
				targetPathname,
				targetRoute: targetMatch?.route ?? null
			}) ? 200 : 303;
			return markStreamedActionRedirectResponse(markAppRscResponseConfigHeadersApplied(createServerActionRscResponse(targetResponse.body, {
				status: redirectResponseStatus,
				headers: redirectHeaders
			}, options.clearRequestContext)));
		}
		const actionPendingCookies = dedupePendingCookies(options.getAndClearPendingCookies());
		const actionDraftCookie = options.getDraftModeCookieHeader();
		const actionRevalidationKind = resolveActionRevalidationKind(actionPendingCookies.length > 0 || Boolean(actionDraftCookie));
		const isHttpFallback = actionStatus === 401 || actionStatus === 403 || actionStatus === 404;
		if (!isHttpFallback && (actionWasForwarded || actionRevalidationKind === ACTION_DID_NOT_REVALIDATE)) {
			const onRenderError = options.createRscOnErrorHandler(options.request, options.cleanPathname, options.currentRouteMatch?.route.pattern ?? options.cleanPathname, {
				renderSource: "react-server-components-payload",
				routeType: "action"
			});
			const rscStream = await options.renderToReadableStream({ returnValue }, {
				temporaryReferences,
				onError: onRenderError
			});
			const actionHeaders = new Headers({
				"Content-Type": VINEXT_RSC_CONTENT_TYPE,
				Vary: VINEXT_RSC_VARY_HEADER
			});
			applyEdgeRuntimeHeader(actionHeaders, options.isEdgeRuntime);
			mergeMiddlewareResponseHeaders(actionHeaders, options.middlewareHeaders);
			applyRscCompatibilityIdHeader(actionHeaders);
			for (const cookie of actionPendingCookies) actionHeaders.append("Set-Cookie", cookie);
			if (actionDraftCookie) actionHeaders.append("Set-Cookie", actionDraftCookie);
			setActionRevalidatedHeader(actionHeaders, actionRevalidationKind);
			return createServerActionRscResponse(rscStream, {
				status: options.middlewareStatus ?? actionStatus,
				headers: actionHeaders
			}, options.clearRequestContext);
		}
		if (!actionThrew) rootParamsUsage.transitionToRender();
		const match = options.currentRouteMatch;
		let element;
		let errorPattern = match ? match.route.pattern : options.cleanPathname;
		let renderedPathAndSearch = null;
		let actionRerenderIsEdgeRuntime = options.isEdgeRuntime;
		const actionRerenderIsRscRequest = true;
		if (match) {
			const { route: actionRoute, params: actionParams } = match;
			const actionRerenderTarget = await resolveAppPageActionRerenderTarget({
				cleanPathname: options.currentRoutePathname,
				currentParams: actionParams,
				currentRoute: actionRoute,
				findIntercept: options.findIntercept,
				getRouteParamNames: options.getRouteParamNames,
				getSourceRoute: options.getSourceRoute,
				isRscRequest: actionRerenderIsRscRequest,
				toInterceptOpts: options.toInterceptOpts
			});
			const resolvedActionNavigationParams = resolveAppPageNavigationParams(actionRerenderTarget.route, actionRerenderTarget.navigationParams, options.cleanPathname, actionRerenderTarget.interceptOpts);
			await options.ensureRouteLoaded?.(actionRerenderTarget.route);
			const actionInterceptConfig = actionRerenderTarget.interceptOpts ? resolveAppPageInterceptSegmentConfig(actionRerenderTarget.route, actionRerenderTarget.interceptOpts) : null;
			if (actionInterceptConfig) actionRerenderIsEdgeRuntime = actionInterceptConfig.isEdgeRuntime;
			const actionRerenderDynamicConfig = actionInterceptConfig ? actionInterceptConfig.dynamicConfig : options.resolveRouteDynamicConfig?.(actionRerenderTarget.route);
			const actionRerenderSearchParams = prepareActionPageRerenderContext({
				draftModeCookie: actionDraftCookie,
				draftModeSecret: options.draftModeSecret,
				dynamicConfig: actionRerenderDynamicConfig,
				request: options.request,
				routePattern: actionRerenderTarget.route.pattern,
				searchParams: options.searchParams
			});
			options.setNavigationContext({
				pathname: options.cleanPathname,
				searchParams: actionRerenderSearchParams,
				params: resolvedActionNavigationParams
			});
			const renderedSearch = options.searchParams.toString();
			renderedPathAndSearch = renderedSearch ? `${options.cleanPathname}?${renderedSearch}` : options.cleanPathname;
			setCurrentFetchCacheMode(actionInterceptConfig ? actionInterceptConfig.fetchCacheMode : options.resolveRouteFetchCacheMode?.(actionRerenderTarget.route) ?? null);
			setCurrentFetchRevalidate(actionInterceptConfig ? actionInterceptConfig.revalidateSeconds : options.resolveRouteRevalidateSeconds?.(actionRerenderTarget.route) ?? null);
			setCurrentForceDynamicFetchDefault(actionRerenderDynamicConfig === "force-dynamic");
			setCurrentFetchSoftTags(buildServerActionPageTags(actionRerenderTarget.route, options.cleanPathname));
			const buildActionRerenderElement = () => options.buildPageElement({
				cleanPathname: options.cleanPathname,
				interceptOpts: actionRerenderTarget.interceptOpts,
				isRscRequest: actionRerenderIsRscRequest,
				mountedSlotsHeader: options.mountedSlotsHeader,
				params: actionRerenderTarget.params,
				request: options.request,
				route: actionRerenderTarget.route,
				searchParams: actionRerenderSearchParams,
				renderMode: APP_RSC_RENDER_MODE_NAVIGATION,
				isForceStatic: actionRerenderDynamicConfig === "force-static",
				observeMetadataSearchParamsAccess: actionRerenderDynamicConfig !== "force-static",
				observePageSearchParamsAccess: actionRerenderDynamicConfig !== "force-static"
			});
			element = actionWasForwarded && isHttpFallback ? await runWithRootParamsUsage({ kind: "route" }, async () => buildActionRerenderElement()) : buildActionRerenderElement();
			errorPattern = actionRerenderTarget.route.pattern;
		} else {
			const actionRouteId = options.createPayloadRouteId(options.cleanPathname, null);
			element = options.createNotFoundElement(actionRouteId);
		}
		const onRenderError = options.createRscOnErrorHandler(options.request, options.cleanPathname, errorPattern, {
			renderSource: "react-server-components-payload",
			routeType: "action"
		});
		const renderActionRerender = () => options.renderToReadableStream({
			root: element,
			returnValue
		}, {
			temporaryReferences,
			onError: onRenderError
		});
		const rscStream = await (actionWasForwarded && isHttpFallback ? runWithRootParamsUsage({ kind: "route" }, renderActionRerender) : renderActionRerender());
		const actionHeaders = new Headers({
			"Content-Type": VINEXT_RSC_CONTENT_TYPE,
			Vary: VINEXT_RSC_VARY_HEADER
		});
		applyEdgeRuntimeHeader(actionHeaders, actionRerenderIsEdgeRuntime);
		mergeMiddlewareResponseHeaders(actionHeaders, options.middlewareHeaders);
		applyRscCompatibilityIdHeader(actionHeaders);
		setActionRevalidatedHeader(actionHeaders, actionRevalidationKind);
		if (renderedPathAndSearch !== null) actionHeaders.set(VINEXT_RENDERED_PATH_AND_SEARCH_HEADER, encodeURIComponent(renderedPathAndSearch));
		const actionResponse = createServerActionRscResponse(rscStream, {
			status: options.middlewareStatus ?? actionStatus,
			headers: actionHeaders
		}, options.clearRequestContext);
		if (actionPendingCookies.length > 0 || actionDraftCookie) {
			for (const cookie of actionPendingCookies) actionResponse.headers.append("Set-Cookie", cookie);
			if (actionDraftCookie) actionResponse.headers.append("Set-Cookie", actionDraftCookie);
		}
		return actionResponse;
	} catch (error) {
		getAndClearActionRevalidationKind();
		return createServerActionErrorResponse(error, {
			cleanPathname: options.cleanPathname,
			clearRequestContext: options.clearRequestContext,
			getAndClearPendingCookies: options.getAndClearPendingCookies,
			reportRequestError: options.reportRequestError,
			request: options.request,
			routePattern: options.currentRouteMatch?.route.pattern ?? options.cleanPathname
		});
	}
}
//#endregion
export { applyActionRedirectBasePath, handleProgressiveServerActionRequest, handleServerActionRscRequest, isProgressiveServerActionRequest, readActionBodyWithLimit, readActionFormDataWithLimit };
