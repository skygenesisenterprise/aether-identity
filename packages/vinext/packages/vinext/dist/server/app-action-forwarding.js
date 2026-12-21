import { buildRequestHeadersFromMiddlewareResponse } from "../utils/middleware-request-headers.js";
import "./headers.js";
import { attachRequestCfMetadata, processMiddlewareHeaders, validateCsrfOrigin } from "./request-pipeline.js";
import { patternToNextFormat } from "../routing/route-validation.js";
import { RequestCookies, ResponseCookies } from "../shims/server.js";
import { mergeMiddlewareResponseHeaders } from "./middleware-response-headers.js";
import "./app-rsc-cache-busting.js";
import { getSetCookieName } from "./cookie-utils.js";
import "../shims/internal/cookies.js";
import { isStreamedActionRedirectResponse, markStreamedActionRedirectResponse } from "./app-rsc-response-finalizer.js";
import { respondServerActionNotFound } from "./server-action-not-found.js";
//#region src/server/app-action-forwarding.ts
const ACTION_FORWARD_FORBIDDEN_HEADERS = /* @__PURE__ */ new Set([
	"accept-encoding",
	"keepalive",
	"keep-alive",
	"content-encoding",
	"transfer-encoding",
	"connection",
	"expect",
	"content-length",
	"set-cookie"
]);
function deletesCookie(setCookie, now) {
	let maxAge = null;
	let expiresAt = null;
	for (const attribute of setCookie.split(";").slice(1)) {
		const equalsIndex = attribute.indexOf("=");
		if (equalsIndex === -1) continue;
		const name = attribute.slice(0, equalsIndex).trim().toLowerCase();
		const value = attribute.slice(equalsIndex + 1).trim();
		if (name === "max-age") {
			const parsedMaxAge = Number(value);
			if (Number.isFinite(parsedMaxAge)) maxAge = parsedMaxAge;
		}
		if (name === "expires") {
			const parsedExpiresAt = Date.parse(value);
			if (Number.isFinite(parsedExpiresAt)) expiresAt = parsedExpiresAt;
		}
	}
	return maxAge !== null ? maxAge <= 0 : expiresAt !== null && expiresAt <= now;
}
function mergeActionForwardCookies(requestHeaders, responseHeaders) {
	const requestCookies = new RequestCookies(requestHeaders);
	const now = Date.now();
	for (const setCookie of responseHeaders.getSetCookie()) {
		const name = getSetCookieName(setCookie);
		if (!name) continue;
		if (deletesCookie(setCookie, now)) {
			requestCookies.delete(name);
			continue;
		}
		const [cookie] = new ResponseCookies(new Headers({ "set-cookie": setCookie })).getAll();
		if (cookie) requestCookies.set(cookie);
	}
	requestHeaders.set("cookie", requestCookies.toString());
}
function buildActionForwardHeaders(request, middlewareContext) {
	const middlewareRequestHeaders = middlewareContext.requestHeaders ?? middlewareContext.headers;
	const headers = middlewareRequestHeaders ? buildRequestHeadersFromMiddlewareResponse(request.headers, middlewareRequestHeaders) ?? new Headers(request.headers) : new Headers(request.headers);
	for (const [key, value] of middlewareContext.headers ?? []) headers.set(key, value);
	if (middlewareContext.headers) mergeActionForwardCookies(headers, middlewareContext.headers);
	for (const key of ACTION_FORWARD_FORBIDDEN_HEADERS) headers.delete(key);
	return headers;
}
function filterActionForwardResponse(response, sourceMiddlewareHeaders, sourceMiddlewareStatus) {
	const headers = new Headers();
	if (sourceMiddlewareHeaders) {
		const processedSourceHeaders = new Headers(sourceMiddlewareHeaders);
		processMiddlewareHeaders(processedSourceHeaders);
		mergeMiddlewareResponseHeaders(headers, processedSourceHeaders);
	}
	for (const [key, value] of response.headers) if (!ACTION_FORWARD_FORBIDDEN_HEADERS.has(key.toLowerCase())) headers.set(key, value);
	for (const setCookie of response.headers.getSetCookie()) headers.append("set-cookie", setCookie);
	const preserveResponseStatus = response.headers.get("x-nextjs-action-not-found") === "1" || response.headers.has("x-action-redirect");
	const forwardedResponse = new Response(response.body, {
		headers,
		status: preserveResponseStatus ? response.status : sourceMiddlewareStatus ?? response.status,
		statusText: response.statusText
	});
	return isStreamedActionRedirectResponse(response) ? markStreamedActionRedirectResponse(forwardedResponse) : forwardedResponse;
}
function emptyActionForwardResponse(middlewareContext) {
	const headers = new Headers(middlewareContext.headers ?? void 0);
	processMiddlewareHeaders(headers);
	headers.set("content-type", "application/json");
	return new Response("{}", {
		headers,
		status: middlewareContext.status ?? 200
	});
}
function actionOwnerPatterns(actionOwners, actionId) {
	if (Object.hasOwn(actionOwners, actionId)) return actionOwners[actionId];
	const moduleId = actionId.split("#", 1)[0];
	return Object.hasOwn(actionOwners, moduleId) ? actionOwners[moduleId] : void 0;
}
function areServerActionsOwnedByRoute(actionOwners, actionIds, currentRoutePattern) {
	if (!actionOwners) return true;
	return actionIds.every((actionId) => {
		const ownerPatterns = actionOwnerPatterns(actionOwners, actionId);
		return ownerPatterns?.includes("*") === true || currentRoutePattern !== null && ownerPatterns?.includes(currentRoutePattern) === true;
	});
}
/**
* The execution context a forwarded action re-enters the app handler with.
* Middleware runs again there, so it keeps the server-owned middleware origin.
*/
function createForwardedActionContext(executionContext) {
	if (!executionContext) return { actionForwarded: true };
	return {
		actionForwarded: true,
		cache: executionContext.cache,
		middlewareOrigin: executionContext.middlewareOrigin,
		passThroughOnException: executionContext.passThroughOnException?.bind(executionContext),
		waitUntil: executionContext.waitUntil.bind(executionContext)
	};
}
async function forwardServerActionIfNeeded(options) {
	if (!options.actionOwners) return null;
	const csrfResponse = validateCsrfOrigin(options.request, options.allowedOrigins);
	if (csrfResponse) return csrfResponse;
	const ownerPatterns = actionOwnerPatterns(options.actionOwners, options.actionId);
	if (ownerPatterns?.includes("*")) return null;
	if (ownerPatterns && options.currentRoutePattern && ownerPatterns.includes(options.currentRoutePattern)) return null;
	const ownerPath = ownerPatterns?.[0];
	if (!ownerPath) return filterActionForwardResponse(respondServerActionNotFound(options.actionId, options.clearRequestContext), options.middlewareContext.headers, options.middlewareContext.status);
	if (options.request.headers.get("x-action-forwarded")) {
		options.clearRequestContext();
		return emptyActionForwardResponse(options.middlewareContext);
	}
	const forwardUrl = new URL(options.request.url);
	forwardUrl.pathname = options.basePath + (ownerPath === "/" ? "" : patternToNextFormat(ownerPath));
	forwardUrl.search = "";
	const forwardRequest = attachRequestCfMetadata(new Request(forwardUrl, {
		body: options.request.body,
		duplex: "half",
		headers: buildActionForwardHeaders(options.request, options.middlewareContext),
		method: "POST"
	}), options.request);
	let forwardResponse;
	try {
		forwardResponse = await options.dispatch(forwardRequest);
	} catch (error) {
		console.error("[vinext] Failed to forward server action:", error);
		options.clearRequestContext();
		return emptyActionForwardResponse(options.middlewareContext);
	}
	if (forwardResponse.headers.get("x-nextjs-action-not-found") === "1" || forwardResponse.headers.has("x-action-redirect") || forwardResponse.headers.get("content-type")?.startsWith("text/x-component")) return filterActionForwardResponse(forwardResponse, options.middlewareContext.headers, options.middlewareContext.status);
	forwardResponse.body?.cancel().catch(() => {});
	return emptyActionForwardResponse(options.middlewareContext);
}
//#endregion
export { areServerActionsOwnedByRoute, createForwardedActionContext, forwardServerActionIfNeeded };
